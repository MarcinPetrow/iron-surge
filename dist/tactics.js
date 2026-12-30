"use strict";

// Solo planner. Knowledge is sampled before anyone moves. Only a personal
// sighting grants permission to fire, even after a squad radio report.
const TACTICAL_ROLES = {
  scout:"recon",raider:"recon",skimmer:"recon",guard:"heavy",sniper:"sniper",
  sentry:"sniper",mortar:"support",frost:"support",ion:"support",gunner:"heavy"
};

class TacticalAI {
  constructor(sim,difficulty=1) {
    this.sim = sim;
    this.difficulty = difficulty;
    this.units = new Map();
    this.groups = [];
    this.next = this.pressure = this.calls = this.restUntil = 0;
    this.phase = "watch";
    this.budget = 2;
    this.tiles = new Map();
    this.nextCall = 0;
    const pending = new Set(sim.enemies);
    while (pending.size) {
      const first = pending.values().next().value;
      const group = [...pending].filter(u=>near(first,u,95)).sort((a,b)=>distance(first,a)-distance(first,b)).slice(0,5);
      const leader = group.find(u=>u.profile===ENEMY_TYPES.gunner) ?? group.find(u=>u.profile.speed) ?? first;
      this.squad([leader,...group.filter(u=>u!==leader)]);
      for (const u of group) pending.delete(u);
    }
  }

  squad(team,report=null) {
    const group = {team,report,id:this.groups.length,leader:team[0],shock:0};
    this.groups.push(group);
    team.forEach((unit,i)=>{
      const type = Object.keys(ENEMY_TYPES).find(k=>ENEMY_TYPES[k]===unit.profile);
      const role = i===0 && team.length>1 ? "command" : TACTICAL_ROLES[type] ?? "heavy";
      this.units.set(unit,{group,role,slot:i,side:i%2 ? -1 : 1,morale:1,mode:"watch",
        origin:{x:unit.x,z:unit.z},route:[],radius:0,arc:role==="recon" ? 1.94 : 1.42});
    });
    return group;
  }

  // Fetch deterministic vegetation descriptors even outside the camera frustum.
  plants(x,z) {
    const field = this.sim.battlefield, forest = field?.forest;
    if (!forest) return [];
    const i = Math.floor(x/FOREST_TILE_SPAN), j = Math.floor(z/FOREST_TILE_SPAN), key = i+":"+j;
    let plants = this.tiles.get(key);
    if (!plants) {
      const tile = forest.tiles.get(key) ?? forest.makeTile(i,j,FOREST_TILE_SPAN);
      plants = [...tile.plants,...(tile.brush ?? [])];
      if (this.tiles.size>=96) this.tiles.delete(this.tiles.keys().next().value);
      this.tiles.set(key,plants);
    }
    return plants.filter(p=>!field.removed.has(p.id ?? p.seed));
  }

  observe(u,a) {
    const s = this.sim, p = s.player, field = s.battlefield, w = s.world;
    const daylight = w ? clamp(.42+Math.sin((w.hour-6)*TAU/24)*1.6,0,1) : 1;
    const light = .51+.49*daylight;
    const weather = 1-.34*(w?.fog ?? 0)-.24*(field?.rain ?? 0);
    const base = (u.profile.range+19)*(a.role==="recon" ? 1.42 : 1);
    a.radius = base*light*weather*this.difficulty;
    const d = distance(u,p), heading = Math.atan2(p.x-u.x,p.z-u.z);
    const sweep = a.mode==="watch" || a.mode==="search";
    a.look = u.aim+(sweep ? .85*Math.sin(s.time*1.35+a.slot) : 0);
    if (p.hp<=0 || d>Math.max(7,a.radius) || (d>7 && Math.abs(angleDelta(heading,a.look))>a.arc)) return false;
    if (!s.visibleTo(u,p)) return false;
    const crossed = (o,width)=>{
      const t = ((o.x-u.x)*(p.x-u.x)+(o.z-u.z)*(p.z-u.z))/Math.max(.01,d*d);
      return t>0 && t<1 && Math.hypot(o.x-lerp(u.x,p.x,t),o.z-lerp(u.z,p.z,t))<width;
    };
    const seen = new Set();
    for (let k=0;k<=Math.ceil(d/6);k++) {
      const t = Math.min(1,k*6/Math.max(.01,d));
      for (const tree of this.plants(lerp(u.x,p.x,t),lerp(u.z,p.z,t))) {
        if (seen.has(tree)) continue;
        seen.add(tree);
        if (crossed(tree,tree.id ? 1.1 : 1.45)) a.radius *= tree.id ? .94 : .8;
      }
    }
    for (const cloud of s.particles?.live ?? []) {
      if ((cloud.type==="plume" || cloud.type==="smoke") && cloud.y<u.groundY+6 &&
          crossed(cloud,Math.max(1.7,cloud.size*1.5))) a.radius *= .74;
    }
    return d<=Math.max(7,a.radius);
  }

  danger(x,z) {
    const f = this.sim.battlefield;
    let risk = 0;
    for (const p of f?.fires ?? []) risk += Math.max(0,3.3-Math.hypot(x-p.x,z-p.z));
    for (const p of f?.craters ?? []) risk += Math.max(0,p.r+1-Math.hypot(x-p.x,z-p.z));
    return risk;
  }

  safe(u,x,z) {
    const s = this.sim, edge = missionRadius(s.mission)-3;
    if (Math.max(Math.abs(x),Math.abs(z))>edge || (!u.hover && s.inHazard(x,z))) return false;
    if (this.danger(x,z)>0) return false;
    return !s.blocked(x,z,1.35,s.terrain.surface.heightAt(x,z)+.12) &&
      !s.targets.some(p=>p.hp>0 && Math.hypot(x-p.x,z-p.z)<2.8);
  }

  clear(u,from,to) {
    const steps = Math.ceil(distance(from,to)/1.25);
    for (let i=1;i<=steps;i++) {
      const t = i/steps;
      if (!this.safe(u,lerp(from.x,to.x,t),lerp(from.z,to.z,t))) return false;
    }
    return true;
  }

  // Short, bounded A* search. Replan as hazards appear or a bridge falls.
  route(u,goal) {
    if (this.clear(u,u,goal)) return [goal];
    const start = {x:u.x,z:u.z,cost:0,score:0}, open = [start], costs = new Map();
    let best = start;
    for (let i=0;open.length && i<72;i++) {
      open.sort((a,b)=>b.score-a.score);
      const n = open.pop();
      if (distance(n,goal)<distance(best,goal)) best = n;
      if (i && this.clear(u,n,goal)) {
        best = {...goal,prev:n};
        break;
      }
      for (let j=0;j<8;j++) {
        const x = n.x+3*Math.round(Math.sin(j*TAU/8)), z = n.z+3*Math.round(Math.cos(j*TAU/8));
        const cost = n.cost+(j%2 ? 4.243 : 3), key = Math.round(x)+":"+Math.round(z);
        if ((costs.get(key) ?? Infinity)<=cost || !this.clear(u,n,{x,z})) continue;
        costs.set(key,cost);
        open.push({x,z,prev:n,cost,score:cost+1.18*distance({x,z},goal)});
      }
    }
    const path = [];
    for (let n=best;n.prev;n=n.prev) path.unshift({x:n.x,z:n.z});
    return path;
  }

  cover(u,target) {
    let best = null, score = 19;
    const consider = (x,z,r,kind)=>{
      if (Math.hypot(u.x-x,u.z-z)>20+r) return;
      const d = Math.max(.01,Math.hypot(x-target.x,z-target.z));
      const point = {x:x+(x-target.x)*(r+2)/d,z:z+(z-target.z)*(r+2)/d,kind};
      const value = distance(u,point)+(kind==="wall" ? 0 : 2);
      if (value<score && this.safe(u,point.x,point.z) &&
          !this.sim.enemies.some(e=>e!==u && e.hp>0 && near(e,point,2.4))) {
        best = point;
        score = value;
      }
    };
    for (const {min,max,prop,deck} of solidsInRectangle(this.sim.terrain.solidIndex,u.x-22,u.z-22,u.x+22,u.z+22)) {
      if (deck || prop?.hp<=0 || max[1]<u.groundY+1) continue;
      consider((min[0]+max[0])/2,(min[2]+max[2])/2,Math.hypot(max[0]-min[0],max[2]-min[2])*.5,"wall");
    }
    for (const e of this.sim.enemies) if (e.hp<=0) consider(e.x,e.z,1.5,"wreck");
    for (const p of this.plants(u.x,u.z)) if (p.size>5) consider(p.x,p.z,.8,"tree");
    return best;
  }

  order(u,a) {
    const s = this.sim, g = a.group, t = s.time, contact = a.sees ? a.memory : (g.report?.time ?? -1)>(a.memory?.time ?? -1) ? g.report : a.memory;
    const hp = u.hp/(u.profile.hp*4);
    a.morale = clamp(.15+.85*hp-(g.shock>t ? .48 : 0)-.23*g.loss,0,1);
    a.target = contact && t-contact.time<13 ? contact : null;
    a.cover = null;
    const go = (mode,goal)=>{
      const keep = a.mode===mode && a.route.length && goal && near(goal,a.goal,2.4) &&
        t<a.replan && this.clear(u,u,a.route[0]);
      a.mode = mode;
      if (keep) return;
      a.replan = t+1.35;
      a.goal = goal;
      a.route = goal && u.profile.speed && !near(u,goal,1.25) ? this.route(u,goal) : [];
    };
    if (this.danger(u.x,u.z)>0 && u.profile.speed) {
      let exit = null, risk = Infinity;
      for (let i=0;i<12;i++) {
        const x = u.x+Math.sin(i*TAU/12)*5, z = u.z+Math.cos(i*TAU/12)*5;
        if (!this.safe(u,x,z)) continue;
        const cost = this.danger((x+u.x)/2,(z+u.z)/2);
        if (cost<risk) { exit = {x,z}; risk = cost; }
      }
      if (exit) {
        a.mode = "retreat";
        a.route = [exit];
        a.goal = exit;
        return;
      }
    }
    if (!a.target) return go("watch",near(u,a.origin,4) ? null : a.origin);
    const p = a.target, d = Math.max(.1,distance(u,p)), dx = (u.x-p.x)/d, dz = (u.z-p.z)/d;
    const offset = (back,side)=>({x:p.x+dx*back+dz*side,z:p.z+dz*back-dx*side});
    if (a.morale<.46 || g.shock>t || (this.phase==="rest" && d<29)) {
      a.cover = this.cover(u,p);
      return go(a.cover ? "cover" : "retreat",a.cover ?? offset(d+9,3*a.side));
    }
    if (!a.sees && t-p.time>.65) {
      const angle = a.slot*2.4+Math.floor((t-p.time)/3)*1.7;
      return go("search",{x:p.x+Math.sin(angle)*7,z:p.z+Math.cos(angle)*7});
    }
    const spacing = u.profile.spacing*(this.phase==="push" ? .75 : 1);
    if (a.role==="sniper" || a.role==="support") {
      if (d<spacing*.72 || (u.cooldown>1.3 && d<spacing)) {
        a.cover = this.cover(u,p);
        if (a.cover) return go("cover",a.cover);
      }
      return go("support",Math.abs(d-spacing)<4 && a.sees ? null : offset(spacing,a.side*4));
    }
    if (a.role==="recon" && g.team.length>1) {
      if (!a.flank || distance(a.flank,p)>34 || t>a.flank.until) {
        a.flank = {...offset(5,a.side*(spacing+3)),until:t+7};
      }
      return go("flank",a.flank);
    }
    if (!a.sees) return go("advance",offset(5,a.side*5));
    return go(a.role==="command" ? "direct" : "advance",Math.abs(d-spacing)<3 ? null : offset(spacing,a.side*2));
  }

  reinforce(report) {
    const s = this.sim, edge = missionRadius(s.mission)-5;
    for (let i=0;i<28;i++) {
      const angle = Math.atan2(report.x,report.z)+Math.ceil(i/2)*.22*(i%2 ? -1 : 1);
      const [x,z] = forward(angle), scale = edge/Math.max(Math.abs(x),Math.abs(z));
      const team = ["gunner","scout"].map((type,j)=>{
        const profile = ENEMY_TYPES[type];
        return {x:x*(scale-j*4),z:z*(scale-j*4),profile,weapon:profile.weapon,angle:angle+Math.PI,
          aim:angle+Math.PI,hp:profile.hp*4,cooldown:2,weave:j ? 1 : -1,
          vehicle:enemyVehicleSpec(type,"reserve:"+this.calls+":"+j,profile)};
      });
      if (team.some(u=>near(u,s.player,24) || !this.safe(u,u.x,u.z) ||
          s.enemies.some(e=>near(e,u,3)))) continue;
      for (const u of team) s.updateRide(u,1);
      s.enemies.push(...team);
      const g = this.squad(team,{...report});
      for (const u of team) this.units.get(u).origin = {x:report.x,z:report.z};
      g.reserve = true;
      this.calls++;
      s.setHint("Enemy reinforcements inbound",3);
      return true;
    }
    return false;
  }

  plan() {
    const s = this.sim, t = s.time;
    if (t<this.next) return;
    this.next = t+.24;
    let active = 0, caller = null;
    for (const g of this.groups) {
      const alive = g.team.filter(u=>u.hp>0);
      if (!alive.length) continue;
      g.loss = 1-alive.length/g.team.length;
      if (g.leader.hp<=0 && !g.shock) g.shock = t+5;
      for (const u of alive) {
        const a = this.units.get(u);
        a.sees = this.observe(u,a);
        if (!a.sees) continue;
        active++;
        a.memory = {x:s.player.x,z:s.player.z,time:t};
        if (g.shock<=t) {
          g.report = a.memory;
          if (!g.reserve && g.leader.hp>0 && g.team.length>1) caller = g.report;
        }
      }
    }
    if (this.restUntil>t) this.phase = "rest";
    else {
      this.pressure = clamp(this.pressure+(active ? .25*Math.min(2,active*.5) : -.35),0,30);
      this.phase = this.pressure>8 ? "push" : active ? "contact" : "watch";
      if (caller && this.pressure>10 && this.calls<this.budget && t>=this.nextCall && s.player.hp>35) {
        this.nextCall = t+34;
        this.reinforce(caller);
      }
      if (this.pressure>20 || (s.player.hp<26 && this.pressure>6)) {
        this.restUntil = t+8;
        this.pressure = 0;
        this.phase = "rest";
      }
    }
    for (const [u,a] of this.units) if (u.hp>0) this.order(u,a);
  }
}
