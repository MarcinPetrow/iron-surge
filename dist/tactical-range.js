"use strict";

// Shared inputs for both builds. A moving test target records damage without dying.
const AI_TRIALS = {
  gate:["Brama",12,"clear",8,"Przejazd przez środek poligonu. Obserwuj rozdzielenie skrzydeł."],
  fog:["Zerwany kontakt",17,"clear",7,"Po 3 s pojawiają się dym i mgła. Cel skręca na wschód."],
  command:["Utrata dowódcy",14,"clear",6,"W 3. sekundzie ginie dowódca, a drugi wóz traci 76% pancerza."],
  crossing:["Zerwany most",11,"clear",9,"Po 2 s przeprawa się zapada. Pożar odcina zachodni objazd."],
  reserve:["Kontratak",13,"clear",14,"Długi kontakt z celem. Obserwuj posiłki na granicy mapy i przerwę w ataku."],
  night:["Nocna burza",22,"storm",8,"Ograniczona widoczność. Porównaj moment pierwszego strzału."]
};
const AI_LABELS = {
  command:"dowódca",recon:"zwiad",heavy:"ciężki",support:"wsparcie",sniper:"snajper",
  watch:"obserwacja",direct:"koordynacja",advance:"natarcie",search:"szukanie",flank:"obejście",
  retreat:"odwrót",cover:"osłona",contact:"kontakt",push:"kontratak",rest:"przegrupowanie",
  rush:"szarża",hold:"pozycja",orbit:"okrążanie",dead:"wrak"
};

class TacticalRange {
  constructor(id,enhanced,options={}) {
    const [,hour,weather] = AI_TRIALS[id];
    this.id = id;
    this.enhanced = enhanced;
    this.tick = this.damage = this.fired = 0;
    this.lines = [];
    this.paths = [];
    this.events = [];
    this.hour = options.hour ?? hour;
    this.weather = options.weather ?? weather;
    const enemies = [[0,20,"gunner"],[-10,16,"scout"],[12,15,"raider"],[-17,25,"sniper"],
      [18,22,"mortar"],[5,12,"guard"],[-23,13,"ion"],[24,11,"scout"]];
    const mission = {...missions[0],worldRadius:43,start:[0,-17],targets:[],supplies:[],roads:[],
      hazard:null,gaps:[],crossings:[],enemies:enemies.slice(0,options.count ?? 6)};
    const sim = this.sim = new MissionSimulation(0,{mission});
    const boxes = this.boxes = [[-18,-7,7,5],[19,-5,6,6],[-29,19,6,12],[30,15,7,9],[-8,29,6,4],[12,31,9,5]];
    const surface = {heightAt:()=>0,normalAt:()=>[0,1,0],hit:(p,v,r)=>{
      const d = -p[1]/v[1];
      return d>=0 && d<=r ? d : null;
    }};
    sim.setTerrain({surface,ballisticSolids:boxes.map(([x,z,w,d])=>({
      min:[x-w/2,0,z-d/2],max:[x+w/2,4,z+d/2]
    }))});
    const trees = this.trees = [];
    for (let i=0;i<78;i++) trees.push({seed:i,size:7,x:(i%2 ? 1 : -1)*(23+15*Math.abs(Math.sin(i*12.7))),
      z:Math.cos(i*4.3)*32});
    const forest = {tiles:new Map(),makeTile:(i,j,n)=>({
      plants:trees.filter(p=>Math.floor(p.x/n)===i && Math.floor(p.z/n)===j)
    })};
    sim.battlefield = {forest,removed:new Set(),fires:[],craters:[],rain:0};
    sim.world = {hour:this.hour,fog:0};
    sim.particles = {live:[]};
    sim.hurtPlayer = n=>this.damage+=n;
    const shoot = sim.shoot.bind(sim);
    sim.shoot = (u,enemy)=>{
      if (!this.fired++) this.log("Pierwszy strzał");
      this.lines.push({x:u.x,z:u.z,angle:u.aim,time:sim.time});
      shoot(u,enemy);
    };
    if (enhanced) sim.tactics = new TacticalAI(sim,options.skill ?? 1);
    this.climate();
    this.record();
  }

  log(label) {
    this.events.unshift(this.sim.time.toFixed(1)+" s · "+label);
    this.events.length = Math.min(4,this.events.length);
  }

  climate() {
    const storm = this.weather==="storm";
    this.sim.world.fog = this.weather==="mist" || (this.id==="fog" && this.tick>=90) ? 1 : storm ? .62 : 0;
    this.sim.battlefield.rain = storm ? 1 : this.weather==="rain" ? .64 : 0;
  }

  record() {
    this.sim.enemies.forEach((u,i)=>{
      const path = this.paths[i] ??= [];
      if (u.hp>0 && (!path.length || !near(u,path[path.length-1],.35))) path.push({x:u.x,z:u.z});
    });
  }

  step() {
    const s = this.sim, p = s.player, f = s.battlefield;
    this.tick++;
    s.time = this.tick/30;
    s.tick = this.tick;
    const t = s.time;
    p.x = this.id==="fog" ? Math.min(25,Math.max(0,t-3)*6) : 3*Math.sin(t*.28);
    p.z = -17+Math.min(7,t*1.1);
    p.angle = this.id==="fog" && t>3 ? Math.PI/2 : 0;
    this.climate();
    if (this.tick===90 && this.id==="fog") {
      this.log("Zasłona dymna");
      for (let i=-3;i<=6;i++) s.particles.live.push({x:i*3,y:1,z:-6,size:3.5,type:"plume"});
    }
    if (this.tick===360) s.particles.live.length = 0;
    if (this.tick===90 && this.id==="command") {
      s.enemies[0].hp = 0;
      s.enemies[1].hp *= .24;
      this.log("Dowódca zniszczony");
    }
    if (this.tick===60 && this.id==="crossing") {
      s.mission.gaps.push([0,0,20,6]);
      f.fires.push({x:-12,z:0},{x:-9,z:1},{x:-15,z:-1});
      f.craters.push({x:13,z:3,r:3});
      this.log("Most zerwany");
    }
    const calls = s.tactics?.calls;
    const phase = s.tactics?.phase;
    s.updateEnemies(1/30);
    s.updateShots(1/30);
    if (calls!==s.tactics?.calls) this.log("Posiłki na mapie");
    if (phase!==s.tactics?.phase) this.log(AI_LABELS[s.tactics.phase]);
    this.lines = this.lines.filter(l=>t-l.time<.24);
    if (this.tick%3===0) this.record();
  }

  runTo(tick) {
    while (this.tick<tick) this.step();
    return this;
  }
}
