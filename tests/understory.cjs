"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const ctx = vm.createContext({assert});
for (const name of ["world","spatial","maps","battlefield"]) {
  vm.runInContext(fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8"),ctx);
}
vm.runInContext(`
  const flat = {samples:[0],maxHeight:0,heightAt:()=>0,normalAt:()=>[0,1,0]};
  const fieldFor = (biome,understory=true)=>new ForestField({...missions[0],biome,understory},flat,()=>true);
`,ctx);
const check = (title,script)=>test(title,()=>vm.runInContext("(()=>{"+script+"})()",ctx));

check("Each biome adds reproducible brush without moving any trees",`
  for (const id of Object.keys(vegetationBiomes)) {
    const field = fieldFor(id);
    const tile = field.makeTile(-1,1,30);
    assert.ok(tile.brush.length>0,id);
    assert.deepEqual(tile.brush,field.makeTile(-1,1,30).brush);
    const bare = fieldFor(id,false).makeTile(-1,1,30);
    assert.deepEqual(tile.plants,bare.plants);
    assert.equal(bare.brush.length,0);
    const brushOnly = {...tile,plants:[]};
    const near = field.mesh(brushOnly,0), middle = field.mesh(brushOnly,1);
    assert.ok(near.length>middle.length && middle.length>0,id);
    assert.equal(field.mesh(brushOnly,2).length,0);
    assert.ok(near.every(Number.isFinite));
    for (let k=0;k<near.length;k+=VERTEX_SIZE) for (let axis=0;axis<3;axis++) {
      assert.ok(near[k+axis]>=tile.min[axis] && near[k+axis]<=tile.max[axis]);
    }
  }
`);

check("Roads, shores, mission markers and exclusion masks stay clear",`
  const m = {...missions[1],biome:"delta",works:[],roads:[[0,0,6,60]],crossings:[],
    hazard:[14,21],islands:[],targets:[],supplies:[],enemies:[],start:[9,9],exit:[-8,-10]};
  const field = scatterFlora(m,1,flat,[m.start,m.exit],[],()=>{});
  assert.equal(field.understoryClear(0,0),false);
  assert.equal(field.understoryClear(9,9),false);
  assert.equal(field.understoryClear(12,18),false);
  const all = field.makeTile(0,0,30).brush;
  assert.ok(all.length>0);
  assert.ok(all.every(p=>p.x>=4.6 && Math.hypot(p.x-9,p.z-9)>=5 && (p.z<14 || p.z>21)));
  field.understoryClear = ()=>false;
  assert.equal(field.makeTile(0,0,30).brush.length,0);
`);

check("Cleared shrubs stay removed after their tile regenerates",`
  const field = fieldFor("amber");
  const tile = field.makeTile(0,0,30);
  const plant = tile.brush[0];
  const battle = new LivingBattlefield({surface:flat,forestField:field},{mission:missions[0]},{});
  battle.topple(plant.x,plant.z,.1);
  assert.ok(battle.removed.has(plant.id));
  const regenerated = field.makeTile(0,0,30).brush.find(item=>item.id===plant.id);
  assert.ok(regenerated);
  assert.equal(field.mesh({plants:[],brush:[regenerated]},0).length,0);
  battle.dispose();
`);
