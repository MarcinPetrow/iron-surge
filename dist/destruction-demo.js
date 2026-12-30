"use strict";

(async () => {
  const el = id => document.getElementById(id);
  const canvas = el("live"), timeline = el("timeline");
  const gl = canvas.getContext("webgl",{antialias:true,preserveDrawingBuffer:true});
  if (!gl) throw Error("Włącz WebGL w przeglądarce");
  const r = new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width:960,height:540}});
  const lab = new DestructionRange(r);
  await r.groundReady;
  r.graphics = new GraphicsPipeline(r);
  r.graphics.configure("high",{taa:0,dof:0});
  let enhanced = true, playing = false, dirty = true, cursor = 0, last = 0;
  let frames = 0, sample = 0, drag = null;
  const keys = new Set();
  let events = [], stress = false, freeCamera = false;
  CINEMA.shake = 0;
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
    const [,,, ,tick,weapon] = DEMOLITION_SHOTS[id];
    if (defaults) {
      events = [];
      freeCamera = stress = false;
      el("weapon").value = weapon;
      el("force").value = 100;
      el("wind").value = 1;
      play(false);
    }
    const previous = [r.eye,r.front];
    lab.choose(id,{enhanced,weapon:+el("weapon").value,force:el("force").value/100,
      wind:+el("wind").value,events,stress:enhanced && stress});
    if (freeCamera && previous[0]) lab.pose(...previous);
    for (const btn of el("shots").children) btn.setAttribute("aria-pressed",btn.value===id);
    timeline.max = 540;
    el("cue").textContent = id==="ram" ? "TARAN / 60 Hz" : "PIERWSZE TRAFIENIE / 0,40 s";
    el("power").textContent = el("force").value+"%";
    el("windValue").textContent = el("wind").value+" m/s";
    el("phase").textContent = enhanced ? "FAZA 13" : "FAZA 12";
    el("toggle").textContent = enhanced ? "Pokaż fazę 12" : "Pokaż fazę 13";
    el("stress").disabled = !enhanced;
    el("stress").setAttribute("aria-pressed",stress && enhanced);
    el("stress").textContent = stress && enhanced ? "Ukryj obciążenia" : "Pokaż obciążenia";
    el("notice").textContent = "Kliknij element konstrukcji, aby oddać dodatkowy strzał.";
    seek(defaults ? tick : cursor);
  }
  WEAPONS.forEach((w,i)=>el("weapon").add(new Option(w.name,i)));
  for (const [id,[title]] of Object.entries(DEMOLITION_SHOTS)) {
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
    freeCamera = false;
    reset(lab.id);
    seek(lab.keyTick);
  };
  el("toggle").onclick = () => { play(false); enhanced = !enhanced; reset(lab.id); };
  el("reset").onclick = () => { enhanced = true; reset(lab.id,true); };
  for (const key of ["weapon","force","wind"]) el(key).onchange = () => reset(lab.id);
  el("force").oninput = () => el("power").textContent = el("force").value+"%";
  el("wind").oninput = () => el("windValue").textContent = el("wind").value+" m/s";
  el("stress").onclick = () => {
    lab.options.stress = stress = !stress;
    el("stress").setAttribute("aria-pressed",stress);
    el("stress").textContent = stress ? "Ukryj obciążenia" : "Pokaż obciążenia";
    dirty = true;
  };
  el("size").onchange = () => {
    const height = +el("size").value;
    r.drawingSize = {width:height*16/9,height};
    dirty = true;
  };
  let origin;
  canvas.onpointerdown = e => {
    canvas.setPointerCapture(e.pointerId);
    drag = origin = [e.clientX,e.clientY];
  };
  canvas.onpointerup = e => {
    if (!origin || Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>5) return;
    const rect = canvas.getBoundingClientRect();
    const x = (2*(e.clientX-rect.left)/rect.width-1)/r.zoom[0];
    const y = (1-2*(e.clientY-rect.top)/rect.height)/r.zoom[1];
    const ray = normalized(r.front.map((v,i)=>v+x*r.right[i]+y*r.up[i]));
    const point = lab.pick(r.eye,ray);
    if (!point || cursor>=+timeline.max) {
      el("notice").textContent = point ? "Koniec próby. Cofnij o kilka klatek." : "Celuj w ścianę, podporę lub wyposażenie.";
      return;
    }
    events.push({point,tick:Math.floor(cursor),weapon:lab.options.weapon,force:lab.options.force});
    el("notice").textContent = "Dodatkowe trafienia · "+events.length;
    seek(Math.floor(cursor)+1);
    play(true);
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.onpointermove = e => {
    if (!drag || Math.hypot(e.clientX-origin[0],e.clientY-origin[1])<5) return;
    freeCamera = true;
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
      freeCamera = true;
      lab.pose(r.eye.map((v,i)=>v+dt*6*(r.right[i]*x+r.front[i]*z+(i===1?y:0))),r.front);
      dirty = true;
    }
    if (dirty) {
      const pose = [r.eye,r.front];
      if (cursor<lab.tick && freeCamera) {
        lab.choose(lab.id,lab.options);
        lab.pose(...pose);
      }
      lab.render(Math.floor(cursor));
      const {tick,fx,wrecks,engine} = lab;
      el("clock").textContent = (tick/60).toFixed(3)+" s";
      el("frame").textContent = tick+" / "+timeline.max;
      const count = engine ? engine.broken : lab.legacy.filter(p=>p.hp<=0).length;
      el("stats").textContent = (engine ? "Zniszczone sekcje " : "Zniszczone obiekty ")+count+
        " · Eksplozje wtórne "+(engine?.chains ?? 0)+" · Bryły "+wrecks.parts.length+
        " · Gruz "+(engine?.rubble.length ?? 0)+" · Cząsteczki "+fx.live.length;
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
  reset("house",true);
  requestAnimationFrame(paint);
})().catch(error=>{
  document.getElementById("state").textContent = error.message;
  console.error(error);
});
