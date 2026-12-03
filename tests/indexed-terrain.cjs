"use strict";

const assert = require("node:assert/strict");
const {existsSync,readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = join(__dirname,"..");
const runtime = existsSync(join(root,"index.html")) ? root : join(root,"dist");
const context = vm.createContext({assert});
for (const name of ["world","spatial","maps","render"]) {
  vm.runInContext(readFileSync(join(runtime,name+".js"),"utf8"),context,{filename:name+".js"});
}

test("terrain indices preserve the full vertex attributes and range order", () => {
  vm.runInContext(`{
    const first = new Uint32Array(6*VERTEX_SIZE);
    first[VERTEX_SIZE+9] = 4;
    first[2*VERTEX_SIZE+10] = 0x80000000;
    first[4*VERTEX_SIZE+9] = 4;
    first[5*VERTEX_SIZE+10] = 0x80000000;
    const second = new Uint32Array(3*VERTEX_SIZE);
    const parts = [new Float32Array(first.buffer),new Float32Array(second.buffer)];
    const {vertices,indices} = indexStaticTerrain(parts,9);
    assert.deepEqual(Array.from(indices),[0,1,2,0,1,2,3,3,3]);
    const expanded = new Uint32Array(9*VERTEX_SIZE);
    for (const [i,index] of indices.entries()) {
      expanded.set(vertices.subarray(index*VERTEX_SIZE,(index+1)*VERTEX_SIZE),i*VERTEX_SIZE);
    }
    assert.deepEqual(expanded.subarray(0,first.length),first);
    assert.deepEqual(expanded.subarray(first.length),second);
  }`,context);
});

test("the shared terrain buffer addresses vertices beyond the 16-bit range", () => {
  vm.runInContext(`{
    const count = 65538;
    const part = new Float32Array(count*VERTEX_SIZE);
    for (let i=0;i<count;i++) part[i*VERTEX_SIZE] = i;
    const {vertices,indices} = indexStaticTerrain([part],count);
    assert.equal(vertices.length,part.length);
    assert.equal(indices[65537],65537);
    assert.equal(new Float32Array(vertices.buffer)[65537*VERTEX_SIZE],65537);
  }`,context);
});

test("indexed draws use byte offsets and other batches keep using array draws", () => {
  vm.runInContext(`{
    const calls = [];
    const gl = {
      ARRAY_BUFFER:1,ELEMENT_ARRAY_BUFFER:2,TRIANGLES:4,UNSIGNED_INT:0x1405,
      bindBuffer() {}, enableVertexAttribArray() {}, vertexAttribPointer() {}, disableVertexAttribArray() {},
      drawElements(...args) { calls.push(["elements",...args]); },
      drawArrays(...args) { calls.push(["arrays",...args]); }
    };
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      gl,terrain:{},terrainIndices:{},dynamic:{}
    });
    const ranges = [{first:9,count:6}];
    renderer.draw(renderer.terrain,24,{point:0},ranges);
    renderer.draw(renderer.dynamic,6,{point:0});
    renderer.terrainIndices = null;
    renderer.draw(renderer.terrain,24,{point:0},ranges);
    assert.equal(JSON.stringify(calls),JSON.stringify([
      ["elements",4,6,0x1405,36],["arrays",4,0,6],["arrays",4,9,6]
    ]));
  }`,context);
});
