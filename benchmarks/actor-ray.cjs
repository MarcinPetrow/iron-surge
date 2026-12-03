"use strict";

const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {existsSync,readFileSync} = require("node:fs");
const {join,resolve} = require("node:path");
const {performance} = require("node:perf_hooks");
const vm = require("node:vm");

const [count="100",samplesArg="768"] = process.argv.slice(2);
const actorCount = Number(count), samples = Number(samplesArg);
assert.ok([10,100,500,1000].includes(actorCount) && Number.isSafeInteger(samples) && samples>0,
  "Usage: node benchmarks/actor-ray.cjs 10|100|500|1000 [sample count]");
const root = join(__dirname,"..");
const runtime = resolve(process.env.IRON_RUNTIME ?? (existsSync(join(root,"index.html")) ? root : join(root,"dist")));
const hash = createHash("sha256"), digest = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const context = vm.createContext({actorCount,samples,performance,digest});
for (const name of ["world","spatial","maps","combat","vehicle-model","city-map","simulation"]) {
  const script = readFileSync(join(runtime,name+".js"),"utf8");
  hash.update(name).update("\0").update(script).update("\0");
  vm.runInContext(script,context,{filename:name+".js"});
}
const result = vm.runInContext(`
  const random = randomFrom(0x539ea6);
  const variants = Object.entries(ENEMY_TYPES).map(([type,profile]) =>
    ({profile,hover:profile.hover,vehicle:enemyVehicleSpec(type,"actor-bench-"+type,profile)}));
  const poses = Array.from({length:8},(_,phase) => {
    const enemies = Array.from({length:actorCount},(_,i) => ({
      ...(i%9 ? variants[i%variants.length] : {}),
      id:i+10,x:(random()-.5)*380,z:(random()-.5)*380,
      groundY:(random()-.5)*3,angle:random()*TAU,aim:random()*TAU,
      groundPitch:(random()-.5)*.8,groundRoll:(random()-.5)*.8,
      hp:i%13 ? 100 : 0,sinkDepth:i%17 ? 0 : .38,
      jump:i%19===0 ? {stage:"air",height:1.75} : undefined
    }));
    const players = Array.from({length:4},(_,i) => ({
      id:i,x:-9+i*6+phase*.6,z:-13+i*3,groundY:0,hp:100,hover:i%2===0,
      angle:phase*.4+i,aim:i*1.7,groundPitch:(random()-.5)*.8,groundRoll:(random()-.5)*.8
    }));
    const targets = Array.from({length:12},(_,i) => ({
      id:actorCount+20+i,x:(random()-.5)*270,z:(random()-.5)*270,groundY:(random()-.5)*2,
      type:i%3,core:i%4===0,hp:i%5 ? 100 : 0
    }));
    return {enemies,players,targets,time:phase/30};
  });
  const prop={id:"tower",hp:100};
  const cells=indexSolids([{min:[-10,-2,18],max:[10,8,28],prop}]);
  const sim=Object.assign(Object.create(MissionSimulation.prototype),{
    mission:missions[0],terrain:{solidIndex:cells,surface:{hit:() => null}}
  });
  const workload = Array.from({length:samples},(_,i) => {
    const pose=poses[i%poses.length], hostile=i%8===0;
    const source=[(random()-.5)*300,(random()-.4)*6,(random()-.5)*300];
    const unit=hostile ? pose.players[i%4] : pose.enemies[(i*71)%actorCount];
    const aim=[unit.x,(unit.groundY ?? 0)+.7,unit.z];
    const bearing=i%5===0 ? normalized([random()-.5,random()*.2,random()-.5]) : normalized(sub(aim,source));
    const excluded=i%17===0 ? new Set([unit]) : undefined;
    return {pose,args:[source,bearing,i%7===0 ? 2 : 186,hostile,excluded]};
  });
  const trace = ({pose,args}) => {
    Object.assign(sim,pose);
    return sim.traceShot(...args);
  };
  for (let i=0;i<Math.min(128,samples);i++) trace(workload[i]);
  const started=performance.now();
  const hits=workload.map(trace);
  const traceMs=performance.now()-started;

  let basisCalls=0, boxCalls=0;
  const originalBasis=tankBasis, originalBox=rayBox;
  tankBasis = unit => {basisCalls++; return originalBasis(unit);};
  rayBox = (...args) => {boxCalls++; return originalBox(...args);};
  try {
    for (const sample of workload) trace(sample);
  } finally {
    tankBasis=originalBasis;
    rayBox=originalBox;
  }
  const contacts=hits.map(hit => hit && [hit.point,hit.normal,hit.unit?.id ?? null,hit.prop?.id ?? null,hit.structure,hit.surface]);
  ({traceMs,basisCalls,boxCalls,hits:hits.filter(Boolean).length,contactSHA256:digest(contacts)})
`,context,{filename:"actor-ray-fixture"});
console.log(JSON.stringify({actorCount,samples,node:process.version,runtimeSHA256:hash.digest("hex"),...result},null,2));
