"use strict";

const FX_LIMIT = 760;
const FX = Object.freeze({
  plume: {shape:16, growth:1.75, drag:.09, ambient:true},
  flame: {shape:17, glow:true, growth:.16, lift:1.1},
  spray: {shape:0, gravity:18, streak:true, drag:.48, splash:true},
  snow: {shape:0, drag:.25, ambient:true},
  leaves: {shape:3, drag:.54, ambient:true},
  embers: {shape:0, drag:.32, glow:true, ambient:true},
  dust: {shape:0, drag:1.7, lift:.16, growth:1.9, ambient:true},
  smoke: {shape:0, drag:.83, lift:.51, growth:1.4},
  thickSmoke: {shape:0, drag:.62, lift:1.03, growth:1.12, priority:true},
  blast: {shape:6, glow:true, drag:1.1, lift:.83, growth:.94, priority:true},
  vapor: {shape:0, drag:2.5, lift:.81, growth:1.85, ambient:true},
  flash: {shape:1, glow:true, light:true, growth:.76},
  muzzle: {shape:1, glow:true, light:true, oriented:true, growth:.61},
  spark: {shape:2, glow:true, streak:true, gravity:14, drag:.69, bounce:.36},
  droplet: {shape:2, streak:true, gravity:15, drag:.72, splash:true, ambient:true},
  debris: {shape:3, gravity:17, drag:.41, bounce:.32},
  ice: {shape:3, glow:true, gravity:5.8, drag:1.55, bounce:.16},
  ripple: {shape:4, surface:true, growth:4.1, ambient:true},
  wake: {shape:7, surface:true, advected:true, drag:.39, growth:1.17, ambient:true},
  bullet: {shape:5, surface:true, decalLimit:28},
  scorch: {shape:5, surface:true, decalLimit:18},
  tread: {shape:12, surface:true, track:true, ambient:true, decalLimit:36},
  ember: {shape:2, glow:true, streak:true, gravity:3.9, drag:1.27, bounce:.24},
  fire: {shape:1, glow:true, growth:.66, lift:1.7},
  ion: {shape:4, glow:true, growth:2.9},
  afterglow: {shape:1, glow:true, growth:.75, priority:true},
  shell: {shape:13, glow:true, priority:true, wave:true},
  orbit: {shape:14, glow:true, surface:true, priority:true, wave:true},
  glint: {shape:15, glow:true, growth:.45},
  comet: {shape:2, glow:true, streak:true, drag:2.4, gravity:7, ambient:true},
  shock: {shape:4, glow:true, surface:true, growth:3.7},
  detonation: {shape:8, glow:true, light:true, growth:.4},
  blastWave: {shape:9, glow:true, surface:true, growth:5.2, priority:true},
  cannonFlash: {shape:10, glow:true, light:true, oriented:true, growth:.31},
  pulseFlash: {shape:11, glow:true, light:true, oriented:true, growth:.62},
  pulseImpact: {shape:11, glow:true, surface:true, growth:2.55}
});

const FX_WATER = [.65,.87,1];
const FX_HEAT = [1,.36,.085];
const FX_SMOKE = [.27,.276,.31];
const FX_BULLET = [.053,.046,.039];
const FX_SCORCH = [.045,.039,.050];
const FX_TREAD_GROUND = [.072,.055,.039];
const FX_TREAD_PAVEMENT = [.068,.077,.081];
const FX_TREAD_WIDTH = .36;
const FX_STILL = [0,0,0];
const FX_UP = [0,1,0];
const FX_DECAL_LIFT = .028;
const FX_IMPACT_MARKS = {
  shot:["bullet",.23,6,FX_BULLET,.78],
  rail:["bullet",.29,7,FX_BULLET,.78],
  pulse:["scorch",.43,9,FX_SCORCH,.67],
  plasma:["scorch",.88,11,FX_SCORCH,.67],
  grenade:["scorch",1.16,13,FX_SCORCH,.67]
};

function particleSurfaceTangent(normal) {
  return normalized(cross(normal,Math.abs(normal[1])>.9 ? [0,0,1] : FX_UP));
}

function particleTrackTangent(normal,x,z) {
  return normalized([x,-(normal[0]*x+normal[2]*z)/normal[1],z]);
}

function particleDecalAxes(p,size) {
  const {style,normal} = p;
  const u = style.track ? particleTrackTangent(normal,p.vx,p.vz) : particleSurfaceTangent(normal);
  const v = cross(normal,u), width = style.track ? size*FX_TREAD_WIDTH : size;
  for (let i=0;i<3;i++) {
    u[i] *= size;
    v[i] *= width;
  }
  return [u,v];
}

function particleDecalFade(delta) {
  return clamp((55**2-dot(delta,delta))/(55**2-44**2),0,1);
}

const FX_WEAPON_MUZZLES = {
  shot:["cannonFlash",2.35,.94,.135],
  pulse:["pulseFlash",.62,.92,.21],
  grenade:["cannonFlash",1.82,1.08,.16],
  rail:["cannonFlash",3.1,.94,.19],
  plasma:["pulseFlash",1.1,1.09,.24],
  cryo:["pulseFlash",.68,.67,.145]
};

class ParticleSystem {
  constructor(mission, capacity = FX_LIMIT, random = Math.random) {
    this.mission = mission;
    this.random = random;
    this.capacity = capacity;
    this.live = [];
    this.free = Array.from({length:capacity},() => ({}));
    this.fires = [];
    this.decals = {tread:0,scorch:0,bullet:0};
    this.decalOrder = 0;
    this.trackContact = new WeakMap();
  }

  range(lo, hi) {
    return lerp(lo,hi,this.random());
  }

  surface(x,z) {
    return mapMaterial(this.mission,x,z);
  }

  floorAt(x,z) {
    if (this.floor) return this.floor.heightAt(x,z);
    return hazardAt(this.mission,x,z) ? -.1 : 0;
  }
  remove(index) {
    const p = this.live[index], last = this.live.pop();
    if (index < this.live.length) this.live[index] = last;
    if (p.style.decalLimit) this.decals[p.type]--;
    return p;
  }


  add(type, point, velocity, size, life, color, opacity = 1, normal = FX_UP) {
    const style = FX[type];
    let p;
    if (style.decalLimit && this.decals[type]>=style.decalLimit) {
      // Reuse the oldest mark of this kind without consuming the combat reserve.
      let oldest = -1;
      for (let i=0;i<this.live.length;i++) {
        const candidate = this.live[i];
        if (candidate.type===type && (oldest<0 || candidate.decalOrder<this.live[oldest].decalOrder)) oldest = i;
      }
      p = this.remove(oldest);
    } else {
      const routine = style.decalLimit || style.ambient;
      if (routine && this.free.length <= Math.min(72,Math.floor(this.capacity*.18))) return;
      p = this.free.pop();
      if (!p) {
        if (!style.light && !style.priority) return;
        const replace = this.live.findIndex(candidate => !candidate.style.light && !candidate.style.priority);
        if (replace < 0) return;
        p = this.remove(replace);
      }
    }
    p.type = type;
    p.style = style;
    [p.x,p.y,p.z] = point;
    [p.vx,p.vy,p.vz] = velocity;
    p.size = size;
    p.age = 0;
    p.life = life;
    p.color = color;
    p.opacity = opacity;
    p.normal = normal;
    if (style.decalLimit) {
      p.decalOrder = ++this.decalOrder;
      p.angle = 0;
      p.spin = 0;
      p.seed = style.track ? Math.abs(p.x*11+p.z*17)%64 : this.range(0,64);
    } else {
      p.angle = this.range(0,TAU);
      p.spin = this.range(-1.9,1.9);
      p.seed = this.range(0,64);
    }
    p.bounces = 0;
    if (style.decalLimit) this.decals[type]++;
    this.live.push(p);
  }

  spray(type, point, direction, amount, speed, color, spread = .85) {
    const [dx,dy,dz] = direction;
    const style = FX[type];
    for (let i=0;i<amount;i++) {
      const v = this.range(speed*.28,speed);
      const ray = normalized([dx+this.range(-spread,spread),dy+this.range(-spread,spread),dz+this.range(-spread,spread)]);
      const size = style.streak ? this.range(.019,.050) : this.range(.045,.14);
      const life = type === "debris" ? this.range(.76,1.65) :
        type === "ember" || type === "ice" ? this.range(.52,1.36) : this.range(.21,.69);
      const shade = this.range(.66,1.08);
      this.add(type,point,ray.map(n => n*v),size,life,colorScale(color,shade),.91);
    }
  }

  splash(point, direction, amount, scale) {
    this.field?.blast(point,scale);
    this.spray("droplet",point,direction,amount,8*scale,FX_WATER,.96);
    const level = this.mission.city ? this.floorAt(point[0],point[2])+.025 : -.075;
    this.add("ripple",[point[0],level,point[2]],[0,0,0],.17*scale,.76,FX_WATER,.49);
    this.add("vapor",point,[direction[0],1.15,direction[2]],.30*scale,.64,FX_WATER,.32);
  }
  groundDecal(type,x,z,direction,size,life,color,opacity,material) {
    const city = this.mission.city && this.mission.cityGeography;
    const bridge = city && city.bridge(x,z);
    const y = this.floorAt(x,z), normal = this.floor?.normalAt(x,z) ?? FX_UP;
    if (normal[1]<(FX[type].track ? .84 : .65)) return;
    const u = FX[type].track ? particleTrackTangent(normal,direction[0],direction[2]) : particleSurfaceTangent(normal);
    const v = cross(normal,u), width = FX[type].track ? FX_TREAD_WIDTH : 1;
    // Keep the entire footprint on the same dry plane. Shrink at edges and grade changes.
    for (let radius=size;radius>=.08;radius*=.62) {
      let supported = true;
      for (let i=-1;i<=1 && supported;i++) {
        for (let j=-1;j<=1;j++) {
          if (!i && !j) continue;
          const dx = radius*(u[0]*i+v[0]*j*width), dz = radius*(u[2]*i+v[2]*j*width);
          const expected = y+radius*(u[1]*i+v[1]*j*width);
          if (this.surface(x+dx,z+dz)!==material || (city && city.bridge(x+dx,z+dz)!==bridge) ||
              Math.abs(this.floorAt(x+dx,z+dz)-expected)>.019) {
            supported = false;
            break;
          }
        }
      }
      if (!supported) continue;
      // City asphalt, junctions and deck overlays sit above the collision surface.
      const overlay = bridge ? .19 : city && material==="pavement" ? .083 : 0;
      this.add(type,[x,y+overlay+FX_DECAL_LIFT,z],direction,radius,life,color,opacity,normal);
      return;
    }
  }


  wake(unit, traveled, velocity, time) {
    if (traveled < .015 || time < (unit.nextWake ?? 0)) return;
    unit.nextWake = time + this.range(.055,.089);
    const [fx,fz] = forward(unit.angle);
    const speed = Math.sign(velocity);
    const strength = clamp(Math.abs(velocity)/15,.26,1.55);
    for (const side of [-1,1]) {
      const x = unit.x - speed*fx*1.58 + fz*side*1.05;
      const z = unit.z - speed*fz*1.58 - fx*side*1.05;
      const type = this.surface(x,z);
      const point = [x,this.floorAt(x,z)+(type === "water" || type === "lava" ? .05 : .14),z];
      const drift = [-fx*speed*.75+fz*side*.65, this.range(.28,.68), -fz*speed*.75-fx*side*.65];
      if (type === "water") {
        if (side===1) this.field?.wave(x,z,strength*.46);
        this.spray("droplet",point,normalized([drift[0],1.2,drift[2]]),unit.hover ? 5 : 4,7.5*strength,FX_WATER,.74);
        const spread = 1.26+strength*1.36, slip = .62+strength*.74;
        const flow = [fz*side*spread-fx*speed*slip,0,-fx*side*spread-fz*speed*slip];
        this.add("wake",[x,this.floorAt(x,z)+.036,z],flow,.52+strength*.39,1.32+strength*.37,
          [.58,.74,.70],.54+strength*.15);
      } else if (type === "lava") {
        this.spray("ember",point,[drift[0],1,drift[2]],4,4.7*strength,FX_HEAT);
        this.add("vapor",point,drift,.34,.91,[.57,.27,.22],.47);
      } else {
        const dust = this.mission.ground.map(v => v*.78 + .23);
        this.add("dust",point,drift,.27 + strength*.18,this.range(.74,1.34),dust,type === "pavement" ? .28 : .49);
      }
    }
  }

  trackPrints(unit) {
    const track = unit.track ?? 0;
    const previous = this.trackContact.get(unit);
    const delta = track-(previous ?? track);
    if (previous===undefined || unit.hover || unit.hp<=0 || unit.jump?.stage==="air" || Math.abs(delta)>3.5) {
      this.trackContact.set(unit,track);
      return;
    }
    if (!this.floor || Math.abs(delta)<.94) return;
    this.trackContact.set(unit,track);
    const [fx,fz] = forward(unit.angle);
    const rear = Math.sign(delta)*1.28;
    const spacing = 1.10*(unit.vehicle?.scale?.[0] ?? 1);
    const direction = [fx,0,fz];
    for (let side=-1;side<=1;side+=2) {
      const x = unit.x-fx*rear+fz*spacing*side;
      const z = unit.z-fz*rear-fx*spacing*side;
      const material = this.surface(x,z);
      if (material!=="earth" && material!=="pavement") continue;
      const paved = material==="pavement" || (this.mission.city && this.mission.cityGeography.bridge(x,z));
      this.groundDecal("tread",x,z,direction,.59,7.8,
        paved ? FX_TREAD_PAVEMENT : FX_TREAD_GROUND,paved ? .25 : .47,material);
    }
  }

  trackThrust(unit,landing) {
    const [fx,fz] = forward(unit.angle);
    for (const end of [-1,1]) {
      for (const side of [-1,1]) {
        const x = unit.x + end*fx*1.74 + side*fz*1.21;
        const z = unit.z + end*fz*1.74 - side*fx*1.21;
        const type = this.surface(x,z);
        const drift = [end*fx + side*fz*.72,.46,end*fz - side*fx*.72];
        if (type === "water") {
          this.splash([x,this.mission.city ? this.floorAt(x,z)+.04 : -.06,z],normalized([drift[0],1.2,drift[2]]),6,.82);
        } else if (type === "lava") {
          this.spray("ember",[x,-.05,z],drift,6,5.2,FX_HEAT);
        } else {
          const dust = this.mission.ground.map(v => v*.78+.23);
          const floor = this.floorAt(x,z);
          this.add("dust",[x,floor+.10,z],drift,landing ? .51 : .37,this.range(.65,.96),dust,landing ? .66 : .49);
          if (type === "pavement" && landing) this.spray("spark",[x,floor+.075,z],drift,3,5.3,[1,.65,.26],.44);
        }
      }
    }
  }

  muzzle(point, direction, color, pulse, enemy, effect) {
    const [flash,speed,size,life] = Object.hasOwn(FX_WEAPON_MUZZLES,effect) ?
      FX_WEAPON_MUZZLES[effect] : ["muzzle",1.38,pulse ? .82 : .58,.125];
    this.add(flash,point,direction.map(n => n*speed),enemy && effect==="shot" ? .72 : size,life,color,1);
    const offset = point.map((v,i) => v + direction[i]*.3);
    this.add(pulse ? "ion" : "fire",offset,direction.map(n => n*3.2),pulse ? .19 : .32,.16,color,.79);
    this.spray(effect==="cryo" ? "ice" : "spark",offset,direction,enemy ? 4 : 8,pulse ? 12 : 18,color,.37);
    const vapor = effect==="cryo" || effect==="plasma";
    this.add(vapor ? "vapor" : "smoke",point,[direction[0]*1.4,.36+direction[1]*1.4,direction[2]*1.4],
      effect==="grenade" ? .48 : .31,.96,vapor ? colorScale(color,.51) : FX_SMOKE,.57);
  }

  grenadeTrail(point, velocity) {
    this.add("smoke",point,velocity,.20,.69,FX_SMOKE,.58);
  }

  impact(point, normal, surface, incoming, color, pulse, effect, markSize = 0) {
    if (surface === "air") return;
    const n = normal;
    const surfacePoint = point.map((v,i) => v + n[i]*.031);
    const incident = dot(incoming,n);
    const reflected = normalized(incoming.map((v,i) => v - n[i]*incident*1.65 + n[i]*.47));
    if (surface === "water") {
      this.splash(surfacePoint,reflected,pulse ? 20 : 13,pulse ? 1.48 : 1);
      return;
    }
    if (surface === "lava") {
      this.spray("ember",surfacePoint,reflected,pulse ? 26 : 17,10.4,FX_HEAT);
      this.add("vapor",surfacePoint,[0,.94,0],.44,1.1,[.56,.29,.23],.62);
      return;
    }
    if (surface === "earth") {
      const dust = this.mission.ground.map(v => v*.82 + .19);
      this.spray("debris",surfacePoint,reflected,pulse ? 15 : 9,8,dust);
      this.add("dust",surfacePoint,[reflected[0],.55,reflected[2]],.53,1.2,dust,.68);
    } else {
      const sparkColor = pulse || effect === "shot" ? color : [1,.67,.27];
      this.spray("spark",surfacePoint,reflected,pulse ? 21 : 15,effect === "shot" ? 22 : 16,sparkColor,effect === "shot" ? .46 : .65);
      this.add("smoke",surfacePoint,[n[0]*.72,.55+n[1]*.4,n[2]*.72],.21,.91,FX_SMOKE,.58);
    }
    this.add("flash",surfacePoint,[0,0,0],pulse ? .65 : effect === "shot" ? .52 : .37,.105,color,.83);
    if (effect === "pulse") {
      const ring = point.map((v,i) => v+n[i]*.13);
      this.add("pulseImpact",ring,[0,0,0],.56,.36,color,.83,n);
    } else if (pulse) this.add("ion",surfacePoint,[0,.22,0],.30,.29,color,.7);
    const mark = FX_IMPACT_MARKS[effect];
    if (!mark) return;
    const [type,size,life,tint,opacity] = mark;
    if (surface==="earth" || surface==="pavement") {
      const [x,y,z] = point;
      if (Math.abs(y-this.floorAt(x,z))<.055) this.groundDecal(type,x,z,FX_STILL,size,life,tint,opacity,surface);
    } else if (markSize>=.08) {
      this.add(type,surfacePoint,FX_STILL,Math.min(size,markSize),life,tint,opacity,normal);
    }
  }

  energyBurst(point, radius, life, color, accent, count) {
    // Shell and rings share the impact origin, but travel at different speeds.
    this.add("shell",point,FX_STILL,radius,life,color,.94);
    this.add("orbit",point,FX_STILL,radius*1.52,life*.86,accent,1,[0,1,0]);
    if (count>=16) this.add("orbit",point,FX_STILL,radius*1.26,life,accent,.85,[.48,.8,.36]);
    this.add("glint",point,FX_STILL,radius*1.38,life*.54,color,.95);
    // Golden-angle spacing avoids clusters of parallel streaks.
    const start = this.range(0,TAU);
    for (let i=0;i<count;i++) {
      const angle = start+i*2.399963;
      const rise = this.range(-.21,.97), radial = Math.sqrt(1-rise*rise);
      const speed = radius/life*this.range(2.2,4.6);
      const velocity = [Math.cos(angle)*radial*speed,rise*speed,Math.sin(angle)*radial*speed];
      this.add("comet",point,velocity,this.range(.008,.015)*radius,life*this.range(.6,1.3),i%3 ? color : accent);
    }
  }

  weaponImpact(weapon, point, normal, color = weapon.color, surface) {
    const offset = point.map((v,i) => v+normal[i]*.10);
    const {effect} = weapon;
    const supported = surface!=="water" && surface!=="lava" && surface!=="air";
    if (surface!=="water" && surface!=="air" && (effect==="grenade" || effect==="plasma")) {
      this.field?.blast(point,effect==="grenade" ? 1 : .86);
    }
    if (effect === "grenade") {
      this.energyBurst(offset,4.5,.51,color,[1,.32,.07],12);
      this.add("flash",offset,[0,.37,0],1.54,.22,color,.97);
      if (supported) this.add("blastWave",offset,FX_STILL,1.03,.47,color,.62,normal);
      this.add("blast",offset,[normal[0],1.8,normal[2]],.92,.55,color,.81);
      if (supported) this.spray("debris",offset,normal,16,12,[.41,.31,.24],1.12);
      this.add("thickSmoke",offset,[0,1.62,0],.79,1.86,[.29,.25,.23],.78);
    } else if (effect === "plasma") {
      this.energyBurst(offset,6,.68,color,[.09,1,.85],22);
      if (supported) this.add("pulseImpact",offset,FX_STILL,1.06,.53,color,.93,normal);
      this.add("detonation",offset,[0,.8,0],1.95,.28,color,.77);
      if (surface!=="water") this.spray("ember",offset,normal,19,12,color,1.3);
      this.add("vapor",offset,[0,.9,0],.74,1.15,colorScale(color,.55),.72);
    } else if (effect === "cryo") {
      this.energyBurst(offset,2.9,.78,color,[.45,.95,1],16);
      this.add("smoke",offset,[0,.4,0],.84,1.02,colorScale(color,.78),.81);
      if (surface!=="lava") this.spray("ice",offset,normal,16,9,color,1.1);
      if (supported) this.add("pulseImpact",offset,FX_STILL,.49,.42,color,.68,normal);
    } else if (effect === "rail") {
      this.add("glint",offset,FX_STILL,3.8,.24,color,1);
      if (supported) {
        this.add("pulseImpact",offset,FX_STILL,.48,.29,color,.91,normal);
        this.spray("spark",offset,normal,9,23,color,.34);
      }
    }
  }

  explosion(point, large, vehicle = false) {
    const scale = large ? 1.48 : vehicle ? 1.42 : 1;
    if (this.field && this.surface(point[0],point[2])!=="water") this.field.blast(point,scale);
    const [x,y,z] = point;
    if (vehicle) this.add("detonation",point,[0,.9,0],4.7*scale,.38,[1,.58,.23],.92);
    else this.add("flash",point,[0,.45,0],2.62*scale,.30,[1,.72,.39],1);
    this.add("blast",point,[0,2.0,0],1.9*scale,vehicle ? .98 : .78,[1,.59,.23],.85);
    this.spray("spark",point,[0,.78,0],large ? 60 : 43,24*scale,FX_HEAT,1.66);
    this.spray("debris",point,[0,.78,0],large ? 27 : 20,14*scale,[.32,.29,.26],1.36);
    const lobes = vehicle ? 12 : 9;
    for (let i=0;i<lobes;i++) {
      const angle = i*TAU/lobes+this.range(-.24,.24), radius = this.range(.32,vehicle ? 1.55 : .95)*scale;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const offset = [x+dx*radius,y+this.range(-.29,.53),z+dz*radius];
      const tint = i%3 === 0 ? [1,.74,.38] : [1,.44,.14];
      this.add("blast",offset,[dx*this.range(1,3.2),this.range(.8,vehicle ? 4.7 : 3.1),dz*this.range(1,3.2)],
        this.range(.72,vehicle ? 2.0 : 1.49)*scale,this.range(.39,vehicle ? 1.0 : .82),tint,.68);
    }
    for (let i=0;i<14;i++) {
      const angle = i*TAU/14, radius = this.range(.56,1.82)*scale;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const offset = [x+dx*radius,Math.max(this.floorAt(x,z)+.12,y+this.range(-.62,.92)),z+dz*radius];
      const speed = this.range(.85,2.4)*scale;
      this.add("thickSmoke",offset,[dx*speed+.28,this.range(.82,vehicle ? 4.2 : 2.85),dz*speed-.17],
        this.range(.56,vehicle ? 1.68 : 1.36)*scale,this.range(2.6,5.1),colorScale([.132,.127,.132],this.range(.71,1.21)),.97);
    }
    const ground = this.floorAt(x,z);
    const material = this.surface(x,z);
    if (material === "water") this.splash([x,ground+.04,z],[0,1,0],large ? 22 : 16,scale);
    else {
      const normal = this.floor?.normalAt?.(x,z) ?? [0,1,0];
      if (vehicle) this.add("blastWave",[x,ground+.37,z],[0,0,0],2.5*scale,.78,[1,.71,.36],.87,normal);
      else this.add("shock",[x,ground+.10,z],[0,0,0],1.72*scale,.63,[1,.56,.26],.66,normal);
      if (material !== "lava") {
        this.groundDecal("scorch",x,z,FX_STILL,(vehicle ? 1.35 : .68)*scale,15,FX_SCORCH,.60,material);
        const dust = colorScale(this.mission.ground,1.36);
        this.add("dust",[x,ground+.43,z],[.68,.51,-.42],2.16*scale,1.66,dust,.72);
        if (vehicle) {
          for (let i=0;i<8;i++) {
            const angle = i*TAU/8+this.range(-.18,.18);
            const dx = Math.cos(angle), dz = Math.sin(angle);
            const px = x+dx*scale, pz = z+dz*scale;
            this.add("dust",[px,this.floorAt(px,pz)+.17,pz],[dx*5,.36,dz*5],
              this.range(.7,1.1)*scale,this.range(.78,1.21),dust,.53);
          }
        }
      }
    }
    this.energyBurst(point,(vehicle ? 5.2 : 3.3)*scale,vehicle ? .78 : .58,[1,.28,.045],
      vehicle ? [.12,.68,1] : [1,.68,.18],vehicle ? 32 : 12);
    if (CINEMA.ground && material!=="water" && material!=="lava") {
      const strength = scale*CINEMA.ground;
      for (let i=0;i<Math.round(16*CINEMA.ground);i++) {
        const a = i*2.399963, speed = (6+i%5)*strength;
        const v = [Math.cos(a)*speed,.7+i%3,Math.sin(a)*speed];
        this.add("dust",[x,ground+.22,z],v,.69*scale,1.18,[.53,.34,.19],.66);
        this.add("debris",[x,ground+.32,z],[v[0],3+i%7,v[2]],.115*scale,1.34,[.26,.15,.075]);
      }
    }
    this.fires.push({point,scale,age:0,life:large ? 8.8 : 6.6,next:0,
      bursts:large ? [.15,.41,.67] : [.17,.43]});
    if (this.fires.length > 10) this.fires.shift();
  }

  update(dt) {
    for (let i=this.live.length-1;i>=0;i--) {
      const p = this.live[i], style = p.style;
      p.age += dt;
      if (style.advected) {
        const damp = Math.exp(-style.drag*dt);
        p.x += p.vx*dt;
        p.z += p.vz*dt;
        p.vx *= damp;
        p.vz *= damp;
        if (this.surface(p.x,p.z) !== "water") p.age = p.life;
      } else if (!style.surface && p.age < p.life) {
        const damp = Math.exp(-(style.drag ?? 0)*dt);
        p.vx *= damp;
        p.vy = p.vy*damp + ((style.lift ?? 0)-(style.gravity ?? 0))*dt;
        p.vz *= damp;
        p.x += p.vx*dt;
        p.y += p.vy*dt;
        p.z += p.vz*dt;
        p.angle += p.spin*dt;
        if (style.gravity && p.vy < 0) {
          const surface = this.surface(p.x,p.z);
          const wet = surface === "water" || surface === "lava";
          const level = this.floorAt(p.x,p.z);
          if (p.y <= level) {
            if (style.splash && surface === "water" && p.seed % 3 < .52) {
              this.add("ripple",[p.x,-.078,p.z],[0,0,0],.10,.44,FX_WATER,.27);
            }
            if (style.bounce && !wet && p.bounces < 2 && Math.abs(p.vy) > .9) {
              p.bounces++;
              p.y = level+.014;
              p.vy *= -style.bounce;
              p.vx *= .57;
              p.vz *= .57;
            } else p.age = p.life;
          }
        }
      }
      if (p.age >= p.life) this.free.push(this.remove(i));
    }
    this.field?.update(dt);
    this.fires = this.fires.filter(fire => {
      fire.age += dt;
      if (fire.age >= fire.life) return false;
      if (fire.bursts.length && fire.age >= fire.bursts[0]) {
        fire.bursts.shift();
        const [x,y,z] = fire.point, scale = fire.scale;
        const flare = [x+this.range(-1.09,1.09)*scale,y+this.range(.05,.62),z+this.range(-1.09,1.09)*scale];
        this.add("blast",flare,[this.range(-.54,.54),1.17,this.range(-.54,.54)],.79*scale,.47,
          [1,.53,.23],.59);
        this.spray("ember",flare,[0,.9,0],7,9.3*scale,FX_HEAT,1.12);
        if (CINEMA.chain) {
          const angle = fire.bursts.length*2.4+x+z;
          const radius = scale*CINEMA.chain;
          const center = [x+Math.cos(angle)*radius*1.7,y+radius*.52,z+Math.sin(angle)*radius*1.7];
          const hot = fire.bursts.length%2 ? [1,.23,.035] : [1,.63,.08];
          this.add("afterglow",center,[0,1.4,0],radius*2.6,.57,hot,.88);
          this.add("blast",center,[0,2.1,0],radius*1.64,.63,hot,.8);
          this.add("ion",center,FX_STILL,radius,.44,hot,.9);
          this.spray("spark",center,FX_UP,12,16*radius,hot,1.3);
        }
      }
      if (fire.age >= fire.next) {
        const [x,y,z] = fire.point, scale = fire.scale;
        fire.next = fire.age+this.range(.15,.25);
        const heat = 1-fire.age/fire.life;
        this.add("thickSmoke",[x+this.range(-.86,.86)*scale,y,z+this.range(-.86,.86)*scale],
          [.42,this.range(.88,1.67),-.19],(.57+.46*heat)*scale,this.range(2.9,4.2),
          [.112,.109,.117],.87*heat);
        if (heat > .29) this.add("fire",[x,y-.26,z],[.16,.89,.14],.64*scale,.46,FX_HEAT,.76*heat);
      }
      return true;
    });
  }
}

function particleSize(p) {
  if (p.style.wave) return p.size*(1-.82*(1-p.age/p.life)**3);
  return p.size * (1 + p.age/p.life*(p.style.growth ?? 0));
}

function particleOpacity(p) {
  const age = p.age/p.life;
  if (p.style.wave) return p.opacity*(1-age*age);
  if (p.style.light) return p.opacity*Math.pow(1-age,1.35);
  if (p.style.decalLimit) return p.opacity*(1-clamp((age-.60)/.40,0,1));
  const fadeIn = p.style.shape === 0 ? clamp(.28+age*7,0,1) : 1;
  return p.opacity*fadeIn*Math.pow(1-age,p.style.streak ? .61 : 1.24);
}

function weatherParticleRate(weather) {
  if (weather?.profile==="snow") return 51;
  if (weather?.profile==="leaves" || weather?.profile==="embers") return 13;
  return weather?.profile === "rain" ? 96 : weather?.profile === "dust" ? 12 : 0;
}

function spawnWeather(particles,weather,camera,amount,random = particles.random,incoming = false) {
  const {eye,front,right,up,zoom} = camera;
  const rain = weather.profile === "rain";
  const wind = weather.wind;
  const color = rain ? [.62,.73,.84] : [.55,.42,.29];
  for (let i=0;i<amount;i++) {
    const distance = lerp(4,32,random());
    const dx = (random()*2-1)*distance/zoom[0];
    const dy = (rain && incoming ? lerp(.35,1.28,random()) : random()*2-1)*distance/zoom[1];
    const point = eye.map((value,axis) => value+front[axis]*distance+right[axis]*dx+up[axis]*dy);
    if (point[1] < particles.floorAt(point[0],point[2])+.3) continue;
    if (weather.profile==="snow") {
      particles.add("snow",point,[wind*1.27,-1.62-random(),-.4],lerp(.044,.094,random()),2.8,[.92,.96,1],.91);
    } else if (weather.profile==="leaves") {
      particles.add("leaves",point,[wind*2,-1.72-random(),-.5],.115,3.2,[.94,.26+.35*random(),.04],.94);
    } else if (weather.profile==="embers") {
      particles.add("embers",point,[wind,1+random(),-.5],.076,2.4,[1,.255,.035],.88);
    } else if (rain) {
      particles.add("droplet",point,[1.6*wind,-lerp(11,17,random()),-.6*wind],
        lerp(.018,.034,random()),1.2,color,lerp(.24,.56,random()));
    } else {
      particles.add("dust",point,[2.8*wind,lerp(-.18,.34,random()),-1.1*wind],
        lerp(.32,1.0,random()),lerp(1.3,2.4,random()),color,lerp(.16,.33,random()));
    }
  }
}
