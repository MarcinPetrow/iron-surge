const assert = require("node:assert/strict");
const {webcrypto} = require("node:crypto");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");

const gameDirectory = join(__dirname,"..","dist");
const context = vm.createContext({assert,console,crypto:webcrypto,btoa,atob});
for (const name of ["world","spatial","maps","combat","vehicle-model","render","hdr-environment","map-definition","simulation","map-editor"]) {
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
    for (const key of ["sky","fog","mist","sun","sunlight","ambient"]) assert.deepEqual(adapted[key],legacy[key]);
    assert.equal(adapted.exposure,0);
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

  const refinery = missions[0];
  const refineryTerrain = makeTerrain(refinery,0);
  const refineryForest = refineryTerrain.forestField;
  const camera = new Camera({clientWidth:1000,clientHeight:625});
  const [x,z] = refinery.start;
  camera.camera({x,z,hover:false},0,false,.256,null,refineryTerrain.surface.heightAt(x,z));
  const view = cameraPlanes(camera,70);
  const inFrame = refineryForest.visibleTiles(view,camera.eye,75).flatMap(tile => tile.plants)
    .filter(({x,y,z,size}) => boundsInPlanes({min:[x,y+size*.7,z],max:[x,y+size*.7,z]},view));
  assert.ok(inFrame.length>=30,inFrame.length);
  assert.ok(inFrame.every(({x,z}) => mapMaterial(refinery,x,z)==="earth" &&
    Math.hypot(x-refinery.start[0],z-refinery.start[1])>=9));

  const blank = emptyMapDefinition();
  assert.equal(mapTestIssues(blank).length,3);
  assert.throws(() => readMapDefinition(JSON.stringify({...blank,schemaVersion:9})),/version is unsupported/);
  const generated = {...blank,radius:100,profile:2,hazard:{type:"water",south:-10,north:10},objects:[
    {id:"start",kind:"start",x:0,z:-45},{id:"exit",kind:"exit",x:0,z:45},
    {id:"test-target",kind:"target",x:10,z:32,model:1,core:false},
    {id:"bridge",kind:"crossing",x:0,z:0,width:16,depth:20},
    {id:"scenery",kind:"scenery",model:"container",x:15,z:-24,width:8,depth:4,height:3}
  ]};
  assert.deepEqual(mapTestIssues(generated),[]);
  assert.throws(() => readMapDefinition(JSON.stringify({...generated,objects:[...generated.objects,generated.objects[0]]})),/duplicate ID/);
  const wrongField = {...generated,objects:[{...generated.objects[0],radius:"invalid"},...generated.objects.slice(1)]};
  assert.throws(() => readMapDefinition(JSON.stringify(wrongField)),/unknown fields/);
  const wet = {...generated,objects:[{...generated.objects[0],x:20,z:0},...generated.objects.slice(1)]};
  assert.match(mapTestIssues(wet)[0].message,/is in liquid/);
  const custom = missionFromMapDefinition(generated);
  const lighting = {profile:"night",exposure:.75};
  const nightMap = readMapDefinition(JSON.stringify({...generated,lighting}));
  const nightMission = missionFromMapDefinition(nightMap);
  const panorama = packMapPanorama({...bakeEnvironmentCube(() => [2,1,.5],HDR_RANGE_LOG),
    width:64,height:32,exposure:-.5},"sunset.hdr");
  const probe = {id:"test-probe",kind:"probe",x:4,z:-15,width:16,depth:12,height:6};
  const panoramaMap = readMapDefinition(JSON.stringify({...generated,lighting:{...lighting,panorama},
    objects:[...generated.objects,probe]}));
  assert.deepEqual(missionFromMapDefinition(panoramaMap).reflectionProbe,probe);
  assert.throws(() => readMapDefinition(JSON.stringify({...generated,objects:[{...probe,height:1}]})),/Reflection probe width/);
  assert.throws(() => readMapDefinition(JSON.stringify({...generated,objects:[probe,{...probe,id:"second-probe"}]})),/Only one object/);
  assert.deepEqual(panoramaMap.lighting.panorama,panorama);
  assert.equal(missionFromMapDefinition(panoramaMap).environmentPanorama,panoramaMap.lighting.panorama);
  assert.equal(unpackMapPanorama(panoramaMap.lighting.panorama).sharp.length,6);
  assert.throws(() => readMapDefinition(JSON.stringify({...generated,lighting:{...lighting,
    panorama:{...panorama,cubeData:"invalid"}}})),/HDR panorama/);
  assert.deepEqual(nightMap.lighting,lighting);
  assert.deepEqual(nightMission.sunlight,MAP_LIGHTING_PRESETS.night.sunlight);
  const light = {id:"test-light",kind:"light",x:4,z:-15,height:3,tone:"warm",strength:2};
  const litDefinition = readMapDefinition(JSON.stringify({...generated,objects:[...generated.objects,light]}));
  assert.deepEqual(mapTestIssues(litDefinition),[]);
  assert.deepEqual(litDefinition.objects.at(-1),light);
  const litMission = missionFromMapDefinition(litDefinition);
  assert.deepEqual(litMission.pointLights,[{id:"test-light",x:4,z:-15,height:3,color:[2,1.2,.58]}]);
  assert.deepEqual(new GroundGrid(litMission,2).samples,new GroundGrid(custom,2).samples);
  assert.throws(() => readMapDefinition(JSON.stringify({...generated,objects:[{...light,tone:"unknown"}]})),/A light requires/);
  assert.throws(() => readMapDefinition(JSON.stringify({...generated,objects:[{...light,strength:5}]})),/A light requires/);
  assert.equal(nightMission.exposure,.75);
  assert.deepEqual(nightMission.ground,custom.ground);
  assert.deepEqual(new GroundGrid(nightMission,2).samples,new GroundGrid(custom,2).samples);
  assert.equal(hazardAt(nightMission,20,0),hazardAt(custom,20,0));
  for (const invalid of [null,[],{profile:"rain",exposure:0},{profile:"default",exposure:1.6},
    {profile:"clear",exposure:"0"},{profile:"clear"},{profile:"clear",exposure:0,fog:0}]) {
    assert.throws(() => readMapDefinition(JSON.stringify({...generated,lighting:invalid})),/Lighting requires/);
  }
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
    return makeTerrain(mission,mission.terrainProfile,new Map()).ballisticSolids.find(solid => solid.prop?.name === "Container");
  };
  const extent = ({min,max}) => [max[0]-min[0],max[2]-min[2]];
  assert.deepEqual(extent(orient(8,4)),[8,4]);
  assert.deepEqual(extent(orient(4,8)),[4,8]);
  console.log("Four campaign map round trips, terrain and collision parity, schema validation, seeded generation and rotated container collision passed.");
`,context);
