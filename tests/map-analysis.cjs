const assert = require("node:assert/strict");
const {webcrypto} = require("node:crypto");
const {existsSync,readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");

const projectRoot = join(__dirname,"..");
const gameDirectory = existsSync(join(projectRoot,"index.html")) ? projectRoot : join(projectRoot,"dist");
const context = vm.createContext({assert,console,crypto:webcrypto,performance});
for (const name of ["world","spatial","maps","combat","vehicle-model","map-definition","simulation","map-analysis"]) {
  const script = readFileSync(join(gameDirectory,name+".js"),"utf8");
  vm.runInContext(script,context,{filename:name+".js"});
}

vm.runInContext(`
  function finishAnalysis(analysis) {
    for (let step=analysis.next();;step=analysis.next()) if (step.done) return step.value;
  }
`,context);

vm.runInContext(`
  const blank = {...emptyMapDefinition(),radius:60,profile:1,objects:[
    {id:"spawn",kind:"start",x:5.35,z:-37},{id:"goal",kind:"target",x:5.3,z:35,model:1,core:false},
    {id:"escape",kind:"exit",x:7,z:49}
  ]};
  const evaluate = map => {
    assert.deepEqual(mapTestIssues(map),[]);
    const mission = missionFromMapDefinition(map);
    const simulation = new MissionSimulation(map.profile,{mission});
    simulation.setTerrain(makeTerrain(mission,map.profile,new Map()));
    return finishAnalysis(analyzeMapPassage(map,simulation));
  };
  const water = {...blank,hazard:{type:"water",south:-12,north:12}};
  const open = evaluate(water);
  assert.deepEqual(open.modes.map(({targets,exit}) => [targets,exit]),[[0,false],[1,true]]);
  assert.ok(open.warnings.some(warning => warning.id === "goal" && /tracks/.test(warning.message)));
  assert.ok(open.warnings.some(warning => warning.id === "escape" && /tracks/.test(warning.message)));
  const bridge = {id:"bridge",kind:"crossing",x:5.3,z:0,width:9,depth:24};
  const joined = evaluate({...water,objects:[...water.objects,bridge]});
  assert.deepEqual(joined.modes.map(({targets,exit}) => [targets,exit]),[[1,true],[1,true]]);
  const narrow = evaluate({...water,objects:[...water.objects,{...bridge,width:4.9}]});
  assert.ok(narrow.warnings.some(warning => warning.id === "bridge" && /Narrow bridge/.test(warning.message)));
  assert.deepEqual(narrow.modes.map(({targets,exit}) => [targets,exit]),[[0,false],[1,true]]);
  const lava = evaluate({...water,hazard:{...water.hazard,type:"lava"}});
  assert.deepEqual(lava.modes.map(({targets,exit}) => [targets,exit]),[[0,false],[1,true]]);

  const building = (id,x,z,width,depth = 8) => ({id,kind:"scenery",model:"bastion",x,z,width,depth,height:5});
  const barrier = evaluate({...blank,objects:[...blank.objects,building("wall",0,0,120)]});
  assert.deepEqual(barrier.modes.map(({targets,exit}) => [targets,exit]),[[0,false],[0,false]]);
  const blocked = evaluate({...blank,objects:[...blank.objects,building("blocked",5.35,-37,12)]});
  assert.match(blocked.issues[0].message,/inside an obstacle/);
  assert.equal(blocked.issues[0].id,"spawn");
  const props = mapClearanceWarnings({...blank,objects:[
    building("first",0,10,8),building("overlap",3,10,8),building("across",14,10,8)
  ]});
  assert.ok(props.some(({message}) => /footprints overlap/.test(message)));
  assert.ok(props.some(({message}) => /Narrow passage/.test(message)));
  const road = {id:"road",kind:"road",x:0,z:0,width:10,depth:35};
  const slopes = mapSlopeWarnings({...blank,objects:[road]},{heightAt:(x,z) => z*.8});
  assert.equal(slopes[0].id,"road");
  assert.match(slopes[0].message,/Steep slope/);
  assert.deepEqual(mapSlopeWarnings({...blank,objects:[road]},{heightAt:() => 5}),[]);
  console.log("Tracks and hover routes, offset bridge access, blocked start, overlaps, clearance and grade warnings passed.");
`,context);

if (process.argv.includes("--large")) vm.runInContext(`
  const map = campaignMapDefinition(3);
  const mission = missionFromMapDefinition(map);
  const simulation = new MissionSimulation(3,{mission});
  simulation.setTerrain(makeTerrain(mission,3,new Map()));
  const started = performance.now();
  const result = finishAnalysis(analyzeMapPassage(map,simulation));
  console.log("Industrial Belt route analysis:", Math.round(performance.now()-started), "ms", result.modes);
`,context);
