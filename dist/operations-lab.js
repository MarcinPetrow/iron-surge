"use strict";

class OperationsLab {
  constructor(map,createView) {
    const el = id=>document.getElementById(id);
    const buttons = [...el("commands").children];
    const screens = [...document.querySelectorAll("article")];
    let trials, playing = false, previous = 0, carry = 0, view, draw = map, orders = [];
    const play = on=>{
      playing = on;
      previous = performance.now();
      carry = 0;
      el("run").textContent = on ? "Ⅱ Pauza" : "▶ Start";
    };
    const reset = ()=>{
      trials = [18,19,20].map(version=>{
        const r = new TacticalRange(el("trial").value,true);
        const s = r.sim;
        if (version>=19) s.wing = new WingCommand(s);
        if (version===20) s.operation = new FieldOperation(s);
        return r;
      });
    };
    const paint = ()=>{
      const t = trials[0].tick, s = trials[2].sim;
      el("clock").value = (t/30).toFixed(2)+" / 20 s";
      el("time").value = t;
      trials.forEach((r,i)=>{
        const root = screens[i];
        if (root.offsetWidth) draw(r,root.querySelector("canvas").getContext("2d"));
        root.querySelector(".stat").textContent = "Otrzymane obrażenia "+Math.round(r.damage)+
          "  ·  Trafienia zespołu (HP) "+Math.round(r.sim.wing?.damage ?? 0)+"  ·  Aktywni wrogowie "+r.sim.enemies.filter(e=>e.hp>0).length;
      });
      const op = s.operation;
      const task = {hunt:"Pokonaj elitę",secure:"Utrzymaj strefę przez 4 s",rescue:"Przegrupuj się",boss:"Pokonaj Wardena",done:"Koniec operacji"};
      el("task").textContent = task[op.mode]+"  ·  Cele "+op.score+"/3  ·  Warden "+Math.ceil(op.boss.hp)+" HP  ·  Eskorta "+
        s.wing.units.map(u=>u.hp+" HP").join("  /  ")+(op.pulse ? "  ·  UWAGA! Uderzenie za "+(op.pulse.at-s.time).toFixed(1)+" s" : "");
      for (const b of buttons) {
        b.setAttribute("aria-pressed",b.value===s.wing.mode);
        const remaining = s.wing.ready[b.value]-s.time;
        b.disabled = remaining>0;
        b.style.opacity = b.disabled ? .48 : 1;
        b.title = b.disabled ? "Odnowienie za "+Math.ceil(remaining)+" s" : "";
      }
      el("events").textContent = orders.map(o=>(o.tick/30).toFixed(1)+" s · "+buttons.find(b=>b.value===o.key).textContent.slice(4)).join("    /    ") || "Brak rozkazów";
      for (const id of ["camera","map"]) el(id).setAttribute("aria-pressed",(id==="map")===(draw===map));
    };
    function apply(key) {
      for (const r of trials.slice(1)) {
        const w = r.sim.wing;
        if (key in w.ready) w.fire(key);
        else w.order(key);
      }
    }
    function seek(tick,restart=false) {
      if (!trials || restart || tick<trials[0].tick) reset();
      const end = Math.min(tick,600);
      while (trials[0].tick<end) {
        for (const r of trials) {
          r.step();
          r.sim.wing?.update(1/30);
          r.sim.operation?.update(1/30);
        }
        for (const o of orders) if (o.tick===trials[0].tick) apply(o.key);
      }
      if (end===600) play(false);
      paint();
    }
    function command(key) {
      const tick = trials[0].tick;
      if (tick===0) seek(1);
      orders = orders.filter(o=>o.tick<=trials[0].tick);
      orders.push({tick:trials[0].tick,key});
      apply(key);
      paint();
    }
    for (const [id,[title]] of Object.entries(AI_TRIALS)) el("trial").add(new Option(title,id));
    el("trial").onchange = ()=>{
      play(false);
      orders = [{tick:2,key:"attack"},{tick:87,key:"arc"},{tick:118,key:"salvo"}];
      seek(90,true);
    };
    buttons.forEach(b=>b.onclick = ()=>command(b.value));
    document.addEventListener("keydown",event=>{
      if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
      buttons.find(b=>b.textContent[0]===event.key.toUpperCase())?.click();
    });
    [...el("versions").querySelectorAll("button")].forEach((b,i)=>b.onclick = ()=>{
      screens.forEach((root,j)=>root.classList.toggle("current",i===j));
      paint();
    });
    el("reset").onclick = ()=>{play(false);seek(0,true);};
    el("clear").onclick = ()=>{orders=[];play(false);seek(0,true);};
    el("step").onclick = ()=>{play(false);seek(trials[0].tick+30);};
    el("repeat").onclick = ()=>{seek(Math.max(0,trials[0].tick-150),true);play(true);};
    el("run").onclick = ()=>{if (trials[0].tick>=600) seek(0,true);play(!playing);};
    el("time").oninput = ()=>{play(false);seek(+el("time").value);};
    el("map").onclick = ()=>{draw=map;paint();};
    el("camera").onclick = ()=>{
      view ??= createView();
      draw = view ?? map;
      paint();
      if (!view) el("task").textContent = "Widok 3D wymaga WebGL.";
    };
    for (const id of ["cones","trails","labels"]) el(id).onchange = paint;
    window.addEventListener("resize",paint);
    function frame(now) {
      if (playing) {
        carry += clamp(now-previous,0,250)*.03*Number(el("speed").value);
        const n = Math.floor(carry);
        carry -= n;
        if (n) seek(trials[0].tick+n);
      }
      previous = now;
      requestAnimationFrame(frame);
    }
    el("trial").onchange();
    requestAnimationFrame(frame);
  }
}
