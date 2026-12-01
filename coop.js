"use strict";

function coopCode(bytes = 4) {
  return Array.from(crypto.getRandomValues(new Uint8Array(bytes)),
    byte => byte.toString(16).padStart(2,"0")).join("").toUpperCase();
}

function coopVersion() {
  const versions = [...document.scripts]
    .map(script => script.getAttribute("src") || "")
    .filter(src => /^(world|spatial|combat|vehicle-model|simulation|game|coop|coop-state|coop-peer)\.js\?v=/.test(src));
  return JSON.stringify([COOP_PROTOCOL,COOP_MISSION,get("map-script").dataset.sha256,versions]);
}

class CoopTabChannel {
  constructor(code, host) {
    this.code = code;
    this.peers = new Set();
    this.targetOrigin = location.protocol === "file:" ? "*" : location.origin;
    const invitation = window.opener && new URL(location.href).searchParams.get("coop");
    if (!host && invitation === code) this.peers.add(window.opener);
    else {
      try {
        this.broadcast = new BroadcastChannel("iron-surge:coop:"+code);
        this.broadcast.onmessage = event => this.onmessage?.(event);
      } catch (error) {
        if (!host) throw error;
      }
    }
    this.receive = event => {
      if (this.peers.has(event.source) && event.data?.ironSurgeRoom === this.code) {
        this.onmessage?.({data:event.data.message});
      }
    };
    window.addEventListener("message",this.receive);
  }

  invite() {
    const url = new URL(location.href);
    url.searchParams.set("coop",this.code);
    const peer = window.open(url.href,"_blank");
    if (peer) this.peers.add(peer);
    return Boolean(peer);
  }

  postMessage(message) {
    this.broadcast?.postMessage(message);
    for (const peer of this.peers) {
      if (peer.closed) this.peers.delete(peer);
      else peer.postMessage({ironSurgeRoom:this.code,message},this.targetOrigin);
    }
  }

  close() {
    window.removeEventListener("message",this.receive);
    this.broadcast?.close();
    this.peers.clear();
  }
}

class LocalCoopRoom {
  constructor(code,host,version,handlers,channel = null) {
    this.code = code;
    this.host = host;
    this.version = version;
    this.handlers = handlers;
    this.id = coopCode(12);
    this.hostId = host ? this.id : null;
    this.phase = host ? "lobby" : "connecting";
    this.lastHost = performance.now();
    this.members = host ? [{id:this.id,ready:false,seen:this.lastHost}] : [];
    this.peerToPeer = Boolean(channel);
    this.channel = channel ?? new CoopTabChannel(code,host);
    if (channel) {
      this.channel.onchange = handlers.change;
      this.channel.onconnect = () => {
        this.lastHost = performance.now();
        this.pulse();
      };
      this.channel.onlost = reason => this.close(reason);
    }
    this.channel.onmessage = ({data}) => this.receive(data);
    this.heartbeat = setInterval(() => this.pulse(),1000);
  }

  get slot() {
    return this.members.findIndex(member => member.id === this.id);
  }

  get canStart() {
    return this.host && this.phase === "lobby" && !this.channel.waitingForPeers &&
      this.members.length >= 2 && this.members.every(member => member.ready);
  }

  send(type, body = {}) {
    this.channel.postMessage({type,from:this.id,...body});
  }

  publish() {
    this.send("lobby",{members:this.members.map(({id,ready}) => ({id,ready}))});
    this.handlers.change();
  }

  pulse() {
    if (this.host) {
      this.send("heartbeat");
      this.expireMembers();
      if (this.phase === "playing") this.handlers.advance();
    } else if (this.channel.waitingForHost) return;
    else if (performance.now()-this.lastHost > (this.phase === "loading" ? COOP_LOAD_TIMEOUT : COOP_TIMEOUT)) {
      this.close(this.hostId ? "Utracono połączenie z gospodarzem." :
        "Nie znaleziono pokoju. Sprawdź kod i otwórz obie karty pod tym samym lokalnym adresem.");
    } else if (this.phase === "connecting") this.send("join",{version:this.version});
    else this.send("heartbeat");
  }

  receive(message) {
    if (!message || typeof message.from !== "string" || message.from === this.id || (message.to && message.to !== this.id)) return;
    if (this.host) {
      this.receiveGuest(message);
      return;
    }
    const {type,from} = message;
    if (this.phase === "connecting") {
      if (type === "reject") this.close(message.reason);
      if (type !== "welcome" || !Array.isArray(message.members) || !message.members.some(member => member.id === this.id)) return;
      this.hostId = from;
      this.phase = "lobby";
      this.members = message.members;
      this.handlers.change();
    }
    if (from !== this.hostId) return;
    this.lastHost = performance.now();
    if (type === "lobby" && this.phase === "lobby") {
      this.members = message.members;
      this.handlers.change();
    } else if (type === "prepare" && this.phase === "lobby") {
      this.phase = "loading";
      this.members = message.members;
      this.handlers.change();
      if (this.handlers.prepare(this)) {
        this.lastHost = performance.now();
        this.send("loaded");
      } else this.close("Nie udało się przygotować mapy.");
    } else if (type === "start" && this.phase === "loading") {
      this.phase = "playing";
      this.handlers.start();
    } else if (type === "snapshot" && this.phase === "playing") this.handlers.snapshot(message.snapshot);
    else if (type === "closed") this.close(message.reason);
  }

  receiveGuest({type,from,version,ready,input}) {
    let member = this.members.find(entry => entry.id === from);
    const now = performance.now();
    if (type === "join") {
      const reason = version !== this.version ? "Wersja gry lub mapy różni się od wersji gospodarza." :
        this.phase !== "lobby" ? "Ten pokój rozpoczął już misję." :
        !member && this.members.length >= 4 ? "Pokój jest pełny." : "";
      if (reason) {
        this.send("reject",{to:from,reason});
        return;
      }
      if (!member) {
        member = {id:from,ready:false,seen:now};
        this.members.push(member);
      }
      this.send("welcome",{to:from,members:this.members.map(({id,ready}) => ({id,ready}))});
      this.publish();
    }
    if (!member || member.gone) return;
    member.seen = now;
    const slot = this.members.indexOf(member);
    if (type === "leave") this.removeMember(slot);
    else if (type === "ready" && this.phase === "lobby") {
      member.ready = ready === true;
      this.publish();
    } else if (type === "loaded" && this.phase === "loading") {
      member.loaded = true;
      this.launchIfLoaded();
    } else if (type === "input" && this.phase === "playing") this.handlers.input(slot,input);
    else if (type === "heartbeat" && this.phase === "playing") this.handlers.advance();
  }

  setReady(ready) {
    if (this.phase !== "lobby") return;
    if (this.host) {
      this.members[0].ready = ready;
      this.publish();
    } else this.send("ready",{ready});
  }

  start() {
    if (!this.canStart) return;
    this.phase = "loading";
    this.handlers.change();
    this.send("prepare",{members:this.members.map(({id,ready}) => ({id,ready}))});
    if (this.handlers.prepare(this)) {
      this.members[0].loaded = true;
      this.launchIfLoaded();
    } else this.close("Nie udało się przygotować mapy.");
  }

  launchIfLoaded() {
    if (!this.members.every(member => member.loaded)) return;
    this.phase = "playing";
    this.send("start");
    this.handlers.start();
  }

  removeMember(slot) {
    if (this.phase === "loading") {
      this.close("Gracz opuścił pokój podczas ładowania misji.");
    } else if (this.phase === "lobby") {
      this.members.splice(slot,1);
      this.publish();
    } else if (this.phase === "playing") {
      this.members[slot].gone = true;
      this.handlers.depart(slot);
    }
  }

  expireMembers() {
    const now = performance.now();
    for (let slot = this.members.length-1; slot > 0 && this.phase !== "closed"; slot--) {
      const member = this.members[slot];
      const timeout = this.phase === "loading" ? COOP_LOAD_TIMEOUT : COOP_TIMEOUT;
      if (!member.gone && now-member.seen > timeout) this.removeMember(slot);
    }
  }

  close(reason = "") {
    if (this.phase === "closed") return;
    this.phase = "closed";
    clearInterval(this.heartbeat);
    if (this.host) this.send("closed",{reason:reason || "Gospodarz zamknął pokój."});
    else this.send("leave");
    this.channel.close();
    this.handlers.close(reason);
  }
}

const COOP_INTERPOLATION_MS = 100;
const COOP_POSE_FIELDS = ["x","z","groundY","groundPitch","groundRoll","elevation","speed","lastSpeed","track","trackTurn","sinkDepth"];

function interpolateCoopPose(unit,from,to,amount) {
  const pose = {...unit,hover:from.hover};
  for (const field of COOP_POSE_FIELDS) {
    if (Number.isFinite(from[field]) && Number.isFinite(to[field])) pose[field] = lerp(from[field],to[field],amount);
  }
  for (const field of ["angle","aim"]) pose[field] = from[field]+angleDelta(to[field],from[field])*amount;
  if (from.jump) {
    pose.jump = from.jump.stage === to.jump?.stage ?
      {...from.jump,time:lerp(from.jump.time,to.jump.time,amount),height:lerp(from.jump.height,to.jump.height,amount)} : from.jump;
  }
  if (unit.vehicle) pose.vehicleMeshes = unit.vehicleMeshes ??= [];
  return pose;
}

class CoopPresentation {
  constructor(match,now) {
    this.match = match;
    this.pending = [];
    this.frames = [{tick:match.tick,players:match.players.map(coopUnit),enemies:match.enemies.map(coopUnit)}];
    this.receivedAt = now;
    this.drawTick = match.tick;
    this.predicted = this.copyPlayer();
    this.correction = {x:0,z:0,angle:0};
  }

  copyPlayer() {
    const {player} = this.match;
    return {...player,jump:{...player.jump}};
  }

  predict(input) {
    if (this.match.player.hp <= 0 || this.match.result || this.pending.length >= 16) return;
    this.pending.push(input);
    this.match.predictPlayer(this.predicted,input);
  }

  reconcile(snapshot,now) {
    this.receivedAt = now;
    this.frames.push({tick:snapshot.tick,players:snapshot.players,enemies:snapshot.enemies});
    if (this.frames.length > 8) this.frames.shift();
    const previous = this.localPose();
    const {player,result} = this.match;
    const acknowledged = snapshot.acknowledged[player.id] ?? 0;
    this.pending = player.hp > 0 && !result ? this.pending.filter(input => input.sequence > acknowledged) : [];
    this.predicted = this.copyPlayer();
    for (const input of this.pending) this.match.predictPlayer(this.predicted,input);
    const x = previous.x-this.predicted.x, z = previous.z-this.predicted.z;
    const angle = angleDelta(previous.angle,this.predicted.angle);
    this.correction = player.hp > 0 && Math.hypot(x,z) < 2.5 && Math.abs(angle) < .7 ? {x,z,angle} : {x:0,z:0,angle:0};
  }

  sample(now,dt) {
    const latest = this.frames.at(-1);
    const delayed = latest.tick+(now-this.receivedAt-COOP_INTERPOLATION_MS)/(COOP_STEP*1000);
    this.drawTick = clamp(Math.max(this.drawTick,delayed),this.frames[0].tick,latest.tick);
    const next = this.frames.findIndex(frame => frame.tick >= this.drawTick);
    this.from = this.frames[Math.max(0,next-1)];
    this.to = this.frames[next];
    this.blend = this.from === this.to ? 1 : (this.drawTick-this.from.tick)/(this.to.tick-this.from.tick);
    const decay = Math.exp(-dt*17);
    for (const field of ["x","z","angle"]) this.correction[field] *= decay;
  }

  localPose() {
    const {predicted,correction} = this;
    return {...predicted,x:predicted.x+correction.x,z:predicted.z+correction.z,angle:predicted.angle+correction.angle};
  }

  remotePose(unit,group,index) {
    if (!this.from || this.blend >= 1 && this.to === this.frames.at(-1)) return unit;
    const from = this.from[group][index], to = this.to[group][index];
    if (!from || !to) return unit;
    if (this.blend >= 1) return interpolateCoopPose(unit,to,to,1);
    return interpolateCoopPose(unit,from,to,this.blend);
  }
}


function renderCoopLobby(reason = "") {
  const room = coopRoom;
  const member = room?.members[room.slot];
  get("coop-entry").hidden = Boolean(room);
  get("coop-mode").disabled = Boolean(room);
  get("coop-room").hidden = !room;
  renderCoopPeer(room);
  if (!room) {
    get("coop-status").textContent = reason;
    return;
  }
  get("coop-room-code").textContent = room.code;
  get("coop-roster").replaceChildren(...room.members.map(({id,ready},index) => {
    const item = document.createElement("li");
    const role = index === 0 ? "Gospodarz" : `Gracz ${index+1}`;
    item.textContent = `${role}${id === room.id ? " (Ty)" : ""} · ${ready ? "Gotowy" : "Czeka"}`;
    return item;
  }));
  get("coop-ready").disabled = room.phase !== "lobby";
  get("coop-ready").textContent = member?.ready ? "Cofnij gotowość" : "Gotowy";
  get("coop-invite").hidden = !room.host || room.peerToPeer || room.phase !== "lobby";
  get("coop-invite").disabled = room.members.length >= 4;
  get("coop-start").hidden = !room.host;
  get("coop-start").disabled = !room.canStart;
  get("coop-status").textContent = room.phase === "connecting" && !room.peerToPeer ? "Łączenie z pokojem…" :
    room.phase === "loading" ? "Ładowanie mapy w kartach graczy…" :
    room.members.length < 2 && !room.peerToPeer ? "Przekaż kod drugiemu graczowi." : "";
}

function openCoopRoom(code,host,channel = null) {
  if (coopRoom) return;
  try {
    const handlers = {
      change:renderCoopLobby,
      prepare:prepareCoopMission,
      start:startCoopMission,
      input:receiveCoopInput,
      snapshot:receiveCoopSnapshot,
      advance:() => advanceCoop(performance.now()),
      depart:eliminateCoopPlayer,
      close:reason => {
        coopRoom = null;
        renderCoopLobby(reason);
        if (activeCoop) showMenu();
      }
    };
    const version = coopVersion();
    coopRoom = new LocalCoopRoom(code,host,version,handlers,channel);
    renderCoopLobby();
    if (!host) coopRoom.pulse();
    return true;
  } catch (error) {
    console.error(error);
    renderCoopLobby(channel ? "Nie udało się otworzyć połączenia WebRTC." : location.protocol === "file:" ?
      "Dołącz przez kartę otwartą przez gospodarza lub uruchom obie karty pod tym samym lokalnym adresem HTTP." :
      "Przeglądarka nie udostępnia połączeń między kartami.");
  }
}

function createCoopRoom() {
  const code = coopCode();
  try {
    const channel = get("coop-mode").value === "peer" ? new CoopPeerChannel(code,true) : null;
    openCoopRoom(code,true,channel);
  } catch (error) {
    renderCoopLobby(error.message);
  }
}

function updateCoopMode() {
  const mode = get("coop-mode").value;
  get("coop-join").hidden = mode === "peer";
  get("coop-peer-join").hidden = mode !== "peer";
  get("coop-file-help").hidden = location.protocol !== "file:" || mode === "peer";
}

if (location.protocol === "https:") get("coop-mode").value = "peer";
get("coop-mode").addEventListener("change",updateCoopMode);
updateCoopMode();
get("coop-create").addEventListener("click",createCoopRoom);
get("coop-join").addEventListener("submit",event => {
  event.preventDefault();
  const code = get("coop-code").value.trim().toUpperCase();
  if (COOP_CODE.test(code)) openCoopRoom(code,false);
  else renderCoopLobby("Wpisz 8 znaków kodu pokoju.");
});
get("coop-invite").addEventListener("click",() => {
  if (coopRoom?.host && !coopRoom.channel.invite()) {
    renderCoopLobby();
    get("coop-status").textContent = "Przeglądarka zablokowała otwarcie karty. Zezwól na otwieranie okien lub użyj kodu pokoju.";
  }
});
get("coop-ready").addEventListener("click",() => coopRoom?.setReady(!coopRoom.members[coopRoom.slot]?.ready));
get("coop-start").addEventListener("click",() => coopRoom?.start());
get("coop-leave").addEventListener("click",() => coopRoom?.close());
window.addEventListener("pagehide",() => coopRoom?.close());
document.addEventListener("DOMContentLoaded",() => {
  if (!window.opener) return;
  const code = new URL(location.href).searchParams.get("coop");
  if (code && COOP_CODE.test(code)) {
    get("coop-mode").value = "local";
    updateCoopMode();
    get("coop-tab").click();
    get("coop-code").value = code;
    openCoopRoom(code,false);
  }
});
