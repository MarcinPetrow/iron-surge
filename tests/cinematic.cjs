"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const runtime = join(__dirname,"..","dist");
const context = vm.createContext({assert,btoa,atob});
for (const name of ["world","spatial","maps","particles","render","combat","hdr-environment"]) {
  vm.runInContext(readFileSync(join(runtime,name+".js"),"utf8"),context,{filename:name+".js"});
}

test("camera blur is frame-rate independent and skips cuts, pauses and reduced motion", () => {
  vm.runInContext(`{
    const camera = Object.assign(Object.create(Renderer.prototype),{
      eye:[0,0,0],front:[0,0,1],right:[1,0,0],up:[0,1,0],quality:{colorGrade:"field"}
    });
    function sample(time,z) {
      camera.eye[2] = z;
      camera.updateCameraMotion(time,{});
      return camera.cameraMotion[2];
    }
    assert.equal(sample(0,0),0);
    assert.ok(Math.abs(sample(.025,.5)-sample(.075,1.5))<1e-8);
    assert.ok(camera.cameraMotion[2]>0);
    assert.equal(sample(.075,2),0);
    assert.equal(sample(.1,50),0);
    camera.reduceMotion = true;
    assert.equal(sample(.125,51),0);
  }`,context);
});

test("perimeter relief is deterministic and continuous at the arena boundary", () => {
  vm.runInContext(`{
    const height = gradeTerrain(missions[1],1);
    const repeat = gradeTerrain(missions[1],1);
    for (let z=-WORLD;z<=WORLD;z+=7) {
      assert.ok(Math.abs(height(WORLD,z)-height(WORLD+.0001,z))<.002);
      assert.equal(height(WORLD+39,z),repeat(WORLD+39,z));
    }
  }`,context);
});
