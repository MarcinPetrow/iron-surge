"use strict";

(async () => {
  const el = id => document.getElementById(id);
  const canvas = el("live"), before = el("before"), view = el("view");
  const ctx = before.getContext("2d");
  const gl = canvas.getContext("webgl",{antialias:true,preserveDrawingBuffer:true});
  if (!gl) throw Error("Włącz WebGL w przeglądarce");
  const r = new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width:960,height:540}});
  const lab = new GraphicsStage(r), pipeline = new GraphicsPipeline(r);
  await r.groundReady;
  CINEMA.shake = 0;
  let compare = true, dirty = true, level = "cinematic", cut = 50;
  const labels = ["Odbicia SSR","Wygładzanie TAA","Światło SSGI","Głębia ostrości","Aberracja","Autoekspozycja","Cienie kontaktowe","Światło w mgle","Relief POM","Kolor filmowy LUT"];
  const rows = GRAPHICS_KEYS.map((key,i) => {
    const row = document.createElement("div");
    row.className = "fx";
    row.innerHTML = `<label><input type="checkbox">${labels[i]}</label><input type="range" min="0" max="150" aria-label="${labels[i]}"><output></output>`;
    el("controls").append(row);
    const [check,slider,out] = row.querySelectorAll("input,output");
    check.onchange = slider.oninput = () => apply(true);
    return {key,check,slider,out};
  });
  function apply(custom = false) {
    const values = {};
    for (const {key,check,slider,out} of rows) {
      slider.disabled = !check.checked;
      values[key] = check.checked ? slider.value/100 : 0;
      out.textContent = Math.round(values[key]*100)+"%";
    }
    if (custom) highlight("profiles","");
    el("distance").textContent = (+el("focus").value).toFixed(1)+" m";
    pipeline.configure(level,values,+el("focus").value);
  }
  function highlight(id,value) {
    for (const btn of el(id).children) btn.setAttribute("aria-pressed",btn.value===value);
  }
  function profile(name) {
    level = name;
    const values = graphicsSettings(name);
    for (const {key,check,slider} of rows) {
      check.checked = values[key]>0;
      slider.value = Math.round((values[key] || 1)*100);
    }
    highlight("profiles",name);
    apply();
  }
  function choose(id,keepPose = false) {
    const {eye,front} = r;
    if (!keepPose) [el("day").value,el("weather").value] = GRAPHICS_SHOTS[id].slice(3,5);
    lab.choose(id,el("day").value,el("weather").value);
    if (keepPose) lab.pose(eye,front);
    else el("focus").value = lab.focus;
    highlight("shots",id);
    dirty = true;
    pipeline.reset();
    apply();
  }
  function button(id,value,title,action) {
    const btn = document.createElement("button");
    btn.value = value;
    btn.textContent = title;
    btn.onclick = () => action(value);
    el(id).append(btn);
  }
  for (const [id,[title]] of Object.entries(GRAPHICS_SHOTS)) button("shots",id,title,choose);
  for (const name of Object.keys(GRAPHICS_LEVELS)) button("profiles",name,name[0].toUpperCase()+name.slice(1),profile);
  el("day").onchange = el("weather").onchange = () => choose(lab.id,true);
  el("home").onclick = () => choose(lab.id);
  el("reset").onclick = () => {
    el("focus").value = lab.focus;
    profile(level);
  };
  el("focus").oninput = () => apply();
  el("size").onchange = () => {
    const height = +el("size").value;
    r.drawingSize = {width:height*16/9,height};
    dirty = true;
  };
  el("split").onclick = () => {
    compare = !compare;
    view.classList.toggle("single",!compare);
    el("split").setAttribute("aria-pressed",compare);
    dirty = true;
  };
  function divide(value) {
    cut = clamp(value,0,100);
    view.style.setProperty("--cut",cut+"%");
  }
  el("divider").onkeydown = event => {
    if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      divide(cut+(event.key==="ArrowLeft" ? -2 : 2));
    }
  };
  let drag;
  view.onpointerdown = event => {
    view.setPointerCapture(event.pointerId);
    drag = [event.clientX,event.clientY,Boolean(event.target.closest("#divider"))];
  };
  view.onlostpointercapture = () => { drag = null; };
  view.onpointermove = event => {
    if (!drag) return;
    if (drag[2]) return divide((event.clientX-view.getBoundingClientRect().left)*100/view.clientWidth);
    const yaw = Math.atan2(r.front[0],r.front[2])+(event.clientX-drag[0])*.005;
    const pitch = clamp(Math.asin(r.front[1])-(event.clientY-drag[1])*.005,-1.5,1.5);
    lab.pose(r.eye,[Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch)]);
    drag = [event.clientX,event.clientY,false];
    dirty = true;
  };
  const keys = new Set();
  window.onkeydown = e => { if (!e.ctrlKey && !e.metaKey) keys.add(e.key.toLowerCase()); };
  window.onkeyup = e => keys.delete(e.key.toLowerCase());
  window.onblur = () => keys.clear();
  for (const btn of document.querySelectorAll("[data-key]")) {
    btn.onpointerdown = e => {
      btn.setPointerCapture(e.pointerId);
      keys.add(btn.dataset.key);
    };
    btn.onlostpointercapture = () => keys.delete(btn.dataset.key);
  }
  let last = 0, start = 0, frames = 0;
  function paint(now) {
    const dt = Math.min(.1,(now-last)/1000);
    last = now;
    const axis = (a,b) => Number(keys.has(a))-Number(keys.has(b));
    const x = axis("d","a"), y = axis("e","q"), z = axis("w","s");
    if (x || y || z) {
      const eye = r.eye.map((v,i) => v+dt*6*(r.right[i]*x+r.front[i]*z+(i===1?y:0)));
      lab.pose(eye,r.front);
      dirty = true;
    }
    if (compare && dirty) {
      r.graphics = null;
      r.motionHistory = null;
      lab.render();
      before.width = canvas.width;
      before.height = canvas.height;
      ctx.drawImage(canvas,0,0);
      dirty = false;
    }
    r.graphics = pipeline;
    if (compare) r.motionHistory = null;
    lab.render();
    el("state").textContent = !pipeline.enabled ? "BAZA 10" :
      ({ready:"WEBGL / LIVE","color-only":"BEZ GŁĘBI",unsupported:"BRAK OBSŁUGI",off:"BAZA 10"})[pipeline.status];
    if (!start) start = now;
    else if (++frames && now-start>600) {
      const ms = (now-start)/frames;
      el("meter").textContent = (1000/ms).toFixed(1)+" FPS / "+ms.toFixed(1)+" ms";
      start = now;
      frames = 0;
    }
    requestAnimationFrame(paint);
  }
  choose("road");
  profile(level);
  requestAnimationFrame(paint);
})().catch(error => {
  document.getElementById("state").textContent = error.message;
  console.error(error);
});
