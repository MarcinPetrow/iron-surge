"use strict";

const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {existsSync,readFileSync} = require("node:fs");
const {join,resolve} = require("node:path");
const {performance} = require("node:perf_hooks");
const vm = require("node:vm");

const [fixture="diagonal",count="4096"] = process.argv.slice(2);
const samples = Number(count);
assert.ok(["short","diagonal","stress"].includes(fixture) && Number.isSafeInteger(samples) && samples>0,
  "Usage: node benchmarks/spatial-ray.cjs short|diagonal|stress [sample count]");
const root = join(__dirname,"..");
const runtime = resolve(process.env.IRON_RUNTIME ?? (existsSync(join(root,"index.html")) ? root : join(root,"dist")));
const hash = createHash("sha256"), digest = data => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const context = vm.createContext({fixture,samples,performance,digest});
for (const name of ["world","spatial","maps","city-map","simulation"]) {
  const script = readFileSync(join(runtime,name+".js"),"utf8");
  hash.update(name).update("\0").update(script).update("\0");
  vm.runInContext(script,context,{filename:name+".js"});
}
const result = vm.runInContext(`
  const random = randomFrom(0x18a207b);
  const solids = [];
  for (let column=0;column<100;column++) for (let row=0;row<100;row++) {
    const x=(column-50)*25+random()*5, z=(row-50)*25+random()*5;
    const w=9+random()*7, d=9+random()*7, h=4+random()*20;
    const solid={min:[x,0,z],max:[x+w,h,z+d]};
    if (row%3===0) solid.footprint=[[x,z],[x+w,z+1],[x+w-1,z+d],[x,z+d-1]];
    else solid.prop={id:solids.length,hp:row%17===0 ? 0 : 100};
    solids.push(solid);
  }
  const indexed = indexSolids(solids);
  let lookups = 0;
  const cells = {get(key) {lookups++; return indexed.get(key);}};
  const rays = Array.from({length:samples},(_,i) => {
    const angle = (i%4)*Math.PI/2+Math.PI/4+(random()-.5)*.24;
    const length = fixture==="short" ? 1.5 : fixture==="diagonal" ? 144+random()*42 : 800+random()*220;
    return [[(random()-.5)*1500,3+(random()-.5)*2,(random()-.5)*1500],
      normalized([Math.sin(angle),(random()-.5)*.04,Math.cos(angle)]),length];
  });
  const simulation = Object.assign(Object.create(MissionSimulation.prototype),{
    terrain:{solidIndex:cells,surface:{hit:() => null}},targets:[],players:[],enemies:[]
  });
  const query = typeof solidsAlongRay==="function" ? solidsAlongRay : solidsOnPath;
  for (let i=0;i<Math.min(512,samples);i++) {
    query(cells,...rays[i]);
    simulation.traceShot(...rays[i]);
  }
  lookups = 0;
  let candidates = 0;
  let started = performance.now();
  for (const ray of rays) candidates += query(cells,...ray).size;
  const queryMs = performance.now()-started, queryLookups = lookups;
  lookups = 0;
  started = performance.now();
  const hits = rays.map(ray => simulation.traceShot(...ray));
  const traceMs = performance.now()-started, traceLookups = lookups;
  const contacts = hits.map(hit => hit && [hit.point,hit.normal,hit.prop?.id ?? null]);
  ({solids:solids.length,queryLookups,candidates,queryMs,traceLookups,traceMs,
    hits:hits.filter(Boolean).length,contactSHA256:digest(contacts)})
`,context,{filename:"spatial-ray-fixture"});
console.log(JSON.stringify({fixture,samples,node:process.version,runtimeSHA256:hash.digest("hex"),...result},null,2));
