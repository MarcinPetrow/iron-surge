"use strict";

// Coordinates and event times are shared with the phase 9 capture harness.
const FIELD_SHOTS = {
  forest:["Las",[-10,7,-24],[-23,4,-17],[-24,-17],105],
  crater:["Krater",[1,9,-16],[2,0,-22],[2,-22],654],
  fire:["Pożar",[-11,4,-5],[-23,3,-12],[-23,-12],265],
  hangar:["Hangar",[34,6,-31],[32,3,-14],[31,-19],120],
  water:["Woda",[8,5,5],[4,1,16],[4,16],35],
  storm:["Burza",[-17,4,-28],[-8,1.4,-22],null,194],
  wreck:["Wrak",[1,5,-15],[10,1,-5],null,570]
};

class BattlefieldRange {
  constructor(renderer) {
    this.renderer = renderer;
    const def = visualReferenceMap();
    this.mission = missionFromMapDefinition(def);
    renderer.prepare(this.mission,def.profile,makeTerrain(this.mission,def.profile));
    this.health = renderer.destructibles.map(p => p.hp);
    this.mesh = new Mesh();
    this.effects = new Mesh();
    this.wind = 1;
    this.rain = undefined;
    this.events = [];
  }

  reset(name) {
    const r = this.renderer;
    this.field?.dispose();
    r.motionHistory = null;
    r.destructibles.forEach((p,i) => { p.hp = this.health[i]; });
    this.name = name;
    this.tick = 0;
    const [,eye,target] = FIELD_SHOTS[name];
    const front = normalized(sub(target,eye)), right = normalized(cross([0,1,0],front));
    Object.assign(r,{eye,front,right,up:cross(front,right),zoom:[CAMERA_ZOOM*9/16,CAMERA_ZOOM]});
    this.fx = new ParticleSystem(this.mission,FX_LIMIT,randomFrom(440));
    this.fx.floor = r.surface;
    this.wrecks = new Wreckage(randomFrom(441));
    this.sim = new MissionSimulation(1,{mission:this.mission,onEffect:(type,...args) => {
      if (type==="wreck") this.wrecks.burst(args[0],0,1,args[1],r.surface);
      if (type==="explosion") this.fx.explosion(...args);
      if (type==="sceneryWreck") this.wrecks.burstScenery(...args);
    }});
    this.sim.setTerrain(r);
    if (typeof LivingBattlefield!=="undefined") {
      this.field = new LivingBattlefield(r,this.fx,this.wrecks);
      this.field.wind = this.wind;
      this.field.stormOverride = this.rain===undefined ? (name==="storm" ? null : 0) : this.rain;
      this.field.fastWeather = true;
    }
  }

  blast(x,z) {
    const r = this.renderer;
    this.fx.explosion([x,r.surface.heightAt(x,z)+.48,z],true);
  }

  frame(name,tick) {
    if (name!==this.name || tick<this.tick) this.reset(name);
    const {renderer:r,fx,sim,mesh,wrecks} = this;
    const point = FIELD_SHOTS[name][3];
    for (;this.tick<tick;this.tick++) {
      if (this.tick===12) {
        if (name==="water") fx.splash([4,0,16],[0,1,0],22,1.5);
        else if (point) this.blast(...point);
        if (name==="wreck") sim.damageUnit(sim.enemies[0],999,false);
        if (name==="hangar") {
          const hangar = r.destructibles.find(p => p.name==="Hangar");
          if (hangar) sim.damageScenery(hangar,185);
        }
      }
      for (const event of this.events) if (event.tick===this.tick) this.blast(event.x,event.z);
      if (name==="water") {
        const unit = this.boat ??= {angle:Math.PI*.5};
        if (!this.tick) unit.nextWake = 0;
        Object.assign(unit,{x:-2+this.tick*.069,z:18});
        fx.wake(unit,.09,9,this.tick/60);
      }
      wrecks.update(1/60,r.surface,fx,r.solidIndex);
      fx.update(1/60);
    }
    mesh.clear();
    const time = tick/60;
    drawTank(mesh,sim.player,time,true,0,undefined,r.surface);
    for (const enemy of sim.enemies) if (enemy.hp>0) drawTank(mesh,enemy,time,false,0,undefined,r.surface);
    if (name==="water") drawTank(mesh,{...sim.player,x:-2+tick*.069,z:18,groundY:0,hover:true,angle:Math.PI*.5,aim:Math.PI*.5},time,true,0);
    r.drawDestructibles(mesh);
    wrecks.draw(mesh,r.surface,sim.player);
    this.field?.draw(mesh);
    r.render(mesh,this.effects,time,fx.live,sim.player,false);
  }
}
