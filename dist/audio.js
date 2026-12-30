"use strict";

// [sample, gain, playback speed, delay in seconds]. Effects share recorded layers.
const FOLEY = {
  thunder:[["thunder",.91,1]],
  shot:[["gun",1,1],["latch",.32,.93,.32]],
  pulse:[["gun",.69,1.3],["arc",.51,.85]],
  grenade:[["burst",.65,.71],["rocket",.29,.87]],
  rail:[["gun",.76,1.15],["whizz",.72,.87,.04]],
  plasma:[["rocket",.83,.77],["arc",.55,.65]],
  cryo:[["glass",.52,.71],["rocket",.59,1.32]],
  explosion:[["blast",1,.93],["fall",.37,1.1,.18]],
  "grenade-impact":[["blast",.88,1.19],["snap",.28,1.4,.15]],
  "plasma-impact":[["blast",.91,.78],["arc",.44,1.1,.06]],
  fuel:[["blast",1,.79],["rocket",.47,.58,.22]],
  ammo:[["blast",.85,1.06],["burst",.68,1.06,.16],["burst",.55,.9,.72]],
  "bridge-fall":[["fall",.91,.79],["water",.84,.85,.39]],
  collapse:[["fall",1,.94],["snap",.38,.8,.2]],
  ricochet:[["whizz",.86,1],["clang",.38,1.23]],
  steel:[["clang",.78,.74]], metal:[["clang",.69,1.27]],
  armor:[["clang",.72,.96],["snap",.31,.84]],
  damage:[["clang",.67,.61],["burst",.36,.63]],
  wood:[["snap",.87,.94]], glass:[["glass",.8,1]], arc:[["arc",.88,1]],
  concrete:[["fall",.53,1.38]], brick:[["snap",.52,1.32],["fall",.36,1.65]],
  pavement:[["snap",.5,.9]], earth:[["fall",.27,1.42]],
  water:[["water",.63,1.2]], lava:[["water",.55,.73],["arc",.22,.73]],
  landing:[["latch",.58,.65],["fall",.34,1.39]],
  takeoff:[["rocket",.47,1.42]], hover:[["rocket",.42,.83]],
  supply:[["latch",.5,1.21]], success:[["latch",.37,.86],["drums",.41,1]]
};
const CUE_LIMITS = {glass:.13,steel:.19,wood:.14,brick:.16,concrete:.21,collapse:.55,
  "bridge-fall":.45,arc:.16,ricochet:.09,ammo:.28,fuel:.4};
const normalizeSoundtrack = style => ["drums","ambient"].includes(style) ? style : "adaptive";

class GameAudio {
  constructor(muted,musicOff,soundtrack) {
    this.muted = muted;
    this.musicOff = musicOff;
    this.soundtrack = normalizeSoundtrack(soundtrack);
    this.mode = "menu";
    this.theme = 0;
    this.resetMood();
    this.lastCue = new Map();
    this.clips = {};
    this.transients = 0;
    this.lastImpact = -Infinity;
    this.ear = [0,2,0];
    this.engines = [];
  }

  resetMood() {
    this.intensity = this.pressure = this.battle = this.alert = 0;
    this.hold = this.recovery = 0;
    this.mood = "patrol";
    this.critical = false;
  }

  // Mission clock only. Pausing freezes both the hold and release periods.
  situation(dt,danger,hp,extracting) {
    this.hold = Math.max(0,this.hold-dt);
    this.recovery = Math.max(0,this.recovery-dt);
    this.critical = hp>0 && hp<=25;
    const combat = this.hold>0;
    this.mood = combat ? (this.critical ? "critical" : "combat") :
      danger>.16 || this.critical ? "contact" : extracting ? "extraction" :
      this.recovery>0 ? "aftermath" : "patrol";
    const smooth = (a,b,rise,fall)=>b+(a-b)*Math.exp(-dt/(b>a ? rise : fall));
    this.pressure = smooth(this.pressure,0,.1,3);
    this.intensity = smooth(this.intensity,danger,.28,1.3);
    this.battle = smooth(this.battle,combat ? 1 : 0,.26,1.65);
    this.alert = smooth(this.alert,combat ? 1 : this.mood==="contact" ? .62 : 0,.52,1.8);
    this.mix();
  }

  registerCue(name,source) {
    if (this.mode!=="playing") return;
    if (source && Math.hypot(source[0]-this.ear[0],source[2]-this.ear[2])>65) return;
    if (!["shot","plasma","rail","pulse","cryo","grenade","damage","ricochet","explosion","fuel","ammo","arc"].includes(name)) return;
    this.hold = 4;
    this.recovery = 10;
    this.pressure = Math.min(1,this.pressure+(name==="damage" ? .55 : .32));
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio) return;
      try { this.setup(new Audio()); }
      catch {
        this.ctx?.close?.().catch(() => {});
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === "running") this.sync();
    else if (this.ctx.state !== "closed") this.ctx.resume().then(() => this.sync()).catch(() => {});
  }

  setup(ctx) {
    this.ctx = ctx;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -18;
    limiter.ratio.value = 4;
    limiter.attack.value = .006;
    limiter.release.value = .22;
    limiter.connect(ctx.destination);
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(limiter);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = .78;
    this.sfx.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0;
    this.musicBus.connect(this.master);
    this.duck = ctx.createGain();
    this.duck.connect(this.musicBus);
    this.ready = Promise.all(AUDIO_BANKS.map(async bank=>{
      const bytes = Uint8Array.from(atob(bank.data),c=>c.charCodeAt(0));
      const buffer = await ctx.decodeAudioData(bytes.buffer);
      for (const [name,[start,length]] of Object.entries(bank.times)) {
        this.clips[name] = {buffer,start,length};
      }
      if (bank.times.idle) this.engines = Array.from({length:3},()=>this.engine());
      if (bank.times.battle) this.startScore();
      this.sync();
    }));
    this.ready.catch(error=>console.error("Audio bank unavailable",error));
    ctx.addEventListener?.("statechange",() => this.sync());
  }

  loop(name,target,when) {
    const {buffer,start,length} = this.clips[name];
    const node = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    gain.gain.value = 0;
    node.buffer = buffer;
    node.loop = true;
    node.loopStart = start;
    node.loopEnd = start+length;
    node.connect(gain).connect(target);
    node.start(when,start);
    return {node,gain:gain.gain};
  }

  startScore() {
    const at = this.ctx.currentTime+.04;
    this.layers = ["patrol","battle","drums"].map(name=>this.loop(name,this.duck,at));
    this.mix();
  }

  levels() {
    if (this.soundtrack==="drums") return [0,.83,.62];
    if (this.soundtrack==="ambient") return [1,0,0];
    const fight = this.battle, contact = this.alert*(1-fight);
    const urgency = this.critical ? 1 : this.pressure;
    return [
      (1-fight)*(this.mood==="extraction" ? 1.16 : 1),
      fight*(.86-.12*urgency),
      contact*.61+fight*(.39+.54*urgency)
    ];
  }

  mix() {
    if (!this.layers) return;
    const levels = this.levels();
    this.layers.forEach((layer,i)=>layer.gain.setTargetAtTime(levels[i],this.ctx.currentTime,.18));
  }

  setMute(muted) {
    this.muted = muted;
    this.sync();
  }

  setMusic(musicOff) {
    this.musicOff = musicOff;
    this.sync();
  }

  setSoundtrack(style) {
    const soundtrack = normalizeSoundtrack(style);
    if (soundtrack === this.soundtrack) return;
    this.soundtrack = soundtrack;
    this.mix();
    this.sync();
  }

  setScene(mode,theme = this.theme) {
    const change = theme !== this.theme || (this.mode === "menu") !== (mode === "menu");
    if (change || (mode==="playing" && this.mode!=="paused" && this.mode!=="playing")) this.resetMood();
    this.mode = mode;
    this.theme = theme;
    this.mix();
    this.sync();
  }

  ambience(biome,wind,rain) {
    if (!this.clips.rainfall || this.mode!=="playing" || this.muted) return;
    if (!this.clips[biome]) biome = "amber";
    const now = this.ctx.currentTime;
    this.habitat ??= new Map();
    for (const key of [biome,"rainfall"]) {
      if (!this.habitat.has(key)) this.habitat.set(key,this.loop(key,this.sfx,now));
    }
    for (const [key,layer] of this.habitat) {
      const volume = key==="rainfall" ? rain*.76 : key===biome ? (.29+wind*.14)*(1-rain*.47) : 0;
      layer.gain.setTargetAtTime(volume,now,.45);
    }
  }

  sync() {
    if (!this.ctx) return;
    const {ctx} = this;
    const running = ctx.state === "running";
    const playing = this.mode === "playing";
    const music = running && !this.muted && !this.musicOff && (playing || this.mode === "menu");
    this.master.gain.setTargetAtTime(this.muted ? 0 : .77,ctx.currentTime,.035);
    this.musicBus.gain.setTargetAtTime(music ? (playing ? .23 : .16) : 0,ctx.currentTime,.1);
    if (!playing || this.muted) {
      for (const layer of this.habitat?.values() ?? []) layer.gain.setTargetAtTime(0,ctx.currentTime,.07);
    }
    if (!playing || this.muted) for (const engine of this.engines) engine.bus.gain.setTargetAtTime(0,ctx.currentTime,.05);
  }

  filtered(target,type,frequency,q = .7) {
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    filter.connect(target);
    return filter;
  }

  spatial(target,at) {
    if (!this.ctx.createPanner) return null;
    const panner = this.ctx.createPanner();
    panner.panningModel = "HRTF";
    panner.distanceModel = "inverse";
    panner.refDistance = 5.5;
    panner.maxDistance = 145;
    panner.rolloffFactor = 1.09;
    this.position(panner,at,0);
    panner.connect(target);
    return panner;
  }

  position(node,point,smooth) {
    const now = this.ctx.currentTime;
    const coordinates = [point[0],point[1],-point[2]];
    if (!node.positionX) {
      node.setPosition?.(...coordinates);
      return;
    }
    for (const [i,name] of ["positionX","positionY","positionZ"].entries()) {
      const param = node[name];
      if (smooth) param.setTargetAtTime(coordinates[i],now,smooth);
      else param.setValueAtTime(coordinates[i],now);
    }
  }

  listener(eye,front,up) {
    this.ear = eye;
    if (!this.ctx || this.ctx.state !== "running") return;
    const node = this.ctx.listener;
    this.position(node,eye,.025);
    const axes = [front[0],front[1],-front[2],up[0],up[1],-up[2]];
    if (!node.forwardX) node.setOrientation?.(...axes);
    else for (const [i,name] of ["forwardX","forwardY","forwardZ","upX","upY","upZ"].entries()) {
      node[name].setTargetAtTime(axes[i],this.ctx.currentTime,.025);
    }
  }

  engine() {
    const bus = this.ctx.createGain();
    bus.gain.value = 0;
    const pan = this.spatial(this.sfx,[0,0,0]);
    bus.connect(pan ?? this.sfx);
    const low = this.filtered(bus,"lowpass",3800);
    const t = this.ctx.currentTime;
    return {bus,pan,low,idle:this.loop("idle",low,t),load:this.loop("load",low,t),
      track:this.loop("track",low,t),unit:null};
  }

  vehicles(vehicles) {
    if (!this.ctx || this.ctx.state !== "running" || this.muted) return;
    const now = this.ctx.currentTime;
    for (let i=0;i<this.engines.length;i++) {
      const e = this.engines[i], v = vehicles[i];
      if (!v) {
        e.bus.gain.setTargetAtTime(0,now,.075);
        continue;
      }
      if (e.pan) this.position(e.pan,v.position,e.unit === v.id ? .045 : 0);
      e.unit = v.id;
      const load = clamp(v.speed/(v.hover ? 24 : 17),0,1);
      const rpm = v.hover ? 1.33 : 1;
      e.idle.node.playbackRate.setTargetAtTime((.94+load*.28)*rpm,now,.14);
      e.load.node.playbackRate.setTargetAtTime((.79+load*.33)*rpm,now,.2);
      e.track.node.playbackRate.setTargetAtTime(.62+load*.58,now,.09);
      e.idle.gain.setTargetAtTime(.19*(1-load),now,.15);
      e.load.gain.setTargetAtTime(.245*load,now,.15);
      e.track.gain.setTargetAtTime(v.hover || v.air ? 0 : (v.wet ? .12 : .24)*Math.sqrt(load),now,.09);
      e.low.frequency.setTargetAtTime(v.occluded ? 450 : v.hover ? 950 : 4100,now,.1);
      e.bus.gain.setTargetAtTime((i===0 ? .78 : .49)*(v.occluded ? .52 : 1),now,.089);
    }
  }

  effect(name, source, blocked = false) {
    if (this.muted || this.ctx?.state !== "running" || this.transients >= 21) return;
    if (source && Math.hypot(source[0]-this.ear[0],source[2]-this.ear[2]) > 137) return;
    const now = this.ctx.currentTime+.003;
    const cooldown = CUE_LIMITS[name];
    if (cooldown && now-(this.lastCue.get(name) ?? -Infinity)<cooldown) return;
    if (cooldown) this.lastCue.set(name,now);
    if (name === "damage" && now-this.lastImpact < .14) return;
    if (name === "damage") this.lastImpact = now;
    const layers = FOLEY[name];
    if (!layers) return;
    if (!this.clips[layers[0][0]]) {
      this.ready.then(()=>{
        if (!this.muted && this.ctx.currentTime-now<.8) {
          this.lastCue.delete(name);
          this.effect(name,source,blocked);
        }
      }).catch(()=>{});
      return;
    }
    const pan = source ? this.spatial(this.sfx,source) : null;
    const damp = blocked ? this.filtered(pan ?? this.sfx,"lowpass",715) : null;
    const transient = ["shot","explosion","fuel","ammo","rail","collapse"].includes(name);
    if (transient) {
      this.duck.gain.cancelScheduledValues(now);
      this.duck.gain.setTargetAtTime(.54,now,.014);
      this.duck.gain.setTargetAtTime(1,now+.14,.21);
    }
    const variation = .955+Math.random()*.09;
    let live = 0;
    for (const [sample,volume,speed,delay=0] of layers) {
      const clip = this.clips[sample];
      if (!clip) continue;
      const node = this.ctx.createBufferSource(), gain = this.ctx.createGain();
      const onset = now+delay, rate = speed*variation;
      const duration = Math.min(clip.length/rate,name==="success" ? 2.45 : 6);
      node.buffer = clip.buffer;
      node.playbackRate.value = rate;
      gain.gain.value = volume*(blocked ? .49 : 1);
      gain.gain.setValueAtTime(gain.gain.value,onset+duration*.8);
      gain.gain.linearRampToValueAtTime(0,onset+duration);
      node.connect(gain).connect(damp ?? pan ?? this.sfx);
      live++;
      node.onended = ()=>{
        node.disconnect();
        gain.disconnect();
        if (--live===0) {
          pan?.disconnect();
          damp?.disconnect();
          this.transients--;
        }
      };
      node.start(onset,clip.start);
      node.stop(onset+duration);
    }
    if (live) this.transients++;
  }
}
