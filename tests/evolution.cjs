"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const context=vm.createContext({assert});
for(const name of ["world","spatial","maps","particles","combat","vehicle-model","wrecks","city-earcut","city-map",
  "map-definition","simulation","benchmark-workload","battlefield","battlefield-range","structure-kit",
  "destruction","destruction-stage","evolution","evolution-stage"]) {
  vm.runInContext(fs.readFileSync(path.join(__dirname,"../dist/"+name+".js"),"utf8"),context,{filename:name});
}
vm.runInContext(`
const camera=Object.assign(new Camera(),{
  prepare(m,i,t){this.setTerrain(t); this.forestField=t.forestField;},
  setEnvironment(){},
  render(mesh){assert.ok(mesh.vertices.every(Number.isFinite));}
});
const trial=new EvolutionRange(camera);
function preset(i,modern=true,options={}) {
  trial.resetScene(i,modern,options);
  trial.render(EVOLUTION_SCENES[i][3]);
  return trial.field;
}
`,context);
function check(title,body){test(title,()=>vm.runInContext("{"+body+"}",context));}

check("Repeated fire deepens soil and slows tracks without penalizing hover or jumps",`
  const old=preset(0,false);
  assert.equal(old.craters.length,6);
  const depth=old.depthInCrater(6,-22);
  const f=preset(0);
  assert.equal(f.craters.length,9);
  assert.ok(f.depthInCrater(6,-22)<depth);
  const u={x:6,z:-22};
  assert.ok(f.evolution.grip(u)<.6);
  assert.equal(f.evolution.grip({...u,hover:true}),1);
  assert.equal(f.evolution.grip({...u,jump:{stage:"air"}}),1);
  const replay=trial.report();
  trial.render(0);
  assert.equal(trial.field.craters.length,0);
  assert.equal(trial.render(265),replay);
`);
check("Crater overflow keeps traces and does not leave stale shader cutouts",`
  const f=preset(0);
  for(let i=0;i<10;i++) f.excavate(20+5*i,-25,1.3);
  assert.equal(f.craters.length,16);
  assert.equal(f.evolution.traces.length,3);
  f.craters.forEach((c,i)=>assert.equal(f.holes[i*4],c.x));
  for(let i=0;i<250;i++) f.evolution.archive({x:1,z:-23,r:1});
  assert.equal(f.evolution.traces.length,192);
`);
check("Fast tracks snap trunks and leave flattened brush, slow tracks spare trunks",`
  let f=preset(1,true,{speed:5});
  assert.equal(f.trees.length,0);
  f=preset(1);
  assert.equal(f.trees.length,4);
  assert.equal(f.evolution.crushed,32);
  assert.ok(f.trees.every(t=>t.dz>.8 && t.pivot>.6));
`);
check("Fire weakens supports, dry bays collapse, heavy rain prevents ignition",`
  preset(2,false);
  assert.equal(trial.engine.broken,0);
  preset(2);
  assert.ok(trial.engine.broken>0 && trial.kit.cells.some(c=>c.slab && !c.hp));
  preset(2,true,{rain:1});
  assert.equal(trial.engine.broken,0);
`);
check("A hulk blocks a shot and can be breached, rewind removes it",`
  preset(3);
  const c=trial.sim.evolution.covers[0];
  assert.ok(c && trial.report().startsWith("Wrak"));
  trial.engine.blast([c.x,c.y+.8,c.z],140,2,c);
  trial.engine.update(1/60);
  assert.equal(trial.sim.evolution.covers.length,0);
  assert.ok(trial.report().startsWith("Brak"));
  trial.render(0);
  assert.equal(trial.sim.evolution.covers.length,0);
`);
check("The field never spawns a solid around the player",`
  trial.resetScene(3,true);
  trial.sim.player.z=-20;
  trial.render(188);
  assert.equal(trial.sim.evolution.covers.length,0);
`);
check("Player strikes survive a rewind and use the same timeline on both sides",`
  const options={events:[{tick:42,point:[6,1,-18.48]}]};
  trial.resetScene(2,true,options);
  const a=trial.render(68);
  assert.ok(trial.engine.broken>0);
  trial.render(0);
  assert.equal(trial.engine.broken,0);
  assert.equal(trial.render(68),a);
  trial.resetScene(2,false,options);
  trial.render(68);
  assert.ok(trial.engine.broken>0);
`);
