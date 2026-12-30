"use strict";

(async () => {
  const canvas = document.querySelector("canvas");
  const status = document.querySelector("#status");
  const pause = document.querySelector("#pause");
  const speed = document.querySelector("#speed");
  const position = document.querySelector("#position");
  const gl = canvas.getContext("webgl",{antialias:true});
  if (!gl) {
    status.textContent = "WebGL jest niedostępny.";
    return;
  }
  const {width,height} = canvas;
  const renderer = new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width,height}});
  const burstPreview = {};
  const scene = createVisualReferenceBenchmark(renderer,{
    referenceCamera:"blast-close",drawingSize:[width,height],burstPreview
  });
  scene.load();
  await renderer.groundReady;
  let playing = !matchMedia("(prefers-reduced-motion: reduce)").matches;
  let frame = playing ? 0 : 13, previous = -1, last = performance.now();
  function controls() {
    pause.textContent = playing ? "Pauza" : "Odtwórz";
    last = performance.now();
  }
  function animate(now) {
    if (playing) frame = (frame+Math.min(100,Math.max(0,now-last))*.06*Number(speed.value))%121;
    last = now;
    const tick = Math.floor(frame);
    if (previous!==tick) {
      scene.frameAt(tick);
      previous = tick;
      position.value = tick;
      status.textContent = (tick/60).toFixed(2)+" s";
    }
    requestAnimationFrame(animate);
  }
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
    burstPreview.weapon = WEAPONS[button.dataset.weapon];
    previous = -1;
    frame = playing ? 0 : 13;
    controls();
  };
  controls();
  document.querySelector("fieldset").disabled = false;
  requestAnimationFrame(animate);
})().catch(error => {
  document.querySelector("#status").textContent = "Nie udało się uruchomić sceny.";
  console.error(error);
});
