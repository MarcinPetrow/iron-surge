"use strict";

const WEAPONS = [
  {name:"Cannon", info:"Fast kinetic rounds · unlimited", effect:"shot",
    color:[1,.75,.34], hostileColor:[1,.29,.16], speed:64, range:144, damage:32, reload:.28, cost:0},
  {name:"Pulse", info:"Heavy ion bolt · extra damage to mission targets", effect:"pulse",
    color:[.28,.92,1], hostileColor:[.81,.43,1], speed:89, range:186, damage:83, reload:.80, cost:1, structure:1.12},
  {name:"Grenade Launcher", info:"Heavy arcing round · 5 m blast radius", effect:"grenade",
    color:[1,.68,.26], hostileColor:[1,.34,.15], speed:35, range:87, damage:78, reload:.91, cost:1, gravity:17.6, splash:5},
  {name:"Rail Beam", info:"Instant beam · pierces vehicles, blocked by cover", effect:"rail",
    color:[.73,.54,1], hostileColor:[1,.34,.70], range:150, damage:72, reload:1.03, cost:1, pierce:4},
  {name:"Plasma", info:"Slow plasma orb · 6 m splash radius", effect:"plasma",
    color:[.49,1,.25], hostileColor:[1,.82,.22], speed:30, range:102, damage:66, reload:.94, cost:1, splash:6},
  {name:"Cryo", info:"Cryogenic shard · briefly slows vehicles it hits", effect:"cryo",
    color:[.47,.72,1], hostileColor:[.52,1,.91], speed:56, range:112, damage:42, reload:.63, cost:1, chill:3.8}
];

const ENEMY_TYPES = {
  scout: {name:"Scout", weapon:0, hp:41, damage:7, reload:1.85, speed:10, range:34, spacing:14,
    tactic:"orbit", paint:[.35,.29,.25], model:"sensor"},
  gunner: {name:"Gunner", weapon:0, hp:64, damage:10, reload:1.45, speed:6.5, range:42, spacing:23,
    tactic:"orbit", paint:[.35,.26,.28], model:"shield"},
  raider: {name:"Raider", weapon:2, hp:53, damage:13, reload:2.1, speed:11, range:23, spacing:8,
    tactic:"rush", paint:[.49,.25,.19], model:"twin"},
  guard: {name:"Bastion", weapon:2, hp:112, damage:17, reload:2.5, speed:3.2, range:27, spacing:13,
    tactic:"hold", paint:[.39,.26,.20], model:"shield"},
  ion: {name:"Ion Trooper", weapon:1, hp:77, damage:15, reload:2.75, speed:5.5, range:52, spacing:31,
    tactic:"hold", paint:[.24,.33,.43], model:"coil"},
  sniper: {name:"Phantom", weapon:3, hp:48, damage:17, reload:3.45, speed:5.8, range:63, spacing:50,
    tactic:"hold", windup:.88, paint:[.33,.24,.43], model:"sensor"},
  mortar: {name:"Cinder", weapon:4, hp:72, damage:15, reload:3.15, speed:4.5, range:53, spacing:39,
    tactic:"hold", paint:[.30,.39,.24], model:"pods"},
  skimmer: {name:"Skimmer", weapon:4, hp:50, damage:10, reload:2.45, speed:10, range:39, spacing:22,
    tactic:"orbit", hover:true, paint:[.21,.40,.30], model:"pods"},
  frost: {name:"Frost", weapon:5, hp:64, damage:8, reload:2.35, speed:8.5, range:38, spacing:21,
    tactic:"orbit", hover:true, paint:[.26,.34,.51], model:"coil"},
  sentry: {name:"Sentry", weapon:3, hp:130, damage:20, reload:4.25, speed:0, range:56, spacing:0,
    tactic:"hold", windup:1.15, paint:[.42,.28,.39], model:"twin"}
};

function aimElevation(vertical,horizontal,weapon,muzzleLength = GUN_LENGTH) {
  if (!weapon.gravity) return Math.atan2(vertical,horizontal);
  const travel = Math.min(weapon.range,Math.max(0,horizontal-muzzleLength));
  const duration = travel/weapon.speed;
  const lift = weapon.gravity*duration*duration*.5;
  return Math.atan2(vertical+lift,Math.max(.1,horizontal));
}

function drawProjectile(mesh, shot, time) {
  const {x,y,z,bearing,color,weapon} = shot;
  const tip = [x,y,z];
  const right = normalized(cross(Math.abs(bearing[1])>.91 ? [1,0,0] : [0,1,0],bearing));
  const up = cross(bearing,right);
  const point = (u,v,depth) => tip.map((value,i) => value+right[i]*u+up[i]*v-bearing[i]*depth);
  const {glow,platedSteel,paint} = MATERIAL;
  const body = (back,front,r0,r1,tint,material = glow,sides = 8,caps = true) =>
    mesh.cylinder(point(0,0,back),point(0,0,front),r0,r1,tint,material,sides,caps);
  const bright = color.map(c => lerp(c,1,.43));
  if (weapon.effect === "plasma") {
    const pale = color.map(c => lerp(c,1,.48));
    const wake = Math.min(shot.traveled ?? 2.45,shot.enemy ? 1.75 : 2.45);
    if (wake>.59) body(wake,.59,.012,.182,colorScale(color,.72),glow,6,false);
    const sections = [[.79,.035],[.66,.244],[.51,.326],[.37,.363],[.23,.329],[.103,.240],[.022,.111],[0,.020]];
    for (let i=1;i<sections.length;i++) {
      const [back,r0] = sections[i-1], [front,r1] = sections[i];
      const shade = i<4 ? colorScale(color,.81+i*.026) : bright.map(c => c*(.5+i*.039));
      body(back,front,r0,r1,shade,glow,14,i===sections.length-1);
    }
    const bands = shot.enemy ? 3 : 4;
    for (let i=0;i<bands;i++) {
      const spin = time*7.5+i*TAU/bands;
      const at = (r,a,d) => point(r*Math.cos(spin+a),r*Math.sin(spin+a),d);
      mesh.quad(at(.282,-.24,.67),at(.393,-.08,.38),at(.387,.15,.30),at(.280,.16,.58),pale,glow);
    }
  } else if (weapon.effect === "cryo") {
    const frost = [.74,.90,1];
    const wake = Math.min(shot.traveled ?? 2.35,shot.enemy ? 1.5 : 2.35);
    if (wake>.52) body(wake,.52,.012,.084,color,glow,5,false);
    for (let i=0;i<5;i++) {
      const phase = time*5.8+i*TAU/5;
      const a = point(.18*Math.cos(phase),.18*Math.sin(phase),.24);
      const b = point(.18*Math.cos(phase+TAU/5),.18*Math.sin(phase+TAU/5),.24);
      mesh.triangle(a,b,tip,i%2 ? frost : color,glow);
      mesh.triangle(b,a,point(0,0,.62),colorScale(color,i%2 ? .85 : .68),glow);
    }
    const shards = shot.enemy ? 2 : 3;
    for (let i=0;i<shards;i++) {
      const angle = time*4.8+i*TAU/3;
      const chip = (d,r,a) => point(r*Math.cos(angle+a),r*Math.sin(angle+a),d);
      const tail = Math.max(.81,wake*(.64+i*.13));
      mesh.triangle(chip(.42+.05*i,.18,0),chip(tail,.13,-.24),chip(tail*.83,.245,.21),frost,glow);
    }
  } else if (weapon.effect === "pulse") {
    const wake = Math.min(shot.traveled ?? 3.8,shot.enemy ? 2.7 : 3.8);
    if (wake>.55) {
      body(wake,.49,.009,.105,color,glow,5,false);
      if (!shot.enemy) {
        for (const side of [-1,1]) {
          mesh.triangle(point(side*.28,0,wake*.83),point(side*.045,.027,.56),
            point(side*.11,-.025,.61),bright,glow);
        }
      }
    }
    body(.57,.38,.102,.22,color,glow,8,false);
    body(.38,.14,.22,.173,bright,glow,8,false);
    body(.14,0,.173,.016,color.map(c => lerp(c,1,.75)),glow,8);
    for (let i=0;i<3;i++) {
      const angle = time*8+i*TAU/3;
      const fin = (d,r,a) => point(r*Math.cos(angle+a),r*Math.sin(angle+a),d);
      mesh.triangle(fin(.17,.173,0),fin(.448,.258,.15),fin(.54,.125,-.16),color,glow);
    }
  } else if (weapon.effect === "grenade") {
    const steel = [.26,.30,.31], olive = [.34,.39,.29], dark = [.105,.131,.143];
    body(.748,.685,.113,.164,dark,platedSteel,10);
    body(.685,.56,.164,.193,steel,platedSteel,10);
    body(.56,.22,.192,.183,olive,platedSteel,12);
    body(.225,.064,.183,.129,steel,platedSteel,12);
    body(.064,0,.129,.074,dark,platedSteel,12);
    body(.54,.483,.206,.204,colorScale(color,.84),glow,12,false);
    body(.263,.23,.195,.191,colorScale(color,.49),paint,12,false);
    body(.754,.741,.067,.075,colorScale(color,.67),glow,8);
    for (let i=0;i<4;i++) {
      const a = i*TAU/4;
      const rib = (d,r) => point(r*Math.cos(a),r*Math.sin(a),d);
      mesh.cylinder(rib(.635,.191),rib(.563,.202),.012,.012,dark,platedSteel,5);
    }
  } else {
    const trace = Math.min(shot.traveled ?? 3.1,shot.enemy ? 2.6 : 3.1);
    if (shot.enemy && trace>1.3) {
      body(trace,trace-.48,.009,.029,color,glow,5,false);
      body(trace-.86,.26,.014,.048,color,glow,5,false);
    } else if (trace>.26) body(trace,.26,.009,.055,color,glow,5,false);
    body(.42,.31,.064,.080,[.185,.205,.231],platedSteel,8);
    body(.31,.104,.082,.071,[.52,.40,.27],platedSteel,8);
    body(.104,0,.071,.017,bright,glow,8);
  }
}

function drawBeam(mesh, start, end, color, width) {
  if (width <= 0 || Math.hypot(...sub(start,end)) < .015) return;
  mesh.cylinder(start,end,width*.7,width,color,MATERIAL.glow,6,false);
}

// Reconstruct the recent ballistic arc without mutating network shot state.
function drawEnergyTrail(mesh,shot) {
  const length = Math.min(shot.traveled ?? 0,shot.enemy ? 6 : 12);
  if (!CINEMA.trails || length<.45 || !shot.velocity) return;
  const {bearing,color,weapon} = shot;
  const velocity = shot.motion ?? colorScale(bearing,shot.velocity);
  const side = normalized(cross(Math.abs(bearing[1])>.94 ? [1,0,0] : [0,1,0],bearing));
  const up = cross(bearing,side);
  const segments = Math.ceil(length*1.6);
  for (const sign of [-1,1]) {
    let last = [shot.x,shot.y,shot.z];
    for (let i=1;i<=segments;i++) {
      const f = i/segments, d = f*length, dt = d/shot.velocity;
      const phase = d*1.5, width = sign*(.07+.21*f)*Math.sin(f*Math.PI)*CINEMA.trails;
      const point = [shot.x,shot.y,shot.z].map((v,j) => v-velocity[j]*dt+
        width*(side[j]*Math.cos(phase)+up[j]*Math.sin(phase)));
      point[1] -= .5*(weapon.gravity ?? 0)*dt*dt;
      const r = .052*CINEMA.trails*(shot.enemy ? .68 : 1);
      mesh.cylinder(last,point,r*(1-f+1/segments),r*(1-f),
        colorScale(color,1.9-f),MATERIAL.glow,4,false);
      last = point;
    }
  }
}

function drawActiveProjectiles(mesh,shots,beams,time) {
  for (const shot of shots) {
    drawEnergyTrail(mesh,shot);
    drawProjectile(mesh,shot,time);
  }
  for (const beam of beams) {
    const fade = clamp((beam.expires-time)/.24,0,1);
    drawRailEffect(mesh,beam.start,beam.end,beam.color,fade,time,beam.enemy);
  }
}

function drawRailEffect(mesh,start,end,color,fade,time,enemy = false) {
  const span = sub(end,start), length = Math.hypot(...span);
  if (fade<=0 || length<.015) return;
  const axis = span.map(v => v/length);
  const right = normalized(cross(Math.abs(axis[1])>.91 ? [1,0,0] : [0,1,0],axis));
  const up = cross(axis,right);
  const envelope = colorScale(color,fade*.84);
  const core = colorScale(color.map(v => lerp(v,1,.78)),fade);
  drawBeam(mesh,start,end,core,.105*fade);
  const pieces = clamp(Math.ceil(length/.92),10,26);
  const width = .033*fade;
  for (const side of enemy ? [1] : [1,-1]) {
    const at = i => {
      const t = i/pieces, angle = t*Math.min(length*2.46,17)+side*Math.PI*.5-time*29;
      const radius = (.052+.23*Math.sin(t*Math.PI))*fade;
      return start.map((v,j) => v+span[j]*t+radius*(right[j]*Math.cos(angle)+up[j]*Math.sin(angle)));
    };
    let a = at(0);
    for (let i=1;i<=pieces;i++) {
      const b = at(i);
      for (const basis of [right,up]) {
        mesh.quad(a.map((v,j) => v-basis[j]*width),a.map((v,j) => v+basis[j]*width),
          b.map((v,j) => v+basis[j]*width),b.map((v,j) => v-basis[j]*width),envelope,MATERIAL.glow);
      }
      a = b;
    }
  }
}
