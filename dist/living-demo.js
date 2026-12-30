"use strict";

(async () => {
  const el = id=>document.getElementById(id);
  const canvas = el("live");
  const gl = canvas.getContext("webgl",{antialias:true,preserveDrawingBuffer:true});
  if (!gl) throw Error("Włącz WebGL w przeglądarce");
  const r = new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width:960,height:540}});
  const lab = new WorldStage(r);
  await r.groundReady;
  r.graphics = new GraphicsPipeline(r);
  r.graphics.configure("high",{taa:0,dof:0});
  CINEMA.shake = 0;
  let playing = false, audio, drag, last, carry = 0, dirty = true;
  const knobs = [["hour","Godzina",23.99,.01],["cycle","Godziny na sekundę",1,.01],
    ["wind","Wiatr",2.5,.05],["wet","Wilgotność",1,.01],["fire","Siła ognia",2,.05]];
  function show() {
    for (const [key] of knobs) {
      const n = key==="wet" ? lab.field.wet : lab.world[key];
      el(key).value = n;
      el(key+"Out").value = key==="hour" ? [Math.floor(n),Math.floor(n*60)%60].map(i=>String(i).padStart(2,"0")).join(":")
        : key==="wet" ? Math.round(n*100)+"%" : n.toFixed(2);
    }
    const f = lab.field;
    el("stats").textContent = (lab.tick/60).toFixed(1)+" s  ·  Ogień "+f.fires.length+"  ·  Zniszczone rośliny "+f.removed.size+
      "  ·  Opad "+Math.round(f.rain*100)+"%";
  }
  function play(on) {
    playing = on;
    el("run").textContent = on ? "Ⅱ Pauza" : "▶ Start";
    last = performance.now();
    audio?.setScene(on ? "playing" : "paused");
    if (lab.world) lab.world.nextSky = 0;
  }
  function select(id,biome,instant=true) {
    play(false);
    lab.choose(id,biome,instant);
    lab.world.audio = audio;
    el("weather").value = lab.world.weather;
    el("biome").value = lab.world.biome;
    for (const b of el("views").children) b.setAttribute("aria-pressed",b.value===id);
    carry = 0;
    dirty = true;
    show();
  }
  for (const [id,[title]] of Object.entries(WORLD_VIEWS)) {
    const b = document.createElement("button");
    b.value = id;
    b.textContent = title;
    b.onclick = ()=>select(id);
    el("views").append(b);
  }
  for (const [key,title,max,step] of knobs) {
    const label = document.createElement("label");
    label.innerHTML = '<div class="row">'+title+'<output id="'+key+'Out"></output></div><input type="range" min="0" max="'+max+'" step="'+step+'" id="'+key+'">';
    el("knobs").append(label);
    el(key).oninput = ()=>{
      (key==="wet" ? lab.field : lab.world)[key] = +el(key).value;
      lab.world.nextSky = 0;
      lab.world.update(0);
      show();
      dirty = true;
    };
  }
  el("biome").onchange = ()=>select(lab.id,el("biome").value);
  el("weather").onchange = ()=>{
    lab.world.weather = el("weather").value;
    play(true);
  };
  el("reset").onclick = ()=>select(lab.id);
  el("run").onclick = ()=>play(!playing);
  el("step").onclick = ()=>{play(false);lab.run(60);dirty = true;show();};
  el("drive").onclick = ()=>{select("tracks",lab.world.biome,false);play(true);};
  el("audio").onclick = ()=>{
    if (!audio) audio = new GameAudio(false,true,"adaptive");
    else audio.setMute(!audio.muted);
    audio.unlock();
    lab.world.audio = audio;
    el("audio").setAttribute("aria-pressed",!audio.muted);
    if (!audio.muted) play(true);
  };
  el("full").onclick = ()=>canvas.requestFullscreen?.();
  function target() {
    if (lab.id==="dusk") return [-21,35];
    if (lab.id==="tracks") return [-18,-24];
    return lab.id==="night" || lab.id==="fire" ? [-22,-22] : [-15,-16];
  }
  el("blast").onclick = ()=>{play(true);lab.blast(...target());audio?.effect("explosion");};
  el("burn").onclick = ()=>{
    const [x,z] = target();
    for (let i=-2;i<=2;i++) lab.field.ignite(x+i*1.72,z);
    play(true);
  };
  el("birds").onclick = ()=>{
    const [x,z] = target();
    lab.world.startle(x,r.surface.heightAt(x,z),z);
    play(true);
  };
  canvas.onpointerdown = e=>{
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX,e.clientY,Math.atan2(r.front[0],r.front[2]),Math.asin(r.front[1])];
  };
  canvas.onlostpointercapture = ()=>drag = null;
  canvas.onpointermove = e=>{
    if (!drag) return;
    const a = drag[2]+(drag[0]-e.clientX)*.004, b = clamp(drag[3]+(e.clientY-drag[1])*.004,-1.45,1.45);
    lab.pose(r.eye,[Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)]);
    dirty = true;
  };
  function frame(now) {
    if (playing) {
      carry += clamp((now-last)*.06,0,6);
      lab.run(Math.floor(carry));
      carry %= 1;
      dirty = true;
    }
    last = now;
    if (dirty) {
      lab.draw();
      audio?.listener(r.eye,r.front,r.up);
      show();
      dirty = false;
    }
    requestAnimationFrame(frame);
  }
  select("dawn");
  requestAnimationFrame(frame);
})().catch(error=>{document.getElementById("stats").textContent = error.message;console.error(error);});
