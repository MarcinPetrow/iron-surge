"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const code = ["world","graphics"].map(name => fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8")).join("\n");
const {GraphicsPipeline,graphicsSettings,cameraJitter,filmTable} = vm.runInNewContext(code+
  "\n({GraphicsPipeline,graphicsSettings,cameraJitter,filmTable})");

test("Graphics Lab exposes ten independent effects with a zero baseline",() => {
  const keys = Object.keys(graphicsSettings("low"));
  assert.equal(keys.length,10);
  for (const key of keys) {
    const values = ["low","medium","high","ultra","cinematic"].map(level => graphicsSettings(level)[key]);
    assert.equal(values[0],0);
    assert.ok(values.at(-1)>0);
    assert.deepEqual(values,values.slice().sort((a,b)=>a-b));
    const pipeline = new GraphicsPipeline({});
    pipeline.configure("low",{[key]:2});
    assert.equal(pipeline.settings[key],1.5);
    assert.equal(Object.values(pipeline.settings).filter(Boolean).length,1);
  }
});

test("Temporal offsets cover eight subpixel positions and repeat",() => {
  const points = Array.from({length:8},(_,i) => cameraJitter(i,960,540));
  assert.equal(new Set(points.map(String)).size,8);
  assert.deepEqual(points[0],cameraJitter(8,960,540));
  for (const [x,y] of points) assert.ok(Math.abs(x)<=1/960 && Math.abs(y)<=1/540);
});

test("Film LUT contains 16 complete blue slices and a monotonic grey ramp",() => {
  const lut = filmTable();
  assert.equal(lut.length,16**3*4);
  for (let i=3;i<lut.length;i+=4) assert.equal(lut[i],255);
  for (let i=1;i<16;i++) assert.ok(lut[i*273*4+1]>lut[(i-1)*273*4+1]);
});

test("History resets on a camera cut, resize and switch to baseline",() => {
  let deleted = 0;
  const r = {gl:{bindFramebuffer(){},activeTexture(){}},fragmentPrecision:"highp",
    createRenderTarget:(width,height)=>({width,height}),deleteRenderTarget:()=>deleted++,
    front:[0,0,1],eye:[0,0,0]};
  const pipeline = new GraphicsPipeline(r);
  pipeline.table = {};
  pipeline.configure("high");
  const scene = {width:1280,height:720,sampledDepth:{}};
  pipeline.begin(scene,1);
  assert.equal(pipeline.status,"ready");
  pipeline.previous = {time:1,front:r.front,eye:r.eye};
  pipeline.begin(scene,1.1);
  assert.ok(pipeline.previous);
  r.eye = [9,0,0];
  pipeline.begin(scene,1.1);
  assert.equal(pipeline.previous,null);
  pipeline.begin({...scene,width:640,sampledDepth:null},1.2);
  assert.equal(deleted,5);
  assert.equal(pipeline.status,"color-only");
  pipeline.configure("low");
  pipeline.begin(scene,2);
  assert.equal(deleted,10);
  assert.equal(pipeline.active,false);
});
