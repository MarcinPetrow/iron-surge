"use strict";

// Local solo command layer. The two escorts never enter the co-op player list.
const WING_CYAN = [.11,.92,1], WING_AMBER = [1,.41,.07];
const wingPoint = u=>[u.x,(u.groundY ?? 0)+1.2,u.z];

class WingCommand {
  constructor(sim) {
    this.sim = sim;
    this.mode = "follow";
    this.ready = {arc:0,salvo:0};
    this.effects = [];
    this.units = [];
    this.damage = 0;
    this.deploy();
  }

  deploy() {
    const s = this.sim, p = s.player;
    for (const side of [-1,1]) {
      const profile = ENEMY_TYPES.skimmer;
      const vehicle = enemyVehicleSpec("skimmer","escort"+side,profile);
      vehicle.finish.armor = [.055,.48,.56];
      const u = {profile,vehicle,hp:150,maxHp:150,hover:true,side,angle:p.angle,aim:p.angle,track:0,next:0};
      for (let i=0;i<32;i++) {
        const a = p.angle+side*(2.2+i*.4);
        const x = p.x+Math.sin(a)*(6+Math.floor(i/8)*2), z = p.z+Math.cos(a)*(6+Math.floor(i/8)*2);
        if (!s.tactics.safe(u,x,z) || [...s.enemies,...this.units].some(e=>near(e,{x,z},4))) continue;
        Object.assign(u,{x,z,anchor:{x,z}});
        s.updateRide(u,1);
        this.units.push(u);
        break;
      }
    }
  }

  order(mode) {
    if (!["follow","hold","attack"].includes(mode)) return;
    this.mode = mode;
    this.mark = this.lock(95);
    for (const u of this.units) {
      u.anchor = {x:u.x,z:u.z};
      u.replan = 0;
    }
  }

  lock(range) {
    const s = this.sim, p = s.player;
    const valid = e=>e?.hp>0 && near(p,e,range) && s.visibleTo(p,e);
    if (s.enemies.includes(s.focus) && valid(s.focus)) return s.focus;
    const score = e=>distance(e,p)+Math.abs(angleDelta(Math.atan2(e.x-p.x,e.z-p.z),p.aim))*22;
    return s.enemies.filter(valid).sort((a,b)=>score(a)-score(b))[0];
  }

  hit(target,amount,from,color=WING_CYAN) {
    if (target.hp<=0) return;
    this.damage += Math.min(amount,target.hp);
    const point = wingPoint(target);
    this.sim.damageUnit(target,amount,false,point);
    this.sim.emit("sound","pulse",point);
    this.effects.push({kind:"beam",from,to:point,color,at:this.sim.time,life:.2});
  }

  fire(kind) {
    const s = this.sim;
    if (!Object.hasOwn(this.ready,kind) || s.time<this.ready[kind] || s.player.hp<=0) return false;
    let target = this.lock(kind==="arc" ? 48 : 94);
    if (!target) {
      s.setHint("No visible hostile in range",1.3);
      return false;
    }
    const start = wingPoint(s.player);
    if (kind==="arc") {
      this.ready.arc = s.time+8;
      const used = new Set();
      let from = start;
      for (let i=0;target && i<4;i++) {
        used.add(target);
        target.chilledUntil = s.time+2.6;
        this.hit(target,64-i*10,from);
        from = wingPoint(target);
        target = s.enemies.filter(e=>!used.has(e) && e.hp>0 && near(target,e,15) && s.visibleTo(target,e))
          .sort((a,b)=>distance(a,target)-distance(b,target))[0];
      }
      s.emit("sound","arc",start);
    } else {
      this.ready.salvo = s.time+13;
      for (let i=0;i<5;i++) {
        const x = target.x+Math.sin(i*2.4)*i*.68, z = target.z+Math.cos(i*2.4)*i*.68;
        const to = [x,s.terrain.surface.heightAt(x,z)+.3,z];
        this.effects.push({kind:"rocket",from:start,to,at:s.time+i*.12,life:.9,color:WING_AMBER});
      }
      s.emit("sound","grenade",start);
    }
    return true;
  }

  update(dt) {
    const s = this.sim, p = s.player;
    this.effects = this.effects.filter(f=>{
      if (s.time<f.at+f.life) return true;
      if (f.kind==="rocket") {
        const [x,,z] = f.to;
        s.emit("explosion",f.to,false,false);
        s.emit("sound","explosion",f.to);
        for (const e of s.enemies) {
          const d = distance(e,{x,z});
          if (e.hp<=0 || d>=6) continue;
          const amount = 62*(1-d/6);
          this.damage += Math.min(e.hp,amount);
          s.damageUnit(e,amount,false,f.to);
        }
      }
      return false;
    });
    for (const u of this.units) {
      if (u.hp<=0) continue;
      const visible = e=>e?.hp>0 && near(e,u,38) && s.visibleTo(u,e);
      const target = this.mode==="attack" && visible(this.mark) ? this.mark :
        s.enemies.filter(visible).sort((a,b)=>distance(a,u)-distance(b,u))[0];
      const a = p.angle, side = u.side*5;
      const goal = this.mode==="hold" ? u.anchor :
        this.mode==="attack" && this.mark?.hp>0 ? {x:this.mark.x+side,z:this.mark.z-7} :
        {x:p.x+side*Math.cos(a)-5*Math.sin(a),z:p.z-side*Math.sin(a)-5*Math.cos(a)};
      if (s.time>=(u.replan ?? 0)) {
        u.replan = s.time+.6;
        u.route = near(u,goal,1.8) ? [] : s.tactics.route(u,goal);
      }
      while (u.route.length && near(u,u.route[0],1.3)) u.route.shift();
      const next = u.route[0];
      if (next) {
        u.angle += angleDelta(Math.atan2(next.x-u.x,next.z-u.z),u.angle)*Math.min(1,dt*7);
        const [dx,dz] = forward(u.angle), speed = dt*Math.min(16,3*distance(u,next));
        const point = {x:u.x+dx*speed,z:u.z+dz*speed};
        if (!this.units.some(v=>v!==u && v.hp>0 && near(v,point,3)) && s.tactics.safe(u,point.x,point.z)) {
          u.track += s.move(u,dx*speed,dz*speed,false);
        }
      }
      s.updateRide(u,dt);
      u.aim = target ? Math.atan2(target.x-u.x,target.z-u.z) : u.angle;
      if (target && s.time>=u.next) {
        u.next = s.time+1.55;
        this.hit(target,14,wingPoint(u));
      }
      // Nearby hostiles return fire against an exposed escort.
      if (target?.hp>0 && near(u,target,18) && s.time>=(target.nextEscortShot ?? 2)) {
        target.nextEscortShot = s.time+3.1;
        u.hp = Math.max(0,u.hp-target.profile.damage);
        this.effects.push({kind:"beam",from:wingPoint(target),to:wingPoint(u),color:WING_AMBER,at:s.time,life:.18});
        if (!u.hp) s.emit("explosion",wingPoint(u),false,false);
      }
    }
  }
}

function drawWing(mesh,units,effects,time,surface) {
  for (const u of units) {
    if (u.hp<=0) continue;
    drawTank(mesh,u,time,false,1,undefined,surface);
    mesh.crystal(u.x,u.groundY+3.5,u.z,.32,.49,WING_CYAN,time,MATERIAL.glow);
  }
  for (const f of effects) {
    const t = (time-f.at)/f.life;
    if (t<0 || t>1) continue;
    if (f.kind==="beam") drawBeam(mesh,f.from,f.to,f.color,.12*(1-t));
    else {
      const point = k=>f.from.map((v,i)=>lerp(v,f.to[i],k)+(i===1 ? 46*k*(1-k) : 0));
      drawBeam(mesh,point(Math.max(0,t-.11)),point(t),f.color,.16);
      mesh.crystal(...point(t),.27,.45,[1,.91,.59],time,MATERIAL.glow);
    }
  }
}
