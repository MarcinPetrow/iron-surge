"use strict";

function structureDistance(cell,point) {
  return Math.hypot(...point.map((v,i)=>v-clamp(v,cell.min[i],cell.max[i])));
}

// Keep the authored industrial meshes and their original collision footprints.
// Replace monolithic halls and barricades with individually targetable bays.
function campaignStructures(renderer,mission) {
  const kit = new StructureKit();
  for (const prop of renderer.destructibles) {
    const {x,z,groundY:y,height:h,name} = prop;
    const w = prop.max[0]-prop.min[0], d = prop.max[2]-prop.min[2];
    if (name==="Hangar") {
      prop.hp = 0;
      kit.building(x,y,z,w*.94,h,d*.95,h>=10?2:1);
      kit.equipment("Lamp",x-w*.44,y,z-d*.53);
      if (w>19) kit.equipment("Fence",x+w*.21,y,z-d*.54);
    } else if (name==="Barricade" && w>d) {
      prop.hp = 0;
      kit.wall(x,y,z,w,h,Math.min(d,1.35));
    } else {
      const chain = ({"Storage Tank":"fuel",Transformer:"electric","Equipment Crate":"ammo"})[name];
      if (!chain && !["Wreck","Pylon","Container","Antenna","Collector"].includes(name)) continue;
      const group = kit.group(name);
      const cell = {...prop,group,source:prop,w,h,d,y,chain,material:name==="Equipment Crate"?"wood":"steel",
        ram:["Wreck","Pylon","Equipment Crate","Antenna"].includes(name),supports:[],required:1};
      group.cells.push(cell);
      kit.cells.push(cell);
      prop.component = cell;
    }
  }
  if (mission.breakableBridges) for (const rect of mission.crossings ?? []) kit.bridge(...rect);
  return kit;
}

class DestructionEngine {
  constructor(sim,renderer,fx,wrecks,kit = campaignStructures(renderer,sim.mission)) {
    Object.assign(this,{sim,renderer,fx,wrecks,kit});
    sim.destruction = this;
    renderer.battlefield.destruction = this;
    this.random = randomFrom(130013);
    this.time = this.broken = this.revision = this.chains = 0;
    this.queue = [];
    this.clouds = [];
    this.chips = [];
    this.rubble = [];
    this.rubbleTiles = new Map();
    this.routes = new WeakMap();
    this.solids = renderer.ballisticSolids.slice();
    for (const cell of kit.cells) {
      if (!cell.source) {
        cell.component = cell;
        cell.name = cell.group.name;
        this.solids.push({min:cell.min,max:cell.max,prop:cell,deck:cell.deck});
      }
    }
    this.reindex();
  }

  reindex() {
    this.renderer.ballisticSolids = this.solids;
    this.sim.terrain.solidIndex = this.renderer.solidIndex = indexSolids(this.solids);
    this.revision++;
  }

  hit(point,power,weapon,primary) {
    const radius = weapon.splash ? Math.min(7,weapon.splash*.72*Math.sqrt(power/110)) :
      clamp(.4+power/60,.6,3.8);
    this.blast(point,power,radius,primary);
  }

  blast(point,power,radius,primary) {
    for (const cell of this.kit.cells) {
      if (cell.hp<=0) continue;
      const distance = structureDistance(cell,point);
      if (cell!==primary && distance>=radius) continue;
      const amount = cell===primary ? power : power*(1-distance/radius);
      if (amount<1) continue;
      cell.hp = Math.max(0,cell.hp-amount);
      if (cell.source) cell.source.hp = cell.hp;
      if (!cell.hp) this.break(cell,point,amount);
      else {
        cell.scar = point.map((v,i)=>clamp(v,cell.min[i],cell.max[i]));
        if (cell.material==="steel" && !cell.source) {
          const data = cell.vertices.slice();
          for (let i=0;i<data.length;i+=VERTEX_SIZE) {
            const distance = Math.hypot(data[i]-point[0],data[i+1]-point[1],data[i+2]-point[2]);
            data[i+2] += .24*Math.exp(-distance*.65);
          }
          cell.vertices = data;
        }
      }
    }
    this.checkSupports();
  }

  checkSupports() {
    for (const cell of this.kit.cells) {
      if (!cell.hp || !cell.supports.length || cell.due) continue;
      const carry = cell.supports.reduce((sum,c)=>sum+Math.min(1,c.hp/(c.maxHp*.45)),0);
      cell.stress = 1-carry/cell.supports.length;
      if (carry<cell.required) {
        cell.due = this.time+.11+this.random()*.23;
        this.queue.push({at:cell.due,cell});
      }
    }
  }

  break(cell,point,power,gravity = false) {
    cell.hp = 0;
    if (cell.source) cell.source.hp = 0;
    this.broken++;
    this.revision++;
    const {x,y,z,material,w,h,d} = cell;
    const center = [x,y+h*.5,z];
    const glass = material==="glass", metal = material==="steel", wood = material==="wood";
    const tint = STRUCTURE_MATERIALS[material][0];
    const energy = clamp(power/75,.38,2.4);
    if (cell.deck) {
      this.sim.mission.gaps.push([x,z,w,d]);
      this.fx.splash([x,0,z],FX_UP,36,1.38);
    }
    if (cell.chain) this.queue.push({at:this.time+.16+this.random()*.17,chain:cell.chain,center});
    const cue = cell.deck ? "bridge-fall" : gravity && cell.slab ? "collapse" : material;
    this.sim.emit("sound",cue,center);
    this.dust(center,glass?.46:cell.slab?2.7:Math.min(2.4,.75+energy*.48));
    this.fx.spray(metal?"spark":glass?"ice":"debris",center,[0,.82,-.6],glass?14:9,
      7*energy,metal?[1,.57,.18]:tint,1.7);
    // Cut through a point biased toward the strike, clamped within the solid.
    if (!glass && this.wrecks.parts.length<74) {
      const cut = center.map((v,i)=>lerp(v,clamp(point[i],cell.min[i],cell.max[i]),.52));
      const axis = normalized([this.random()-.45,this.random()-.5,this.random()-.5]);
      const pieces = fractureArmor(cell.vertices,cut,axis);
      for (const piece of pieces) {
        if (!piece.length) continue;
        const body = this.wrecks.launch(piece.slice(),point,gravity?.13:.45*energy,[0,0,0]);
        if (!body) continue;
        body.structure = cell;
        if (gravity || cell.deck) body.velocity[1] = -1.5;
        if (cell.deck) body.spin[0] += 2.4;
      }
    }
    const count = glass?12:wood?8:4;
    for (let i=0;i<count && this.chips.length<220;i++) {
      const size = .07+this.random()*.22;
      this.chips.push({x,y:y+this.random()*h,z,vx:(this.random()-.5)*12*energy,
        vy:this.random()*6,vz:(this.random()-.55)*10*energy,age:0,size,tint,
        length:wood?size*4:glass?size*.22:size*1.35,angle:this.random()*TAU,material});
    }
  }

  dust(point,size) {
    const [x,y,z] = point;
    for (const cloud of this.clouds) {
      const delta = sub(cloud.pos,point), distance = Math.hypot(...delta);
      if (distance<12) cloud.velocity = delta.map(v=>v*size/Math.max(1,distance));
    }
    if (this.clouds.length===8) this.clouds.shift();
    this.clouds.push({pos:point.slice(),age:0,size,velocity:[0,0,0]});
    for (let i=0;i<4;i++) {
      const a = i*1.57+this.random();
      this.fx.add("plume",[x,y,z],[Math.cos(a)*2,.65+this.random(),Math.sin(a)*2],
        .59*size,2.5+this.random()*2,[.57,.49,.39],.53);
    }
  }

  detonate(chain,origin) {
    this.chains++;
    const electric = chain==="electric", ammo = chain==="ammo";
    const color = electric?[.25,.78,1]:[1,.49,.09];
    if (electric) {
      this.fx.add("pulseImpact",origin,FX_STILL,2.9,.63,color,1);
      this.fx.add("flash",origin,FX_STILL,4.2,.53,color,1);
      this.fx.spray("spark",origin,FX_UP,70,23,color,2);
    } else {
      this.fx.explosion(origin,true);
      if (ammo) for (let i=1;i<=3;i++) {
        this.queue.push({at:this.time+i*.21,point:[origin[0]+Math.sin(i*3)*2,origin[1]+i*.38,origin[2]+Math.cos(i)*2]});
      }
    }
    this.sim.emit("sound",electric ? "arc" : ammo ? "ammo" : "fuel",origin);
    this.blast(origin,electric?145:ammo?205:175,electric?8:ammo?11:10);
  }

  ram(player,dx,dz) {
    if (player.hover || player.jump?.stage==="air" || Math.abs(player.speed)<6) return;
    const [sx,sz] = forward(player.angle), sign = Math.sign(player.speed);
    const x = player.x+dx+sx*4.12*sign, z = player.z+dz+sz*4.12*sign;
    let struck = false;
    for (const cell of this.kit.cells) {
      if (!cell.hp || cell.deck || !(cell.ram || cell.material==="brick" || cell.material==="wood")) continue;
      const y = player.groundY ?? 0;
      if (cell.min[1]>y+1.6 || cell.max[1]<y) continue;
      for (const across of [-1.76,-.85,0,.85,1.76]) {
        const point = [x+sz*across,y+.74,z-sx*across];
        if (structureDistance(cell,point)>.52) continue;
        this.break(cell,point,Math.abs(player.speed)*6);
        struck = true;
        break;
      }
    }
    if (struck) {
      player.speed *= .78;
      this.checkSupports();
      this.sim.physics?.impulse([x,0,z],1);
    }
  }

  update(dt) {
    this.time += dt;
    this.sim.evolution?.update(dt);
    const pending = this.queue;
    this.queue = [];
    let collapsed = false;
    for (const event of pending) {
      if (event.at>this.time) { this.queue.push(event); continue; }
      if (event.chain) this.detonate(event.chain,event.center);
      else if (event.point) this.fx.explosion(event.point,false);
      else if (event.cell.hp>0) {
        const c = event.cell;
        this.break(c,[c.x,c.y,c.z],45,true);
        collapsed = true;
      }
    }
    if (collapsed) this.checkSupports();
    for (const c of this.clouds) {
      c.age += dt;
      const wind = this.fx.field?.wind ?? 1;
      for (let i=0;i<3;i++) {
        c.pos[i] += (c.velocity[i]+[wind*.82,.51,-wind*.26][i])*dt;
        c.velocity[i] *= Math.exp(-1.3*dt);
      }
    }
    this.clouds = this.clouds.filter(c=>c.age<6);
    for (const c of this.chips) {
      c.age += dt;
      c.vy -= 17*dt;
      c.x += c.vx*dt;
      c.z += c.vz*dt;
      c.y += c.vy*dt;
      c.angle += 7*dt;
      const floor = this.renderer.surface.heightAt(c.x,c.z);
      if (c.y<floor) {
        c.y = floor;
        c.vy *= -.36;
        c.vx *= .61;
        c.vz *= .61;
      }
    }
    this.chips = this.chips.filter(c=>c.age<2.8);
    let changed = false;
    for (const part of this.wrecks.parts) {
      if (!part.structure || part.baked) continue;
      if (part.structure.deck && part.age>.31) {
        part.submerged = true;
        continue;
      }
      if (!part.settled) continue;
      part.baked = true;
      poseWreck(part,part.y);
      const vertices = part.pose.slice();
      const bounds = chunkBounds([vertices]);
      this.rubble.push(bounds);
      const key = Math.floor(part.x/16)+"/"+Math.floor(part.z/16);
      if (!this.rubbleTiles.has(key)) this.rubbleTiles.set(key,{x:part.x,z:part.z,batch:new Mesh()});
      this.rubbleTiles.get(key).batch.append(vertices);
      const {min,max} = bounds;
      const floor = this.renderer.surface.heightAt(part.x,part.z);
      // Low shards stay traversable. Tall fragments can stop a round or a tank.
      if (max[1]-floor>.85 && !part.structure.ram && part.radius>.8 && !this.sim.inHazard(part.x,part.z)) {
        this.solids.push({min:[min[0],floor-.1,min[2]],max,rubble:true});
        changed = true;
      }
    }
    if (this.wrecks.parts.some(p=>p.baked || p.submerged)) {
      this.wrecks.parts = this.wrecks.parts.filter(p=>!p.baked && !p.submerged);
    }
    if (changed) this.reindex();
  }

  draw(mesh,stress=false) {
    const eye = this.renderer.eye;
    for (const cell of this.kit.cells) {
      if (cell.hp<=0 || cell.source) continue;
      const {x,y,z,w,h,d} = cell;
      const range = Math.hypot(x-eye[0],z-eye[2]);
      if (range>200) continue;
      if (stress) {
        const load = Math.max(1-cell.hp/cell.maxHp,cell.stress ?? 0,cell.due?1:0);
        mesh.block(x,y,z,w,h,d,[.04+.95*load,.74-.64*load,.56-.52*load],0,1,MATERIAL.glow);
      } else if (range>78) {
        mesh.block(x,y,z,w,h,d,STRUCTURE_MATERIALS[cell.material][0],0,1,MATERIAL.metal);
      } else {
        mesh.append(cell.vertices);
        if (cell.scar) {
          const a = cell.scar;
          for (let i=0;i<5;i++) {
            const b = [a[0]+Math.cos(i*2.52)*.44,a[1]+Math.sin(i*2.52)*.46,a[2]-.028];
            mesh.cylinder(a,b,.034,.008,[.055,.046,.039],MATERIAL.rubber,4);
          }
        }
      }
    }
    for (const {x,z,batch} of this.rubbleTiles.values()) {
      if (Math.hypot(x-eye[0],z-eye[2])<110) mesh.append(batch.vertices);
    }
    for (const c of this.chips) if (Math.hypot(c.x-eye[0],c.z-eye[2])<72) {
      mesh.block(c.x,c.y,c.z,c.size,c.size*.48,c.length,c.tint,c.angle,.71,STRUCTURE_MATERIALS[c.material][1]);
    }
  }

  // Bounded local A*. Replan when a breach opens or debris changes a lane.
  steer(unit,goal,heading) {
    if (!this.broken && !this.sim.evolution?.covers.length) return heading;
    const old = this.routes.get(unit);
    if (old && old.revision===this.revision && this.time<old.until) return old.angle;
    const open = (x,z)=>!this.sim.blocked(x,z,1.24,this.renderer.surface.heightAt(x,z)+.08) &&
      (unit.hover || !this.sim.inHazard(x,z));
    const pass = (x,z,a,b)=>{
      const count = Math.ceil(Math.hypot(a-x,b-z));
      for (let i=1;i<=count;i++) if (!open(lerp(x,a,i/count),lerp(z,b,i/count))) return false;
      return true;
    };
    const remember = angle=>{
      this.routes.set(unit,{revision:this.revision,angle,until:this.time+.42});
      return angle;
    };
    if (pass(unit.x,unit.z,unit.x+Math.sin(heading)*6,unit.z+Math.cos(heading)*6)) return remember(heading);
    const start = {x:unit.x,z:unit.z,g:0,f:0};
    const frontier = [start], seen = new Map();
    const range = node=>Math.hypot(goal.x-node.x,goal.z-node.z);
    let best = start;
    for (let step=0;step<220 && frontier.length;step++) {
      frontier.sort((a,b)=>b.f-a.f);
      const node = frontier.pop();
      if (range(node)<range(best)) best = node;
      if (range(node)<2.6) break;
      for (let i=0;i<8;i++) {
        const dx = Math.round(Math.sin(i*Math.PI/4))*2, dz = Math.round(Math.cos(i*Math.PI/4))*2;
        const x = node.x+dx, z = node.z+dz, key = Math.round(x)+"/"+Math.round(z);
        const g = node.g+Math.hypot(dx,dz);
        if ((seen.get(key) ?? Infinity)<=g || !pass(node.x,node.z,x,z)) continue;
        seen.set(key,g);
        frontier.push({x,z,g,f:g+range({x,z}),prev:node});
      }
    }
    while (best.prev && best.prev!==start) best = best.prev;
    return remember(best===start ? heading+unit.weave*1.35 : Math.atan2(best.x-unit.x,best.z-unit.z));
  }
}
