"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const context = vm.createContext({assert,btoa,atob});
for (const name of ["world","spatial","maps","particles","combat","vehicle-model","wrecks","simulation","structure-kit","destruction"]) {
  vm.runInContext(readFileSync(join(__dirname,"..","dist",name+".js"),"utf8"),context,{filename:name+".js"});
}
vm.runInContext(`
function trial(setup) {
  const kit = new StructureKit();
  setup(kit);
  const surface = {heightAt:()=>0};
  const renderer = {surface,ballisticSolids:[],battlefield:{},eye:[0,2,-10]};
  const sim = Object.create(MissionSimulation.prototype);
  sim.mission = {hazard:[-10,10],crossings:[[0,0,9,20]],gaps:[]};
  sim.terrain = {surface};
  sim.emit = ()=>{};
  const fx = {field:{wind:1},spray(){},add(){},explosion(){},splash(){}};
  const wrecks = new Wreckage(randomFrom(13));
  const engine = new DestructionEngine(sim,renderer,fx,wrecks,kit);
  return {kit,renderer,sim,engine,wrecks};
}
`,context);
function check(title,script) {
  test(title,()=>vm.runInContext("(()=>{"+script+"})()",context));
}

check("A breach opens collision and a neighboring bay stays solid",`
  const {sim,engine} = trial(k=>k.wall(0,0,0,15,5));
  assert.ok(sim.blocked(0,0,.2,.3));
  engine.hit([0,1,0],240,{splash:5});
  for (let i=0;i<100;i++) engine.update(1/60);
  assert.equal(sim.playerHullBlocked(0,.08,0,0),false);
  assert.ok(sim.blocked(6,0,.2,.3));
`);

check("Two broken supports propagate failure to the slab above, with a delay",`
  const {engine,kit} = trial(k=>k.building(0,0,0,12,9,10));
  const slab = kit.cells.find(c=>c.slab);
  for (const column of slab.supports.slice(0,2)) {
    engine.break(column,[column.x,0,column.z],90);
    engine.checkSupports();
  }
  assert.ok(slab.hp>0 && slab.due>0);
  engine.update(.5);
  assert.equal(slab.hp,0);
  assert.ok(kit.cells.at(-1).hp>0);
`);

check("Bridge loss exposes water only at the destroyed span",`
  const {sim,engine} = trial(k=>k.bridge(0,0,9,20));
  assert.equal(sim.inHazard(0,-2.5),false);
  engine.hit([0,0,-2.5],110,{});
  assert.equal(sim.inHazard(0,-2.5),true);
  assert.equal(sim.inHazard(0,7),false);
`);

check("Fuel, electricity and ammunition each trigger once and the queue drains",`
  const {engine} = trial(k=>["Fuel","Grid","Ammo"].forEach((name,i)=>k.equipment(name,i*5,0,0)));
  engine.hit([0,1,0],85,{});
  for (let i=0;i<600;i++) engine.update(1/60);
  assert.equal(engine.chains,3);
  assert.equal(engine.queue.length,0);
  assert.equal(engine.clouds.length,0);
`);

check("Slow vehicles stop at a fence and a fast tracked tank breaks through",`
  const {engine,sim} = trial(k=>k.equipment("Fence",0,0,4.2));
  const player = {angle:0,x:0,z:0,speed:2};
  engine.ram(player,0,.1);
  assert.equal(engine.broken,0);
  player.speed=13;
  engine.ram(player,0,.1);
  assert.ok(engine.broken>=5 && player.speed<13);
  assert.equal(sim.blocked(0,4.2,.2,.5),false);
`);

check("A route detours around an obstruction and invalidates after a breach",`
  const {engine} = trial(k=>k.wall(0,0,0,10,3));
  const unit = {x:0,z:-5,weave:1,hover:true}, goal = {x:0,z:6};
  engine.broken = 1;
  assert.notEqual(engine.steer(unit,goal,0),0);
  engine.hit([0,1,0],260,{splash:6});
  assert.equal(engine.steer(unit,goal,0),0);
`);

check("Settled structural debris moves to one persistent batch and blocks fire",`
  const {engine,sim,wrecks} = trial(k=>k.wall(0,0,0));
  const stone = new Mesh();
  stone.block(0,0,6,2,1.7,1.5,[.3,.3,.3]);
  const body = wrecks.launch(stone.vertices,[0,-1,6],1,[0,0,0]);
  body.structure = engine.kit.cells[0];
  body.settled = true;
  engine.update(.01);
  assert.equal(wrecks.parts.length,0);
  assert.equal(engine.rubbleTiles.size,1);
  assert.ok(sim.blocked(0,6,0,1));
  assert.ok(engine.solids.some(s=>s.rubble && raySolid([0,1,4],[0,0,1],s,5)<3));
  engine.update(1);
  assert.equal(engine.rubble.length,1);
`);
