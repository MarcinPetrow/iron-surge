"use strict";

(() => {
  const query = new URLSearchParams(location.search);
  const start = document.getElementById("benchmark-start");
  const download = document.getElementById("benchmark-download");
  const status = document.getElementById("benchmark-status");
  const canvas = document.getElementById("benchmark-scene");
  const api = globalThis.ironPerformance;

  const scenario = query.get("case") ?? "BEN-016";
  const visual = scenario==="VIS-REF";
  const repeat = scenario==="BEN-018";
  const samples = Number(query.get("frames") ?? (repeat ? 30 : 300));
  const warmup = Number(query.get("warmup") ?? (repeat ? 0 : 60));
  const size = /^(\d{2,4})x(\d{2,4})$/.exec(query.get("size") ?? "1920x1080");
  const width = Number(size?.[1]), height = Number(size?.[2]);
  const sweep = query.get("sweep")==="1";
  const streamingPace = scenario==="BEN-014" && !sweep ? Number(query.get("pace") ?? 1.25) : 1.25;
  const options = {
    scenario,samples,
    cameraSweep:sweep && scenario==="BEN-016",
    reflectionTurn:sweep && scenario==="BEN-010",
    streamingSweep:sweep && scenario==="BEN-014",
    streamingWater:sweep && scenario==="BEN-014" && query.get("water")==="1",
    streamingPace
  };
  if (visual) {
    const referenceCamera = query.get("camera") ?? "wide";
    Object.assign(options,{referenceCamera,
      referenceEnvironment:query.get("environment") ?? (referenceCamera==="night" ? "night" : "clear"),
      referenceExposure:Number(query.get("exposure") ?? 0),
      referenceShadowSweep:sweep,
      referencePointLight:query.get("light")==="1",referenceProbe:query.get("probe")==="1",
      referenceVehicleMode:query.get("vehicle") ?? "tracked",
      ...(isVisualFirefightCamera(referenceCamera) ? {referenceCycleTicks:VISUAL_FIREFIGHT_TICKS} : {referenceTick:VISUAL_REFERENCE_TICK}),
      drawingSize:[width,height]});
  }
  const indexedTerrain = query.get("indexedTerrain")==="1";
  const prefetchGrass = query.get("prefetchGrass")==="1";
  const profileRenderer = query.get("profileRenderer")!=="0";
  const qualityPreset = query.get("quality") ?? "high";
  const numericQuality = key => query.has(key) ? Number(query.get(key)) : undefined;
  const booleanQuality = key => query.has(key) ? query.get(key)==="1" : undefined;
  const quality = resolveRenderQuality({preset:qualityPreset,resolutionScale:numericQuality("resolutionScale"),
    shadowScale:numericQuality("shadowScale"),reflectionScale:numericQuality("reflectionScale"),
    shadowReach:numericQuality("shadowReach"),localLights:numericQuality("localLights"),
    antiAliasing:booleanQuality("antiAliasing"),environmentLighting:booleanQuality("environmentLighting"),
    textureFilter:query.get("textureFilter"),forestScale:numericQuality("forestScale"),grassDensity:numericQuality("grassDensity"),
    viewDistanceScale:numericQuality("viewDistanceScale"),lodScale:numericQuality("lodScale"),
    particleDensity:numericQuality("particleDensity"),floodHaze:booleanQuality("floodHaze"),
    textureSize:numericQuality("textureSize"),terrainDetail:booleanQuality("terrainDetail"),waterDetail:booleanQuality("waterDetail"),
    postProcessing:booleanQuality("postProcessing"),hdrScene:booleanQuality("hdrScene"),environmentMap:booleanQuality("environmentMap")});
  const valid = ENGINE_BENCHMARK_SCENARIOS.includes(scenario) &&
    isRenderQualityPreset(qualityPreset) &&
    Number.isInteger(samples) && samples>0 && samples<=2400 && (!repeat || samples<=50) &&
    Number.isInteger(warmup) && warmup>=0 && warmup<=240 && (!repeat || warmup===0) &&
    width>=64 && height>=64 && width<=4096 && height<=4096 &&
    streamingPace>0 && streamingPace<=1.25 &&
    (!visual || (Object.hasOwn(VISUAL_REFERENCE_CAMERAS,options.referenceCamera) &&
      Object.hasOwn(VISUAL_REFERENCE_ENVIRONMENTS,options.referenceEnvironment) &&
      mapNumber(options.referenceExposure,-MAP_EXPOSURE_LIMIT,MAP_EXPOSURE_LIMIT) &&
      VISUAL_REFERENCE_VEHICLE_MODES.includes(options.referenceVehicleMode)));
  start.disabled = !valid;
  if (!valid) {
    status.textContent = "Invalid benchmark settings.";
    return;
  }
  status.textContent = `${scenario} · ${width} × ${height} · ${samples} measured frames`;
  canvas.width = width;
  canvas.height = height;
  download.addEventListener("click",api.download);

  let pngButton, screenshot, captureTick, hdrFile, hdrExposure, referenceHdr, mapPanorama;
  if (visual) {
    document.getElementById("reference-controls").hidden = false;
    const camera = document.getElementById("reference-camera");
    const environment = document.getElementById("reference-environment");
    const vehicle = document.getElementById("reference-vehicle");
    const exposure = document.getElementById("reference-exposure");
    const shadowSweep = document.getElementById("reference-shadow-sweep");
    const pointLight = document.getElementById("reference-point-light");
    hdrFile = document.getElementById("reference-hdr-file");
    hdrExposure = document.getElementById("reference-hdr-exposure");
    hdrFile.addEventListener("change",() => { hdrExposure.disabled = !hdrFile.files.length; });
    camera.value = options.referenceCamera;
    environment.value = options.referenceEnvironment;
    vehicle.value = options.referenceVehicleMode;
    exposure.value = options.referenceExposure;
    shadowSweep.checked = options.referenceShadowSweep;
    pointLight.checked = options.referencePointLight;
    const changeReference = () => {
      if (!mapNumber(exposure.valueAsNumber,-MAP_EXPOSURE_LIMIT,MAP_EXPOSURE_LIMIT)) {
        exposure.value = options.referenceExposure;
      }
      query.set("camera",camera.value);
      query.set("exposure",exposure.value);
      if (shadowSweep.checked) query.set("sweep","1");
      else query.delete("sweep");
      if (pointLight.checked) query.set("light","1");
      else query.delete("light");
      query.set("environment",environment.value);
      query.set("vehicle",vehicle.value);
      location.search = query.toString();
    };
    camera.addEventListener("change",changeReference);
    environment.addEventListener("change",changeReference);
    vehicle.addEventListener("change",changeReference);
    exposure.addEventListener("change",changeReference);
    shadowSweep.addEventListener("change",changeReference);
    pointLight.addEventListener("change",changeReference);
    const save = (blob,name) => {
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url),1000);
    };
    pngButton = document.getElementById("reference-png");
    const exposureSuffix = options.referenceExposure ? `-${options.referenceExposure}ev` : "";
    const sweepSuffix = options.referenceShadowSweep ? "-sweep" : "";
    const lightSuffix = options.referencePointLight ? "-light" : "";
    pngButton.addEventListener("click",() =>
      save(screenshot,`iron-surge-${options.referenceCamera}-${options.referenceEnvironment}-${options.referenceVehicleMode}${exposureSuffix}${sweepSuffix}${lightSuffix}${captureTick === undefined ? "" : `-tick-${captureTick}`}${referenceHdr ? "-panorama" : ""}.png`));
    document.getElementById("reference-map").addEventListener("click",() => {
      const map = visualReferenceMap(options.referenceEnvironment,options.referenceExposure,options.referencePointLight,
        Boolean(options.referenceProbe && mapPanorama),isVisualFirefightCamera(options.referenceCamera));
      if (mapPanorama) map.lighting = {...(map.lighting ?? {profile:"default",exposure:0}),panorama:mapPanorama};
      save(new Blob([JSON.stringify(map,null,2)],{type:"application/json"}),"iron-surge-reference-map.json");
    });
  }

  let running = false, raf;
  function finish(ok,message) {
    if (!running) return;
    running = false;
    cancelAnimationFrame(raf);
    if (!ok) api.event("benchmark.end",null,{ok,message});
    api.stop();
    status.textContent = message;
    const enableExport = () => {
      if (api.ready) download.disabled = false;
      else requestAnimationFrame(enableExport);
    };
    enableExport();
  }

  document.addEventListener("visibilitychange",() => {
    if (document.hidden) finish(false,"The benchmark stopped when the tab was hidden. Refresh to run it again.");
  });
  canvas.addEventListener("webglcontextlost",() => finish(false,"The WebGL context was lost. Refresh to run the benchmark again."));

  start.addEventListener("click",async () => {
    if (running || start.disabled) return;
    start.disabled = true;
    let source, effectiveQuality = quality;
    const file = hdrFile?.files?.[0];
    if (options.referenceProbe && !file) {
      start.disabled = false;
      status.textContent = "Choose an HDR panorama to test the local reflection probe.";
      return;
    }
    if (file) {
      status.textContent = "Loading HDR panorama…";
      try {
        if (file.size > HDR_MAX_BYTES) throw new Error("The HDR file exceeds 40 MiB.");
        const gain = hdrExposure.valueAsNumber;
        const bytes = new Uint8Array(await file.arrayBuffer());
        source = importHdrEnvironment(bytes,gain);
        const digest = await globalThis.crypto?.subtle?.digest("SHA-256",bytes);
        const sha256 = digest ? Array.from(new Uint8Array(digest),byte => byte.toString(16).padStart(2,"0")).join("") : null;
        referenceHdr = {name:file.name,width:source.width,height:source.height,exposure:source.exposure,sha256};
        mapPanorama = packMapPanorama(source,file.name);
        effectiveQuality = resolveRenderQuality({...quality,preset:"custom",environmentMap:true});
      } catch (error) {
        start.disabled = false;
        status.textContent = error.message;
        return;
      }
    }
    running = true;
    api.start({frames:samples,profileRenderer,label:`${scenario} · ${indexedTerrain ? "indexed" : "triangles"}`});
    try {
      const started = performance.now();
      const gl = canvas.getContext("webgl",{alpha:true,antialias:true});
      if (!gl) throw new Error("WebGL is unavailable.");
      const renderer = new Renderer(canvas,gl,{indexedTerrain,prefetchGrass,quality:effectiveQuality,drawingSize:{width,height}});
      if (source) renderer.setEnvironmentSource(source);
      const device = gl.getExtension("WEBGL_debug_renderer_info");
      api.event("benchmark.config",null,{
        ...options,warmup,width,height,seed:ENGINE_BENCHMARK_SEED,indexedTerrain,profileRenderer,
        quality:renderer.quality,textureFilter:renderer.textureFilter,textureSize:renderer.textureSize,
        ...(referenceHdr ? {referenceHdr} : {}),
        environmentLightingActive:Boolean(renderer.environmentScene),
        prefetchGrass,grassPrefetchActive:Boolean(renderer.prefetchGrass),
        dpr:window.devicePixelRatio || 1,terrainFormat:renderer.terrainIndices ? "uint32-indexed" : "triangles",
        vendor:gl.getParameter(device?.UNMASKED_VENDOR_WEBGL ?? gl.VENDOR),
        renderer:gl.getParameter(device?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER),
        driver:gl.getParameter(gl.VERSION)
      });
      api.event("benchmark.renderer",performance.now()-started);
      const workload = createEngineBenchmark(renderer,options);
      api.event("benchmark.adapter",workload.adapterMs);
      let scene, i = 0;
      const load = pass => {
        const {scene:loadedScene,terrainMs,prepareMs,terrainStagingBytes,staticChunks,staticTriangles,buildings} = workload.load(pass);
        scene = loadedScene;
        api.event("benchmark.prepare",prepareMs,{scene,pass,terrainMs,terrainStagingBytes,staticChunks,
          staticTriangles,buildings,terrainBytes:renderer.terrainBytes});
      };
      if (!repeat) load(0);
      if (source && !renderer.environmentMaps) throw new Error("Could not enable reflections from the HDR panorama.");
      status.textContent = "Benchmark in progress. Keep this tab visible.";
      const frame = now => {
        if (!running) return;
        let sample;
        try {
          if (repeat) load(i);
          if (i>=warmup) {
            sample = api.begin(repeat ? "benchmark-lifecycle" : "benchmark",now,scene);
            sample.fixtureFrame = i;
          }
          const metrics = workload.frameAt(i);
          if (gl.drawingBufferWidth!==width || gl.drawingBufferHeight!==height) {
            throw new Error("WebGL could not provide the requested drawing buffer size.");
          }
          if (i===0) api.event("benchmark.first-frame",metrics.cpuMs,{
            scene,sceneColorFormat:renderer.sceneColorFormat(),environmentMapActive:Boolean(renderer.environmentMaps),
            reflectionProbeActive:Boolean(renderer.environmentMaps?.rangeLog && renderer.probeBounds)
          });
          if (sample) {
            Object.assign(sample.cpu,{simulation:metrics.simulationMs,assembly:metrics.assembleMs,
              render:metrics.renderMs,workload:metrics.cpuMs});
            Object.assign(sample.counts,{vehicles:metrics.vehicles,models:metrics.models});
            if (metrics.combat) sample.combat = metrics.combat;
            if (scenario==="BEN-015") {
              Object.assign(sample.cpu,{destruction:metrics.destructionMs,wreckPhysics:metrics.wreckPhysicsMs,
                wreckDraw:metrics.wreckDrawMs});
              sample.counts.wreckParts = metrics.wreckParts;
            }
            if (!profileRenderer) {
              sample.terrainFormat = renderer.terrainIndices ? "uint32-indexed" : "triangles";
              sample.sceneColorFormat = renderer.sceneColorFormat();
              sample.environmentMapActive = Boolean(renderer.environmentMaps);
              sample.reflectionProbeActive = Boolean(renderer.environmentMaps?.rangeLog && renderer.probeBounds);
              sample.viewport = {width,height,dpr:Math.min(window.devicePixelRatio || 1,1.5)};
              sample.camera = {eye:[...renderer.eye],front:[...renderer.front],zoom:[...renderer.zoom]};
              sample.resources = {terrainBytes:renderer.terrainBytes};
            }
          }
          i++;
          const done = i===warmup+samples;
          if (done) {
            captureTick = metrics.combat?.tick;
            if (visual) canvas.toBlob(blob => {
              if (!blob) {
                status.textContent = "Benchmark complete. PNG export is unavailable.";
                return;
              }
              screenshot = blob;
              pngButton.disabled = false;
            },"image/png");
            api.event("benchmark.end",null,{ok:true});
          }
          if (sample) api.finish(sample);
          if (done) finish(true,"Benchmark complete.");
          else raf = requestAnimationFrame(frame);
        } catch (error) {
          finish(false,error.message);
        }
      };
      raf = requestAnimationFrame(frame);
    } catch (error) {
      finish(false,error.message);
    }
  });
})();
