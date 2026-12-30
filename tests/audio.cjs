"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const code = fs.readFileSync(__dirname+"/../dist/audio.js","utf8");
const Audio = vm.runInNewContext(code+"\nGameAudio");
function start() {
  const audio = new Audio(false,false);
  audio.setScene("playing");
  return audio;
}

test("Adaptive score follows nearby combat, preserves a pause and releases over time",()=>{
  const a = start();
  assert.equal(a.soundtrack,"adaptive");
  a.situation(.1,.45,100,false);
  assert.equal(a.mood,"contact");
  a.registerCue("shot",[100,0,100]);
  assert.equal(a.hold,0);
  a.registerCue("shot",[0,0,1]);
  a.situation(1,0,100,false);
  assert.equal(a.mood,"combat");
  assert.ok(a.battle>.9);
  a.setScene("paused");
  a.setScene("playing");
  assert.equal(a.hold,3);
  a.situation(1,0,20,false);
  assert.equal(a.mood,"critical");
  a.situation(2.1,0,100,false);
  assert.equal(a.mood,"aftermath");
  a.situation(7,0,100,false);
  assert.equal(a.mood,"patrol");
  assert.ok(a.battle<.02);
  a.situation(.1,0,100,true);
  assert.equal(a.mood,"extraction");
});

test("Combat layers follow fire and increase under critical damage",()=>{
  const a = start();
  assert.equal(a.levels()[1],0);
  a.registerCue("shot");
  a.situation(1,.8,100,false);
  const levels = a.levels();
  assert.ok(levels[1]>.6 && levels[0]<.1);
  a.situation(.1,.8,20,false);
  assert.ok(a.levels()[2]>levels[2]);
  a.setScene("failure");
  a.setScene("playing");
  assert.equal(a.battle,0);
  assert.equal(a.pressure,0);
});

test("Every sound layer has a playable sample and combat loops share a downbeat",()=>{
  const source = ["audio-bank","nature-bank"].map(name=>
    fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8")).join("\n");
  const banks = vm.runInNewContext(source+"\nAUDIO_BANKS");
  const clips = Object.assign({},...banks.map(b=>b.times));
  const effects = vm.runInNewContext(code+"\nFOLEY");
  for (const layers of Object.values(effects)) for (const [sample] of layers) {
    assert.ok(clips[sample]?.[1]>0,sample);
  }
  assert.equal(clips.battle[1],2*clips.drums[1]);
  assert.ok(["idle","load","track","patrol","canyon","taiga","delta","amber","cinder","rainfall","thunder"].every(key=>clips[key]));
});

test("Explicit soundtrack choices remain available",()=>{
  const a = start();
  for (const style of ["drums","ambient","adaptive"]) {
    a.setSoundtrack(style);
    assert.equal(a.soundtrack,style);
  }
  a.setSoundtrack("unknown");
  assert.equal(a.soundtrack,"adaptive");
});
