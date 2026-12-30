"use strict";

// Identical fixture, input events and fixed clock for both versions.
const WORLD_VIEWS = {
  dawn:["Świt","amber",[-8,5.6,-32],[-12,3,-12],6.55,"clear",90],
  rain:["Ulewa","delta",[-5,3.8,-28],[-8,2,-21],16,"storm",240],
  tracks:["Koleiny","taiga",[-12.4,5.5,-36],[-16,1.3,-26],11,"clear",180],
  fire:["Pożar","amber",[-12,4.7,-33],[-23,3,-22],17.8,"clear",288],
  dusk:["Zmierzch","delta",[0,5.5,17],[-24,4,38],18.4,"mist",90],
  night:["Noc","amber",[-12,3.65,-33],[-24,2.95,-22],22,"clear",120]
};

class WorldStage {
  constructor(renderer) {
    this.r = renderer;
    this.mesh = new Mesh();
    this.effects = new Mesh();
  }

  choose(id,habitat,instant=true) {
    const r = this.r;
    this.field?.dispose();
    this.field = null;
    const [,biome,eye,target,hour,weather,ticks] = WORLD_VIEWS[id];
    this.id = id;
    const mission = landscapeMission(missionFromMapDefinition(visualReferenceMap()),habitat ?? biome);
    r.prepare(mission,1,makeTerrain(mission,1));
    Object.assign(this,{renderer:r,mission,health:r.destructibles.map(d=>d.hp),wind:1,rain:0});
    BattlefieldRange.prototype.reset.call(this,"forest");
    this.pose(eye,normalized(sub(target,eye)));
    r.graphics.reset();
    this.world = typeof LivingWorld!=="undefined" ?
      new LivingWorld(this.field,this.sim.player,{hour,weather,cycle:0,wind:id==="fire" ? 1.65 : 1,
        wet:weather==="storm" ? .94 : .12}) : null;
    this.tick = 0;
    this.run(instant ? ticks : 1);
  }

  pose(eye,front) {
    const right = normalized(cross([0,1,0],front));
    Object.assign(this.r,{eye:[...eye],front,right,up:cross(front,right),zoom:[CAMERA_ZOOM*9/16,CAMERA_ZOOM]});
  }

  run(steps) {
    for (let i=0;i<steps;i++,this.tick++) {
      const p = this.sim.player;
      if (this.id==="tracks") {
        Object.assign(p,{x:-16,z:-36+Math.min(180,this.tick)*.083,angle:0,speed:this.tick<180 ? 4.98 : 0});
        p.groundY = this.r.surface.heightAt(p.x,p.z);
        p.track = Math.min(180,this.tick)*.083;
        this.fx.trackPrints(p);
      }
      if (this.id==="fire" && this.tick===18) this.blast(-22,-22);
      this.wrecks.update(1/60,this.r.surface,this.fx,this.r.solidIndex);
      this.fx.update(1/60);
    }
  }

  blast(x,z) {
    this.fx.explosion([x,this.r.surface.heightAt(x,z)+.48,z],true);
  }

  draw() {
    this.mesh.clear();
    const time = this.tick/60;
    for (const tank of [this.sim.player,...this.sim.enemies])
      drawTank(this.mesh,tank,time,tank===this.sim.player,0,undefined,this.r.surface);
    this.r.drawDestructibles(this.mesh);
    this.wrecks.draw(this.mesh,this.r.surface,this.sim.player);
    this.field.draw(this.mesh);
    this.r.render(this.mesh,this.effects,time,this.fx.live,this.sim.player,false);
  }
}
