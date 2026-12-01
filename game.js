"use strict";

const get = id => document.getElementById(id);
const canvas = get("scene");
const fpsLabel = get("fps");
const radar = get("radar").getContext("2d");
radar.setTransform(2,0,0,2,0,0);
const weaponButtons = WEAPONS.map(({name,info,color},index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.weapon = index;
  button.title = info;
  button.setAttribute("aria-label",`${index+1}. ${name}. ${info}`);
  button.style.setProperty("--weapon-color",`rgb(${color.map(value => Math.round(value*255)).join(",")})`);
  button.innerHTML = `<kbd>${index+1}</kbd><span>${name}</span>`;
  get("weapon-bank").append(button);
  return button;
});
const audioButtons = [...document.querySelectorAll(".audio")];
const musicButtons = [...document.querySelectorAll(".music")];
const keys = new Set();
const pointer = {firing: false, drag: null, lastMouse: null, locked: false, unlockedAt: -Infinity};

function recall(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Games can still be played with storage disabled. */ }
}

const savedMissions = recall("iron-surge-completed", []);
const completed = new Set(Array.isArray(savedMissions) ? savedMissions.filter(i => Number.isInteger(i) && missions[i]) : []);
let muted = recall("iron-surge-muted",false) === true;
let musicOff = recall("iron-surge-music-off",false) === true;
const sound = new GameAudio(muted,musicOff);
let selected = 0;
let renderer;
let session;
let state = "menu";
let previousTime = 0;
let fpsStarted = null;
let fpsFrames = 0;
let raf;
let afterDialog;

function soundBlocked(source) {
  const eye = sound.ear;
  const delta = sub(source,eye);
  const length = Math.hypot(...delta);
  if (!renderer?.surface || length < 3) return false;
  const direction = delta.map(v => v/length);
  const probe = eye.map((v,i) => v+direction[i]*.55);
  const range = length-1.45;
  if (renderer.surface.hit(probe,direction,range) !== null) return true;
  return [...solidsOnPath(renderer.solidIndex,probe,direction,range)].some(({min,max}) =>
    rayBox(probe,direction,min,max,range) < range);
}

function play(effect,source) {
  if (muted || sound.ctx?.state !== "running") return;
  sound.effect(effect,source,source ? soundBlocked(source) : false);
}

function updateVehicleAudio() {
  if (muted || sound.ctx?.state !== "running" || session.time < (session.nextEngineAudio ?? 0)) return;
  session.nextEngineAudio = session.time+.075;
  const {player,enemies} = session;
  const nearEnemies = enemies.filter(unit => unit.hp > 0 && near(unit,player,65))
    .sort((a,b) => distance(a,player)-distance(b,player)).slice(0,2);
  const danger = nearEnemies[0] ? clamp(1-distance(nearEnemies[0],player)/54,0,1) : 0;
  sound.intensity = lerp(sound.intensity,danger,.18);
  sound.vehicles([player,...nearEnemies].map(unit => {
    const position = [unit.x,tankRideHeight(unit,session.time)+.62,unit.z];
    return {id:unit,position,speed:unit === player ? Math.abs(player.speed) : unit.lastSpeed ?? 0,hover:unit.hover,
      air:unit.jump?.stage === "air",wet:inHazard(unit.x,unit.z),occluded:unit !== player && soundBlocked(position)};
  }));
}

function updateAudio() {
  for (const button of audioButtons) {
    button.setAttribute("aria-pressed", String(muted));
    button.setAttribute("aria-label", muted ? "Włącz dźwięk" : "Wycisz dźwięk");
    button.querySelector("span").textContent = muted ? "DŹWIĘK WYŁ." : "DŹWIĘK WŁ.";
  }
  for (const button of musicButtons) {
    button.setAttribute("aria-pressed",String(musicOff));
    button.setAttribute("aria-label",musicOff ? "Włącz muzykę" : "Wycisz muzykę");
    button.querySelector("span").textContent = musicOff ? "MUZYKA WYŁ." : "MUZYKA WŁ.";
  }
}

const missionButtons = missions.map((mission, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mission";
  button.innerHTML = `<span class="mission-art" aria-hidden="true"></span><span><small>SEKTOR 0${i + 1}</small><strong>${mission.name}</strong><span class="terrain">${mission.terrain}</span></span><b class="mission-mark" aria-hidden="true"></b>`;
  button.style.setProperty("--art", `url("${mission.art}")`);
  button.addEventListener("click", () => {
    selected = i;
    sound.setScene("menu",selected);
    sound.unlock();
    updateMenu();
  });
  get("mission-list").append(button);
  return button;
});

function updateMenu() {
  get("progress").textContent = `${completed.size} / ${missions.length} UKOŃCZONO`;
  missionButtons.forEach((button, i) => {
    button.setAttribute("aria-pressed", String(selected === i));
    button.setAttribute("aria-label", `${missions[i].name}, ${missions[i].terrain}${completed.has(i) ? ", ukończono" : ""}`);
    button.querySelector("b").textContent = completed.has(i) ? "✓" : selected === i ? "›" : "";
  });
  get("launch").setAttribute("aria-label", `Rozpocznij misję: ${missions[selected].name}`);
}

function resetInput() {
  keys.clear();
  pointer.firing = false;
  pointer.drag = null;
  pointer.lastMouse = null;
}

function startMission(index) {
  selected = index;
  cancelAnimationFrame(raf);
  resetInput();
  const mission = missions[index];
  const player = {x: mission.start[0], z: mission.start[1], angle: 0, aim: 0, hp: 100, speed: 0, hover: false,
    sinkDepth:0, weapon: 0, ammo: 8, cooldown: 0, jump: {stage:"ground",time:0,height:0,vy:0,vx:0,vz:0}};
  session = {
    mission, player, time: 0, cameraAngle: 0, cameraPitch: .256, cameraLift: 0, fullMap: false, lookAngle: 0, lookPitch: .256, cockpit: false, kills: 0, damage: 0,
    targets: mission.targets.map(([x, z], i) => {
      const core = mission.lava && i === mission.targets.length-1;
      const hp = core ? 150 : 88;
      return {x, z, hp, maxHp: hp, core, type: mission.targetType ?? index};
    }),
    enemies: mission.enemies.map(([x,z,type],i) => {
      const profile = ENEMY_TYPES[type];
      const vehicle = enemyVehicleSpec(type,`${index}:${type}:${x}:${z}:${i}`,profile);
      return {x,z,profile,weapon:profile.weapon,hover:profile.hover,angle:Math.PI,aim:Math.PI,
        hp:profile.hp*4,cooldown:.9+(i%5)*.31,weave:i%2 ? 1 : -1,vehicle};
    }),
    supplies: mission.supplies.map(([x,z]) => ({x, z, used: false})),
    exit: {x: mission.exit[0], z: mission.exit[1]},
    shots: [], beams: [], wrecks: new Wreckage(), particles: new ParticleSystem(mission), mesh: new Mesh(), effects: new Mesh(), focus: null, hint: mission.hint, hintExpires: 6
  };
  get("launcher").hidden = true;
  get("game").hidden = false;
  get("overlay").hidden = true;
  get("radar").classList.toggle("expanded",false);
  get("hud-mission").textContent = mission.name;
  try {
    if (!renderer) {
      const gl = canvas.getContext("webgl", {alpha: true, antialias: true});
      renderer = gl ? new Renderer(canvas, gl) : new CanvasRenderer(canvas);
    }
    renderer.prepare(mission,index);
    session.particles.floor = renderer.surface;
    for (const entity of [...session.targets,...session.supplies,session.exit]) {
      entity.groundY = renderer.surface.heightAt(entity.x,entity.z);
    }
    updateRide(player,1);
    for (const unit of session.enemies) updateRide(unit,1);
    updateCamera(1);
  } catch (error) {
    console.error(error);
    openDialog("error", "BŁĄD GRAFIKI", "Grafika niedostępna", "Przeglądarka nie udostępniła trybu graficznego potrzebnego do uruchomienia gry.", "SPRÓBUJ PONOWNIE", () => startMission(index));
    return;
  }
  state = "playing";
  canvas.focus();
  sound.setScene("playing",index);
  sound.unlock();
  previousTime = performance.now();
  resetFps();
  raf = requestAnimationFrame(frame);
}

function showMenu() {
  state = "menu";
  sound.setScene("menu",selected);
  cancelAnimationFrame(raf);
  resetInput();
  get("game").hidden = true;
  get("overlay").hidden = true;
  get("launcher").hidden = false;
  updateMenu();
  get("launch").focus();
}

function openDialog(kind, kicker, title, description, action, onAction) {
  state = kind;
  sound.setScene(kind,selected);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  resetInput();
  get("dialog-kicker").textContent = kicker;
  get("dialog-title").textContent = title;
  get("dialog-info").textContent = description;
  get("dialog-action").textContent = action;
  afterDialog = onAction;
  get("overlay").hidden = false;
  get("dialog-action").focus();
}

function pause() {
  if (state !== "playing") return;
  cancelAnimationFrame(raf);
  openDialog("paused", `SEKTOR 0${selected + 1}`, "Pauza", "Wznów misję, aby wrócić na pole walki.", "WZNÓW MISJĘ", resume);
}

function resume() {
  state = "playing";
  sound.setScene("playing",selected);
  sound.unlock();
  previousTime = performance.now();
  resetFps();
  get("overlay").hidden = true;
  canvas.focus();
  raf = requestAnimationFrame(frame);
}

function endMission(success) {
  if (success) {
    completed.add(selected);
    save("iron-surge-completed", [...completed]);
    play("success");
    const next = selected + 1;
    const last = next === missions.length;
    openDialog("success", last ? "OPERACJA ZAKOŃCZONA" : "UDANA EWAKUACJA", last ? "Pas zabezpieczony" : "Misja wykonana",
      `Cele zniszczone: ${session.targets.length}. Pokonane jednostki: ${session.kills}.`,
      last ? "WYBIERZ MISJĘ" : "NASTĘPNA MISJA", last ? showMenu : () => startMission(next));
  } else {
    const drowned = session.player.drowned;
    if (!drowned) play("explosion",gunPivot(session.player,session.time));
    const reason = drowned ? "Czołg zatonął. Do przeprawy użyj mostu lub trybu poduszkowca (Q)." :
      "Twój czołg został zniszczony. Możesz ponownie rozpocząć tę misję.";
    openDialog("failure", "UTRACONO POJAZD", "Misja nieudana", reason,
      "POWTÓRZ MISJĘ", () => startMission(selected));
  }
}

function hint(text, length = 2.4) {
  session.hint = text;
  session.hintExpires = session.time + length;
}

function inHazard(x,z) {
  return hazardAt(session.mission,x,z);
}

function blocked(x,z,pad = 0,y = 1) {
  return nearbySolids(renderer.solidIndex,x,z).some(({min,max,prop}) => (!prop || prop.hp > 0) && x > min[0]-pad && x < max[0]+pad &&
    z > min[2]-pad && z < max[2]+pad && y > min[1]-.08 && y < max[1]);
}

function playerHullBlocked(x,y,z,angle) {
  const [sin,cos] = forward(angle);
  const [width,,length] = IS09_HULL_SCALE;
  const halfWidth = 1.61*width, halfLength = 1.82*length;
  const cx = Math.abs(cos), sz = Math.abs(sin);
  const extentX = cx*halfWidth+sz*halfLength;
  const extentZ = sz*halfWidth+cx*halfLength;
  const solids = solidsOnPath(renderer.solidIndex,[x-extentX,y,z-extentZ],[2*extentX,0,2*extentZ],1);
  for (const {min,max} of solids) {
    if (y < min[1]-.08 || y >= max[1]) continue;
    const a = (max[0]-min[0])*.5, b = (max[2]-min[2])*.5;
    const dx = min[0]+a-x, dz = min[2]+b-z;
    if (Math.abs(dx) < extentX+a && Math.abs(dz) < extentZ+b &&
        Math.abs(dx*cos-dz*sin) < halfWidth+a*cx+b*sz &&
        Math.abs(dx*sin+dz*cos) < halfLength+a*sz+b*cx) return true;
  }
  return false;
}

function move(unit, dx, dz, isPlayer) {
  const edge = missionRadius(session.mission)-3;
  const collide = (x, z) => {
    if (Math.abs(x) > edge || Math.abs(z) > edge) return true;
    const floor = renderer.surface.heightAt(x,z);
    const air = isPlayer && unit.jump.stage === "air";
    const altitude = air ? unit.jump.altitude : floor;
    if (air && floor > altitude+.25) return true;
    if (isPlayer ? playerHullBlocked(x,altitude+.08,z,unit.angle) : blocked(x,z,1.24,altitude+.08)) return true;
    if (!isPlayer && !unit.hover && inHazard(x,z) && !inHazard(unit.x,unit.z)) return true;
    const targets = session.targets.some(target => target.hp > 0 && near({x, z}, target, 2.63));
    if (targets) return true;
    if (isPlayer) return session.enemies.some(enemy => enemy.hp > 0 && near({x, z}, enemy, 2.48));
    return near({x, z}, session.player, 2.55) || session.enemies.some(enemy => enemy !== unit && enemy.hp > 0 && near({x,z}, enemy, 2.10));
  };
  const x = unit.x, z = unit.z;
  if (!collide(unit.x + dx, unit.z)) unit.x += dx;
  if (!collide(unit.x, unit.z + dz)) unit.z += dz;
  return Math.hypot(x - unit.x, z - unit.z);
}

function shoot(unit, enemy = false) {
  if (!enemy && unit.sinkDepth>1.46) return;
  const weapon = WEAPONS[unit.weapon];
  if (!enemy && unit.ammo < weapon.cost) {
    unit.weapon = 0;
    hint("Brak ładunków. Przełączono na działo.");
    return;
  }
  if (!enemy) unit.ammo -= weapon.cost;
  const side = unit.nextBarrel ?? -1;
  const direction = gunDirection(unit);
  const firing = enemy ? enemyFiringPose(unit,session.time) : null;
  const base = firing?.base ?? is09GunBase(unit,session.time,side);
  const gunLength = firing?.length ?? PLAYER_GUN_LENGTH;
  const muzzle = firing?.muzzle ?? base.map((v,i) => v+direction[i]*gunLength);
  const {profile} = unit;
  const color = enemy && unit.weapon === 0 ? [1,.29,.16] : weapon.color;
  const velocity = enemy && unit.weapon === 0 ? 34 : weapon.speed;
  const range = enemy ? Math.min(weapon.range,profile.range+(weapon.pierce ? 0 : 16)) : weapon.range;
  const power = enemy ? profile.damage : weapon.damage;
  unit.lastShot = session.time;
  if (!enemy) {
    unit.lastBarrel = side;
    unit.nextBarrel = -side;
  }
  unit.cooldown = enemy ? profile.reload : weapon.reload;
  const energized = weapon.effect !== "shot" && weapon.effect !== "grenade";
  session.particles.muzzle(muzzle,direction,color,energized,enemy);
  play(weapon.effect,muzzle);
  if (weapon.pierce) {
    fireBeam({weapon,bearing:direction,color,power,enemy},base,muzzle,range);
    return;
  }
  const [x,y,z] = muzzle;
  const shot = {x,y,z,bearing:direction,velocity,enemy,weapon,color,power,life:range/velocity,nextTrail:0};
  if (weapon.gravity) shot.motion = direction.map(value => value*velocity);
  const close = traceShot(base,direction,gunLength,enemy);
  if (close) impact(shot,close);
  else session.shots.push(shot);
}

function fireBeam(shot, base, muzzle, range) {
  const {bearing,color,enemy,weapon} = shot;
  const pierced = new Set();
  let end = base.map((v,i) => v+bearing[i]*range);
  for (let i=0;i<=weapon.pierce;i++) {
    const hit = traceShot(base,bearing,range,enemy,pierced);
    if (!hit) break;
    impact(shot,hit);
    if (!hit.unit || hit.structure || enemy || i === weapon.pierce) {
      end = hit.point;
      break;
    }
    pierced.add(hit.unit);
    shot.power *= .74;
  }
  const start = dot(sub(end,muzzle),bearing) > 0 ? muzzle : base;
  session.beams.push({start,end,color,expires:session.time+.24});
}

function chilled(unit) {
  return session.time < (unit.chilledUntil ?? 0);
}

function hurtPlayer(amount) {
  session.player.hp = Math.max(0, session.player.hp - amount);
  if (session.damage < .18) play("damage");
  session.damage = .46;
}

function entityLod(entity,eye,close,medium) {
  const {x,z,groundY = 0} = entity;
  const distance = (x-eye[0])**2+(groundY-eye[1])**2+(z-eye[2])**2;
  return distance < close**2 ? 0 : distance < medium**2 ? 1 : 2;
}

function damageUnit(unit, amount, isTarget, impactPoint) {
  if (unit.hp <= 0) return;
  unit.hp = Math.max(0,unit.hp-amount);
  if (unit.hp > 0) return;
  const height = isTarget ? unit.groundY ?? 0 : tankRideHeight(unit,session.time);
  const blast = [unit.x,height+1.35,unit.z];
  session.particles.explosion(blast,isTarget);
  play("explosion",blast);
  if (isTarget) {
    const remaining = session.targets.filter(target => target.hp > 0).length;
    hint(remaining ? `Cel zniszczony. Pozostało: ${remaining}.` : "Wszystkie cele zniszczone. Jedź do zielonej strefy ewakuacji.", 5);
  } else {
    session.wrecks.burst(unit,session.time,entityLod(unit,renderer.eye,23,65),impactPoint);
    delete unit.vehicleMeshes;
    session.kills++;
    if (session.kills % 2 === 0) session.supplies.push({x:unit.x,z:unit.z,groundY:unit.groundY,used:false});
  }
}

function rayBox(start, ray, min, max, range) {
  let near = 0;
  let far = range;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ray[i]) < 1e-6) {
      if (start[i] < min[i] || start[i] > max[i]) return Infinity;
      continue;
    }
    const a = (min[i] - start[i]) / ray[i];
    const b = (max[i] - start[i]) / ray[i];
    near = Math.max(near, Math.min(a,b));
    far = Math.min(far, Math.max(a,b));
    if (near > far) return Infinity;
  }
  return near;
}

function traceShot(start, ray, range, enemy = false, excluded) {
  let best = range;
  let contact = null;
  const accept = (d, surface, normal, unit = null, structure = false, prop = null) => {
    best = d;
    contact = {point: start.map((value,i) => value + ray[i]*d),unit,structure,surface,normal,prop};
  };
  const box = (origin,direction,min,max,unit = null,structure = false,toWorld = v => v,prop = null) => {
    const d = rayBox(origin,direction,min,max,best);
    if (d > best) return;
    const normal = [0,0,0];
    let shortest = Infinity;
    let axis = 1, side = 1;
    for (let i=0;i<3;i++) {
      const p = origin[i] + direction[i]*d;
      const sign = direction[i] > 0 ? -1 : 1;
      const gap = Math.abs(p - (sign < 0 ? min[i] : max[i]));
      if (gap < shortest && Math.abs(direction[i]) > 1e-6) {
        shortest = gap;
        axis = i;
        side = sign;
      }
    }
    normal[axis] = side;
    accept(d,unit ? "armor" : "metal",toWorld(normal),unit,structure,prop);
  };
  const floor = renderer.surface.hit(start,ray,range);
  if (floor !== null) {
    const x = start[0]+ray[0]*floor, z = start[2]+ray[2]*floor;
    accept(floor,session.particles.surface(x,z),renderer.surface.normalAt(x,z));
  }
  for (const {min,max,prop} of solidsOnPath(renderer.solidIndex,start,ray,range)) {
    box(start,ray,min,max,null,false,undefined,prop);
  }
  if (!enemy) {
    for (const t of session.targets) {
      if (t.hp <= 0 || excluded?.has(t)) continue;
      const radius = t.core ? 1.62 : t.type === 0 ? 1.15 : 1.1;
      const height = t.core ? 5.05 : t.type === 0 ? 4.51 : 3.41;
      const base = t.groundY ?? 0;
      box(start,ray,[t.x-2.25,base,t.z-2.25],[t.x+2.25,base+.28,t.z+2.25],t,true);
      box(start,ray,[t.x-radius,base+.28,t.z-radius],[t.x+radius,base+height,t.z+radius],t,true);
    }
  }
  for (const unit of enemy ? [session.player] : session.enemies) {
    if (unit.hp <= 0 || excluded?.has(unit)) continue;
    const basis = tankBasis(unit);
    const translation = [unit.x,tankRideHeight(unit,session.time)+.55,unit.z];
    const local = basis.map(axis => dot(sub(start,translation),axis));
    local[1] += .55;
    const direction = basis.map(axis => dot(ray,axis));
    const toWorld = ([x,y,z]) => basis[0].map((v,i) => v*x+basis[1][i]*y+basis[2][i]*z);
    if (enemy) {
      const [width,height,length] = IS09_HULL_SCALE;
      box(local,direction,[-1.65*width,0,-1.89*length],[1.65*width,.87*height,1.89*length],unit,false,toWorld);
      box(local,direction,[-1.18*width,.60*height,-1.5*length],[1.18*width,1.01*height,1.43*length],unit,false,toWorld);

      const yaw = unit.aim-unit.angle;
      const cos = Math.cos(yaw), sin = Math.sin(yaw);
      const turretLocal = ([x,y,z]) => [x*cos-z*sin,y,x*sin+z*cos];
      const turretWorld = ([x,y,z]) => toWorld([x*cos+z*sin,y,-x*sin+z*cos]);
      const [turretWidth,turretHeight,turretLength] = IS09_TURRET_SCALE;
      const deck = IS09_TURRET_CENTER_HEIGHT;
      box(turretLocal([local[0],local[1],local[2]-IS09_TURRET_OFFSET]),turretLocal(direction),
        [-1.28*turretWidth,IS09_GUN_HEIGHT+(1.01-deck)*turretHeight,-1.18*turretLength],
        [1.28*turretWidth,IS09_GUN_HEIGHT+(1.68-deck)*turretHeight,1.02*turretLength],unit,false,turretWorld);
    } else if (unit.vehicle) {
      const [w,h,l] = unit.vehicle.scale;
      box(local,direction,[-1.94*w,unit.hover ? .13*h : 0,-4.24*l],[1.94*w,1.43*h,4.25*l],unit,false,toWorld);
      const yaw = unit.aim-unit.angle, cos = Math.cos(yaw), sin = Math.sin(yaw);
      const turn = ([x,y,z]) => [x*cos-z*sin,y,x*sin+z*cos];
      const turnBack = ([x,y,z]) => toWorld([x*cos+z*sin,y,-x*sin+z*cos]);
      const crown = unit.vehicle.profile === "cerberus" ? 2.92 : 2.47;
      box(turn([local[0],local[1],local[2]-IS09_TURRET_OFFSET*l]),turn(direction),
        [-1.27*w,1.40*h,-2.02*l],[1.27*w,crown*h,1.89*l],unit,false,turnBack);
    } else {
      box(local,direction,[-1.61,0,-1.83],[1.61,.95,1.83],unit,false,toWorld);
      box(local,direction,[-.83,.9,-.85],[.83,1.66,.85],unit,false,toWorld);
    }
  }
  return contact;
}

function applyWeaponDamage(shot, unit, structure, amount, point) {
  if (unit.hp <= 0) return;
  if (shot.weapon.chill && !structure) {
    const duration = shot.weapon.chill*(shot.enemy ? .64 : 1);
    unit.chilledUntil = Math.max(unit.chilledUntil ?? 0,session.time+duration);
  }
  if (shot.enemy) hurtPlayer(amount);
  else damageUnit(unit,amount*(structure ? shot.weapon.structure ?? 1 : 1),structure,point);
}

function damageScenery(prop,amount) {
  if (prop.hp <= 0) return;
  prop.hp = Math.max(0,prop.hp-amount);
  if (prop.hp > 0) return;
  const blast = [prop.x,prop.groundY+.6+Math.min(3,prop.height*.3),prop.z];
  session.wrecks.burstScenery(prop);
  session.particles.explosion(blast,prop.height > 8);
  play("explosion",blast);
}

function splashDamage(shot, hit) {
  const {player,targets,enemies} = session;
  const candidates = shot.enemy ? [player] : [...targets,...enemies];
  const origin = hit.point.map((value,i) => value+hit.normal[i]*.18);
  const blastAt = point => {
    const offset = sub(point,origin);
    const range = Math.hypot(...offset);
    if (range >= shot.weapon.splash) return 0;
    const direction = normalized(offset);
    if (range > .22 && (renderer.surface.hit(origin,direction,range) !== null ||
      [...solidsOnPath(renderer.solidIndex,origin,direction,range)].some(({min,max}) =>
        rayBox(origin,direction,min,max,range) < range-.035))) return 0;
    return shot.power*.78*(1-range/shot.weapon.splash);
  };
  for (const unit of candidates) {
    if (unit === hit.unit || unit.hp <= 0) continue;
    const structure = targets.includes(unit);
    const height = structure ? (unit.groundY ?? 0)+1.25 : tankRideHeight(unit,session.time)+.7;
    const amount = blastAt([unit.x,height,unit.z]);
    if (amount > 0) applyWeaponDamage(shot,unit,structure,amount,origin);
  }
  for (const prop of renderer.destructibles) {
    if (prop === hit.prop || prop.hp <= 0) continue;
    const point = origin.map((value,i) => clamp(value,prop.min[i],prop.max[i]));
    const amount = blastAt(point);
    if (amount > 0) damageScenery(prop,amount);
  }
}

function impact(shot, hit) {
  const {weapon,bearing,color} = shot;
  if (hit.unit) applyWeaponDamage(shot,hit.unit,hit.structure,shot.power,hit.point);
  if (hit.prop) damageScenery(hit.prop,shot.power*(weapon.structure ?? 1));
  if (weapon.splash) splashDamage(shot,hit);
  session.particles.impact(hit.point,hit.normal,hit.surface,bearing,color,weapon.effect !== "shot" && !weapon.gravity);
  session.particles.weaponImpact(weapon,hit.point,hit.normal);
  play(weapon.gravity ? "grenade-impact" : weapon.splash ? "plasma-impact" : hit.surface,hit.point);
}

function updateShots(dt) {
  const alive = [];
  for (const shot of session.shots) {
    const step = Math.min(dt,shot.life);
    if (shot.motion) {
      const movement = shot.motion.slice();
      movement[1] -= shot.weapon.gravity*step*.5;
      shot.bearing = normalized(movement);
      shot.velocity = Math.hypot(...movement);
      shot.motion[1] -= shot.weapon.gravity*step;
    }
    const travel = shot.velocity*step;
    const hit = traceShot([shot.x,shot.y,shot.z],shot.bearing,travel,shot.enemy);
    shot.life -= dt;
    if (hit) {
      impact(shot,hit);
      continue;
    }
    const [x,y,z] = shot.bearing;
    shot.x += x*travel;
    shot.y += y*travel;
    shot.z += z*travel;
    const position = [shot.x,shot.y,shot.z];
    if (shot.life <= 0) {
      if (shot.motion) impact(shot,{point:position,normal:[0,1,0],surface:"armor"});
      continue;
    }
    if (session.time >= shot.nextTrail) {
      if (shot.weapon.effect === "plasma") {
        session.particles.add("fire",position,[0,.25,0],.24,.43,shot.color,.68);
        shot.nextTrail = session.time+.047;
      } else if (shot.motion) {
        session.particles.add("smoke",position,[x*.25,.33,z*.25],.11,.44,FX_SMOKE,.49);
        shot.nextTrail = session.time+.066;
      }
    }
    alive.push(shot);
  }
  session.shots = alive;
  session.beams = session.beams.filter(beam => beam.expires > session.time);
}

function jumpFromTracks() {
  const {player} = session;
  if (player.hover || player.jump.stage !== "ground" || inHazard(player.x,player.z)) return;
  player.jump.stage = "prepare";
  player.jump.time = 0;
}

function updateRide(unit,dt) {
  const surface = renderer.surface;
  const {x,z,angle,hover,jump} = unit;
  const [fx,fz] = forward(angle);
  const longitudinal = unit===session.player ? 2.65 : 1.45;
  const transverse = unit===session.player ? 1.40 : 1.09;
  unit.groundY = surface.heightAt(x,z);
  const fore = surface.heightAt(x+fx*longitudinal,z+fz*longitudinal)-surface.heightAt(x-fx*longitudinal,z-fz*longitudinal);
  const side = surface.heightAt(x+fz*transverse,z-fx*transverse)-surface.heightAt(x-fz*transverse,z+fx*transverse);
  const grip = jump?.stage === "air" ? 0 : hover ? .52 : 1;
  const rate = Math.min(1,dt*(hover ? 7 : 15));
  unit.groundPitch = lerp(unit.groundPitch ?? 0,-Math.atan(fore/(2*longitudinal))*grip,rate);
  unit.groundRoll = lerp(unit.groundRoll ?? 0,Math.atan(side/(2*transverse))*grip,rate);
}

function touchDown(player) {
  const jump = player.jump;
  if (jump.stage !== "air") return;
  jump.height = Math.max(0,jump.altitude-player.groundY);
  if (jump.height > .0001 || jump.vy >= 0) return;
  Object.assign(jump,{stage:"land",time:0,height:0,vy:0,vx:0,vz:0});
  session.particles.trackThrust(player,true);
  play("landing",[player.x,player.groundY+.28,player.z]);
}

function updateJump(player,dt) {
  const jump = player.jump;
  if (jump.stage === "ground") return;
  if (jump.stage === "land") {
    jump.time += dt;
    if (jump.time >= JUMP_LAND) jump.stage = "ground";
    return;
  }
  if (jump.stage === "prepare") {
    jump.time += dt;
    if (jump.time < JUMP_PREPARE) return;
    if (inHazard(player.x,player.z)) {
      jump.stage = "ground";
      return;
    }
    dt = jump.time - JUMP_PREPARE;
    const [dx,dz] = forward(player.angle);
    Object.assign(jump,{stage:"air",time:0,height:0,altitude:player.groundY,vy:JUMP_LAUNCH,vx:dx*player.speed,vz:dz*player.speed});
    session.particles.trackThrust(player,false);
    play("takeoff",[player.x,player.groundY+.28,player.z]);
  }
  jump.time += dt;
  jump.altitude += jump.vy*dt-JUMP_GRAVITY*dt*dt*.5;
  jump.vy -= JUMP_GRAVITY*dt;
  touchDown(player);
}

function updateSinking(player,dt) {
  const {mission,particles} = session;
  const water = !mission.lava && inHazard(player.x,player.z);
  const sinking = water && !player.hover && player.jump.stage!=="air";
  const depth = player.sinkDepth ?? 0;
  if (!sinking) {
    player.sinkDepth = water ? Math.max(0,depth-dt*3.35) : 0;
    return;
  }
  if (depth===0) {
    const contact = [player.x,-.075,player.z];
    particles.splash(contact,[0,1,0],21,1.37);
    play("water",contact);
    hint("Czołg tonie. Włącz poduszkowiec klawiszem Q albo zawróć.",3.1);
  }
  const shore = -liquidDistanceAt(mission,player.x,player.z);
  const target = .24+3.08*smoothMotion((shore-.10)/3.2);
  player.sinkDepth = depth < target ? Math.min(target,depth+dt*(.91+depth*.37)) : Math.max(target,depth-dt*2.35);
  player.groundPitch = lerp(player.groundPitch,Math.min(.22,player.sinkDepth*.084),Math.min(1,dt*7));
  if (player.sinkDepth>=3.16) {
    player.drowned = true;
    player.hp = 0;
  }
}

function cockpitView() {
  return session.cockpit && !(session.player.sinkDepth>.12);
}

function updatePlayer(dt) {
  const {player} = session;
  const key = (...codes) => Number(codes.some(code => keys.has(code)));
  const turn = key("KeyD", "ArrowRight") - key("KeyA", "ArrowLeft");
  const drive = key("KeyW", "ArrowUp") - key("KeyS", "ArrowDown");
  updateJump(player,dt);
  const {jump} = player;
  const airborne = jump.stage === "air";
  const flooded = !airborne && inHazard(player.x,player.z) && !player.hover;
  const mobility = chilled(player) ? .56 : 1;
  let yaw = turn*dt*mobility*(player.hover ? 1.66 : airborne ? .95 : 2.12);
  const ride = airborne ? jump.altitude : player.groundY;
  if (yaw && playerHullBlocked(player.x,ride+.08,player.z,player.angle+yaw)) yaw = 0;
  player.angle += yaw;
  const [fx,fz] = forward(player.angle);
  let vx = jump.vx, vz = jump.vz;
  if (!airborne) {
    const top = flooded ? lerp(3.2,1.03,clamp((player.sinkDepth ?? 0)/2.4,0,1)) : player.hover ? 24 : 17;
    const grade = player.hover ? 1 : clamp(1+Math.sin(player.groundPitch)*drive*.72,.70,1.10);
    const desired = drive*top*grade*mobility*(drive < 0 ? .64 : 1);
    player.speed = lerp(player.speed,desired,Math.min(1,dt*(player.hover ? 3.25 : 6)));
    vx = fx*player.speed;
    vz = fz*player.speed;
  }
  const traveled = move(player,vx*dt,vz*dt,true);
  updateRide(player,dt);
  touchDown(player);
  updateSinking(player,dt);
  if (player.drowned) return;
  if (jump.stage !== "air") {
    player.track = (player.track ?? 0) + traveled*Math.sign(player.speed);
    if (!player.hover) player.trackTurn = (player.trackTurn ?? 0)+yaw*1.235*IS09_HULL_SCALE[0];
    session.particles.wake(player,traveled,player.speed,session.time);
    if (!player.hover && inHazard(player.x,player.z) && session.mission.lava) hurtPlayer(11*dt);
  }
  updateCamera(dt);

  updateAim();
  player.cooldown = Math.max(0, player.cooldown - dt);
  if (player.cooldown === 0 && (keys.has("KeyF") || pointer.firing)) shoot(player);
}

function look(dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  session.lookAngle = angleDelta(session.lookAngle + dx * .0032, 0);
  session.lookPitch = clamp(session.lookPitch + dy * .0026, -.82, .86);
}

function updateCamera(dt) {
  const response = Math.min(1, dt * 21);
  session.cameraAngle += angleDelta(session.lookAngle, session.cameraAngle) * response;
  session.cameraPitch = lerp(session.cameraPitch, session.lookPitch, response);
  const {player} = session, cockpit = cockpitView();
  const lift = player.groundY+jumpChassis(player)-Math.min(.58,player.sinkDepth ?? 0);
  session.cameraLift = lerp(session.cameraLift,lift,Math.min(1,dt*13));
  renderer.camera(player, session.cameraAngle, cockpit, session.cameraPitch - (cockpit ? .155 : 0),
    (x,y,z) => blocked(x,z,.28,y), cockpit ? lift+.66 : session.cameraLift);
  sound.listener(renderer.eye,renderer.front,renderer.up);
}

function updateAim() {
  const {player} = session;
  const ray = renderer.aimRay();
  const origin = renderer.eye;
  const hit = traceShot(origin,ray,145);
  session.focus = hit?.unit ?? hit?.prop ?? null;
  const target = hit?.point ?? origin.map((value,i) => value + ray[i]*145);
  const delta = sub(target,gunPivot(player,session.time));
  const direction = dot(delta,ray) > .25 ? delta : ray;
  const horizontal = Math.hypot(direction[0],direction[2]);
  player.aim = Math.atan2(direction[0],direction[2]);
  const desired = aimElevation(direction[1],horizontal,WEAPONS[player.weapon],PLAYER_GUN_LENGTH);
  player.elevation = clampIS09Depression(player,desired);
  session.aimLimited = player.elevation>desired+1e-5;
  if (session.aimLimited) session.focus = null;
}

function updateEnemies(dt) {
  const {player,enemies,time} = session;
  for (const unit of enemies) {
    if (unit.hp <= 0) continue;
    const {profile,weave} = unit;
    const mobility = chilled(unit) ? .52 : 1;
    unit.cooldown -= dt;
    const range = distance(unit,player);
    if (range > profile.range+16) {
      unit.warning = null;
      unit.lastSpeed = 0;
      continue;
    }
    const at = Math.atan2(player.x-unit.x,player.z-unit.z);
    const orbit = profile.tactic === "orbit" && range < profile.spacing+4;
    const retreat = profile.tactic === "hold" && range < profile.spacing*.75;
    const advance = range > profile.spacing+4 || profile.tactic === "rush" && range > profile.spacing;
    const path = at+(orbit ? weave*Math.PI*.48 : retreat ? Math.PI : Math.sin(time+unit.x)*.15);
    const speed = unit.warning || !(orbit || retreat || advance) ? 0 : profile.speed*mobility*(retreat ? .66 : 1);
    if (!unit.warning) unit.angle += angleDelta(path,unit.angle)*Math.min(1,dt*5*mobility);
    const [fx,fz] = forward(unit.angle);
    const traveled = speed ? move(unit,fx*dt*speed,fz*dt*speed,false) : 0;
    unit.lastSpeed = traveled/dt;
    unit.track = (unit.track ?? 0)+traveled;
    updateRide(unit,dt);
    if (range < 40) session.particles.wake(unit,traveled,speed,time);

    if (unit.warning) {
      if (time >= unit.warning.firesAt) {
        shoot(unit,true);
        unit.warning = null;
      }
      continue;
    }
    const firing = enemyFiringPose(unit,time);
    const base = firing.base;
    const dx = player.x-base[0], dz = player.z-base[2];
    const bearing = Math.atan2(dx,dz);
    unit.aim += angleDelta(bearing,unit.aim)*Math.min(1,dt*6*mobility);
    unit.elevation = aimElevation(tankRideHeight(player,time)+.83-base[1],Math.max(1,Math.hypot(dx,dz)),WEAPONS[unit.weapon],firing.length);
    if (range >= profile.range || unit.cooldown > 0 || Math.abs(angleDelta(bearing,unit.aim)) >= .16 ||
      !visibleTo(unit,player)) continue;
    if (profile.windup) unit.warning = {firesAt:time+profile.windup};
    else shoot(unit,true);
  }
}

function visibleTo(from, to) {
  const steps = Math.ceil(distance(from, to) / 2);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x=lerp(from.x,to.x,t),z=lerp(from.z,to.z,t);
    const y=lerp(tankRideHeight(from,session.time)+1.40,tankRideHeight(to,session.time)+.85,t);
    if (renderer.surface.heightAt(x,z)>y || blocked(x,z,0,y)) return false;
  }
  return true;
}

function update(dt) {
  session.time += dt;
  session.damage = Math.max(0, session.damage - dt * 1.4);
  updatePlayer(dt);
  if (session.player.drowned) {
    endMission(false);
    return;
  }
  updateEnemies(dt);
  updateShots(dt);
  const {player, supplies, exit} = session;
  for (const supply of supplies) {
    if (!supply.used && near(supply, player, 2.65)) {
      if (player.hp >= 100 && player.ammo >= 15) continue;
      supply.used = true;
      player.hp = Math.min(100, player.hp + 27);
      player.ammo = Math.min(15, player.ammo + 4);
      play("supply");
      hint("Zebrano zestaw naprawczy i ładunki broni specjalnych.");
    }
  }
  session.wrecks.update(dt,renderer.surface,session.particles,renderer.solidIndex);
  session.particles.update(dt);
  updateVehicleAudio();
  if (player.hp <= 0) endMission(false);
  else if (session.targets.every(t => t.hp <= 0) && near(exit, player, 4.7)) endMission(true);
}

function renderScene() {
  const {player, targets, enemies, supplies, exit, shots, particles, time, mesh, effects} = session;
  const cockpit = cockpitView();
  mesh.clear();
  effects.clear();
  if (!renderer.hasShadows) {
    const shadow = unit => {
      if (inHazard(unit.x,unit.z)) return;
      const {mission} = session;
      const base = mapMaterial(mission,unit.x,unit.z) === "pavement" ? colorScale(mission.wall,.77) : mission.ground;
      const color = base.map((value,i) => value*(mission.ambient[i]+mission.sunlight[i]*renderer.sun[1]));
      const [w,,l] = unit.vehicle?.scale ?? [1,1,unit===player ? 1 : .57];
      drawShadow(effects,unit.x-renderer.sun[0]*1.15,unit.z-renderer.sun[2]*1.15,2.2*w,4.45*l,
        unit.angle,color,renderer.surface);
    };
    shadow(player);
    for (const enemy of enemies) if (enemy.hp > 0 && near(enemy,player,90)) shadow(enemy);
  }
  if (!cockpit || renderer.hasShadows) drawTank(mesh,player,time,true,cockpit ? 1 : 0);
  else drawIS09Guns(mesh,player,time,false);
  for (const enemy of enemies) {
    if (enemy.hp > 0 && near(enemy,player,150)) {
      const lod = entityLod(enemy,renderer.eye,23,65);
      drawTank(mesh,enemy,time,false,renderer instanceof CanvasRenderer ? Math.max(1,lod) : lod);
    }
  }
  for (const target of targets) {
    if (near(target,player,220)) drawTarget(mesh,target,time,entityLod(target,renderer.eye,30,88));
  }
  renderer.drawDestructibles(mesh);
  session.wrecks.draw(mesh,renderer.surface,player);
  if (targets.every(t => t.hp <= 0)) drawExit(mesh, exit, time);
  for (const pack of supplies) {
    if (pack.used || !near(pack,player,130)) continue;
    drawSupplyCrate(mesh,pack,time,near(pack,player,31));
  }
  for (const shot of shots) drawProjectile(effects,shot,time);
  for (const beam of session.beams) {
    const fade = clamp((beam.expires-time)/.24,0,1);
    drawRailEffect(effects,beam.start,beam.end,beam.color,fade,time);
  }
  for (const unit of enemies) {
    if (!unit.warning || unit.hp <= 0) continue;
    const {base,muzzle} = enemyFiringPose(unit,time), bearing = gunDirection(unit);
    const hit = traceShot(base,bearing,unit.profile.range,true);
    const end = hit?.point ?? base.map((v,i) => v+bearing[i]*unit.profile.range);
    if (dot(sub(end,muzzle),bearing) > 0) {
      drawBeam(effects,muzzle,end,[1,.15,.28],.022+.017*Math.sin(time*28)**2);
    }
  }
  for (const unit of [player,...enemies]) {
    if (unit.hp <= 0 || !chilled(unit) || !near(unit,player,85)) continue;
    const floor = tankRideHeight(unit,time);
    for (let i=0;i<4;i++) {
      const phase = i*TAU/4+time*1.8;
      effects.crystal(unit.x+Math.cos(phase)*1.64,floor+.46,unit.z+Math.sin(phase)*1.69,
        .13,.41,[.48,.78,1],phase,MATERIAL.glow);
    }
  }
  renderer.render(mesh, effects, time, particles.live, player);
}

function nextObjective() {
  const {player,targets,exit} = session;
  let closest = null;
  for (const target of targets) {
    if (target.hp > 0 && (!closest || distance(target,player) < distance(closest,player))) closest = target;
  }
  return closest ?? exit;
}

function drawRadar(next) {
  const {player,enemies,targets,mission,supplies,exit,fullMap} = session;
  const world = missionRadius(mission);
  const scale = fullMap ? 72/world : .99;
  const cx = fullMap ? 0 : player.x, cz = fullMap ? 0 : player.z;
  const xAt = x => 80+(x-cx)*scale;
  const zAt = z => 80-(z-cz)*scale;
  const square = ([x,z,w,d],color) => {
    const left = xAt(x-w*.5), top = zAt(z+d*.5);
    if (left >= 155 || top >= 155 || left+w*scale <= 5 || top+d*scale <= 5) return;
    radar.fillStyle = color;
    radar.fillRect(left,top,w*scale,d*scale);
  };
  const onMap = (x,y) => x > 8 && x < 152 && y > 8 && y < 152;
  radar.clearRect(0,0,160,160);
  radar.fillStyle = "#101520";
  radar.fillRect(0,0,160,160);
  radar.save();
  radar.beginPath(); radar.rect(4,4,152,152); radar.clip();
  square([0,0,world*2,world*2],"#191f2c");
  for (const [x,z,rx,rz,lift] of mission.relief) {
    const px=xAt(x),py=zAt(z),w=rx*scale,h=rz*scale;
    if (px+w<4 || px-w>156 || py+h<4 || py-h>156) continue;
    radar.fillStyle = lift > 0 ? "#b8b0a515" : "#02071053";
    for (const level of [.92,.62,.34]) {
      radar.beginPath(); radar.ellipse(px,py,w*level,h*level,0,0,TAU); radar.fill();
    }
  }
  if (mission.hazard) {
    const [a,b] = mission.hazard;
    square([0,(a+b)*.5,world*2,b-a],mission.lava ? "#713126" : "#244d65");
    for (const rect of mission.islands) square(rect,"#303748");
  }
  for (const road of mission.roads) square(road,"#354254");
  for (const bridge of mission.crossings ?? []) square(bridge,"#90a3a6");
  for (const {rect,height,prop} of renderer.cover) {
    if (!prop || prop.hp > 0) square(rect,height > 8 ? "#758093" : "#545f74");
  }
  radar.strokeStyle = "#43536b71";
  radar.lineWidth = .65;
  const interval = fullMap ? (mission.worldRadius ? 250 : 50) : 24;
  const gridMin = Math.max(-world,Math.min(cx,cz)-80/scale);
  const gridMax = Math.min(world,Math.max(cx,cz)+80/scale);
  for (let i=Math.ceil(gridMin/interval)*interval;i<=gridMax;i+=interval) {
    const x = xAt(i), y = zAt(i);
    radar.beginPath();
    if (x > 4 && x < 156) { radar.moveTo(x,4); radar.lineTo(x,156); }
    if (y > 4 && y < 156) { radar.moveTo(4,y); radar.lineTo(156,y); }
    radar.stroke();
  }
  const mark = (unit,color,size,diamond = false) => {
    const x = xAt(unit.x), y = zAt(unit.z);
    if (!onMap(x,y)) return;
    radar.save();
    radar.translate(x,y);
    radar.fillStyle = color;
    if (diamond) radar.rotate(Math.PI/4);
    radar.fillRect(-size*.5,-size*.5,size,size);
    if (unit === next) {
      radar.strokeStyle = color;
      radar.strokeRect(-size*.83,-size*.83,size*1.66,size*1.66);
    }
    radar.restore();
  };
  for (const e of enemies) if (e.hp > 0 && near(e,player,73)) mark(e,"#ff654e",4);
  for (const p of supplies) if (!p.used) mark(p,"#75cf9d",2.8);
  for (const t of targets) if (t.hp > 0) mark(t,"#ffcb66",t === next ? 6.3 : 4.5,true);
  if (next === exit) mark(exit,"#75ff9c",7.7,true);
  if (!fullMap) {
    const dx = xAt(next.x)-80, dy = zAt(next.z)-80;
    const max = Math.max(Math.abs(dx),Math.abs(dy));
    if (max > 71) {
      const shrink = 69/max;
      radar.save(); radar.translate(80+dx*shrink,80+dy*shrink);
      radar.rotate(Math.atan2(dx,-dy));
      radar.fillStyle = next === exit ? "#75ff9c" : "#ffcb66";
      radar.beginPath(); radar.moveTo(0,-5.7); radar.lineTo(4.5,4.1); radar.lineTo(-4.5,4.1);
      radar.closePath(); radar.fill(); radar.restore();
    }
  }
  radar.save(); radar.translate(xAt(player.x),zAt(player.z));
  radar.rotate(player.angle);
  radar.fillStyle = "#e6f6ff";
  radar.beginPath(); radar.moveTo(0,-6); radar.lineTo(4.2,4.8); radar.lineTo(0,2.6); radar.lineTo(-4.2,4.8);
  radar.closePath(); radar.fill(); radar.restore();
  radar.restore();
  radar.strokeStyle = "#60758a";
  radar.strokeRect(4,4,152,152);
  radar.fillStyle = "#d9e4f1";
  radar.font = "bold 7px monospace";
  radar.fillText(fullMap ? "SEKTOR" : "RADAR",8,13);
}

function toggleMap() {
  if (state !== "playing") return;
  session.fullMap = !session.fullMap;
  get("radar").classList.toggle("expanded",session.fullMap);
}

function updateHud() {
  const {player, targets, exit, damage, focus} = session;
  const n = targets.filter(t => t.hp <= 0).length;
  const next = nextObjective();
  const meters = Math.round(distance(player,next));
  const zone = session.mission.sectors.find(([,x,z,r]) => Math.hypot(player.x-x,player.z-z) < r);
  get("hud-sector").textContent = zone ? zone[0].toUpperCase() : `SEKTOR 0${selected+1}`;
  get("hud-distance").textContent = next === exit ? "" : `Najbliższy cel · ${meters} m`;
  get("hud-goal").textContent = n === targets.length ? `Ewakuacja · ${meters} m` :
    `${session.mission.goal} (${n}/${targets.length})`;
  get("health").textContent = `${Math.ceil(player.hp)}%`;
  get("health-bar").style.width = `${player.hp}%`;
  get("health-bar").style.background = player.hp > 25 ? "" : "#ff5739";
  get("mode").textContent = player.drowned ? "ZATONĄŁ" : player.hover ? "PODUSZKOWIEC" :
    player.sinkDepth>.12 ? "TONIESZ" : player.jump.stage === "air" ? "SKOK" : "GĄSIENICE";
  get("speed").textContent = `${Math.round(Math.abs(player.speed) * 3.6)} km/h`;
  get("ammo").textContent = player.ammo;
  const activeWeapon = WEAPONS[player.weapon];
  get("weapon-info").textContent = activeWeapon.info;
  get("damage").style.opacity = damage;
  get("chill").style.opacity = chilled(player) ? .8 : 0;
  const reticle = get("reticle");
  reticle.style.top = `${renderer.reticleY*100}%`;
  reticle.classList.toggle("limited",session.aimLimited);
  reticle.style.borderColor = focus ? "#ff6246" : "";
  get("target-label").textContent = focus ?
    `${focus.profile?.name ?? focus.name ?? "Cel"} · ${Math.round(distance(player,focus))} m` : "";
  get("notice").textContent = session.time < session.hintExpires ? session.hint : "";
  weaponButtons.forEach((button, i) => {
    const active = player.weapon === i;
    button.classList.toggle("active", active);
    button.classList.toggle("depleted",player.ammo < WEAPONS[i].cost);
    button.setAttribute("aria-pressed", String(active));
  });
  drawRadar(next);
}

function resetFps() {
  fpsStarted = null;
  fpsFrames = 0;
  fpsLabel.textContent = "—";
}

function sampleFps(now) {
  if (fpsStarted === null) {
    fpsStarted = now;
    return;
  }
  fpsFrames++;
  const elapsed = now-fpsStarted;
  if (elapsed < 500) return;
  fpsLabel.textContent = String(Math.round(fpsFrames*1000/elapsed));
  fpsStarted = now;
  fpsFrames = 0;
}

function frame(now) {
  if (state !== "playing") return;
  sampleFps(now);
  const dt = clamp((now - previousTime) / 1000, .001, .035);
  previousTime = now;
  update(dt);
  renderScene();
  updateHud();
  if (state === "playing") raf = requestAnimationFrame(frame);
}

function chooseWeapon(index) {
  if (state !== "playing" || !WEAPONS[index]) return;
  session.player.weapon = index;
  if (session.player.ammo < WEAPONS[index].cost) hint("Brak ładunków. Poszukaj zielonej skrzynki.");
}

function fireWhenReady() {
  if (session.player.cooldown > 0) return;
  updateAim();
  shoot(session.player);
}

function action(code) {
  if (code === "Space") jumpFromTracks();
  if (code === "KeyM") toggleMap();
  if (code === "KeyF") fireWhenReady();
  if (/^Digit[1-6]$/.test(code)) chooseWeapon(Number(code.at(-1))-1);
  if (code === "KeyQ" && session.player.jump.stage === "ground") {
    session.player.hover = !session.player.hover;
    play("hover",gunPivot(session.player,session.time));
    hint(session.player.hover ? "Tryb poduszkowca aktywny." : "Tryb gąsienicowy aktywny.");
  }
  if (code === "KeyC") session.cockpit = !session.cockpit;
}

const controls = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyC", "KeyF", "KeyM", "Space", ...WEAPONS.map((_,i) => `Digit${i+1}`)]);
document.addEventListener("keydown", event => {
  if (event.code === "Escape" && (state === "playing" || state === "paused")) {
    event.preventDefault();
    if (!event.repeat && performance.now() - pointer.unlockedAt > 230) state === "playing" ? pause() : resume();
    return;
  }
  if (state !== "playing" || !controls.has(event.code)) return;
  event.preventDefault();
  keys.add(event.code);
  if (!event.repeat) action(event.code);
});
document.addEventListener("keyup", event => keys.delete(event.code));
window.addEventListener("blur", () => { if (state === "playing") pause(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && state === "playing") pause(); });

function releasePointer(event) {
  if (pointer.drag?.id === event.pointerId) pointer.drag = null;
  if (event.pointerType !== "touch") pointer.firing = false;
}

canvas.addEventListener("pointermove", event => {
  if (state !== "playing") return;
  const drag = pointer.drag;
  if (event.pointerType === "touch") {
    if (!drag || drag.id !== event.pointerId) return;
    look(event.clientX - drag.x, event.clientY - drag.y);
    drag.x = event.clientX;
    drag.y = event.clientY;
  } else if (document.pointerLockElement !== canvas) {
    const last = pointer.lastMouse;
    if (last) look(event.clientX - last.x, event.clientY - last.y);
    pointer.lastMouse = {x: event.clientX, y: event.clientY};
  }
});
canvas.addEventListener("pointerleave", () => { pointer.lastMouse = null; });
document.addEventListener("mousemove", event => {
  if (state === "playing" && document.pointerLockElement === canvas) look(event.movementX,event.movementY);
});
canvas.addEventListener("pointerdown", event => {
  if (state !== "playing" || event.pointerType !== "touch" || pointer.drag) return;
  pointer.drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("mousedown", event => {
  if (state !== "playing" || event.button !== 0 || event.sourceCapabilities?.firesTouchEvents) return;
  if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
    try {
      const request = canvas.requestPointerLock();
      request?.catch(() => {});
    } catch { /* Continue tracking the pointer with the canvas in focus. */ }
  }
  pointer.firing = true;
  fireWhenReady();
});
window.addEventListener("mouseup", () => { pointer.firing = false; });
window.addEventListener("pointerup", releasePointer);
window.addEventListener("pointercancel", releasePointer);
canvas.addEventListener("lostpointercapture", releasePointer);
document.addEventListener("pointerlockchange", () => {
  const locked = document.pointerLockElement === canvas;
  if (!locked && pointer.locked && state === "playing") {
    pointer.unlockedAt = performance.now();
    pause();
  }
  pointer.locked = locked;
  pointer.lastMouse = null;
});
canvas.addEventListener("contextmenu", event => event.preventDefault());
canvas.tabIndex = -1;
for (const button of document.querySelectorAll("[data-key]")) {
  const code = button.dataset.key;
  button.addEventListener("pointerdown", event => {
    if (state !== "playing") return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    keys.add(code);
    action(code);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(type, () => keys.delete(code));
  }
}
weaponButtons.forEach((button, i) => button.addEventListener("click", () => chooseWeapon(i)));
audioButtons.forEach(button => button.addEventListener("click", () => {
  muted = !muted;
  save("iron-surge-muted", muted);
  sound.setMute(muted);
  updateAudio();
  sound.unlock();
}));
musicButtons.forEach(button => button.addEventListener("click",() => {
  musicOff = !musicOff;
  save("iron-surge-music-off",musicOff);
  sound.setMusic(musicOff);
  updateAudio();
  sound.unlock();
}));
document.addEventListener("pointerdown",() => {
  if (state === "menu") sound.unlock();
});
get("radar").addEventListener("click",toggleMap);
get("launch").addEventListener("click", () => startMission(selected));
get("pause").addEventListener("click", pause);
get("dialog-action").addEventListener("click", () => afterDialog());
get("menu").addEventListener("click", showMenu);
updateMenu();
updateAudio();
