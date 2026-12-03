"use strict";

const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {readFileSync} = require("node:fs");

function distribution(values) {
  const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
  const count = sorted.length;
  const quantile = fraction => sorted[Math.ceil(count*fraction)-1] ?? null;
  return {count,mean:count ? sorted.reduce((sum,value) => sum+value,0)/count : null,
    p50:quantile(.5),p95:quantile(.95),p99:quantile(.99),max:sorted.at(-1) ?? null};
}

function readCapture({path,report},{format,profile,overhead,prefetch}) {
  const config = report.events?.find(({name}) => name==="benchmark.config");
  assert.ok(config && report.events.some(({name,ok}) => name==="benchmark.end" && ok) && !report.recording,
    `${path} is missing a completed browser benchmark`);
  assert.ok(format ? config.terrainFormat===format : ["triangles","uint32-indexed"].includes(config.terrainFormat),
    `${path} used ${config.terrainFormat}`);
  assert.equal(config.profileRenderer ?? true,profile,`${path} used a different renderer profiling mode`);
  const {frames} = report;
  assert.equal(frames.length,config.samples,`${path} has incomplete frame samples`);
  assert.ok(frames.every(frame => frame.terrainFormat===config.terrainFormat &&
    frame.viewport?.width===config.width && frame.viewport?.height===config.height),`${path} changed format or size`);
  const {indexedTerrain,terrainFormat,profileRenderer,prefetchGrass,grassPrefetchActive,...workload} = config;
  if (overhead || prefetch!==undefined) Object.assign(workload,{indexedTerrain,terrainFormat});
  if (prefetch===undefined) Object.assign(workload,{prefetchGrass,grassPrefetchActive});
  else assert.equal(grassPrefetchActive===true,prefetch,`${path} used a different grass prefetch mode`);
  const signature = {workload,userAgent:report.userAgent,buildScripts:report.buildScripts};
  const draws = frames.map(({scene,fixtureFrame,camera,viewport,passes}) => [
    scene,fixtureFrame,camera,viewport,
    overhead ? null : Object.entries(passes).map(([name,{drawCalls,submittedTriangles}]) =>
      [name,drawCalls,submittedTriangles])
  ]);
  assert.ok(frames.every(frame => Boolean(Object.keys(frame.passes).length)===profile),
    `${path} recorded unexpected renderer passes`);
  if (overhead) assert.ok(frames.every(frame => Number.isFinite(frame.cpu.workload)),
    `${path} is missing the common workload timing`);
  const digest = createHash("sha256").update(JSON.stringify(draws)).digest("hex");
  const intervals = distribution(frames.map(frame => frame.intervalMs).filter(ms => ms>0));
  const series = {
    frameIntervalsMs:intervals,
    cpuMs:distribution(frames.map(frame => frame.cpu.total)),
    workloadCpuMs:distribution(frames.map(frame => frame.cpu.workload)),
    grassCpuMs:distribution(frames.map(frame => frame.cpu.grass)),
    grassIdleCpuMs:distribution(frames.map(frame => frame.cpu.grassIdle ?? 0)),
    grassDraftBytes:distribution(frames.map(frame => frame.resources?.grassDraftBytes ?? 0)),
    measuredGpuPassSumMs:distribution(frames.map(frame => {
      const passes = Object.values(frame.passes);
      if (!passes.length || passes.some(pass => pass.gpuStatus!=="measured" || !Number.isFinite(pass.gpuMs))) return null;
      return passes.reduce((sum,pass) => sum+pass.gpuMs,0);
    })),
    uploadBytes:distribution(frames.map(frame => frame.uploads.bytes)),
    terrainBytes:distribution(frames.map(frame => frame.resources?.terrainBytes)),
    terrainBuildMs:distribution(report.events.filter(event => event.name==="benchmark.prepare").map(event => event.terrainMs)),
    rendererPrepareMs:distribution(report.events.filter(event => event.name==="benchmark.prepare").map(event => event.cpuMs))
  };
  const passNames = new Set(frames.flatMap(frame => Object.keys(frame.passes)));
  const gpu = Object.fromEntries([...passNames].map(name => {
    const passes = frames.map(frame => frame.passes[name]).filter(Boolean);
    const valid = passes.filter(pass => pass.gpuStatus==="measured");
    const statuses = {};
    for (const {gpuStatus} of passes) statuses[gpuStatus] = (statuses[gpuStatus] ?? 0)+1;
    return [name,{...distribution(valid.map(pass => pass.gpuMs)),statuses}];
  }));
  const fps = config.scenario!=="BEN-018" && intervals.mean ? 1000/intervals.mean : null;
  const grassTileHits = frames.reduce((sum,frame) => sum+(frame.counts.grassTilePrefetched ?? 0),0);
  const grassIdleTiles = frames.reduce((sum,frame) => sum+(frame.counts.grassIdleTiles ?? 0),0);
  const grassTileResumed = frames.reduce((sum,frame) => sum+(frame.counts.grassTileResumed ?? 0),0);
  return {path,signature,digest,series,gpu,fps,grassTileHits,grassIdleTiles,grassTileResumed};
}

function compare(controlValues,variantValues,variantName) {
  const median = values => {
    const sorted = values.filter(Number.isFinite).sort((a,b) => a-b);
    const middle = Math.floor(sorted.length/2);
    return !sorted.length ? null : sorted.length%2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2;
  };
  const a = median(controlValues);
  const b = median(variantValues);
  return {control:a,[variantName]:b,changePercent:a>0 && b!==null ? (b/a-1)*100 : null};
}

function compareCaptures(controlReports,variantReports,{overhead = false,prefetch = false} = {}) {
  assert.ok(controlReports.length && controlReports.length===variantReports.length,
    "Provide the same number of control and variant captures");
  assert.ok(!(overhead && prefetch),"Select one comparison mode");
  const compareTerrain = !overhead && !prefetch;
  const control = controlReports.map(report => readCapture(report,{
    format:compareTerrain ? "triangles" : null,profile:!overhead,overhead,prefetch:prefetch ? false : undefined
  }));
  const variant = variantReports.map(report => readCapture(report,{
    format:compareTerrain ? "uint32-indexed" : null,profile:true,overhead,prefetch:prefetch ? true : undefined
  }));
  const variantName = overhead ? "profiled" : prefetch ? "prefetched" : "indexed";
  const first = control[0];
  for (const {path,signature,digest} of [...control,...variant]) {
    assert.deepEqual(signature,first.signature,`${path} used a different build, browser, device or fixture`);
    assert.equal(digest,first.digest,`${path} produced a different camera or submission sequence`);
  }
  const compareMetric = get => compare(control.map(get),variant.map(get),variantName);
  const compareSeries = get => Object.fromEntries(["p50","p95","p99","max"].map(percentile => [percentile,
    compareMetric(run => get(run)?.[percentile])]));
  const metrics = Object.fromEntries(Object.keys(first.series).map(name => [name,
    compareSeries(run => run.series[name])]));
  const gpu = Object.fromEntries(Object.keys(variant[0].gpu).map(name => [name,{
    ...compareSeries(run => run.gpu[name]),
    controlStatuses:control.map(run => run.gpu[name]?.statuses ?? {}),
    [variantName+"Statuses"]:variant.map(run => run.gpu[name]?.statuses ?? {})
  }]));
  return {pairs:control.length,workload:first.signature.workload,userAgent:first.signature.userAgent,
    buildScripts:first.signature.buildScripts,[overhead ? "cameraSHA256" : "drawSHA256"]:first.digest,
    fps:compareMetric(run => run.fps),metrics,gpu,
    grassPrefetch:prefetch ? {hits:compareMetric(run => run.grassTileHits),
      resumed:compareMetric(run => run.grassTileResumed),tilesBuiltInIdle:compareMetric(run => run.grassIdleTiles)} : undefined,
    rendererOverhead:overhead ? {targetPercent:3,p50ChangePercent:metrics.workloadCpuMs.p50.changePercent} : undefined};
}

module.exports = {compareCaptures};

if (require.main===module) {
  const args = process.argv.slice(2);
  const overhead = args[0]==="--renderer-overhead";
  const prefetch = args[0]==="--grass-prefetch";
  if (overhead || prefetch) args.shift();
  const divider = args.indexOf("--");
  assert.ok(divider>0 && divider*2+1===args.length,
    "Usage: node benchmarks/compare-browser.cjs [--renderer-overhead|--grass-prefetch] control.json [...] -- variant.json [...]");
  const load = path => ({path,report:JSON.parse(readFileSync(path,"utf8"))});
  const result = compareCaptures(args.slice(0,divider).map(load),args.slice(divider+1).map(load),{overhead,prefetch});
  console.log(JSON.stringify(result,null,2));
}
