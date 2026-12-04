"use strict";

const ironPerformance = (() => {
  const maxFrames = 2400;
  const maxEvents = 120;
  const maxQueries = 96;
  let capture = null;
  let activeFrame = null;
  let recording = false;
  let rendererProfile = true;
  let previous = null;
  let drainFrame = null;
  let updateControls = null;
  let gpuContexts = new Map();

  function poll(context) {
    const {gl,ext,pending} = context;
    if (!pending.length) return;
    if (gl.isContextLost?.() || gl.getParameter(ext.GPU_DISJOINT_EXT)) {
      for (const {query,pass} of pending) {
        ext.deleteQueryEXT(query);
        pass.gpuStatus = "disjoint-or-lost";
      }
      pending.length = 0;
      return;
    }
    while (pending.length && ext.getQueryObjectEXT(pending[0].query,ext.QUERY_RESULT_AVAILABLE_EXT)) {
      const {query,pass} = pending.shift();
      const elapsed = ext.getQueryObjectEXT(query,ext.QUERY_RESULT_EXT)/1e6;
      pass.gpuMs = elapsed;
      pass.gpuStatus = "measured";
      ext.deleteQueryEXT(query);
    }
  }

  function expireQueries() {
    for (const {ext,pending} of gpuContexts.values()) {
      for (const {query,pass} of pending) {
        ext.deleteQueryEXT(query);
        pass.gpuStatus = "expired";
      }
    }
    gpuContexts.clear();
  }

  function gpuFor(gl) {
    if (!gpuContexts.has(gl)) {
      let ext = gl.getExtension?.("EXT_disjoint_timer_query") ?? null;
      if (ext?.getQueryEXT?.(ext.TIME_ELAPSED_EXT,ext.QUERY_COUNTER_BITS_EXT)===0) ext = null;
      gpuContexts.set(gl,{gl,ext,pending:[]});
    }
    return gpuContexts.get(gl);
  }

  function start({frames = 600,label = "",profileRenderer = true} = {}) {
    if (drainFrame !== null) cancelAnimationFrame(drainFrame);
    drainFrame = null;
    expireQueries();
    const limit = Number.isFinite(frames) ? Math.max(1,Math.min(maxFrames,Math.trunc(frames))) : 600;
    capture = {schema:1,label:String(label).slice(0,120),limit,startedAt:new Date().toISOString(),
      userAgent:globalThis.navigator?.userAgent ?? null,
      buildScripts:Array.from(globalThis.document?.scripts ?? [],script => script.getAttribute("src")).filter(Boolean),
      events:[],frames:[]};
    activeFrame = previous = null;
    recording = true;
    rendererProfile = profileRenderer;
    updateControls?.();
  }

  function stop() {
    recording = false;
    previous = null;
    if (drainFrame !== null) return;
    if (![...gpuContexts.values()].some(context => context.pending.length)) {
      gpuContexts.clear();
      updateControls?.();
      return;
    }
    let attempts = 0;
    const drain = () => {
      drainFrame = null;
      for (const context of gpuContexts.values()) poll(context);
      if ([...gpuContexts.values()].some(context => context.pending.length) && ++attempts<30) {
        drainFrame = requestAnimationFrame(drain);
      } else {
        expireQueries();
        updateControls?.();
      }
    };
    drainFrame = requestAnimationFrame(drain);
    updateControls?.();
  }

  function event(name,cpuMs,details) {
    if (recording && capture.events.length<maxEvents) capture.events.push({name,cpuMs,...details});
  }

  function gap(source) {
    if (previous?.source===source) previous = null;
  }

  function begin(source,now,scene) {
    if (!recording || activeFrame) return null;
    const intervalMs = previous?.source===source && previous.scene===scene ? now-previous.now : null;
    previous = {source,scene,now};
    activeFrame = {source,scene,intervalMs,started:performance.now(),cpu:{},passes:{},
      uploads:{calls:0,bytes:0,byResource:{}},counts:{},gpuCapability:"unavailable",resources:null};
    return activeFrame;
  }

  function finish(frame) {
    if (!frame || frame!==activeFrame) return;
    frame.cpu.total = performance.now()-frame.started;
    delete frame.started;
    activeFrame = null;
    capture.frames.push(frame);
    if (capture.frames.length>=capture.limit) stop();
  }

  function upload(frame,resource,bytes) {
    frame.uploads.calls++;
    frame.uploads.bytes += bytes;
    frame.uploads.byResource[resource] = (frame.uploads.byResource[resource] ?? 0)+bytes;
  }

  function pass(frame,gl,name) {
    const context = gpuFor(gl);
    frame.gpuCapability = context.ext ? "EXT_disjoint_timer_query" : "unsupported";
    if (context.lastFrame!==frame) {
      context.lastFrame = frame;
      poll(context);
    }
    const sample = {drawCalls:0,submittedTriangles:0,cpuMs:null,gpuMs:null,
      gpuStatus:context.ext ? "pending" : "unsupported",lod:{},visibility:{},started:performance.now()};
    frame.passes[name] = sample;
    if (context.ext && context.pending.length<maxQueries && !gl.isContextLost?.()) {
      const query = context.ext.createQueryEXT();
      if (query) {
        context.ext.beginQueryEXT(context.ext.TIME_ELAPSED_EXT,query);
        return {context,sample,query};
      }
    }
    if (context.ext) sample.gpuStatus = "unavailable";
    return {context,sample,query:null};
  }

  function endPass({context,sample,query}) {
    if (query) {
      context.ext.endQueryEXT(context.ext.TIME_ELAPSED_EXT);
      context.pending.push({query,pass:sample});
    }
    sample.cpuMs = performance.now()-sample.started;
    delete sample.started;
  }

  function report() {
    if (!capture) return null;
    const summary = Object.fromEntries([...new Set(capture.frames.map(({source}) => source))].map(source => {
      const frames = capture.frames.filter(frame => frame.source===source);
      const intervals = frames.map(({intervalMs}) => intervalMs).filter(ms => ms>0).sort((a,b) => a-b);
      const total = intervals.reduce((sum,ms) => sum+ms,0);
      const quantile = p => intervals[Math.ceil(intervals.length*p)-1] ?? null;
      return [source,{frames:frames.length,intervalSamples:intervals.length,
        fps:(source==="game" || source==="benchmark") && total ? 1000*intervals.length/total : null,
        p50Ms:quantile(.5),p95Ms:quantile(.95),p99Ms:quantile(.99),maxMs:intervals.at(-1) ?? null}];
    }));
    return JSON.parse(JSON.stringify({...capture,recording,summary}));
  }

  function download() {
    const data = report();
    if (!data) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = "iron-surge-performance.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }

  function showControls() {
    const controls = document.createElement("div");
    const button = document.createElement("button"), save = document.createElement("button");
    Object.assign(controls.style,{position:"fixed",right:"12px",bottom:"12px",zIndex:"100",display:"flex",gap:"6px"});
    button.type = save.type = "button";
    button.className = save.className = "instrument";
    save.textContent = "Export recording as JSON";
    button.addEventListener("click",() => recording ? stop() : start());
    save.addEventListener("click",download);
    controls.append(button,save);
    document.body.append(controls);
    updateControls = () => {
      button.textContent = recording ? "Stop recording" : "Start recording";
      save.disabled = !capture || recording || drainFrame!==null;
    };
    updateControls();
  }

  return {start,stop,report,download,begin,finish,event,gap,upload,pass,endPass,showControls,
    get recording() { return recording; },get frame() { return rendererProfile ? activeFrame : null; },
    get profilingRenderer() { return recording && rendererProfile; },
    get ready() { return Boolean(capture && !recording && drainFrame===null); }};
})();
globalThis.ironPerformance = ironPerformance;

if (globalThis.location?.search && new URL(location.href).searchParams.get("perf")==="1" &&
    !globalThis.document?.getElementById?.("benchmark-scene")) {
  ironPerformance.showControls();
}
