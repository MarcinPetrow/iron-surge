"use strict";

const assert = require("node:assert/strict");
const {createHash,webcrypto} = require("node:crypto");
const {existsSync,readFileSync,statSync} = require("node:fs");
const {resolve,join,basename} = require("node:path");
const {performance} = require("node:perf_hooks");
const vm = require("node:vm");

const [scenario = "BEN-016", count = "40", size = "1920x1080"] = process.argv.slice(2);
const scenarios = ["BEN-010","BEN-013","BEN-014","BEN-015","BEN-016","BEN-018","VIS-REF"];
const samples = Number(count), resolution = /^([1-9]\d*)x([1-9]\d*)$/.exec(size);
assert.ok(scenarios.includes(scenario) && Number.isSafeInteger(samples) && samples>0 && resolution,
  "Usage: node benchmarks/engine-baseline.cjs BEN-010|BEN-013|BEN-014|BEN-015|BEN-016|BEN-018|VIS-REF samples WIDTHxHEIGHT");
const [,width,height] = resolution.map(Number);
const root = join(__dirname,"..");
const runtime = resolve(process.env.IRON_RUNTIME ?? join(root,"dist"));
const captureTelemetry = process.env.IRON_CAPTURE==="1";
const cameraSweep = scenario==="BEN-016" && process.env.IRON_CAMERA_SWEEP==="1";
const reflectionTurn = scenario==="BEN-010" && process.env.IRON_REFLECTION_TURN==="1";
const streamingSweep = scenario==="BEN-014" && process.env.IRON_STREAMING_SWEEP==="1";
const streamingWater = streamingSweep && process.env.IRON_STREAMING_WATER==="1";
const streamingPace = scenario==="BEN-014" && !streamingSweep ? Number(process.env.IRON_STREAMING_PACE ?? 1.25) : 1.25;
assert.ok(streamingPace>0 && streamingPace<=1.25,"Streaming pace must be greater than zero and at most 1.25");
const prefetchGrass = process.env.IRON_GRASS_PREFETCH==="1";
const grassIdleBudget = Number(process.env.IRON_GRASS_IDLE_BUDGET ?? 5);
assert.ok(Number.isFinite(grassIdleBudget) && grassIdleBudget>=0,"Grass idle budget must be non-negative");
const staticInventory = process.env.IRON_STATIC_INVENTORY==="1";
const nativeContext = process.env.IRON_NATIVE_CONTEXT==="1";
const indexedTerrain = process.env.IRON_INDEXED_TERRAIN==="1";
const uintIndices = indexedTerrain && process.env.IRON_UINT_INDICES!=="0";
const geometryHash = process.env.IRON_GEOMETRY_DIGEST==="1" ? createHash("sha256") : null;
const referenceCamera = process.env.IRON_REFERENCE_CAMERA;
const referenceEnvironment = process.env.IRON_REFERENCE_ENVIRONMENT;
const referencePointLight = process.env.IRON_REFERENCE_POINT_LIGHT==="1";
const referenceShadowSweep = process.env.IRON_REFERENCE_SHADOW_SWEEP==="1";
const referenceExposure = Number(process.env.IRON_REFERENCE_EXPOSURE ?? 0);
const referenceVehicleMode = process.env.IRON_REFERENCE_VEHICLE ?? "tracked";
const referenceProbe = process.env.IRON_REFERENCE_PROBE==="1";
const referenceHdrPath = process.env.IRON_REFERENCE_HDR;
const referenceHdrExposure = Number(process.env.IRON_REFERENCE_HDR_EXPOSURE ?? 0);
const qualityPreset = process.env.IRON_RENDER_QUALITY ?? (referenceHdrPath ? "custom" : "high");
assert.ok(!referenceHdrPath || scenario==="VIS-REF" && qualityPreset==="custom","A local HDR file requires VIS-REF and the Custom preset");
assert.ok(!referenceProbe || referenceHdrPath,"A local reflection probe requires an HDR panorama");
function readReferenceHdr(maxBytes) {
  const stat = statSync(referenceHdrPath);
  assert.ok(stat.isFile() && stat.size<=maxBytes,"HDR source must be a regular file of at most 40 MiB");
  const bytes = readFileSync(referenceHdrPath);
  return {bytes,name:basename(referenceHdrPath),sha256:createHash("sha256").update(bytes).digest("hex")};
}
const antiAliasing = process.env.IRON_RENDER_AA==="1";
const hdrScene = process.env.IRON_HDR_SCENE==="1";
const excludeBloom = process.env.IRON_RENDER_POST==="0";
const viewDistanceScale = Number(process.env.IRON_VIEW_DISTANCE);
const lodScale = Number(process.env.IRON_LOD_SCALE);
const shadowScale = Number(process.env.IRON_SHADOW_SCALE);
const shadowReach = Number(process.env.IRON_SHADOW_REACH);
const localLights = Number(process.env.IRON_LOCAL_LIGHTS);
const particleDensity = Number(process.env.IRON_PARTICLE_DENSITY);
const floodHaze = process.env.IRON_FLOOD_HAZE === undefined ? undefined : process.env.IRON_FLOOD_HAZE==="1";
const textureSize = Number(process.env.IRON_TEXTURE_SIZE);
const terrainDetail = process.env.IRON_TERRAIN_DETAIL === undefined ? undefined : process.env.IRON_TERRAIN_DETAIL==="1";
const environmentMap = Boolean(referenceHdrPath) || process.env.IRON_ENVIRONMENT_MAP==="1";
const environmentLighting = process.env.IRON_ENVIRONMENT_LIGHTING==="1";
const waterDetail = process.env.IRON_WATER_DETAIL === undefined ? undefined : process.env.IRON_WATER_DETAIL==="1";
const telemetryScript = join(runtime,"performance.js");
if (captureTelemetry) assert.ok(existsSync(telemetryScript),"This runtime has no telemetry script");

// Command accounting only. This backend performs no validation, rasterization, or presentation.
const constants = {ARRAY_BUFFER:0x8892,ELEMENT_ARRAY_BUFFER:0x8893,UNSIGNED_INT:0x1405,
  STATIC_DRAW:0x88e4,DYNAMIC_DRAW:0x88e8,RGBA:0x1908,
  TRIANGLES:4,FRAMEBUFFER_COMPLETE:0x8cd5,HIGH_FLOAT:0x8df2,DEPTH_COMPONENT16:0x81a5,
  TEXTURE_CUBE_MAP_POSITIVE_X:0x8515,COLOR_BUFFER_BIT:0x4000,DEPTH_BUFFER_BIT:0x0100,TEXTURE0:0x84c0};
const objects = new Set(["createShader","createProgram","createBuffer","createTexture","createRenderbuffer","createFramebuffer"]);
const resources = new Map(), bindings = {};
let grassBuffers = new Set();
let frame;
const emptyCounters = () => ({drawCalls:0,triangles:0,uploads:0,uploadedBytes:0,staticUploadBytes:0,
  partialUploadBytes:0,bufferAllocations:0,grassUploadBytes:0,grassMs:0,forestMs:0,grassUpdates:0,reflectionPasses:0});
function hashGeometry(vertices,offset) {
  geometryHash.update(`${offset}:${vertices.byteLength}:`);
  geometryHash.update(Buffer.from(vertices.buffer,vertices.byteOffset,vertices.byteLength));
}
const gl = new Proxy(constants,{get(target,name) {
  if (name in target) return target[name];
  if (objects.has(name)) return () => ({});
  if (name.startsWith("delete")) return object => resources.delete(object);
  if (name==="getShaderPrecisionFormat") return () => ({precision:23});
  if (name==="getExtension") return extension => {
    if (uintIndices && extension==="OES_element_index_uint") return {};
    if (!hdrScene) return null;
    if (extension==="OES_texture_half_float") return {HALF_FLOAT_OES:0x8d61};
    if (extension==="EXT_color_buffer_half_float" || extension==="OES_texture_half_float_linear") return {};
    return null;
  };
  if (name==="getParameter") return () => 4096;
  if (name==="getUniformLocation" || name==="getAttribLocation") return () => 0;
  if (name==="getShaderParameter" || name==="getProgramParameter") return () => true;
  if (name==="checkFramebufferStatus") return () => constants.FRAMEBUFFER_COMPLETE;
  if (name==="bindBuffer") return (target,object) => { bindings[target] = object; };
  if (name==="bindTexture" || name==="bindRenderbuffer") return (_,object) => {
    bindings[name] = object;
  };
  if (name==="bufferData") return (target,vertices,usage) => {
    if (typeof vertices==="number") {
      resources.set(bindings[target],{type:"buffers",bytes:vertices});
      frame.bufferAllocations++;
      return;
    }
    if (geometryHash) hashGeometry(vertices,0);
    resources.set(bindings[target],{type:"buffers",bytes:vertices.byteLength});
    frame.uploads++;
    frame.uploadedBytes += vertices.byteLength;
    if (grassBuffers.has(bindings[target])) frame.grassUploadBytes += vertices.byteLength;
    if (usage===constants.STATIC_DRAW) frame.staticUploadBytes += vertices.byteLength;
  };
  if (name==="bufferSubData") return (target,offset,vertices) => {
    const resource = resources.get(bindings[target]);
    assert.ok(resource && offset>=0 && offset+vertices.byteLength<=resource.bytes);
    if (geometryHash) hashGeometry(vertices,offset);
    frame.uploads++;
    frame.uploadedBytes += vertices.byteLength;
    if (grassBuffers.has(bindings[target])) frame.grassUploadBytes += vertices.byteLength;
    frame.partialUploadBytes += vertices.byteLength;
  };
  if (name==="texImage2D") return (target,level,format,w,h,border,pixelFormat,type) => {
    const cube = target>=0x8515 && target<=0x851a;
    const texture = bindings.bindTexture;
    const bytes = w*h*(type===0x8d61 ? 8 : 4)+(cube ? resources.get(texture)?.bytes ?? 0 : 0);
    resources.set(texture,{type:"textures",bytes});
  };
  if (name==="generateMipmap") return () => {
    const entry = resources.get(bindings.bindTexture);
    if (entry) entry.bytes = Math.ceil(entry.bytes*4/3);
  };
  if (name==="renderbufferStorage") return (_,format,w,h) => {
    resources.set(bindings.bindRenderbuffer,{type:"depth",bytes:w*h*2});
  };
  if (name==="drawArrays") return (mode,first,vertices) => {
    assert.equal(mode,constants.TRIANGLES);
    frame.drawCalls++;
    frame.triangles += vertices/3;
  };
  if (name==="drawElements") return (mode,count,type,offset) => {
    assert.equal(mode,constants.TRIANGLES);
    assert.equal(type,constants.UNSIGNED_INT);
    const indices = resources.get(bindings[constants.ELEMENT_ARRAY_BUFFER]);
    assert.ok(indices && count*4+offset<=indices.bytes && offset%4===0);
    frame.drawCalls++;
    frame.triangles += count/3;
  };
  return () => {};
}});

const durations = [];
const files = ["world","spatial","maps","particles","render","combat","vehicle-model","wrecks","city-earcut",
  "city-map","map-definition","city-source","simulation"];
const hash = createHash("sha256");
function begin() { frame = emptyCounters(); }
function trackGrass(layers) { grassBuffers = new Set(layers.map(layer => layer.buffer)); }
function countReflection() { frame.reflectionPasses++; }

function inventoryStatic(chunks,vertexSize) {
  const seen = new Set(), families = {};
  function count(family,vertices) {
    if (!vertices.length || seen.has(vertices)) return;
    seen.add(vertices);
    const vertexCount = vertices.length/vertexSize;
    const words = new Uint16Array(vertices.buffer,vertices.byteOffset,vertices.length*2);
    const wordsPerVertex = vertexSize*2, unique = new Set();
    for (let offset=0;offset<words.length;offset+=wordsPerVertex) {
      // Use all attribute bits, including seams, material IDs and signed zeros.
      unique.add(String.fromCharCode(...words.subarray(offset,offset+wordsPerVertex)));
    }
    const row = families[family] ??= {ranges:0,vertices:0,uniqueVertices:0,bytes:0,indexedBytes:0,wideRanges:0};
    const indexBytes = unique.size>65536 ? 4 : 2;
    row.ranges++;
    row.vertices += vertexCount;
    row.uniqueVertices += unique.size;
    row.bytes += vertices.byteLength;
    row.indexedBytes += unique.size*vertexSize*Float32Array.BYTES_PER_ELEMENT+vertexCount*indexBytes;
    row.wideRanges += Number(indexBytes===4);
  }
  for (const {ground,props,details,vegetation} of chunks) {
    for (const vertices of ground) count("ground",vertices);
    count("props",props);
    count("details",details);
    for (const vertices of vegetation ?? []) count("vegetation",vertices);
  }
  return families;
}

function timeField(name,work) {
  const start = performance.now();
  const result = work();
  frame[name] += performance.now()-start;
  if (name==="grassMs" && result) frame.grassUpdates++;
  return result;
}
function record(data) {
  if (data.telemetry) {
    const sample = data.telemetry;
    const passes = Object.values(sample.passes);
    assert.equal(passes.reduce((sum,pass) => sum+pass.drawCalls,0),frame.drawCalls);
    assert.equal(passes.reduce((sum,pass) => sum+pass.submittedTriangles,0),frame.triangles);
    assert.equal(sample.uploads.calls,frame.uploads);
    assert.equal(sample.uploads.bytes,frame.uploadedBytes);
    assert.equal(sample.uploads.byResource.grass ?? 0,frame.grassUploadBytes);
    assert.equal(Number(Boolean(sample.passes.reflection)),frame.reflectionPasses);
    assert.equal(sample.gpuCapability,"unsupported");
    data.grassTileRestored = sample.counts.grassTileRestored ?? 0;
    data.grassTilePrefetched = sample.counts.grassTilePrefetched ?? 0;
    data.grassTileResumed = sample.counts.grassTileResumed ?? 0;
    data.grassIdleTiles = sample.counts.grassIdleTiles ?? 0;
    data.grassIdleSlices = sample.counts.grassIdleSlices ?? 0;
    data.grassIdleMs = sample.cpu.grassIdle ?? 0;
    data.grassDraftBytes = sample.resources.grassDraftBytes ?? 0;
    data.grassRetainedBytes = sample.resources.grassRetainedBytes ?? 0;
    data.shadowDrawCalls = sample.passes.shadow?.drawCalls ?? 0;
    data.shadowTriangles = sample.passes.shadow?.submittedTriangles ?? 0;
    data.fixtureLights = sample.counts.fixtureLights;
    data.floodLights = sample.counts.floodLights;
    data.particlesSubmitted = sample.passes.scene?.visibility?.particlesSubmitted ?? 0;
    data.particleUploadBytes = sample.uploads.byResource.particles ?? 0;
    if (sample.terrainFormat) assert.equal(sample.terrainFormat,uintIndices ? "uint32-indexed" : "triangles");
    delete data.telemetry;
  }
  const memory = {buffers:0,textures:0,depth:0};
  for (const {type,bytes} of resources.values()) memory[type] += bytes;
  durations.push({...data,...frame,...memory});
}
let staticFamilies;
const idleCallbacks = new Map();
let idleSequence = 0;
const bindingsForFixture = {assert,performance,crypto:webcrypto,gl,begin,record,timeField,trackGrass,countReflection,
  scenario,samples,width,height,captureTelemetry,cameraSweep,reflectionTurn,streamingSweep,streamingWater,streamingPace,
  indexedTerrain,prefetchGrass,referenceCamera,referenceEnvironment,referenceExposure,referenceShadowSweep,referencePointLight,referenceVehicleMode,qualityPreset,antiAliasing,excludeBloom,hdrScene,
  viewDistanceScale,lodScale,shadowScale,shadowReach,localLights,particleDensity,floodHaze,textureSize,terrainDetail,waterDetail,environmentLighting,environmentMap,
  referenceHdrPath,referenceHdrExposure,readReferenceHdr,referenceProbe,
  flushIdle() {
    const callbacks = [...idleCallbacks.values()];
    idleCallbacks.clear();
    const expires = performance.now()+grassIdleBudget;
    callbacks.forEach(callback => callback({timeRemaining:() => Math.max(0,expires-performance.now())}));
  },
  captureStatic(chunks,vertexSize,expectedVertices) {
    if (!staticInventory || staticFamilies) return;
    staticFamilies = inventoryStatic(chunks,vertexSize);
    assert.equal(Object.values(staticFamilies).reduce((sum,row) => sum+row.vertices,0),expectedVertices);
  },
  window:{devicePixelRatio:1,matchMedia:() => ({matches:false})}};
const idle = () => ({
  requestIdleCallback(callback) { idleCallbacks.set(++idleSequence,callback); return idleSequence; },
  cancelIdleCallback(id) { idleCallbacks.delete(id); }
});
const sources = [];
if (existsSync(telemetryScript)) sources.push({name:"performance",script:readFileSync(telemetryScript,"utf8")});
for (const name of files) {
  const script = readFileSync(join(runtime,name+".js"),"utf8");
  hash.update(name).update("\0").update(script).update("\0");
  sources.push({name,script});
}
if (referenceHdrPath) {
  const script = readFileSync(join(root,"dist","hdr-environment.js"),"utf8");
  sources.push({name:"hdr-environment",script});
  hash.update("hdr-environment").update("\0").update(script).update("\0");
}
const workloadPath = join(root,"dist","benchmark-workload.js");
const workloadScript = readFileSync(workloadPath,"utf8");
const fixtureSHA256 = createHash("sha256").update(workloadScript).digest("hex");
sources.push({name:"benchmark-workload",script:workloadScript});
const fixture = `
  if (prefetchGrass) Object.assign(globalThis,idle());
  if (captureTelemetry) ironPerformance.start({frames:Math.min(2400,samples+6),label:scenario});
  const updateGrass = GrassCoverField.prototype.update;
  GrassCoverField.prototype.update = function(x,z,stats) {
    return timeField("grassMs",() => updateGrass.call(this,x,z,stats));
  };
  const drawForest = Renderer.prototype.drawForest;
  Renderer.prototype.drawForest = function(...args) {
    return timeField("forestMs",() => drawForest.apply(this,args));
  };
  const drawView = Renderer.prototype.drawView;
  Renderer.prototype.drawView = function(...args) {
    if (args[7]) countReflection();
    return drawView.apply(this,args);
  };
  if (typeof isRenderQualityPreset==="function") {
    assert.ok(isRenderQualityPreset(qualityPreset),"Unknown rendering quality preset");
  } else assert.equal(qualityPreset,"high","This runtime has no configurable rendering quality");
  const renderer = new Renderer({clientWidth:width,clientHeight:height},gl,
    {indexedTerrain,prefetchGrass,quality:{preset:qualityPreset,antiAliasing,hdrScene,postProcessing:excludeBloom ? false : undefined,
      viewDistanceScale,lodScale,shadowScale,shadowReach,localLights,particleDensity,floodHaze,textureSize,terrainDetail,waterDetail,environmentLighting,environmentMap},
      drawingSize:{width,height}});
  let referenceHdr;
  if (referenceHdrPath) {
    const {bytes,name,sha256} = readReferenceHdr(HDR_MAX_BYTES);
    const source = importHdrEnvironment(bytes,referenceHdrExposure);
    renderer.setEnvironmentSource(source);
    referenceHdr = {name,sha256,width:source.width,height:source.height,exposure:source.exposure};
  }
  if (scenario==="VIS-REF") {
    assert.ok(Object.hasOwn(VISUAL_REFERENCE_CAMERAS,referenceCamera ?? "wide"),"Unknown reference camera");
    assert.ok(referenceEnvironment===undefined || Object.hasOwn(VISUAL_REFERENCE_ENVIRONMENTS,referenceEnvironment),
      "Unknown reference environment");
    assert.ok(mapNumber(referenceExposure,-MAP_EXPOSURE_LIMIT,MAP_EXPOSURE_LIMIT),"Reference exposure is outside the supported range");
    assert.ok(VISUAL_REFERENCE_VEHICLE_MODES.includes(referenceVehicleMode),"Unknown reference vehicle mode");
  }
  const workload = createEngineBenchmark(renderer,{scenario,samples,cameraSweep,reflectionTurn,streamingSweep,streamingWater,streamingPace,
    referenceCamera,referenceEnvironment,referenceExposure,referenceShadowSweep,referencePointLight,referenceProbe,referenceVehicleMode,drawingSize:[width,height]});
  let scene;
  function load(pass) {
    begin();
    const {terrain,scene:loadedScene,...metrics} = workload.load(pass);
    scene = loadedScene;
    trackGrass(renderer.grassLayers);
    record({kind:"load",...metrics});
    captureStatic(terrain.chunks,VERTEX_SIZE,renderer.staticCount);
  }
  function frameAt(i) {
    begin();
    const telemetry = captureTelemetry ? ironPerformance.begin("game",i*1000/60,scene) : null;
    const metrics = workload.frameAt(i);
    if (telemetry) ironPerformance.finish(telemetry);
    record({kind:"frame",...metrics,telemetry});
    if (prefetchGrass) flushIdle();
  }
  if (workload.repeat) for (let i=0;i<samples;i++) { load(i); frameAt(i); }
  else {
    load(0);
    for (let i=0;i<samples+6;i++) frameAt(i);
  }
  if (referenceHdr) assert.ok(renderer.environmentMaps,"HDR cubemap unavailable");
  record({kind:"adapter",adapterMs:workload.adapterMs,quality:renderer.quality,referenceHdr,sceneColorFormat:renderer.sceneColorFormat?.(),environmentMapActive:Boolean(renderer.environmentMaps),reflectionProbeActive:Boolean(renderer.environmentMaps?.rangeLog && renderer.probeBounds)});
`;
begin();
if (prefetchGrass) bindingsForFixture.idle = idle;
if (nativeContext) {
  // Use the ordinary global context to check for isolated-context overhead in hot JavaScript.
  const code = sources.map(({script}) => script).join("\n")+fixture;
  const names = Object.keys(bindingsForFixture);
  const run = vm.compileFunction(code,names,{filename:"engine-native-fixture"});
  run(...names.map(name => bindingsForFixture[name]));
} else {
  const context = vm.createContext(bindingsForFixture);
  for (const {name,script} of sources) vm.runInContext(script,context,{filename:name+".js"});
  vm.runInContext(fixture,context,{filename:"engine-baseline-fixture"});
}
function summary(data, keys) {
  return Object.fromEntries(keys.map(key => {
    const values = data.map(row => row[key]).sort((a,b) => a-b);
    const p = q => values[Math.ceil(values.length*q)-1];
    const total = values.reduce((sum,value) => sum+value,0);
    return [key,{p50:p(.5),p95:p(.95),p99:p(.99),max:p(1),mean:total/values.length,total}];
  }));
}
const frames = durations.filter(row => row.kind==="frame");
const sampled = scenario==="BEN-018" ? frames : frames.slice(6);
const loads = durations.filter(row => row.kind==="load");
console.log(JSON.stringify({scenario,samples,size,node:process.version,runtimeSHA256:hash.digest("hex"),fixtureSHA256,
  captureTelemetry,cameraSweep,reflectionTurn,streamingSweep,streamingWater,streamingPace,prefetchGrass,grassIdleBudget,
  qualityPreset,antiAliasing:qualityPreset==="custom" && antiAliasing,
  postProcessing:qualityPreset!=="low" && !(qualityPreset==="custom" && excludeBloom),
  ...(scenario==="VIS-REF" ? {referenceCamera:referenceCamera ?? "wide",referenceVehicleMode,referenceExposure,referenceShadowSweep,referencePointLight,referenceProbe,
    referenceEnvironment:referenceEnvironment ?? (referenceCamera==="night" ? "night" : "clear")} : {}),
  referenceHdr:durations.at(-1).referenceHdr,nativeContext,indexedTerrain,uintIndices,
  quality:durations.at(-1).quality,sceneColorFormat:durations.at(-1).sceneColorFormat,environmentMapActive:durations.at(-1).environmentMapActive,
  reflectionProbeActive:durations.at(-1).reflectionProbeActive,adapterMs:durations.at(-1).adapterMs,firstLoad:loads[0],firstFrame:frames[0],
  load:summary(loads,["terrainMs","prepareMs","buffers","textures","depth","staticChunks","staticTriangles"]),
  frames:summary(sampled,["cpuMs","simulationMs","assembleMs","renderMs","destructionMs","wreckPhysicsMs","wreckDrawMs",
    "wreckParts","grassMs","forestMs","grassUpdates",
    ...(captureTelemetry ? ["grassTileRestored","grassTilePrefetched","grassTileResumed","grassIdleTiles","grassIdleSlices",
      "grassIdleMs","grassDraftBytes","grassRetainedBytes","shadowDrawCalls","shadowTriangles","fixtureLights","floodLights",
      "particlesSubmitted","particleUploadBytes"] : []),
    "drawCalls","triangles","uploads","uploadedBytes","staticUploadBytes","partialUploadBytes","bufferAllocations","grassUploadBytes",
    "buffers","textures","depth",
    "forestBytes","forestTiles","particles","vehicles","models","dynamicBytes","reflectionPasses"]),
  lifecycle:scenario==="BEN-018" ? frames.map(({buffers,textures,depth}) => ({buffers,textures,depth})) : undefined,
  staticFamilies,
  geometrySHA256:geometryHash?.digest("hex"),
  rssBytes:process.memoryUsage().rss},null,2));
