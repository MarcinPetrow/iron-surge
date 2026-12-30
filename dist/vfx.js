"use strict";

(async () => {
  const get = id => document.getElementById(id);
  const canvas = document.querySelector("canvas");
  const status = get("status"), pause = get("pause"), speed = get("speed"), position = get("position");
  const gl = canvas.getContext("webgl",{antialias:true});
  if (!gl) {
    status.textContent = "WebGL jest niedostępny.";
    return;
  }
  const {width,height} = canvas;
  const renderer = new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width,height}});
  const burstPreview = {revision:0};
  const scene = createVisualReferenceBenchmark(renderer,{
    referenceCamera:"blast-close",drawingSize:[width,height],burstPreview
  });
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const labels = {
    distortion:"Refrakcja fali",heat:"Gorące powietrze",trails:"Smugi pocisków",chain:"Wtórne wybuchy",
    lighting:"Światło eksplozji",shake:"Wstrząsy kamery",ground:"Kurz i wypalenia",
    destruction:"Wyrzut pancerza",finisher:"Zwolnienie czasu",flare:"Poziomy blask"
  };
  let playing = !reduced, frame = playing ? 0 : 13, previous = -1, last = 0, start = 0, samples = 0;
  const switches = [];
  function refresh() {
    burstPreview.revision++;
    previous = -1;
    samples = start = 0;
    get("fps").textContent = "— FPS";
  }
  for (const [key,label] of Object.entries(labels)) {
    const row = document.createElement("div");
    row.innerHTML = '<label><input type="checkbox"> '+label+'</label>'+
      '<input type="range" min="0" max="150" step="5" value="100" aria-label="'+label+'"><output></output>';
    const [toggle,range] = row.querySelectorAll("input");
    toggle.checked = !reduced || !["shake","heat","distortion","finisher"].includes(key);
    const apply = () => {
      range.disabled = !toggle.checked;
      CINEMA[key] = toggle.checked ? Number(range.value)/100 : 0;
      row.querySelector("output").textContent = toggle.checked ? range.value+"%" : "wył.";
      refresh();
    };
    toggle.onchange = range.oninput = apply;
    switches.push({toggle,range,apply});
    get("effects").append(row);
    apply();
  }
  for (const button of document.querySelectorAll("[data-level]")) button.onclick = () => {
    for (const {toggle,range,apply} of switches) {
      toggle.checked = button.dataset.level==="1";
      range.value = 100;
      apply();
    }
  };
  function controls() {
    pause.textContent = playing ? "Pauza" : "Odtwórz";
    last = performance.now();
    start = samples = 0;
    get("fps").textContent = "— FPS";
  }
  function animate(now) {
    if (playing) {
      const rate = burstPreview.weapon ? 1 : finisherSpeed(frame/60);
      frame = (frame+Math.min(100,Math.max(0,now-last))*.06*Number(speed.value)*rate)%121;
    }
    last = now;
    const tick = Math.floor(frame);
    if (playing || previous!==tick) {
      scene.frameAt(tick);
      previous = tick;
      position.value = tick;
      status.textContent = (tick/60).toFixed(2)+" s";
      if (playing) {
        if (!start) start = now;
        else samples++;
        if (now-start>=750) {
          const fps = samples*1000/(now-start);
          get("fps").textContent = (fps<.1 ? "<0.1" : fps.toFixed(fps<10 ? 1 : 0))+" FPS";
          start = now;
          samples = 0;
        }
      }
    }
    requestAnimationFrame(animate);
  }
  get("resolution").onchange = event => {
    const width = Number(event.target.value);
    renderer.drawingSize = {width,height:width*9/16};
    refresh();
  };
  pause.onclick = () => {
    playing = !playing;
    controls();
  };
  position.oninput = () => {
    playing = false;
    frame = Number(position.value);
    controls();
  };
  const buttons = document.querySelectorAll("[data-weapon]");
  for (const button of buttons) button.onclick = () => {
    for (const item of buttons) item.setAttribute("aria-pressed",String(button===item));
    burstPreview.flight = button.dataset.weapon==="flight";
    burstPreview.weapon = WEAPONS[burstPreview.flight ? 2 : button.dataset.weapon];
    frame = playing ? 0 : burstPreview.flight ? 33 : 13;
    refresh();
    controls();
  };
  scene.load();
  await renderer.groundReady;
  controls();
  document.querySelector("fieldset").disabled = false;
  requestAnimationFrame(animate);
})().catch(error => {
  document.querySelector("#status").textContent = "Nie udało się uruchomić sceny.";
  console.error(error);
});
