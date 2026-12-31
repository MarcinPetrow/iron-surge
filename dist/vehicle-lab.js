"use strict";

(async()=>{
  const el=id=>document.getElementById(id);
  const canvas=el("view"), gl=canvas.getContext("webgl",{antialias:true,preserveDrawingBuffer:true});
  if (!gl) throw Error("Wymagany WebGL");
  const r=new Renderer(canvas,gl,{quality:{preset:"high"},drawingSize:{width:1152,height:648}});
  const lab=new PhysicsRange(r);
  await r.groundReady;
  lab.choose("drive");
  const {rig,mesh,effects,sim}=lab, p=sim.player, s=rig.state(p);
  lab.position(1.5);
  p.angle=p.aim=0;
  lab.field.wet=0;
  const shots=[
    [[-6,4,-8],[0,1.26,-.9],"taiga",78,18,0,0,"clear"],
    [[-6,1.8,1],[0,1.02,0],"canyon",56,64,4,0,"clear"],
    [[-3.4,3.6,8.5],[0,2,5.5],"delta",30,90,0,100,"sunset"],
    [[-4.6,.64,-4.5],[0,.58,-2.1],"taiga",89,40,1,0,"clear"]
  ];
  let eye,target,yaw,pitch,t=0,playing=false,enhanced=true,dirty=true,last=0;
  function choose(i){
    const [a,b,...values]=shots[i];
    eye=a; target=b; yaw=pitch=t=0; playing=false;
    for(const [j,key] of ["soil","mud","wet","hits","temp","light"].entries()) el(key).value=values[j];
    el("zoom").value=100;
    el("speed").value=8;
    [...el("shots").children].forEach((btn,j)=>btn.setAttribute("aria-pressed",j===i));
    dirty=true;
  }
  function draw(){
    const v=sub(eye,target), d=Math.hypot(...v)*Number(el("zoom").value)/100;
    const a=Math.atan2(v[0],v[2])+yaw, b=clamp(Math.asin(v[1]/Math.hypot(...v))+pitch,-.15,1.43);
    const origin=[p.x,p.groundY,p.z], focus=target.map((n,i)=>n+origin[i]);
    const dir=[Math.sin(a)*Math.cos(b),Math.sin(b),Math.cos(a)*Math.cos(b)];
    const from=focus.map((n,i)=>n+dir[i]*d);
    from[1]=Math.max(origin[1]+.28,from[1]);
    lab.pose(from,normalized(sub(focus,from)));
    sim.mission.biome=el("soil").value;
    r.setEnvironment({...lab.mission,...MAP_LIGHTING_PRESETS[el("light").value]});
    rig.overhaul=enhanced;
    s.mud=el("mud").value/100;
    s.film=el("wet").value/100;
    s.heat=enhanced?[el("temp").value/100,el("temp").value/150]:[0,0];
    s.marks=[-.9,1.1,2.1,-2].slice(0,+el("hits").value).map((z,i)=>({
      normal:[-1,0,0],pos:[-1.91,.86+.13*(i%2),z],size:.19,time:-5,ricochet:i%2
    }));
    p.speed=+el("speed").value;
    s.load=Math.abs(p.speed)/18;
    for(const side of [-1,1]) s.wheels.set(side,IS09_TRACK_GEOMETRY.wheels.map(z=>({
      x:.098*Math.sin(z*1.6+p.track*1.6+side)*Math.min(t*3,1)
    })));
    mesh.clear(); effects.clear();
    rig.draw(mesh,p,t,true,0);
    r.render(mesh,effects,t,[],p,false);
    el("status").textContent=(enhanced?"21":"20")+"  /  "+p.speed+" m/s  ·  "+t.toFixed(2)+" s";
    el("run").textContent=playing?"Ⅱ Pauza":"▶ Napęd";
    el("phase").textContent=enhanced?"Pokaż fazę 20":"Pokaż fazę 21";
    canvas.dataset.frame=String((+canvas.dataset.frame||0)+1);
  }
  [...el("shots").children].forEach((btn,i)=>btn.onclick=()=>{choose(i);p.track=0;});
  el("run").onclick=()=>{playing=!playing;dirty=true;};
  el("phase").onclick=()=>{enhanced=!enhanced;playing=false;dirty=true;};
  document.querySelectorAll("input,select").forEach(control=>control.oninput=()=>dirty=true);
  canvas.onpointerdown=e=>canvas.setPointerCapture(e.pointerId);
  canvas.onpointermove=e=>{
    if(!canvas.hasPointerCapture(e.pointerId)) return;
    yaw-=e.movementX*.009; pitch+=e.movementY*.009; dirty=true;
  };
  function frame(now){
    const dt=Math.min(.1,(now-last)/1000);
    last=now;
    if(playing){t+=dt;p.track+=dt*Number(el("speed").value);}
    if(playing || dirty){draw();dirty=false;}
    requestAnimationFrame(frame);
  }
  choose(0);p.track=0;
  requestAnimationFrame(frame);
})().catch(err=>{document.getElementById("status").textContent=err.message;console.error(err);});
