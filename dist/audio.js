"use strict";

const SCORES = [
  {drumBpm:99, roots:[38,38,34,36], intervals:[0,7,10,14]},
  {drumBpm:91, roots:[40,36,43,38], intervals:[0,7,12,15]},
  {drumBpm:113, roots:[35,34,38,33], intervals:[0,7,10,13]}
];
const FREQUENCY = midi => 440*2**((midi-69)/12);
const normalizeSoundtrack = style => style === "ambient" ? "ambient" : "drums";

class GameAudio {
  constructor(muted,musicOff,soundtrack) {
    this.muted = muted;
    this.musicOff = musicOff;
    this.soundtrack = normalizeSoundtrack(soundtrack);
    this.mode = "menu";
    this.theme = 0;
    this.intensity = 0;
    this.step = 0;
    this.noteTime = 0;
    this.transients = 0;
    this.lastImpact = -Infinity;
    this.ear = [0,2,0];
    this.engines = [];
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
    this.musicNotes = ctx.createGain();
    this.musicNotes.connect(this.musicBus);
    this.noiseBuffer = ctx.createBuffer(1,Math.ceil(ctx.sampleRate*2),ctx.sampleRate);
    const buffer = this.noiseBuffer.getChannelData(0);
    const random = randomFrom(825017);
    for (let i=0;i<buffer.length;i++) buffer[i] = random()*2-1;
    this.engines = Array.from({length:3},() => this.engine());
    ctx.addEventListener?.("statechange",() => this.sync());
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
    this.restartMusic();
    this.sync();
  }

  setScene(mode,theme = this.theme) {
    const change = theme !== this.theme || (this.mode === "menu") !== (mode === "menu");
    this.mode = mode;
    this.theme = theme;
    if (change) this.restartMusic();
    this.sync();
  }

  restartMusic() {
    this.step = 0;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const old = this.musicNotes;
    old.gain.setTargetAtTime(0,now,.06);
    window.setTimeout(() => old.disconnect(),520);
    // Let envelopes already scheduled on the old bus fade independently.
    this.musicNotes = this.ctx.createGain();
    this.musicNotes.connect(this.musicBus);
    this.noteTime = now+.07;
  }

  sync() {
    if (!this.ctx) return;
    const {ctx} = this;
    const running = ctx.state === "running";
    const playing = this.mode === "playing";
    const music = running && !this.muted && !this.musicOff && (playing || this.mode === "menu");
    this.master.gain.setTargetAtTime(this.muted ? 0 : .77,ctx.currentTime,.035);
    this.musicBus.gain.setTargetAtTime(music ? (playing ? .23 : .16) : 0,ctx.currentTime,.1);
    if (!playing || this.muted) for (const engine of this.engines) engine.bus.gain.setTargetAtTime(0,ctx.currentTime,.05);
    if (music && this.timer == null) {
      this.noteTime = ctx.currentTime+.065;
      this.musicTick();
      this.timer = window.setInterval(() => this.musicTick(),45);
    } else if (!music && this.timer != null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  filtered(target,type,frequency,q = .7) {
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = frequency;
    filter.Q.value = q;
    filter.connect(target);
    return filter;
  }

  envelope(target,at,duration,volume,attack) {
    const gain = this.ctx.createGain();
    const high = Math.max(.0002,volume);
    gain.gain.setValueAtTime(.0001,at);
    gain.gain.exponentialRampToValueAtTime(high,at+Math.min(attack,duration*.6));
    gain.gain.exponentialRampToValueAtTime(.0001,at+duration);
    gain.connect(target);
    return gain;
  }

  tone(target,time,f,end,duration,volume,shape = "sine",attack = .008) {
    const osc = this.ctx.createOscillator();
    const gain = this.envelope(target,time,duration,volume,attack);
    osc.type = shape;
    osc.frequency.setValueAtTime(f,time);
    if (end !== f) osc.frequency.exponentialRampToValueAtTime(Math.max(14,end),time+duration*.87);
    osc.connect(gain);
    osc.start(time);
    osc.stop(time+duration+.012);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }

  noise(target,time,duration,volume,band,end,kind = "bandpass",attack = .005) {
    const source = this.ctx.createBufferSource();
    const gain = this.envelope(target,time,duration,volume,attack);
    const filter = this.filtered(gain,kind,band,.91);
    filter.frequency.setValueAtTime(band,time);
    filter.frequency.exponentialRampToValueAtTime(end,time+duration*.9);
    source.buffer = this.noiseBuffer;
    source.connect(filter);
    source.start(time,Math.random()*Math.min(.85,Math.max(0,this.noiseBuffer.duration-duration)));
    source.stop(time+duration+.016);
    source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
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
    const ctx = this.ctx;
    const bus = ctx.createGain();
    bus.gain.value = 0;
    const pan = this.spatial(this.sfx,[0,0,0]);
    bus.connect(pan ?? this.sfx);
    const low = this.filtered(bus,"lowpass",440);
    const track = this.filtered(bus,"bandpass",550,1.25);
    const grit = ctx.createGain(), fan = ctx.createGain();
    grit.gain.value = 0;
    fan.gain.value = .15;
    grit.connect(track);
    fan.connect(low);
    const motor = ctx.createOscillator(), turbine = ctx.createOscillator();
    motor.type = "sawtooth";
    motor.frequency.value = 34;
    turbine.type = "triangle";
    turbine.frequency.value = 90;
    motor.connect(fan);
    turbine.connect(fan);
    const loop = ctx.createBufferSource();
    loop.buffer = this.noiseBuffer;
    loop.loop = true;
    loop.connect(grit);
    motor.start();
    turbine.start();
    loop.start(0,Math.random());
    return {bus,pan,low,track,grit,fan,motor,turbine,unit:null};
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
      e.motor.frequency.setTargetAtTime((v.hover ? 47 : 31)+load*(v.hover ? 55 : 49),now,.09);
      e.turbine.frequency.setTargetAtTime((v.hover ? 106 : 65)+load*(v.hover ? 126 : 67),now,.092);
      e.grit.gain.setTargetAtTime((v.hover ? .25 : v.air ? .07 : v.wet ? .21 : .10+load*.36),now,.08);
      e.track.frequency.setTargetAtTime((v.hover ? 680 : v.wet ? 600 : 245)+(load*560),now,.09);
      e.low.frequency.setTargetAtTime(v.occluded ? 250 : (v.hover ? 530 : 280)+load*540,now,.12);
      e.fan.gain.setTargetAtTime(.093+load*.06,now,.1);
      e.bus.gain.setTargetAtTime((i === 0 ? .67 : .47)*(v.occluded ? .52 : 1),now,.089);
    }
  }

  effect(name, source, blocked = false) {
    if (this.muted || this.ctx?.state !== "running" || this.transients >= 21) return;
    if (source && Math.hypot(source[0]-this.ear[0],source[2]-this.ear[2]) > 137) return;
    const now = this.ctx.currentTime+.003;
    if (name === "damage" && now-this.lastImpact < .14) return;
    if (name === "damage") this.lastImpact = now;
    const bus = this.ctx.createGain();
    bus.gain.value = blocked ? .49 : 1;
    const pan = source ? this.spatial(this.sfx,source) : null;
    const damp = blocked ? this.filtered(pan ?? this.sfx,"lowpass",715) : null;
    bus.connect(damp ?? pan ?? this.sfx);
    this.transients++;
    const tone = (f,end,d,a,shape,at = 0) => this.tone(bus,now+at,f,end,d,a,shape);
    const noise = (d,a,f,end,type,at = 0) => this.noise(bus,now+at,d,a,f,end,type);
    let length = 1;
    if (name === "shot") {
      tone(77,29,.34,.72,"sine"); tone(151,57,.23,.36,"triangle");
      noise(.27,.75,1740,210,"lowpass"); noise(.054,.27,4100,1570);
      noise(.51,.21,520,110,"lowpass",.046);
    } else if (name === "pulse") {
      tone(560,114,.22,.26,"triangle"); tone(117,33,.35,.54,"sine");
      tone(980,320,.13,.09,"sawtooth",.017); noise(.21,.32,2180,390);
    } else if (name === "grenade") {
      noise(.16,.47,1390,275,"lowpass");
      tone(95,37,.28,.59,"triangle"); tone(230,107,.13,.13,"sine",.024);
    } else if (name === "grenade-impact") {
      length = 1.3;
      tone(74,26,.64,.76,"sine"); tone(163,48,.30,.28,"triangle");
      noise(.70,.71,1680,115,"lowpass");
      noise(1.02,.37,265,76,"lowpass",.092);
    } else if (name === "rail") {
      tone(96,34,.34,.54,"sine"); tone(1020,350,.21,.24,"triangle");
      tone(2240,320,.10,.10,"sawtooth"); noise(.19,.30,3400,630);
    } else if (name === "plasma") {
      tone(126,470,.31,.33,"triangle"); tone(105,37,.42,.52,"sine");
      noise(.35,.34,1390,270,"lowpass");
    } else if (name === "plasma-impact") {
      length = 1.2;
      tone(87,28,.58,.64,"sine"); tone(198,53,.28,.26,"triangle");
      noise(.74,.67,1600,130,"lowpass"); noise(.72,.22,285,91,"lowpass",.11);
    } else if (name === "cryo") {
      tone(104,40,.34,.41,"sine"); tone(1660,810,.25,.19,"sine");
      tone(2380,1250,.19,.14,"triangle",.02); noise(.30,.28,3160,720);
    } else if (name === "explosion") {
      length = 1.9;
      tone(66,22,1.06,.87,"sine"); tone(140,46,.58,.42,"triangle");
      noise(.84,.89,1810,150,"lowpass"); noise(1.53,.57,320,64,"lowpass",.11);
      noise(.18,.30,3150,540,"bandpass",.026);
    } else if (name === "metal" || name === "armor" || name === "pavement") {
      const asphalt = name === "pavement";
      noise(asphalt ? .23 : .16,asphalt ? .47 : .57,asphalt ? 1450 : 4300,asphalt ? 260 : 940);
      tone(asphalt ? 127 : 890,asphalt ? 49 : 670,.17,.23,"triangle");
      if (!asphalt) tone(1790,1300,.134,.125,"sine",.011);
    } else if (name === "water" || name === "lava") {
      const water = name === "water";
      noise(water ? .47 : .63,water ? .53 : .34,water ? 2020 : 5480,water ? 560 : 1390,water ? "lowpass" : "highpass");
      tone(water ? 197 : 99,water ? 59 : 40,.27,.26,"sine");
      if (water) noise(.25,.23,3100,910,"bandpass",.096);
    } else if (name === "earth") {
      noise(.29,.53,1680,180,"lowpass"); tone(104,44,.15,.34,"triangle");
    } else if (name === "takeoff" || name === "landing") {
      const land = name === "landing";
      tone(land ? 89 : 131,land ? 28 : 63,.26,.41,"sine");
      noise(land ? .41 : .27,.43,land ? 1700 : 2720,land ? 155 : 310,"lowpass");
      if (!land) tone(141,268,.16,.14,"triangle",.035);
    } else if (name === "hover") {
      noise(.36,.25,1700,390,"bandpass"); tone(111,298,.36,.30,"triangle");
    } else if (name === "damage") {
      tone(113,43,.24,.34,"triangle"); noise(.16,.33,1090,210,"lowpass");
    } else if (name === "supply" || name === "success") {
      const notes = name === "success" ? [57,62,65,69,74] : [69,76,81];
      notes.forEach((m,i) => tone(FREQUENCY(m),FREQUENCY(m),.28,.19,"triangle",i*.086));
    }
    // Let the longest envelope release before disconnecting the emitter.
    window.setTimeout(() => {
      bus.disconnect();
      damp?.disconnect();
      pan?.disconnect();
      this.transients--;
    },length*1000);
  }

  musicTick() {
    if (!this.ctx || this.ctx.state !== "running") return;
    const now = this.ctx.currentTime;
    if (this.noteTime < now-.08) this.noteTime = now+.04;
    const theme = SCORES[this.theme] ?? SCORES[0];
    const menu = this.mode === "menu";
    const drums = this.soundtrack === "drums";
    const interval = 60/(drums ? (menu ? 79 : theme.drumBpm) : 64)/4;
    for (let i=0;i<12 && this.noteTime < now+.15;i++) {
      const step = this.step++;
      if (drums) this.warDrums(menu,step,this.noteTime,interval);
      else this.techAmbient(theme,menu,step,this.noteTime,interval);
      this.noteTime+=interval;
    }
  }

  warDrums(menu,step,at,beat) {
    const within = step%16;
    const bar = Math.floor(step/16)%4;
    const bus = this.musicNotes;
    const energy = menu ? 0 : this.intensity;
    if (within === 0 || within === (bar%2 ? 10 : 8) || (!menu && within === 6 && bar%2 === 0)) {
      const accent = within === 0 ? 1 : .68;
      this.tone(bus,at,88,36,.48,accent*(.54+energy*.14));
      this.tone(bus,at,152,69,.31,accent*.29,"triangle");
      this.noise(bus,at,.25,accent*.35,480,91,"lowpass");
    }
    if (within === 4 || within === 12 || (!menu && bar === 3 && within === 15)) {
      const accent = within === 12 ? 1 : .72;
      this.tone(bus,at,203,93,.25,accent*.34,"triangle");
      this.noise(bus,at,.19,accent*(.22+energy*.12),1240,270);
    }
    if ((!menu || bar === 3) && ((bar === 3 && within>12) || within === 7)) {
      this.noise(bus,at,.11,.16+energy*.08,1780,470);
      this.noise(bus,at+beat*.48,.075,.09+energy*.07,1330,530);
    }
  }

  techAmbient(theme,menu,step,at,beat) {
    const chord = Math.floor(step/16);
    const within = step%16;
    const root = theme.roots[chord%theme.roots.length];
    const bus = this.musicNotes;
    const energy = menu ? 0 : this.intensity;
    if (within === 0) {
      const bass = FREQUENCY(root);
      this.tone(bus,at,bass,bass,beat*22,.24+energy*.04,"sine",beat*4.4);
      for (const [i,pitch] of theme.intervals.entries()) {
        const frequency = FREQUENCY(root+12+pitch);
        const onset = at+i*beat*.63;
        this.tone(bus,onset,frequency,frequency,beat*24,.105,i%2 ? "sine" : "triangle",beat*6);
        this.tone(bus,onset+beat,frequency*1.003,frequency*.999,beat*22,.042,"sine",beat*8);
      }
      this.noise(bus,at+beat*2,beat*6,.073+energy*.036,580,1050,"bandpass",beat*2.7);
    }
    if (within === 5 || (within === 11 && chord%2 === 1)) {
      const frequency = FREQUENCY(root+24+theme.intervals[(chord+within)%theme.intervals.length]);
      this.tone(bus,at,frequency,frequency,beat*5,.11+energy*.03,"sine",.026);
      this.tone(bus,at+beat*2.6,frequency,frequency,beat*5,.052,"sine",.049);
    }
    if (!menu && within === 14 && energy>.38) {
      const frequency = FREQUENCY(root+19);
      this.tone(bus,at,frequency,frequency*.996,beat*6,.067*energy,"triangle",beat*1.4);
    }
  }
}
