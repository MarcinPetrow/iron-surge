"use strict";
const vm = require("node:vm");
const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const ctx = vm.createContext({assert,console});
for (const name of ["world","spatial","maps","combat","vehicle-model","simulation","tactics","tactical-range","wing"]) {
  vm.runInContext(fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8"),ctx,{filename:name+".js"});
}
const check = (title,script)=>test(title,()=>vm.runInContext("(()=>{"+script+"})()",ctx));

check("Two escorts follow, hold, and engage a marked vehicle",`
  const s = new TacticalRange("gate",true).sim, wing = new WingCommand(s);
  assert.equal(wing.units.length,2);
  wing.order("hold");
  const x = wing.units[0].x;
  s.player.x+=10;
  wing.update(.1);
  assert.equal(wing.units[0].x,x);
  wing.order("attack");
  assert.ok(wing.mark);
  for (let i=0;i<60;i++) { s.time+=1/30; wing.update(1/30); }
  assert.ok(wing.damage>0 && wing.units[0].track>0);
  assert.equal(s.players.length,1);
`);
check("Arc chains once per target, salvo is delayed, cooldowns are independent",`
  const s = new TacticalRange("gate",true).sim, w = new WingCommand(s);
  assert.ok(w.fire("arc"));
  assert.equal(w.fire("arc"),false);
  assert.ok(s.enemies.filter(e=>e.chilledUntil).length>=2);
  assert.ok(w.fire("salvo"));
  const hp = w.damage;
  s.time = 2;
  w.update(.01);
  assert.ok(w.damage>hp+100);
  assert.equal(w.effects.filter(f=>f.kind==="rocket").length,0);
  assert.equal(w.fire("salvo"),false);
`);
