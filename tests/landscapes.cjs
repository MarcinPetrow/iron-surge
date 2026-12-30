"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const vm = require("node:vm");
const fs = require("node:fs");
const ctx = vm.createContext({assert});
for (const name of ["world","spatial","maps","particles","combat","vehicle-model","map-definition"]) {
  vm.runInContext(fs.readFileSync(__dirname+"/../dist/"+name+".js","utf8"),ctx);
}
const check = (title,script)=>test(title,()=>vm.runInContext("(()=>{"+script+"})()",ctx));

check("Solo landscapes preserve original maps, road centres and water crossings",`
  for (const [i,m] of missions.entries()) {
    assert.equal(landscapeMission(m,"original"),m);
    const original = gradeTerrain(m,i);
    const chosen = landscapeMission(m,sectorLandscapes[i]);
    assert.notEqual(chosen,m);
    assert.equal(m.biome,undefined);
    assert.equal(chosen.targets,m.targets);
    const modified = gradeTerrain(chosen,i);
    for (const [x,z] of m.crossings ?? []) {
      assert.equal(hazardAt(chosen,x,z),hazardAt(m,x,z));
      assert.equal(modified(x,z),original(x,z));
    }
    for (const [x,z] of m.roads) assert.ok(Math.abs(modified(x,z)-original(x,z))<.35);
  }
`);

check("Five landscape IDs round trip with distinct ground and weather",`
  const colors = new Set();
  for (const id of Object.keys(landscapes)) {
    const map = {...campaignMapDefinition(1),biome:id};
    assert.deepEqual(validateMapDefinition(map),[]);
    const mission = missionFromMapDefinition(readMapDefinition(JSON.stringify(map)));
    assert.equal(vegetationBiome(mission).habitat,id);
    assert.equal(mission.weather.profile,landscapes[id].weather);
    colors.add(mission.ground.join());
    const override = missionFromMapDefinition({...map,lighting:{profile:"night"},weather:{profile:"rain"}});
    assert.equal(override.weather.profile,"rain");
    assert.deepEqual(override.sky,MAP_LIGHTING_PRESETS.night.sky);
  }
  assert.equal(colors.size,5);
`);

check("All three tree detail levels generate deterministic finite geometry",`
  for (const habitat of Object.keys(landscapes)) for (const lod of [0,1,2]) {
    const build = ()=>{
      const mesh = new Mesh();
      drawForestTree(mesh,{x:2,y:1,z:4,size:7,seed:917,habitat,kind:forestKind(vegetationBiomes[habitat],.43,.5)},lod);
      return mesh.data.slice(0,mesh.length);
    };
    const vertices = build();
    assert.ok(vertices.length>0 && vertices.every(Number.isFinite));
    assert.deepEqual(build(),vertices);
  }
`);

check("Snow, falling leaves and embers use ambient particle budgets",`
  for (const profile of ["snow","leaves","embers"]) {
    const weather = MAP_WEATHER_PRESETS[profile], emitted = [];
    const camera = {eye:[0,12,0],front:[0,0,1],up:[0,1,0],right:[1,0,0],zoom:[1,1]};
    spawnWeather({add:type=>emitted.push(type),floorAt:()=>-100},{...weather,profile},camera,10,randomFrom(2));
    assert.equal(emitted.length,10);
    assert.ok(emitted.every(type=>type===profile && FX[type].ambient));
  }
`);
