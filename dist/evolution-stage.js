"use strict";

const EVOLUTION_SCENES=[
  ["Leje",[9,15,-36],[6,0,-22],265,"Dziewięć trafień i powtórny ostrzał środka. Sprawdź liczbę lejów oraz głębokość."],
  ["Przecinka",[-6,4.6,-32],[2,1.3,-21],174,"Przejazd przez młodnik. Zmień prędkość, aby sprawdzić, które pnie ustąpią."],
  ["Pożar",[13,6.6,-31],[5,3,-14],470,"Ogień przy podporach. Porównaj stan elewacji przy suchej pogodzie i w deszczu."],
  ["Osłona",[-14,3.5,-25],[-8,1.05,-20],188,"Po zniszczeniu wozu sprawdź linię strzału na wysokości jednego metra."]
];

class EvolutionRange extends DestructionRange {
  constructor(renderer) {
    super(renderer);
    // Keep the firing lanes clear without changing the map outside the lab.
    const forest=renderer.forestField;
    if(forest) {
      const clear=forest.clear.bind(forest);
      forest.clear=(x,z)=>clear(x,z) && !(x>-19 && x<23 && z>-43 && z<-4);
      forest.tiles.clear();
    }
  }

  resetScene(index,modern,options={}) {
    this.index=index;
    this.modern=modern;
    this.options={rain:0,wind:1,speed:14,events:[],...options};
    const [,eye,focus]=EVOLUTION_SCENES[index], r=this.renderer;
    this.mission={...this.mission,...MAP_LIGHTING_PRESETS[index===2?"sunset":"clear"],gaps:[]};
    r.setEnvironment(this.mission);
    r.ballisticSolids=this.baseSolids.slice();
    r.solidIndex=indexSolids(r.ballisticSolids);
    this.rain=this.options.rain;
    this.wind=this.options.wind;
    BattlefieldRange.prototype.reset.call(this,"storm");
    this.pose(eye,normalized(sub(focus,eye)));
    this.kit=new StructureKit();
    const h=(x,z)=>r.surface.heightAt(x,z);
    if(index===2) this.kit.building(5,h(5,-14),-14,12,8,9,2);
    this.engine=new DestructionEngine(this.sim,r,this.fx,this.wrecks,this.kit);
    if(modern) new BattlefieldEvolution(this.engine);
    const p=this.sim.player;
    Object.assign(p,{x:index===1?2:-8,z:-35,speed:0,groundY:h(-8,-35),track:0});
    this.grove={plants:[],brush:[]};
    if(index===1) {
      // Fixed plant IDs and positions make speed tests independent of the map seed.
      for(let i=0;i<4;i++) {
        const x=2+(i%2?1:-1)*.92,z=-26+i*3;
        this.grove.plants.push({x,y:h(x,z),z,kind:"birch",size:7+i*.85,seed:214+i,habitat:"amber"});
      }
      for(let i=0;i<32;i++) {
        const x=.6+i%4*.92,z=-28+Math.floor(i/4)*1.6;
        this.grove.brush.push({x,y:h(x,z),z,id:"trial"+i,seed:572+i,habitat:"amber",size:1.6,form:"hazel"});
      }
      this.field.forest={tiles:new Map([["0:-1",this.grove]]),makeTile:()=>({plants:[],brush:[]})};
    }
    this.lastPass=-Infinity;
    this.sim.onEffect=(type,...args)=>{
      if(type==="wreck") this.wrecks.burst(args[0],this.sim.time,1,args[1],r.surface);
      else if(typeof this.fx[type]==="function") this.fx[type](...args);
    };
  }

  strikeAt(point) {
    this.engine.blast(point,110,3.6);
    this.fx.explosion(point,false);
  }

  step() {
    const dt=1/60, {tick,sim,field:f,engine:e,options:o}=this;
    sim.time=tick*dt;
    if(this.index===0 && tick>=6 && tick<=126 && (tick-6)%12===0) {
      const i=(tick-6)/12;
      const x=i<9?6+(i%3-1)*6:6,z=i<9?-22+(Math.floor(i/3)-1)*6:-22;
      f.excavate(x,z,2.44);
      this.fx.spray("debris",[x,.3,z],FX_UP,24,7,[.35,.2,.11],1);
    }
    if(this.index===1) {
      const p=sim.player;
      p.speed=o.speed;
      p.z=-35+o.speed*tick*dt;
      p.groundY=f.surface.heightAt(p.x,p.z);
      p.track=p.z+35;
      if(!this.modern && o.speed && p.z-this.lastPass>.43) {
        this.lastPass=p.z;
        f.topple(p.x,p.z,1.73,true);
      }
    }
    if(this.index===2 && tick===18) {
      for(const x of [-1,1,3,5,7,9,11]) f.ignite(x,-18.48);
    }
    if(this.index===3 && tick===15) {
      const profile=ENEMY_TYPES.raider;
      const u={x:-8,z:-20,angle:0,aim:0,hp:1,profile,groundY:f.surface.heightAt(-8,-20),
        vehicle:enemyVehicleSpec("raider","cover",profile)};
      sim.damageUnit(u,5,false,[-8,1,-20]);
    }
    for(const ev of o.events) if(ev.tick===tick) this.strikeAt(ev.point);
    e.update(dt);
    this.wrecks.update(dt,f.surface,this.fx,this.renderer.solidIndex);
    this.fx.update(dt);
    this.tick++;
  }

  render(tick) {
    if(tick<this.tick) this.resetScene(this.index,this.modern,this.options);
    while(this.tick<tick) this.step();
    const {mesh,effects,renderer:r,field:f,sim,engine:e}=this;
    mesh.clear(); effects.clear();
    for(const p of this.grove.plants) if(!f.removed.has(p.seed)) drawForestTree(mesh,p,1);
    for(const p of this.grove.brush) if(!f.removed.has(p.id)) drawBrush(mesh,p,0);
    if(this.index===1) drawTank(mesh,sim.player,sim.time,true,0,undefined,f.surface);
    e.draw(mesh);
    r.drawDestructibles(mesh);
    this.wrecks.draw(mesh,r.surface,sim.player);
    f.draw(mesh);
    r.render(mesh,effects,tick/60,this.fx.live,sim.player,false);
    return this.report();
  }

  report() {
    const f=this.field;
    if(this.index===0) return f.craters.length+" lejów · środek "+(-f.depthInCrater(6,-22)).toFixed(2)+" m";
    if(this.index===1) return this.grove.plants.filter(p=>f.removed.has(p.seed)).length+" / 4 drzew · "+this.grove.brush.filter(p=>f.removed.has(p.id)).length+" krzewów";
    if(this.index===2) return this.engine.broken+" zniszczonych części · "+f.fires.length+" ognisk";
    const y=f.surface.heightAt(-8,-20)+1;
    const hit=this.sim.traceShot([-8,y,-25],[0,0,1],10);
    return hit?.prop?.name==="Hulk" ? "Wrak zatrzymuje pocisk" : "Brak osłony z wraku";
  }
}
