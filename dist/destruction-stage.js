"use strict";

const DEMOLITION_SHOTS = {
  wall:["Mur",[-13,3.8,-22],[-8,2,-9],[-8,1.35,-9.33],66,2],
  house:["Budynek",[-20,6.6,-30],[-8,3.8,-8],[-8,1.8,-12.7],91,4],
  factory:["Hala",[5,6.3,-29],[-8,3.1,-8],[-4,1.2,-12.7],80,4],
  bridge:["Most",[6,6.7,5],[-8,.6,17],[-8,.06,17],53,4],
  fuel:["Paliwo",[-20,5.7,-28],[-8,2.6,-8],[-13,2,-10.9],69,0],
  grid:["Stacja",[3,4.7,-23],[-8,2,-8],[-8,1.6,-10.2],46,1],
  ram:["Taran",[-18,3.3,-21],[-8,1.8,-12],[-8,1,-12],75,0],
  city:["Miasto",[-8,10,-26],[-8,3,-7],[-7,1.3,-14],112,4]
};

function trialStructures(id,surface) {
  const kit = new StructureKit();
  const building = (x,z,w,h,d,f)=>kit.building(x,surface.heightAt(x,z),z,w,h,d,f);
  const object = (type,x,z)=>kit.equipment(type,x,surface.heightAt(x,z),z);
  if (id==="wall") kit.wall(-8,surface.heightAt(-8,-9),-9,16,5.5);
  if (id==="house") building(-8,-8,12,9,10,2);
  if (id==="factory") building(-8,-8,16,7,10,1);
  if (id==="bridge") kit.bridge(-8,17,9,16);
  if (id==="fuel") {
    for (const x of [-13,-8,-3]) object("Fuel",x,-9);
    object("Ammo",-5,-4);
  }
  if (id==="grid") {
    for (const x of [-13,-8,-3]) object("Grid",x,-9);
    object("Ammo",-6,-5);
  }
  if (id==="ram") {
    object("Fence",-8,-16);
    object("Lamp",-9.5,-12);
    object("Car",-8,-10);
  }
  if (id==="city") {
    building(-16,-7,10,10,9,2);
    building(1,-5,10,8,11,2);
    building(-7,3,13,7,7,1);
    object("Ammo",-7,-13);
    object("Fuel",-8,-8);
    object("Grid",-7,-3);
    object("Car",-2,-15);
    object("Lamp",-11,-14);
  }
  return kit;
}

// Run the phase 12 scenery damage path on the same fixtures, one health pool per object.
function legacyStructure(group) {
  const mesh = new Mesh(), parts = [];
  for (const cell of group.cells) {
    const start = mesh.length;
    mesh.append(cell.vertices);
    parts.push({start,end:mesh.length,closed:true});
  }
  const {min,max,center} = chunkBounds([mesh.vertices]);
  const hp = ({Fuel:160,Grid:107,Ammo:38,Car:67,Fence:50,Lamp:93,Wall:143})[group.name] ?? 320;
  return {name:group.name,vertices:mesh.vertices,parts,hp,maxHp:hp,min,max,x:center[0],z:center[2],
    height:max[1]-min[1],groundY:min[1]};
}

class DestructionRange {
  constructor(r) {
    this.renderer = r;
    const def = visualReferenceMap();
    this.mission = {...missionFromMapDefinition(def),works:[],crossings:[],enemies:[],roads:[[-8,-18,9,52]]};
    r.prepare(this.mission,def.profile,makeTerrain(this.mission,def.profile));
    this.health = r.destructibles.map(p=>p.hp);
    this.mesh = new Mesh();
    this.effects = new Mesh();
    this.rain = 0;
    this.wind = 1;
    this.baseSolids = r.ballisticSolids.slice();
  }

  pose(eye,front) {
    const right = normalized(cross(FX_UP,front));
    Object.assign(this.renderer,{eye:[...eye],front,right,up:cross(front,right)});
  }

  choose(id,options = {}) {
    this.id = id;
    const [,eye,target,point,tick,weapon] = DEMOLITION_SHOTS[id];
    this.options = {weapon,force:1,enhanced:true,point,stress:false,events:[],...options};
    this.keyTick = tick;
    const r = this.renderer;
    this.mission = {...this.mission,...MAP_LIGHTING_PRESETS[["grid","fuel"].includes(id)?"night":"clear"],gaps:[]};
    r.setEnvironment(this.mission);
    r.ballisticSolids = this.baseSolids.slice();
    r.solidIndex = indexSolids(r.ballisticSolids);
    BattlefieldRange.prototype.reset.call(this,"storm");
    this.field.wind = this.options.wind ?? 1;
    this.pose(eye,normalized(sub(target,eye)));
    r.graphics?.reset();
    this.kit = trialStructures(id,r.surface);
    this.engine = this.options.enhanced && typeof DestructionEngine!=="undefined" ?
      new DestructionEngine(this.sim,r,this.fx,this.wrecks,this.kit) : null;
    if (!this.engine) {
      this.legacy = this.kit.groups.map(legacyStructure);
      for (const [i,group] of this.kit.groups.entries()) for (const cell of group.cells) {
        cell.legacy = this.legacy[i];
        if (!cell.deck) r.ballisticSolids.push({min:cell.min,max:cell.max,prop:cell.legacy});
      }
      r.solidIndex = this.sim.terrain.solidIndex = indexSolids(r.ballisticSolids);
    }
    const p = this.sim.player;
    Object.assign(p,{z:-26,x:-8,speed:14,groundY:r.surface.heightAt(-8,-26)});
    this.sim.onEffect = (type,...args)=>{
      if (type==="sceneryWreck") this.wrecks.burstScenery(...args);
      else if (typeof this.fx[type]==="function") this.fx[type](...args);
    };
  }

  pick(eye,ray) {
    let point, closest = 150;
    for (const cell of this.kit.cells) {
      if ((this.engine ? cell : cell.legacy).hp<=0) continue;
      const d = rayBox(eye,ray,cell.min,cell.max,closest);
      if (d>=closest) continue;
      closest = d;
      point = eye.map((v,i)=>v+d*ray[i]);
    }
    return point;
  }

  strike({point,weapon,force}) {
    const w = WEAPONS[weapon];
    const power = w.damage*force*2;
    const direction = normalized(sub(point,DEMOLITION_SHOTS[this.id][1]));
    this.fx.impact(point,[0,.36,-.93],"metal",direction,w.color,weapon!==0,w.effect);
    this.fx.weaponImpact(w,point,FX_UP,w.color,"metal");
    if (this.engine) this.engine.hit(point,power,w);
    else {
      let best = Infinity, prop;
      for (const cell of this.kit.cells) {
        const d = Math.hypot(...point.map((v,i)=>v-clamp(v,cell.min[i],cell.max[i])));
        if (d<best && cell.legacy.hp>0) { best = d; prop = cell.legacy; }
      }
      if (prop && best<1) this.sim.damageScenery(prop,power);
    }
  }

  step() {
    const {sim,fx,wrecks,renderer:r,engine} = this, dt = 1/60;
    sim.time = this.tick*dt;
    if (this.id==="ram") {
      const p = sim.player;
      if (p.z<0) {
        engine?.ram(p,0,p.speed*dt);
        p.track = (p.track ?? 0)+sim.move(p,0,p.speed*dt,true);
        p.groundY = r.surface.heightAt(p.x,p.z);
        p.speed = lerp(p.speed,14,.035);
      }
    } else if (this.tick===24) this.strike(this.options);
    for (const event of this.options.events) if (event.tick===this.tick) this.strike(event);
    engine?.update(dt);
    wrecks.update(dt,r.surface,fx,r.solidIndex);
    fx.update(dt);
    this.tick++;
  }

  render(tick=this.keyTick) {
    if (tick<this.tick) this.choose(this.id,this.options);
    while (this.tick<tick) this.step();
    const {sim,mesh,effects,renderer:r,engine} = this, time = this.tick/60;
    mesh.clear();
    effects.clear();
    if (this.id==="ram") drawTank(mesh,sim.player,time,true,0,undefined,r.surface);
    if (engine) engine.draw(mesh,this.options.stress);
    else for (const prop of this.legacy) if (prop.hp>0) mesh.append(prop.vertices);
    r.drawDestructibles(mesh);
    this.wrecks.draw(mesh,r.surface,sim.player);
    this.field.draw(mesh);
    r.render(mesh,effects,time,this.fx.live,sim.player,false);
  }
}
