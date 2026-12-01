"use strict";

const COOP_ICE_SERVERS = [{urls:"stun:stun.l.google.com:19302"}];
const COOP_SIGNAL_LIMIT = 65536;
const COOP_PEER_MESSAGE_LIMIT = 262144;

function readCoopSignal(value,type) {
  if (value.length > COOP_SIGNAL_LIMIT) throw new Error("Tekst połączenia jest za długi.");
  let signal;
  try { signal = JSON.parse(value); } catch { /* Report the same validation error for malformed JSON. */ }
  if (!signal || signal.type !== type || typeof signal.code !== "string" || !COOP_CODE.test(signal.code) ||
    typeof signal.token !== "string" || !/^[0-9A-F]{24}$/.test(signal.token) ||
    typeof signal.sdp !== "string" || !signal.sdp.startsWith("v=0") || typeof signal.version !== "string") {
    throw new Error(type === "offer" ? "Wklej całe zaproszenie otrzymane od gospodarza." :
      "Wklej całą odpowiedź otrzymaną od gracza.");
  }
  if (signal.version !== coopVersion()) throw new Error("Gracze mają różne wersje gry lub mapy. Odświeżcie stronę.");
  return signal;
}

function waitForCoopIce(connection) {
  if (connection.iceGatheringState === "complete") return Promise.resolve();
  return new Promise(resolve => {
    const finish = () => {
      clearTimeout(timer);
      connection.removeEventListener("icegatheringstatechange",change);
      resolve();
    };
    const change = () => {
      if (connection.iceGatheringState === "complete") finish();
    };
    const timer = setTimeout(finish,12000);
    connection.addEventListener("icegatheringstatechange",change);
  });
}

class CoopPeerChannel {
  constructor(code,host) {
    if (typeof RTCPeerConnection !== "function") throw new Error("Ta przeglądarka nie udostępnia WebRTC.");
    this.code = code;
    this.host = host;
    this.peers = new Set();
    this.output = "";
    this.status = host ? "" : "Przygotowuję odpowiedź…";
  }

  get waitingForHost() {
    return !this.host && !this.everConnected;
  }

  get waitingForPeers() {
    return this.host && [...this.peers].some(peer => !peer.id);
  }

  changed(status) {
    this.status = status;
    this.onchange?.();
  }

  createPeer(token) {
    const connection = new RTCPeerConnection({iceServers:COOP_ICE_SERVERS});
    const peer = {connection,token};
    this.peers.add(peer);
    connection.onconnectionstatechange = () => {
      if (connection.connectionState === "failed") {
        this.drop(peer,"Nie udało się połączyć. Ta sieć może wymagać przekaźnika TURN.");
      }
    };
    return peer;
  }

  attach(peer,channel) {
    if (!this.peers.has(peer) || peer.channel || channel.label !== "iron-surge") {
      channel.close();
      return;
    }
    peer.channel = channel;
    channel.onopen = () => {
      if (!this.peers.has(peer)) return;
      this.everConnected = true;
      if (!this.host) this.output = "";
      if (!this.pending || this.pending === peer) this.changed("Połączenie WebRTC nawiązane.");
      this.onconnect?.();
    };
    channel.onmessage = ({data}) => this.receive(peer,data);
    channel.onclose = () => {
      if (this.peers.has(peer)) this.drop(peer,"Połączenie z graczem zostało zamknięte.");
    };
  }

  receive(peer,data) {
    if (!this.peers.has(peer) || typeof data !== "string" || data.length > (this.host ? 4096 : COOP_PEER_MESSAGE_LIMIT)) return;
    let message;
    try { message = JSON.parse(data); } catch { return; }
    if (!message || typeof message.from !== "string" || !/^[0-9A-F]{24}$/.test(message.from)) return;
    if (this.host && !peer.id) {
      if (message.type !== "join" || [...this.peers].some(other => other.id === message.from)) return;
      peer.id = message.from;
    }
    if (!this.host || peer.id === message.from) this.onmessage?.({data:message});
  }

  async offer() {
    if (!this.host || this.pending || this.peers.size >= 3 || this.closed) return;
    const peer = this.createPeer(coopCode(12));
    this.pending = peer;
    this.output = "";
    this.changed("Przygotowuję zaproszenie…");
    try {
      this.attach(peer,peer.connection.createDataChannel("iron-surge"));
      await peer.connection.setLocalDescription(await peer.connection.createOffer());
      await this.share(peer,"offer","Wyślij zaproszenie znajomemu, a potem wklej jego odpowiedź.");
    } catch (error) {
      this.drop(peer,error.message || "Nie udało się przygotować zaproszenia.");
    }
  }

  async answer(signal) {
    const peer = this.createPeer(signal.token);
    peer.connection.ondatachannel = ({channel}) => this.attach(peer,channel);
    try {
      await peer.connection.setRemoteDescription({type:"offer",sdp:signal.sdp});
      await peer.connection.setLocalDescription(await peer.connection.createAnswer());
      await this.share(peer,"answer","Skopiuj odpowiedź i odeślij ją gospodarzowi.");
    } catch (error) {
      this.drop(peer,error.message || "Nie udało się przygotować odpowiedzi.");
    }
  }

  async share(peer,type,status) {
    await waitForCoopIce(peer.connection);
    if (!this.peers.has(peer)) return;
    const {sdp} = peer.connection.localDescription;
    if (!sdp.includes("a=candidate:")) throw new Error("Przeglądarka nie znalazła adresów połączenia. Spróbuj ponownie.");
    this.output = JSON.stringify({type,version:coopVersion(),code:this.code,token:peer.token,sdp});
    this.changed(status);
  }

  async accept(signal) {
    const peer = this.pending;
    if (!peer || peer.accepting || !this.output || signal.code !== this.code || signal.token !== peer.token) {
      throw new Error("Ta odpowiedź nie pasuje do bieżącego zaproszenia.");
    }
    peer.accepting = true;
    try {
      await peer.connection.setRemoteDescription({type:"answer",sdp:signal.sdp});
      if (this.pending !== peer) return;
      this.pending = null;
      this.output = "";
      this.changed(peer.channel.readyState === "open" ? "Połączenie WebRTC nawiązane." : "Nawiązuję połączenie z graczem…");
    } finally {
      peer.accepting = false;
    }
  }

  drop(peer,status) {
    if (!this.peers.delete(peer)) return;
    if (this.pending === peer) {
      this.pending = null;
      this.output = "";
    }
    peer.channel?.close();
    peer.connection.close();
    if (this.closed) return;
    this.changed(status);
    if (!this.host) this.onlost?.(status);
  }

  cancel() {
    if (this.pending) this.drop(this.pending,"Zaproszenie anulowane.");
  }

  postMessage(message) {
    const payload = JSON.stringify(message);
    for (const peer of this.peers) {
      const {channel,id} = peer;
      if (channel?.readyState !== "open" || (message.to && message.to !== id) ||
        (message.type === "snapshot" && channel.bufferedAmount > 131072)) continue;
      try {
        channel.send(payload);
      } catch {
        this.drop(peer,"Utracono połączenie WebRTC.");
      }
    }
  }

  close() {
    this.closed = true;
    for (const peer of this.peers) this.drop(peer,"");
  }
}

function renderCoopPeer(room) {
  const panel = get("coop-peer-exchange");
  panel.hidden = !room?.peerToPeer || room.phase === "playing";
  if (panel.hidden) {
    get("coop-peer-output").value = "";
    get("coop-peer-answer").value = "";
    return;
  }
  const link = room.channel;
  const inviting = room.host && room.phase === "lobby";
  get("coop-peer-new").hidden = !inviting || Boolean(link.pending);
  get("coop-peer-new").disabled = link.peers.size >= 3 || room.members.length >= 4;
  get("coop-peer-cancel").hidden = !inviting || !link.pending;
  get("coop-peer-share").hidden = !link.output;
  get("coop-peer-label").textContent = room.host ? "Zaproszenie dla gracza" : "Odpowiedź dla gospodarza";
  if (get("coop-peer-output").value !== link.output) get("coop-peer-output").value = link.output;
  get("coop-peer-accept").hidden = !inviting || !link.pending || !link.output;
  get("coop-peer-status").textContent = link.status;
}

function runCoopPeer(action) {
  Promise.resolve().then(action).catch(error => {
    get("coop-peer-status").textContent = error.message || "Nie udało się przygotować połączenia.";
  });
}

get("coop-peer-new").addEventListener("click",() => runCoopPeer(() => coopRoom?.channel.offer()));
get("coop-peer-cancel").addEventListener("click",() => {
  get("coop-peer-answer").value = "";
  coopRoom?.channel.cancel();
});
get("coop-peer-accept").addEventListener("submit",event => {
  event.preventDefault();
  runCoopPeer(async () => {
    await coopRoom.channel.accept(readCoopSignal(get("coop-peer-answer").value.trim(),"answer"));
    get("coop-peer-answer").value = "";
  });
});
get("coop-peer-join").addEventListener("submit",event => {
  event.preventDefault();
  try {
    const offer = readCoopSignal(get("coop-peer-offer").value.trim(),"offer");
    const link = new CoopPeerChannel(offer.code,false);
    if (openCoopRoom(offer.code,false,link)) {
      get("coop-peer-offer").value = "";
      runCoopPeer(() => link.answer(offer));
    } else link.close();
  } catch (error) {
    renderCoopLobby(error.message);
  }
});
get("coop-peer-copy").addEventListener("click",async () => {
  const field = get("coop-peer-output");
  field.select();
  try {
    await navigator.clipboard.writeText(field.value);
    get("coop-peer-status").textContent = "Skopiowano tekst połączenia.";
  } catch {
    get("coop-peer-status").textContent = "Tekst jest zaznaczony. Skopiuj go skrótem klawiaturowym.";
  }
});
