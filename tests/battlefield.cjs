"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const context = vm.createContext({assert,btoa,atob});
for (const name of ["world","spatial","maps","particles","combat","vehicle-model","wrecks","city-earcut","city-map",
  "map-definition","simulation","benchmark-workload","battlefield","battlefield-range"]) {
  vm.runInContext(readFileSync(join(__dirname,"..","dist",name+".js"),"utf8"),context,{filename:name+".js"});
}
vm.runInContext(`
  const camera = Object.assign(new Camera(),{
    prepare(m,index,terrain) {
      this.setTerrain(terrain);
      this.forestField = terrain.forestField;
    },
    render(mesh) {
      assert.ok(mesh.vertices.every(Number.isFinite));
    }
  });
  const lab = new BattlefieldRange(camera);
`,context);

test("excavation changes solo contact height and resets on rewind", () => {
  vm.runInContext(`{
    lab.frame("crater",0);
    const y = camera.surface.heightAt(2,-22);
    lab.frame("crater",60);
    assert.equal(lab.field.craters.length,1);
    assert.ok(camera.surface.heightAt(2,-22)<y-.65);
    assert.ok(lab.field.pressure[3]>0);
    lab.frame("crater",0);
    assert.equal(camera.surface.heightAt(2,-22),y);
    lab.field.dispose();
    const network = new LivingBattlefield(camera,lab.fx,lab.wrecks,true);
    network.excavate(2,-22,3);
    assert.equal(camera.surface.heightAt(2,-22),y);
    network.dispose();
  }`,context);
});

test("fallen trees stay out of regenerated tiles and fire moves with wind", () => {
  vm.runInContext(`{
    lab.frame("forest",16);
    const count = lab.field.fires.length;
    assert.ok(count>0 && lab.field.trees.length>0);
    const tree = lab.field.trees[0];
    assert.equal(camera.forestField.mesh({plants:[tree.plant]},1).length,0);
    lab.frame("forest",155);
    assert.ok(tree.landed && lab.field.fires.length>count);
    assert.ok(lab.fx.live.some(p => p.type==="plume" && p.vx>0));
    const signature = JSON.stringify(lab.field.scars.map(p => [p.x,p.z]));
    lab.frame("forest",0);
    lab.frame("forest",155);
    assert.equal(JSON.stringify(lab.field.scars.map(p => [p.x,p.z])),signature);
  }`,context);
});

test("water reacts without ignition and weather releases after changing scenes", () => {
  vm.runInContext(`{
    lab.frame("water",35);
    assert.ok(lab.field.waves.length && lab.fx.live.some(p => p.type==="spray"));
    assert.equal(lab.field.fires.length+lab.field.craters.length,0);
    lab.frame("storm",194);
    assert.ok(lab.field.flash>0 && lab.field.wet>.4 && lab.fx.live.some(p => p.type==="droplet"));
    lab.frame("hangar",120);
    assert.equal(lab.field.wet,0);
    const hangar = camera.destructibles.find(p => p.name==="Hangar");
    assert.ok(hangar.hp>0 && lab.field.damaged.get(hangar).length<hangar.vertices.length);
    lab.frame("wreck",570);
    assert.ok(lab.wrecks.parts.some(p => p.settled && p.sink===0));
  }`,context);
});
