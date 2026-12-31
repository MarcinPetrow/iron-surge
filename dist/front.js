"use strict";

const FRONT_SECTORS = [
  ["Kestrel",0,"taiga"],["North Cut",1,"taiga"],["Skeld",0,"amber"],["Citadel",2,"cinder"],
  ["Haven",0,"amber"],["Estuary",1,"delta"],["Red Gorge",0,"canyon"],["Furnace",2,"cinder"],
  ["Outpost",1,"amber"],["Lowlands",1,"delta"],["Rift",2,"canyon"],["Foundry",3,"taiga"]
];
const FRONT_KEY = "iron-surge-front-v1";
const FRONT_FACTIONS = ["Vanguard","Helix","Cobalt"];
function frontEdges(id) {
  return [id-4,id-1,id+1,id+4].filter(i=>i>=0 && i<12 &&
    (Math.abs(id-i)===4 || Math.floor(i/4)===Math.floor(id/4)));
}
function frontRandom(seed) {
  let n=seed>>>0;
  return limit=>{
    n=(Math.imul(n,1664525)+1013904223)>>>0;
    return Math.floor(n/4294967296*limit);
  };
}
class WarFront {
  constructor(seed=2301) {
    this.version=1;
    this.seed=seed>>>0;
    this.turn=1;
    this.reserve=5;
    this.owners=[0,2,2,1,0,2,1,1,0,2,1,1];
    this.alert=null;
    this.history=[];
    this.damage={};
  }
  get count(){return this.owners.filter(v=>v===0).length;}
  get outcome(){return !this.reserve || !this.count ? "lost" : this.count===12 ? "won" : "";}
  choices(){
    if(this.outcome) return [];
    return this.owners.flatMap((owner,i)=>owner && frontEdges(i).some(n=>!this.owners[n]) || this.alert?.id===i ? [i] : []);
  }
  order(id) {
    if(!this.choices().includes(id)) throw Error("Sector is outside the front");
    const [name,map,biome]=FRONT_SECTORS[id];
    const rand=frontRandom(this.seed^Math.imul(this.turn,7919)^Math.imul(id+1,17431));
    const defense=this.alert?.id===id;
    const faction=defense?this.alert.faction:this.owners[id];
    const type=defense?"Relief":["Raid","Siege","Interdiction"][rand(3)];
    const count=type==="Siege"?4:type==="Raid"?2:3;
    const strength=frontEdges(id).filter(n=>this.owners[n]===faction).length;
    return {turn:this.turn,id,name,map,biome,faction,type,count,defense,strength,
      terrainSeed:(this.seed+id*173)>>>0,seed:rand(0x7fffffff)};
  }
  resolve(order,success,damage) {
    if(order.turn!==this.turn || order.seed!==this.order(order.id).seed) throw Error("Stale order");
    const {id,defense}=order;
    if(damage) this.damage[id]=damage;
    if(success) {
      this.owners[id]=0;
      if(defense) this.reserve=Math.min(5,this.reserve+1);
    } else this.reserve--;
    let lost=null;
    if(this.alert && !(defense && success)) {
      lost=this.alert.id;
      this.owners[lost]=this.alert.faction;
    }
    this.history.push({turn:this.turn,id,success,lost,defense});
    if(this.history.length>36) this.history.shift();
    this.alert=null;
    this.turn++;
    if(!this.outcome && this.turn%3===0) {
      const pairs=[];
      this.owners.forEach((v,i)=>{
        if(!v) for(const n of frontEdges(i)) if(this.owners[n]) pairs.push({id:i,faction:this.owners[n],from:n});
      });
      this.alert=pairs[frontRandom(this.seed+Math.imul(this.turn,5171))(pairs.length)];
    }
  }
  static load(raw) {
    if(!raw) return new WarFront();
    const d=JSON.parse(raw);
    const int=(v,limit)=>Number.isInteger(v) && v>=0 && v<limit;
    if(d?.version!==1 || !int(d.seed,4294967296) || !int(d.turn,1e7) || !d.turn ||
        !int(d.reserve,6) || !Array.isArray(d.owners) || d.owners.length!==12 || d.owners.some(v=>!int(v,3)) ||
        !Array.isArray(d.history) || d.history.length>36 ||
        d.history.some(r=>!int(r?.id,12)||!int(r.turn,d.turn)||typeof r.success!=="boolean" ||
          typeof r.defense!=="boolean" || r.lost!==null && !int(r.lost,12)) ||
        !d.damage || typeof d.damage!=="object" || Array.isArray(d.damage) ||
        Object.entries(d.damage).some(([k,v])=>!int(+k,12)||!validBattleDamage(v)) ||
        (d.alert!==null && (!int(d.alert?.id,12) || d.owners[d.alert.id]!==0 ||
          !frontEdges(d.alert.id).includes(d.alert.from) || !d.alert.faction || d.alert.faction!==d.owners[d.alert.from])))
      throw Error("Invalid campaign save");
    const f=new WarFront(d.seed);
    for(const k of ["turn","reserve","owners","history","damage","alert"]) f[k]=d[k];
    return f;
  }
}

function frontMission(order) {
  const base=landscapeMission(missions[order.map],order.biome);
  const rand=frontRandom(order.seed);
  const pool=order.faction===1?["guard","gunner","raider"]:["scout","ion","sniper"];
  const enemies=base.enemies.map(([x,z,type],i)=>[x,z,(i+rand(4))%3===0 ? pool[rand(pool.length)] : type]);
  const slots=base.targets.map((_,i)=>i);
  const targets=[];
  if(base.lava) targets.push(slots.pop());
  while(targets.length<order.count && slots.length) targets.push(slots.splice(rand(slots.length),1)[0]);
  return {...base,name:order.name+" / "+order.type,goal:order.defense?"Disable siege nodes":"Destroy nodes",
    generationSeed:order.terrainSeed,enemies,frontTargets:targets};
}

function applyOrder(sim,order) {
  sim.frontOrder=order;
  sim.targets=sim.mission.frontTargets.map(i=>sim.targets[i]);
  for(const u of sim.enemies) u.maxHp=u.hp=Math.round(u.hp*(1+.055*order.strength));
  if(order.type==="Interdiction") sim.supplies=sim.supplies.filter((_,i)=>i%2===0);
  if(order.defense) sim.player.ammo+=3;
  sim.setHint(order.type+" / "+FRONT_FACTIONS[order.faction]+" • Disable "+sim.targets.length+" nodes and extract.",7);
}

function validBattleDamage(d) {
  const rows=(a,limit,len)=>Array.isArray(a) && a.length<=limit && a.every(r=>Array.isArray(r) &&
    r.length===len && r.every(v=>Number.isFinite(v) && Math.abs(v)<1e6));
  return !!d && rows(d.holes,16,4) && d.holes.every(([, ,r,n])=>r>0 && r<=20 && n>=1 && n<=1.65) &&
    rows(d.cells,4096,2) && d.cells.every(([i,h])=>Number.isInteger(i)&&i>=0&&h>=0) &&
    rows(d.covers,48,4) && rows(d.scars,64,2) && Array.isArray(d.cleared) && d.cleared.length<=3000 &&
    d.cleared.every(k=>Number.isInteger(k)||typeof k==="string" && k.length<80);
}
function battleDamage(sim) {
  const f=sim.battlefield, e=sim.destruction;
  const cells=[];
  e.kit.cells.forEach((c,i)=>{
    if(c.name!=="Hulk" && c.hp<c.maxHp) cells.push([i,c.hp]);
  });
  return {holes:f.craters.map(c=>[c.x,c.z,c.r,c.intensity]),cells:cells.slice(0,4096),
    covers:sim.evolution.covers.filter(c=>c.hp>0).slice(-48).map(c=>[c.x,c.z,c.w>c.d?Math.PI/2:0,c.hp]),
    scars:f.scars.slice(-64).map(c=>[c.x,c.z]),cleared:[...f.removed].slice(-3000)};
}
function restoreBattle(sim,d) {
  if(!d) return;
  const f=sim.battlefield, e=sim.destruction;
  for(const [x,z,r,intensity] of d.holes) {
    f.excavate(x,z,r);
    for(let n=1;n+.01<intensity;n+=.24) f.excavate(x,z,r);
  }
  for(const id of d.cleared) f.removed.add(id);
  if(d.cleared.length) f.invalidate();
  for(const [x,z] of d.scars) f.scars.push({x,z});
  for(const [i,hp] of d.cells) {
    const c=e.kit.cells[i];
    if(!c) continue;
    c.hp=Math.min(hp,c.maxHp);
    if(c.source) c.source.hp=c.hp;
    if(!c.hp) {
      e.broken++;
      if(c.deck) sim.mission.gaps.push([c.x,c.z,c.w,c.d]);
    } else c.scar=[c.x,c.y+c.h*.5,c.min[2]];
  }
  e.checkSupports();
  for(const [x,z,angle,hp] of d.covers) {
    const list=sim.evolution.covers, before=list.length;
    sim.evolution.place({x,z,angle});
    if(list.length>before) Object.assign(list.at(-1),{hp:Math.min(92,hp),born:-12});
  }
  e.reindex();
}
