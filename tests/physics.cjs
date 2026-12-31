"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const code = ["world","particles","simulation","physics"].map(name=>fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8")).join("\n");
const {CombatPhysics,armorDeflection,springMotion,MissionSimulation} = vm.runInNewContext(code+
  "\n({CombatPhysics,armorDeflection,springMotion,MissionSimulation})");

function fixture() {
  const player = {x:0,z:0,angle:0,aim:0,hp:100,groundY:0,speed:9};
  const sim = {time:0,player,players:[player],enemies:[],shots:[],emit(){},applyWeaponDamage(shot,unit,target,damage){unit.hp-=damage;}};
  const fx = {field:{rain:0,wet:.9},live:[],surface:()=>"soil",add(){},spray(){}};
  sim.physics = new CombatPhysics(sim,fx,{parts:[]},{heightAt:(x,z)=>x<0 && z>1 ? .32 : 0});
  return sim;
}

test("A wheel spring is stable at 30 and 120 Hz",()=>{
  const results = [30,120].map(rate=>{
    const axis = {x:0,v:0};
    for (let i=0;i<rate;i++) springMotion(axis,.37,1/rate,40,.65);
    return axis.x;
  });
  assert.ok(results.every(x=>Math.abs(x-.37)<1e-6));
});

test("Glancing kinetic impact creates one reflected trajectory with reduced energy",()=>{
  const sim = fixture();
  const shot = {power:30,weapon:{effect:"shot",speed:64},bearing:[.2,0,Math.sqrt(.96)]};
  const hit = {unit:sim.player,normal:[-1,0,0],point:[-1,1,1],surface:"metal"};
  assert.equal(armorDeflection([1,0,0],hit.normal),null);
  MissionSimulation.prototype.impact.call(sim,shot,hit);
  assert.equal(sim.shots.length,1);
  assert.ok(sim.shots[0].bearing[0]<0 && sim.shots[0].power<shot.power);
  assert.ok(sim.player.hp>90);
  assert.equal(sim.physics.state(sim.player).marks.length,1);
});

test("Suspension responds independently, recoil decays and rain washes a parked hull",()=>{
  const {physics,player} = fixture();
  player.lastShot = 0;
  physics.update(1/60);
  const state = physics.state(player);
  assert.ok(state.wheels.get(-1).at(-1).x>0);
  assert.equal(state.wheels.get(1).at(-1).x,0);
  assert.ok(Math.abs(state.turret.x)>0);
  for (let i=0;i<80;i++) physics.update(1/60);
  assert.ok(Math.abs(state.turret.x)<.001);
  const mud = state.mud;
  player.speed = 0;
  physics.fx.field.rain = 1;
  for (let i=0;i<120;i++) physics.update(1/60);
  assert.ok(state.mud>0 && state.mud<mud);
  player.hover = true;
  physics.update(1/60);
  assert.equal(state.wheels.size,0);
});

test("Pressure reaches a fragment once and secondary explosions expire",()=>{
  const {physics,player} = fixture();
  const part = {x:3,z:0,velocity:[0,0,0]};
  physics.wrecks.parts.push(part);
  physics.blast(0,0,1);
  for (let i=0;i<6;i++) physics.update(1/60);
  assert.equal(part.velocity[0],0);
  for (let i=0;i<6;i++) physics.update(1/60);
  const speed = part.velocity[0];
  physics.update(1/60);
  assert.ok(speed>0 && part.velocity[0]===speed);
  physics.destroy(player);
  for (let i=0;i<180;i++) physics.update(1/60);
  assert.equal(physics.burns[0].stage,3);
  for (let i=0;i<1700;i++) physics.update(1/60);
  assert.equal(physics.burns.length,0);
  assert.equal(physics.waves.length,0);
});

test("IS-09 barrels cool independently and wet plating dries with motion",()=>{
  const {physics,player} = fixture();
  const s = physics.state(player);
  physics.fx.field.rain=1;
  player.lastBarrel=-1;
  player.lastShot=0;
  for(let i=0;i<60;i++) physics.advanceUnit(player,1/60);
  assert.ok(s.heat[0]>.2 && s.heat[1]===0 && s.film>.8);
  const wet=s.film, hot=s.heat[0];
  physics.fx.field.rain=0;
  player.lastBarrel=1;
  player.lastShot=1;
  physics.advanceUnit(player,1/60);
  assert.ok(s.heat[1]>hot && s.heat[0]<hot && s.film<wet);
});

test("Load transfer reverses under braking and settles at rest",()=>{
  const {physics,player} = fixture();
  const s=physics.state(player);
  for(let i=0;i<24;i++) {
    player.speed=i*.4;
    physics.advanceUnit(player,1/60);
  }
  assert.ok(s.dive.x<0);
  for(let i=24;i>=0;i--) {
    player.speed=i*.4;
    physics.advanceUnit(player,1/60);
  }
  assert.ok(s.dive.x>0);
  for(let i=0;i<120;i++) physics.advanceUnit(player,1/60);
  assert.ok(Math.abs(s.dive.x)<.001);
});
