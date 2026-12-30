"use strict";
const vm = require("node:vm");
const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const ctx = vm.createContext({assert,console});
for (const name of ["world","spatial","maps","combat","vehicle-model","simulation","tactics","tactical-range"]) {
  vm.runInContext(fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8"),ctx,{filename:name+".js"});
}
const check = (title,script)=>test(title,()=>vm.runInContext("(()=>{"+script+"})()",ctx));

check("The two planners receive the same start, scripted movement, hazards and clock",`
  for (const id of Object.keys(AI_TRIALS)) {
    const a = new TacticalRange(id,false), b = new TacticalRange(id,true);
    assert.deepEqual(a.sim.enemies,b.sim.enemies);
    for (const tick of [60,90,120]) {
      a.runTo(tick);
      b.runTo(tick);
      assert.deepEqual(a.sim.player,b.sim.player);
      assert.deepEqual(a.sim.mission,b.sim.mission);
      assert.deepEqual(a.sim.battlefield.fires,b.sim.battlefield.fires);
      assert.equal(a.sim.time,b.sim.time);
    }
  }
`);

check("Radio reports do not grant fire permission and searches use the last known position",`
  const s = new TacticalRange("gate",true).sim, ai = s.tactics;
  const g = ai.groups[0], follower = g.team[1];
  s.visibleTo = u=>u===g.leader;
  ai.plan();
  const a = ai.units.get(follower);
  assert.equal(a.sees,false);
  assert.equal(a.target.x,0);
  assert.ok(new Set(g.team.map(u=>ai.units.get(u).role)).size>=4);
  const spies = g.team.filter(u=>ai.units.get(u).role==="recon");
  assert.ok(ai.units.get(spies[0]).goal.x*ai.units.get(spies[1]).goal.x<0);
  s.player.x = 30;
  s.visibleTo = ()=>false;
  s.time = 3;
  ai.plan();
  assert.equal(a.mode,"search");
  assert.equal(a.target.x,0);
  s.time = 16;
  ai.plan();
  assert.equal(a.target,null);
`);

check("Rain, night, vegetation and smoke reduce sight without hiding a nearby player",`
  const r = new TacticalRange("night",true), s = r.sim, ai = s.tactics;
  const u = s.enemies[0], a = ai.units.get(u);
  assert.equal(ai.observe(u,a),false);
  s.player.z = u.z-5;
  assert.equal(ai.observe(u,a),true);
  s.player.z = -17;
  s.world.hour = 12;
  s.world.fog = s.battlefield.rain = 0;
  assert.equal(ai.observe(u,a),true);
  const tree = {x:0,z:0,seed:7,size:9};
  ai.plants = ()=>[tree];
  ai.observe(u,a);
  assert.ok(a.radius<u.profile.range+19);
  s.particles.live = Array(4).fill({type:"plume",x:0,z:0,y:2,size:3});
  assert.equal(ai.observe(u,a),false);
`);

check("Leader death breaks coordination and damaged units seek cover",`
  const r = new TacticalRange("command",true).runTo(110);
  const ai = r.sim.tactics, a = ai.units.get(r.sim.enemies[1]);
  assert.ok(a.group.shock>r.sim.time);
  assert.ok(a.morale<.46);
  assert.ok(["cover","retreat"].includes(a.mode));
  assert.ok([...ai.units.values()].some(o=>o.cover));
`);

check("Routes avoid collapsed bridges, fire and craters and respond to restored terrain",`
  const r = new TacticalRange("crossing",true).runTo(61);
  const s = r.sim, ai = s.tactics, u = s.enemies[0];
  for (const [x,z] of [[0,0],[-12,0],[13,3]]) assert.equal(ai.safe(u,x,z),false);
  const goal = {x:0,z:-10};
  assert.ok(!ai.clear(u,u,goal));
  const path = ai.route(u,goal);
  assert.ok(path.length>1);
  assert.ok(path.every((p,i)=>ai.clear(u,i ? path[i-1] : u,p)));
  s.mission.gaps.length = 0;
  assert.ok(ai.clear(u,u,goal));
`);

check("Reserves enter at the perimeter and the director pauses after sustained contact",`
  const r = new TacticalRange("reserve",true);
  const phases = new Set();
  for(let i=0;i<500;i++) {
    r.step();
    phases.add(r.sim.tactics.phase);
    if (r.sim.enemies.length>6 && !r.entered) {
      r.entered = true;
      assert.ok(Math.max(Math.abs(r.sim.enemies[6].x),Math.abs(r.sim.enemies[6].z))>36);
    }
  }
  assert.ok(r.entered && phases.has("push") && phases.has("rest"));
  assert.ok(r.sim.enemies.length<=10);
  assert.ok(r.sim.enemies[6].track>0);
`);

check("Legacy AI remains the default and paired trials rewind deterministically",`
  const a = new TacticalRange("fog",false);
  assert.equal(a.sim.tactics,undefined);
  const b = new TacticalRange("fog",true).runTo(160);
  const c = new TacticalRange("fog",true).runTo(160);
  assert.deepEqual(b.paths,c.paths);
  assert.equal(b.damage,c.damage);
  assert.notDeepEqual(a.runTo(160).paths,b.paths);
`);
