"use strict";

// Optional field objectives never block campaign extraction.
class FieldOperation {
  constructor(sim) {
    this.sim = sim;
    this.mode = "hunt";
    this.score = this.held = 0;
    this.until = sim.time+65;
    const mobile = sim.enemies.filter(e=>e.profile.speed>0).sort((a,b)=>distance(a,sim.player)-distance(b,sim.player));
    this.elite = mobile[0];
    this.boss = mobile[1] ?? mobile[0];
    if (!this.boss) { this.mode = "done"; return; }
    if (this.elite!==this.boss) this.promote(this.elite,"elite",1.3);
    this.promote(this.boss,"boss",2.4);
    this.nextPulse = sim.time+4;
    this.phase = 1;
    this.goal = this.elite;
  }

  promote(unit,rank,factor) {
    unit.rank = rank;
    unit.maxHp = unit.hp = Math.round(unit.hp*factor);
    unit.profile = {...unit.profile,hp:unit.hp/4,damage:Math.round(unit.profile.damage*1.14),
      reload:unit.profile.reload*.85,speed:unit.profile.speed*1.08};
    unit.vehicle.finish.armor = rank==="elite" ? [.53,.26,.055] : [.55,.052,.09];
    if (rank==="boss") {
      unit.vehicle.proportions = unit.vehicle.proportions.map(v=>v*1.23);
      unit.vehicle.scale = vehicleScale(unit.vehicle);
    }
    delete unit.vehicleMeshes;
  }

  reward() {
    this.score++;
    const p = this.sim.player;
    p.ammo = Math.min(15,p.ammo+2);
    p.hp = Math.min(100,p.hp+15);
    this.sim.emit("sound","supply");
  }

  objective() {
    const s = this.sim;
    if (this.mode==="done") return "FIELD OPS  "+this.score+" / 3";
    const label = {hunt:"HUNT ELITE",secure:"SECURE  "+this.held.toFixed(1)+" / 4 s",
      rescue:"REGROUP",boss:"DEFEAT WARDEN"}[this.mode];
    const g = this.goal;
    const dir = angleDelta(Math.atan2(g.x-s.player.x,g.z-s.player.z),s.player.angle);
    return label+"  "+(Math.abs(dir)<.24 ? "↑" : dir<0 ? "←" : "→")+" "+Math.round(distance(s.player,g))+
      " m   "+Math.ceil(Math.max(0,this.until-s.time))+" s";
  }

  update(dt) {
    const s = this.sim, p = s.player, b = this.boss, t = s.time;
    if (!b) return;
    if (b.hp<=0) this.pulse = null;
    else {
      this.phase = b.hp<b.maxHp*.32 ? 3 : b.hp<b.maxHp*.67 ? 2 : 1;
      if (!this.pulse && t>=this.nextPulse && near(b,p,47) && s.visibleTo(b,p)) {
        this.pulse = {x:p.x,z:p.z,r:4+this.phase,at:t+2.35-this.phase*.23};
        s.emit("sound","arc",wingPoint(b));
      }
      const pulse = this.pulse;
      if (pulse && t>=pulse.at) {
        const {x,z,r} = pulse;
        if (near(p,pulse,r)) s.hurtPlayer(6+this.phase*3,p,x-p.x,z-p.z);
        s.emit("explosion",[x,s.terrain.surface.heightAt(x,z)+.25,z],true,false);
        s.emit("sound","explosion",[x,1,z]);
        this.nextPulse = t+9-2*this.phase;
        this.pulse = null;
      }
    }
    if (this.mode==="done") return;
    const expired = t>=this.until;
    if (this.mode==="hunt" && (expired || this.elite.hp<=0)) {
      if (!expired) this.reward();
      const survivor = s.wing.units.find(u=>u.hp>0);
      if (survivor && (p.hp<60 || survivor.hp<75)) {
        this.mode = "rescue";
        this.goal = survivor;
      } else {
        this.mode = "secure";
        this.goal = {x:this.elite.x,z:this.elite.z};
      }
      this.until = t+35;
    } else if (this.mode==="secure" || this.mode==="rescue") {
      const rescue = this.mode==="rescue";
      const inZone = near(this.goal,p,rescue ? 9 : 7);
      this.held = inZone ? this.held+dt : 0;
      const success = this.held>=(rescue ? 1 : 4) && (!rescue || this.goal.hp>0);
      if (success || expired || (rescue && this.goal.hp<=0)) {
        if (success) {
          this.reward();
          for (const u of s.wing.units) if (u.hp>0) u.hp=u.maxHp;
        }
        this.mode = "boss";
        this.goal = b;
        this.until = t+90;
      }
    } else if (this.mode==="boss" && (b.hp<=0 || expired)) {
      if (!expired) this.reward();
      this.mode = "done";
    }
  }
}

function operationRing(mesh,point,r,color,surface) {
  const pos = i=>{
    const x = point.x+r*Math.sin(i*TAU/40), z = point.z+r*Math.cos(i*TAU/40);
    return [x,surface.heightAt(x,z)+.24,z];
  };
  let a = pos(0);
  for (let i=1;i<=40;i++) {
    const b = pos(i);
    drawBeam(mesh,a,b,color,.085);
    a = b;
  }
}

function drawOperation(mesh,op,time,surface) {
  if (!op?.boss) return;
  for (const e of [op.elite,op.boss]) {
    if (e.hp<=0) continue;
    const boss = e.rank==="boss";
    const color = boss ? [1,.08,.23] : WING_AMBER;
    mesh.crystal(e.x,e.groundY+4.4+.22*Math.sin(time*3),e.z,.54,.75,color,time*2,MATERIAL.glow);
    drawBeam(mesh,[e.x-2,e.groundY+5.6,e.z],[e.x-2+4*e.hp/e.maxHp,e.groundY+5.6,e.z],color,.105);
  }
  if (op.mode==="secure" || op.mode==="rescue") operationRing(mesh,op.goal,op.mode==="secure" ? 7 : 9,WING_CYAN,surface);
  if (op.pulse) {
    operationRing(mesh,op.pulse,op.pulse.r,[1,.03,.11],surface);
    operationRing(mesh,op.pulse,Math.max(.1,op.pulse.at-time)*op.pulse.r*.46,WING_AMBER,surface);
  }
}

// A fixed-size pose reel. No simulation steps are executed while viewing it.
class ActionReel {
  constructor() {
    this.frames = [];
    this.active = false;
    this.next = this.slow = this.fast = this.critical = 0;
    this.scale = 1;
    this.adaptive = true;
    this.speed = .5;
    this.camera = 0;
  }

  sample(ms) {
    if (!this.adaptive || !Number.isFinite(ms) || ms<=0) {
      this.slow = this.fast = this.critical = 0;
      return;
    }
    // Require consecutive stalls so one loading spike cannot trigger a resize.
    this.critical = ms>=100 ? this.critical+1 : 0;
    if (this.critical>=3) {
      this.scale = this.scale>.7 ? .7 : .5;
      this.slow = this.fast = this.critical = 0;
      return;
    }
    this.slow = ms>25 ? this.slow+1 : Math.max(0,this.slow-2);
    this.fast = ms<17.5 ? this.fast+1 : 0;
    if (this.slow>=32 || this.fast>=100) {
      // Ordinary slow frames must never raise an emergency scale back to 70%.
      const floor = Math.min(.7,this.scale);
      this.scale = clamp(Math.round((this.scale+(this.slow>=32 ? -.1 : .1))*10)/10,floor,1);
      this.slow = this.fast = 0;
    }
  }

  record(s) {
    if (this.active || s.time<this.next) return;
    this.next = s.time+.048;
    // Share immutable geometry across snapshots. Only the vehicle pose changes.
    const pose = u=>({...u,jump:u.jump && {...u.jump},route:undefined,
      vehicleMeshes:u.vehicle ? (u.vehicleMeshes ??= []) : undefined});
    const op = s.operation;
    this.frames.push({time:s.time,player:pose(s.player),enemies:s.enemies.filter(u=>near(s.player,u,160)).map(pose),
      allies:s.wing.units.map(pose),effects:s.wing.effects.slice(),shots:s.shots.map(q=>({...q})),
      beams:s.beams.slice(),targets:s.targets.map(o=>({...o})),
      particles:s.particles.live.filter(q=>!q.style?.ambient && near(s.player,q,75)).slice(-90).map(q=>({...q})),
      op:op?.boss && {boss:pose(op.boss),elite:pose(op.elite),mode:op.mode,goal:{...op.goal},pulse:op.pulse}});
    while (this.frames.length>210 || this.frames[0].time<s.time-10) this.frames.shift();
  }

  start() {
    if (this.frames.length<3) return false;
    this.cursor = this.frames[0].time;
    this.active = true;
    this.paused = false;
    return true;
  }

  at(dt) {
    const last = this.frames[this.frames.length-1];
    if (!this.paused) this.cursor += dt*this.speed;
    if (this.cursor>last.time) this.cursor = this.frames[0].time;
    const i = this.frames.findIndex(f=>f.time>=this.cursor);
    if (i<=0) return i===0 ? this.frames[0] : last;
    const a = this.frames[i-1], b = this.frames[i], k = (this.cursor-a.time)/(b.time-a.time);
    const blend = (u,v)=>{
      if (!v || u.vehicle!==v.vehicle || u.hp<=0 || v.hp<=0) return u;
      const result = {...u};
      for (const key of ["x","z","groundY","track","groundPitch","groundRoll"]) {
        if (Number.isFinite(u[key]) && Number.isFinite(v[key])) result[key] = lerp(u[key],v[key],k);
      }
      for (const key of ["angle","aim"]) result[key] = u[key]+angleDelta(v[key],u[key])*k;
      return result;
    };
    return {...a,time:this.cursor,player:blend(a.player,b.player),
      enemies:a.enemies.map(u=>blend(u,b.enemies.find(v=>v.vehicle===u.vehicle))),
      allies:a.allies.map((u,j)=>blend(u,b.allies[j]))};
  }

  draw(r,s,dt) {
    const frame = this.at(dt), {player:p,time} = frame;
    const angle = this.camera===0 ? p.angle : this.camera===1 ? time*.48 : p.aim+1.35;
    r.camera(p,angle,false,this.camera===2 ? .11 : .32,(x,y,z)=>s.blocked(x,z,.2,y));
    const {mesh,effects} = s;
    mesh.clear();
    effects.clear();
    drawTank(mesh,p,time,true,0,undefined,r.surface);
    for (const e of frame.enemies) if (e.hp>0) drawTank(mesh,e,time,false,near(p,e,38) ? 1 : 2,undefined,r.surface);
    for (const target of frame.targets) if (near(target,p,160)) drawTarget(mesh,target,time,1);
    r.drawDestructibles(mesh);
    drawWing(mesh,frame.allies,frame.effects,time,r.surface);
    drawOperation(mesh,frame.op,time,r.surface);
    drawActiveProjectiles(effects,frame.shots,frame.beams,time);
    r.render(mesh,effects,time,frame.particles,p,false);
  }
}
