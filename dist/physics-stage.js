"use strict";

// Both builds use these camera poses and the same 60 Hz scripted inputs.
const PHYSICS_SHOTS = {
  ramp:["Zawieszenie",[-16,2.7,-23],[-8,1.2,-22],90,0,"side"],
  drive:["Silnik i błoto",[-12.6,1.9,-28],[-8,1.1,-21.6],90,0,"side"],
  gun:["Odrzut",[-16,3.8,-17],[-8,1.9,-19],34,1,"side"],
  bounce:["Rykoszet",[-15,2.1,-20],[-8,1.3,-21],59,0,"side"],
  armor:["Uszkodzenia",[-13.4,2.1,-23],[-8,1.1,-22],138,0,"side"],
  wreck:["Detonacja",[0,3.9,-15],[10,2.4,-5],84,4,"turret"]
};

class PhysicsRange extends BattlefieldRange {
  choose(id,options = {}) {
    this.id = id;
    const [,eye,target,tick,weapon,zone] = PHYSICS_SHOTS[id];
    this.options = {weapon,zone,force:1,recoil:1,enhanced:true,camera:"fixed",...options};
    this.keyTick = tick;
    this.mission = {...this.mission,...MAP_LIGHTING_PRESETS[id==="wreck" ? "night" : id==="drive" ? "sunset" : "clear"]};
    const r = this.renderer;
    r.setEnvironment(this.mission);
    this.rain = 0;
    this.reset("storm");
    this.pose(eye,normalized(sub(target,eye)));
    r.graphics?.reset();
    this.field.wet = id==="drive" ? .79 : 0;
    this.surface = id==="ramp" ? {heightAt:(x,z) => r.surface.heightAt(x,z)+this.bump(x,z)} : r.surface;
    this.rig = this.options.enhanced && typeof CombatPhysics!=="undefined" ?
      new CombatPhysics(this.sim,this.fx,this.wrecks,this.surface,this.options) : null;
    this.sim.physics = this.rig;
    this.sim.onEffect = (type,...args) => {
      if (type==="wreck") {
        this.wrecks.burst(args[0],this.sim.time,1,args[1],r.surface);
        this.rig?.destroy(...args);
      } else if (typeof this.fx[type]==="function") this.fx[type](...args);
    };
    this.flight = this.lastFlight = null;
    this.scars = 0;
    this.position(0);
    if (id==="wreck" || id==="gun") this.sim.player.aim = Math.atan2(18,17);
    if (this.rig && id==="drive") this.rig.state(this.sim.player).mud = .54;
  }

  pose(eye,front) {
    const right = normalized(cross([0,1,0],front));
    Object.assign(this.renderer,{eye:[...eye],front,right,up:cross(front,right)});
  }

  bump(x,z) {
    const d = Math.abs(z+(x < -8 ? 21 : 24));
    return Math.max(0,Math.min(.92,1.22-d*.41));
  }

  position(t) {
    const p = this.sim.player;
    const drive = this.id==="ramp" || this.id==="drive";
    p.speed = drive ? (this.id==="drive" ? 11 : 4) : 0;
    p.track = p.speed*t;
    p.z = -22+p.speed*(t-1.5);
    p.groundY = this.renderer.surface.heightAt(p.x,p.z);
    if (this.id==="ramp") {
      const h = (x,z) => this.bump(p.x+x,p.z+z);
      p.groundY += (h(-1,0)+h(1,0)+h(-1,3)+h(1,-3))*.25;
    }
  }

  launch() {
    const {player:p,enemies:[enemy],time} = this.sim;
    const {weapon,zone} = this.options;
    const target = this.id==="wreck" || this.id==="gun" ? enemy : p;
    const y = target.groundY ?? 0;
    const point = target===p ? [-9.81,y+(zone==="turret"?1.94:zone==="track"?.51:1.04),-22+this.scars*.68-.58] :
      [10+(zone==="side"?-.7:0),y+(zone==="turret"?1.4:zone==="track"?.38:.86),-5.8];
    if (zone==="turret" && target===p) point[0] = -9.12;
    const normal = target===p ? [-1,0,0] : [0,0,-1];
    let start;
    if (target===enemy) {
      p.aim = Math.atan2(point[0]-p.x,point[2]-p.z);
      p.lastShot = time;
      p.weapon = weapon;
      p.lastBarrel = -1;
      const base = is09GunBase(p,time,-1);
      start = base.map((v,i)=>v+gunDirection(p)[i]*PLAYER_GUN_LENGTH);
    } else start = this.id==="bounce" ? [-13,2,-40] : [-26,3,-23];
    const bearing = normalized(sub(point,start));
    const w = WEAPONS[weapon];
    this.fx.muzzle(start,bearing,w.color,weapon!==0,target===p,w.effect);
    this.flight = {start,point,normal,target,bearing,weapon:w,color:w.color,enemy:target===p,
      power:(this.id==="wreck" ? 1000 : 19)*this.options.force,age:0,traveled:0,x:start[0],y:start[1],z:start[2]};
    this.scars++;
  }

  step() {
    const dt = 1/60, {sim,fx,wrecks,renderer:r} = this;
    sim.time = this.tick*dt;
    this.position(sim.time);
    if ((this.tick===30 && this.id!=="ramp" && this.id!=="drive") || this.id==="armor" && (this.tick===60 || this.tick===90)) this.launch();
    const f = this.flight;
    if (f) {
      const u = ++f.age/24;
      const pos = f.start.map((v,i)=>lerp(v,f.point[i],u));
      if (f.weapon.gravity) pos[1] += 5*u*(1-u);
      [f.x,f.y,f.z] = pos;
      f.traveled = Math.hypot(...sub(pos,f.start));
      if (u>=1) {
        this.lastFlight = f;
        sim.impact(f,{unit:f.target,normal:f.normal,point:f.point,surface:"metal"});
        this.flight = null;
      }
    }
    if (sim.shots.length) sim.updateShots(dt);
    this.rig?.update(dt);
    wrecks.update(dt,r.surface,fx,r.solidIndex);
    fx.update(dt);
    this.tick++;
  }

  render(tick = this.keyTick) {
    if (tick<this.tick) this.choose(this.id,this.options);
    while (this.tick<tick) this.step();
    const {sim,mesh,effects,renderer:r,rig,fx} = this;
    const p = sim.player, time = this.tick/60;
    mesh.clear();
    effects.clear();
    if (this.id==="ramp") for (const x of [-9.45,-6.55]) for (let i=0;i<32;i++) {
      const z = (x<-8?-21:-24)+(i-15.5)*.19;
      const h = this.bump(x,z);
      mesh.block(x,r.surface.heightAt(x,z)+h*.5,z,1.31,h+.01,.192,
        i%5 ? [.24,.25,.26] : [.88,.51,.08],0,1,MATERIAL.platedSteel);
    }
    for (const unit of [p,...sim.enemies]) if (unit.hp>0) {
      if (rig) rig.draw(mesh,unit,time,unit===p,0);
      else drawTank(mesh,unit,time,unit===p,0,undefined,this.surface);
    }
    drawActiveProjectiles(effects,this.flight ? [this.flight,...sim.shots] : sim.shots,[],time);
    r.drawDestructibles(mesh);
    this.wrecks.draw(mesh,r.surface,p);
    this.field.draw(mesh);
    rig?.drawWorld(mesh);
    if (this.options.camera==="projectile" && (this.flight || this.lastFlight)) {
      const f = this.flight ?? this.lastFlight;
      this.pose([f.x-f.bearing[0]*3,f.y+.55,f.z-f.bearing[2]*3],f.bearing);
    } else if (this.options.camera==="chase") {
      r.camera(p,p.aim,false,.21,null,p.groundY);
      rig?.camera(r,p,false);
    }
    r.render(mesh,effects,time,fx.live,p,false);
  }
}
