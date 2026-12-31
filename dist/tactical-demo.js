"use strict";

(() => {
  const el = id=>document.getElementById(id);
  const gold = "#ffb15e", mint = "#6ef8d5", dim = "#b5c6ce", red = "#fe7647";
  const X = x=>560+x*11, Y = z=>460-z*11;
  let pair, selected = 1, chase = false, trial, playing = false, carry = 0, last = 0;
  function line(c,x,y,a,b,color,width=2) {
    c.strokeStyle = color;
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(x,y);
    c.lineTo(a,b);
    c.stroke();
  }
  function disk(c,x,y,r,color) {
    c.fillStyle = color;
    c.beginPath();
    c.arc(x,y,r,0,TAU);
    c.fill();
  }
  function tag(c,x,y,value,color) {
    c.font = "bold 18px monospace";
    const w = c.measureText(value).width;
    x = clamp(x,w/2+8,1112-w/2);
    y = clamp(y,18,900);
    c.fillStyle = "#071215dc";
    c.fillRect(x-w/2-6,y-15,w+12,26);
    c.textAlign = "center";
    c.fillStyle = color;
    c.fillText(value,x,y+5);
  }
  function terrain(r,c) {
    const night = r.hour<6 || r.hour>18;
    c.fillStyle = night ? "#101f32" : "#182d30";
    c.fillRect(0,0,1120,920);
    const rand = randomFrom(381);
    for (let i=0;i<60;i++) {
      const x = rand()*1120, y = rand()*920;
      c.strokeStyle = "#91c5a111";
      c.lineWidth = 1.5;
      for(let j=0;j<4;j++) {
        c.beginPath();
        c.ellipse(x,y,60+j*10,35+j*6,i,0,TAU);
        c.stroke();
      }
    }
    for (const [x,y,a,b] of [[560,0,560,920],[0,460,1120,460],[850,0,655,460]]) {
      line(c,x,y,a,b,"#0d191d",87);
      line(c,x,y,a,b,"#304044",79);
      c.setLineDash([17,14]);
      line(c,x,y,a,b,"#667170",2);
      c.setLineDash([]);
    }
    for (let i=-5;i<=5;i++) {
      line(c,X(i*10),0,X(i*10),920,"#bde6da1a",1);
      line(c,0,Y(i*10),1120,Y(i*10),"#bde6da1a",1);
    }
    for (const p of r.trees) {
      disk(c,X(p.x)+6,Y(p.z)+7,16,"#081d1e");
      disk(c,X(p.x),Y(p.z),15,"#27504a");
      disk(c,X(p.x)-4,Y(p.z)-4,10,"#376558");
    }
    for (const [x,z,w,d] of r.boxes) {
      const a = X(x)-w*5.5, b = Y(z)-d*5.5;
      c.fillStyle = "#0a1519";
      c.fillRect(a+8,b+10,w*11,d*11);
      c.fillStyle = "#506167";
      c.fillRect(a,b,w*11,d*11);
      for(let i=3;i<d*11;i+=7) line(c,a,b+i,a+11*w,b+i,"#36464b",3);
      line(c,a,b,a+w*11,b,"#859798",3);
    }
    if (r.id==="crossing") {
      c.fillStyle = "#175169";
      c.fillRect(X(-10),Y(3),220,66);
      if (!r.sim.mission.gaps.length) {
        c.fillStyle = "#697271";
        c.fillRect(X(-10),Y(3),220,66);
      }
    }
    for (const p of r.sim.battlefield.craters) disk(c,X(p.x),Y(p.z),p.r*11,"#090c0d");
    for (const p of r.sim.battlefield.fires) {
      for(let i=0;i<24;i++) disk(c,X(p.x)+rand()*46-23,Y(p.z)+rand()*43-23,
        4+rand()*11,i%2 ? "#fd6434be" : "#ffd662c4");
    }
    for (const p of r.sim.particles.live) disk(c,X(p.x),Y(p.z),53,"#b4c5c37c");
    c.fillStyle = "rgba(151,183,196,"+r.sim.world.fog*.23+")";
    c.fillRect(0,0,1120,920);
    if (r.sim.battlefield.rain) for(let i=0;i<600;i++) {
      const x = rand()*1120, y = (rand()*920+r.tick*9)%920;
      line(c,x,y,x+4,y+11,"#94bdda47",2);
    }
  }
  function tank(c,u,color) {
    const x = X(u.x), y = Y(u.z);
    c.save();
    c.translate(x,y);
    c.rotate(u.angle);
    c.fillStyle = "#071214";
    c.fillRect(-15,-19,30,40);
    c.fillStyle = color;
    for(const i of [-14,9]) for(let j=-18;j<20;j+=5) c.fillRect(i,j,5,3);
    c.fillRect(-9,-16,18,33);
    c.rotate(u.aim-u.angle);
    line(c,0,0,0,-31,"#091417",8);
    line(c,0,0,0,-30,color,4);
    disk(c,0,0,10,"#0a161c");
    disk(c,0,0,6,color);
    c.restore();
  }
  function overhead(r,c) {
    const s = r.sim, u = s.enemies[selected], a = s.tactics?.units.get(u);
    terrain(r,c);
    if (el("cones").checked && u?.hp>0) {
      const mid = (a?.look ?? u.aim)-Math.PI/2, half = a?.arc ?? Math.PI;
      c.beginPath();
      c.moveTo(X(u.x),Y(u.z));
      c.arc(X(u.x),Y(u.z),(a?.radius ?? u.profile.range+16)*11,mid-half,mid+half);
      c.closePath();
      c.fillStyle = "#ffbf5d1b";
      c.strokeStyle = "#ffba5e77";
      c.lineWidth = 2;
      c.fill();
      c.stroke();
    }
    if (el("trails").checked) r.paths.forEach((path,i)=>{
      const color = r.enhanced ? gold : dim;
      path.forEach((p,j)=>{
        if (j) line(c,X(p.x),Y(p.z),X(path[j-1].x),Y(path[j-1].z),color,3);
      });
      const first = path[0];
      if (first) disk(c,X(first.x),Y(first.z),5,color);
      const enemy = s.enemies[i], state = s.tactics?.units.get(enemy);
      if (!state || enemy.hp<=0) return;
      let p = enemy;
      c.setLineDash([8,6]);
      for (const q of state.route) {
        line(c,X(p.x),Y(p.z),X(q.x),Y(q.z),gold,i===selected ? 4 : 1.8);
        p = q;
      }
      c.setLineDash([]);
    });
    for (const p of r.lines) line(c,X(p.x),Y(p.z),X(p.x+Math.sin(p.angle)*40),Y(p.z+Math.cos(p.angle)*40),"#ff9b4a75",3);
    for (const p of s.shots) disk(c,X(p.x),Y(p.z),5,"#fff8bc");
    if (a?.target && !a.sees && el("labels").checked) tag(c,X(a.target.x),Y(a.target.z)+30,"?  KONTAKT",gold);
    const used = [];
    s.enemies.forEach((e,i)=>{
      const x = X(e.x), y = Y(e.z), o = s.tactics?.units.get(e);
      if (i===selected) {
        disk(c,x,y,29,"#fff8");
        disk(c,x,y,26,"#0b151a");
      }
      tank(c,e,e.hp<=0 ? "#7f6559" : r.enhanced ? gold : dim);
      if (!el("labels").checked) return;
      const mode = e.hp<=0 ? "dead" : o?.mode ?? e.profile.tactic;
      let ty = y-40;
      while (used.some(p=>Math.abs(p.x-x)<155 && Math.abs(p.y-ty)<27)) ty+=29;
      used.push({x,y:ty});
      tag(c,x,ty,(i+1)+" "+AI_LABELS[mode],i===selected ? "#fff" : o ? gold : dim);
    });
    if (s.wing) {
      for (const ally of s.wing.units) tank(c,ally,ally.hp>0 ? "#52ccff" : "#6e7678");
      for (const f of s.wing.effects) {
        if (s.time<f.at) continue;
        line(c,X(f.from[0]),Y(f.from[2]),X(f.to[0]),Y(f.to[2]),f.kind==="rocket" ? gold : mint,5);
      }
    }
    const op = s.operation;
    if (op) {
      const ring = (o,radius,color)=>{
        c.beginPath();
        c.arc(X(o.x),Y(o.z),radius*11,0,TAU);
        c.strokeStyle = color;
        c.lineWidth = 5;
        c.stroke();
      };
      if (op.pulse) ring(op.pulse,op.pulse.r,red);
      if (op.mode!=="done") ring(op.goal,op.mode==="secure" ? 7 : 3.2,mint);
      if (op.boss.hp>0) tag(c,X(op.boss.x),Y(op.boss.z)+30,"WARDEN "+op.phase,red);
    }
    tank(c,s.player,mint);
    tag(c,X(s.player.x),Y(s.player.z)+42,"CEL",mint);
    line(c,32,881,142,881,dim,4);
    tag(c,87,856,"10 m",dim);
    tag(c,1063,43,"N ↑",dim);
  }
  // Lightweight perspective view using the game vehicle geometry.
  function createView() {
    const canvas = document.createElement("canvas");
    canvas.width = 1120;
    canvas.height = 920;
    const gl = canvas.getContext("webgl",{antialias:true});
    if (!gl) return null;
    const program = gl.createProgram(), mesh = new Mesh();
    function shader(type,src) {
      const sh = gl.createShader(type);
      gl.shaderSource(sh,src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(sh));
      gl.attachShader(program,sh);
    }
    shader(gl.VERTEX_SHADER,`
      attribute vec3 pos,tint,normal;
      uniform vec3 eye,haze;
      uniform float mist,light;
      varying vec3 color;
      void main(){
        vec3 p=pos-eye;
        float z=p.z*.966-p.y*.259;
        gl_Position=vec4(p.x*1.35,(p.y*.966+p.z*.259)*1.64,z*1.003-.4,z);
        float diffuse=.57+.65*max(dot(normal,vec3(-.5,.76,-.38)),0.);
        color=mix(tint*diffuse*light,haze,clamp(z*mist,0.,.94));
      }`);
    shader(gl.FRAGMENT_SHADER,`
      precision mediump float;
      varying vec3 color;
      void main(){gl_FragColor=vec4(color,1.);}`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    gl.enable(gl.DEPTH_TEST);
    ["pos","tint","normal"].forEach((name,i)=>{
      const loc = gl.getAttribLocation(program,name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc,3,gl.FLOAT,false,VERTEX_SIZE*4,i*12);
    });
    const loc = key=>gl.getUniformLocation(program,key);
    return (r,c)=>{
      const s = r.sim, p = s.player, t = s.time;
      const light = r.hour<6 || r.hour>18 ? .61 : 1.3;
      const fog = s.world.fog, haze = [.29*light,.4*light,.5*light];
      gl.clearColor(...haze,1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.uniform3f(loc("eye"),p.x,5.6,p.z-10);
      gl.uniform3fv(loc("haze"),haze);
      gl.uniform1f(loc("light"),light);
      gl.uniform1f(loc("mist"),.005+fog*.013);
      mesh.clear();
      mesh.block(0,-.55,0,120,1,120,[.136,.23,.195]);
      for(let i=-5;i<=5;i++) {
        mesh.block(i*10,-.04,0,.052,.04,110,[.3,.44,.38]);
        mesh.block(0,-.04,i*10,110,.04,.052,[.3,.44,.38]);
      }
      for(const [x,z,w,d] of r.boxes) mesh.block(x,2,z,w,4,d,[.38,.43,.45]);
      for(const tr of r.trees) {
        mesh.block(tr.x,1.6,tr.z,.4,3.2,.4,[.23,.16,.12]);
        mesh.block(tr.x,4.1,tr.z,3,5,3,[.15,.32,.21],0,.06);
      }
      for (const [x,z,w,d] of s.mission.gaps) mesh.block(x,.01,z,w,.03,d,[.09,.32,.45]);
      for (const f of s.battlefield.fires) mesh.block(f.x,2,f.z,3,4+Math.sin(7*t+f.x),3,[1,.32,.04],0,.06);
      for (const f of s.battlefield.craters) mesh.block(f.x,.06,f.z,f.r*2,.1,f.r*2,[.057,.05,.04]);
      for (const f of s.particles.live) mesh.block(f.x,2,f.z,4,4,3,[.37,.42,.45],0,.65);
      for (const e of [p,...s.enemies]) {
        if (e.hp<=0) mesh.block(e.x,.6,e.z,3,1.2,4,[.1,.09,.08]);
        else drawTank(mesh,e,t,e===p,2,undefined,s.terrain.surface);
      }
      if (s.wing) drawWing(mesh,s.wing.units,s.wing.effects,t,s.terrain.surface);
      if (s.operation) drawOperation(mesh,s.operation,t,s.terrain.surface);
      for (const shot of s.shots) mesh.block(shot.x,shot.y,shot.z,.32,.32,.32,[1,.62,.08]);
      gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.DYNAMIC_DRAW);
      gl.drawArrays(gl.TRIANGLES,0,mesh.length/VERTEX_SIZE);
      c.drawImage(canvas,0,0);
      if (el("labels").checked) s.enemies.forEach((e,i)=>{
        const z = (e.z-p.z+10)*.966+2.6*.259;
        if (z>2 && e.hp>0) tag(c,560+756*(e.x-p.x)/z,460-754*((e.z-p.z+10)*.259-2.6*.966)/z,
          (i+1)+" "+AI_LABELS[s.tactics?.units.get(e).mode ?? e.profile.tactic],i===selected ? gold : dim);
      });
    };
  }
  if (typeof OperationsLab!=="undefined") {
    new OperationsLab(overhead,createView);
    return;
  }
  let perspective;
  function paint() {
    const [before,after] = pair;
    const s = after.sim, ai = s.tactics;
    for(const [i,r] of pair.entries()) {
      const c = el(i ? "new" : "old").getContext("2d");
      if (chase && perspective) perspective(r,c);
      else overhead(r,c);
      el(i ? "b" : "a").textContent = "Strzały "+r.fired+"   ·   Obrażenia "+Math.round(r.damage)+
        "   ·   Aktywni "+r.sim.enemies.filter(e=>e.hp>0).length+"   ·   Posiłki "+((r.sim.tactics?.calls ?? 0)*2)+
        "    /    "+(r.events[0] ?? "Oczekiwanie");
    }
    const e = s.enemies[selected], a = ai.units.get(e);
    el("phase").textContent = AI_LABELS[ai.phase].toUpperCase();
    el("time").value = after.tick;
    el("clock").value = s.time.toFixed(2)+" / 20 s";
    if (el("unit").children.length!==s.enemies.length) {
      el("unit").replaceChildren(...s.enemies.map((u,i)=>new Option((i+1)+" · "+u.profile.name,i)));
    }
    el("unit").value = selected;
    el("details").textContent = "Wóz "+(selected+1)+"  /  "+AI_LABELS[a.role]+"  ·  Grupa "+(a.group.id+1)+
      (e.hp<=0 ? "  ·  Zniszczony" : "  ·  Morale "+Math.round(a.morale*100)+"%  ·  "+AI_LABELS[a.mode]+
      "  ·  "+(a.sees ? "widzi cel" : a.target ? "ostatni kontakt "+(s.time-a.target.time).toFixed(1)+" s temu" : "bez kontaktu")+
      "  ·  Zasięg "+a.radius.toFixed(1)+" m");
  }
  function play(on) {
    playing = on;
    last = performance.now();
    carry = 0;
    el("run").textContent = on ? "Ⅱ Pauza" : "▶ Start";
  }
  function seek(tick,reset=false) {
    if (reset || !pair || tick<pair[0].tick) {
      const options = {hour:+el("hour").value,weather:el("weather").value,count:+el("count").value,skill:+el("skill").value};
      pair = [false,true].map(mode=>new TacticalRange(trial,mode,options));
    }
    for (const r of pair) r.runTo(Math.min(tick,600));
    selected = Math.min(selected,pair[1].sim.enemies.length-1);
    if (tick>=600) play(false);
    paint();
  }
  function choose(id) {
    trial = id;
    const [,hour,weather,seconds,caption] = AI_TRIALS[id];
    play(false);
    selected = 1;
    el("hour").value = hour;
    el("hourOut").value = hour+":00";
    el("weather").value = weather;
    el("caption").textContent = caption;
    for(const b of el("cases").children) b.setAttribute("aria-pressed",b.value===id);
    seek(seconds*30,true);
  }
  for(const [id,[title]] of Object.entries(AI_TRIALS)) {
    const b = document.createElement("button");
    b.value = id;
    b.textContent = title;
    b.onclick = ()=>choose(id);
    el("cases").append(b);
  }
  function camera(on) {
    if (on) perspective ??= createView();
    chase = on && !!perspective;
    if (on && !chase) el("caption").textContent = "Widok zza czołgu wymaga WebGL.";
    el("map").setAttribute("aria-pressed",!chase);
    el("chase").setAttribute("aria-pressed",chase);
    paint();
  }
  el("map").onclick = ()=>camera(false);
  el("chase").onclick = ()=>camera(true);
  el("run").onclick = ()=>{if (pair[0].tick===600) seek(0);play(!playing);};
  el("reset").onclick = ()=>{play(false);seek(0,true);};
  el("step").onclick = ()=>{play(false);seek(pair[0].tick+30);};
  el("time").oninput = ()=>{play(false);seek(+el("time").value);};
  el("unit").onchange = ()=>{selected = +el("unit").value;paint();};
  for (const name of ["cones","trails","labels"]) el(name).onchange = paint;
  for (const name of ["weather","hour","count","skill"]) el(name).onchange = ()=>{
    play(false);
    seek(pair[0].tick,true);
  };
  el("hour").oninput = ()=>el("hourOut").value = el("hour").value+":00";
  ["old","new"].forEach((id,i)=>el(id).onclick = e=>{
    if (chase) return;
    const rect = el(id).getBoundingClientRect();
    const x = ((e.clientX-rect.left)*1120/rect.width-560)/11;
    const z = (460-(e.clientY-rect.top)*920/rect.height)/11;
    let best = 5;
    pair[i].sim.enemies.forEach((u,j)=>{
      const d = distance(u,{x,z});
      if (d<best) { best = d; selected = j; }
    });
    paint();
  });
  el("save").onclick = ()=>{
    const image = document.createElement("canvas");
    image.width = 2250;
    image.height = 1050;
    const c = image.getContext("2d");
    c.fillStyle = "#0b1518";
    c.fillRect(0,0,2250,1050);
    c.font = "bold 30px monospace";
    for (const [i,id] of ["old","new"].entries()) {
      c.drawImage(el(id),1130*i,65);
      c.fillStyle = i ? gold : dim;
      c.fillText("IRON SURGE   /   "+(17+i)+"   ·   "+AI_TRIALS[trial][0]+"   ·   "+pair[i].sim.time.toFixed(2)+" s",24+i*1130,44);
      c.fillText(el(i ? "b" : "a").textContent.split("/")[0],24+i*1130,1030,1070);
    }
    const link = document.createElement("a");
    link.download = "Iron-Surge-"+trial+"-"+pair[0].tick+".png";
    link.href = image.toDataURL();
    link.click();
  };
  function frame(now) {
    if (playing) {
      carry += clamp(now-last,0,250)*.03*Number(el("speed").value);
      const n = Math.floor(carry);
      carry -= n;
      if (n) seek(pair[0].tick+n);
    }
    last = now;
    requestAnimationFrame(frame);
  }
  choose("gate");
  camera(false);
  requestAnimationFrame(frame);
})();
