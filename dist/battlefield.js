"use strict";

// Mission-local field state. Positions are in metres, simulation time in seconds.
class LivingBattlefield {
  constructor(renderer,particles,wrecks,network = false) {
    this.renderer = renderer;
    this.fx = particles;
    this.wrecks = wrecks;
    this.surface = renderer.surface;
    this.originalHeight = this.surface.heightAt;
    this.baseHeight = this.originalHeight.bind(this.surface);
    this.forest = renderer.forestField;
    this.random = randomFrom(0x75b1);
    this.time = this.rainCarry = this.next = this.rain = this.flash = 0;
    this.wind = particles.mission.weather?.wind ?? 1;
    this.wet = particles.mission.weather?.wetness ?? 0;
    this.craters = [];
    this.trees = [];
    this.fires = [];
    this.scars = [];
    this.waves = [];
    this.damaged = new Map();
    this.removed = new Set();
    this.char = new Float32Array(32);
    this.holes = new Float32Array(64);
    this.ripples = new Float32Array(16);
    this.pressure = new Float32Array(4);
    if (this.forest) this.forest.removed = this.removed;
    if (!network) this.surface.heightAt = (x,z) => this.baseHeight(x,z)+this.depth(x,z);
    renderer.battlefield = particles.field = wrecks.field = this;
  }

  dispose() {
    this.surface.heightAt = this.originalHeight;
    if (this.forest) {
      this.forest.removed = null;
      this.invalidate();
    }
    this.renderer.battlefield = this.fx.field = this.wrecks.field = null;
  }

  invalidate(key) {
    const r = this.renderer;
    for (const [id,entry] of r.forestBuffers ?? []) {
      if (key && !id.startsWith(key+":")) continue;
      r.gl.deleteBuffer(entry.buffer);
      r.forestBytes -= entry.bytes;
      r.forestBuffers.delete(id);
    }
  }

  profile(t,r) {
    return r*(-.24*Math.max(0,1-t*t)**2+.066*Math.max(0,1-Math.abs(t-.89)*6.5));
  }

  depth(x,z) {
    return this.depthInCrater(x,z) || this.world?.rutDepth(x,z) || 0;
  }

  depthInCrater(x,z) {
    for (const c of this.craters) {
      const d = (x-c.x)**2+(z-c.z)**2;
      if (d<c.r*c.r*1.12) return this.profile(Math.sqrt(d)/c.r,c.r)*(c.intensity ?? 1);
    }
    return 0;
  }

  excavate(x,z,r) {
    let intensity = 1, prior;
    if (this.evolution) {
      prior = this.craters.find(c=>Math.hypot(x-c.x,z-c.z)<.64*c.r);
      if (prior) {
        intensity = Math.min(1.65,prior.intensity+.24);
        if (intensity===prior.intensity) return;
        ({x,z,r}=prior);
      }
    }
    if (this.fx.surface(x,z)!=="earth" || this.craters.some(c => c!==prior && Math.hypot(x-c.x,z-c.z)<(c.r+r)*1.1)) return;
    for (let i=0;i<12;i++) {
      const angle = i*TAU/12;
      if (this.fx.surface(x+r*Math.cos(angle),z+r*Math.sin(angle))!=="earth") return;
    }
    const mesh = new Mesh(), rand = this.random;
    const ring = (t,i) => {
      const a = i*TAU/32, px = x+r*t*Math.cos(a), pz = z+r*t*Math.sin(a);
      return [px,this.baseHeight(px,pz)+this.profile(t,r)*intensity+.012,pz];
    };
    let last = 0;
    for (const t of [.22,.43,.63,.77,.89,1,1.08]) {
      for (let i=0;i<32;i++) {
        const color = colorScale([.38,.215,.106],(.26+t*.82)*(.64+rand()*.63));
        const a = ring(last,i), b = ring(last,i+1), c = ring(t,i+1), d = ring(t,i);
        if (last) mesh.quad(a,b,c,d,color,MATERIAL.concrete);
        else mesh.triangle(a,c,d,color,MATERIAL.concrete);
        if (t===.89) mesh.block(...d,.09+rand()*.31,.06+rand()*.21,.19,color,i,.56,MATERIAL.stone);
      }
      last = t;
    }
    if (prior) this.craters.splice(this.craters.indexOf(prior),1);
    this.craters.push({x,z,r,intensity,vertices:mesh.vertices});
    if (this.evolution && this.craters.length>16) this.evolution.archive(this.craters.shift());
    if (!this.evolution && this.craters.length>6) this.craters.shift();
    this.craters.forEach((c,i) => this.holes.set([c.x,c.z,c.r,this.baseHeight(c.x,c.z)+3.3],4*i));
  }

  topple(x,z,radius,vehicle=false) {
    if (!this.forest) return;
    const span = FOREST_TILE_SPAN;
    for (let ix=Math.floor((x-radius)/span);ix<=Math.floor((x+radius)/span);ix++) {
      for (let iz=Math.floor((z-radius)/span);iz<=Math.floor((z+radius)/span);iz++) {
        const key = ix+":"+iz;
        const tile = this.forest.tiles.get(key) ?? this.forest.makeTile(ix,iz,span);
        let cleared = false;
        for (const plant of tile.brush ?? []) {
          if (Math.hypot(plant.x-x,plant.z-z)>radius || this.removed.has(plant.id)) continue;
          this.evolution?.flatten(plant,x,z,vehicle);
          this.removed.add(plant.id);
          cleared = true;
        }
        if (cleared) this.invalidate(key);
        for (const plant of tile.plants) {
          const dx = plant.x-x, dz = plant.z-z, distance = Math.hypot(dx,dz);
          if ((vehicle && plant.size>(this.evolution?.ramLimit ?? 6.7)) || distance>radius || this.removed.has(plant.seed)) continue;
          this.removed.add(plant.seed);
          this.invalidate(key);
          const mesh = new Mesh();
          drawForestTree(mesh,plant,1);
          const angle = this.evolution?.fallAngle(dx,dz,vehicle) ?? Math.atan2(dz,dx);
          const tree = {plant,base:mesh.vertices,pose:mesh.vertices.slice(),dx:Math.cos(angle),dz:Math.sin(angle),
            start:this.time+distance*.029,duration:.85+plant.size*.046};
          if (this.evolution) {
            tree.pivot = Math.min(1.48,plant.size*(vehicle?.105:.16));
            for (let k=1;k<tree.base.length;k+=VERTEX_SIZE)
              tree.base[k]=Math.max(tree.base[k],plant.y+tree.pivot);
          }
          this.trees.push(tree);
          if (this.trees.length>20) { const old=this.trees.shift(); this.evolution?.log(old); }
          for (let i=0;i<3;i++) {
            const branch = new Mesh(), a = [plant.x,plant.y+plant.size*.46+i*.45,plant.z];
            branch.cylinder(a,[a[0]+Math.cos(i*2),a[1]+.55,a[2]+Math.sin(i*2)],.081,.018,[.24,.13,.06],MATERIAL.bark,5);
            this.wrecks.launch(branch.vertices,[x,plant.y,z],.56,[tree.dx,0,tree.dz]);
          }
        }
      }
    }
  }

  treePose(t) {
    if (t.landed) return;
    const f = clamp((this.time-t.start)/t.duration,0,1);
    const pivot = t.pivot ?? .34;
    const angle = f*f*1.53, c = Math.cos(angle), s = Math.sin(angle);
    const {plant:p,dx,dz,base,pose} = t;
    for (let k=0;k<base.length;k+=VERTEX_SIZE) {
      const h = base[k+1]-p.y-pivot, u = (base[k]-p.x)*dx+(base[k+2]-p.z)*dz;
      const shift = u*(c-1)+h*s;
      pose[k] = base[k]+dx*shift;
      pose[k+1] = p.y+pivot+h*c-u*s-(pivot-.34)*f*f;
      pose[k+2] = base[k+2]+dz*shift;
      const n = base[k+6]*dx+base[k+8]*dz, bend = n*(c-1)+base[k+7]*s;
      pose[k+6] = base[k+6]+dx*bend;
      pose[k+7] = base[k+7]*c-n*s;
      pose[k+8] = base[k+8]+dz*bend;
      pose[k+12] = base[k+12]*(1-f);
    }
    t.landed = f===1;
  }

  ignite(x,z,generation = 0) {
    if ((this.world && this.world.fuel<.045) || this.rain>.7 || this.fires.length>=24 || this.fx.surface(x,z)!=="earth" ||
        this.scars.some(p => Math.hypot(x-p.x,z-p.z)<1.55)) return;
    const tree = this.trees.find(t => Math.hypot(x-t.plant.x,z-t.plant.z)<2);
    const fire = {x,z,y:this.surface.heightAt(x,z),age:0,generation,height:tree ? 2.8 : 1.35,
      next:0,spread:.72+this.random()*.6,life:5+this.random()*4};
    this.fires.push(fire);
    this.scars.push(fire);
    if (!this.world && this.scars.length>64) this.scars.shift();
  }

  wave(x,z,strength) {
    this.waves.unshift({x,z,strength,time:this.time});
    // Keep an impact front alive while the vehicle continues to shed wakes.
    if (this.waves.length>4) {
      const oldest = this.waves[4];
      const preserve = oldest.strength>.8 && this.time-oldest.time<2.8 && strength<.8;
      this.waves.splice(preserve ? 3 : 4,1);
    }
  }

  blast([x,y,z],scale) {
    const floor = this.baseHeight(x,z);
    if (y-floor>6) return;
    this.world?.startle(x,y,z);
    this.shock = {x,z,start:this.time,scale};
    this.physics?.blast(x,z,scale);
    const material = this.fx.surface(x,z);
    if (material==="water") {
      this.wave(x,z,scale);
      if (scale<.9) return;
      const foam = [.81,.94,1];
      for (const radius of [.91,1.27]) {
        this.fx.add("ripple",[x,floor+.09,z],FX_STILL,radius*scale,1.95,foam,.99);
      }
      for (let i=0;i<14;i++) {
        const a = i*TAU/14;
        const vx = Math.cos(a), vz = Math.sin(a);
        this.fx.add("vapor",[x+vx*.26,floor+.14,z+vz*.26],[vx*2.7,1.8+i%4,vz*2.7],.52*scale,1.18,foam,.73);
        this.fx.add("droplet",[x,floor+.16,z],[vx*3.8,11+i%6,vz*3.8],.088,1.35,foam,.94);
      }
      for (let i=0;i<22;i++) {
        const a = i*2.4, speed = 1+this.random()*4;
        this.fx.add("spray",[x,floor+.28,z],[Math.cos(a)*speed,5+this.random()*10,Math.sin(a)*speed],
          .12+this.random()*.33,1.56,[.59,.88,1],.84);
      }
      return;
    }
    if (material==="lava") return;
    this.topple(x,z,scale*4.85);
    this.excavate(x,z,2.38*scale);
    for (let i=0;i<5;i++) this.ignite(x+Math.cos(i*TAU/5)*scale*2.42,z+Math.sin(i*TAU/5)*scale*2.42);
    for (const p of this.renderer.destructibles) {
      if (p.hp>0 && p.name==="Hangar" && x>p.min[0]-3 && x<p.max[0]+3 && z>p.min[2]-3 && z<p.max[2]+3)
        this.burnWall(p);
    }
  }

  burnWall(p) {
    if (this.fires.length>=24 || this.fires.some(f => f.wall===p)) return;
    this.fires.push({x:p.x,z:p.min[2]-.18,y:p.groundY+.35,wall:p,age:0,generation:0,height:3.4,next:0,spread:1,life:9});
  }

  damageBuilding(p) {
    const mesh = new Mesh(), blast = [p.x,p.groundY+3,p.min[2]];
    let fragments = 0;
    for (const {start,end} of p.parts) {
      const piece = p.vertices.slice(start,end);
      const {center} = chunkBounds([piece]);
      if (center[0]>p.x && center[1]>p.groundY+1) {
        if (fragments++<10) this.wrecks.launch(piece,blast,.47,[.8,0,-1]);
        continue;
      }
      for (let i=0;i<piece.length;i+=VERTEX_SIZE) {
        const f = clamp((piece[i]-p.x)/(p.max[0]-p.x),0,1);
        const h = piece[i+1]-p.groundY;
        piece[i+1] -= Math.max(0,h-1.6)*f*.84;
        for (let j=3;j<=5;j++) piece[i+j] *= .76-.54*f;
      }
      mesh.append(piece);
    }
    this.damaged.set(p,mesh.vertices);
    this.burnWall(p);
  }

  update(dt) {
    this.time += dt;
    if (this.world) this.world.update(dt);
    else {
      const phase = this.fastWeather ? this.time : this.time%108;
      const swell = this.fastWeather ? phase/2.5 : Math.min((phase-27)/18,(92-phase)/18);
      this.rain = this.stormOverride ?? clamp(swell,0,1);
      if (this.fx.mission.lava) this.rain = 0;
      this.wet = Math.max(this.fx.mission.weather?.wetness ?? 0,clamp(this.wet+dt*(this.rain*.48-.04),0,1));
    }
    const strike = (this.time+3.1)%6.3;
    this.flash = this.renderer.reduceMotion ? 0 : (this.world?.storm ?? this.rain)*Math.max(0,1-strike*4.4);
    this.rainCarry += dt*this.rain*172;
    const drops = Math.floor(this.rainCarry);
    this.rainCarry -= drops;
    if (drops && this.renderer.eye) spawnWeather(this.fx,{profile:"rain",wind:this.wind},this.renderer,drops,this.random,true);
    if (this.shock) {
      const age = this.time-this.shock.start;
      this.pressure.set([this.shock.x,this.shock.z,age*14*this.shock.scale,Math.max(0,1-age)]);
    }
    this.waves.forEach((wave,i) => {
      const age = this.time-wave.time;
      this.ripples.set([wave.x,wave.z,age*5,wave.strength*Math.max(0,1-age/2.8)],4*i);
    });
    if (this.time>=this.next) {
      this.next = this.time+.12;
      for (const p of this.renderer.destructibles) {
        if (p.name==="Hangar" && p.hp>0 && p.hp<=p.maxHp*.55 && !this.damaged.has(p)) this.damageBuilding(p);
      }
    }
    this.fires = this.fires.filter(f => f.age<f.life);
    for (const f of this.fires) {
      const fuel = this.world?.fuel ?? 1;
      f.age += dt*(1+this.rain*3+Math.max(0,1-fuel)*1.7);
      if (f.age>=f.spread && f.generation<(this.world ? Math.floor(fuel*(4+Math.abs(this.wind)*2)) : 3) && this.rain<.55) {
        f.spread = Infinity;
        const angle = (this.random()-.5)*(Math.abs(this.wind)<.1 ? TAU : 1.94/(this.world ? .65+Math.abs(this.wind) : 1))+(this.wind<0 ? Math.PI : 0);
        const x = f.x+Math.cos(angle)*2.46, z = f.z+Math.sin(angle)*2.46;
        this.ignite(x,z,f.generation+1);
        if (!f.wall) {
          this.topple(x,z,1.9);
          for (const p of this.renderer.destructibles) {
            if (p.name==="Hangar" && p.hp>0 && x>p.min[0]-2 && x<p.max[0]+2 && z>p.min[2]-2 && z<p.max[2]+2) this.burnWall(p);
          }
        }
      }
      if (f.age<f.next) continue;
      f.next = f.age+.14+this.random()*.09;
      const h = f.height*(this.world ? .45+fuel : 1)*clamp(f.life-f.age+.1,.05,1);
      const point = [f.x+this.random()-.5,f.y+.43,f.z+this.random()-.5];
      this.fx.add("flame",point,[this.wind*.76,h*1.65,-.26],h*(.41+this.random()*.31),.69,[1,.29,.035],.98);
      if (this.random()<.54) this.fx.add("plume",[f.x,f.y+h*.95,f.z],[this.wind*1.72,1.67,-.38],
        h*.68,3.2,[.12,.105,.1],.8);
      if (this.random()<.4) this.fx.add("ember",point,[this.wind,3+this.random()*4,-.54],.046,1.38,FX_HEAT);
    }
  }

  draw(mesh) {
    this.world?.draw(mesh);
    this.evolution?.draw(mesh);
    for (const c of this.craters) mesh.append(c.vertices);
    for (const t of this.trees) {
      if (!near(t.plant,{x:this.renderer.eye[0],z:this.renderer.eye[2]},105)) continue;
      this.treePose(t);
      mesh.append(t.pose);
      const {x,y,z} = t.plant;
      const cut = y+(t.pivot ?? .56);
      mesh.cylinder([x,y-.15,z],[x,cut,z],.32,.22,[.21,.117,.06],MATERIAL.bark,7);
      if (t.pivot) {
        mesh.cylinder([x,cut,z],[x,cut+.031,z],.198,.19,[.67,.43,.21],MATERIAL.stone,7);
        for (let i=0;i<5;i++) {
          const u=x+.15*Math.sin(i*1.26), v=z+.15*Math.cos(i*1.26);
          mesh.cylinder([u,cut,v],[u+.038,cut+.11+.034*i,v],.056,.008,[.54,.35,.17],MATERIAL.stone,4);
        }
      }
    }
    // Two burn centres per vec4. Keep shader work bounded in long missions.
    this.char.fill(0);
    let sites = this.scars;
    if (this.world && sites.length>16) {
      const [x,,z] = this.renderer.eye;
      const distance = p => (p.x-x)**2+(p.z-z)**2;
      sites = sites.slice().sort((a,b)=>distance(a)-distance(b)).slice(0,16);
    }
    const start = Math.max(0,sites.length-16);
    for (let i=start;i<sites.length;i++) {
      const f = sites[i];
      this.char.set([f.x,f.z],2*(i-start));
    }
  }
}
