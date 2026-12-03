"use strict";

const assert = require("node:assert/strict");
const {existsSync,readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = join(__dirname,"..");
const runtime = existsSync(join(root,"index.html")) ? root : join(root,"dist");
const context = vm.createContext({assert});
for (const name of ["world","wrecks"]) {
  vm.runInContext(readFileSync(join(runtime,name+".js"),"utf8"),context,{filename:name+".js"});
}

test("wreck pose retains the float32 rounding step before translation", () => {
  vm.runInContext(`{
    const vertices = new Float32Array(2*VERTEX_SIZE);
    vertices.set([.17,-.28,1.08]);
    vertices.set([.33,.75,-.24],6);
    vertices.set([-.61,.24,-1.13],VERTEX_SIZE);
    vertices.set([-.4,.9,.03],VERTEX_SIZE+6);
    const part = {x:384.37,z:-441.21,age:.14,vertices,pose:vertices.slice(),
      axes:bodyAxes([.41,-.28,-.45,.38])};
    const expected = new Float32Array(6), translation = [part.x,1.53,part.z];
    poseWreck(part,translation[1]);
    for (let i=0;i<vertices.length;i+=VERTEX_SIZE) {
      for (let axis=0;axis<3;axis++) {
        const [a,b,c] = part.axes[axis];
        expected[axis] = a*vertices[i]+b*vertices[i+1]+c*vertices[i+2];
        expected[axis] += translation[axis];
        expected[axis+3] = a*vertices[i+6]+b*vertices[i+7]+c*vertices[i+8];
      }
      assert.deepEqual(part.pose.subarray(i,i+3),expected.subarray(0,3));
      assert.deepEqual(part.pose.subarray(i+6,i+9),expected.subarray(3));
    }
  }`,context);
});

test("wreck clipping preserves the order of whole and partially visible triangles", () => {
  vm.runInContext(`{
    const mesh = new Mesh(), clipped = new Mesh();
    const add = (x,first,last) => mesh.triangle([x,first,0],[x+1,first,0],[x,last,1],[1,1,1],MATERIAL.armor);
    add(0,1,1);
    add(2,1,1);
    add(4,-1,-1);
    add(6,1,-1);
    add(8,1,1);
    clipWreck(clipped,mesh.vertices,{heightAt:() => -.012},new Float32Array(4*VERTEX_SIZE));
    assert.equal(clipped.length,5*WRECK_TRIANGLE);
    assert.deepEqual(clipped.vertices.subarray(0,2*WRECK_TRIANGLE),mesh.vertices.subarray(0,2*WRECK_TRIANGLE));
    assert.deepEqual(clipped.vertices.subarray(4*WRECK_TRIANGLE),mesh.vertices.subarray(4*WRECK_TRIANGLE));
    const points = [];
    for (let i=2*WRECK_TRIANGLE;i<4*WRECK_TRIANGLE;i+=VERTEX_SIZE) {
      points.push(Array.from(clipped.vertices.subarray(i,i+3)));
    }
    assert.deepEqual(points,[[6,1,0],[7,1,0],[6.5,0,.5],[6,1,0],[6.5,0,.5],[6,0,.5]]);
  }`,context);
});
