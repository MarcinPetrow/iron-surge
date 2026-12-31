"use strict";

const PARALLEL_RAY_EPSILON = 1e-6;

function rayBox(start, ray, min, max, range) {
  let near = 0;
  let far = range;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(ray[i]) < PARALLEL_RAY_EPSILON) {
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

function raySolid(start,ray,solid,range) {
  if (solid.footprint) return cityRayPrism(start,ray,solid,range)?.distance ?? Infinity;
  return rayBox(start,ray,solid.min,solid.max,range);
}

function cityImpactDecalSize(point,normal,solid) {
  // Match the flat mark's footprint and reject starts inside the prism, edges and roof ridges.
  const u = normalized(cross(normal,Math.abs(normal[1])>.9 ? [0,0,1] : [0,1,0]));
  const v = cross(normal,u), ray = normal.map(value => -value);
  const offset = .07, origin = point.map((value,i) => value+normal[i]*offset);
  const supported = () => {
    const hit = cityRayPrism(origin,ray,solid,offset+.004);
    return hit && Math.abs(hit.distance-offset)<.004 && dot(hit.normal,normal)>.999;
  };
  if (!supported()) return 0;
  for (let size=1.16;size>=.08;size*=.62) {
    let fits = true;
    for (let i=-1;i<=1 && fits;i++) {
      for (let j=-1;j<=1;j++) {
        if (!i && !j) continue;
        for (let axis=0;axis<3;axis++) origin[axis] = point[axis]+normal[axis]*offset+size*(u[axis]*i+v[axis]*j);
        if (!supported()) {
          fits = false;
          break;
        }
      }
    }
    if (fits) return size;
  }
  return 0;
}

const COOP_STEP = 1 / 30;

function tankHitRadius(unit,player) {
  // The spheres enclose the collision boxes around the basis origin, including turret yaw.
  if (player) return 5;
  const scale = unit.vehicle?.scale;
  return scale ? .55+5.1*Math.max(...scale) : 3;
}

class MissionSimulation {
  constructor(index, {playerCount = 1, onEffect = null, mission = missions[index]} = {}) {
    if (!mission) throw new RangeError("Unknown mission.");
    if (!Number.isInteger(playerCount) || playerCount < 1 || playerCount > 4) {
      throw new RangeError("A mission supports one to four players.");
    }
    this.mission = mission;
    this.players = Array.from({length:playerCount}, (_, slot) => ({
      id:slot, x:mission.start[0], z:mission.start[1], angle:0, aim:0, hp:100, speed:0, hover:false,
      sinkDepth:0, weapon:0, ammo:8, cooldown:0, jump:{stage:"ground",time:0,height:0,vy:0,vx:0,vz:0}
    }));
    this.player = this.players[0];
    this.time = 0;
    this.tick = 0;
    this.result = null;
    this.kills = 0;
    this.damage = 0;
    this.targets = mission.targets.map(([x,z],i) => {
      const core = mission.targetModels?.[i].core ?? (mission.lava && i === mission.targets.length-1);
      const hp = core ? 150 : 88;
      return {x,z,hp,maxHp:hp,core,type:mission.targetModels?.[i].model ?? mission.targetType ?? index};
    });
    this.enemies = mission.enemies.map(([x,z,type],i) => {
      const profile = ENEMY_TYPES[type];
      const seed = `${index}:${type}:${x}:${z}:${i}`;
      const vehicle = enemyVehicleSpec(type,mission.generationSeed ? `${mission.generationSeed}:${seed}` : seed,profile);
      return {x,z,profile,weapon:profile.weapon,hover:profile.hover,angle:Math.PI,aim:Math.PI,
        hp:profile.hp*4,cooldown:.9+(i%5)*.31,weave:i%2 ? 1 : -1,vehicle};
    });
    this.supplies = mission.supplies.map(([x,z]) => ({x,z,used:false}));
    this.exit = {x:mission.exit[0],z:mission.exit[1]};
    this.shots = [];
    this.beams = [];
    this.setHint(mission.hint,6);
    this.onEffect = onEffect;
  }

  setTerrain(terrain) {
    const {surface,destructibles = [],solidIndex = indexSolids(terrain.ballisticSolids)} = terrain;
    this.terrain = {surface,solidIndex,destructibles};
    const {player,players,enemies,targets,supplies,exit} = this;
    for (const entity of [...targets,...supplies,exit]) entity.groundY = surface.heightAt(entity.x,entity.z);
    const edge = missionRadius(this.mission)-3;
    for (const unit of players.slice(1)) {
      let found = false;
      for (let radius = 4.5; radius <= 27 && !found; radius += 4.5) {
        for (let bearing = 0; bearing < 8; bearing++) {
          const [dx,dz] = forward(bearing*Math.PI/4);
          const x = player.x+dx*radius, z = player.z+dz*radius;
          if (Math.abs(x)>edge || Math.abs(z)>edge || this.inHazard(x,z) ||
            this.playerHullBlocked(x,surface.heightAt(x,z)+.08,z,0) ||
            players.slice(0,unit.id).some(other => near({x,z},other,4.4)) ||
            enemies.some(other => near({x,z},other,3.8)) || targets.some(target => near({x,z},target,3.8))) continue;
          Object.assign(unit,{x,z});
          found = true;
          break;
        }
      }
      if (!found) throw new Error("No suitable player spawn near the mission start.");
    }
    for (const unit of [...players,...enemies]) this.updateRide(unit,1);
  }

  emit(type, ...args) {
    this.onEffect?.(type,...args);
  }

  step(dt, inputs = [], aimAfterMove) {
    if (this.result) return this.result;
    this.tick++;
    this.time += dt;
    this.damage = Math.max(0,this.damage-dt*1.4);
    const sample = this.telemetry;
    const playerStarted = sample ? performance.now() : 0;
    for (const player of this.players) {
      if (player.hp > 0) this.updatePlayer(dt,inputs[player.id] ?? undefined,player,aimAfterMove);
    }
    if (sample) sample.cpu.physics = (sample.cpu.physics ?? 0)+performance.now()-playerStarted;

    if (this.players.every(player => player.drowned)) {
      this.result = "failure";
      return this.result;
    }
    const aiStarted = sample ? performance.now() : 0;
    this.updateEnemies(dt);
    if (sample) sample.cpu.ai = (sample.cpu.ai ?? 0)+performance.now()-aiStarted;
    const shotsStarted = sample ? performance.now() : 0;
    this.updateShots(dt);
    if (sample) sample.cpu.physics += performance.now()-shotsStarted;

    // Campaign pickups keep their original place in the damage and mission-end order.
    const recipients = this.players.length === 1 ? this.players : this.players.filter(player => player.hp > 0);
    for (const supply of this.supplies) {
      if (supply.used) continue;
      const player = recipients.find(unit => near(supply,unit,2.65) && (unit.hp < 100 || unit.ammo < 15));
      if (!player) continue;
      supply.used = true;
      player.hp = Math.min(100,player.hp+27);
      player.ammo = Math.min(15,player.ammo+4);
      this.emit("sound","supply");
      this.setHint("Collected a repair kit and special weapon charges.");
    }
    const survivors = this.players.filter(player => player.hp > 0);
    if (!survivors.length) this.result = "failure";
    else if (this.targets.every(target => target.hp <= 0) && survivors.every(player => near(this.exit,player,4.7))) {
      this.result = "success";
    }
    return this.result;
  }

  // Inputs are indexed by player id. Jump and hover toggles are one-tick actions.
  stepCoop(inputs) {
    return this.step(COOP_STEP,inputs);
  }

  chooseWeapon(index, player = this.player, present = true) {
    if (!Number.isInteger(index) || !WEAPONS[index]) return;
    player.weapon = index;
    if (present && player.ammo < WEAPONS[index].cost) this.setHint("Out of charges. Look for a green supply crate.");
  }

  toggleHover(player = this.player, present = true) {
    if (player.jump.stage !== "ground") return;
    player.hover = !player.hover;
    if (!present) return;
    this.emit("sound","hover",gunPivot(player,this.time));
    this.setHint(player.hover ? "Hover mode engaged." : "Track mode engaged.");
  }

  setHint(text, length = 2.4) {
    this.hint = text;
    this.hintExpires = this.time + length;
  }

  inHazard(x,z) {
    return hazardAt(this.mission,x,z);
  }

  blocked(x,z,pad = 0,y = 1) {
    return nearbySolids(this.terrain.solidIndex,x,z).some(solid => {
      const {min,max,prop,footprint} = solid;
      return !solid.deck && (!prop || prop.hp > 0) &&
      x > min[0]-pad && x < max[0]+pad && z > min[2]-pad && z < max[2]+pad && y > min[1]-.08 && y < max[1] &&
      (!footprint || cityNearRing(citySolidSection(solid,y),x,z,pad));
    });
  }

  playerHullBlocked(x,y,z,angle) {
    const [sin,cos] = forward(angle);
    const [width,,length] = IS09_HULL_SCALE;
    const halfWidth = 1.61*width, halfLength = 1.82*length;
    const cx = Math.abs(cos), sz = Math.abs(sin);
    const extentX = cx*halfWidth+sz*halfLength;
    const extentZ = sz*halfWidth+cx*halfLength;
    const solids = solidsInRectangle(this.terrain.solidIndex,x-extentX,z-extentZ,
      (x-extentX)+2*extentX,(z-extentZ)+2*extentZ);
    for (const solid of solids) {
      const {min,max,footprint} = solid;
      if (solid.deck || y < min[1]-.08 || y >= max[1]) continue;
      const a = (max[0]-min[0])*.5, b = (max[2]-min[2])*.5;
      const dx = min[0]+a-x, dz = min[2]+b-z;
      if (Math.abs(dx) < extentX+a && Math.abs(dz) < extentZ+b &&
          Math.abs(dx*cos-dz*sin) < halfWidth+a*cx+b*sz &&
          Math.abs(dx*sin+dz*cos) < halfLength+a*sz+b*cx &&
          (!footprint || cityHullIntersects(citySolidSection(solid,y),x,z,cos,sin,halfWidth,halfLength))) return true;
    }
    return false;
  }

  move(unit, dx, dz, isPlayer) {
    const edge = missionRadius(this.mission)-3;
    const collide = (x, z) => {
      if (Math.abs(x) > edge || Math.abs(z) > edge) return true;
      const floor = this.terrain.surface.heightAt(x,z);
      const air = isPlayer && unit.jump.stage === "air";
      const depth = this.mission.city && !unit.hover && !air ? this.terrain.surface.waterDepthAt(x,z) : 0;
      const altitude = air ? unit.jump.altitude : floor-Math.min(unit.sinkDepth ?? 0,depth);
      if (air && floor > altitude+.25) return true;
      if (isPlayer ? this.playerHullBlocked(x,altitude+.08,z,unit.angle) : this.blocked(x,z,1.24,altitude+.08)) return true;
      if (!isPlayer && !unit.hover && (this.mission.city ? depth>CITY_WADING_DEPTH :
        this.inHazard(x,z) && !this.inHazard(unit.x,unit.z))) return true;
      const targets = this.targets.some(target => target.hp > 0 && near({x, z}, target, 2.63));
      if (targets) return true;
      if (isPlayer) {
        return this.players.some(player => player.id !== unit.id && player.hp > 0 && near({x,z},player,3.3)) ||
          this.enemies.some(enemy => enemy.hp > 0 && near({x,z},enemy,2.48));
      }
      return this.players.some(player => player.hp > 0 && near({x,z},player,2.55)) || this.enemies.some(enemy => enemy !== unit && enemy.hp > 0 && near({x,z}, enemy, 2.10));
    };
    const x = unit.x, z = unit.z;
    if (!collide(unit.x + dx, unit.z)) unit.x += dx;
    if (!collide(unit.x, unit.z + dz)) unit.z += dz;
    return Math.hypot(x - unit.x, z - unit.z);
  }

  shoot(unit, enemy = false) {
    if (!enemy && unit.sinkDepth>1.46) return;
    const weapon = WEAPONS[unit.weapon];
    if (!enemy && unit.ammo < weapon.cost) {
      unit.weapon = 0;
      this.setHint("Out of charges. Switched to the cannon.");
      return;
    }
    if (!enemy) unit.ammo -= weapon.cost;
    const side = unit.nextBarrel ?? -1;
    const direction = gunDirection(unit);
    const firing = enemy ? enemyFiringPose(unit,this.time) : null;
    const base = firing?.base ?? is09GunBase(unit,this.time,side);
    const gunLength = firing?.length ?? PLAYER_GUN_LENGTH;
    const muzzle = firing?.muzzle ?? base.map((v,i) => v+direction[i]*gunLength);
    const {profile} = unit;
    const color = enemy && weapon.hostileColor ? weapon.hostileColor : weapon.color;
    const velocity = enemy && unit.weapon === 0 ? 34 : weapon.speed;
    const range = enemy ? Math.min(weapon.range,profile.range+(weapon.pierce ? 0 : 16)) : weapon.range;
    const power = enemy ? profile.damage : weapon.damage;
    unit.lastShot = this.time;
    if (!enemy) {
      unit.lastBarrel = side;
      unit.nextBarrel = -side;
    }
    unit.cooldown = enemy ? profile.reload : weapon.reload;
    const energized = weapon.effect !== "shot" && weapon.effect !== "grenade";
    this.emit("muzzle",muzzle,direction,color,energized,enemy,weapon.effect);
    this.emit("sound",weapon.effect,muzzle);
    if (weapon.pierce) {
      this.fireBeam({weapon,bearing:direction,color,power,enemy},base,muzzle,range);
      return;
    }
    const [x,y,z] = muzzle;
    const shot = {x,y,z,bearing:direction,velocity,enemy,weapon,color,power,life:range/velocity,traveled:0,nextTrail:0};
    if (weapon.gravity) shot.motion = direction.map(value => value*velocity);
    const close = this.traceShot(base,direction,gunLength,enemy);
    if (close) this.impact(shot,close);
    else this.shots.push(shot);
  }

  fireBeam(shot, base, muzzle, range) {
    const {bearing,color,enemy,weapon} = shot;
    const pierced = new Set();
    let end = base.map((v,i) => v+bearing[i]*range);
    for (let i=0;i<=weapon.pierce;i++) {
      const hit = this.traceShot(base,bearing,range,enemy,pierced);
      if (!hit) break;
      this.impact(shot,hit);
      if (!hit.unit || hit.structure || enemy || i === weapon.pierce) {
        end = hit.point;
        break;
      }
      pierced.add(hit.unit);
      shot.power *= .74;
    }
    const start = dot(sub(end,muzzle),bearing) > 0 ? muzzle : base;
    this.beams.push({start,end,color,enemy,expires:this.time+.24});
  }

  chilled(unit) {
    return this.time < (unit.chilledUntil ?? 0);
  }

  hurtPlayer(amount, player = this.player, fromX = null, fromZ = null) {
    player.hp = Math.max(0,player.hp-amount);
    // Scalar presentation state follows the damaged player in co-op snapshots.
    player.hitAt = this.time;
    player.hitFromX = fromX;
    player.hitFromZ = fromZ;
    if (player !== this.player) return;
    if (this.damage < .18) this.emit("sound","damage");
    this.damage = .46;
  }

  damageUnit(unit, amount, isTarget, impactPoint) {
    if (unit.hp <= 0) return;
    unit.hp = Math.max(0,unit.hp-amount);
    if (unit.hp > 0) return;
    const height = isTarget ? unit.groundY ?? 0 : tankRideHeight(unit,this.time);
    const blast = [unit.x,height+1.35,unit.z];
    this.emit("explosion",blast,isTarget,!isTarget);
    this.emit("sound","explosion",blast);
    if (isTarget) {
      const remaining = this.targets.filter(target => target.hp > 0).length;
      this.setHint(remaining ? `Target destroyed. Remaining: ${remaining}.` : "All targets destroyed. Proceed to extraction.", 5);
    } else {
      this.emit("wreck",unit,impactPoint);
      this.evolution?.salvage(unit);
      this.kills++;
      if (this.kills % 2 === 0) this.supplies.push({x:unit.x,z:unit.z,groundY:unit.groundY,used:false});
    }
  }

  traceShot(start, ray, range, enemy = false, excluded) {
    let best = range;
    let contact = null;
    const [sx,sy,sz] = start, [dx,dy,dz] = ray;
    const inverseLengthSquared = 1/(dx*dx+dy*dy+dz*dz || 1);
    // The box test treats very small local direction components as parallel.
    const padding = (2*range+1)*PARALLEL_RAY_EPSILON;
    const overlapsSweep = (x,y,z,radius) => {
      const ox = x-sx, oy = y-sy, oz = z-sz;
      const at = clamp((ox*dx+oy*dy+oz*dz)*inverseLengthSquared,0,best);
      const gapX = ox-dx*at, gapY = oy-dy*at, gapZ = oz-dz*at;
      return gapX*gapX+gapY*gapY+gapZ*gapZ<=(radius+padding)**2;
    };
    const accept = (d, surface, normal, unit = null, structure = false, solid = null) => {
      best = d;
      contact = {point:start.map((value,i) => value+ray[i]*d),unit,structure,surface,normal,prop:solid?.prop ?? null};
      if (solid?.footprint) contact.decalSurface = solid;
    };
    const box = (origin,direction,min,max,unit = null,structure = false,toWorld = v => v,solid = null) => {
      const d = rayBox(origin,direction,min,max,best);
      if (d > best) return;
      const normal = [0,0,0];
      let shortest = Infinity;
      let axis = 1, side = 1;
      for (let i=0;i<3;i++) {
        const p = origin[i] + direction[i]*d;
        const sign = direction[i] > 0 ? -1 : 1;
        const gap = Math.abs(p - (sign < 0 ? min[i] : max[i]));
        if (gap < shortest && Math.abs(direction[i]) > PARALLEL_RAY_EPSILON) {
          shortest = gap;
          axis = i;
          side = sign;
        }
      }
      normal[axis] = side;
      accept(d,unit ? "armor" : "metal",toWorld(normal),unit,structure,solid);
    };
    const floor = this.terrain.surface.hit(start,ray,range);
    if (floor !== null) {
      const x = start[0]+ray[0]*floor, z = start[2]+ray[2]*floor;
      accept(floor,mapMaterial(this.mission,x,z),this.terrain.surface.normalAt(x,z));
    }
    const staticContacts = solids => {
      let acceptedSolid = false, tied = false;
      for (const solid of solids) {
        const previous = contact, previousDistance = best;
        if (solid.footprint) {
          const hit = cityRayPrism(start,ray,solid,best);
          if (hit) accept(hit.distance,"metal",hit.normal,null,false,solid);
        } else box(start,ray,solid.min,solid.max,null,false,undefined,solid);
        if (contact!==previous) {
          tied = acceptedSolid && best===previousDistance;
          acceptedSolid = true;
        }
      }
      return tied;
    };
    const floorContact = contact, floorDistance = best;
    const cells = this.terrain.solidIndex;
    if (staticContacts(solidsAlongRay(cells,start,ray,range))) {
      // Coincident surfaces keep the winner from the original rectangle traversal.
      contact = floorContact;
      best = floorDistance;
      staticContacts(solidsInRectangle(cells,start[0],start[2],start[0]+ray[0]*range,start[2]+ray[2]*range));
    }
    if (!enemy) {
      for (const t of this.targets) {
        if (t.hp <= 0 || excluded?.has(t)) continue;
        const base = t.groundY ?? 0;
        if (!overlapsSweep(t.x,base+2.6,t.z,4.2)) continue;
        const radius = t.core ? 1.62 : t.type === 0 ? 1.15 : 1.1;
        const height = t.core ? 5.05 : t.type === 0 ? 4.51 : 3.41;
        box(start,ray,[t.x-2.25,base,t.z-2.25],[t.x+2.25,base+.28,t.z+2.25],t,true);
        box(start,ray,[t.x-radius,base+.28,t.z-radius],[t.x+radius,base+height,t.z+radius],t,true);
      }
    }
    for (const unit of enemy ? this.players : this.enemies) {
      if (unit.hp <= 0 || excluded?.has(unit)) continue;
      const y = tankRideHeight(unit,this.time)+.55;
      if (!overlapsSweep(unit.x,y,unit.z,tankHitRadius(unit,enemy))) continue;
      const basis = tankBasis(unit);
      const translation = [unit.x,y,unit.z];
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

  applyWeaponDamage(shot, unit, structure, amount, point, splash = false) {
    if (unit.hp <= 0) return;
    if (shot.weapon.chill && !structure) {
      const duration = shot.weapon.chill*(shot.enemy ? .64 : 1);
      unit.chilledUntil = Math.max(unit.chilledUntil ?? 0,this.time+duration);
    }
    if (shot.enemy) {
      // Splash comes from the blast, not from the projectile's approach.
      this.hurtPlayer(amount,unit,splash ? point[0]-unit.x : -shot.bearing[0],splash ? point[2]-unit.z : -shot.bearing[2]);
    } else this.damageUnit(unit,amount*(structure ? shot.weapon.structure ?? 1 : 1),structure,point);
  }

  damageScenery(prop,amount) {
    if (prop.hp <= 0) return;
    prop.hp = Math.max(0,prop.hp-amount);
    if (prop.hp > 0) return;
    const blast = [prop.x,prop.groundY+.6+Math.min(3,prop.height*.3),prop.z];
    this.emit("sceneryWreck",prop);
    this.emit("explosion",blast,prop.height > 8);
    this.emit("sound","explosion",blast);
  }

  splashDamage(shot, hit) {
    const {players,targets,enemies} = this;
    const candidates = shot.enemy ? players : [...targets,...enemies];
    const origin = hit.point.map((value,i) => value+hit.normal[i]*.18);
    const blastAt = point => {
      const offset = sub(point,origin);
      const range = Math.hypot(...offset);
      if (range >= shot.weapon.splash) return 0;
      const direction = normalized(offset);
      if (range > .22 && (this.terrain.surface.hit(origin,direction,range) !== null ||
        [...solidsAlongRay(this.terrain.solidIndex,origin,direction,range)].some(solid =>
          raySolid(origin,direction,solid,range) < range-.035))) return 0;
      return shot.power*.78*(1-range/shot.weapon.splash);
    };
    for (const unit of candidates) {
      if (unit === hit.unit || unit.hp <= 0) continue;
      const structure = targets.includes(unit);
      const height = structure ? (unit.groundY ?? 0)+1.25 : tankRideHeight(unit,this.time)+.7;
      const amount = blastAt([unit.x,height,unit.z]);
      if (amount > 0) this.applyWeaponDamage(shot,unit,structure,amount,origin,true);
    }
    for (const prop of this.terrain.destructibles) {
      if (prop.component || prop === hit.prop || prop.hp <= 0) continue;
      const point = origin.map((value,i) => clamp(value,prop.min[i],prop.max[i]));
      const amount = blastAt(point);
      if (amount > 0) this.damageScenery(prop,amount);
    }
  }

  impact(shot, hit) {
    const {weapon,bearing,color} = shot;
    const bounce = hit.unit && !hit.structure && this.physics?.impact(shot,hit);
    if (hit.unit) this.applyWeaponDamage(shot,hit.unit,hit.structure,shot.power*(bounce ? .22 : 1),hit.point);
    if (bounce && !shot.reflected) {
      this.emit("sound","ricochet",hit.point);
      const [x,y,z] = hit.point.map((v,i)=>v+hit.normal[i]*.12);
      this.shots.push({...shot,x,y,z,bearing:bounce,velocity:(shot.velocity ?? weapon.speed)*.72,
        power:shot.power*.46,life:.67,traveled:0,nextTrail:0,reflected:true});
    }
    if (this.destruction && (hit.prop?.component || weapon.splash)) {
      this.destruction.hit(hit.point,shot.power*(weapon.structure ?? 1),weapon,hit.prop?.component);
    }
    if (hit.prop && !hit.prop.component) this.damageScenery(hit.prop,shot.power*(weapon.structure ?? 1));
    if (weapon.splash) this.splashDamage(shot,hit);
    const {point,normal,surface,decalSurface} = hit;
    // Collision AABBs for legacy scenery are not render surfaces; only exact city prisms can host wall marks.
    const markSize = this.onEffect && decalSurface && weapon.effect!=="cryo" ? cityImpactDecalSize(point,normal,decalSurface) : 0;
    this.emit("impact",point,normal,surface,bearing,color,weapon.effect !== "shot" && !weapon.gravity,weapon.effect,markSize);
    this.emit("weaponImpact",weapon,point,normal,color,surface);
    this.emit("sound",weapon.gravity ? "grenade-impact" : weapon.splash ? "plasma-impact" : hit.surface,hit.point);
  }

  updateShots(dt) {
    const alive = [];
    for (const shot of this.shots) {
      const step = Math.min(dt,shot.life);
      if (shot.motion) {
        const movement = shot.motion.slice();
        movement[1] -= shot.weapon.gravity*step*.5;
        shot.bearing = normalized(movement);
        shot.velocity = Math.hypot(...movement);
        shot.motion[1] -= shot.weapon.gravity*step;
      }
      const travel = shot.velocity*step;
      const hit = this.traceShot([shot.x,shot.y,shot.z],shot.bearing,travel,shot.enemy);
      shot.life -= dt;
      if (hit) {
        this.impact(shot,hit);
        continue;
      }
      const [x,y,z] = shot.bearing;
      shot.x += x*travel;
      shot.y += y*travel;
      shot.z += z*travel;
      shot.traveled = (shot.traveled ?? 0)+travel;
      const position = [shot.x,shot.y,shot.z];
      if (shot.life <= 0) {
        if (shot.motion) this.impact(shot,{point:position,normal:[0,1,0],surface:"air"});
        continue;
      }
      if (this.time >= shot.nextTrail) {
        const {effect} = shot.weapon;
        if (effect==="plasma") {
          this.emit("add","fire",position,[0,.25,0],.28,.32,shot.color,.62);
          shot.nextTrail = this.time+.05;
        } else if (effect==="cryo") {
          this.emit("add","vapor",position,[0,.06,0],.20,.41,colorScale(shot.color,.71),.54);
          shot.nextTrail = this.time+.065;
        } else if (shot.motion) {
          this.emit("grenadeTrail",position,[x*.25,.33,z*.25]);
          shot.nextTrail = this.time+.066;
        }
      }
      alive.push(shot);
    }
    this.shots = alive;
    this.beams = this.beams.filter(beam => beam.expires > this.time);
  }

  jumpFromTracks(player = this.player) {
    if (player.hover || player.jump.stage !== "ground" || this.inHazard(player.x,player.z)) return;
    player.jump.stage = "prepare";
    player.jump.time = 0;
  }

  updateRide(unit,dt,isPlayer = this.players.includes(unit)) {
    const surface = this.terrain.surface;
    const {x,z,angle,hover,jump} = unit;
    const [fx,fz] = forward(angle);
    const longitudinal = isPlayer ? 2.65 : 1.45;
    const transverse = isPlayer ? 1.40 : 1.09;
    unit.groundY = surface.heightAt(x,z);
    const fore = surface.heightAt(x+fx*longitudinal,z+fz*longitudinal)-surface.heightAt(x-fx*longitudinal,z-fz*longitudinal);
    const side = surface.heightAt(x+fz*transverse,z-fx*transverse)-surface.heightAt(x-fz*transverse,z+fx*transverse);
    const grip = jump?.stage === "air" ? 0 : hover ? .52 : 1;
    const rate = Math.min(1,dt*(hover ? 7 : 15));
    unit.groundPitch = lerp(unit.groundPitch ?? 0,-Math.atan(fore/(2*longitudinal))*grip,rate);
    unit.groundRoll = lerp(unit.groundRoll ?? 0,Math.atan(side/(2*transverse))*grip,rate);
  }

  touchDown(player,present) {
    const jump = player.jump;
    if (jump.stage !== "air") return;
    jump.height = Math.max(0,jump.altitude-player.groundY);
    if (jump.height > .0001 || jump.vy >= 0) return;
    Object.assign(jump,{stage:"land",time:0,height:0,vy:0,vx:0,vz:0});
    if (!present) return;
    this.emit("trackThrust",player,true);
    this.emit("sound","landing",[player.x,player.groundY+.28,player.z]);
  }

  updateJump(player,dt,present = true) {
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
      if (this.inHazard(player.x,player.z)) {
        jump.stage = "ground";
        return;
      }
      dt = jump.time - JUMP_PREPARE;
      const [dx,dz] = forward(player.angle);
      Object.assign(jump,{stage:"air",time:0,height:0,altitude:player.groundY,vy:JUMP_LAUNCH,vx:dx*player.speed,vz:dz*player.speed});
      if (present) {
        this.emit("trackThrust",player,false);
        this.emit("sound","takeoff",[player.x,player.groundY+.28,player.z]);
      }
    }
    jump.time += dt;
    jump.altitude += jump.vy*dt-JUMP_GRAVITY*dt*dt*.5;
    jump.vy -= JUMP_GRAVITY*dt;
    this.touchDown(player,present);
  }

  updateSinking(player,dt,authoritative) {
    const {mission} = this;
    const surface = this.terrain.surface;
    const water = !mission.lava && this.inHazard(player.x,player.z);
    const sinking = water && !player.hover && player.jump.stage!=="air";
    const depth = player.sinkDepth ?? 0;
    if (!sinking) {
      player.sinkDepth = water ? Math.max(0,depth-dt*3.35) : 0;
      return;
    }
    const target = mission.city ? surface.waterDepthAt(player.x,player.z) :
      .24+3.08*smoothMotion((-liquidDistanceAt(mission,player.x,player.z)-.10)/3.2);
    if (authoritative && depth===0 && (!mission.city || target>.015)) {
      const contact = [player.x,mission.city ? surface.heightAt(player.x,player.z)+.025 : -.075,player.z];
      this.emit("splash",contact,[0,1,0],21,1.37);
      this.emit("sound","water",contact);
      if (!mission.city) this.setHint("The tank is sinking. Press Q to enter hover mode or turn back.",3.1);
    }
    const increment = mission.city ? dt*(.34+Math.min(target,3.8)*.21+depth*.28) : dt*(.91+depth*.37);
    player.sinkDepth = depth < target ? Math.min(target,depth+increment) :
      mission.city ? target : Math.max(target,depth-dt*2.35);
    if (mission.city && authoritative && depth<=CITY_WADING_DEPTH && player.sinkDepth>CITY_WADING_DEPTH) {
      this.setHint("Deep water. Press Q to enter hover mode or turn back.",3.1);
    }
    player.groundPitch = lerp(player.groundPitch,Math.min(.22,player.sinkDepth*.084),Math.min(1,dt*7));
    if (authoritative && player.sinkDepth>=3.16) {
      player.drowned = true;
      player.hp = 0;
    }
  }

  updatePlayerMotion(dt,input,player,authoritative) {
    const {jump:jumpPressed,toggleHover,weapon} = input;
    const turn = Number.isFinite(input.turn) ? clamp(input.turn,-1,1) : 0;
    const drive = Number.isFinite(input.drive) ? clamp(input.drive,-1,1) : 0;
    if (jumpPressed === true) this.jumpFromTracks(player);
    if (toggleHover === true) this.toggleHover(player,authoritative);
    if (weapon !== undefined) this.chooseWeapon(weapon,player,authoritative);
    this.updateJump(player,dt,authoritative);
    const {jump} = player;
    const airborne = jump.stage === "air";
    const flooded = !airborne && this.inHazard(player.x,player.z) && !player.hover;
    const mobility = this.chilled(player) ? .56 : 1;
    let yaw = turn*dt*mobility*(player.hover ? 1.66 : airborne ? .95 : 2.12);
    const ride = airborne ? jump.altitude : player.groundY;
    if (yaw && this.playerHullBlocked(player.x,ride+.08,player.z,player.angle+yaw)) yaw = 0;
    player.angle += yaw;
    const [fx,fz] = forward(player.angle);
    let vx = jump.vx, vz = jump.vz;
    if (!airborne) {
      const wetTop = lerp(3.2,1.03,clamp((player.sinkDepth ?? 0)/2.4,0,1));
      const immersion = flooded && this.mission.city ? this.terrain.surface.waterDepthAt(player.x,player.z) : 0;
      const top = flooded ? (this.mission.city ? lerp(17,wetTop,smoothMotion(immersion/1.9)) : wetTop) : player.hover ? 24 : 17;
      const grade = player.hover ? 1 : (this.evolution?.grip(player) ?? 1)*clamp(1+Math.sin(player.groundPitch)*drive*.72,.70,1.10);
      const desired = drive*top*grade*mobility*(drive < 0 ? .64 : 1);
      player.lastSpeed = player.speed;
      player.speed = lerp(player.speed,desired,Math.min(1,dt*(player.hover ? 3.25 : 6)));
      vx = fx*player.speed;
      vz = fz*player.speed;
    }
    this.destruction?.ram(player,vx*dt,vz*dt);
    const traveled = this.move(player,vx*dt,vz*dt,true);
    this.updateRide(player,dt,true);
    this.touchDown(player,authoritative);
    this.updateSinking(player,dt,authoritative);
    if (player.drowned) return;
    if (jump.stage !== "air") {
      player.track = (player.track ?? 0) + traveled*Math.sign(player.speed);
      if (!player.hover) player.trackTurn = (player.trackTurn ?? 0)+yaw*1.235*IS09_HULL_SCALE[0];
      if (authoritative) {
        this.emit("wake",player,traveled,player.speed,this.time);
        if (!player.hover && this.inHazard(player.x,player.z) && this.mission.lava) this.hurtPlayer(11*dt,player);
      }
    }
  }

  updatePlayerAim(player,{aim,elevation}) {
    if (Number.isFinite(aim)) player.aim = angleDelta(aim,0);
    if (Number.isFinite(elevation)) player.elevation = clampIS09Depression(player,
      clamp(elevation,-Math.PI/2,Math.PI/2));
  }

  predictPlayer(player,input) {
    this.updatePlayerMotion(COOP_STEP,input,player,false);
    this.updatePlayerAim(player,input);
  }

  updatePlayer(dt, input = {}, player = this.player, aimAfterMove) {
    this.updatePlayerMotion(dt,input,player,true);
    if (player.drowned) return;
    if (aimAfterMove) aimAfterMove(player);
    else this.updatePlayerAim(player,input);
    player.cooldown = Math.max(0, player.cooldown - dt);
    if (player.cooldown === 0 && input.fire === true) this.shoot(player);
  }

  updateEnemies(dt) {
    this.tactics?.plan();
    const {players,enemies,time} = this;
    for (const unit of enemies) {
      if (unit.hp <= 0) continue;
      let player, range = Infinity;
      for (const candidate of players) {
        if (candidate.hp <= 0) continue;
        const candidateRange = distance(unit,candidate);
        if (candidateRange < range) {
          player = candidate;
          range = candidateRange;
        }
      }
      if (!player) break;
      const {profile,weave} = unit;
      const mobility = this.chilled(unit) ? .52 : 1;
      unit.cooldown -= dt;
      const order = this.tactics?.units.get(unit);
      if (order && (!order.sees || this.tactics.phase==="rest")) unit.warning = null;
      if (order ? !order.target && !order.route.length : range > profile.range+16) {
        unit.warning = null;
        unit.lastSpeed = 0;
        continue;
      }
      if (this.telemetry) this.telemetry.counts.aiUpdates = (this.telemetry.counts.aiUpdates ?? 0)+1;
      const at = Math.atan2(player.x-unit.x,player.z-unit.z);
      const orbit = profile.tactic === "orbit" && range < profile.spacing+4;
      const retreat = profile.tactic === "hold" && range < profile.spacing*.75;
      const advance = range > profile.spacing+4 || profile.tactic === "rush" && range > profile.spacing;
      let path = at+(orbit ? weave*Math.PI*.48 : retreat ? Math.PI : Math.sin(time+unit.x)*.15);
      if (!order && this.destruction && advance && !retreat) path = this.destruction.steer(unit,player,path);
      let speed = unit.warning || !(orbit || retreat || advance) ? 0 : profile.speed*mobility*(retreat ? .66 : 1);
      if (order) {
        while (order.route.length && near(unit,order.route[0],.85)) order.route.shift();
        const point = order.route[0];
        speed = point && !unit.warning ? profile.speed*mobility : 0;
        path = point ? Math.atan2(point.x-unit.x,point.z-unit.z) : unit.angle;
        if (Math.abs(angleDelta(path,unit.angle))>1.1) speed = 0;
      }
      if (!unit.warning) {
        const yaw = angleDelta(path,unit.angle)*Math.min(1,dt*5*mobility);
        unit.angle += yaw;
        if (!unit.hover) unit.trackTurn = (unit.trackTurn ?? 0)+yaw*1.235*IS09_HULL_SCALE[0]*unit.vehicle.scale[0];
      }
      const [fx,fz] = forward(unit.angle);
      if (order && speed) {
        const x = unit.x+fx*dt*speed, z = unit.z+fz*dt*speed;
        if (!this.tactics.safe(unit,x,z) && this.tactics.danger(x,z)>=this.tactics.danger(unit.x,unit.z)) speed = 0;
      }
      if (speed && this.evolution) speed *= this.evolution.grip(unit);
      const traveled = speed ? this.move(unit,fx*dt*speed,fz*dt*speed,false) : 0;
      unit.lastSpeed = traveled/dt;
      unit.track = (unit.track ?? 0)+traveled;
      this.updateRide(unit,dt);
      if (range < 40) this.emit("wake",unit,traveled,speed,time);

      if (order && (!order.sees || !this.visibleTo(unit,player) || this.tactics.phase==="rest")) {
        unit.warning = null;
        const look = order.target ?? order.goal;
        if (look) unit.aim += angleDelta(Math.atan2(look.x-unit.x,look.z-unit.z),unit.aim)*Math.min(1,dt*4);
        continue;
      }
      if (unit.warning) {
        if (time >= unit.warning.firesAt) {
          this.shoot(unit,true);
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
        !this.visibleTo(unit,player)) continue;
      if (profile.windup) unit.warning = {firesAt:time+profile.windup};
      else this.shoot(unit,true);
    }
  }

  visibleTo(from, to) {
    const steps = Math.ceil(distance(from, to) / 2);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const x=lerp(from.x,to.x,t),z=lerp(from.z,to.z,t);
      const y=lerp(tankRideHeight(from,this.time)+1.40,tankRideHeight(to,this.time)+.85,t);
      if (this.terrain.surface.heightAt(x,z)>y || this.blocked(x,z,0,y)) return false;
    }
    return true;
  }
}
