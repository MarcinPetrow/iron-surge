"use strict";

const assert = require("node:assert/strict");
const {readFileSync,existsSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = join(__dirname,"..");
const runtime = existsSync(join(root,"index.html")) ? root : join(root,"dist");
const context = vm.createContext({assert});
for (const name of ["world","spatial","maps","render","combat","vehicle-model"]) {
  vm.runInContext(readFileSync(join(runtime,name+".js"),"utf8"),context,{filename:name+".js"});
}

test("view culling retains off-camera shadow casters and reflected models", () => {
  vm.runInContext(`
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      eye:[0,6,0],front:[0,0,1],right:[1,0,0],up:[0,1,0],zoom:[1.54,1.54],
      quality:resolveRenderQuality(),
      shadow:{width:2048},lightRight:[1,0,0],lightUp:[0,0,1],sun:[0,1,0],mission:{hazard:[-10,10]}
    });
    const mainOnly = [cameraPlanes(renderer,534)], views = renderer.modelVisibility(null);
    const caster = {x:42,z:20,groundY:0};
    assert.equal(supplyVisible(caster,mainOnly),false);
    assert.equal(supplyVisible(caster,[views[1]]),false);
    assert.equal(supplyVisible(caster,views),true);
    assert.equal(supplyVisible({x:1000,z:1000,groundY:0},views),false);
    const pitch = .55;
    renderer.front = [0,-Math.sin(pitch),Math.cos(pitch)];
    renderer.up = [0,Math.cos(pitch),Math.sin(pitch)];
    renderer.shadow = null;
    const reflected = {x:0,z:40,groundY:20};
    const reflectedViews = renderer.modelVisibility(null);
    assert.equal(supplyVisible(reflected,[reflectedViews[0]]),false);
    assert.equal(supplyVisible(reflected,[reflectedViews[1]]),true);
    assert.equal(supplyVisible({...reflected,groundY:-20},[reflectedViews[1]]),false);
    assert.ok(sphereInPlanes(3,0,0,1,[[-2,0,0,4]]));
    assert.ok(!sphereInPlanes(3.01,0,0,1,[[-2,0,0,4]]));
  `, context);
});

test("view range scales scene and reflection culling and keeps the separate shadow view", () => {
  vm.runInContext(`{
    const rangedRenderer = Object.assign(Object.create(Renderer.prototype),{
      eye:[0,6,0],front:[0,0,1],right:[1,0,0],up:[0,1,0],zoom:[1.54,1.54],
      mission:{hazard:[-10,10]},quality:resolveRenderQuality()
    });
    const receiver = {min:[-2,0,290],max:[2,1,294]};
    rangedRenderer.reflectionReceivers = {water:[receiver],pavement:[]};
    assert.ok(boundsInPlanes(receiver,rangedRenderer.terrainViewPlanes(rangedRenderer)));
    assert.ok(rangedRenderer.hasVisibleReflectionReceivers(0));
    const farProp = {x:0,z:475,groundY:0};
    assert.ok(supplyVisible(farProp,rangedRenderer.modelVisibility(null)));
    rangedRenderer.quality = resolveRenderQuality({preset:"custom",viewDistanceScale:.7});
    assert.equal(boundsInPlanes(receiver,rangedRenderer.terrainViewPlanes(rangedRenderer)),false);
    assert.equal(rangedRenderer.hasVisibleReflectionReceivers(0),false);
    const views = rangedRenderer.modelVisibility(null);
    assert.equal(views.length,2);
    assert.ok(views.every(view => !supplyVisible(farProp,[view])));
    assert.ok(supplyVisible({x:0,z:145,groundY:0},views));
    const shadowPlanes = [[0,0,-1,50]];
    rangedRenderer.shadow = {};
    rangedRenderer.shadowProjection = () => ({planes:shadowPlanes});
    rangedRenderer.quality = resolveRenderQuality({preset:"custom",viewDistanceScale:.7,reflectionScale:0});
    const shortViews = rangedRenderer.modelVisibility(null);
    assert.equal(shortViews.length,2);
    assert.equal(shortViews[1],shadowPlanes);
  }`,context);
});

test("scale normalizes consecutive vertices and changes in normal independently", () => {
  vm.runInContext(`{
    const mesh = new Mesh();
    const color = [.2,.3,.4], points = [[0,0,0],[1,0,0],[0,1,1]];
    const a = [.6,0,.8], b = [0,.8,-.6], zero = [0,0,0];
    mesh.triangle(...points,color);
    const start = mesh.length;
    mesh.triangle(...points,color,MATERIAL.metal,[a,a,b]);
    mesh.triangle(...points,color,MATERIAL.metal,[b,zero,a]);
    const original = mesh.vertices.slice();
    const angle = .76, cos = Math.cos(angle), sin = Math.sin(angle);
    const scale = [.5,1.3,1.9];
    scaleTankSection(mesh,start,[3,2,-1],cos,sin,scale);
    assert.deepEqual(mesh.vertices.subarray(0,start),original.subarray(0,start));
    for (let i=start;i<mesh.length;i+=VERTEX_SIZE) {
      const [x,y,z] = original.subarray(i+6,i+9);
      const across = (x*cos-z*sin)/scale[0], vertical = y/scale[1], along = (x*sin+z*cos)/scale[2];
      const length = Math.hypot(across,vertical,along) || 1;
      const expected = Float32Array.of((across*cos+along*sin)/length,vertical/length,(-across*sin+along*cos)/length);
      assert.deepEqual(mesh.vertices.subarray(i+6,i+9),expected);
      assert.deepEqual(mesh.vertices.subarray(i+9,i+13),original.subarray(i+9,i+13));
    }
  }`, context);
});

test("model bounds include the furthest rendered vertices across LODs and poses", () => {
  vm.runInContext(`
    const mesh = new Mesh(), time = 2.71;
    function extremePlane(x,y,z) {
      let farthest = 0, point;
      for (let i=0;i<mesh.length;i+=VERTEX_SIZE) {
        const offset = [mesh.data[i]-x,mesh.data[i+1]-y,mesh.data[i+2]-z];
        const distance = Math.hypot(...offset);
        if (distance>farthest) {
          farthest = distance;
          point = offset.map(v => v/distance);
        }
      }
      return [[...point,-dot(point,[x,y,z])-farthest+.001]];
    }
    const tank = {x:20,z:-15,groundY:6,sinkDepth:.08,angle:.7,aim:-1.6,elevation:.34,
      groundPitch:.41,groundRoll:-.28,track:29,jump:{stage:"air",height:4}};
    for (const hover of [false,true]) for (const lod of [0,1,2]) {
      tank.hover = hover;
      mesh.clear();
      drawTank(mesh,tank,time,true,lod);
      assert.ok(tankVisible(tank,time,[extremePlane(tank.x,tankRideHeight(tank,time)+.55,tank.z)],true));
      for (const [type,profile] of Object.entries(ENEMY_TYPES)) {
        const unit = {...tank,profile,hover:profile.hover,vehicle:enemyVehicleSpec(type,"bounds-"+type,profile)};
        mesh.clear();
        drawTank(mesh,unit,time,false,lod);
        assert.ok(tankVisible(unit,time,[extremePlane(unit.x,tankRideHeight(unit,time)+.55,unit.z)]),type);
      }
    }
    const prop = {x:-4,z:11,groundY:3};
    for (const lod of [0,1,2]) for (const type of [0,1,2]) for (const core of [true,false]) {
      mesh.clear();
      drawTarget(mesh,{...prop,hp:150,maxHp:150,type,core},time,lod);
      assert.ok(targetVisible(prop,[extremePlane(prop.x,prop.groundY+3.4,prop.z)]));
    }
    mesh.clear();
    drawSupplyCrate(mesh,prop,time,true);
    assert.ok(supplyVisible(prop,[extremePlane(prop.x,prop.groundY+.45,prop.z)]));
  `, context);
});
