"use strict";

const assert = require("node:assert/strict");
const {createHash,webcrypto} = require("node:crypto");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const {compareCaptures} = require("../benchmarks/compare-browser.cjs");

const runtime = join(__dirname,"..","dist");
const html = readFileSync(join(runtime,"benchmark.html"),"utf8");
const scripts = [...html.matchAll(/src="([a-z-]+\.js)\?v=([a-f0-9]{12})"/g)];

function run(indexed,profileRenderer = true,extra = "",hdrSupported = false,hdrBytes = null) {
  const elements = new Map(), pending = new Map(), listeners = new Map();
  const commands = {drawCalls:0,triangles:0,timerExtensionRequests:0,particleBlendCalls:0};
  for (const id of ["benchmark-start","benchmark-download","benchmark-status","benchmark-scene",
    "reference-controls","reference-camera","reference-environment","reference-vehicle","reference-exposure","reference-shadow-sweep","reference-point-light","reference-hdr-file","reference-hdr-exposure","reference-png","reference-map"]) {
    elements.set(id,{addEventListener(type,callback) { listeners.set(id+type,callback); }});
  }
  if (hdrBytes) {
    elements.get("reference-hdr-file").files = [{
      name:"reference.hdr",size:hdrBytes.length,arrayBuffer:async () => Uint8Array.from(hdrBytes).buffer
    }];
    elements.get("reference-hdr-exposure").valueAsNumber = -.5;
  }
  const canvas = elements.get("benchmark-scene");
  let pngCaptures = 0;
  canvas.toBlob = (callback,type) => {
    assert.equal(type,"image/png");
    pngCaptures++;
    callback({});
  };
  canvas.clientWidth = 120;
  canvas.clientHeight = 68;
  canvas.getContext = () => gl;
  const gl = new Proxy({FRAMEBUFFER_COMPLETE:1,ZERO:0,ONE:1}, {get(target,key) {
    if (key in target) return target[key];
    if (key==="drawingBufferWidth") return canvas.width;
    if (key==="drawingBufferHeight") return canvas.height;
    if (key==="getShaderPrecisionFormat") return () => ({precision:23});
    if (key==="getShaderParameter" || key==="getProgramParameter") return () => true;
    if (key==="checkFramebufferStatus") return () => 1;
    if (key==="getParameter") return () => 4096;
    if (key==="getExtension") return name => {
      if (name==="EXT_disjoint_timer_query") commands.timerExtensionRequests++;
      if (hdrSupported && name==="OES_texture_half_float") return {HALF_FLOAT_OES:0x8d61};
      if (hdrSupported && ["EXT_color_buffer_half_float","OES_texture_half_float_linear"].includes(name)) return {};
      return name==="OES_element_index_uint" ? {} : null;
    };
    if (key==="drawArrays" || key==="drawElements") return (_,a,b) => {
      commands.drawCalls++;
      commands.triangles += (key==="drawArrays" ? b : a)/3;
    };
    if (key==="blendFuncSeparate") return (_,__,sourceAlpha,destinationAlpha) => {
      assert.equal(sourceAlpha,0);
      assert.equal(destinationAlpha,1);
      commands.particleBlendCalls++;
    };
    if (key.startsWith("create")) return () => ({});
    return () => {};
  }});
  let time = 0, id = 0;
  const document = {getElementById:id => elements.get(id),addEventListener() {},
    scripts:scripts.map(([,name,version]) => ({getAttribute:() => name+"?v="+version}))};
  const location = new URL("file:///game/benchmark.html?frames=2&warmup=1&size=320x180&indexedTerrain="+Number(indexed)+
    "&profileRenderer="+Number(profileRenderer));
  for (const [key,value] of new URLSearchParams(extra)) location.searchParams.set(key,value);
  const frameLimit = Number(location.searchParams.get("frames"))+Number(location.searchParams.get("warmup"))+1;
  const context = vm.createContext({document,crypto:webcrypto,btoa,URL,URLSearchParams,window:{devicePixelRatio:1.5,matchMedia:() => ({matches:false})},
    location,
    performance:{now:() => ++time},requestAnimationFrame(callback) {pending.set(++id,callback); return id;},
    cancelAnimationFrame(key) {pending.delete(key);}});
  for (const [,name,version] of scripts) {
    const script = readFileSync(join(runtime,name),"utf8");
    assert.equal(createHash("sha256").update(script).digest("hex").slice(0,12),version,name);
    vm.runInContext(script,context,{filename:name});
  }
  const started = listeners.get("benchmark-startclick")();
  const finishRun = () => {
    for (let frame=0;frame<frameLimit && pending.size;frame++) {
      const callbacks = [...pending.values()];
      pending.clear();
      callbacks.forEach(callback => callback(frame*16.5));
    }
    assert.equal(pending.size,0);
    assert.equal(elements.get("benchmark-download").disabled,false);
    const mapIssues = vm.runInContext(`JSON.stringify(mapTestIssues(visualReferenceMap("clear",0,false,false,
      isVisualFirefightCamera(new URLSearchParams(location.search).get("camera")))))`,context);
    const exportedLighting = vm.runInContext("JSON.stringify(visualReferenceMap(\"night\",.75).lighting)",context);
    return {exportedLighting,report:JSON.parse(JSON.stringify(context.ironPerformance.report())),commands,pngCaptures,mapIssues};
  };
  return hdrBytes ? started.then(finishRun) : finishRun();
}

test("the visual reference captures one fixed camera and an editor-compatible map", () => {
  const {report,pngCaptures,mapIssues,exportedLighting} = run(false,true,"&case=VIS-REF&camera=night&exposure=0.75");
  assert.equal(pngCaptures,1);
  assert.equal(mapIssues,"[]");
  const config = report.events.find(event => event.name==="benchmark.config");
  assert.equal(config.referenceCamera,"night");
  assert.equal(config.referenceEnvironment,"night");
  assert.equal(config.referenceExposure,.75);
  assert.deepEqual(JSON.parse(exportedLighting),{profile:"night",exposure:.75});
  assert.equal(config.referenceVehicleMode,"tracked");
  assert.equal(config.referenceTick,60);
  assert.deepEqual(report.frames.map(frame => frame.camera.eye),[[-8,7,-39],[-8,7,-39]]);
  assert.deepEqual(report.frames.map(frame => frame.counts.vehicles),[2,2]);
  const rain = run(false,true,"&case=VIS-REF&camera=night&environment=rain&vehicle=hover"+
    "&quality=custom&particleDensity=0.4&floodHaze=0&environmentLighting=1");
  const rainConfig = rain.report.events.find(event => event.name==="benchmark.config");
  assert.equal(rainConfig.referenceEnvironment,"rain");
  assert.equal(rainConfig.referenceVehicleMode,"hover");
  assert.equal(rainConfig.quality.particleDensity,.4);
  assert.equal(rainConfig.quality.floodHaze,false);
  assert.equal(rainConfig.quality.environmentLighting,true);
  assert.equal(config.quality.environmentLighting,false);
  assert.equal(rainConfig.environmentLightingActive,true);
  assert.equal(config.environmentLightingActive,false);
  assert.equal(rain.pngCaptures,1);
  assert.deepEqual(rain.report.frames.map(frame => frame.camera),report.frames.map(frame => frame.camera));
  assert.ok(rain.report.frames.every(frame => frame.resources.particleBytes>0));
  assert.notEqual(rain.report.frames[0].resources.dynamicBytes,report.frames[0].resources.dynamicBytes);
});

test("the vehicle explosion reference captures the destroyed tank and a fixed particle pose", () => {
  const {report,pngCaptures} = run(false,true,"&case=VIS-REF&camera=blast-close&environment=night&quality=low");
  assert.equal(pngCaptures,1);
  const config = report.events.find(event => event.name==="benchmark.config");
  assert.equal(config.referenceCamera,"blast-close");
  assert.equal(config.referenceEnvironment,"night");
  assert.deepEqual(report.frames.map(frame => frame.counts.vehicles),[1,1]);
  assert.deepEqual(report.frames.map(frame => frame.camera.eye),[[2,4.6,-14],[2,4.6,-14]]);
  const [first,second] = report.frames.map(frame => frame.resources.particleBytes);
  assert.ok(first>0);
  assert.equal(first,second);
});

test("the sustained firefight records overlapping destruction and projectiles", () => {
  const {report,pngCaptures,commands,mapIssues} = run(false,true,"&case=VIS-REF&camera=firefight-side&warmup=25&quality=low");
  assert.equal(pngCaptures,1);
  assert.equal(mapIssues,"[]");
  assert.ok(commands.particleBlendCalls>0);
  const config = report.events.find(event => event.name==="benchmark.config");
  assert.equal(config.referenceCycleTicks,180);
  assert.equal(config.referenceCamera,"firefight-side");
  assert.deepEqual(report.frames.map(frame => frame.camera.eye),[[-17,4.8,-23],[-17,4.8,-23]]);
  assert.deepEqual(report.frames.map(frame => frame.combat.tick),[25,26]);
  assert.deepEqual(report.frames.map(frame => frame.combat.kills),[3,3]);
  assert.deepEqual(report.frames.map(frame => frame.counts.vehicles),[3,3]);
  assert.ok(report.frames.every(frame => frame.combat.shots>0 && frame.combat.liveParticles>300));
});

test("the mixed arsenal uses the gameplay beam and projectile batches", () => {
  const {report,pngCaptures,mapIssues} = run(false,true,"&case=VIS-REF&camera=arsenal&warmup=14&frames=32&quality=low");
  assert.equal(pngCaptures,1);
  assert.equal(mapIssues,"[]");
  const config = report.events.find(event => event.name==="benchmark.config");
  assert.equal(config.referenceCycleTicks,180);
  const byTick = new Map(report.frames.map(frame => [frame.combat.tick,frame]));
  assert.equal(byTick.get(15).combat.weapon,"grenade");
  assert.equal(byTick.get(24).combat.weapon,"rail");
  assert.equal(byTick.get(24).combat.beams,1);
  assert.equal(byTick.get(31).combat.weapon,"plasma");
  assert.equal(byTick.get(43).combat.weapon,"cryo");
  assert.ok(byTick.get(44).combat.shots>0);
});

test("the moving shadow reference changes the camera while keeping the scene fixed", () => {
  const {report,pngCaptures} = run(false,true,"&case=VIS-REF&camera=vehicle&environment=sunset&sweep=1&light=1");
  const config = report.events.find(event => event.name==="benchmark.config");
  assert.equal(config.referenceShadowSweep,true);
  assert.equal(config.referencePointLight,true);
  assert.equal(config.referenceTick,60);
  assert.equal(pngCaptures,1);
  const [first,second] = report.frames;
  assert.notDeepEqual(first.camera.eye,second.camera.eye);
  assert.equal(first.camera.eye[1],second.camera.eye[1]);
  assert.deepEqual(first.camera.front,second.camera.front);
  assert.equal(first.uploads.byResource.dynamic,second.uploads.byResource.dynamic);
  assert.ok(report.frames.every(frame => frame.passes.shadow.drawCalls>0));
});

test("the browser benchmark fixes drawing size, excludes warm-up and exports comparable variants", () => {
  const {report:control,commands} = run(false);
  const {report:indexed} = run(true);
  const {report:timing,commands:timingCommands} = run(false,false);
  assert.deepEqual(control.frames.map(frame => frame.fixtureFrame),[1,2]);
  assert.deepEqual(control.frames.map(frame => frame.intervalMs),[null,16.5]);
  assert.deepEqual(control.frames[0].viewport,{width:320,height:180,dpr:1.5});
  assert.equal(control.summary.benchmark.fps,1000/16.5);
  assert.equal(indexed.frames[0].terrainFormat,"uint32-indexed");
  assert.ok(indexed.frames[0].resources.terrainBytes<control.frames[0].resources.terrainBytes);
  const controls = [{path:"control.json",report:control}], variants = [{path:"indexed.json",report:indexed}];
  const result = compareCaptures(controls,variants);
  assert.equal(result.pairs,1);
  assert.equal(result.fps.changePercent,0);
  assert.ok(result.metrics.terrainBytes.p50.changePercent<0);
  assert.equal(result.metrics.measuredGpuPassSumMs.p95.control,null);
  assert.equal(result.gpu.scene.controlStatuses[0].unsupported,2);
  assert.ok(commands.timerExtensionRequests>0);
  assert.deepEqual(timingCommands,{...commands,timerExtensionRequests:0});
  assert.deepEqual(timing.frames.map(frame => frame.passes),[{},{}]);
  const overhead = compareCaptures([{path:"timing.json",report:timing}],controls,{overhead:true});
  assert.equal(overhead.rendererOverhead.targetPercent,3);
  assert.equal(overhead.fps.changePercent,0);
  assert.ok(overhead.gpu.scene.profiledStatuses[0].unsupported>0);
  assert.throws(() => compareCaptures([{path:"timing.json",report:timing}],variants,{overhead:true}),
    /different build, browser, device or fixture/);
  const prefetched = structuredClone(control);
  Object.assign(prefetched.events.find(event => event.name==="benchmark.config"),{
    prefetchGrass:true,grassPrefetchActive:true
  });
  prefetched.frames[1].counts.grassTilePrefetched = 4;
  const prefetch = compareCaptures(controls,[{path:"prefetched.json",report:prefetched}],{prefetch:true});
  assert.equal(prefetch.drawSHA256,result.drawSHA256);
  assert.equal(prefetch.grassPrefetch.hits.prefetched,4);
  indexed.frames[0].camera.eye[0]++;
  assert.throws(() => compareCaptures(controls,variants),/different camera or submission sequence/);
  indexed.frames[0].camera.eye[0] = control.frames[0].camera.eye[0];
  indexed.frames[0].viewport.width++;
  assert.throws(() => compareCaptures(controls,variants),/changed format or size/);
});

test("a low-quality capture skips optional passes and retains the requested drawing size", () => {
  const {report} = run(false,true,"&quality=low");
  const {quality} = report.events.find(event => event.name==="benchmark.config");
  assert.equal(quality.preset,"low");
  assert.ok(report.frames.every(frame => frame.quality.preset==="low" && frame.reflection==="disabled"));
  assert.ok(report.frames.every(frame => frame.textureSize===128 && !frame.quality.terrainDetail && !frame.quality.waterDetail));
  assert.ok(report.frames.every(frame => frame.resources.estimatedTextureBytes===524284));
  assert.ok(report.frames.every(frame => frame.viewport.width===320 && frame.viewport.height===180));
  assert.ok(report.frames.every(frame => Object.keys(frame.passes).join(",")==="scene"));
});

test("VIS-REF imports a local HDR panorama and records its capture identity", async () => {
  const hdr = Buffer.concat([Buffer.from("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 2\n"),
    Buffer.from([128,64,32,130,32,64,128,130])]);
  const {report,pngCaptures} = await run(false,true,"&case=VIS-REF&probe=1",false,hdr);
  const config = report.events.find(event => event.name==="benchmark.config");
  assert.deepEqual(config.referenceHdr,{name:"reference.hdr",width:2,height:1,exposure:-.5,
    sha256:createHash("sha256").update(hdr).digest("hex")});
  assert.equal(config.quality.environmentMap,true);
  assert.equal(pngCaptures,1);
  assert.ok(report.frames.every(frame => frame.environmentMapActive && frame.reflectionProbeActive));
  assert.equal(config.referenceProbe,true);
});

test("HDR only uses one composite when bloom is disabled", () => {
  const {report} = run(false,true,"&case=VIS-REF&quality=custom&hdrScene=1&postProcessing=0&environmentMap=1",true);
  assert.ok(report.frames.every(frame => frame.sceneColorFormat==="rgba16f" && frame.quality.hdrScene));
  assert.ok(report.frames.every(frame => frame.passes.post.drawCalls===1));
  const firstFrame = report.events.find(event => event.name==="benchmark.first-frame");
  assert.equal(firstFrame.sceneColorFormat,"rgba16f");
  assert.equal(firstFrame.environmentMapActive,true);
  assert.ok(report.frames.every(frame => frame.environmentMapActive && !frame.reflectionProbeActive));
});

test("custom settings capture view range and LOD with a single standalone AA composite", () => {
  const {report} = run(false,true,"&quality=custom&shadowScale=0&reflectionScale=0&postProcessing=0&antiAliasing=1"+
    "&viewDistanceScale=0.7&lodScale=0.85&shadowReach=0.65&localLights=0");
  assert.ok(report.frames.every(frame => frame.quality.antiAliasing && !frame.quality.postProcessing));
  assert.ok(report.frames.every(frame => frame.quality.viewDistanceScale===.7 && frame.quality.lodScale===.85));
  assert.ok(report.frames.every(frame => frame.quality.shadowReach===.65 &&
    frame.counts.fixtureLights===0 && frame.counts.floodLights===0));
  assert.ok(report.frames.every(frame => frame.passes.post.drawCalls===1));
  assert.ok(report.frames.every(frame => frame.resources.estimatedDepthBytes===320*180*2));
});
