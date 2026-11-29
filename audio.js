"use strict";

const SCORES = [
  {bpm:107, roots:[38,38,34,36,38,41,34,33], mode:[0,3,7,10], lead:[0,7,12,10,3,7,null,5], kick:[0,6,10]},
  {bpm:96, roots:[40,40,36,43,38,40,45,43], mode:[0,3,7,14], lead:[7,12,14,null,10,7,3,null], kick:[0,8,14]},
  {bpm:126, roots:[35,35,34,38,35,31,34,33], mode:[0,3,6,12], lead:[0,12,6,3,12,10,null,6], kick:[0,4,10,12]}
];
const FREQUENCY = midi => 440*2**((midi-69)/12);

class GameAudio {
  constructor(muted,musicOff) {
    this.muted = muted;
    this.musicOff = musicOff;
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

  setScene(mode,theme = this.theme) {
    const change = theme !== this.theme || (this.mode === "menu") !== (mode === "menu");
    this.mode = mode;
    this.theme = theme;
    if (change && this.ctx) {
      const now = this.ctx.currentTime;
      const old = this.musicNotes;
      old.gain.setTargetAtTime(.0001,now,.06);
      window.setTimeout(() => old.disconnect(),520);
      // Already scheduled notes retain their old bus while it fades over the transition.
      this.musicNotes = this.ctx.createGain();
      this.musicNotes.connect(this.musicBus);
      this.step = 0;
      this.noteTime = now+.07;
    }
    this.sync();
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
      tone(93,31,.22,.57,"sine"); tone(184,44,.125,.24,"triangle");
      noise(.20,.83,2900,300,"lowpass"); noise(.07,.43,7150,2800,"highpass");
      noise(.38,.15,730,155,"lowpass",.059);
    } else if (name === "pulse") {
      tone(769,120,.24,.30,"triangle"); tone(240,46,.29,.29,"sine");
      tone(1190,360,.13,.11,"sawtooth",.017); noise(.19,.36,4300,720);
    } else if (name === "grenade") {
      noise(.13,.53,2350,390,"lowpass");
      tone(114,47,.22,.45,"triangle"); tone(290,140,.11,.13,"sine",.024);
    } else if (name === "grenade-impact") {
      noise(.54,.78,2300,130,"lowpass");
      tone(94,29,.42,.72,"sine"); noise(.22,.35,1200,340,"bandpass",.045);
    } else if (name === "rail") {
      tone(1340,570,.21,.29,"triangle"); tone(2760,330,.11,.12,"sawtooth");
      noise(.17,.34,6900,1100);
    } else if (name === "plasma") {
      tone(182,520,.30,.39,"triangle"); tone(290,91,.37,.25,"sine");
      noise(.31,.32,1820,470,"lowpass");
    } else if (name === "plasma-impact") {
      tone(110,32,.41,.49,"sine"); noise(.50,.61,2320,130,"lowpass");
    } else if (name === "cryo") {
      tone(1950,910,.27,.23,"sine"); tone(2620,1470,.23,.19,"triangle",.02);
      noise(.30,.32,5300,1400);
    } else if (name === "explosion") {
      length = 1.6;
      tone(86,23,.71,.7,"sine"); tone(128,34,.43,.29,"triangle");
      noise(.84,1.0,2700,103,"lowpass"); noise(1.16,.39,370,100,"lowpass",.13);
      noise(.20,.35,4180,620,"bandpass",.03);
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
    const interval = 60/(menu ? 77 : theme.bpm)/4;
    for (let i=0;i<12 && this.noteTime < now+.15;i++) {
      this.musicStep(theme,menu,this.step++,this.noteTime,interval);
      this.noteTime+=interval;
    }
  }

  musicStep(theme,menu,step,at,beat) {
    const chord = Math.floor(step/16);
    const within = step%16;
    const root = theme.roots[chord%theme.roots.length];
    const bus = this.musicNotes;
    const energy = this.intensity;
    if (within === 0) {
      for (const [i,pitch] of theme.mode.entries()) {
        const f = FREQUENCY(root+12+pitch);
        this.tone(bus,at+i*.036,f,f,beat*20,menu ? .141 : .104,i%2 ? "sine" : "triangle",beat*3.7);
        this.tone(bus,at+.12+i*.042,f*1.002,f*.999,beat*19,.033,"sine",beat*5.2);
      }
    }
    if ((menu ? [0,8] : [0,3,6,8,11,14]).includes(within)) {
      const base = FREQUENCY(root+(within === 14 ? -5 : within === 6 && chord%2 ? 7 : 0));
      this.tone(bus,at,base,base,beat*(menu ? 7 : 2.1),menu ? .21 : .20+energy*.07,"sine",.020);
      if (!menu) this.tone(bus,at,base*2,base*2,beat*1.55,.070,"triangle",.013);
    }
    if (within%2 === 0) {
      const pitch = theme.lead[(within/2+chord*2)%theme.lead.length];
      if (pitch !== null && (!menu || within%4 === 0)) {
        const f = FREQUENCY(root+24+pitch);
        const vol = menu ? .091 : .088+energy*.026;
        this.tone(bus,at+.011,f,f,beat*(menu ? 6 : 3.4),vol,"triangle");
        this.tone(bus,at+beat*2.7,f,f,beat*3.8,vol*.33,"sine");
      }
    }
    if (menu) return;
    if (theme.kick.includes(within)) {
      this.tone(bus,at,132,36,.24,.42+energy*.20);
      this.noise(bus,at,.065,.11,356,86,"lowpass");
    }
    if (within === 4 || within === 12) {
      this.noise(bus,at,.19,.20+energy*.14,2900,980,"bandpass");
      this.tone(bus,at,195,83,.12,.10,"triangle");
    }
    if (within%2 || (energy>.55 && within%4===0)) {
      this.noise(bus,at,.058+(within%4===3 ? .07 : 0),.14+energy*.055,8900,5100,"highpass");
    }
  }
}
