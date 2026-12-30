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

test("species growth preserves dead trees and keeps mature crowns inside tile bounds", () => {
  vm.runInContext(`{
    assert.equal(forestHeight("snag",7,1),7);
    assert.ok(forestHeight("pine",11,1)>forestHeight("birch",11,1));
    const flat = {samples:[0],maxHeight:0,heightAt:()=>0,normalAt:()=>[0,1,0]};
    const field = new ForestField(missions[1],flat,()=>true,{density:1});
    for (let i=0;i<3;i++) {
      const tile = field.makeTile(i,0,FOREST_TILE_SPAN);
      for (let lod=0;lod<3;lod++) {
        const vertices = field.mesh(tile,lod);
        for (let k=0;k<vertices.length;k+=VERTEX_SIZE) {
          for (let axis=0;axis<3;axis++) {
            assert.ok(vertices[k+axis]>=tile.min[axis] && vertices[k+axis]<=tile.max[axis]);
          }
        }
      }
    }
  }`,context);
});

test("tread contacts reject distant and expired marks and release grass over time", () => {
  vm.runInContext(`{
    const marks = new Float32Array(GRASS_CONTACTS*4), pose = new Float32Array(4);
    const tread = {type:"tread",age:0,life:8,size:.59,x:2,z:5};
    const driver = {x:2,z:3,angle:0};
    assert.equal(collectGrassContacts([tread,{...tread,x:40},{...tread,age:8},{...tread,type:"dust"}],driver,marks,pose),1);
    assert.equal(marks[3],1);
    collectGrassContacts([{...tread,age:4}],driver,marks,pose);
    assert.equal(marks[3],.5);
    assert.equal(collectGrassContacts(Array(40).fill(tread),driver,marks,pose),GRASS_CONTACTS);
  }`,context);
});

test("close trunks keep deterministic wrapped bark coordinates after terrain packing", () => {
  vm.runInContext(`{
    for (const kind of ["tree","birch","pine","snag"]) {
      const build = () => {
        const mesh = new Mesh();
        drawForestTree(mesh,{x:-10,y:2,z:-3,kind,size:9,seed:42,habitat:"marsh"},0);
        return packTerrainVertices(mesh.vertices);
      };
      const bytes = build();
      assert.deepEqual(bytes,build());
      const sectors = new Set();
      for (let k=0;k<bytes.length;k+=PACKED_TERRAIN_VERTEX_BYTES) {
        if (bytes[k+15]!==MATERIAL.bark || bytes[k+21]!==128) continue;
        sectors.add(bytes[k+20]);
      }
      assert.ok(sectors.has(0) && sectors.has(255) && sectors.size>=9);
    }
  }`,context);
});

test("tree sway is anchored and decorative fallen timber stays still", () => {
  vm.runInContext(`{
    const plant = {kind:"birch",x:2,y:4,z:6,habitat:"marsh",size:9,seed:42};
    for (const lod of [0,1,2]) {
      const mesh = new Mesh();
      drawForestTree(mesh,plant,lod);
      let moving = 0, roots = 0;
      for (let k=0;k<mesh.length;k+=VERTEX_SIZE) {
        const weight = mesh.data[k+12];
        assert.ok(weight>=0 && weight<=1);
        if (mesh.data[k+1]<=plant.y) {assert.equal(weight,0); roots++;}
        if (weight>.55) moving++;
      }
      assert.ok(roots && moving);
    }
    const timber = () => {
      const mesh = new Mesh();
      fallenTimber(mesh,{...plant,size:3},{heightAt:()=>4},0);
      return mesh.vertices;
    };
    const vertices = timber();
    assert.ok(vertices.length>0);
    assert.deepEqual(vertices,timber());
    for (let k=0;k<vertices.length;k+=VERTEX_SIZE) assert.equal(vertices[k+12],0);
  }`,context);
});

test("forest scans have closed angular profiles and stable stationary stump geometry", () => {
  vm.runInContext(`{
    let height = 0;
    for (const profile of pineProfiles) {
      assert.equal(profile.length,25);
      assert.ok(profile[0]>height);
      height = profile[0];
      assert.ok(profile.slice(1).every(Number.isFinite));
    }
    const mesh = new Mesh();
    drawStump(mesh,{seed:542,x:2,z:4},{heightAt:()=>1});
    assert.equal(mesh.length,154*3*VERTEX_SIZE);
    assert.ok(mesh.vertices.every(Number.isFinite));
    for (let k=0;k<mesh.length;k+=VERTEX_SIZE) {
      assert.equal(mesh.data[k+9],MATERIAL.bark);
      assert.equal(mesh.data[k+12],0);
    }
  }`,context);
});

test("blast refraction, transient lights, ground and reduced motion stay independent", () => {
  vm.runInContext(`{
    const camera = {eye:[0,1,0],front:[0,0,1],right:[1,0,0],up:[0,1,0],zoom:[1,1]};
    const system = new ParticleSystem({ground:[.3,.3,.3]},760,randomFrom(123));
    system.surface = () => "earth";
    system.floorAt = () => 0;
    system.explosion([2,1,10],false,true);
    for (let i=0;i<13;i++) system.update(1/60);
    assert.ok(system.live.some(p => p.type==="afterglow"));
    const frame = combatFrame(camera,system.live,null,1);
    assert.ok(frame.lights[3]>0 && frame.lights[7]>0);
    assert.ok(frame.burns[2]>0 && frame.wave[3]>0 && frame.heat[3]>0);
    assert.ok(frame.streak[3]>0 && frame.impulse[0]!==0);
    camera.reduceMotion = true;
    const reduced = combatFrame(camera,system.live,null,1);
    assert.equal(reduced.wave[3]+reduced.heat[3]+Math.abs(reduced.impulse[0]),0);
    assert.deepEqual(frame.lights,reduced.lights);
    assert.ok(finisherSpeed(0)<.5);
    assert.equal(finisherSpeed(.18),1);
    assert.equal(finisherSpeed(1),1);
  }`,context);
});

test("energy ribbons follow the ballistic arc without changing projectile state", () => {
  vm.runInContext(`{
    const shot = {x:1,y:3,z:4,bearing:[0,0,1],velocity:35,motion:[0,0,35],traveled:12,
      weapon:WEAPONS[2],color:WEAPONS[2].color};
    const snapshot = JSON.stringify(shot), tips = [];
    const mesh = {cylinder:(a,b) => tips.push(b)};
    drawEnergyTrail(mesh,shot);
    assert.equal(tips.length,40);
    assert.ok(tips.at(-1)[1]<shot.y);
    assert.equal(JSON.stringify(shot),snapshot);
    CINEMA.trails = 0;
    drawEnergyTrail(mesh,shot);
    CINEMA.trails = 1;
    assert.equal(tips.length,40);
  }`,context);
});
