"use strict";
const vm = require("node:vm");
const fs = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
const ctx = vm.createContext({assert,console});
for (const name of ["world","spatial","maps","combat","vehicle-model","simulation","tactics","tactical-range","wing","operations"]) {
  vm.runInContext(fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8"),ctx,{filename:name+".js"});
}
const check = (title,script)=>test(title,()=>vm.runInContext("(()=>{"+script+"})()",ctx));

check("Ranked enemies, boss phase telegraphs, and evasion",`
  const s = new TacticalRange("gate",true).sim;
  s.wing = new WingCommand(s);
  const op = new FieldOperation(s);
  assert.equal(op.elite.rank,"elite");
  assert.equal(op.boss.rank,"boss");
  op.boss.hp = op.boss.maxHp*.25;
  s.time = 4;
  op.update(.1);
  assert.equal(op.phase,3);
  assert.ok(op.pulse);
  s.player.x+=12;
  s.time = 7;
  op.update(.1);
  assert.equal(op.pulse,null);
  assert.equal(s.player.hp,100);
`);

check("Optional objectives branch with health, reward proximity and expire safely",`
  for (const hp of [24,80]) {
    const s = new TacticalRange("gate",true).sim;
    s.wing = new WingCommand(s);
    s.player.hp = hp;
    const op = new FieldOperation(s);
    op.elite.hp = 0;
    op.update(.05);
    assert.equal(op.mode,hp===24 ? "rescue" : "secure");
    s.player.x = op.goal.x;
    s.player.z = op.goal.z;
    for(let i=0;i<42;i++) op.update(.1);
    assert.equal(op.mode,"boss");
    op.boss.hp = 0;
    op.update(.05);
    assert.equal(op.score,3);
    assert.equal(op.mode,"done");
    assert.ok(s.player.hp<=100);
  }
`);

check("Reel snapshots stay bounded, independent and pausable, resolution recovers",`
  const s = new TacticalRange("gate",true).sim;
  s.wing = new WingCommand(s);
  s.operation = new FieldOperation(s);
  const r = new ActionReel();
  for(let i=0;i<360;i++) {
    s.time = i*.05;
    s.player.x = i;
    r.record(s);
  }
  assert.ok(r.frames.length<=210 && r.frames.length>=190);
  assert.ok(r.start());
  assert.ok(r.at(.05).player.x<s.player.x);
  const t = r.cursor;
  r.paused = true;
  r.at(.4);
  assert.equal(t,r.cursor);
  for(let i=0;i<140;i++) r.sample(40);
  assert.equal(r.scale,.7);
  for(let i=0;i<310;i++) r.sample(12);
  assert.equal(r.scale,1);
`);

check("Repeated 1–3 FPS frames cut resolution quickly and recover gradually",`
  for (const ms of [100,333,1000]) {
    const reel = new ActionReel();
    for (let i=0;i<3;i++) reel.sample(ms);
    assert.equal(reel.scale,.7);
    for (let i=0;i<3;i++) reel.sample(ms);
    assert.equal(reel.scale,.5);
    for (let i=0;i<100;i++) reel.sample(40);
    assert.equal(reel.scale,.5);
    for (let i=0;i<500;i++) reel.sample(16);
    assert.equal(reel.scale,1);
  }
`);

check("Single loading stalls and disabled adaptation do not trigger emergency scaling",`
  const reel = new ActionReel();
  for (let i=0;i<20;i++) {
    reel.sample(1000);
    reel.sample(16);
  }
  assert.equal(reel.scale,1);
  reel.adaptive = false;
  for (let i=0;i<40;i++) reel.sample(333);
  assert.equal(reel.scale,1);
  reel.adaptive = true;
  reel.sample(333);
  reel.sample(333);
  assert.equal(reel.scale,1);
`);
