"use strict";

const assert = require("node:assert/strict");
const {readFileSync,existsSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = join(__dirname,"..");
const runtime = existsSync(join(root,"index.html")) ? root : join(root,"dist");
const context = vm.createContext({assert});
for (const name of ["world","spatial","maps","render"]) {
  vm.runInContext(readFileSync(join(runtime,name+".js"),"utf8"),context,{filename:name+".js"});
}
const GrassVertexBuffer = vm.runInContext("GrassVertexBuffer",context);
const GrassCoverField = vm.runInContext("GrassCoverField",context);
const GrassTileMesh = vm.runInContext("GrassTileMesh",context);
const indexSolids = vm.runInContext("indexSolids",context);
const stride = vm.runInContext("PACKED_TERRAIN_VERTEX_BYTES",context);
const retainedBytes = vm.runInContext("GRASS_RETAINED_TILE_BYTES",context);
const retainedLimit = vm.runInContext("GRASS_RETAINED_TILE_LIMIT",context);

function tile(id,count) {
  return {count,vertices:new Uint8Array(count*stride).fill(id),
    bounds:{min:[0,0,0],max:[1,1,1]}};
}

function setup(windows) {
  let bytes = new Uint8Array(), active = -1;
  const calls = [];
  const field = {tiles:new Map(),count:0,lod:{fadeEnd:48},update(cell) {
    if (cell===active) return false;
    active = cell;
    this.tiles = new Map(windows[cell].map(entry => [entry.vertices[0],entry]));
    this.count = windows[cell].reduce((sum,entry) => sum+entry.count,0);
    return true;
  }};
  const layer = new GrassVertexBuffer(field,{});
  const gl = {bindBuffer(){},bufferData(_,size) {
    bytes = new Uint8Array(size);
    calls.push({type:"allocate",size});
  },bufferSubData(_,offset,data) {
    assert.ok(offset+data.byteLength<=bytes.byteLength);
    bytes.set(data,offset);
    calls.push({type:"upload",offset,size:data.byteLength});
  }};
  function move(cell) {
    calls.length = 0;
    layer.update(gl,cell,0);
    const ranges = layer.visibleRanges([],[0,0,0]);
    const expected = windows[cell].filter(entry => entry.count);
    assert.equal(ranges.length,expected.length);
    for (const [i,range] of ranges.entries()) {
      assert.equal(range.count,expected[i].count);
      const start = range.first*stride, length = range.count*stride;
      assert.deepEqual(bytes.slice(start,start+length),expected[i].vertices);
    }
    const ordered = [...ranges].sort((a,b) => a.first-b.first);
    for (let i=1;i<ordered.length;i++) assert.ok(ordered[i-1].first+ordered[i-1].count<=ordered[i].first);
    return [...calls];
  }
  return {move,layer};
}

test("grass streaming retains resident geometry and draws in tile order", () => {
  const a = tile(1,3), b = tile(2,6), c = tile(3,3), d = tile(4,4);
  const {move} = setup([[a,b,c],[c,d,a],[a,b,c]]);
  assert.deepEqual(move(0),[{type:"allocate",size:15*stride},{type:"upload",offset:0,size:12*stride}]);
  assert.deepEqual(move(0),[]);
  assert.deepEqual(move(1),[{type:"upload",offset:3*stride,size:4*stride}]);
  assert.deepEqual(move(2),[{type:"upload",offset:3*stride,size:6*stride}]);
});

test("fragmentation, empty windows and growth keep draw offsets valid", () => {
  const a = tile(1,3), b = tile(2,7), c = tile(3,3), d = tile(4,5), e = tile(5,5), f = tile(6,22);
  const {move,layer} = setup([[a,b,c],[a,d,c],[e,c,d,a],[],[f]]);
  move(0);
  move(1);
  assert.deepEqual(move(2),[{type:"allocate",size:20*stride},{type:"upload",offset:0,size:16*stride}]);
  assert.deepEqual(move(3),[]);
  assert.equal(layer.ranges.size,0);
  assert.deepEqual(move(4),[{type:"allocate",size:28*stride},{type:"upload",offset:0,size:22*stride}]);
});

test("reversing a grass window restores tiles in the original draw order", () => {
  const field = new GrassCoverField({roads:[]},0,null,null);
  field.lod = {tile:10,radius:1,fadeEnd:48};
  field.makeTile = () => tile(1,3);
  const first = {};
  field.update(0,0,first);
  const initial = Array.from(field.tiles.entries());
  field.update(10,0,{});
  assert.equal(first.grassTileMisses,9);
  assert.equal(field.retainedBytes,3*3*stride);
  const returnStats = {};
  field.update(0,0,returnStats);
  assert.deepEqual(returnStats,{grassTileRestored:3,grassTileHits:6});
  assert.deepEqual(Array.from(field.tiles.entries()),initial);
  assert.ok(initial.every(([key,original]) => field.tiles.get(key)===original));
  assert.equal(field.update(0,0,returnStats),false);
});

test("retained grass is bounded by bytes and by empty-tile count", () => {
  const field = new GrassCoverField({roads:[]},0,null,null);
  field.lod = {tile:10,radius:0,fadeEnd:48};
  field.makeTile = () => tile(1,Math.floor(retainedBytes/stride/2)+1);
  for (const x of [0,10,20]) field.update(x,0);
  assert.equal(field.retained.size,1);
  assert.ok(field.retainedBytes<=retainedBytes);
  assert.equal(field.retained.has("0:0"),false);
  const stats = {};
  field.update(0,0,stats);
  assert.equal(stats.grassTileMisses,1);

  const empty = new GrassCoverField({roads:[]},0,null,null);
  empty.lod = field.lod;
  empty.makeTile = () => tile(0,0);
  for (let i=0;i<retainedLimit+10;i++) empty.update(i*10,0);
  assert.equal(empty.retained.size,retainedLimit);
  assert.equal(empty.retainedBytes,0);
  assert.equal(empty.retained.has("0:0"),false);
});

test("prefetch prepares a future tile without changing the active window", () => {
  const field = new GrassCoverField({roads:[]},0,null,null);
  field.lod = {tile:10,radius:0,fadeEnd:48,cells:1};
  field.fillTileRows = work => tile(work.ix,3);
  const idle = {timeRemaining:() => 5};
  field.update(0,0);
  assert.equal(field.prefetch(1,0,idle),null);
  assert.equal(field.prefetch(10,0,idle),"ready");
  assert.equal(field.prefetch(10,0,idle),null);
  assert.deepEqual(Array.from(field.tiles.keys()),["0:0"]);
  const stats = {};
  field.update(10,0,stats);
  assert.deepEqual(stats,{grassTilePrefetched:1});
  assert.deepEqual(Array.from(field.tiles.keys()),["1:0"]);
});

test("prefetch visits each candidate once even if the cache cannot retain the whole prediction", () => {
  const field = new GrassCoverField({roads:[]},0,null,null);
  field.lod = {tile:10,radius:1,fadeEnd:48,cells:1};
  const large = tile(1,Math.floor(retainedBytes/stride/2));
  field.fillTileRows = () => large;
  const idle = {timeRemaining:() => 5};
  for (let i=0;i<9;i++) assert.equal(field.prefetch(0,0,idle),"ready");
  assert.ok(field.retained.size<9);
  assert.ok(field.retainedBytes<=retainedBytes);
  assert.equal(field.prefetch(0,0,idle),null);
});

test("the active window completes a partial tile with the original seed and vertex order", () => {
  const surface = {heightAt:() => 0,normalAt:() => [0,1,0]};
  const field = new GrassCoverField({roads:[],generationSeed:49},0,surface,new Map(),true);
  field.lod = {tile:10,radius:0,fadeEnd:48,cells:8};
  const expected = field.makeTile(1,0,10);
  const oneRow = () => {
    let remaining = 1;
    return {timeRemaining:() => remaining-- > 0 ? 1 : 0};
  };
  field.update(0,0);
  assert.equal(field.prefetch(-10,0,oneRow()),"partial");
  const abandoned = field.prefetchWork;
  assert.equal(field.prefetch(10,0,oneRow()),"partial");
  assert.notEqual(field.prefetchWork,abandoned);
  assert.equal(field.prefetchWork.row,1);
  assert.equal(field.prefetch(10,0,oneRow()),"partial");
  assert.equal(field.prefetchWork.row,2);
  assert.equal(field.retained.has("1:0"),false);
  const stats = {};
  field.update(10,0,stats);
  assert.equal(stats.grassTileResumed,1);
  assert.equal(field.prefetchWork,null);
  assert.deepEqual(field.tiles.get("1:0"),expected);
});

test("tile-local obstacles preserve grass around grid seams and padded paths", () => {
  const surface = {heightAt:() => .5,normalAt:() => [0,1,0]};
  const roads = [[19.65,24,1,4],[-30,-20,1,4],[25,-22,4,1]];
  const crossings = [[27,29.8,5,1]];
  const solids = [
    {min:[19,-1,22],max:[19.8,2,27]},
    {min:[25.2,-1,25.8],max:[27,3,28],prop:{hp:0}},
    {min:[32,-1,24],max:[36,2,27]},
    {min:[-28,-1,-28],max:[-25,2,-22]}
  ];
  const mission = {roads,crossings,generationSeed:49};
  const field = new GrassCoverField(mission,0,surface,indexSolids(solids),true);
  const work = field.startTile(2,2,10);
  assert.deepEqual(Array.from(work.solids),[solids[0],solids[1]]);
  assert.deepEqual(Array.from(work.paths),[roads[0],crossings[0]]);
  for (const [ix,iz] of [[2,2],[-3,-3],[2,-3],[3,2],[0,0]]) {
    const reference = field.startTile(ix,iz,10);
    reference.paths = [...roads,...crossings];
    reference.solids = solids;
    assert.deepEqual(field.makeTile(ix,iz,10),field.fillTileRows(reference,field.lod.cells));
  }
});

test("grass normals keep the original byte rounding near quantization boundaries", () => {
  const mesh = new GrassTileMesh(0);
  const corners = [
    [0,.52,.19],[1,-.52,.19],
    [2,-.42,.19+.61*.67],[3,.42,.19+.61*.67],
    [4,0,.19+.67]
  ];
  for (const [index,side,ny] of corners) {
    const horizontalLength = Math.hypot(1,side);
    const length = Math.hypot(1,side,ny);
    for (let bin=-127;bin<127;bin++) {
      const target = (bin+.5)*length/(127*horizontalLength);
      if (Math.abs(target)>=1) continue;
      const boundary = Math.acos(target)-Math.atan(side);
      for (const shift of [-1e-8,0,1e-8]) {
        const bearing = boundary+shift;
        const dx = Math.cos(bearing), dz = Math.sin(bearing);
        const normal = [dx-dz*side,ny,dz+dx*side];
        const expected = normal.map(value =>
          Math.round(Math.fround(value/Math.hypot(...normal))*127)&255);
        mesh.length = 0;
        mesh.blade(0,0,0,dx,dz,.2,.03,.5,[1,1,1],1,.5,true);
        const offset = index*stride+16;
        assert.deepEqual(Array.from(mesh.cornerBytes.subarray(offset,offset+3)),expected);
      }
    }
  }
});

test("idle prefetch uses the latest focus, respects idle budget and ignores cancelled work", () => {
  vm.runInContext(`{
    const callbacks = [], calls = [], cancelled = [], discarded = [];
    globalThis.requestIdleCallback = callback => callbacks.push(callback);
    globalThis.cancelIdleCallback = id => cancelled.push(id);
    globalThis.performance = {now:() => 0};
    const field = {
      prefetch(x,z) { calls.push([x,z]); return "ready"; },
      cancelPrefetch() { discarded.push(true); }
    };
    const loader = new GrassPrefetch([{field}]);
    loader.follow(0,0);
    loader.follow(1,0);
    loader.follow(2,0);
    assert.equal(callbacks.length,1);
    callbacks[0]({timeRemaining:() => .5});
    assert.equal(calls.length,0);
    loader.follow(3,0);
    callbacks[1]({timeRemaining:() => 5});
    assert.deepEqual(calls,[[9,0]]);
    loader.follow(4,0);
    loader.follow(80,0);
    assert.deepEqual(cancelled,[3]);
    callbacks[2]({timeRemaining:() => 5});
    assert.deepEqual(calls,[[9,0]]);
    loader.follow(81,0);
    loader.cancel();
    callbacks[3]({timeRemaining:() => 5});
    assert.deepEqual(cancelled,[3,4]);
    assert.equal(discarded.length,2);
    assert.deepEqual(calls,[[9,0]]);
  }`,context);
});
