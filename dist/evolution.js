"use strict";

// Owned by one solo simulation. Cover uses the same collision index, damage
// model and delayed support failures as the rest of the map.
class BattlefieldEvolution {
  constructor(engine) {
    this.engine=engine;
    this.sim=engine.sim;
    this.field=engine.renderer.battlefield;
    this.sim.evolution=this.field.evolution=this;
    this.traces=[];
    this.pending=[];
    this.covers=[];
    this.nextBurn=0;
    this.fallen=0;
    this.crushed=0;
    this.burned=0;
    this.lastDrive=new WeakMap();
  }

  get ramLimit() {
    return Math.min(12.4,6.7+Math.max(0,Math.abs(this.sim.player.speed)-6)*.52);
  }

  fallAngle(dx,dz,vehicle) {
    if (!vehicle) return Math.atan2(dz,dx);
    const p=this.sim.player, [x,z]=forward(p.angle), sign=Math.sign(p.speed);
    return Math.atan2(z*sign+dz*.17,x*sign+dx*.17);
  }

  trace(x,z,vertices) {
    this.traces.push({x,z,vertices});
    if (this.traces.length>192) this.traces.shift();
  }

  archive({x,z,r}) {
    // When the shader's 16 cutouts are full keep a shallow, scorched imprint.
    const m=new Mesh(1024);
    const at=i=>{
      const a=i*TAU/18, u=x+r*Math.sin(a), v=z+r*Math.cos(a);
      return [u,this.field.baseHeight(u,v)+.035,v];
    };
    for(let i=0;i<18;i++) m.triangle([x,this.field.baseHeight(x,z)+.04,z],at(i),at(i+1),
      [.119,.087,.059],MATERIAL.concrete);
    this.trace(x,z,m.vertices);
  }

  flatten(plant,x,z,vehicle) {
    const m=new Mesh(2048), a=this.fallAngle(plant.x-x,plant.z-z,vehicle);
    const rand=randomFrom(plant.seed);
    const tint=vehicle ? [.23,.25,.085] : [.112,.069,.028];
    for(let i=0;i<6;i++) {
      const angle=a+(rand()-.5)*1.6, len=plant.size*(.4+rand()*.65);
      const u=plant.x+Math.cos(angle)*len, v=plant.z+Math.sin(angle)*len;
      const root=[plant.x,plant.y+.09,plant.z], tip=[u,this.field.surface.heightAt(u,v)+.054,v];
      m.cylinder(root,tip,.037,.012,[.28,.17,.073],MATERIAL.bark,4,false);
      m.triangle(root,[u+.18*Math.sin(angle),tip[1]+.045,v-.18*Math.cos(angle)],tip,tint,MATERIAL.stone);
    }
    this.trace(plant.x,plant.z,m.vertices);
    this.crushed++;
  }

  log(tree) {
    const {plant:p,dx,dz}=tree, length=p.size*.72, m=new Mesh(2048);
    const end=[p.x+dx*length,0,p.z+dz*length];
    end[1]=this.field.surface.heightAt(end[0],end[2])+.12;
    m.cylinder([p.x,p.y-.1,p.z],[p.x,p.y+.51,p.z],.34,.23,[.32,.19,.09],MATERIAL.bark,7);
    m.cylinder([p.x,p.y+.26,p.z],end,.24,.093,[.21,.112,.049],MATERIAL.bark,7);
    this.trace(p.x,p.z,m.vertices);
  }

  grip(unit) {
    if (unit.hover || unit.jump?.stage==="air") return 1;
    const depth=this.field.depthInCrater(unit.x,unit.z);
    const drag=Math.min(.57,Math.abs(depth)*(.63+.25*this.field.wet));
    return 1-drag;
  }

  salvage(unit) {
    const {x,z,angle}=unit;
    if (this.sim.inHazard(x,z) || this.pending.length>=12) return;
    this.pending.push({x,z,angle,at:this.engine.time+.75});
  }

  place({x,z,angle}) {
    const {kit,solids}=this.engine;
    const y=this.field.surface.heightAt(x,z);
    if (this.covers.some(c=>Math.hypot(x-c.x,z-c.z)<3.7)) return;
    const across=Math.abs(Math.sin(angle))>.707;
    const w=across?4.1:2.86, d=across?2.86:4.1;
    // Keep an escape corridor for any tank still touching the explosion.
    if ([...this.sim.players,...this.sim.enemies].some(u=>u.hp>0 && Math.hypot(u.x-x,u.z-z)<(u.profile?4.5:7))) return;
    const group=kit.group("Hulk");
    const cell=kit.cell(group,"steel",x,y,z,w,1.66,d,{custom:true,ram:true,hp:92},m=>{
      const yaw=across?Math.PI/2:0;
      const block=(u,h,v,width,height,length,color,mat=MATERIAL.oxidizedSteel)=>
        m.block(x+(across?v:u),y+h,z+(across?-u:v),width,height,length,color,yaw,.86,mat);
      block(0,.14,0,2.55,.91,3.98,[.139,.119,.098]);
      for(const side of [-1,1]) {
        block(1.13*side,.02,0,.61,.8,4.12,[.063,.059,.054],MATERIAL.trackSteel);
        for(let i=0;i<9;i++) block(1.16*side,.84,-1.82+i*.45,.58,.087,.36,[.21,.18,.146]);
      }
      block(0,.98,-.19,1.97,.68,2.22,[.18,.13,.099]);
      block(0,1.64,-.25,1.13,.052,1.32,[.035,.029,.026],MATERIAL.rubber);
      block(.23,1.24,1.24,.27,.25,1.65,[.132,.104,.09],MATERIAL.platedSteel);
    });
    cell.born=this.engine.time;
    cell.name=group.name;
    cell.component=cell;
    this.covers.push(cell);
    solids.push({min:cell.min,max:cell.max,prop:cell});
    this.engine.reindex();
  }

  burn() {
    const {field:f,engine:e}=this;
    if (f.rain>.55 || !f.fires.length) return;
    const fuel=clamp(f.world?.fuel ?? 1,0,1);
    if (!fuel) return;
    let changed=false;
    for(const c of e.kit.cells) {
      if (!c.hp || c.source || c.deck || c.name==="Hulk") continue;
      const fire=f.fires.find(p=>p.age<p.life && structureDistance(c,[p.x,p.y+.84,p.z])<2.35);
      if (!fire) continue;
      const amount=fuel*(c.column?3.7:c.material==="wood"?6:c.material==="concrete"?1.2:3);
      c.hp=Math.max(0,c.hp-amount);
      c.scorch=(c.scorch ?? 0)+amount;
      changed=true;
      if (c.scorch>=4 && !c.singed) {
        c.singed=true;
        this.burned++;
        for(let i=3;i<c.vertices.length;i+=VERTEX_SIZE) {
          c.vertices[i]*=.38; c.vertices[i+1]*=.29; c.vertices[i+2]*=.22;
        }
        if (c.column || c.material==="wood") f.ignite(c.x,c.z,fire.generation+1);
      }
      if (!c.hp) e.break(c,[fire.x,fire.y,fire.z],28,true);
    }
    if (changed) e.checkSupports();
  }

  update(dt) {
    const f=this.field;
    while(this.pending.length && this.pending[0].at<=this.engine.time) this.place(this.pending.shift());
    this.covers=this.covers.filter(c=>c.hp>0);
    if (this.engine.time>=this.nextBurn) {
      this.nextBurn=this.engine.time+.24;
      this.burn();
    }
    const p=this.sim.player;
    if (!f.world && p.hp>0 && !p.hover && p.jump?.stage!=="air" && Math.abs(p.speed)>.2) {
      const prev=this.lastDrive.get(p);
      if (!prev || Math.hypot(p.x-prev.x,p.z-prev.z)>.43) {
        this.lastDrive.set(p,{x:p.x,z:p.z});
        f.topple(p.x,p.z,1.73,true);
      }
    }
    for (const tree of f.trees) {
      if (tree.snapped || f.time<tree.start+tree.duration*.64) continue;
      tree.snapped=true;
      this.fallen++;
      const {x,y,z}=tree.plant;
      this.engine.fx.spray("debris",[x,y+.58,z],[tree.dx,1,tree.dz],7,4,[.48,.29,.12],.77);
      this.sim.emit("sound","wood",[x,y,z]);
    }
  }

  draw(mesh) {
    const [x,,z]=this.engine.renderer.eye;
    for (const t of this.traces) if ((t.x-x)**2+(t.z-z)**2<90*90) mesh.append(t.vertices);
    for (const c of this.covers) {
      const age=this.engine.time-c.born;
      if (age<9) mesh.block(c.x,c.y+1.68,c.z,.57,.025,.66,[1-age/10,.13,.032],0,1,MATERIAL.glow);
    }
  }
}
