const assert = require("node:assert/strict");
const {webcrypto} = require("node:crypto");
const {existsSync,readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");

const projectRoot = join(__dirname,"..");
const gameDirectory = existsSync(join(projectRoot,"index.html")) ? projectRoot : join(projectRoot,"dist");
const context = vm.createContext({assert,console,crypto:webcrypto});
for (const name of ["world","spatial","maps","combat","vehicle-model","map-definition","simulation","map-editor"]) {
  const script = readFileSync(join(gameDirectory,name+".js"),"utf8");
  vm.runInContext(script,context,{filename:name+".js"});
}

vm.runInContext(`
  for (const [index,legacy] of missions.entries()) {
    const definition = campaignMapDefinition(index);
    assert.deepEqual(validateMapDefinition(definition),[]);
    assert.deepEqual(mapTestIssues(definition),[]);
    const adapted = missionFromMapDefinition(readMapDefinition(JSON.stringify(definition)));
    assert.equal(missionRadius(adapted),missionRadius(legacy));
    for (const key of ["start","exit","targets","supplies","enemies","roads","works","relief","sectors","hazard"]) {
      assert.deepEqual(adapted[key],legacy[key],legacy.name+" "+key);
    }
    const originalCatalog = new Map(), adaptedCatalog = new Map();
    const before = makeTerrain(legacy,index,originalCatalog);
    const after = makeTerrain(adapted,0,adaptedCatalog);
    assert.deepEqual(after.surface.x,before.surface.x);
    assert.deepEqual(after.surface.z,before.surface.z);
    assert.deepEqual(after.surface.samples,before.surface.samples);
    assert.deepEqual(after.ballisticSolids.map(({min,max}) => [min,max]),before.ballisticSolids.map(({min,max}) => [min,max]));
    assert.deepEqual([...adaptedCatalog.keys()],[...originalCatalog.keys()]);
    const baseline = new MissionSimulation(index);
    const adaptedMatch = new MissionSimulation(index,{mission:adapted});
    assert.deepEqual(adaptedMatch.targets.map(({type,core}) => [type,Boolean(core)]),
      baseline.targets.map(({type,core}) => [type,Boolean(core)]));
    assert.deepEqual(adaptedMatch.enemies.map(({vehicle}) => vehicle),baseline.enemies.map(({vehicle}) => vehicle));
    for (const [x,z] of [...legacy.crossings ?? [],...legacy.islands ?? []]) {
      assert.equal(hazardAt(adapted,x,z),false);
      assert.equal(after.surface.heightAt(x,z),before.surface.heightAt(x,z));
    }
  }

  const blank = emptyMapDefinition();
  assert.equal(mapTestIssues(blank).length,3);
  assert.throws(() => readMapDefinition(JSON.stringify({...blank,schemaVersion:9})),/Wersja/);
  const generated = {...blank,radius:100,profile:2,hazard:{type:"water",south:-10,north:10},objects:[
    {id:"start",kind:"start",x:0,z:-45},{id:"exit",kind:"exit",x:0,z:45},
    {id:"test-target",kind:"target",x:10,z:32,model:1,core:false},
    {id:"bridge",kind:"crossing",x:0,z:0,width:16,depth:20},
    {id:"scenery",kind:"scenery",model:"container",x:15,z:-24,width:8,depth:4,height:3}
  ]};
  assert.deepEqual(mapTestIssues(generated),[]);
  assert.throws(() => readMapDefinition(JSON.stringify({...generated,objects:[...generated.objects,generated.objects[0]]})),/identyfikator/);
  const wrongField = {...generated,objects:[{...generated.objects[0],radius:"invalid"},...generated.objects.slice(1)]};
  assert.throws(() => readMapDefinition(JSON.stringify(wrongField)),/nieznane pola/);
  const wet = {...generated,objects:[{...generated.objects[0],x:20,z:0},...generated.objects.slice(1)]};
  assert.match(mapTestIssues(wet)[0].message,/w płynie/);
  const custom = missionFromMapDefinition(generated);
  assert.equal(hazardAt(custom,0,0),false);
  assert.equal(hazardAt(custom,20,0),true);
  assert.equal(mapMaterial(custom,0,0),"pavement");
  const scenic = new Map();
  makeTerrain(custom,0,scenic);
  assert.equal(scenic.has("railway"),false);
  assert.equal(scenic.has("pipes"),false);
  assert.deepEqual(new GroundGrid(custom,0).samples,new GroundGrid(custom,3).samples);
  const sample = seed => {
    const catalog = new Map();
    makeTerrain(missionFromMapDefinition({...generated,seed}),0,catalog);
    return catalog.get("tower").mesh.vertices.slice(0,100);
  };
  assert.deepEqual(sample(123),sample(123));
  assert.notDeepEqual(sample(123),sample(124));
  const container = generated.objects.find(object => object.id === "scenery");
  assert.equal(mapEditorCanRotate(container),true);
  assert.equal(mapEditorCanRotate(generated.objects.find(object => object.kind === "crossing")),false);
  const orient = (width,depth) => {
    const changed = {...generated,objects:generated.objects.map(object => object.id === container.id ? {...object,width,depth} : object)};
    const mission = missionFromMapDefinition(changed);
    return makeTerrain(mission,mission.terrainProfile,new Map()).ballisticSolids.find(solid => solid.prop?.name === "Kontener");
  };
  const extent = ({min,max}) => [max[0]-min[0],max[2]-min[2]];
  assert.deepEqual(extent(orient(8,4)),[8,4]);
  assert.deepEqual(extent(orient(4,8)),[4,8]);
  console.log("Four campaign map round trips, terrain and collision parity, schema validation, seeded generation and rotated container collision passed.");
`,context);
