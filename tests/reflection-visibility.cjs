"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const runtime = join(__dirname,"..","dist");
const context = vm.createContext({assert,window:{devicePixelRatio:1}});
for (const name of ["world","spatial","maps","render"]) {
  vm.runInContext(readFileSync(join(runtime,name+".js"),"utf8"),context,{filename:name+".js"});
}

test("reflection receivers are classified by material, frustum and pavement height", () => {
  vm.runInContext(`
    function receiverFixture() {
      const renderer = Object.assign(Object.create(Renderer.prototype),{
        eye:[0,1,0],front:[0,0,1],right:[1,0,0],up:[0,1,0],zoom:[1,1],
        quality:resolveRenderQuality(),
        reflectionReceivers:{pavement:[],water:[]}
      });
      const paint = (x,y,z,material) => {
        const mesh = new Mesh();
        mesh.triangle([x,y,z],[x+2,y,z],[x+1,y,z+2],[1,1,1],material);
        addReflectionReceivers(mesh.vertices,renderer.reflectionReceivers);
      };
      return {renderer,paint};
    }
    {
      const {renderer,paint} = receiverFixture();
      paint(0,0,8,MATERIAL.asphalt);
      paint(0,0,8,MATERIAL.lava);
      assert.equal(renderer.hasVisibleReflectionReceivers(0),false);
      paint(0,2,8,MATERIAL.pavement);
      assert.equal(renderer.hasVisibleReflectionReceivers(0),false);
      assert.equal(renderer.hasVisibleReflectionReceivers(1.45),true);
      paint(0,0,-12,MATERIAL.water);
      assert.equal(renderer.hasVisibleReflectionReceivers(0),false);
      paint(0,4,8,MATERIAL.cityWater);
      assert.equal(renderer.hasVisibleReflectionReceivers(0),true);
    }
  `,context);
});

test("reflection target is lazy, reused across skipped frames, and refreshed after resizing", () => {
  vm.runInContext(`
    {
      const {renderer,paint} = receiverFixture();
      const draws = [], allocations = [], deleted = [];
      const gl = new Proxy({}, {get:() => () => {}});
      const canvas = {clientWidth:1000,clientHeight:500};
      Object.assign(renderer,{gl,canvas,mission:{},grassLayers:[],forestBytes:0,reflectionSize:"",reflectionCulling:true,
        treadMarks:new Float32Array(GRASS_CONTACTS*4),trackPose:new Float32Array(4),
        preparePost() {}, focusLights() {}, upload() {return 0;}, drawParticles() {}, applyTextureFiltering() {},
        prepareSurfaceTextures() {},
        createRenderTarget(width,height) {
          const value = {width,height};
          allocations.push(value);
          return value;
        },
        deleteRenderTarget(value) {deleted.push(value);},
        drawView(width,height,camera,time,moving,effects,flash,mirrored) {
          draws.push({mirrored,active:this.reflectionActive});
        }
      });
      const frame = dynamic => {
        draws.length = 0;
        renderer.renderFrame(null,null,0,[],null,dynamic);
        return draws.map(pass => [pass.mirrored,pass.active]);
      };
      assert.equal(JSON.stringify(frame(false)),"[[false,false]]");
      assert.equal(allocations.length,0);
      paint(0,0,10,MATERIAL.water);
      assert.equal(JSON.stringify(frame(false)),"[[true,true],[false,true]]");
      assert.equal(allocations.length,1);
      renderer.front = [0,0,-1];
      canvas.clientWidth = 1280;
      assert.equal(JSON.stringify(frame(false)),"[[false,false]]");
      assert.equal(allocations.length,1);
      // A caller which submits dynamic receivers can force the pass even here.
      assert.equal(JSON.stringify(frame(true)),"[[true,true],[false,true]]");
      assert.equal(allocations.length,2);
      assert.equal(deleted[0],allocations[0]);
      renderer.front = [0,0,1];
      assert.equal(JSON.stringify(frame(false)),"[[true,true],[false,true]]");
      assert.equal(allocations.length,2);
      renderer.front = [0,0,-1];
      renderer.reflectionCulling = false;
      assert.equal(JSON.stringify(frame(false)),"[[true,true],[false,true]]");
      renderer.applyRenderQuality(resolveRenderQuality({preset:"low"}));
      assert.equal(deleted[1],allocations[1]);
      assert.equal(JSON.stringify(frame(true)),"[[false,false]]");
      assert.equal(allocations.length,2);
      assert.deepEqual([canvas.width,canvas.height],[896,350]);
      renderer.applyRenderQuality(resolveRenderQuality({preset:"high"}));
      assert.equal(JSON.stringify(frame(true)),"[[true,true],[false,true]]");
      assert.equal(allocations.length,3);
    }
  `,context);
});
