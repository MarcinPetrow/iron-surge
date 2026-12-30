"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const ctx = vm.createContext({assert});
for (const name of ["world","spatial","maps","particles","battlefield","living-world"]) {
  vm.runInContext(fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8"),ctx);
}
vm.runInContext(`
  function setup(biome="amber",wet=0) {
    const renderer = {surface:{heightAt:()=>0},destructibles:[],setEnvironment(s){this.sky=s;}};
    const mission = {...missions[0],biome,lava:false};
    const fx = {mission,surface:()=>"earth",add(){}};
    const field = new LivingBattlefield(renderer,fx,{});
    const p = {x:0,z:0,angle:0,speed:0};
    const world = new LivingWorld(field,p,{wet,wind:1,hour:23.95,cycle:1});
    return {p,field,world,renderer};
  }
`,ctx);
const check = (title,script)=>test(title,()=>vm.runInContext("(()=>{"+script+"})()",ctx));

check("Clock wraps, rain ramps up, wind pauses and the soil dries",`
  const {world:w,field:f,renderer:r} = setup();
  const old = r.sky.sun;
  w.weather = "storm";
  f.update(.2);
  assert.ok(w.hour<1 && f.rain>0 && f.rain<.5);
  assert.notDeepEqual(old,r.sky.sun);
  for(let i=0;i<80;i++) f.update(.1);
  assert.ok(f.wet>.95);
  w.weather = "clear";
  w.wind = 0;
  const phase = w.windTime;
  for(let i=0;i<400;i++) f.update(.1);
  assert.ok(f.wet<.8);
  assert.equal(phase,w.windTime);
`);

check("Paired tracks change contact height until reset, excluding hover and airborne vehicles",`
  for (const [biome,wet,depth] of [["amber",1,.142],["taiga",0,.16],["canyon",0,.105]]) {
    const {p,world:w,field:f} = setup(biome,wet);
    p.speed = 4;
    p.hover = true;
    w.drive();
    p.hover = false;
    p.jump = {stage:"air"};
    w.drive();
    assert.equal(w.ruts.length,0);
    p.jump = null;
    w.drive();
    p.z = 100;
    w.drive();
    for (const x of [-1.1,1.1]) assert.ok(Math.abs(f.surface.heightAt(x,-1)+depth)<1e-6);
    assert.equal(f.surface.heightAt(0,-1),0);
    f.dispose();
    assert.equal(f.surface.heightAt(1.1,-1),0);
  }
`);

check("Fire spreads downwind according to fuel and leaves scars after extinction",`
  for (const [biome,wet,count] of [["amber",0,2],["amber",1,0],["cinder",0,1]]) {
    const {field:f,world:w} = setup(biome,wet);
    f.ignite(0,0);
    for(let i=0;i<15;i++) f.update(.1);
    assert.equal(f.scars.length,count);
    if (count>1) assert.ok(f.scars[1].x>0);
    w.weather = "storm";
    for(let i=0;i<160;i++) f.update(.1);
    assert.equal(f.fires.length,0);
    assert.ok(f.scars.length>=count);
  }
`);

check("Tracks disturb nearby brush and retain large trees",`
  const {p,field:f,world:w} = setup();
  const tile = {brush:[{id:"near",x:1,z:0},{id:"far",x:4,z:0}],plants:[{size:12,x:1,z:0,seed:1}]};
  f.forest = {tiles:new Map(),makeTile:()=>tile};
  p.speed = 4;
  w.drive();
  assert.ok(f.removed.has("near") && !f.removed.has("far") && !f.removed.has(1));
  w.startle(1,2,3);
  assert.equal(w.flock.z,3);
`);
