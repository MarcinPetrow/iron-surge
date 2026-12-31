"use strict";

(async()=>{
  const el=id=>document.getElementById(id);
  const canvas=el("live"), gl=canvas.getContext("webgl",{antialias:true,preserveDrawingBuffer:true});
  if(!gl) throw Error("Wymagany WebGL");
  const r=new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width:1152,height:648}});
  const lab=new EvolutionRange(r);
  await r.groundReady;
  let playing=false, tick=0, index=0, modern=true, events=[], last=0, dirty=true;
  const buttons=Array.from(el("shots").children).slice(0,4);
  function pause() {
    playing=false;
    el("play").textContent="▶ Start";
  }
  function reset() {
    pause();
    lab.resetScene(index,modern,{events,rain:+el("rain").value,wind:+el("wind").value,speed:+el("speed").value});
    el("version").textContent=modern?"FAZA 22":"FAZA 21";
    el("phase").textContent=modern?"Pokaż 21":"Pokaż 22";
    el("hint").textContent=EVOLUTION_SCENES[index][4];
    buttons.forEach((b,i)=>b.setAttribute("aria-pressed",i===index));
    dirty=true;
  }
  buttons.forEach((b,i)=>b.onclick=()=>{
    events=[]; index=i; tick=EVOLUTION_SCENES[i][3]; reset();
  });
  el("phase").onclick=()=>{modern=!modern; reset();};
  el("play").onclick=()=>{
    if(playing) return pause();
    if(tick>=720) tick=0;
    playing=true; last=performance.now(); el("play").textContent="Ⅱ Pauza";
  };
  el("time").oninput=()=>{pause();tick=+el("time").value;dirty=true;};
  el("reset").onclick=()=>{tick=0;reset();};
  el("clear").onclick=()=>{events=[];reset();};
  for(const name of ["wind","rain","speed"]) el(name).onchange=reset;
  canvas.onclick=ev=>{
    const rect=canvas.getBoundingClientRect();
    const u=((ev.clientX-rect.left)*2/rect.width-1)/r.zoom[0];
    const v=(1-(ev.clientY-rect.top)*2/rect.height)/r.zoom[1];
    const dir=normalized(r.front.map((n,i)=>n+r.right[i]*u+r.up[i]*v));
    const hit=lab.pick(r.eye,dir);
    const d=r.surface.hit(r.eye,dir,100);
    const point=hit && (d===null || Math.hypot(...sub(hit,r.eye))<=d) ? hit :
      d===null ? null : r.eye.map((n,i)=>n+dir[i]*d);
    if(!point || tick>=720) return;
    events.push({tick:Math.floor(tick),point});
    tick=Math.min(720,Math.floor(tick)+12);
    dirty=true;
  };
  function frame(now) {
    if(playing) {
      tick=Math.min(720,tick+clamp(now-last,0,200)*.06);
      if(tick>=720) pause();
      dirty=true;
    }
    last=now;
    if(dirty) {
      el("stats").textContent=lab.render(Math.floor(tick));
      el("clock").textContent=(Math.floor(tick)/60).toFixed(2)+" s";
      el("time").value=Math.floor(tick);
      dirty=false;
    }
    requestAnimationFrame(frame);
  }
  buttons[0].onclick();
  requestAnimationFrame(frame);
})().catch(err=>{document.getElementById("stats").textContent=err.message;console.error(err);});
