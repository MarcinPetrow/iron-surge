"use strict";

const FX_LIMIT = 520;
const FX = Object.freeze({
  dust: {shape:0, drag:1.7, lift:.16, growth:1.9},
  smoke: {shape:0, drag:.83, lift:.51, growth:1.4},
  vapor: {shape:0, drag:2.5, lift:.81, growth:1.85},
  flash: {shape:1, glow:true, light:true, growth:.76},
  muzzle: {shape:1, glow:true, light:true, oriented:true, growth:.61},
  spark: {shape:2, glow:true, streak:true, gravity:14, drag:.69, bounce:.36},
  droplet: {shape:2, streak:true, gravity:15, drag:.72, splash:true},
  debris: {shape:3, gravity:17, drag:.41, bounce:.32},
  ripple: {shape:4, surface:true, growth:4.1},
  scorch: {shape:5, surface:true, growth:.08},
  ember: {shape:2, glow:true, streak:true, gravity:3.9, drag:1.27, bounce:.24},
  fire: {shape:1, glow:true, growth:.66, lift:1.7},
  ion: {shape:4, glow:true, growth:2.9},
  shock: {shape:4, glow:true, surface:true, growth:3.7}
});

const FX_WATER = [.65,.87,1];
const FX_HEAT = [1,.36,.085];
const FX_SMOKE = [.27,.276,.31];

class ParticleSystem {
  constructor(mission, capacity = FX_LIMIT, random = Math.random) {
    this.mission = mission;
    this.random = random;
    this.capacity = capacity;
    this.live = [];
    this.free = Array.from({length:capacity},() => ({}));
    this.fires = [];
  }

  range(lo, hi) {
    return lerp(lo,hi,this.random());
  }

  surface(x,z) {
    return mapMaterial(this.mission,x,z);
  }

  floorAt(x,z) {
    if (this.floor) return this.floor.heightAt(x,z);
    return hazardAt(this.mission,x,z) ? -.1 : 0;
  }

  add(type, point, velocity, size, life, color, opacity = 1, normal = [0,1,0]) {
    const style = FX[type];
    const routine = type === "dust" || type === "ripple" || type === "droplet" || type === "vapor" || type === "scorch";
    if (routine && this.free.length <= Math.min(72,Math.floor(this.capacity*.18))) return;
    let p = this.free.pop();
    if (!p) {
      if (!style.light) return;
      const replace = this.live.findIndex(candidate => !candidate.style.light);
      if (replace < 0) return;
      p = this.live[replace];
      const last = this.live.pop();
      if (replace < this.live.length) this.live[replace] = last;
    }
    p.type = type;
    p.style = style;
    [p.x,p.y,p.z] = point;
    [p.vx,p.vy,p.vz] = velocity;
    p.size = size;
    p.age = 0;
    p.life = life;
    p.color = color;
    p.opacity = opacity;
    p.normal = normal;
    p.angle = this.range(0,TAU);
    p.spin = this.range(-1.9,1.9);
    p.seed = this.range(0,64);
    p.bounces = 0;
    this.live.push(p);
  }

  spray(type, point, direction, amount, speed, color, spread = .85) {
    const [dx,dy,dz] = direction;
    const style = FX[type];
    for (let i=0;i<amount;i++) {
      const v = this.range(speed*.28,speed);
      const ray = normalized([dx+this.range(-spread,spread),dy+this.range(-spread,spread),dz+this.range(-spread,spread)]);
      const size = style.streak ? this.range(.019,.050) : this.range(.045,.14);
      const life = type === "debris" ? this.range(.76,1.65) : type === "ember" ? this.range(.52,1.36) : this.range(.21,.69);
      const shade = this.range(.66,1.08);
      this.add(type,point,ray.map(n => n*v),size,life,colorScale(color,shade),.91);
    }
  }

  splash(point, direction, amount, scale) {
    this.spray("droplet",point,direction,amount,8*scale,FX_WATER,.96);
    this.add("ripple",[point[0],-.075,point[2]],[0,0,0],.17*scale,.76,FX_WATER,.49);
    this.add("vapor",point,[direction[0],1.15,direction[2]],.30*scale,.64,FX_WATER,.32);
  }

  wake(unit, traveled, velocity, time) {
    if (traveled < .015 || time < (unit.nextWake ?? 0)) return;
    unit.nextWake = time + this.range(.055,.089);
    const [fx,fz] = forward(unit.angle);
    const speed = Math.sign(velocity);
    const strength = clamp(Math.abs(velocity)/15,.26,1.55);
    for (const side of [-1,1]) {
      const x = unit.x - speed*fx*1.58 + fz*side*1.05;
      const z = unit.z - speed*fz*1.58 - fx*side*1.05;
      const type = this.surface(x,z);
      const point = [x,this.floorAt(x,z)+(type === "water" || type === "lava" ? .05 : .14),z];
      const drift = [-fx*speed*.75+fz*side*.65, this.range(.28,.68), -fz*speed*.75-fx*side*.65];
      if (type === "water") {
        this.splash(point,normalized([drift[0],1.2,drift[2]]),unit.hover ? 5 : 3,strength);
        if (strength > .56) this.add("ripple",[x,-.072,z],[0,0,0],.36*strength,1.04,
          [.57,.71,.68],.33);
      } else if (type === "lava") {
        this.spray("ember",point,[drift[0],1,drift[2]],4,4.7*strength,FX_HEAT);
        this.add("vapor",point,drift,.34,.91,[.57,.27,.22],.47);
      } else {
        const dust = this.mission.ground.map(v => v*.78 + .23);
        this.add("dust",point,drift,.27 + strength*.18,this.range(.74,1.34),dust,type === "pavement" ? .28 : .49);
      }
    }
  }

  trackThrust(unit,landing) {
    const [fx,fz] = forward(unit.angle);
    for (const end of [-1,1]) {
      for (const side of [-1,1]) {
        const x = unit.x + end*fx*1.74 + side*fz*1.21;
        const z = unit.z + end*fz*1.74 - side*fx*1.21;
        const type = this.surface(x,z);
        const drift = [end*fx + side*fz*.72,.46,end*fz - side*fx*.72];
        if (type === "water") {
          this.splash([x,-.06,z],normalized([drift[0],1.2,drift[2]]),6,.82);
        } else if (type === "lava") {
          this.spray("ember",[x,-.05,z],drift,6,5.2,FX_HEAT);
        } else {
          const dust = this.mission.ground.map(v => v*.78+.23);
          const floor = this.floorAt(x,z);
          this.add("dust",[x,floor+.10,z],drift,landing ? .51 : .37,this.range(.65,.96),dust,landing ? .66 : .49);
          if (type === "pavement" && landing) this.spray("spark",[x,floor+.075,z],drift,3,5.3,[1,.65,.26],.44);
        }
      }
    }
  }

  muzzle(point, direction, color, pulse, enemy) {
    this.add("muzzle",point,direction.map(n => n*1.38),pulse ? .82 : .58,.125,color,1);
    const offset = point.map((v,i) => v + direction[i]*.3);
    this.add(pulse ? "ion" : "fire",offset,direction.map(n => n*3.2),pulse ? .19 : .32,.16,color,.79);
    this.spray("spark",offset,direction,enemy ? 4 : 8,pulse ? 12 : 18,color,.37);
    this.add("smoke",point,[direction[0]*1.4, .36+direction[1]*1.4,direction[2]*1.4],.31,.96,FX_SMOKE,.57);
  }

  impact(point, normal, surface, incoming, color, pulse) {
    const n = normal;
    const surfacePoint = point.map((v,i) => v + n[i]*.031);
    const incident = dot(incoming,n);
    const reflected = normalized(incoming.map((v,i) => v - n[i]*incident*1.65 + n[i]*.47));
    if (surface === "water") {
      this.splash(surfacePoint,reflected,pulse ? 20 : 13,pulse ? 1.48 : 1);
      return;
    }
    if (surface === "lava") {
      this.spray("ember",surfacePoint,reflected,pulse ? 26 : 17,10.4,FX_HEAT);
      this.add("vapor",surfacePoint,[0,.94,0],.44,1.1,[.56,.29,.23],.62);
      return;
    }
    if (surface === "earth") {
      const dust = this.mission.ground.map(v => v*.82 + .19);
      this.spray("debris",surfacePoint,reflected,pulse ? 15 : 9,8,dust);
      this.add("dust",surfacePoint,[reflected[0],.55,reflected[2]],.53,1.2,dust,.68);
    } else {
      this.spray("spark",surfacePoint,reflected,pulse ? 21 : 15,16,pulse ? color : [1,.67,.27],.65);
      this.add("smoke",surfacePoint,[n[0]*.72,.55+n[1]*.4,n[2]*.72],.21,.91,FX_SMOKE,.58);
      if (surface !== "armor") this.add("scorch",surfacePoint,[0,0,0],pulse ? .43 : .27,6.2,[.045,.039,.050],.67,n);
    }
    this.add("flash",surfacePoint,[0,0,0],pulse ? .65 : .37,.105,color,.83);
    if (pulse) this.add("ion",surfacePoint,[0,.22,0],.30,.29,color,.7);
  }

  weaponImpact(weapon, point, normal) {
    const offset = point.map((v,i) => v+normal[i]*.10);
    const {color,effect} = weapon;
    if (effect === "grenade") {
      this.add("flash",offset,[0,.37,0],1.21,.21,[1,.67,.31],.97);
      this.add("shock",offset,[0,0,0],.91,.39,[1,.58,.26],.64,normal);
      this.spray("debris",offset,normal,16,12,[.41,.31,.24],1.12);
      this.add("smoke",offset,[0,1.14,0],.78,1.58,[.29,.25,.23],.78);
    } else if (effect === "plasma") {
      this.add("shock",offset,[0,0,0],1.18,.56,color,.93,normal);
      this.add("flash",offset,[0,.8,0],1.35,.25,color,1);
      this.spray("ember",offset,normal,19,12,color,1.3);
      this.add("vapor",offset,[0,.9,0],.69,1.15,[.46,.67,.26],.72);
    } else if (effect === "cryo") {
      this.add("vapor",offset,[0,.4,0],.68,1.04,[.64,.80,1],.87);
      this.spray("spark",offset,normal,13,9,[.60,.86,1],1.1);
      this.add("shock",offset,[0,0,0],.40,.46,color,.62,normal);
    } else if (effect === "rail") {
      this.add("shock",offset,[0,0,0],.43,.32,color,.91,normal);
      this.spray("spark",offset,normal,7,17,[1,.61,.99],.42);
    }
  }

  explosion(point, large) {
    const scale = large ? 1.45 : 1;
    this.add("flash",point,[0,.7,0],1.73*scale,.25,[1,.72,.31],1);
    this.spray("spark",point,[0,1,0],large ? 44 : 31,21,FX_HEAT,1.4);
    this.spray("debris",point,[0,.9,0],large ? 23 : 16,13,[.32,.29,.26],1.15);
    for (let i=0;i<7;i++) {
      const offset = [point[0]+this.range(-.84,.84)*scale,point[1]+i*.19,point[2]+this.range(-.84,.84)*scale];
      this.add(i < 3 ? "fire" : "smoke",offset,[this.range(-.9,.9),this.range(.65,2.2),this.range(-.9,.9)],
        this.range(.51,1.17)*scale,this.range(i < 3 ? .30 : 1.6,i < 3 ? .69 : 3.5),i < 3 ? FX_HEAT : FX_SMOKE,.76);
    }
    this.fires.push({point, age:0, life:large ? 7 : 4.8, next:0});
    if (this.fires.length > 10) this.fires.shift();
  }

  update(dt) {
    for (let i=this.live.length-1;i>=0;i--) {
      const p = this.live[i], style = p.style;
      p.age += dt;
      if (!style.surface && p.age < p.life) {
        const damp = Math.exp(-(style.drag ?? 0)*dt);
        p.vx *= damp;
        p.vy = p.vy*damp + ((style.lift ?? 0)-(style.gravity ?? 0))*dt;
        p.vz *= damp;
        p.x += p.vx*dt;
        p.y += p.vy*dt;
        p.z += p.vz*dt;
        p.angle += p.spin*dt;
        if (style.gravity && p.vy < 0) {
          const surface = this.surface(p.x,p.z);
          const wet = surface === "water" || surface === "lava";
          const level = this.floorAt(p.x,p.z);
          if (p.y <= level) {
            if (style.splash && surface === "water" && p.seed % 3 < .52) {
              this.add("ripple",[p.x,-.078,p.z],[0,0,0],.10,.44,FX_WATER,.27);
            }
            if (style.bounce && !wet && p.bounces < 2 && Math.abs(p.vy) > .9) {
              p.bounces++;
              p.y = level+.014;
              p.vy *= -style.bounce;
              p.vx *= .57;
              p.vz *= .57;
            } else p.age = p.life;
          }
        }
      }
      if (p.age >= p.life) {
        this.live[i] = this.live[this.live.length-1];
        this.live.pop();
        this.free.push(p);
      }
    }
    this.fires = this.fires.filter(fire => {
      fire.age += dt;
      if (fire.age >= fire.life) return false;
      if (fire.age >= fire.next) {
        const [x,y,z] = fire.point;
        fire.next = fire.age + this.range(.13,.25);
        const opacity = 1-fire.age/fire.life;
        this.add("smoke",[x+this.range(-.75,.75),y,z+this.range(-.75,.75)],[.33,1.2,.12],.54,2.65,FX_SMOKE,.67*opacity);
        this.add("fire",[x,y-.32,z],[.16,.94,.18],.48,.36,FX_HEAT,.77*opacity);
      }
      return true;
    });
  }
}

function particleSize(p) {
  return p.size * (1 + p.age/p.life*(p.style.growth ?? 0));
}

function particleOpacity(p) {
  const age = p.age/p.life;
  if (p.style.light) return p.opacity*Math.pow(1-age,1.35);
  if (p.type === "scorch") return p.opacity*(1-clamp((age-.68)/.32,0,1));
  const fadeIn = p.style.shape === 0 ? clamp(.28+age*7,0,1) : 1;
  return p.opacity*fadeIn*Math.pow(1-age,p.style.streak ? .61 : 1.24);
}
