"use strict";

// Presentation multipliers are shared by gameplay and the isolated VFX viewer.
const CINEMA = Object.seal({
  distortion:1, heat:1, trails:1, chain:1, lighting:1,
  shake:1, ground:1, destruction:1, finisher:1, flare:1
});

function finisherSpeed(elapsed) {
  const envelope = clamp((.18-elapsed)/.10,0,1);
  return 1-Math.min(.82,.66*CINEMA.finisher)*envelope;
}

const WORLD = 220;
const VERTEX_SIZE = 13;
const MATERIAL = Object.freeze({stone: 0, earth: 1, metal: 2, rubber: 3, water: 4, lava: 5, glow: 6, shadow: 7, pavement: 8, armor: 9, solar: 10, beacon: 11, paint: 12, crate: 13, platedSteel: 14, facade: 15, checkerPlate: 16, fracture: 17, concrete: 18, castArmor: 19, trackSteel: 20, optics: 21, grass: 22, foliage: 23, bark: 24, leaves: 25, grassCarpet: 26, grassBlade: 27,
  cityWall: 28, cityRoof: 29, asphalt: 30, sidewalk: 31, cityWater: 32, ceramicArmor: 33, industrialPolymer: 34,
  oxidizedSteel: 35, damagedConcrete: 36});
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

  beveledPlate(corners, thickness, color, material = MATERIAL.platedSteel) {
    const [a,b,c] = corners;
    const normal = normalized(cross(sub(b,a),sub(c,a)));
    const middle = [0,1,2].map(i => corners.reduce((sum,point) => sum+point[i],0)*.25);
    const back = corners.map(point => point.map((value,i) => value-normal[i]*thickness));
    const front = corners.map(point => point.map((value,i) => lerp(value,middle[i],.075)+normal[i]*thickness*.10));
    const edge = colorScale(color,1.27), shadow = colorScale(color,.61);
    for (let i=0;i<4;i++) {
      const j = (i+1)%4;
      this.quad(back[i],back[j],corners[j],corners[i],shadow,material);
      this.quad(corners[i],corners[j],front[j],front[i],edge,material);
    }
    this.quad(...front,color,material);
    this.quad(...back.reverse(),shadow,material);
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

  ring(center,right,up,major,minor,color,material) {
    const axis = normalized(cross(right,up));
    const point = (a,b) => {
      const radius = major+Math.cos(b)*minor;
      return center.map((v,i) => v+radius*(right[i]*Math.cos(a)+up[i]*Math.sin(a))+axis[i]*minor*Math.sin(b));
    };
    for (let i=0;i<10;i++) for (let j=0;j<5;j++) {
      const a = i*TAU/10, b = j*TAU/5;
      this.quad(point(a,b),point(a+TAU/10,b),point(a+TAU/10,b+TAU/5),point(a,b+TAU/5),color,material);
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
const PLAYER_GUN_LENGTH = 7.41;
const IS09_BARREL_LENGTH = 4.90;
const IS09_HULL_SCALE = [1.146,1.43,2.22];
const IS09_TURRET_SCALE = [1.03,.93,1.78];
const IS09_TURRET_CENTER_HEIGHT = 1.42;
const IS09_GUN_HEIGHT = 2.055;
const IS09_TURRET_OFFSET = -.36;
const IS09_BARREL_OFFSET = .385;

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
  return (tank.groundY ?? 0)-(tank.sinkDepth ?? 0)+
    (tank.hover ? .67+Math.sin(time*10)*.09 : .012+jumpChassis(tank));
}


function vehicleDamageState(unit) {
  const {hp} = unit;
  if (hp === undefined) return 0; // A static preview has no combat state.
  if (hp <= 0) return 4;
  const full = unit.maxHp ?? (unit.profile ? unit.profile.hp*4 : 100);
  return hp <= full*.30 ? 3 : hp <= full*.70 ? 2 : hp < full ? 1 : 0;
}

function vehicleDamagePulse(state,time) {
  return state === 3 ? .48+.38*Math.max(0,Math.sin(time*TAU*1.35)) : 0;
}

function finishVehicleDamage(mesh,start,state,pulse,hover,scale,weapon = false) {
  if (!state) return;
  const {data,length} = mesh;
  const sx = 1/(scale?.[0] ?? 1), sy = 1/(scale?.[1] ?? 1), sz = 1/(scale?.[2] ?? 1);
  for (let i=start;i<length;i+=VERTEX_SIZE) {
    const material = data[i+9];
    if (material === MATERIAL.glow) {
      // Keep each triangle on one side of the emissive/opaque material boundary.
      const j = i+VERTEX_SIZE, k = j+VERTEX_SIZE;
      const x = (data[i+10]+data[j+10]+data[k+10])*sx/3;
      const y = (data[i+11]+data[j+11]+data[k+11])*sy/3;
      const status = !weapon && !(hover && y < .25);
      if (state === 4 || (state >= 2 && status && x < -.60)) {
        for (let n=i;n<=k;n+=VERTEX_SIZE) {
          data[n+3] = .054; data[n+4] = .057; data[n+5] = .053;
          data[n+9] = MATERIAL.industrialPolymer;
        }
      } else if (state === 3 && status) {
        for (let n=i;n<=k;n+=VERTEX_SIZE) {
          data[n+3] = pulse; data[n+4] = pulse*.26; data[n+5] = pulse*.071;
        }
      }
      i = k;
      continue;
    }
    if (material !== MATERIAL.armor && material !== MATERIAL.platedSteel && material !== MATERIAL.castArmor &&
        material !== MATERIAL.checkerPlate && material !== MATERIAL.paint && material !== MATERIAL.metal &&
        material !== MATERIAL.trackSteel && material !== MATERIAL.optics && material !== MATERIAL.ceramicArmor &&
        material !== MATERIAL.industrialPolymer && material !== MATERIAL.oxidizedSteel) continue;
    // Broad chipped/sooted bands stay attached to the existing panels at every LOD.
    const x = data[i+10]*sx, y = data[i+11]*sy, z = data[i+12]*sz;
    const scuff = clamp(-x*.49-z*.24+(state-1)*.44-.58,0,1);
    const chip = scuff*clamp((1.44-y)*1.6,0,1);
    if (state === 1) {
      data[i+3] = lerp(data[i+3],.38,chip*.63);
      data[i+4] = lerp(data[i+4],.37,chip*.63);
      data[i+5] = lerp(data[i+5],.34,chip*.63);
    } else {
      const burnt = state === 4 ? .71+.24*scuff : (state === 3 ? .28 : .06)+scuff*.53;
      const oxide = (1-burnt)*chip*.54;
      data[i+3] = lerp(lerp(data[i+3],.28,oxide),.059,burnt);
      data[i+4] = lerp(lerp(data[i+4],.156,oxide),.048,burnt);
      data[i+5] = lerp(lerp(data[i+5],.092,oxide),.042,burnt);
    }
  }
}
function entityLod(entity,eye,close,medium) {
  const {x,z,groundY = 0} = entity;
  const distance = (x-eye[0])**2+(groundY-eye[1])**2+(z-eye[2])**2;
  return distance < close**2 ? 0 : distance < medium**2 ? 1 : 2;
}

function tankVisible(tank,time,views,player = false) {
  // Include the articulated turret and barrels at any yaw and elevation.
  const scale = player ? null : tank.vehicle?.scale;
  const radius = scale ? 12*Math.max(...scale)+1 : 10;
  const y = tankRideHeight(tank,time)+.55;
  return views.some(planes => sphereInPlanes(tank.x,y,tank.z,radius,planes));
}

function targetVisible(target,views) {
  const y = (target.groundY ?? 0)+3.4;
  return views.some(planes => sphereInPlanes(target.x,y,target.z,4.7,planes));
}

function supplyVisible(pack,views) {
  const y = (pack.groundY ?? 0)+.45;
  return views.some(planes => sphereInPlanes(pack.x,y,pack.z,1.25,planes));
}

function tankBasis(tank,pitch = 0,roll = 0) {
  const [sy,cy] = forward(tank.angle);
  const p = (tank.groundPitch ?? 0)+pitch, r = (tank.groundRoll ?? 0)+roll;
  const sp=Math.sin(p), cp=Math.cos(p), sr=Math.sin(r), cr=Math.cos(r);
  return [[cy*cr,sr,-sy*cr],
    [sy*sp-cy*cp*sr,cp*cr,cy*sp+sy*cp*sr],
    [sy*cp+cy*sp*sr,-sp*cr,cy*cp-sy*sp*sr]];
}

function vehicleRecoil(time,fired,duration) {
  const age = time-(fired ?? -Infinity);
  if (age < 0 || age >= duration) return 0;
  const recovery = 1-age/duration;
  return recovery*recovery;
}

function visualTankBasis(tank,time,damage,basis = tankBasis(tank)) {
  // Keep the planted track frame and all aiming/collision math on tankBasis().
  const speed = tank.speed ?? tank.lastSpeed ?? 0;
  const drive = clamp(speed/(tank.hover ? 24 : tank.profile ? 10 : 17),-1,1);
  const thrust = tank.speed === undefined ? 0 : clamp((speed-(tank.lastSpeed ?? speed))*.10,-.044,.044);
  const pitch = (tank.service?.dive.x ?? 0)+(tank.chassis?.pitch.x ?? 0)+drive*(tank.hover ? -.052 : -.026)-thrust-.028*vehicleRecoil(time,tank.lastShot,.24);
  const roll = damage < 3 ? 0 : damage === 4 ? .065 :
    tank.hover ? .045+.018*Math.sin(time*5.7) : .049;
  const tilt = roll+(tank.chassis?.roll.x ?? 0)+(tank.service?.lean.x ?? 0);
  return pitch || tilt ? tankBasis(tank,pitch,tilt) : basis;
}

function vehicleTrackContact(tank,surface,basis) {
  if (!surface || tank.hover || tank.jump?.stage === "air") return;
  const [right,up,front] = basis ?? tankBasis(tank);
  return (x,z) => {
    const ground = surface.heightAt(tank.x+right[0]*x+front[0]*z,tank.z+right[2]*x+front[2]*z);
    const plane = (tank.groundY ?? 0)+right[1]*x+front[1]*z;
    return (ground-plane)/Math.max(.55,up[1]);
  };
}

function gunPivot(tank,time,player = !tank.profile,basis = tankBasis(tank)) {
  const [,up,forward] = basis;
  const height = (player ? IS09_GUN_HEIGHT : 1.42)-.55;
  const offset = player ? IS09_TURRET_OFFSET : 0;
  return [tank.x,tankRideHeight(tank,time)+.55,tank.z].map((v,i) => v+up[i]*height+forward[i]*offset);
}

function gunRight(tank) {
  return [Math.cos(tank.aim),0,-Math.sin(tank.aim)];
}

function is09GunBase(tank,time,side,right = is09GunRight(tank,gunDirection(tank))) {
  return gunPivot(tank,time,true).map((value,i) => value+side*IS09_BARREL_OFFSET*right[i]);
}

function followSlope(mesh,start,tank,height,basis) {
  if (!basis && Math.abs(tank.groundPitch ?? 0)+Math.abs(tank.groundRoll ?? 0)<.0001) return;
  const {data,length} = mesh;
  const [right,up,front] = basis ?? tankBasis(tank);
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

function scaleTankSection(mesh,start,origin,cos,sin,[width,height,length]) {
  const {data,length:vertexEnd} = mesh;
  let previousX = NaN, previousY = NaN, previousZ = NaN, norm;
  for (let i=start;i<vertexEnd;i+=VERTEX_SIZE) {
    const x = data[i]-origin[0], z = data[i+2]-origin[2];
    const across = (x*cos-z*sin)*width, along = (x*sin+z*cos)*length;
    data[i] = origin[0]+across*cos+along*sin;
    data[i+1] = origin[1]+(data[i+1]-origin[1])*height;
    data[i+2] = origin[2]-across*sin+along*cos;

    const nx = data[i+6], nz = data[i+8];
    const crossNormal = (nx*cos-nz*sin)/width, alongNormal = (nx*sin+nz*cos)/length;
    const ny = data[i+7]/height;
    // Adjacent vertices on the same face often share their normal.
    if (crossNormal!==previousX || ny!==previousY || alongNormal!==previousZ) {
      norm = Math.hypot(crossNormal,ny,alongNormal) || 1;
      previousX = crossNormal;
      previousY = ny;
      previousZ = alongNormal;
    }
    data[i+6] = (crossNormal*cos+alongNormal*sin)/norm;
    data[i+7] = ny/norm;
    data[i+8] = (-crossNormal*sin+alongNormal*cos)/norm;
  }
}

function gunDirection(tank) {
  const elevation = tank.elevation ?? 0;
  const [x,z] = forward(tank.aim);
  return [x*Math.cos(elevation),Math.sin(elevation),z*Math.cos(elevation)];
}

function is09GunRight(tank,bearing,chassisUp = tankBasis(tank)[1]) {
  const right = cross(chassisUp,bearing);
  return dot(right,right) > 1e-8 ? normalized(right) : gunRight(tank);
}

// Hull-space bounds for the rear deck, shoulders, glacis, and the nose.
const IS09_DECK_ZONES = [
  [-1.94,-1.18,1.075],[-1.18,1.32,1.09],[1.32,1.60,1.008],[1.60,1.80,.970],[1.80,1.98,.885]
];
const IS09_GUN_ENVELOPES = [
  [.72,PLAYER_GUN_LENGTH-IS09_BARREL_LENGTH,.80,.25],
  [1.83,3.13,.65,.22],[2.89,PLAYER_GUN_LENGTH,.60,.17]
];

function clampIS09Depression(tank,requested) {
  const basis = tankBasis(tank), chassisUp = basis[1];
  const [width,height,length] = IS09_HULL_SCALE;
  const [ax,az] = forward(tank.aim);
  const clearsDeck = elevation => {
    const cos = Math.cos(elevation);
    const bearing = [ax*cos,Math.sin(elevation),az*cos];
    const across = is09GunRight(tank,bearing,chassisUp), up = cross(bearing,across);
    const [dx,dy,dz] = basis.map(axis => dot(bearing,axis));
    const [rx,ry,rz] = basis.map(axis => Math.abs(dot(across,axis)));
    const [ux,uy,uz] = basis.map(axis => Math.abs(dot(up,axis)));
    for (const [start,end,halfWidth,halfHeight] of IS09_GUN_ENVELOPES) {
      const xExtent = 1.715*width+halfWidth*rx+halfHeight*ux;
      const to = Math.min(end,Math.abs(dx)>1e-7 ? xExtent/Math.abs(dx) : Infinity);
      const zExtent = halfWidth*rz+halfHeight*uz;
      const bottom = IS09_GUN_HEIGHT-halfWidth*ry-halfHeight*uy-.045;
      for (const [lowZ,highZ,top] of IS09_DECK_ZONES) {
        const low = lowZ*length-IS09_TURRET_OFFSET-zExtent;
        const high = highZ*length-IS09_TURRET_OFFSET+zExtent;
        let enter = start, leave = to;
        if (Math.abs(dz)>1e-7) {
          const a = low/dz, b = high/dz;
          enter = Math.max(enter,Math.min(a,b));
          leave = Math.min(leave,Math.max(a,b));
        } else if (low>0 || high<0) continue;
        if (enter<=leave && bottom+Math.min(enter*dy,leave*dy)<top*height) return false;
      }
    }
    return true;
  };
  if (clearsDeck(requested)) return requested;
  let lower = requested;
  let upper = Math.atan2(-(ax*chassisUp[0]+az*chassisUp[2]),chassisUp[1]);
  for (let i=0;i<12;i++) {
    const middle = (lower+upper)*.5;
    if (clearsDeck(middle)) upper = middle;
    else lower = middle;
  }
  return upper;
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
const TRACK_PATH = 2*TRACK_STRAIGHT+TAU*TRACK_RADIUS;

function beltLink(distance,axle = TRACK_AXLE,radius = TRACK_RADIUS,height = TRACK_HEIGHT) {
  const straight = axle*2, arc = Math.PI*radius;
  const path = 2*(straight+arc);
  let step = ((distance%path)+path)%path;
  if (step < straight) return [height+radius,step-axle,0];
  step -= straight;
  if (step < arc) {
    const a = step/radius;
    return [height+radius*Math.cos(a),axle+radius*Math.sin(a),a];
  }
  step -= arc;
  if (step < straight) return [height-radius,axle-step,Math.PI];
  const a = (step-straight)/radius;
  return [height-radius*Math.cos(a),-axle-radius*Math.sin(a),Math.PI+a];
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
  const correction = Math.max(0,(tank.groundY ?? 0)-(tank.sinkDepth ?? 0)-origin[1]-lowest);
  rotateTrackVertices(mesh,start,origin[0],origin[1]+correction,origin[2],pitch,tank.angle,TRACK_HEIGHT);
}

const IS09_TRACK_GEOMETRY = {
  wheels:[-3.65,...Array.from({length:7},(_,i) => (i-3)*.89),3.65], radius:.57, height:.615,
  sprocketRadius:.525, roadRadius:.415, roadHeight:.442, innerHeight:.21, innerThickness:.64,
  innerLength:2.93*IS09_HULL_SCALE[2], shoes:62, segments:[64,40,28]
};

function trackWheelOffsets(contact,x,z,geometry,sx = 1,sy = 1,sz = 1) {
  if (!contact) return;
  let offsets;
  for (let i=0;i<geometry.wheels.length;i++) {
    const residual = contact(x*sx,(z+geometry.wheels[i])*sz)/sy;
    const offset = clamp(Math.sign(residual)*Math.max(0,Math.abs(residual)-.025),-.12,.17);
    if (offset) (offsets ??= new Float32Array(geometry.wheels.length))[i] = offset;
  }
  return offsets;
}

function trackOffsetWeight(wheels,z) {
  let i = 1;
  while (i < wheels.length && z > wheels[i]) i++;
  if (i === wheels.length) return i-1;
  return i-1+clamp((z-wheels[i-1])/(wheels[i]-wheels[i-1]),0,1);
}

function trackOffsetAt(offsets,weight) {
  const i = Math.floor(weight);
  return i===offsets.length-1 ? offsets[i] : lerp(offsets[i],offsets[i+1],weight-i);
}

function drawIS09Track(mesh,tank,origin,side,lod,geometry = IS09_TRACK_GEOMETRY,offsets,rig) {
  const start = mesh.length;
  const detail = lod === 0;
  const [widthScale] = IS09_HULL_SCALE;
  const width = .83;
  const {wheels,radius,height} = geometry;
  const axle = wheels.at(-1), belt = 4*axle+TAU*radius;
  const reinforced = geometry.reinforced;
  const track = MATERIAL.platedSteel, tread = MATERIAL.trackSteel;
  const wet = clamp((tank.sinkDepth ?? 0)*.45,0,.7);
  const dark = [.070,.077,.086], steel = [.169-wet*.063,.171-wet*.074,.168-wet*.084];
  const edge = [.300-wet*.077,.301-wet*.101,.291-wet*.121];
  const rim = [.176,.192,.204], hub = [.115,.118,.123];
  const travel = (tank.track ?? 0)-side*(tank.trackTurn ?? 0);
  const deflection = clamp(trackPitch(tank),-.23,.33)*.42;
  const shift = z => -deflection*(z/axle)**2+(offsets ? trackOffsetAt(offsets,trackOffsetWeight(wheels,z)) : 0);
  const lowest = height-radius-.058-Math.max(0,deflection)*((axle+radius)/axle)**2;
  const lift = Math.max(0,(tank.groundY ?? 0)-(tank.sinkDepth ?? 0)-origin[1]-lowest);
  const block = (x,y,z,w,h,d,color,material = track) => mesh.block(x,y,z,w,h,d,color,0,1,material);

  block(0,geometry.innerHeight,0,.52,geometry.innerThickness,geometry.innerLength,dark,MATERIAL.rubber);
  for (const [i,z] of wheels.entries()) {
    const wheelStart = mesh.length;
    const sprocket = i===0 || i===wheels.length-1;
    const wheelRadius = sprocket ? geometry.sprocketRadius : geometry.roadRadius;
    const y = (sprocket ? height : geometry.roadHeight)+shift(z);
    const outer = width*.5;
    mesh.cylinder([-.32,y,z],[.32,y,z],wheelRadius,wheelRadius,dark,MATERIAL.rubber,detail ? 14 : 8);
    if (lod === 2) continue;
    const facets = detail ? 16 : 9;
    mesh.cylinder([side*.307,y,z],[side*.382,y,z],wheelRadius*.94,wheelRadius*.94,rim,tread,facets,false);
    mesh.cylinder([side*.382,y,z],[side*.394,y,z],wheelRadius*.94,wheelRadius*.84,edge,tread,facets,false);
    mesh.cylinder([side*.394,y,z],[side*.351,y,z],wheelRadius*.84,wheelRadius*.60,hub,track,facets,false);
    mesh.cylinder([side*.339,y,z],[side*.351,y,z],wheelRadius*.60,wheelRadius*.60,hub,track,facets);
    mesh.cylinder([side*.351,y,z],[side*(outer+.002),y,z],wheelRadius*.34,wheelRadius*.24,rim,track,detail ? 9 : 6);
    if (!detail) continue;
    const boltsStart = mesh.length;
    const bolts = sprocket ? 8 : 5;
    for (let j=0;j<bolts;j++) {
      const angle = (rig ? 0 : travel)/wheelRadius+j*TAU/bolts;
      const r = wheelRadius*(sprocket ? .70 : .46);
      const vy = y+Math.cos(angle)*r, vz = z+Math.sin(angle)*r;
      mesh.cylinder([side*.355,vy,vz],[side*.384,vy,vz],.022,.018,rim,track,5);
    }
    if (rig) rig.wheels.push({start:wheelStart,end:mesh.length,boltsStart,y:y+origin[1]+lift,z:z+origin[2],wheelRadius});
  }
  if (rig) rig.beltStart = mesh.length;

  // Slack varies between the return rollers, never under the contact patch.
  const sag = (y,z)=>tank.service && y>height && Math.abs(z)<axle ?
    (.062-.041*tank.service.load)*Math.sin(Math.PI*4*z/axle)**2 : 0;
  if (detail) {
    const count = geometry.shoes, pitch = belt/count;
    for (let i=0;i<count;i++) {
      const [linkHeight,z,a] = beltLink(i*pitch+travel,axle,radius,height);
      const link = mesh.length;
      block(0,-.027,0,width,.053,pitch*.885,steel,tread);
      for (const half of [-1,1]) {
        if (reinforced) {
          mesh.block(half*.207,.012,-pitch*.08,.362,.035,pitch*.57,edge,half*.085,.83,tread);
        } else {
          block(half*.213,.014,-pitch*.08,.357,.030,pitch*.49,edge,tread);
        }
      }
      block(0,.005,-pitch*.07,.062,.016,pitch*.40,dark);
      mesh.cylinder([side*.392,-.027,pitch*.28],[side*.448,-.027,pitch*.28],.032,.024,
        reinforced ? edge : rim,reinforced ? MATERIAL.trackSteel : track,6);
      if (reinforced) block(side*.394,-.012,-pitch*.22,.084,.038,.080,rim,MATERIAL.trackSteel);
      const tilt = tank.chassis && offsets ? Math.atan((shift(z-.10)-shift(z+.10))/.20) :
        Math.atan(2*deflection*z/(axle*axle));
      rotateTrackVertices(mesh,link,0,linkHeight+shift(z)-sag(linkHeight,z),z,a+tilt);
    }
  }
  // The articulated shoes ride over a continuous, recessed chain.
  const count = geometry.segments[lod];
  const inset = detail ? .026 : 0;
  const ring = (i,depth,sign) => {
    const [y,z,a] = beltLink(i*belt/count,axle,radius,height);
    return [sign*(width*.5-inset*.85-depth*.14),y+shift(z)-sag(y,z)-depth*Math.cos(a),z-depth*Math.sin(a)];
  };
  for (let i=0;i<count;i++) {
    const a = ring(i,inset,-1), b = ring(i,inset,1), c = ring(i+1,inset,1), d = ring(i+1,inset,-1);
    const e = ring(i,inset+.068,-1), f = ring(i,inset+.068,1);
    const g = ring(i+1,inset+.068,1), h = ring(i+1,inset+.068,-1);
    mesh.quad(a,d,c,b,detail ? dark : steel,tread);
    mesh.quad(b,c,g,f,dark,track);
    mesh.quad(d,a,e,h,dark,track);
  }
  scaleTankSection(mesh,start,[0,0,0],1,0,[widthScale*(geometry.widthScale ?? 1),1,1]);
  rotateTrackVertices(mesh,start,origin[0],origin[1]+lift,origin[2],0,tank.angle);
}

function armorPanel(mesh,pose,points,outward,depth,color,bolted = false,material = MATERIAL.platedSteel) {
  const [a,b,c] = points;
  const ordered = dot(cross(sub(b,a),sub(c,a)),outward) > 0 ? points : [...points].reverse();
  const surface = ordered.map(point => pose(...point));
  mesh.beveledPlate(surface,depth,color,material);
  if (bolted) {
    const [a,b,c,d] = surface;
    const normal = normalized(cross(sub(b,a),sub(c,a)));
    const screw = colorScale(color,1.35);
    for (const [u,v] of [[.15,.20],[.82,.20],[.82,.79]]) {
      const center = a.map((value,i) => lerp(lerp(value,b[i],u),lerp(d[i],c[i],u),v)+normal[i]*depth*.095);
      const tip = center.map((value,i) => value+normal[i]*.020);
      mesh.cylinder(center,tip,.029,.023,screw,MATERIAL.platedSteel,6);
    }
  }
}

function drawIS09Hull(mesh,point,block,detail,splitTracks = false) {
  const plate = [.25,.29,.34], front = [.32,.36,.41], graphite = [.102,.125,.154];
  const stripe = [.65,.075,.052], light = [.57,.81,1];
  block(0,.34,.76,2.15,.24,1.64,graphite,.85,MATERIAL.platedSteel);
  block(0,-.84,.79,2.90,.16,1.95,plate,.93,MATERIAL.platedSteel);
  block(0,-1.54,.94,1.84,.035,.71,graphite,.98,MATERIAL.platedSteel);
  block(0,-1.846,.38,1.96,.48,.14,plate,.94,MATERIAL.platedSteel);
  for (const side of [-1,1]) {
    const mirror = ([x,y,z]) => [x*side,y,z];
    const panel = (points,outward,depth,color,bolts = detail,material = MATERIAL.platedSteel) =>
      armorPanel(mesh,point,points.map(mirror),mirror(outward),depth,color,bolts,material);
    panel([[.017,.348,1.795],[.873,.361,1.733],[.969,.638,1.884],[.016,.642,1.957]],
      [0,0,1],.135,colorScale(plate,.82));
    panel([[.016,.642,1.960],[.969,.638,1.889],[.895,.778,1.606],[.016,.780,1.656]],
      [0,1,1],.109,colorScale(front,.94));
    panel([[.018,.790,1.635],[.882,.788,1.590],[.809,1.052,.824],[.017,1.062,.867]],
      [0,1,1],.146,colorScale(front,.93),detail,MATERIAL.ceramicArmor);
    panel([[.019,1.055,.855],[.799,1.050,.818],[.738,1.026,.335],[.018,1.029,.349]],
      [0,1,0],.116,colorScale(plate,.89));

    // The nose transitions into an armored shoulder above the front sprocket.
    panel([[1.004,.620,1.840],[1.577,.602,1.776],[1.621,.836,1.570],[1.050,.838,1.640]],
      [0,1,1],.126,colorScale(plate,1.11),detail,MATERIAL.checkerPlate);
    panel([[1.047,.849,1.613],[1.621,.841,1.551],[1.590,.973,1.269],[1.024,.991,1.328]],
      [0,1,1],.105,colorScale(front,1.04));
    panel([[1.023,.997,1.314],[1.588,.980,1.255],[1.491,1.034,.767],[1.011,1.073,.802]],
      [0,1,0],.092,plate);
    panel([[1.571,.600,1.773],[1.660,.468,1.520],[1.643,.818,1.358],[1.621,.837,1.566]],
      [1,0,1],.119,colorScale(plate,.86));
    mesh.cylinder(point(side*1.589,.612,1.785),point(side*1.638,.845,1.565),.010,.010,
      colorScale(stripe,1.12),MATERIAL.glow,5,false);
    const runs = splitTracks ? [[-1.76,1.58,detail ? 3 : 2],[.18,1.28,detail ? 3 : 2]] : [[-1.76,3.22,detail ? 7 : 3]];
    for (const [runStart,length,sections] of runs) {
      const step = length/sections;
      for (let i=0;i<sections;i++) {
        const z = runStart+i*step;
        const rear = runStart < 0 && i===0;
        const innerRear = splitTracks && runStart < 0 && i===sections-1;
        const innerFront = splitTracks && runStart > 0 && i===0;
        const width = rear ? 1.62 : 1.68;
        const start = z+.018, end = z+step-.018;
        const foot = rear ? .463 : .383;
        const skirt = colorScale(plate,(i+Number(side>0))%2 ? 1.03 : .87);
        panel([[width,foot+(innerFront ? .075 : 0),start+(innerFront ? .10 : .041)],
          [width,foot+(innerRear ? .10 : .025),end-(innerRear ? .10 : 0)],
          [width-.035,.797,end],[width-.035,.797,start]], [1,0,0],.080,skirt);
        panel([[width-.035,.797,start],[width-.035,.797,end],[width-.163,.932,end-.019],[width-.163,.932,start+.012]],
          [1,1,0],.053,colorScale(skirt,1.22),false,MATERIAL.trackSteel);
        if (detail) {
          block(side*(width-.090),z+step*.44,.882,.069,.033,step*.29,graphite,.78);
        }
        if (detail && i%2===0 && !innerRear && !innerFront) {
          block(side*(width-.027),z+step*.48,foot-.016,.056,.053,.29,graphite,.78);
          block(side*(width+.004),z+step*.48,foot-.029,.022,.015,.20,colorScale(stripe,.83),1,MATERIAL.glow);
        }
      }
    }
    panel([[.812,.790,1.640],[1.024,.803,1.626],[1.048,.945,1.517],[.822,.942,1.531]],
      [0,0,1],.097,colorScale(plate,.79),false);
    block(side*.929,1.674,.842,.194,.115,.136,graphite,.91,MATERIAL.industrialPolymer);
    if (detail) {
      for (const row of [0,1]) for (const column of [-1,0,1]) {
        block(side*(.929+column*.051),1.747-row*.012,.867+row*.033,.037,.022,.015,light,1,MATERIAL.glow);
      }
    } else {
      block(side*.929,1.743,.867,.137,.054,.019,light,1,MATERIAL.glow);
    }
    block(side*1.095,-1.773,.78,.345,.118,.106,graphite,.86);
    block(side*1.095,-1.834,.819,.251,.026,.027,stripe,1,MATERIAL.glow);
    const vent = side*.445;
    for (const edge of [-1,1]) {
      block(vent+edge*.373,-1.54,1.006,.058,.037,.666,plate,.95,MATERIAL.platedSteel);
      block(vent,-1.54+edge*.319,1.006,.78,.037,.033,plate,.95,MATERIAL.platedSteel);
    }
    const slats = detail ? 10 : 5;
    for (let i=0;i<slats;i++) {
      block(vent,-1.824+(i+.5)*.57/slats,.990,.684,.023,.34/slats,colorScale(plate,1.17),.91,MATERIAL.platedSteel);
    }
    block(vent,-1.54,1.016,.041,.015,.61,graphite,1,MATERIAL.platedSteel);
    block(side*.933,-1.54,.966,.027,.023,.615,colorScale(stripe,.83),1,MATERIAL.glow);
    block(side*1.25,-1.518,.900,.51,.13,.52,plate,.91,MATERIAL.platedSteel);
    block(side*1.25,-1.515,1.020,.45,.037,.46,colorScale(plate,1.08),.91,MATERIAL.platedSteel);
    if (detail) {
      for (const z of [-1.46,-.64,.19,.89]) {
        block(side*1.49,z,.862,.086,.038,.064,colorScale(plate,1.28),.68);
      }
      block(side*.955,-1.662,.629,.24,.216,.19,graphite,.78);
      block(side*.955,-1.775,.701,.154,.082,.043,colorScale(plate,1.22),.91);
      const across = normalized(sub(point(1,0,0),point(0,0,0)));
      block(side*.66,1.811,.484,.221,.166,.117,graphite,.87);
      for (const lug of [-1,1]) block(side*.66+lug*.074,1.880,.499,.050,.138,.112,plate,.86);
      mesh.ring(point(side*.66,.450,1.934),across,[0,1,0],.090,.021,front,MATERIAL.platedSteel);
      panel([[.369,.656,1.965],[.500,.653,1.951],[.491,.811,1.633],[.364,.812,1.643]],
        [0,1,1],.080,colorScale(plate,.73),false);
      panel([[.391,.700,1.883],[.467,.699,1.876],[.465,.775,1.727],[.389,.778,1.732]],
        [0,1,1],.051,graphite,false);
      block(side*.58,-1.849,.61,.18,.151,.071,graphite,.78);
      mesh.ring(point(side*.58,.65,-1.90),across,[0,1,0],.069,.017,plate,MATERIAL.platedSteel);
    }
  }
}

function drawIS09Turret(mesh,turret,top,angle,detail) {
  const plate = [.293,.328,.367], rim = [.234,.263,.298], graphite = [.105,.122,.143];
  const red = [.84,.068,.048], optical = [.63,.82,1];
  const line = (a,b,thickness,color) => mesh.cylinder(turret(...a),turret(...b),thickness,thickness,
    color,MATERIAL.glow,5,false);
  for (const side of [-1,1]) {
    const mirror = ([x,y,z]) => [x*side,y,z];
    const panel = (points,outward,color,depth,bolts = detail) =>
      armorPanel(mesh,turret,points.map(mirror),mirror(outward),depth,color,bolts);

    // The glacis of the turret overhangs its darker lower row of armor.
    panel([[.21,1.185,1.112],[1.125,1.174,.898],[1.156,1.346,1.044],[.175,1.343,1.286]],
      [0,0,1],rim,.147,false);
    panel([[.173,1.345,1.293],[.626,1.363,1.243],[.612,1.720,.897],[.198,1.703,.925]],
      [0,1,1],plate,.159);
    panel([[.663,1.363,1.228],[1.151,1.340,1.053],[1.083,1.739,.701],[.648,1.730,.880]],
      [0,1,1],colorScale(plate,1.075),.163);
    panel([[1.175,1.342,1.028],[1.379,1.286,.667],[1.303,1.669,.414],[1.101,1.727,.690]],
      [1,0,1],colorScale(plate,.92),.123);
    panel([[1.137,1.182,.899],[1.337,1.164,.629],[1.375,1.284,.675],[1.170,1.338,1.029]],
      [1,0,1],colorScale(rim,.78),.097,false);
    panel([[1.353,1.20,.60],[1.353,1.19,.11],[1.291,1.57,.09],[1.290,1.63,.37]],
      [1,0,0],rim,.092);
    panel([[1.353,1.20,.067],[1.318,1.19,-.48],[1.265,1.57,-.45],[1.291,1.58,.041]],
      [1,0,0],plate,.091);
    panel([[1.320,1.17,-.52],[1.251,1.17,-.92],[1.209,1.55,-.89],[1.263,1.58,-.48]],
      [1,0,0],rim,.099);
    panel([[1.251,1.17,-.94],[1.089,1.19,-1.213],[1.051,1.49,-1.165],[1.208,1.55,-.903]],
      [1,0,-1],colorScale(plate,.89),.089);
    panel([[1.288,1.503,-.45],[1.221,1.493,-.89],[1.093,1.603,-.91],[1.166,1.64,-.45]],
      [1,1,0],colorScale(plate,.94),.063);
    const cornerStrip = mirror([1.193,1.253,1.051]);
    line(mirror([.333,1.260,1.212]),cornerStrip,.011,colorScale(red,.88));
    line(cornerStrip,mirror([1.389,1.556,.676]),.011,colorScale(red,.88));
    line(mirror([1.36,1.61,.33]),mirror([1.331,1.58,-.35]),.011,colorScale(red,.67));
    line(mirror([1.334,1.283,-.53]),mirror([1.265,1.283,-.926]),.010,colorScale(red,.65));

    if (detail) {
      panel([[.286,1.703,.870],[.610,1.727,.858],[.605,1.775,.802],[.300,1.755,.805]],
        [0,1,1],colorScale(rim,.80),.039,false);
      line(mirror([.309,1.756,.829]),mirror([.583,1.771,.815]),.009,colorScale(red,.83));
      top(side*.891,1.636,-.54,.44,.115,.57,graphite,.82);
      top(side*.907,1.755,-.57,.251,.066,.31,colorScale(plate,1.09),.82);
      top(side*.92,1.682,.025,.29,.054,.44,rim,.92);
      top(side*.881,1.537,-1.19,.34,.122,.214,rim,.90);
      for (const z of [-.77,-.55,-.31]) {
        const a = turret(side*1.25,1.315,z), b = turret(side*1.30,1.315,z);
        mesh.cylinder(a,b,.029,.024,graphite,MATERIAL.platedSteel,6);
      }
    }
  }

  top(0,1.21,-1.098,1.99,.22,.39,graphite,.87);
  top(0,1.441,-1.187,1.75,.157,.22,plate,.81);
  mesh.block(...turret(0,1.472,-1.307),.42,.027,.018,[.46,.80,.94],angle,1,MATERIAL.glow);
  for (const side of [-1,1]) {
    mesh.block(...turret(side*.515,1.479,-1.302),.34,.022,.016,red,angle,1,MATERIAL.glow);
  }

  // Separate housings for the daylight, thermal and ranging optics.
  const optic = (x,y,z,w,h,d,color,taper) => top(x+.27,y,z,w,h,d,color,taper);
  optic(-.325,1.677,.068,.87,.151,.57,graphite,.88);
  optic(-.326,1.808,.051,.67,.255,.48,plate,.89);
  optic(-.485,1.817,.254,.348,.181,.273,rim,.88);
  optic(-.205,1.847,.238,.248,.238,.266,plate,.89);
  optic(-.201,2.039,.115,.314,.083,.361,rim,.88);
  optic(-.072,1.835,.241,.163,.171,.188,graphite,.90);
  const sight = [[-.551,1.901,.042,.398],[-.202,1.947,.064,.377],[-.069,1.914,.037,.347]];
  for (const [x,y,radius,z] of sight) {
    mesh.cylinder(turret(x+.27,y,z-.023),turret(x+.27,y,z+.023),radius*1.29,radius*1.10,graphite,MATERIAL.platedSteel,10,false);
    mesh.cylinder(turret(x+.27,y,z+.008),turret(x+.27,y,z+.016),radius*.76,radius*.72,optical,MATERIAL.glow,9);
  }
  mesh.block(...turret(-.186,1.881,.397),.058,.035,.020,optical,angle,.87,MATERIAL.glow);
  mesh.cylinder(turret(.01,1.650,-.634),turret(.01,1.716,-.634),.352,.348,graphite,MATERIAL.platedSteel,detail ? 18 : 10);
  mesh.cylinder(turret(.01,1.710,-.634),turret(.01,1.761,-.634),.326,.306,rim,MATERIAL.platedSteel,detail ? 18 : 10);

  if (detail) {
    for (let i=-4;i<=4;i++) top(i*.158,1.31,-1.292,.087,.041,.065,rim,.9);
    mesh.cylinder(turret(.51,1.654,-.57),turret(.51,1.751,-.57),.21,.193,rim,MATERIAL.platedSteel,12);
    top(.48,1.738,-.57,.22,.051,.058,graphite,.78);
    for (const side of [-1,1]) {
      top(side*.535,1.668,-.19,.34,.124,.39,plate,.88);
      top(side*.278,1.753,-.633,.133,.047,.104,plate,.84);
    }
    top(.015,1.754,-.634,.216,.025,.052,plate,.88);
    for (const [x,z,height] of [[.87,-.94,2.258],[1.09,-.79,2.198]]) {
      mesh.cylinder(turret(x,1.68,z),turret(x,1.80,z),.046,.037,rim,MATERIAL.platedSteel,8);
      mesh.cylinder(turret(x,1.79,z),turret(x*.97,height,z-.053),.015,.006,graphite,MATERIAL.metal,6);
    }
  }
}

function drawIS09Guns(mesh,tank,time,detail,damage = vehicleDamageState(tank),basis = visualTankBasis(tank,time,damage)) {
  const bearing = gunDirection(tank), right = is09GunRight(tank,bearing,basis[1]), up = cross(bearing,right);
  const material = MATERIAL.platedSteel;
  const gunmetal = [.231,.256,.288], casing = [.299,.327,.361], joint = [.093,.103,.120];
  const heat = [.256,.221,.194], muzzle = [.151,.159,.168];
  const mount = gunPivot(tank,time,true,basis);
  const project = (base,kick) => (x,y,z) => base.map((value,i) =>
    value+x*right[i]+y*up[i]+(z-kick)*bearing[i]);
  const ring = (point,z,w,h,corner) => [
    [-w+corner,-h],[w-corner,-h],[w,-h+corner],[w,h-corner],
    [w-corner,h],[-w+corner,h],[-w,h-corner],[-w,-h+corner]
  ].map(([x,y]) => point(x,y,z));
  const sleeve = (point,from,to,color,accentSide = 0) => {
    const back = ring(point,...from), front = ring(point,...to);
    for (let i=0;i<8;i++) {
      const next = (i+1)%8;
      const shade = i===0 ? .65 : i%2 ? 1.12 : .95;
      const finish = colorScale(color,shade);
      if ((accentSide > 0 && i===2) || (accentSide < 0 && i===6)) {
        const y = -.038, half = .011;
        const a = point(accentSide*from[1],y-accentSide*half,from[0]);
        const b = point(accentSide*from[1],y+accentSide*half,from[0]);
        const c = point(accentSide*to[1],y+accentSide*half,to[0]);
        const d = point(accentSide*to[1],y-accentSide*half,to[0]);
        mesh.quad(back[i],a,d,front[i],finish,material);
        mesh.quad(a,b,c,d,[.64,.068,.048],MATERIAL.glow);
        mesh.quad(b,back[next],front[next],c,finish,material);
      } else {
        mesh.quad(back[i],back[next],front[next],front[i],finish,material);
      }
    }
    return front;
  };

  const start = mesh.length, root = project(mount,0);
  const barrelStart = PLAYER_GUN_LENGTH-IS09_BARREL_LENGTH;
  sleeve(root,[.72,.790,.249,.128],[1.92,.716,.223,.093],casing);
  sleeve(root,[1.92,.716,.223,.093],[2.31,.687,.218,.089],gunmetal);
  sleeve(root,[2.31,.687,.218,.089],[barrelStart,.617,.174,.071],joint);

  for (const side of [-1,1]) {
    const fired = side === tank.lastBarrel ? (tank.lastShot ?? -Infinity) : -Infinity;
    const kick = vehicleRecoil(time,fired,tank.chassis ? .31 : .175)*(tank.chassis ? .62*tank.recoilScale : .24);
    const point = project(mount.map((value,i) => value+side*IS09_BARREL_OFFSET*right[i]),kick);
    const temp = tank.service?.heat[side===-1?0:1] ?? 0;
    const section = (from,to,color) => sleeve(point,from,to,temp && from[0]>=4.77 ?
      [color[0]+temp*(from[0]>=6.86?1.28:.55),color[1]+temp*temp*.21,color[2]*(1-temp*.76)] : color);
    const stripedSection = (from,to,start,end) => {
      if (!detail) return section(from,to,gunmetal);
      const slice = z => from.map((value,i) => lerp(value,to[i],(z-from[0])/(to[0]-from[0])));
      const first = slice(start), last = slice(end);
      section(from,first,gunmetal);
      sleeve(point,first,last,gunmetal,side);
      section(last,to,gunmetal);
    };
    section([2.07,.258,.218,.075],[2.91,.221,.194,.076],casing);
    section([2.91,.221,.194,.076],[3.13,.176,.145,.053],joint);
    stripedSection([3.13,.176,.145,.053],[4.77,.153,.123,.048],3.42,4.56);
    section([4.77,.153,.123,.048],[4.93,.198,.159,.058],casing);
    section([4.93,.198,.159,.058],[5.26,.178,.149,.052],casing);
    section([5.26,.178,.149,.052],[5.43,.147,.122,.042],joint);
    stripedSection([5.43,.147,.122,.042],[6.86,.130,.106,.034],5.56,6.75);
    section([6.86,.130,.106,.034],[7.00,.194,.153,.049],heat);
    section([7.00,.194,.153,.049],[7.25,.186,.150,.048],heat);
    const face = section([7.25,.186,.150,.048],[PLAYER_GUN_LENGTH,.171,.144,.048],muzzle);
    const opening = ring(point,PLAYER_GUN_LENGTH,.132,.112,.044);
    const inset = ring(point,PLAYER_GUN_LENGTH-.26,.104,.090,.039);
    const boreEnd = point(0,0,PLAYER_GUN_LENGTH-.26);
    for (let i=0;i<8;i++) {
      const j = (i+1)%8;
      mesh.quad(face[i],face[j],opening[j],opening[i],muzzle,material);
      mesh.quad(opening[i],opening[j],inset[j],inset[i],joint,material);
      mesh.triangle(boreEnd,inset[i],inset[j],[.021,.023,.029],MATERIAL.rubber);
    }
    if (detail) {
      for (const [z,x] of [[7.07,.192],[7.24,.186]]) {
        const a = point(side*(x-.009),.029,z), b = point(side*(x+.007),.029,z);
        mesh.cylinder(a,b,.041,.039,joint,material,6);
      }
    }
  }
  mesh.localSurface(start,mount,right,up,bearing);
  finishVehicleDamage(mesh,start,damage,0,false,null,true);
}

function drawTank(mesh, tank, time, player = false, lod = 0, sections, surface) {
  const damage = sections?.destroyed ? 4 : vehicleDamageState(tank);
  if (!player && tank.vehicle) {
    drawGeneratedEnemy(mesh,tank,time,lod,sections,surface,damage);
    return;
  }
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
  const hull = player ? [.174,.201,.239] : profile?.paint ?? [.33,.257,.29];
  const armor = player ? [.295,.337,.392] : colorScale(hull,1.28);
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

  const hullBasis = visualTankBasis(tank,time,damage,null);
  if (player && !hover) {
    const contact = detail ? vehicleTrackContact(tank,surface) : null;
    for (const side of [-1,1]) {
      const x = side*1.235*IS09_HULL_SCALE[0];
      drawIS09Track(mesh,tank,point(x,0,0),side,lod,IS09_TRACK_GEOMETRY,
        tank.chassis?.wheels.get(side)?.map(w=>w.x) ?? trackWheelOffsets(contact,x,0,IS09_TRACK_GEOMETRY));
      finishSection();
    }
    mesh.localSurface(start,origin,[cs,0,-sn],vertical,[sn,0,cs]);
    followSlope(mesh,start,tank,y+.55);
  }
  const hullStart = mesh.length;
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
    } else if (!player && lod === 2) {
      part(x,0,.04,.78,.55,3.57,dark,.93,MATERIAL.rubber);
      part(x,0,.57,.83,.16,3.61,armor,.91);
      part(side*1.54,0,.68,.06,.043,1.8,tint,1,MATERIAL.glow);
    } else if (!player) {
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
    if (!player) {
      part(.91*side,1.60,.86,.31,.14,.19,steel);
      part(.91*side,1.695,.897,.20,.063,.035,tint,1,MATERIAL.glow);
      part(.99*side,-1.725,.68,.28,.15,.17,dark);
      part(.99*side,-1.82,.724,.19,.062,.042,tint,1,MATERIAL.glow);
    }
    finishSection();
  }
  if (player) mesh.chamferedBlock(...point(0,.229,0),2.57,.601,3.69,hull,angle,.39,.81,MATERIAL.platedSteel);
  else if (lod < 2) mesh.chamferedBlock(...point(0,.245,0),2.53,.64,3.57,hull,angle,.33,.81);
  else part(0,0,.245,2.53,.64,3.57,hull,.81);
  finishSection(1,true);
  if (!player) part(0, .85, .83, 1.95, .10, 1.38, armor, .92);
  finishSection(.83);
  if (!player) part(0, -1.26, .83, 1.53, .15, .92, steel, .92);
  if (detail && !player) {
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
  if (player) {
    drawIS09Hull(mesh,point,part,detail);
    if (tank.service && detail) {
      const brass = [.52,.34,.15];
      for (const side of [-1,1]) {
        const x = side*1.17;
        part(x,-1.37,.97,.45,.10,.55,dark,.91,MATERIAL.platedSteel);
        for (let i=0;i<7;i++) part(x,-1.60+i*.075,1.036,.39,.032,.037,steel,.84,MATERIAL.metal);
        const lug = (u,h,z)=>point(side*u,h,z);
        for (const u of [.45,.85]) mesh.cylinder(lug(u,.70,-1.87),lug(u,.70,-1.95),.066,.054,brass,MATERIAL.metal,8);
        for (let i=0;i<8;i++) {
          const cable = k=>lug(.45+.05*k,.70-.28*Math.sin(k*Math.PI/8),-1.955);
          mesh.cylinder(cable(i),cable(i+1),.023,.023,steel,MATERIAL.metal,5,false);
        }
        part(x,-1.14,1.08,.14,.12,.10,brass,.85,MATERIAL.metal);
        const flex = tank.service.lean.x*4;
        mesh.cylinder(point(x,1.12,-1.14),point(x+flex,1.92+side*.19,-1.2-(tank.speed??0)*.007),
          .014,.005,dark,MATERIAL.metal,6);
        part(x,1.32,1.024,.32,.12,.15,dark,.82,MATERIAL.platedSteel);
        part(x,1.40,1.03,.254,.067,.017,[.18,.53,.78],1,MATERIAL.optics);
      }
    }
    scaleTankSection(mesh,hullStart,origin,cs,sn,IS09_HULL_SCALE);
  }
  mesh.localSurface(hullStart,origin,[cs,0,-sn],vertical,[sn,0,cs]);
  finishSection();
  const turretStart = mesh.length;
  const cos = Math.cos(aim), sin = Math.sin(aim);
  const turretOffset = player ? IS09_TURRET_OFFSET : 0;
  const turretHeight = player ? IS09_GUN_HEIGHT-IS09_TURRET_CENTER_HEIGHT : 0;
  const turret = (x, h, z) => [tank.x+sn*turretOffset+x*cos+z*sin,y+h+turretHeight,tank.z+cs*turretOffset-x*sin+z*cos];
  const top = (x, h, z, w, ht, l, color, taper = 1) =>
    mesh.block(...turret(x, h, z), w, ht, l, color, aim, taper, MATERIAL.armor);
  if (player) {
    mesh.cylinder(turret(0,.65,0),turret(0,.90,0),.78,.87,dark,MATERIAL.platedSteel,sides);
    mesh.cylinder(turret(0,.90,0),turret(0,1.06,0),.87,.79,steel,MATERIAL.platedSteel,sides);
  } else {
    mesh.cylinder(turret(0,.91,0),turret(0,1.04,0),.77,.72,steel,MATERIAL.armor,sides);
  }
  finishSection();
  if (player) {
    mesh.chamferedBlock(...turret(0,1.02,-.05),2.40,.67,2.14,armor,aim,.36,.81,MATERIAL.platedSteel);
    drawIS09Turret(mesh,turret,top,aim,detail);
  } else {
    if (lod < 2) mesh.chamferedBlock(...turret(0,1.01,.03),1.77,.59,1.69,armor,aim,.28,.76);
    else top(0,1.01,.03,1.77,.59,1.69,armor,.76);
    finishSection(1,true);
    top(0,1.19,.79,.82,.36,.32,hull,.86);
    top(.42,1.35,-.59,.45,.28,.51,hull,.8);
    mesh.block(...turret(0,1.33,-.836),.76,.035,.056,tint,aim,1,MATERIAL.glow);
    mesh.cylinder(turret(-.25,1.58,-.34),turret(-.25,1.665,-.34),.32,.29,steel,MATERIAL.armor,sides);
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
  if (player) {
    scaleTankSection(mesh,turretStart,turret(0,IS09_TURRET_CENTER_HEIGHT,0),cos,sin,IS09_TURRET_SCALE);
  }
  mesh.localSurface(turretStart,origin,[cos,0,-sin],vertical,[sin,0,cos]);
  const pulse = vehicleDamagePulse(damage,time);
  finishVehicleDamage(mesh,start,damage,pulse,hover);
  followSlope(mesh,hullStart,tank,y+.55,hullBasis);
  finishSection();
  if (player) {
    drawIS09Guns(mesh,tank,time,detail,damage,hullBasis ?? undefined);
    finishSection();
    return;
  }
  const base = gunPivot(tank,time,false,hullBasis ?? undefined), dir = gunDirection(tank);
  const kick = vehicleRecoil(time,tank.lastShot,.17)*(tank.chassis ? .38*tank.recoilScale : .19);
  const barrel = length => base.map((value,i) => value+dir[i]*(length-kick));
  const gunStart = mesh.length, metal = MATERIAL.armor;
  const end = GUN_LENGTH-.17;
  mesh.cylinder(barrel(.58),barrel(end),.152,.112,armor,metal,sides);
  finishSection(.74);
  if (lod < 2) {
    mesh.cylinder(barrel(1.24),barrel(1.67),.181,.157,steel,metal,sides);
    mesh.cylinder(barrel(1.22),barrel(1.27),.188,.188,armor,metal,sides,false);
  }
  mesh.cylinder(barrel(end),barrel(GUN_LENGTH-.065),.165,.179,steel,metal,sides);
  mesh.cylinder(barrel(GUN_LENGTH-.066),barrel(GUN_LENGTH),.179,.162,armor,metal,sides,false);
  mesh.cylinder(barrel(GUN_LENGTH+.002),barrel(GUN_LENGTH+.003),.107,.107,dark,MATERIAL.rubber,sides);
  const gunRight = [cos,0,-sin];
  mesh.localSurface(gunStart,barrel(0),gunRight,cross(dir,gunRight),dir);
  finishVehicleDamage(mesh,gunStart,damage,0,false,null,true);
  finishSection();
}

function drawTarget(mesh, target, time, lod = 0) {
  const {x,z,hp,maxHp,core,type = 0,groundY = 0} = target;
  const start = mesh.length;
  const {platedSteel,checkerPlate,glow,paint,stone} = MATERIAL;
  const shell = [.294,.322,.353], steel = [.218,.250,.283], dark = [.094,.111,.131];
  const warning = [.69,.32,.084], amber = [.94,.41+.09*Math.sin(time*5),.10];
  const point = (u,y,v) => [x+u,groundY+y,z+v];
  const block = (u,y,v,w,h,d,color,taper = 1,material = platedSteel) =>
    mesh.block(...point(u,y,v),w,h,d,color,0,taper,material);
  const frame = (u,y,v,w,h,d,color,taper = .91) =>
    mesh.chamferedBlock(...point(u,y,v),w,h,d,color,0,Math.min(w,d)*.16,taper,platedSteel);
  const pipe = (a,b,r,s,color,sides = 10,material = platedSteel) =>
    mesh.cylinder(point(...a),point(...b),r,s,color,material,
      lod===0 ? sides : Math.max(5,Math.round(sides*(lod===1 ? .73 : .48))));
  const panel = (points,thickness,color,material = platedSteel) =>
    mesh.beveledPlate(points.map(p => point(...p)),thickness,color,material);

  block(0,0,0,4.5,.14,4.5,[.24,.25,.26],.98,stone);
  frame(0,.127,0,4.48,.143,4.48,steel,.94);
  for (const side of [-1,1]) {
    block(0,.260,1.91*side,3.43,.028,.29,dark,1,checkerPlate);
    for (const end of [-1,1]) {
      block(side*1.87,.265,end*1.51,.16,.032,.42,warning,1,paint);
    }
  }

  if (hp<=0) {
    frame(-.34,.266,.30,2.24,.31,1.62,dark,.81);
    panel([[-1.31,.31,.66],[.44,.283,.48],[.26,.62,-.11],[-1.04,.73,-.08]],.16,colorScale(shell,.56));
    pipe([.11,.31,-.09],[1.34,.42,-.91],.41,.23,colorScale(steel,.68),12);
    pipe([-.81,.32,-.42],[-1.41,.53,-.63],.092,.081,dark,8);
    mesh.localSurface(start,[x,groundY,z],[1,0,0],[0,1,0],[0,0,1]);
    return;
  }

  if (type===0) {
    frame(0,.27,-.12,2.09,1.03,1.69,steel);
    frame(0,.39,.73,1.49,.65,.43,shell,.84);
    block(0,.62,.948,.99,.23,.041,dark,.97);
    for (const side of [-1,1]) {
      block(side*.33,.723,.975,.214,.045,.025,amber,1,glow);
      pipe([side*.89,.58,-.44],[side*.20,3.66,-.16],.123,.078,shell,8);
      if (lod<2) pipe([side*.86,1.16,-.34],[-side*.32,2.62,-.14],.060,.048,steel,7);
    }
    frame(0,1.21,-.11,.64,2.24,.58,dark,.76);
    pipe([0,3.42,-.10],[0,3.78,.02],.263,.204,steel,12);
    panel([[-.74,3.52,.25],[.74,3.52,.25],[.69,4.27,.431],[-.69,4.27,.431]],.162,steel);
    panel([[-.614,3.624,.298],[.614,3.624,.298],[.570,4.153,.445],[-.570,4.153,.445]],.035,dark,checkerPlate);
    pipe([0,4.17,-.02],[0,4.53,-.02],.080,.045,steel,8);
    block(0,4.394,-.02,.098,.060,.087,amber,1,glow);
    if (lod===0) {
      for (const side of [-1,1]) {
        frame(side*.87,.45,-.42,.34,.73,.61,shell);
        for (let i=0;i<4;i++) block(side*.88,.55+i*.12,-.748,.235,.037,.043,dark);
        block(side*.42,3.68,.409,.24,.033,.023,amber,.92,glow);
      }
    }
  } else {
    const height = core ? 4.53 : 2.81, radius = core ? 1.34 : .79;
    frame(0,.268,0,(radius+.23)*2,.29,(radius+.23)*2,dark,.97);
    pipe([0,.43,0],[0,.64,0],radius+.18,radius+.10,steel,16);
    pipe([0,.61,0],[0,height,0],radius*.95,radius*.89,shell,16);
    pipe([0,height,0],[0,height+.43,0],radius*.90,radius*.60,steel,16);
    for (const y of [.81,height-.25]) {
      pipe([0,y,0],[0,y+.091,0],radius*1.03,radius*1.03,steel,16);
    }
    for (const side of [-1,1]) {
      const flank = side*(radius+.14);
      const upper = height*.86;
      pipe([flank,.55,-.14],[flank,upper,-.14],.123,.111,dark,9);
      pipe([flank,upper,-.14],[side*radius*.63,upper,-.14],.111,.111,steel,9);
      frame(flank,.27,.46,.26,.56,.39,steel);
      block(side*radius*.44,.65,radius*.89,.119,height*.67,.133,steel,.91);
      if (lod<2) {
        for (const y of [height*.37,height*.71]) {
          pipe([flank,y-.05,-.14],[flank,y+.05,-.14],.167,.167,shell,9);
        }
      }
    }
    frame(0,.56,radius*.888,radius*1.00,height*.54,.17,dark,.96);
    for (let i=0;i<(core ? 5 : 3);i++) {
      const y = .79+i*(core ? .37 : .30);
      block(0,y,radius*.89+.102,radius*(i%2 ? .66 : .76),.058,.024,amber,.96,glow);
    }
    if (lod===0) {
      const lid = height+.432;
      pipe([0,lid,0],[0,lid+.058,0],radius*.47,radius*.44,dark,12);
      block(0,lid+.06,0,radius*.53,.044,radius*.15,shell,.86);
      for (const side of [-1,1]) for (let row=0;row<4;row++) {
        block(side*radius*.36,.78+row*.161,-radius*.91,.23,.035,.078,dark);
      }
    }
  }
  mesh.localSurface(start,[x,groundY,z],[1,0,0],[0,1,0],[0,0,1]);
  const marker = (core ? 5.55 : type===0 ? 4.0 : 3.3)+.99+Math.sin(time*3.4)*.12;
  mesh.crystal(x,groundY+marker,z,.33+(hp/maxHp)*.12,.91,[1,.73,.27],time*1.16,MATERIAL.beacon);
}

function drawSupplyCrate(mesh, pack, time, detail) {
  const start = mesh.length;
  const {x,z,groundY = 0} = pack;
  const seed = Math.sin(x*17.27+z*55.33)*43758.54;
  const angle = (seed-Math.floor(seed))*.64-.32;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const wood = [.43,.34,.22], lid = [.52,.42,.28], steel = [.21,.28,.245], olive = [.36,.44,.31];
  const dark = [.096,.112,.098], green = [.31,.94,.51];
  const box = (u,y,v,w,h,d,color,material = MATERIAL.platedSteel) =>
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
  const start = mesh.length;
  const green = [.35,.88,.54], steel = [.24,.28,.307], dark = [.112,.148,.16];
  const point = (u,y,v) => [x+u,groundY+y,z+v];
  const block = (u,y,v,w,h,d,color,material = MATERIAL.platedSteel) =>
    mesh.block(...point(u,y,v),w,h,d,color,0,1,material);
  mesh.chamferedBlock(...point(0,0,0),9,.195,9,steel,0,.48,.97,MATERIAL.platedSteel);
  block(0,.182,0,7.62,.044,7.62,dark,MATERIAL.checkerPlate);
  for (const side of [-1,1]) {
    for (const offset of [-2.52,0,2.52]) {
      block(side*4.16,.186,offset,.31,.057,2.10,steel);
      block(side*4.17,.241,offset,.092,.018,1.91,green,MATERIAL.glow);
      block(offset,.186,side*4.16,2.10,.057,.31,steel);
      block(offset,.241,side*4.17,1.91,.018,.092,green,MATERIAL.glow);
    }
    for (const end of [-1,1]) {
      const u=side*4.08,v=end*4.08;
      mesh.chamferedBlock(...point(u,.173,v),.60,.68,.60,steel,0,.09,.82,MATERIAL.platedSteel);
      block(u,.666,v,.398,.149,.396,dark);
      block(u,.687,v-end*.207,.285,.066,.028,green,MATERIAL.glow);
      block(u,.836,v,.35,.038,.35,green,MATERIAL.glow);
      block(side*1.23,.226,end*.89,.16,.009,1.31,[.47,.60,.52],MATERIAL.paint);
    }
    block(0,.227,side*.325,2.62,.009,.15,[.47,.60,.52],MATERIAL.paint);
  }
  mesh.localSurface(start,[x,groundY,z],[1,0,0],[0,1,0],[0,0,1]);
  mesh.crystal(x,groundY+3.6+Math.sin(time*4)*.3,z,.75,1.8,green,time*2,MATERIAL.beacon);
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

const CAMERA_ZOOM = 1.54;
const CHASE_RETICLE_Y = .44;

class Camera {
  constructor(canvas) {
    this.canvas = canvas;
  }

  setTerrain(terrain) {
    this.battlefield?.dispose();
    this.ballisticSolids = terrain.ballisticSolids;
    this.solidIndex = indexSolids(this.ballisticSolids);
    this.cover = terrain.markers;
    this.destructibles = terrain.destructibles ?? [];
    this.surface = terrain.surface;
  }

  modelVisibility() {
    return [cameraPlanes(this,290)];
  }

  drawDestructibles(mesh) {
    if (!this.destructibles.length) return;
    const planes = cameraPlanes(this,215);
    for (const prop of this.destructibles) {
      if (prop.hp <= 0 || this.editorMoves?.has(prop.editorId)) continue;
      const shadowCaster = this.hasShadows && terrainDistanceSquared(prop,this.eye) < 80**2;
      if (shadowCaster || boundsInPlanes(prop,planes)) mesh.append(this.battlefield?.damaged.get(prop) ?? prop.vertices);
    }
  }

  camera(player, angle, cockpit, pitch = cockpit ? .086 : .256, obstructed, jumpLift = (player.groundY ?? 0)+jumpChassis(player)) {
    const {canvas} = this;
    const [x, z] = forward(angle);
    const height = (player.hover ? .54 : 0) + jumpLift;
    const sight = [x*Math.cos(pitch),-Math.sin(pitch),z*Math.cos(pitch)];
    this.reticleY = cockpit ? .5 : CHASE_RETICLE_Y;
    const viewPitch = pitch+Math.atan((1-2*this.reticleY)/CAMERA_ZOOM);
    this.right = [z, 0, -x];
    this.up = [x*Math.sin(viewPitch),Math.cos(viewPitch),z*Math.sin(viewPitch)];
    this.front = [x*Math.cos(viewPitch),-Math.sin(viewPitch),z*Math.cos(viewPitch)];
    if (cockpit) {
      this.eye = [player.x + x * .34, 2.17 + height, player.z + z * .34];
    } else {
      const pivot = [player.x,4.15+height,player.z];
      let boom = sight[1] > 0 ? Math.min(12.5,(pivot[1]-.52)/sight[1]) : 12.5;
      if (obstructed) {
        for (let length = 1.5; length <= boom; length += .4) {
          const point = pivot.map((v,i) => v-sight[i]*length);
          if ((this.surface && point[1] < this.surface.heightAt(point[0],point[2])+.45) || obstructed(...point)) {
            boom = Math.max(1.2, length - .59);
            break;
          }
        }
      }
      this.eye = pivot.map((v,i) => v-sight[i]*boom);
    }
    const aspect = canvas.clientWidth / (canvas.clientHeight || 1);
    this.zoom = [CAMERA_ZOOM / Math.max(aspect,.65),CAMERA_ZOOM];
  }

  aimRay() {
    const offset = (1-2*this.reticleY)/this.zoom[1];
    return normalized(this.front.map((value,i) => value+offset*this.up[i]));
  }

  chaseTarget(player,time) {
    if (!player || this.reticleY!==CHASE_RETICLE_Y) return null;
    return [player.x,tankRideHeight(player,time)+1.08,player.z];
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
  const shore = material === MATERIAL.cityWater ? mission.cityGeography.shoreDistance(x,z) : -liquidDistanceAt(mission,x,z);
  const close = clamp(1-range/123,0,1);
  if (material === MATERIAL.water || material === MATERIAL.cityWater) {
    const wave = Math.sin(x*.6+z*.9+time*1.87+Math.cos(z*.27-time*.49)*2.5);
    const shallow = material === MATERIAL.cityWater ? Math.exp(-cityWaterDepth(shore)*.70) : clamp(1-shore/11,0,1);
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
    if (!this.ctx) throw new Error("This browser does not support Canvas 2D.");
  }

  prepare(mission, index, terrain = makeTerrain(mission,index)) {
    this.setTerrain(terrain);
    this.terrain = new TerrainQuadtree(terrain.chunks);
    this.forestField = terrain.forestField;
    this.forestMeshes = new WeakMap();
    this.setEnvironment(mission);
  }

  setEnvironment(mission) {
    this.mission = mission;
    this.fog = mission.fog;
    this.mist = mission.mist;
    this.ambient = mission.ambient;
    this.sunlight = mission.sunlight;
    this.sun = normalized(mission.sun);
    paintSky(this.canvas, mission);
    this.canvas.style.filter = mission.exposure ? `brightness(${2 ** mission.exposure})` : "";
  }

  render(mesh, effects, time, particles = [], player) {
    const {canvas, ctx, eye, front, up, right, zoom, fog, mist} = this;
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return;
    const sample = globalThis.ironPerformance?.frame;
    if (sample) {
      sample.backend = "canvas2d";
      sample.viewport = {width,height,dpr:1};
      sample.camera = {eye:[...eye],front:[...front],zoom:[...zoom]};
    }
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
    const target = this.chaseTarget(player,time);
    const sight = target && sub(target,eye);
    const sightLength = sight ? Math.max(.1,dot(sight,sight)) : 1;
    this.terrain.visit(node => boundsInPlanes(node,planes),chunk => {
      if (this.editorMoves?.has(chunk.editorId)) return;
      const distance = terrainDistanceSquared(chunk,eye);
      const level = distance < 43**2 ? 0 : distance < 104**2 ? 1 : 2;
      staticVertices.push(chunk.ground[level],chunk.props);
      if (level === 0) staticVertices.push(chunk.details);
      if (chunk.vegetation) staticVertices.push(chunk.vegetation[vegetationLod(distance,distance<29**2 ? 0 : 1)]);
    });
    if (this.forestField) {
      const center = this.grassFocus ? [this.grassFocus[0],0,this.grassFocus[1]] : eye;
      for (const tile of this.forestField.visibleTiles(planes,center,95)) {
        let vertices = this.forestMeshes.get(tile);
        if (!vertices) {
          vertices = this.forestField.mesh(tile,2,false);
          this.forestMeshes.set(tile,vertices);
        }
        staticVertices.push(vertices);
      }
    }
    for (const vertices of [...staticVertices,mesh.vertices,effects?.vertices ?? []]) {
      for (let i = 0; i < vertices.length; i += VERTEX_SIZE * 3) {
        const material = vertices[i+9];
        if (sight && (material===MATERIAL.leaves || material===MATERIAL.foliage || material===MATERIAL.bark)) {
          const middle = eye.map((v,k) => (vertices[i+k]+vertices[i+VERTEX_SIZE+k]+vertices[i+2*VERTEX_SIZE+k])/3-v);
          const along = dot(middle,sight)/sightLength;
          if (along>0 && along<1.04 && Math.hypot(...middle.map((v,k) => v-along*sight[k]))<lerp(1,2.4,along)) continue;
        }
        const a = cameraPoint(vertices, i), b = cameraPoint(vertices, i + VERTEX_SIZE), c = cameraPoint(vertices, i + VERTEX_SIZE * 2);
        if (Math.max(a[2], b[2], c[2]) < .2 || Math.min(a[2], b[2], c[2]) > 290) continue;
        const visible = Math.min(a[2], b[2], c[2]) < .2 ? clipNear([a, b, c]) : [a, b, c];
        const points = visible.map(screenPoint);
        if (material === MATERIAL.leaves) {
          const center = [0,1].map(k => points.reduce((sum,point) => sum+point[k],0)/points.length);
          for (const point of points) {
            point[0] = lerp(center[0],point[0],.68);
            point[1] = lerp(center[1],point[1],.68);
          }
        }
        if (points.every(p => p[0] < 0) || points.every(p => p[0] > width) ||
          points.every(p => p[1] < 0) || points.every(p => p[1] > height)) continue;
        const depth = (a[2] + b[2] + c[2]) / 3;
        const range = Math.hypot((a[0]+b[0]+c[0])/3,(a[1]+b[1]+c[1])/3,depth);
        const surfaceHeight = (vertices[i+1]+vertices[i+VERTEX_SIZE+1]+vertices[i+2*VERTEX_SIZE+1])/3;
        const haze = mistAmount(range,eye[1],surfaceHeight,mist)*(material === MATERIAL.beacon ? .78 : 1);
        const normal = vertices.slice(i + 6, i + 9);
        const unlit = material >= MATERIAL.water && material <= MATERIAL.shadow || material === MATERIAL.beacon || material === MATERIAL.cityWater;
        const direct = material === MATERIAL.grass || material === MATERIAL.foliage || material === MATERIAL.leaves ?
          .28+.64*Math.abs(dot(normal,this.sun)) : Math.max(0,dot(normal,this.sun))*1.04;
        const indirect = .64+.48*clamp((normal[1]+.44)/1.28,0,1);
        let fluid;
        if (material === MATERIAL.water || material === MATERIAL.lava || material === MATERIAL.cityWater) {
          const coordinate = j => (vertices[i+j]+vertices[i+VERTEX_SIZE+j]+vertices[i+2*VERTEX_SIZE+j])/3;
          fluid = canvasLiquid(this.mission,material,coordinate(0),coordinate(2),range,time);
        }
        const wettable = material === MATERIAL.earth || material === MATERIAL.stone || material === MATERIAL.pavement ||
          material === MATERIAL.asphalt || material === MATERIAL.sidewalk || material === MATERIAL.concrete ||
          material === MATERIAL.damagedConcrete;
        const wet = wettable ? 1-(this.mission.weather?.wetness ?? 0)*.20 : 1;
        const color = fog.map((channel,j) => {
          const light = unlit ? 1 : this.ambient[j]*indirect+this.sunlight[j]*direct;
          return Math.round(clamp(lerp((fluid?.[j] ?? vertices[i+3+j])*light*wet,channel,haze),0,1)*255);
        });
        faces.push({points, depth, color});
      }
    }
    for (const p of particles) {
      const delta = [p.x-eye[0],p.y-eye[1],p.z-eye[2]];
      const depth = dot(delta,front);
      if (depth < .2 || depth > 145) continue;
      const fade = p.style.decalLimit ? particleDecalFade(delta) : 1;
      if (!fade) continue;
      const [x,y] = screenPoint([dot(delta,right),dot(delta,up),depth]);
      const size = Math.max(.58,particleSize(p)*midY*zoom[1]/depth);
      if (!p.style.decalLimit && (x+size < 0 || x-size > width || y+size < 0 || y-size > height)) continue;
      const haze = mistAmount(Math.hypot(...delta),eye[1],p.y,mist);
      const color = p.color.map((channel,i) => Math.round(clamp(lerp(channel,fog[i],haze),0,1)*255));
      const opacity = particleOpacity(p)*(1-haze*.87)*fade;
      if (p.style.decalLimit) {
        const [u,v] = particleDecalAxes(p,particleSize(p));
        const quad = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b]) =>
          cameraPoint([p.x+u[0]*a+v[0]*b,p.y+u[1]*a+v[1]*b,p.z+u[2]*a+v[2]*b],0));
        const points = clipNear(quad).map(screenPoint);
        if (points.length < 3 || points.every(point => point[0]<0) || points.every(point => point[0]>width) ||
            points.every(point => point[1]<0) || points.every(point => point[1]>height)) continue;
        faces.push({depth,color,opacity,points});
      } else faces.push({depth,color,opacity,particle:p,x,y,size});
    }
    faces.sort((a, b) => b.depth - a.depth);
    if (sample) sample.counts.canvasFaces = faces.length;
    ctx.clearRect(0, 0, width, height);
    ctx.lineWidth = .85;
    for (const {points,color,opacity,particle,x,y,size} of faces) {
      if (particle) {
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.fillStyle = `rgb(${color.join(",")})`;
        const {shape} = particle.style;
        if ((shape <= 1 || shape === 6 || shape === 10) && ctx.createRadialGradient) {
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
          if (shape === 4 || shape === 11 || particle.style.advected) {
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
      if (opacity === undefined) {
        ctx.strokeStyle = ctx.fillStyle;
        ctx.stroke();
        ctx.fill();
      } else {
        ctx.save();
        ctx.globalAlpha = opacity;
        ctx.fill();
        ctx.restore();
      }
    }
  }
}
