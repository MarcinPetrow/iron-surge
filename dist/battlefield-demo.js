"use strict";

(async () => {
  const get = id => document.getElementById(id);
  const canvas = document.querySelector("canvas");
  const gl = canvas.getContext("webgl",{antialias:true});
  if (!gl) throw new Error("Włącz WebGL w przeglądarce.");
  const renderer = new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width:960,height:540}});
  renderer.reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  CINEMA.shake = 0;
  const lab = new BattlefieldRange(renderer);
  await renderer.groundReady;
  let name, frame, last, playing = false, previous = -1;
  function play(value) {
    playing = value;
    last = performance.now();
    get("play").textContent = value ? "Pauza" : "Odtwórz";
  }
  function refresh() {
    lab.wind = Number(get("wind").value);
    get("windValue").textContent = lab.wind+"×";
    lab.rain = get("rain").value==="auto" ? (name==="storm" ? null : 0) : Number(get("rain").value);
    lab.reset(name);
    lab.field.stormOverride = lab.rain;
    previous = -1;
  }
  function select(key) {
    name = key;
    frame = FIELD_SHOTS[name][4];
    lab.events = [];
    get("rain").value = "auto";
    get("wind").value = 1;
    for (const button of get("shots").children) button.setAttribute("aria-pressed",String(button.id===key));
    refresh();
    play(false);
  }
  for (const [key,[title]] of Object.entries(FIELD_SHOTS)) {
    const button = document.createElement("button");
    button.id = key;
    button.textContent = title;
    button.onclick = () => select(key);
    get("shots").append(button);
  }
  get("position").oninput = event => {
    frame = Number(event.target.value);
    play(false);
  };
  get("play").onclick = () => {
    if (frame>=720) frame = 0;
    play(!playing);
  };
  get("reset").onclick = () => { frame = 0; play(true); };
  get("wind").onchange = get("rain").onchange = refresh;
  get("resolution").onchange = event => {
    const width = Number(event.target.value);
    renderer.drawingSize = {width,height:width*9/16};
    previous = -1;
  };
  get("clear").onclick = () => { lab.events = []; refresh(); };
  canvas.onclick = event => {
    const rect = canvas.getBoundingClientRect();
    const u = (2*(event.clientX-rect.left)/rect.width-1)/renderer.zoom[0];
    const v = (1-2*(event.clientY-rect.top)/rect.height)/renderer.zoom[1];
    const ray = renderer.front.map((n,i) => n+renderer.right[i]*u+renderer.up[i]*v);
    for (let d=1;d<95;d+=.12) {
      const [x,y,z] = renderer.eye.map((n,i) => n+ray[i]*d);
      if (y>renderer.surface.heightAt(x,z)) continue;
      if (lab.events.length>=12) lab.events.shift();
      frame = Math.min(660,Math.floor(frame));
      lab.events.push({x,z,tick:frame});
      refresh();
      frame += 3;
      play(true);
      break;
    }
  };
  function animate(now) {
    if (playing) frame = Math.min(720,frame+Math.max(0,Math.min(100,now-last))*.06*Number(get("speed").value));
    last = now;
    const tick = Math.floor(frame);
    if (tick!==previous) {
      lab.frame(name,tick);
      previous = tick;
      get("position").value = tick;
      get("clock").textContent = (tick/60).toFixed(2)+" s";
      const field = lab.field;
      get("stats").textContent = "Drzewa: "+field.removed.size+" · Ogniska: "+field.fires.length+" · Kratery: "+field.craters.length;
    }
    if (frame>=720) play(false);
    requestAnimationFrame(animate);
  }
  select("forest");
  document.querySelector("fieldset").disabled = false;
  requestAnimationFrame(animate);
})().catch(error => {
  document.getElementById("stats").textContent = error.message;
  console.error(error);
});
