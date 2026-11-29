"use strict";

const WORLD = 220;
const VERTEX_SIZE = 13;
const MATERIAL = Object.freeze({stone: 0, earth: 1, metal: 2, rubber: 3, water: 4, lava: 5, glow: 6, shadow: 7, pavement: 8, armor: 9, solar: 10, beacon: 11, paint: 12, crate: 13});
const FRIENDLY_LIGHT = [.40, .87, 1];
const HOSTILE_LIGHT = [1, .085, .14];
const TAU = Math.PI * 2;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const lerp = (a, b, amount) => a + (b - a) * amount;
const angleDelta = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const forward = angle => [Math.sin(angle), Math.cos(angle)];
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const near = (a, b, range) => distance(a, b) < range;

function mistAmount(range, eyeHeight, surfaceHeight, [air,ground,ceiling]) {
  const height = Math.max(0,(eyeHeight+surfaceHeight)*.5);
  const distance = Math.max(0,range-10);
  const density = air+ground*Math.exp(-height/ceiling);
  const distant = clamp((range-44)/94,0,1);
  return 1-Math.exp(-distance*density)*(1-.65*distant*distant*(3-2*distant));
}

function randomFrom(seed) {
  return () => {
    seed = (1664525 * seed + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function colorScale(color, shade) {
  return color.map(v => v * shade);
}

function cross([ax, ay, az], [bx, by, bz]) {
  return [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
}

function sub(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function normalized(v) {
  const length = Math.hypot(...v) || 1;
  return v.map(channel => channel / length);
}

class Mesh {
  constructor(capacity = 8192) {
    this.data = new Float32Array(capacity);
    this.length = 0;
  }

  get vertices() {
    return this.data.subarray(0, this.length);
  }

  clear() {
    this.length = 0;
  }

  reserve(next) {
    if (next <= this.data.length) return;
    const data = new Float32Array(Math.max(next,this.data.length*2));
    data.set(this.data);
    this.data = data;
  }

  append(vertices) {
    this.reserve(this.length+vertices.length);
    this.data.set(vertices,this.length);
    this.length += vertices.length;
  }

  vertex(i, point, color, nx, ny, nz, material) {
    const data = this.data;
    data[i] = point[0];
    data[i + 1] = point[1];
    data[i + 2] = point[2];
    data[i + 3] = color[0];
    data[i + 4] = color[1];
    data[i + 5] = color[2];
    data[i + 6] = nx;
    data[i + 7] = ny;
    data[i + 8] = nz;
    data[i + 9] = material;
    data[i + 10] = point[0];
    data[i + 11] = point[1];
    data[i + 12] = point[2];
  }

  triangle(a, b, c, color, material = MATERIAL.stone, normals) {
    const i = this.length;
    const next = i + VERTEX_SIZE * 3;
    this.reserve(next);
    this.length = next;
    if (normals) {
      const [n, m, o] = normals;
      this.vertex(i, a, color, n[0], n[1], n[2], material);
      this.vertex(i + VERTEX_SIZE, b, color, m[0], m[1], m[2], material);
      this.vertex(i + VERTEX_SIZE * 2, c, color, o[0], o[1], o[2], material);
      return;
    }
    const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
    const cx = c[0] - a[0], cy = c[1] - a[1], cz = c[2] - a[2];
    const x = by * cz - bz * cy, y = bz * cx - bx * cz, z = bx * cy - by * cx;
    const inv = 1 / (Math.sqrt(x*x + y*y + z*z) || 1);
    const nx = x * inv, ny = y * inv, nz = z * inv;
    this.vertex(i, a, color, nx, ny, nz, material);
    this.vertex(i + VERTEX_SIZE, b, color, nx, ny, nz, material);
    this.vertex(i + VERTEX_SIZE * 2, c, color, nx, ny, nz, material);
  }

  quad(a, b, c, d, color, material, normals) {
    this.triangle(a, b, c, color, material, normals && [normals[0], normals[1], normals[2]]);
    this.triangle(a, c, d, color, material, normals && [normals[0], normals[2], normals[3]]);
  }

  block(x, y, z, width, height, length, color, angle = 0, taper = 1, material = MATERIAL.stone) {
    const cs = Math.cos(angle), sn = Math.sin(angle);
    const point = (mx, my, mz) => [x + mx * cs + mz * sn, y + my, z - mx * sn + mz * cs];
    const w = width / 2, l = length / 2;
    const a = point(-w, 0, -l), b = point(w, 0, -l), c = point(w, 0, l), d = point(-w, 0, l);
    const e = point(-w * taper, height, -l * taper), f = point(w * taper, height, -l * taper);
    const g = point(w * taper, height, l * taper), h = point(-w * taper, height, l * taper);
    this.quad(b, a, e, f, color, material);
    this.quad(c, b, f, g, color, material);
    this.quad(d, c, g, h, color, material);
    this.quad(a, d, h, e, color, material);
    this.quad(h, g, f, e, color, material);
    this.quad(a, b, c, d, color, material);
  }

  chamferedBlock(x,y,z,width,height,length,color,angle,bevel,taper = 1,material = MATERIAL.armor) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const w = width*.5, l = length*.5, b = Math.min(bevel,w*.8,l*.8);
    const corners = [[-w+b,-l],[-w,-l+b],[-w,l-b],[-w+b,l],
      [w-b,l],[w,l-b],[w,-l+b],[w-b,-l]];
    const ring = (height, scale) => corners.map(([u,v]) =>
      [x+(u*cos+v*sin)*scale,y+height,z+(-u*sin+v*cos)*scale]);
    const lower = ring(0,1), shoulder = ring(height*.73,lerp(1,taper,.36)), top = ring(height,taper);
    const edge = colorScale(color,1.12);
    for (let i=0;i<corners.length;i++) {
      const j = (i+1)%corners.length;
      this.quad(lower[i],lower[j],shoulder[j],shoulder[i],color,material);
      this.quad(shoulder[i],shoulder[j],top[j],top[i],edge,material);
    }
    for (let i=1;i<corners.length-1;i++) {
      this.triangle(top[0],top[i],top[i+1],color,material);
      this.triangle(lower[0],lower[i+1],lower[i],color,material);
    }
  }

  localSurface(start,origin,axisX,axisY,axisZ) {
    for (let i=start;i<this.length;i+=VERTEX_SIZE) {
      const x = this.data[i]-origin[0], y = this.data[i+1]-origin[1], z = this.data[i+2]-origin[2];
      this.data[i+10] = x*axisX[0]+y*axisX[1]+z*axisX[2];
      this.data[i+11] = x*axisY[0]+y*axisY[1]+z*axisY[2];
      this.data[i+12] = x*axisZ[0]+y*axisZ[1]+z*axisZ[2];
    }
  }

  cylinder(a, b, radius, endRadius, color, material = MATERIAL.metal, sides = 12, caps = true) {
    const axis = normalized(sub(b, a));
    const u = normalized(cross(axis, Math.abs(axis[1]) > .9 ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(axis, u);
    const circle = Array.from({length: sides}, (_, i) => {
      const angle = i / sides * TAU;
      const normal = u.map((n, j) => n * Math.cos(angle) + v[j] * Math.sin(angle));
      return [a.map((n, j) => n + radius * normal[j]), b.map((n, j) => n + endRadius * normal[j]), normal];
    });
    for (let i = 0; i < sides; i++) {
      const [p, q, n] = circle[i], [r, s, m] = circle[(i + 1) % sides];
      this.quad(p, r, s, q, color, material, [n, m, m, n]);
      if (caps) {
        this.triangle(a, r, p, color, material);
        this.triangle(b, q, s, color, material);
      }
    }
  }

  crystal(x, y, z, size, height, color, angle = 0, material = MATERIAL.stone) {
    const corners = Array.from({length: 4}, (_, i) => {
      const a = angle + i * TAU / 4;
      return [x + Math.sin(a) * size, y + height * .34, z + Math.cos(a) * size];
    });
    for (let i = 0; i < 4; i++) {
      const next = corners[(i + 1) % 4];
      this.triangle(corners[i], next, [x, y + height, z], color, material);
      this.triangle(next, corners[i], [x, y, z], color, material);
    }
  }
}

function drawShadow(mesh,x,z,rx,rz,angle,color,surface) {
  const point = (a,scale) => {
    const u = Math.cos(a)*rx*scale, v = Math.sin(a)*rz*scale;
    const px = x+u*Math.cos(angle)+v*Math.sin(angle), pz = z-u*Math.sin(angle)+v*Math.cos(angle);
    return [px,surface.heightAt(px,pz)+.025,pz];
  };
  const center = [x,surface.heightAt(x,z)+.025,z];
  const soft = colorScale(color,.70), deep = colorScale(color,.39);
  for (let i=0;i<10;i++) {
    const a = i*TAU/10, b = (i+1)*TAU/10;
    const u = point(a,.65), v = point(b,.65);
    mesh.triangle(center,u,v,deep,MATERIAL.shadow);
    mesh.quad(u,point(a,1),point(b,1),v,soft,MATERIAL.shadow);
  }
}

const GUN_LENGTH = 2.31;

const JUMP_PREPARE = .19;
const JUMP_LAND = .32;
const JUMP_LAUNCH = 7.7;
const JUMP_GRAVITY = 18.5;

function smoothMotion(p) {
  const f = clamp(p,0,1);
  return f*f*(3-2*f);
}

function trackPitch(tank) {
  const jump = tank.jump;
  if (!jump) return 0;
  if (jump.stage === "prepare") {
    const p = jump.time/JUMP_PREPARE;
    return p < .45 ? -.14*smoothMotion(p/.45) : lerp(-.14,.5,smoothMotion((p-.45)/.55));
  }
  if (jump.stage === "air") {
    const p = jump.time/(2*JUMP_LAUNCH/JUMP_GRAVITY);
    return p < .34 ? lerp(.5,-.19,smoothMotion(p/.34)) : lerp(-.19,.28,smoothMotion((p-.64)/.36));
  }
  if (jump.stage === "land") {
    const p = jump.time/JUMP_LAND;
    return p < .47 ? lerp(.28,-.11,smoothMotion(p/.47)) : lerp(-.11,0,smoothMotion((p-.47)/.53));
  }
  return 0;
}

function jumpChassis(tank) {
  const jump = tank.jump;
  if (!jump || tank.hover) return 0;
  if (jump.stage === "prepare") {
    const p = jump.time/JUMP_PREPARE;
    return -.105 * Math.sin(Math.PI*p);
  }
  if (jump.stage === "land") return -.12 * Math.sin(Math.PI*smoothMotion(jump.time/JUMP_LAND));
  return jump.height;
}

function tankRideHeight(tank,time) {
  return (tank.groundY ?? 0)+(tank.hover ? .67+Math.sin(time*10)*.09 : .012+jumpChassis(tank));
}

function tankBasis(tank) {
  const [sy,cy] = forward(tank.angle);
  const p = tank.groundPitch ?? 0, r = tank.groundRoll ?? 0;
  const sp=Math.sin(p), cp=Math.cos(p), sr=Math.sin(r), cr=Math.cos(r);
  return [[cy*cr,sr,-sy*cr],
    [sy*sp-cy*cp*sr,cp*cr,cy*sp+sy*cp*sr],
    [sy*cp+cy*sp*sr,-sp*cr,cy*cp-sy*sp*sr]];
}

function gunPivot(tank,time) {
  const up = tankBasis(tank)[1];
  return [tank.x+up[0]*.87,tankRideHeight(tank,time)+.55+up[1]*.87,tank.z+up[2]*.87];
}

function followSlope(mesh,start,tank,height) {
  if (Math.abs(tank.groundPitch ?? 0)+Math.abs(tank.groundRoll ?? 0)<.0001) return;
  const {data,length} = mesh;
  const [right,up,front] = tankBasis(tank);
  const [sy,cy] = forward(tank.angle);
  const rotate = (j,x,y,z,ox,oy,oz) => {
    const a=x*cy-z*sy, b=x*sy+z*cy;
    data[j]=ox+right[0]*a+up[0]*y+front[0]*b;
    data[j+1]=oy+right[1]*a+up[1]*y+front[1]*b;
    data[j+2]=oz+right[2]*a+up[2]*y+front[2]*b;
  };
  for (let i=start;i<length;i+=VERTEX_SIZE) {
    rotate(i,data[i]-tank.x,data[i+1]-height,data[i+2]-tank.z,tank.x,height,tank.z);
    rotate(i+6,data[i+6],data[i+7],data[i+8],0,0,0);
  }
}

function gunDirection(tank) {
  const elevation = tank.elevation ?? 0;
  const [x,z] = forward(tank.aim);
  return [x*Math.cos(elevation),Math.sin(elevation),z*Math.cos(elevation)];
}

function rotateTrackVertices(mesh, start, x, y, z, pitch, yaw = 0, pivot = 0) {
  const {data,length} = mesh;
  const sp = Math.sin(pitch), cp = Math.cos(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
  for (let i=start;i<length;i+=VERTEX_SIZE) {
    const px = data[i], py = data[i+1]-pivot, pz = data[i+2];
    const fore = py*sp+pz*cp;
    data[i] = x + px*cy + fore*sy;
    data[i+1] = y + pivot + py*cp-pz*sp;
    data[i+2] = z - px*sy + fore*cy;
    const nx = data[i+6], ny = data[i+7], nz = data[i+8];
    const normalFore = ny*sp+nz*cp;
    data[i+6] = nx*cy+normalFore*sy;
    data[i+7] = ny*cp-nz*sp;
    data[i+8] = -nx*sy+normalFore*cy;
  }
}

const TRACK_AXLE = .53;
const TRACK_RADIUS = .261;
const TRACK_HEIGHT = .31;
const TRACK_STRAIGHT = TRACK_AXLE*2;
const TRACK_ARC = Math.PI*TRACK_RADIUS;
const TRACK_PATH = 2*(TRACK_STRAIGHT+TRACK_ARC);

function beltLink(distance) {
  let step = ((distance%TRACK_PATH)+TRACK_PATH)%TRACK_PATH;
  if (step < TRACK_STRAIGHT) return [TRACK_HEIGHT+TRACK_RADIUS,step-TRACK_AXLE,0];
  step -= TRACK_STRAIGHT;
  if (step < TRACK_ARC) {
    const a = step/TRACK_RADIUS;
    return [TRACK_HEIGHT+TRACK_RADIUS*Math.cos(a),TRACK_AXLE+TRACK_RADIUS*Math.sin(a),a];
  }
  step -= TRACK_ARC;
  if (step < TRACK_STRAIGHT) return [TRACK_HEIGHT-TRACK_RADIUS,TRACK_AXLE-step,Math.PI];
  const a = (step-TRACK_STRAIGHT)/TRACK_RADIUS;
  return [TRACK_HEIGHT-TRACK_RADIUS*Math.cos(a),-TRACK_AXLE-TRACK_RADIUS*Math.sin(a),Math.PI+a];
}

function drawTrackSection(mesh,tank,origin,side,end,detail,armor,steel,dark,tint) {
  const start = mesh.length;
  const pitch = trackPitch(tank)*end;
  const metal = MATERIAL.armor, rubber = MATERIAL.rubber;
  const block = (x,y,z,w,h,d,color,material = metal) => mesh.block(x,y,z,w,h,d,color,0,1,material);
  block(0,.065,0,.735,.49,TRACK_STRAIGHT,dark,rubber);
  for (const axle of [-TRACK_AXLE,TRACK_AXLE]) {
    const a = [-.366,TRACK_HEIGHT,axle], b = [.366,TRACK_HEIGHT,axle];
    mesh.cylinder(a,b,.245,.245,dark,rubber,detail ? 12 : 8);
    if (detail) {
      const tip = [.402*side,TRACK_HEIGHT,axle];
      mesh.cylinder([.366*side,TRACK_HEIGHT,axle],tip,.16,.159,armor,metal,10);
      mesh.cylinder(tip,[.427*side,TRACK_HEIGHT,axle],.073,.053,steel,metal,8);
      for (let i=0;i<4;i++) {
        const pin = i*TAU/4+.45;
        block(.407*side,TRACK_HEIGHT-.023+Math.sin(pin)*.109,axle+Math.cos(pin)*.109,
          .031,.046,.044,steel);
      }
    }
  }
  if (detail) {
    const travel = tank.track ?? 0;
    for (let i=0;i<20;i++) {
      const [height,z,angle] = beltLink(i*TRACK_PATH/20+travel);
      const link = mesh.length;
      block(0,-.033,0,.81,.066,.119,i%4 === 0 ? armor : steel,rubber);
      block(0,-.047,0,.62,.019,.042,colorScale(steel,1.27));
      rotateTrackVertices(mesh,link,0,height,z,angle);
    }
    mesh.cylinder([.365*side,.30,0],[.41*side,.30,0],.155,.152,armor,metal,10);
  } else {
    block(0,.043,0,.79,.074,TRACK_STRAIGHT,steel,rubber);
    block(0,.535,0,.79,.073,TRACK_STRAIGHT,steel,rubber);
  }
  mesh.block(0,.612,0,.80,.15,1.63,armor,0,.9,metal);
  block(.406*side,.633,0,.055,.08,1.28,steel);
  block(.44*side,.672,end*.14,.030,.037,detail ? .86 : .95,tint,MATERIAL.glow);
  // The capsule tilts about its axle. Raise the section only enough to keep its belt clear of the ground.
  const lowest = TRACK_HEIGHT-TRACK_RADIUS-.043-TRACK_AXLE*Math.abs(Math.sin(pitch));
  const correction = Math.max(0,(tank.groundY ?? 0)-origin[1]-lowest);
  rotateTrackVertices(mesh,start,origin[0],origin[1]+correction,origin[2],pitch,tank.angle,TRACK_HEIGHT);
}

function drawTank(mesh, tank, time, player = false, lod = 0, sections) {
  const detail = lod === 0;
  const sides = [16,10,6][lod];
  const start = mesh.length;
  let sectionStart = start;
  const finishSection = (chance = 1, fracture = false) => {
    if (sections && sectionStart < mesh.length && (chance === 1 || sections.random() < chance)) {
      sections.ranges.push({start:sectionStart,end:mesh.length,fracture});
      sectionStart = mesh.length;
    }
  };
  const {angle,aim,profile,hover} = tank;
  const hull = player ? [.28,.326,.39] : profile?.paint ?? [.33,.257,.29];
  const armor = player ? [.42,.47,.54] : colorScale(hull,1.28);
  const steel = [.17,.207,.25], dark = [.093,.113,.145];
  const tint = player ? FRIENDLY_LIGHT : profile && profile.weapon !== 0 ? WEAPONS[profile.weapon].color : HOSTILE_LIGHT;
  const y = tankRideHeight(tank,time);
  const sn = Math.sin(angle), cs = Math.cos(angle);
  const origin = [tank.x,y,tank.z];
  const vertical = [0,1,0];
  const point = (u, h, v) => [tank.x + u * cs + v * sn, y + h, tank.z - u * sn + v * cs];
  const part = (u, v, h, w, ht, l, color, taper = 1, material = MATERIAL.armor) => {
    mesh.block(...point(u, h, v), w, ht, l, color, angle, taper, material);
  };

  for (const side of [-1, 1]) {
    const x = 1.17 * side;
    if (hover) {
      part(x, 0, -.03, .89, .62, 3.75, steel, .88);
      part(x, -.06, -.07, .73, .13, 3.38,colorScale(tint,.82),.9, MATERIAL.glow);
      finishSection(.82);
      for (const z of lod === 2 ? [] : [-1.2, 1.2]) {
        mesh.cylinder(point(x, -.09, z), point(x, .28, z), .29, .37, steel,MATERIAL.armor,sides);
        mesh.cylinder(point(x, -.12, z), point(x, -.09, z), .23, .23, tint,MATERIAL.glow,sides);
        finishSection(.68);
      }
      part(x, 0, .67, .76, .19, 3.58, armor, .97);
      part(1.54 * side, -.34, .49, .10, .30, 2.52, hull, .84);
      part(1.545 * side, -.41, .735, .041, .039, 1.76, colorScale(tint,.88), 1, MATERIAL.glow);
    } else if (lod === 2) {
      part(x,0,.04,.78,.55,3.57,dark,.93,MATERIAL.rubber);
      part(x,0,.57,.83,.16,3.61,armor,.91);
      part(side*1.54,0,.68,.06,.043,1.8,tint,1,MATERIAL.glow);
    } else {
      for (const end of [-1,1]) {
        drawTrackSection(mesh,tank,point(side*1.21,0,end*.99),side,end,detail,armor,steel,dark,tint);
        finishSection(end < 0 ? .80 : .69);
      }
      part(side*1.19,0,.341,.59,.17,.27,steel,.88);
      if (detail) {
        mesh.cylinder(point(side*1.24,.63,-.145),point(side*1.42,.32,.06),.062,.053,armor, MATERIAL.metal,8);
      }
    }
    part(1.20 * side, -1.773, .771, .52, .045, .059, tint, 1, MATERIAL.glow);
    part(.91 * side, 1.60, .86, .31, .14, .19, steel);
    part(.91 * side, 1.695, .897, .20, .063, .035, tint, 1, MATERIAL.glow);
    part(.99 * side, -1.725, .68, .28, .15, .17, dark);
    part(.99 * side, -1.82, .724, .19, .062, .042, tint, 1, MATERIAL.glow);
    finishSection();
  }
  if (lod < 2) mesh.chamferedBlock(...point(0,.245,0),2.53,.64,3.57,hull,angle,.33,.81);
  else part(0,0,.245,2.53,.64,3.57,hull,.81);
  finishSection(1,true);
  part(0, .85, .83, 1.95, .10, 1.38, armor, .92);
  finishSection(.83);
  part(0, -1.26, .83, 1.53, .15, .92, steel, .92);
  if (detail) {
    part(0,-1.20,.969,1.39,.018,.74,dark);
    for (let i=0;i<7;i++) part(0,-1.51+i*.102,.985,1.29,.037,.032,steel);
    part(0,-.81,.974,1.43,.042,.063,armor);
    for (const side of [-1,1]) {
      const u = side*.44;
      part(u,1.11,.929,.62,.082,.71,colorScale(hull,.74),.91);
      for (let row=0;row<4;row++) part(u,.87+row*.14,1.01,.47,.014,.023,armor,.91);
      for (const z of [.87,1.38]) {
        mesh.cylinder(point(side*.62,1.005,z),point(side*.62,1.032,z),.033,.027,steel,MATERIAL.armor,6);
      }
      part(side*.92,1.06,.83,.16,.027,.74,colorScale(tint,.61));
      const storageX = side*.91;
      mesh.chamferedBlock(...point(storageX,.84,-1.31),.31,.18,.67,colorScale(hull,.79),angle,.068,.90);
      for (const z of [-1.51,-1.13]) part(storageX,z,1.013,.29,.029,.056,armor,.94);
      part(side*.89,-1.71,.38,.26,.15,.24,steel,.83);
      mesh.cylinder(point(side*.96,.50,-1.87),point(side*.81,.50,-1.87),.042,.042,armor,MATERIAL.armor,8);
      part(side*.93,-.63,.86,.24,.16,.33,armor,.84);
      part(side*.93,-.47,.918,.15,.057,.024,steel);
    }
    mesh.cylinder(point(.80, .91, -1.02), point(.86, 2.47, -1.14), .033, .014, steel, MATERIAL.metal, 6);
  }
  mesh.localSurface(start,origin,[cs,0,-sn],vertical,[sn,0,cs]);
  finishSection();
  const turretStart = mesh.length;
  const cos = Math.cos(aim), sin = Math.sin(aim);
  const turret = (x, h, z) => [tank.x + x*cos + z*sin,y+h,tank.z-x*sin+z*cos];
  const top = (x, h, z, w, ht, l, color, taper = 1) =>
    mesh.block(...turret(x, h, z), w, ht, l, color, aim, taper, MATERIAL.armor);
  mesh.cylinder(turret(0, .91, 0), turret(0, 1.04, 0), .77, .72, steel,MATERIAL.armor,sides);
  finishSection();
  if (lod < 2) mesh.chamferedBlock(...turret(0,1.01,.03),1.77,.59,1.69,armor,aim,.28,.76);
  else top(0,1.01,.03,1.77,.59,1.69,armor,.76);
  finishSection(1,true);
  top(0, 1.19, .79, .82, .36, .32, hull, .86);
  top(.42, 1.35, -.59, .45, .28, .51, hull, .8);
  mesh.block(...turret(0, 1.33, -.836), .76, .035, .056, tint, aim, 1, MATERIAL.glow);
  mesh.cylinder(turret(-.25, 1.58, -.34), turret(-.25, 1.665, -.34), .32, .29, steel,MATERIAL.armor,sides);
  finishSection(.73);
  if (detail) {
    top(.35,1.58,-.08,.29,.16,.39,steel,.86);
    mesh.block(...turret(.35,1.63,.111),.16,.055,.030,colorScale(tint,.71),aim,1,MATERIAL.glow);
    for (const side of [-1,1]) {
      for (let i=0;i<3;i++) top(side*.76,1.27,.42-i*.29,.20,.15,.21,hull,.72);
      top(side*.47,1.54,.40,.23,.086,.16,steel,.82);
    }
    mesh.cylinder(turret(-.25,1.665,-.34),turret(-.25,1.691,-.34),.251,.226,armor,MATERIAL.armor,12);
    top(-.27,1.683,-.36,.23,.041,.074,dark,.83);
    top(0,1.41,-.839,.70,.06,.036,steel,.78);
  }
  if (profile) {
    const module = profile.model;
    if (module === "sensor") {
      top(.36,1.60,-.37,.28,.42,.29,steel,.8);
      mesh.cylinder(turret(.36,1.99,-.37),turret(.36,2.14,-.22),.12,.32,armor,MATERIAL.armor,sides);
    } else if (module === "shield") {
      top(0,1.10,.76,1.78,.43,.27,armor,.83);
      top(0,1.19,1.02,1.14,.21,.12,steel,.86);
    } else if (module === "twin") {
      for (const side of [-1,1]) {
        top(side*.50,1.37,.53,.30,.35,.86,steel,.8);
        mesh.cylinder(turret(side*.51,1.55,.81),turret(side*.51,1.55,1.21),.105,.089,armor,MATERIAL.armor,sides);
      }
    } else if (module === "coil") {
      const shape = profile.hover ? .35 : .27;
      mesh.cylinder(turret(0,1.57,-.07),turret(0,1.89,-.07),shape,shape*.66,steel,MATERIAL.armor,sides);
      mesh.cylinder(turret(0,1.88,-.07),turret(0,1.93,-.07),shape*.62,shape*.56,tint,MATERIAL.glow,sides);
    } else if (module === "pods") {
      for (const side of [-1,1]) {
        const x = side*.79;
        top(x,1.24,-.16,.44,.41,1.12,armor,.78);
        mesh.cylinder(turret(x,1.56,.22),turret(x,1.67,.39),.16,.12,tint,MATERIAL.glow,sides);
      }
    }
  }
  mesh.localSurface(turretStart,origin,[cos,0,-sin],vertical,[sin,0,cos]);
  followSlope(mesh,start,tank,y+.55);
  finishSection();
  const base = gunPivot(tank,time);
  const dir = gunDirection(tank);
  const kick = Math.max(0, 1 - (time - (tank.lastShot ?? -1)) * 12) * .19;
  const barrel = length => base.map((v,i) => v + dir[i]*(length-kick));
  const gunStart = mesh.length;
  const metal = MATERIAL.armor;
  mesh.cylinder(barrel(.58),barrel(2.13),.152,.112,armor,metal,sides);
  finishSection(.74);
  if (lod < 2) {
    mesh.cylinder(barrel(1.24),barrel(1.67),.181,.157,steel,metal,sides);
    mesh.cylinder(barrel(1.22),barrel(1.27),.188,.188,armor,metal,sides,false);
  }
  mesh.cylinder(barrel(2.07),barrel(GUN_LENGTH-.064),.16,.176,steel,metal,sides);
  mesh.cylinder(barrel(GUN_LENGTH-.067),barrel(GUN_LENGTH),.179,.162,armor,metal,sides,false);
  mesh.cylinder(barrel(GUN_LENGTH+.002),barrel(GUN_LENGTH+.003),.104,.104,dark,MATERIAL.rubber,sides);
  const gunRight = [cos,0,-sin];
  mesh.localSurface(gunStart,barrel(0),gunRight,cross(dir,gunRight),dir);
  finishSection();
}

function drawTarget(mesh, target, time, lod = 0) {
  const {x,z,hp,maxHp,core,type = 0,groundY = 0} = target;
  const m = MATERIAL.metal;
  const gray = [.34, .35, .34], steel = [.21, .24, .24], dark = [.12, .16, .16];
  const orange = [.96, .44 + .095 * Math.sin(time * 5), .12];
  const block = (ox, y, oz, w, h, d, color, taper = 1, material = m) =>
    mesh.block(x+ox,groundY+y,z+oz,w,h,d,color,0,taper,material);
  const pipe = (a, b, start, end, color, sides = 10) =>
    mesh.cylinder([x+a[0],groundY+a[1],z+a[2]],[x+b[0],groundY+b[1],z+b[2]],start,end,color,m,lod === 0 ? sides : Math.max(5,Math.round(sides*(lod === 1 ? .73 : .48))));

  block(0, 0, 0, 4.5, .27, 4.5, gray, .94, MATERIAL.stone);
  if (hp <= 0) {
    block(-.4, .28, .6, 2.67, .37, 1.62, [.13, .127, .12], .7);
    pipe([-.5,.28,0], [.73,.36,-.94], .48, .23, [.15,.142,.13]);
    return;
  }
  const height = core ? 5.55 : type === 0 ? 4.0 : 3.3;

  if (type === 0) {
    block(0, .27, -.12, 2.04, 1.2, 1.65, steel, .96);
    block(0, .27, .72, 1.25, .88, .46, gray);
    block(0, .95, .998, .88, .061, .042, orange, 1, MATERIAL.glow);
    for (const side of [-1,1]) {
      pipe([1.04*side,.48,0], [.23*side,3.68,0], .104, .052, dark, 7);
      if (lod < 2) pipe([.87*side,1.06,0], [-.41*side,2.66,0], .062, .05, gray, 7);
    }
    pipe([0,1.2,0], [0,4.53,0], .17, .075, steel, 9);
    pipe([0,3.70,0], [.05,4.20,.25], .22, .76, gray, 16);
    if (lod === 0) {
      for (const side of [-1,1]) {
        block(side*.91,.45,-.42,.32,.78,.61,gray,.86);
        for (let i=0;i<4;i++) block(side*.91,.58+i*.14,-.745,.24,.035,.04,dark);
      }
    }
    pipe([.05,4.20,.25], [.067,4.48,.39], .073, .043, dark, 8);
  } else {
    const heightBody = core ? 4.53 : 2.89;
    const radius = core ? 1.46 : .84;
    pipe([0,.28,0], [0,.60,0], radius + .16, radius + .09, steel, 16);
    pipe([0,.58,0], [0,heightBody,0], radius, radius*.91, gray, 16);
    pipe([0,heightBody,0], [0,heightBody+.52,0], radius*.91, radius*.64, steel, 16);
    for (const side of [-1,1]) {
      const offset = side*(radius + .22);
      pipe([offset,.35,0], [offset,heightBody*.84,0], .17, .17, steel);
      pipe([offset,heightBody*.84,0], [side*radius*.65,heightBody*.84,0], .17, .17, steel);
      block(offset,.26,.77,.32,.76,.48,dark,.92);
    }
    if (lod === 0) {
      for (const y of [1.0,heightBody-.36]) {
        pipe([0,y,0],[0,y+.072,0],radius*(1.057-.09*y/heightBody),radius*(1.057-.09*y/heightBody),steel,16);
      }
      for (const side of [-1,1]) {
        block(side*radius*.54,.5,radius*.82,.17,heightBody*.74,.13,steel,.89);
        for (const y of [heightBody*.44,heightBody*.76]) {
          pipe([side*(radius+.22),y-.058,0],[side*(radius+.22),y+.058,0],.226,.226,gray,10);
        }
      }
      const lid = heightBody+.52;
      pipe([0,lid,0],[0,lid+.07,0],radius*.44,radius*.43,gray,14);
      block(0,lid+.065,0,radius*.57,.063,radius*.18,dark,.8);
    }
    for (let i = 0; i < 4; i++) {
      block(0,.72+i*.32,radius*.94,core ? 1.10 : .74,.075,.12,orange,1,MATERIAL.glow);
    }
    block(0,.30,-radius*.91,core ? 1.54 : 1.05,.81,.69,steel,.9);
  }
  const marker = height + .99 + Math.sin(time * 3.4) * .12;
  mesh.crystal(x,groundY+marker,z, .33 + (hp / maxHp)*.12, .91, [1,.73,.27], time*1.16,MATERIAL.beacon);
}

function drawSupplyCrate(mesh, pack, time, detail) {
  const start = mesh.length;
  const {x,z,groundY = 0} = pack;
  const seed = Math.sin(x*17.27+z*55.33)*43758.54;
  const angle = (seed-Math.floor(seed))*.64-.32;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const wood = [.43,.34,.22], lid = [.52,.42,.28], steel = [.21,.28,.245], olive = [.36,.44,.31];
  const dark = [.096,.112,.098], green = [.31,.94,.51];
  const box = (u,y,v,w,h,d,color,material = MATERIAL.metal) =>
    mesh.block(x+cos*u+sin*v,groundY+y,z-sin*u+cos*v,w,h,d,color,angle,1,material);

  box(0,.07,0,1.26,.63,1.03,wood,MATERIAL.crate);
  box(0,.66,0,1.29,.067,1.065,dark);
  box(0,.724,0,1.33,.105,1.11,lid,MATERIAL.crate);

  for (const side of [-1,1]) {
    box(side*.46,.015,0,.164,.091,1.10,steel);
    box(side*.43,.811,0,.13,.055,1.11,olive);
    for (const face of [-1,1]) {
      box(side*.555,.093,face*.492,.15,.638,.094,steel);
      if (detail) {
        box(side*.607,.093,face*.453,.082,.646,.17,olive);
        box(side*.550,.659,face*.515,.157,.096,.075,olive);
        box(side*.366,.579,face*.533,.119,.136,.058,steel);
        box(side*.366,.633,face*.562,.077,.066,.026,[.58,.61,.49]);
      }
    }
    if (detail) {
      for (const [row,shade] of [[.16,.92],[.34,1.05],[.52,.97]]) {
        box(0,row,side*.519,1.05,.16,.016,colorScale(wood,shade),MATERIAL.crate);
        box(side*.635,row,0,.017,.16,.86,colorScale(wood,shade),MATERIAL.crate);
      }
      box(side*.651,.466,0,.041,.084,.34,dark);
      box(side*.676,.494,0,.045,.047,.26,olive);
    }
  }
  box(0,.345,.539,.274,.185,.022,dark);
  box(0,.372,.552,.132,.123,.012,olive);
  box(0,.40,.561,.103,.023,.012,green);
  box(0,.367,.561,.024,.089,.012,green);

  const signal = colorScale(green,.76+.16*Math.sin(time*2.5+x));
  box(0,.818,0,.32,.031,.112,steel);
  box(0,.849,0,.236,.017,.064,signal,MATERIAL.glow);
  mesh.localSurface(start,[x,groundY,z],[cos,0,-sin],[0,1,0],[sin,0,cos]);
}

function drawExit(mesh, exit, time) {
  const {x,z,groundY = 0} = exit;
  mesh.block(x,groundY,z, 9, .22, 9, [.14, .29, .25]);
  const green = [.39, .97, .61];
  for (const dx of [-4.3, 4.3]) {
    mesh.block(x + dx, groundY+.23, z, .24, .08, 8.8, green, 0, 1, MATERIAL.glow);
    for (const dz of [-4.3, 4.3]) mesh.block(x + dx, groundY+.25, z + dz, .55, 1.3, .55, green);
  }
  for (const dz of [-4.3, 4.3]) mesh.block(x, groundY+.23, z + dz, 8.8, .08, .24, green, 0, 1, MATERIAL.glow);
  mesh.crystal(x,groundY+3.6 + Math.sin(time * 4) * .3, z, .75, 1.8, green,time*2,MATERIAL.beacon);
}

function dot(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function paintSky(canvas, mission) {
  const sun = mission.hazard && !mission.lava ? "#d3efee" : "#ffe2a3";
  const horizon = `rgb(${mission.fog.map(v => Math.round(v*255)).join(",")})`;
  canvas.style.background = `radial-gradient(circle at 76% 26%, ${sun} 0 2.4%, transparent 2.65%),
    radial-gradient(ellipse at 76% 26%, ${sun}40, transparent 33%),
    linear-gradient(180deg, ${mission.sky[0]}, ${horizon} 59%, ${horizon})`;
}

class Camera {
  constructor(canvas) {
    this.canvas = canvas;
  }

  setTerrain(terrain) {
    this.ballisticSolids = terrain.ballisticSolids;
    this.solidIndex = indexSolids(this.ballisticSolids);
    this.cover = terrain.markers;
    this.destructibles = terrain.destructibles ?? [];
    this.surface = terrain.surface;
  }

  drawDestructibles(mesh) {
    if (!this.destructibles.length) return;
    const planes = cameraPlanes(this,215);
    for (const prop of this.destructibles) {
      if (prop.hp <= 0) continue;
      const shadowCaster = this.hasShadows && terrainDistanceSquared(prop,this.eye) < 80**2;
      if (shadowCaster || boundsInPlanes(prop,planes)) mesh.append(prop.vertices);
    }
  }

  camera(player, angle, cockpit, pitch = cockpit ? .086 : .256, obstructed, jumpLift = (player.groundY ?? 0)+jumpChassis(player)) {
    const {canvas} = this;
    const [x, z] = forward(angle);
    const height = (player.hover ? .54 : 0) + jumpLift;
    this.right = [z, 0, -x];
    this.up = [x * Math.sin(pitch), Math.cos(pitch), z * Math.sin(pitch)];
    this.front = [x * Math.cos(pitch), -Math.sin(pitch), z * Math.cos(pitch)];
    if (cockpit) {
      this.eye = [player.x + x * .34, 2.17 + height, player.z + z * .34];
    } else {
      const pivot = [player.x, 2.17 + height, player.z];
      let boom = this.front[1] > 0 ? Math.min(8.6,(pivot[1]-.52)/this.front[1]) : 8.6;
      if (obstructed) {
        for (let length = 1.5; length <= boom; length += .4) {
          const point = pivot.map((v,i) => v-this.front[i]*length);
          if ((this.surface && point[1] < this.surface.heightAt(point[0],point[2])+.45) || obstructed(...point)) {
            boom = Math.max(1.2, length - .59);
            break;
          }
        }
      }
      this.eye = pivot.map((v,i) => v - this.front[i] * boom);
    }
    const aspect = canvas.clientWidth / (canvas.clientHeight || 1);
    this.zoom = [1.54 / Math.max(aspect, .65), 1.54];
  }

  project(point) {
    const delta = point.map((v, i) => v - this.eye[i]);
    const z = dot(delta, this.front);
    if (z < .18) return null;
    return [(1 + dot(delta, this.right) * this.zoom[0] / z) / 2,
      (1 - dot(delta, this.up) * this.zoom[1] / z) / 2];
  }



}

function canvasLiquid(mission,material,x,z,range,time) {
  const shore = -liquidDistanceAt(mission,x,z);
  const close = clamp(1-range/123,0,1);
  if (material === MATERIAL.water) {
    const wave = Math.sin(x*.6+z*.9+time*1.87+Math.cos(z*.27-time*.49)*2.5);
    const shallow = clamp(1-shore/11,0,1);
    return [.065+.14*shallow,.13+.12*shallow,.165+.074*shallow]
      .map(channel => channel*(1+wave*.22*close));
  }
  const flow = Math.sin(x*.19+z*.26-time*.64+Math.sin(z*.32+x*.11)*1.6);
  const heat = (1-clamp(Math.abs(flow)*2.35,0,1))*(.34+.66*clamp(shore/2,0,1));
  return [.09+heat*.65,.044+heat*.24,.034+heat*.046];
}

class CanvasRenderer extends Camera {
  constructor(canvas) {
    super(canvas);
    this.ctx = canvas.getContext("2d");
    if (!this.ctx) throw new Error("Przeglądarka nie udostępnia płótna Canvas.");
  }

  prepare(mission, index) {
    const terrain = makeTerrain(mission,index);
    this.setTerrain(terrain);
    this.terrain = new TerrainQuadtree(terrain.chunks);
    this.mission = mission;
    this.fog = mission.fog;
    this.mist = mission.mist;
    this.ambient = mission.ambient;
    this.sunlight = mission.sunlight;
    this.sun = normalized(mission.sun);
    paintSky(this.canvas, mission);
  }

  render(mesh, effects, time, particles = []) {
    const {canvas, ctx, eye, front, up, right, zoom, fog, mist} = this;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const midX = width / 2, midY = height / 2;
    const cameraPoint = (vertices, index) => {
      const delta = [vertices[index] - eye[0], vertices[index + 1] - eye[1], vertices[index + 2] - eye[2]];
      return [dot(delta, right), dot(delta, up), dot(delta, front)];
    };
    const screenPoint = ([x, y, z]) => [midX * (1 + zoom[0] * x / z), midY * (1 - zoom[1] * y / z)];
    const clipNear = points => {
      const clipped = [];
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        if (a[2] >= .2) clipped.push(a);
        if ((a[2] >= .2) !== (b[2] >= .2)) {
          const t = (.2 - a[2]) / (b[2] - a[2]);
          clipped.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t), .2]);
        }
      }
      return clipped;
    };
    const faces = [];
    const staticVertices = [];
    const planes = cameraPlanes(this,290);
    this.terrain.visit(node => boundsInPlanes(node,planes),chunk => {
      const distance = terrainDistanceSquared(chunk,eye);
      const level = distance < 43**2 ? 0 : distance < 104**2 ? 1 : 2;
      staticVertices.push(chunk.ground[level],chunk.props);
      if (level === 0) staticVertices.push(chunk.details);
    });
    for (const vertices of [...staticVertices,mesh.vertices,effects?.vertices ?? []]) {
      for (let i = 0; i < vertices.length; i += VERTEX_SIZE * 3) {
        const a = cameraPoint(vertices, i), b = cameraPoint(vertices, i + VERTEX_SIZE), c = cameraPoint(vertices, i + VERTEX_SIZE * 2);
        if (Math.max(a[2], b[2], c[2]) < .2 || Math.min(a[2], b[2], c[2]) > 290) continue;
        const visible = Math.min(a[2], b[2], c[2]) < .2 ? clipNear([a, b, c]) : [a, b, c];
        const points = visible.map(screenPoint);
        if (points.every(p => p[0] < 0) || points.every(p => p[0] > width) ||
          points.every(p => p[1] < 0) || points.every(p => p[1] > height)) continue;
        const depth = (a[2] + b[2] + c[2]) / 3;
        const range = Math.hypot((a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3,depth);
        const surfaceHeight = (vertices[i+1]+vertices[i+VERTEX_SIZE+1]+vertices[i+2*VERTEX_SIZE+1])/3;
        const material = vertices[i+9];
        const haze = mistAmount(range,eye[1],surfaceHeight,mist)*(material === MATERIAL.beacon ? .78 : 1);
        const normal = vertices.slice(i + 6, i + 9);
        const unlit = material >= MATERIAL.water && material <= MATERIAL.shadow || material === MATERIAL.beacon;
        const direct = Math.max(0,dot(normal,this.sun))*1.04;
        const indirect = .64+.48*clamp((normal[1]+.44)/1.28,0,1);
        let fluid;
        if (material === MATERIAL.water || material === MATERIAL.lava) {
          const coordinate = j => (vertices[i+j]+vertices[i+VERTEX_SIZE+j]+vertices[i+2*VERTEX_SIZE+j])/3;
          fluid = canvasLiquid(this.mission,material,coordinate(0),coordinate(2),range,time);
        }
        const color = fog.map((channel,j) => {
          const light = unlit ? 1 : this.ambient[j]*indirect+this.sunlight[j]*direct;
          return Math.round(clamp(lerp((fluid?.[j] ?? vertices[i+3+j])*light,channel,haze),0,1)*255);
        });
        faces.push({points, depth, color});
      }
    }
    for (const p of particles) {
      const delta = [p.x-eye[0],p.y-eye[1],p.z-eye[2]];
      const depth = dot(delta,front);
      if (depth < .2 || depth > 145) continue;
      const [x,y] = screenPoint([dot(delta,right),dot(delta,up),depth]);
      const size = Math.max(.58,particleSize(p)*midY*zoom[1]/depth);
      if (x+size < 0 || x-size > width || y+size < 0 || y-size > height) continue;
      const haze = mistAmount(Math.hypot(...delta),eye[1],p.y,mist);
      const color = p.color.map((channel,i) => Math.round(clamp(lerp(channel,fog[i],haze),0,1)*255));
      faces.push({depth,color,opacity:particleOpacity(p)*(1-haze*.87),particle:p,x,y,size});
    }
    faces.sort((a, b) => b.depth - a.depth);
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = .85;
    for (const {points,color,opacity,particle,x,y,size} of faces) {
      if (particle) {
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.fillStyle = `rgb(${color.join(",")})`;
        if ((particle.style.shape <= 1 || particle.style.shape === 6) && ctx.createRadialGradient) {
          const gradient = ctx.createRadialGradient(x,y,0,x,y,size);
          gradient.addColorStop(0,`rgb(${color.join(",")})`);
          gradient.addColorStop(1,`rgba(${color.join(",")},0)`);
          ctx.fillStyle = gradient;
        }
        ctx.beginPath();
        if (particle.style.streak) {
          const velocity = [particle.vx,particle.vy,particle.vz];
          const scale = midY*zoom[1]*.052;
          const vx = dot(velocity,right)*scale / dot([particle.x-eye[0],particle.y-eye[1],particle.z-eye[2]],front);
          const vy = -dot(velocity,up)*scale / dot([particle.x-eye[0],particle.y-eye[1],particle.z-eye[2]],front);
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = size*1.3;
          ctx.moveTo(x-vx,y-vy);
          ctx.lineTo(x,y);
          ctx.stroke();
        } else {
          if (particle.style.advected) {
            const flow = [particle.vx,0,particle.vz];
            const angle = Math.atan2(-dot(flow,up),dot(flow,right));
            ctx.ellipse(x,y,size*1.57,size*.22,angle,0,TAU);
          } else {
            ctx.ellipse(x,y,size,particle.style.surface ? size*.3 : size,0,0,TAU);
          }
          if (particle.style.shape === 4 || particle.style.advected) {
            ctx.strokeStyle = ctx.fillStyle;
            ctx.lineWidth = Math.max(.64,size*.09);
            ctx.stroke();
          } else ctx.fill();
        }
        ctx.restore();
        continue;
      }
      ctx.beginPath();
      ctx.moveTo(...points[0]);
      for (let i = 1; i < points.length; i++) ctx.lineTo(...points[i]);
      ctx.closePath();
      ctx.fillStyle = `rgb(${color.join(",")})`;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.stroke();
      ctx.fill();
    }
  }
}
