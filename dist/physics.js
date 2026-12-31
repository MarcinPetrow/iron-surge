"use strict";

// Motion is stepped by simulation time, never by geometry, mirror or shadow passes.
function springMotion(axis,target,dt,frequency,damping) {
  while (dt>0) {
    const h = Math.min(dt,1/120);
    axis.v += ((target-axis.x)*frequency*frequency-2*damping*frequency*axis.v)*h;
    axis.x += axis.v*h;
    dt -= h;
  }
}

function armorDeflection(bearing,normal) {
  const approach = -dot(bearing,normal);
  if (approach<=0 || approach>=.34) return null;
  return normalized(bearing.map((v,i)=>v+2*approach*normal[i]));
}

const VEHICLE_SOIL = {
  taiga:[.83,.88,.93], canyon:[.72,.38,.16], amber:[.52,.32,.11],
  delta:[.22,.19,.09], cinder:[.115,.11,.128]
};

class CombatPhysics {
  constructor(sim,fx,wrecks,surface,{force=1,recoil=1} = {}) {
    Object.assign(this,{sim,fx,wrecks,surface,force,recoil});
    this.overhaul = true;
    this.units = new WeakMap();
    this.plates = [];
    this.burns = [];
    this.waves = [];
    this.random = randomFrom(922);
    this.kick = [0,0,0];
    this.fov = 0;
    this.bounces = 0;
    if (fx.field) fx.field.physics = this;
  }

  state(unit) {
    if (!this.units.has(unit)) {
      const axis = () => ({x:0,v:0});
      this.units.set(unit,{pitch:axis(),roll:axis(),turret:axis(),wheels:new Map(),marks:[],
        heat:[0,0],film:0,dive:axis(),lean:axis(),speed:unit.speed ?? unit.lastSpeed ?? 0,angle:unit.angle,mud:0,load:0,exhaust:0,travel:0,drive:0});
    }
    return this.units.get(unit);
  }

  // Local coordinates keep the hole on the rotating hull.
  impact(shot,hit) {
    const {unit,normal,point} = hit;
    const s = this.state(unit), basis = tankBasis(unit);
    const origin = [unit.x,tankRideHeight(unit,this.sim.time),unit.z];
    const power = clamp(shot.power/36,.35,2.4);
    const reflected = shot.weapon.effect==="shot" && armorDeflection(shot.bearing,normal);
    const strength = reflected ? .28 : power;
    s.marks.push({ricochet:!!reflected,pos:basis.map(axis=>dot(axis,sub(point,origin))),
      normal:basis.map(axis=>dot(axis,normal)),size:.18+.12*strength,time:this.sim.time});
    if (s.marks.length>7) s.marks.shift();
    s.roll.v += dot(normal,basis[0])*strength*.74;
    s.pitch.v += dot(normal,basis[2])*strength*.65;
    this.impulse(point,strength*.46);
    if (reflected) {
      this.bounces++;
      this.fx.spray("spark",point,reflected,36,32,[1,.65,.14],.82);
      this.fx.add("glint",point,FX_STILL,1.3,.19,[1,.86,.54],1);
      return reflected;
    }
    this.fx.spray("ember",point,normal,12,9,FX_HEAT,1.2);
    for (let i=0;i<3;i++) {
      const v = normal.map(a=>a*power*3+this.random()*4-2);
      v[1] += 3;
      this.plates.push({p:[...point],v,age:0,size:.09+this.random()*.23,spin:5+this.random()*12});
    }
    if (this.plates.length>48) this.plates.splice(0,this.plates.length-48);
    return null;
  }

  impulse(point,strength) {
    const p = this.sim.player;
    const delta = [p.x-point[0],.95,p.z-point[2]];
    const d = Math.hypot(...delta);
    const weight = strength/(1+.075*d*d);
    for (let i=0;i<3;i++) this.kick[i] = clamp(this.kick[i]+delta[i]*weight/d,-1,1);
  }

  blast(x,z,scale) {
    const power = scale*this.force;
    if (this.fx.field) this.fx.field.shock = {x,z,scale:power,start:this.fx.field.time};
    this.waves.push({x,z,power,radius:0,seen:new WeakSet()});
    if (this.waves.length>6) this.waves.shift();
    this.impulse([x,0,z],power*3);
    for (let i=0;i<24;i++) {
      const a = i*TAU/24, dx = Math.cos(a), dz = Math.sin(a);
      const px = x+dx*2, pz = z+dz*2;
      if (this.fx.surface(px,pz)==="water") {
        if (i%6===0) this.fx.field.wave(px,pz,power);
      } else {
        this.fx.add("dust",[px,this.surface.heightAt(px,pz)+.14,pz],[dx*9*power,.5,dz*9*power],
          .58,1.42,[.53,.39,.27],.68);
      }
    }
  }

  destroy(unit) {
    const point = [unit.x,tankRideHeight(unit,this.sim.time)+.63,unit.z];
    this.burns.push({point,age:0,next:0,stage:0});
    if (this.burns.length>10) this.burns.shift();
    this.impulse(point,this.force*4);
  }

  advanceUnit(unit,dt) {
    const s = this.state(unit), speed = unit.speed ?? unit.lastSpeed ?? 0;
    const accel = clamp((speed-s.speed)/Math.max(.001,dt),-25,25);
    const turn = clamp(angleDelta(unit.angle,s.angle)/Math.max(.001,dt),-4,4);
    s.speed = speed;
    s.angle = unit.angle;
    s.load = clamp(Math.abs(speed)*.058+Math.abs(accel)*.018,0,1);
    const enhanced = this.overhaul && unit===this.sim.player;
    if (enhanced) {
      const field = this.fx.field;
      const rain = field?.rain ?? 0;
      const spray = clamp((unit.sinkDepth ?? 0)*4,0,1);
      const flow = Math.max(rain,spray);
      s.film += (flow-s.film)*(1-Math.exp(-dt*(flow>s.film ? 2 : .055+Math.abs(speed)*.006)));
      for (let i=0;i<2;i++) s.heat[i] *= Math.exp(-dt*(.31+.35*s.film));
      springMotion(s.dive,clamp(-accel*.0016,-.04,.04),dt,14,.48);
      springMotion(s.lean,clamp(turn*speed*.0015,-.05,.05),dt,11,.58);
    }
    if (unit.lastShot!==undefined && unit.lastShot!==s.shot) {
      s.shot = unit.lastShot;
      if (enhanced && Number.isFinite(s.shot)) {
        const i = unit.lastBarrel===-1 ? 0 : 1;
        s.heat[i] = Math.min(1,s.heat[i]+.52);
      }
      const recoil = this.recoil*(unit.weapon===0 ? 1 : 1.28);
      s.pitch.v -= Math.cos(unit.aim-unit.angle)*1.25*recoil;
      s.roll.v += Math.sin(unit.aim-unit.angle)*1.08*recoil;
      s.turret.v += (unit.lastBarrel ?? 1)*.84*recoil;
      if (unit===this.sim.player) {
        const direction = gunDirection(unit);
        this.kick = direction.map((v,i)=>-v*.64*recoil+(i===1?.26*recoil:0));
      }
    }
    let roll = 0, pitch = 0;
    const contact = vehicleTrackContact(unit,this.surface);
    if (contact) {
      for (const side of [-1,1]) {
        const wheels = IS09_TRACK_GEOMETRY.wheels;
        const offsets = s.wheels.get(side) ?? wheels.map(()=>({x:0,v:0}));
        s.wheels.set(side,offsets);
        for (let i=0;i<wheels.length;i++) {
          const value = clamp(contact(side*1.235*IS09_HULL_SCALE[0],wheels[i]),-.39,.49);
          const transfer = enhanced ? wheels[i]*s.dive.x*.43-side*s.lean.x : 0;
          springMotion(offsets[i],clamp(value+transfer,-.39,.49),dt,40,.65);
          roll += offsets[i].x*side/27;
          pitch -= offsets[i].x*wheels[i]/90;
        }
      }
    } else s.wheels.clear();
    springMotion(s.pitch,pitch-accel*.002,dt,10,.58);
    springMotion(s.roll,roll+turn*speed*.002,dt,12,.54);
    springMotion(s.turret,0,dt,19,.45);
    const field = this.fx.field;
    const wet = field?.wet ?? 0, rain = field?.rain ?? 0;
    const paved = this.fx.surface(unit.x,unit.z)==="pavement";
    const pickup = unit.hover || !contact ? 0 : Math.abs(speed)*(.004+wet*.042)*(paved?.24:1);
    s.mud = clamp(s.mud+dt*(pickup*(1-s.mud)-rain*.14*s.mud),0,1);
    s.exhaust -= dt;
    if (s.exhaust>0 || !near(unit,this.sim.player,48)) return;
    s.exhaust = .17-.12*s.load;
    const [dx,dz] = forward(unit.angle);
    const rear = unit.profile ? 1.62 : 3.93;
    for (const side of [-1,1]) {
      const x = unit.x-dx*rear+side*.98*dz, z = unit.z-dz*rear-side*.98*dx;
      const y = tankRideHeight(unit,this.sim.time)+.96;
      const jet = 1.1+s.load*4;
      this.fx.add(unit.hover?"vapor":"smoke",[x,y,z],[-dx*jet,1,-dz*jet],.17+.24*s.load,.94,
        unit.hover?[.35,.72,1]:[.16,.17,.18],.29+.48*s.load);
      if (s.load>.38) this.fx.add("fire",[x,y,z],[-dx*jet,0,-dz*jet],.16+s.load*.18,.22,
        unit.hover?[.16,.65,1]:[1,.46,.08],.91);
      if (contact && s.load>.45) this.fx.spray("debris",[x,y-.68,z],[-dx,1,-dz],3,4+wet*5,[.3,.17,.09],.65);
    }
  }

  update(dt) {
    for (const unit of [...this.sim.players,...this.sim.enemies]) {
      if (unit.hp>0 && near(unit,this.sim.player,85)) this.advanceUnit(unit,dt);
    }
    this.kick = this.kick.map(v=>v*Math.exp(-dt*9));
    this.fov = lerp(this.fov,this.state(this.sim.player).load,1-Math.exp(-dt*4));
    for (const w of this.waves) {
      w.radius += 18*dt;
      for (const b of [...this.wrecks.parts,...this.plates,...this.fx.live]) {
        if (w.seen.has(b) || (b.type && !["smoke","dust","debris","ember","plume"].includes(b.type))) continue;
        const dx = (b.p?.[0] ?? b.x)-w.x, dz = (b.p?.[2] ?? b.z)-w.z;
        const d = Math.hypot(dx,dz);
        if (d>w.radius || d<.01 || d<w.radius-18*dt-.45) continue;
        w.seen.add(b);
        const speed = 5*w.power/(1+d*.41);
        const v = [speed*dx/d,speed*.46,speed*dz/d];
        if (b.type) {
          b.vx += v[0]; b.vy += v[1]; b.vz += v[2];
        } else {
          const velocity = b.velocity ?? b.v;
          for (let i=0;i<3;i++) velocity[i] += v[i];
          if (b.velocity) b.settled = false;
        }
      }
    }
    this.waves = this.waves.filter(w=>w.radius<17);
    for (const b of this.plates) {
      b.age += dt;
      b.v[1] -= 16*dt;
      for (let i=0;i<3;i++) b.p[i] += b.v[i]*dt;
      const floor = this.surface.heightAt(b.p[0],b.p[2])+.044;
      if (b.p[1]<floor) {
        b.p[1] = floor;
        b.v[1] *= -.31;
        b.v[0] *= .64;
        b.v[2] *= .64;
      }
    }
    this.plates = this.plates.filter(b=>b.age<7);
    for (const fire of this.burns) {
      fire.age += dt;
      const {point,age} = fire;
      if (age>=[.44,1.24,2.36][fire.stage]) {
        fire.stage++;
        const size = this.force*(1.55-.24*fire.stage);
        this.fx.add("detonation",point,[0,1,0],4*size,.34,[1,.64,.19]);
        this.fx.add("shell",point,FX_STILL,3.8*size,.54,[1,.43,.09],.86);
        this.fx.spray("comet",point,FX_UP,26,19*size,FX_HEAT,1.4);
        this.blast(point[0],point[2],size);
      }
      if (age>=fire.next) {
        fire.next = age+.10+age*.013;
        const strength = Math.min(1,(30-age)/14);
        const offset = [point[0]+this.random()-.5,point[1],point[2]+this.random()-.5];
        this.fx.add("flame",offset,[.2,2,0],1.3*strength,.85,[1,.34,.04],.94);
        this.fx.add("plume",offset,[.6,2.5,.4],1.18,3.3,[.15,.13,.12],.74*strength);
      }
    }
    this.burns = this.burns.filter(b=>b.age<30);
  }

  draw(mesh,unit,time,player,lod) {
    const s = this.state(unit), start = mesh.length;
    const service = this.overhaul && unit===this.sim.player && player && lod===0 ? s : null;
    const pose = {...unit,service,chassis:s,recoilScale:this.recoil,aim:unit.aim+s.turret.x};
    drawTank(mesh,pose,time,player,lod,undefined,this.surface);
    if (pose.vehicleMeshes) unit.vehicleMeshes = pose.vehicleMeshes;
    // Fractional tag stays inside the material's half-unit interval.
    if (service) for (let i=start+9;i<mesh.length;i+=VERTEX_SIZE) {
      const m = mesh.data[i];
      if (m===MATERIAL.armor || m===MATERIAL.platedSteel || m===MATERIAL.castArmor ||
          m===MATERIAL.ceramicArmor || m===MATERIAL.trackSteel || m===MATERIAL.optics || m===MATERIAL.rubber)
        mesh.data[i] += .125;
    }
    if (lod===2 || (!s.marks.length && s.mud<.01)) return;
    const basis = tankBasis(unit);
    const origin = [unit.x,tankRideHeight(unit,time),unit.z];
    const world = v => [0,1,2].map(i=>basis[0][i]*v[0]+basis[1][i]*v[1]+basis[2][i]*v[2]);
    const marks = s.marks.map(m=>({...m,p:world(m.pos).map((v,i)=>v+origin[i]),n:world(m.normal)}));
    const data = mesh.data;
    const mud = (service && VEHICLE_SOIL[this.sim.mission?.biome]) || [.31,.175,.071];
    for (let i=start;i<mesh.length;i+=VERTEX_SIZE) {
      if (data[i+9]===MATERIAL.glow) continue;
      const h = data[i+1]-origin[1];
      if (s.mud>.01 && h<1.6) {
        const grit = Math.sin(data[i+10]*31+data[i+12]*23)*.19+Math.cos(data[i+11]*41)*.14;
        const amount = s.mud*clamp(1.48-h+grit,0,1);
        for (let j=0;j<3;j++) data[i+3+j] = lerp(data[i+3+j],mud[j]*(1+grit),amount);
      }
      for (const {p,n,size} of marks) {
        const x = data[i]-p[0], y = data[i+1]-p[1], z = data[i+2]-p[2];
        const weight = 1-(x*x+y*y+z*z)/(size*size*4);
        if (weight<=0) continue;
        for (let j=0;j<3;j++) {
          data[i+j] -= n[j]*weight*.115;
          data[i+j+3] *= 1-weight*.81;
        }
      }
    }
    for (const {p,n,size,ricochet,time:hitTime} of marks) {
      const along = d => p.map((v,i)=>v+n[i]*d);
      if (service) {
        const axis = normalized(cross(n,Math.abs(n[1])>.9?[1,0,0]:FX_UP));
        const up = cross(n,axis);
        const edge = (i,r,d)=>along(d).map((v,j)=>v+size*r*(
          axis[j]*Math.cos(i*TAU/13)*(ricochet?1.7:1)+up[j]*Math.sin(i*TAU/13)*(ricochet?.29:1)));
        for (let i=0;i<13;i++) {
          mesh.triangle(edge(i,.91,.048),edge(i+1,.91,.048),edge(i+.35,1.1+.44*Math.sin(i*7),.011),
            i%3 ? [.51,.49,.43] : [.21,.17,.13],MATERIAL.metal);
          if (ricochet) mesh.triangle(along(.05),edge(i,.93,.048),edge(i+1,.93,.048),[.61,.53,.42],MATERIAL.metal);
        }
        if (ricochet) continue;
      }
      mesh.cylinder(along(-.21),along(.043),size*1.35,size,[.06,.044,.035],MATERIAL.metal,9);
      mesh.cylinder(along(.042),along(.057),size*.87,size*.68,[.016,.014,.013],MATERIAL.rubber,9);
      const heat = Math.exp(-1.3*(time-hitTime));
      const tangent = normalized(cross(n,Math.abs(n[1])>.9?[1,0,0]:FX_UP));
      for (const k of [-1,0,1]) {
        const rib = d=>along(.069).map((v,i)=>v+size*(tangent[i]*d+cross(n,tangent)[i]*k*.28));
        mesh.cylinder(rib(-.49),rib(.49),.022,.025,[.25+heat,.12+.23*heat,.05],heat>.12?MATERIAL.glow:MATERIAL.metal,5);
      }
    }
  }

  drawWorld(mesh) {
    for (const {p,age,size,spin} of this.plates) {
      mesh.block(...p,size,.063,size*.69,[.27,.23,.17],spin*age,1,MATERIAL.trackSteel);
    }
    for (const {point,age} of this.burns) {
      const [x,,z] = point;
      const y = this.surface.heightAt(x,z);
      const sink = clamp((age-26)*.25,0,1);
      mesh.block(x,y+.22-sink,z,2.4,.62,3.04,[.063,.055,.05],.18,.74,MATERIAL.platedSteel);
      for (let i=-2;i<=2;i++) {
        mesh.block(x+.45*i,y+.54-sink,z,.14,.12,1.67,[.62,.105,.018].map(v=>v*Math.exp(-age*.09)),.18,1,MATERIAL.glow);
      }
    }
  }

  camera(r,unit,cockpit) {
    if (cockpit || r.reduceMotion) return;
    const gain = .11*this.fov+.05*Math.hypot(...this.kick);
    r.zoom = r.zoom.map(v=>v/(1+gain));
    const vertical = Math.sin(this.sim.time*61)*this.kick[1];
    r.eye = r.eye.map((v,i)=>v+this.kick[i]*.32+r.up[i]*vertical*.11);
    r.front = normalized(r.front.map((v,i)=>v+r.up[i]*vertical*.035+r.right[i]*this.state(unit).turret.x*.20));
    r.right = normalized(cross(FX_UP,r.front));
    r.up = cross(r.front,r.right);
  }
}
