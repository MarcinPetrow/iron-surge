"use strict";

// Rain, low cloud and storm activity, integrated on the simulation clock.
const WORLD_FRONT = {clear:[0,0,0],mist:[0,1,0],rain:[.64,.42,0],storm:[1,.62,1]};
const WORLD_FUEL = {taiga:.69,amber:1.26,canyon:.28,delta:.92,cinder:.14};

class LivingWorld {
  constructor(field,player,options={}) {
    field.world = this;
    this.field = field;
    this.player = player;
    this.r = field.renderer;
    this.source = field.fx.mission;
    this.sky = {...this.source,weather:{...this.source.weather}};
    this.biome = this.source.biome ?? (this.source.lava ? "cinder" : "amber");
    this.audio = options.audio;
    this.hour = options.hour ?? (this.biome==="amber" ? 7 : 14);
    this.cycle = options.cycle ?? .044;
    this.weather = options.weather ?? "auto";
    this.wind = options.wind ?? (Math.abs(field.wind) || .8);
    this.fire = 1;
    this.windTime = this.nextSky = this.carry = 0;
    this.ruts = [];
    this.cells = new Map();
    this.prints = new Float32Array(4*18);
    this.random = randomFrom(714);
    field.wet = options.wet ?? field.wet;
    [field.rain,this.fog,this.storm] = this.front();
    this.update(0);
  }

  front() {
    const sequence = ["clear","mist","rain","storm","rain","clear"];
    const id = this.weather==="auto" ? sequence[Math.floor(this.field.time/36)%sequence.length] : this.weather;
    return this.source.lava ? WORLD_FRONT.clear : WORLD_FRONT[id];
  }

  update(dt) {
    const f = this.field, t = f.time;
    this.hour = (this.hour+dt*this.cycle)%24;
    const [rain,fog,storm] = this.front(), blend = 1-Math.exp(-dt*.72);
    f.rain = lerp(f.rain,rain,blend);
    this.fog = lerp(this.fog,fog,blend);
    this.storm = lerp(this.storm,storm,blend);
    f.wind = this.wind*(.91+.19*Math.sin(t*1.6)+.14*Math.sin(t*.51)+this.storm*.68);
    this.windTime += dt*f.wind;
    f.wet = clamp(f.wet+dt*(f.rain*.27-(1-f.rain)*(.009+.007*Math.abs(f.wind))),0,1);
    this.fuel = (WORLD_FUEL[this.biome] ?? 1)*this.fire*(1-f.wet)*(1-f.rain);
    if (t>=this.nextSky) {
      this.nextSky = t+.12;
      this.illuminate();
      this.audio?.ambience(this.biome,Math.abs(f.wind),f.rain);
    }
    const lightning = Math.floor((t+3.1)/6.3);
    if (this.strike!==lightning && this.storm>.4 && t>0) this.audio?.effect("thunder");
    this.strike = lightning;
    const weather = this.source.weather;
    if (this.r.eye && weather && weather.profile!=="rain") {
      this.carry += weatherParticleRate(weather)*(1-f.rain)*dt*Math.min(2,Math.abs(f.wind));
      const n = Math.floor(this.carry);
      this.carry -= n;
      if (n) spawnWeather(f.fx,{...weather,wind:f.wind},this.r,n,this.random,true);
    }
    this.drive();
  }

  illuminate() {
    const m = this.source, sky = this.sky;
    const a = (this.hour-6)*TAU/24, h = Math.sin(a);
    const day = clamp((h+.21)*3,0,1), gold = 1-clamp(Math.abs(h)*2,0,1);
    const cloud = Math.max(this.field.rain,this.fog*.67);
    const mix = (x,y,k) => x.map((v,i)=>lerp(v,y[i],k));
    const shade = (night,noon,evening,overcast) =>
      mix(night,mix(mix(noon,evening,gold),overcast,cloud),day);
    sky.sun = [-.78*Math.cos(a),.105+Math.abs(h)*.95,.51+.45*gold];
    sky.ambient = shade([.095,.148,.255],m.ambient,[.41,.295,.33],[.27,.33,.41]);
    sky.sunlight = shade([.115,.21,.38],m.sunlight,[1.34,.53,.19],[.24,.29,.34]);
    sky.fog = shade([.041,.092,.183],m.fog,[.94,.39,.19],[.35,.445,.51]);
    const zenith = shade([.014,.028,.096],[.22,.44,.68],[.29,.19,.38],[.107,.162,.26]);
    sky.sky = [zenith,sky.fog].map(rgb=>"#"+rgb.map(v=>Math.round(v*255).toString(16).padStart(2,"0")).join(""));
    sky.mist = [m.mist[0]+this.fog*.011,m.mist[1]+this.fog*.027,m.mist[2]];
    sky.weather.fog = this.fog;
    sky.weather.wind = this.field.wind;
    this.r.setEnvironment?.(sky);
  }

  drive() {
    const p = this.player, f = this.field;
    if (!p || p.hover || p.hp<=0 || p.jump?.stage==="air" || !(Math.abs(p.speed)>.2)) return;
    if (this.last && Math.hypot(p.x-this.last.x,p.z-this.last.z)<.43) return;
    this.last = {x:p.x,z:p.z};
    const before = f.removed.size;
    f.topple(p.x,p.z,1.73,true);
    if (f.removed.size>before) this.audio?.effect("wood",[p.x,p.groundY,p.z]);
    const [dx,dz] = forward(p.angle);
    const x = p.x-dx*Math.sign(p.speed), z = p.z-dz*Math.sign(p.speed);
    if (f.fx.surface(x,z)!=="earth") return;
    const depth = this.biome==="taiga" ? .16 : this.biome==="canyon" ? .105 : .032+f.wet*.11;
    const key = Math.floor(x/4)+":"+Math.floor(z/4);
    if (!this.cells.has(key)) this.cells.set(key,new Set());
    const rut = {x,z,dx,dz,depth,key};
    this.cells.get(key).add(rut);
    this.ruts.push(rut);
    if (this.ruts.length>1800) {
      const oldest = this.ruts.shift(), cell = this.cells.get(oldest.key);
      cell.delete(oldest);
      if (!cell.size) this.cells.delete(oldest.key);
    }
  }

  rutDepth(x,z) {
    if (!this.ruts.length) return 0;
    let d = 0;
    for (let i=Math.floor((x-1.6)/4);i<=Math.floor((x+1.6)/4);i++) {
      for (let j=Math.floor((z-1.6)/4);j<=Math.floor((z+1.6)/4);j++) {
        const cell = this.cells.get(i+":"+j);
        if (!cell) continue;
        for (const r of cell) {
          const u = x-r.x, v = z-r.z;
          if (Math.abs(u*r.dx+v*r.dz)>.35) continue;
          const across = Math.abs(Math.abs(u*r.dz-v*r.dx)-1.1);
          d = Math.min(d,-r.depth*clamp((.36-across)*9,0,1));
        }
      }
    }
    return d;
  }

  startle(x,y,z) {
    this.flock = {x,y,z,start:this.field.time};
  }

  draw(mesh) {
    const [ex,ey,ez] = this.r.eye, t = this.field.time;
    this.count = 0;
    const snow = this.biome==="taiga", sand = this.biome==="canyon";
    const dirt = snow ? [.27,.39,.49] : sand ? [.44,.24,.106] : [.123,.071,.041];
    const rim = snow ? [.88,.95,1] : sand ? [.84,.54,.27] : [.29,.175,.094];
    for (let i=this.ruts.length-1;i>=0;i--) {
      const {x,z,dx,dz,depth} = this.ruts[i];
      if ((x-ex)**2+(z-ez)**2>48**2 || this.field.depthInCrater(x,z)) continue;
      if ((this.ruts.length-1-i)%3===0 && this.count<18) this.prints.set([x,z,dx,dz],4*this.count++);
      for (const s of [-1,1]) {
        const px = x+s*dz*1.1, pz = z-s*dx*1.1;
        const y = this.field.baseHeight(px,pz);
        const point = (a,b,h) => [px+dz*s*a+dx*b,y+h,pz-dx*s*a+dz*b];
        const strip = (a,b,h,k,c,l=.29) => mesh.quad(point(a,-l,h),point(a,l,h),point(b,l,k),point(b,-l,k),c,MATERIAL.stone);
        strip(-.34,.34,.028,.028,dirt);
        strip(-.33,.33,.049,.049,rim,.041);
        strip(.29,.39,.03,depth,rim);
        strip(.39,.5,depth,0,rim);
      }
    }
    if (!this.origin || Math.hypot(ex-this.origin[0],ez-this.origin[2])>30) this.origin = [ex,ey,ez];
    const [ox,oy,oz] = this.origin;
    const flock = this.flock, age = flock ? t-flock.start : 0;
    for (let i=0;i<11;i++) {
      const flee = flock && age<10;
      const x = flee ? flock.x+Math.sin(i*9)*(2+age*2) : ox+18*Math.sin(t*.12+i*.11);
      const z = flee ? flock.z+age*(1+i%4)+i*.52 : oz+30*Math.cos(t*.12+i*.11);
      const y = flee ? flock.y+age*2.35+Math.sin(i)+1 : oy+8+i*.35;
      for (const s of [-1,1]) mesh.triangle([x,y,z],[x+.39*s,y+.26*Math.sin(13*t+i),z-.09],
        [x,y,z-.19],[.054,.042,.034],MATERIAL.stone);
    }
    if (snow || sand || this.biome==="cinder" || this.field.rain>.52) return;
    const glow = this.hour<6 || this.hour>18.6;
    for (let i=1;i<=86;i++) {
      const x = ox+Math.cos(i*44.27)*(4+i%15)+Math.sin(i+t);
      const z = oz+Math.sin(i*44.27)*(4+i%15)+Math.cos(i+t*.57);
      const y = this.field.baseHeight(x,z)+1.4+.79*Math.sin(t*1.3+i);
      const size = glow ? .021+.014*Math.sin(t*3+i) : .014;
      mesh.block(x,y,z,size,size,size,glow ? [2,2,.29] : [.1,.06,.02],0,0,glow ? MATERIAL.glow : MATERIAL.stone);
    }
  }
}
