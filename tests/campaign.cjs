"use strict";
const assert=require("node:assert/strict");
const test=require("node:test");
const fs=require("node:fs");
const vm=require("node:vm");
const path=require("node:path");
const context=vm.createContext({assert});
for(const name of ["world","spatial","maps","particles","combat","vehicle-model","wrecks","city-earcut","city-map",
  "map-definition","simulation","benchmark-workload","battlefield","battlefield-range","structure-kit",
  "destruction","destruction-stage","evolution","evolution-stage","front"]) {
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
check("Strategic choices, relief, stale orders and campaign victory",`
  const f=new WarFront();
  assert.deepEqual(f.choices(),[1,5,9]);
  const first=f.order(1);
  f.resolve(first,true);
  assert.throws(()=>f.resolve(first,true));
  f.resolve(f.order(5),false);
  assert.equal(f.reserve,4);
  assert.ok(f.alert);
  f.resolve(f.order(f.alert.id),true);
  assert.equal(f.reserve,5);
  while(!f.outcome && f.turn<40) f.resolve(f.order(f.alert?.id ?? f.choices()[0]),true);
  assert.equal(f.outcome,"won");
  assert.equal(WarFront.load(JSON.stringify(f)).count,12);
`);
check("Ignoring relief loses the threatened sector, five losses end the campaign",`
  const f=new WarFront();
  for(let i=0;i<5;i++){
    const alert=f.alert;
    f.resolve(f.order(f.choices().find(id=>id!==alert?.id)),false);
    if(alert) assert.equal(f.owners[alert.id],alert.faction);
  }
  assert.equal(f.outcome,"lost");
  assert.throws(()=>WarFront.load('{"version":1}'));
`);
check("All sectors create deterministic missions with valid targets",`
  for(let i=0;i<12;i++){
    const f=new WarFront();
    f.owners.fill(0);
    f.owners[i]=1;
    const o=f.order(i), m=frontMission(o);
    assert.deepEqual(m.frontTargets,frontMission(o).frontTargets);
    const s=new MissionSimulation(o.map,{mission:m});
    applyOrder(s,o);
    assert.equal(s.targets.length,o.count);
    assert.ok(s.targets.every(t=>t.hp>0));
    assert.ok(s.enemies.every(e=>Number.isFinite(e.hp)));
  }
`);
check("Four real battlefields round-trip through the campaign save",`
  for(let i=0;i<4;i++){
    trial.resetScene(i,true);
    trial.sim.battlefield=trial.field;
    while(trial.tick<EVOLUTION_SCENES[i][3]) trial.step();
    const f=new WarFront();
    f.resolve(f.order(1),false,battleDamage(trial.sim));
    const data=WarFront.load(JSON.stringify(f)).damage[1];
    trial.resetScene(i,true);
    trial.sim.battlefield=trial.field;
    const baseline=battleDamage(trial.sim);
    restoreBattle(trial.sim,data);
    const restored=battleDamage(trial.sim);
    assert.ok(validBattleDamage(restored));
    assert.notDeepEqual(restored,baseline);
    trial.render(0);
  }
`);
