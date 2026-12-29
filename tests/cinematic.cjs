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

test("both canopy resolutions preserve gaps and separate species through transparent borders", () => {
  vm.runInContext(`{
    let pixels;
    const gl = {
      createTexture:() => ({}),activeTexture(){},bindTexture(){},texParameteri(){},generateMipmap(){},
      texImage2D(...args) { pixels = args.at(-1); }
    };
    for (const size of [256,512]) {
      leafTexture(gl,size);
      for (const [species,[u,v,w,h]] of Object.entries(leafAtlasRegions)) {
        const width = w*size, height = h*size;
        let opaque = 0;
        for (let y=0;y<height;y++) for (let x=0;x<width;x++) {
          const alpha = pixels[4*((y+v*size)*size+x+u*size)+3];
          if (x===0 || y===0 || x===width-1 || y===height-1) assert.equal(alpha,0,species);
          if (alpha>=105) opaque++;
        }
        const coverage = opaque/(width*height);
        assert.ok(coverage>.08 && coverage<.8,species+" coverage "+coverage);
      }
    }
  }`,context);
});

test("detailed grass preserves the roots shared with the coarse tuft for a fixed seed", () => {
  vm.runInContext(`{
    function tuft(near) {
      const random = randomFrom(851);
      const roots = [];
      const mesh = {blade(x,y,z,dx,dz,bend,width,height,color,shade,rank) {
        roots.push([x,y,z,rank]);
      }};
      meadowBlades(mesh,{heightAt:()=>0},1,2,.48,[.2,.3,.1],random,near,false);
      return roots;
    }
    const coarse = tuft(false), close = tuft(true);
    assert.deepEqual(close.slice(0,coarse.length),coarse);
    assert.deepEqual(tuft(true),close);
  }`,context);
});
