"use strict";

(async () => {
  const el = id => document.getElementById(id);
  const canvas = el("live"), timeline = el("timeline");
  const gl = canvas.getContext("webgl",{antialias:true,preserveDrawingBuffer:true});
  if (!gl) throw Error("Włącz WebGL w przeglądarce");
  const r = new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width:960,height:540}});
  const lab = new PhysicsRange(r);
  await r.groundReady;
  r.graphics = new GraphicsPipeline(r);
  r.graphics.configure("high",{taa:0,dof:0});
  let enhanced = true, playing = false, dirty = true, cursor = 0, last = 0;
  let frames = 0, sample = 0, drag = null;
  const keys = new Set();
  const moving = () => ["ramp","drive"].includes(lab.id);
  function play(on) {
    playing = on;
    el("play").textContent = on ? "Ⅱ Pauza" : "▶ Start";
    last = performance.now();
    if (!on) el("meter").textContent = "PAUZA";
    sample = frames = 0;
  }
  function seek(tick) {
    cursor = clamp(tick,0,+timeline.max);
    dirty = true;
    timeline.value = Math.floor(cursor);
  }
  function reset(id,defaults = false) {
    const [,,,tick,weapon,zone] = PHYSICS_SHOTS[id];
    if (defaults) {
      el("weapon").value = weapon;
      el("zone").value = zone;
      el("camera").value = "fixed";
      el("force").value = el("recoil").value = 100;
      play(false);
    }
    const previous = [r.eye,r.front];
    lab.choose(id,{enhanced,weapon:+el("weapon").value,zone:el("zone").value,
      force:el("force").value/100,recoil:el("recoil").value/100,camera:el("camera").value});
    if (lab.options.camera==="free" && previous[0]) lab.pose(...previous);
    for (const btn of el("shots").children) btn.setAttribute("aria-pressed",btn.value===id);
    for (const key of ["weapon","zone","force","recoil"]) el(key).disabled = moving();
    el("camera").querySelector('[value="projectile"]').disabled = moving();
    timeline.max = moving() ? 146 : id==="wreck" ? 1860 : 240;
    el("cue").textContent = moving() ? "PRZEJAZD / 60 Hz" : "STRZAŁ 0,50 s · TRAFIENIE 0,90 s";
    el("hint").textContent = moving() ? "Próba jazdy bez strzałów. Wybierz inny scenariusz, żeby testować broń." :
      "Tor testowy synchronizuje czas trafienia wszystkich broni. Kamera pocisku śledzi strzał od 0,50 s. Wybierz armatę, by sprawdzić rykoszet.";
    el("power").textContent = el("force").value+"%";
    el("kick").textContent = el("recoil").value+"%";
    el("phase").textContent = enhanced ? "FAZA 12" : "FAZA 11";
    el("toggle").textContent = enhanced ? "Pokaż fazę 11" : "Pokaż fazę 12";
    CINEMA.shake = lab.options.camera==="chase" ? 1 : 0;
    seek(defaults ? tick : cursor);
  }
  WEAPONS.forEach((w,i)=>el("weapon").add(new Option(w.name,i)));
  for (const [id,[title]] of Object.entries(PHYSICS_SHOTS)) {
    const btn = document.createElement("button");
    btn.value = id;
    btn.textContent = title;
    btn.onclick = () => reset(id,true);
    el("shots").append(btn);
  }
  el("play").onclick = () => {
    if (cursor>=+timeline.max) seek(0);
    play(!playing);
  };
  el("run").onclick = () => { seek(0); play(true); };
  el("prev").onclick = () => { play(false); seek(Math.floor(cursor)-1); };
  el("next").onclick = () => { play(false); seek(Math.floor(cursor)+1); };
  timeline.oninput = () => { play(false); seek(+timeline.value); };
  el("moment").onclick = () => {
    play(false);
    el("camera").value = "fixed";
    reset(lab.id);
    seek(lab.keyTick);
  };
  el("toggle").onclick = () => { play(false); enhanced = !enhanced; reset(lab.id); };
  el("reset").onclick = () => { enhanced = true; reset(lab.id,true); };
  for (const key of ["weapon","zone","force","recoil","camera"]) {
    el(key).onchange = () => {
      reset(lab.id);
      if (key==="camera" && lab.options.camera==="projectile") { seek(30); play(true); }
    };
  }
  el("force").oninput = () => el("power").textContent = el("force").value+"%";
  el("recoil").oninput = () => el("kick").textContent = el("recoil").value+"%";
  el("size").onchange = () => {
    const height = +el("size").value;
    r.drawingSize = {width:height*16/9,height};
    dirty = true;
  };
  function free() {
    el("camera").value = lab.options.camera = "free";
    CINEMA.shake = 0;
  }
  canvas.onpointerdown = e => {
    free();
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX,e.clientY];
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onpointermove = e => {
    if (!drag) return;
    const yaw = Math.atan2(r.front[0],r.front[2])+(e.clientX-drag[0])*.005;
    const pitch = clamp(Math.asin(r.front[1])-(e.clientY-drag[1])*.005,-1.5,1.5);
    lab.pose(r.eye,[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)]);
    drag = [e.clientX,e.clientY];
    dirty = true;
  };
  window.onkeydown = e => {
    if (e.ctrlKey || e.metaKey || e.target.matches("input,select")) return;
    const control = {Space:"play",ArrowLeft:"prev",ArrowRight:"next"}[e.code];
    if (control) {
      e.preventDefault();
      el(control).click();
    } else keys.add(e.key.toLowerCase());
  };
  window.onkeyup = e => keys.delete(e.key.toLowerCase());
  window.onblur = () => keys.clear();
  for (const btn of document.querySelectorAll("[data-key]")) {
    btn.onpointerdown = e => {
      btn.setPointerCapture(e.pointerId);
      keys.add(btn.dataset.key);
    };
    btn.onlostpointercapture = () => keys.delete(btn.dataset.key);
  }
  function paint(now) {
    const dt = clamp((now-last)/1000,0,.15);
    last = now;
    if (playing) {
      seek(cursor+60*dt*parseFloat(el("rate").value));
      if (cursor>=+timeline.max) play(false);
    }
    const axis = (a,b) => Number(keys.has(a))-Number(keys.has(b));
    const x = axis("d","a"), y = axis("e","q"), z = axis("w","s");
    if (x || y || z) {
      free();
      lab.pose(r.eye.map((v,i)=>v+dt*6*(r.right[i]*x+r.front[i]*z+(i===1?y:0))),r.front);
      dirty = true;
    }
    if (dirty) {
      const pose = [r.eye,r.front];
      if (cursor<lab.tick && lab.options.camera==="free") {
        lab.choose(lab.id,lab.options);
        lab.pose(...pose);
      }
      lab.render(Math.floor(cursor));
      const {tick,fx,wrecks,rig} = lab;
      el("clock").textContent = (tick/60).toFixed(3)+" s";
      el("frame").textContent = tick+" / "+timeline.max;
      el("stats").textContent = "Cząsteczki "+fx.live.length+" · Bryły "+(wrecks.parts.length+(rig?.plates.length ?? 0))+
        " · Rykoszety "+(rig?.bounces ?? 0)+" · Błoto "+Math.round(100*(rig?.state(lab.sim.player).mud ?? 0))+"%";
      el("state").textContent = r.graphics.status==="ready" ? "WEBGL / 60 Hz SIM" : r.graphics.status;
      if (!sample) { sample = now; frames = -1; }
      frames++;
      if (now-sample>=750) {
        el("meter").textContent = (frames*1000/(now-sample)).toFixed(1)+" FPS";
        sample = now;
        frames = 0;
      }
      dirty = false;
    }
    requestAnimationFrame(paint);
  }
  reset("wreck",true);
  requestAnimationFrame(paint);
})().catch(error=>{
  document.getElementById("state").textContent = error.message;
  console.error(error);
});
