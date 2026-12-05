const assert = require("node:assert/strict");
const {createHash,webcrypto} = require("node:crypto");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");
const {BroadcastChannel} = require("node:worker_threads");
const {setTimeout: wait} = require("node:timers/promises");

const gameDirectory = join(__dirname,"..","dist");
const html = readFileSync(join(gameDirectory,"index.html"),"utf8");
const scripts = [...html.matchAll(/<script [^>]*src="([^"]+)"/g)].map(([,src]) => src);
const mapHash = html.match(/data-sha256="([a-f0-9]{64})"/)[1];
assert.equal(mapHash,createHash("sha256").update(readFileSync(join(gameDirectory,"maps.js"))).digest("hex"));

const tabs = [];
const drawing = new Proxy({}, {get: (_,key) => {
  if (key === "createRadialGradient") return () => ({addColorStop(){}});
  if (key === "measureText") return text => ({width:text.length*7});
  return () => {};
}});
let now = 0;

function makeTab({sha256 = mapHash, allowBroadcast = true, href = "file:///iron-surge/index.html", opener = null, RTCPeerConnection = undefined, indexedDB = undefined, localStorage = undefined} = {}) {
  const elements = new Map(), windowEvents = {}, documentEvents = {}, frames = new Map();
  let nextFrame = 0;
  const element = id => {
    if (!elements.has(id)) elements.set(id,{
      hidden:false, disabled:false, textContent:"", clientWidth:1280, clientHeight:800, width:640, height:640,
      style:{setProperty(){}}, classList:{toggle(){}}, dataset:{}, listeners:{}, children:[],
      addEventListener(type,callback){ this.listeners[type] = callback; },
      click(){ this.listeners.click?.(); },
      append(child){
        if (child.parentElement) child.parentElement.children = child.parentElement.children.filter(item => item !== child);
        this.children.push(child);
        child.parentElement = this;
      },
      replaceChildren(...children){ this.children = children; },
      setAttribute(key,value){ this[key] = value; },
      querySelector(){ return this; },
      focus(){},
      setPointerCapture(){},
      getBoundingClientRect(){ return {left:0,top:0,width:640,height:640}; },
      getContext(type){ return type === "2d" ? drawing : null; }
    });
    return elements.get(id);
  };
  element("map-script").dataset.sha256 = sha256;
  const document = {
    hidden:false, scripts:scripts.map(src => ({getAttribute:() => src})),
    getElementById:element, querySelectorAll:() => [], createElement:() => element(Symbol()),
    addEventListener(type,callback){ documentEvents[type] = callback; }
  };
  const window = {
    opener,
    addEventListener(type,callback){ windowEvents[type] = callback; },
    removeEventListener(type){ delete windowEvents[type]; }
  };
  const DisabledBroadcastChannel = class {
    constructor(){ throw new Error("Opaque file origin"); }
  };
  const context = vm.createContext({
    console, crypto:webcrypto, btoa, atob, BroadcastChannel:allowBroadcast ? BroadcastChannel : DisabledBroadcastChannel,
    document, location:new URL(href), URL, window, RTCPeerConnection, indexedDB, localStorage,
    performance:{now:() => now},
    requestAnimationFrame(callback) {
      frames.set(++nextFrame,callback);
      return nextFrame;
    },
    cancelAnimationFrame(id){ frames.delete(id); },
    setInterval:() => 1, clearInterval(){},
    setTimeout, clearTimeout
  });
  const run = script => vm.runInContext(script,context);
  for (const src of scripts) vm.runInContext(readFileSync(join(gameDirectory,src.split("?")[0]),"utf8"),context,{filename:src});
  const tab = {
    run, element, window, blur:windowEvents.blur, close:windowEvents.pagehide,
    load:documentEvents.DOMContentLoaded,
    flushFrame() {
      const queued = [...frames.values()];
      frames.clear();
      queued.forEach(callback => callback(now));
    },
    message(source,data){ windowEvents.message?.({source,data}); },
    click:id => element(id).listeners.click(),
    join(code) {
      element("coop-code").value = code;
      element("coop-join").listeners.submit({preventDefault(){}});
    }
  };
  tabs.push(tab);
  return tab;
}

async function until(check, description) {
  for (let attempt=0;attempt<100;attempt++) {
    if (check()) return;
    await wait(10);
  }
  assert.fail(description);
}

function delayGameplay(host,guest,oneWayMs) {
  const deliveries = [];
  const original = [host,guest].map(tab => {
    const room = tab.run("coopRoom");
    const send = room.send;
    room.send = (type,body) => {
      if (type !== "input" && type !== "snapshot") return send.call(room,type,body);
      const payload = structuredClone(body);
      deliveries.push({at:now+oneWayMs,deliver:() => send.call(room,type,payload)});
    };
    return () => { room.send = send; };
  });
  return {
    flush() {
      while (deliveries[0]?.at <= now) deliveries.shift().deliver();
    },
    restore() {
      for (const reset of original) reset();
      for (const {deliver} of deliveries) deliver();
    }
  };
}

async function matchTest() {
  const host = makeTab(), guest = makeTab(), third = makeTab(), fourth = makeTab();
  host.click("coop-tab");
  guest.click("coop-tab");
  assert.equal(host.element("coop-panel").hidden,false);
  assert.equal(host.element("campaign-panel").hidden,true);
  host.click("coop-create");
  const code = host.element("coop-room-code").textContent;
  assert.match(code,/^[0-9A-F]{8}$/);
  assert.equal(host.element("coop-start").disabled,true);

  const mismatch = makeTab({sha256:"0".repeat(64)});
  mismatch.join(code);
  await until(() => /version differs/.test(mismatch.element("coop-status").textContent),"Mismatched map rejected");

  for (const [index,tab] of [guest,third,fourth].entries()) {
    tab.join(code.toLowerCase());
    await until(() => tab.run("coopRoom.phase") === "lobby","Guest connected");
    assert.equal(tab.run("coopRoom.slot"),index+1);
  }
  const fifth = makeTab();
  fifth.join(code);
  await until(() => /room is full/.test(fifth.element("coop-status").textContent),"Fifth player rejected");

  for (const tab of [host,guest,third,fourth]) tab.click("coop-ready");
  await until(() => host.run("coopRoom.canStart"),"Start enabled after everyone is ready");
  host.click("coop-start");
  await until(() => [host,guest,third,fourth].every(tab => tab.run('state === "playing"')),"All four tabs loaded and started");
  assert.equal(guest.run("session.player.id"),1);
  assert.equal(host.run("session.players.length"),4);
  assert.equal(guest.element("launcher").hidden,true);

  host.run(`
    session.enemies.forEach(unit => { unit.hp = 0; });
    session.supplies = [];
    Object.assign(session.players[0],{x:0,z:-110});
    Object.assign(session.players[1],{x:12,z:-110});
  `);
  const predictedStart = guest.run("cameraPlayer().z");
  const authoritativeStart = guest.run("session.player.z");
  guest.run('keys.add("KeyW"); action("KeyQ");');
  now += 34;
  guest.run(`sendCoopInput(${now},false,{aim:0,elevation:0})`);
  assert.ok(guest.run("cameraPlayer().z") > predictedStart,"Movement predicted before host confirmation");
  assert.equal(guest.run("cameraPlayer().hover"),true);
  assert.equal(guest.run("session.player.z"),authoritativeStart,"Prediction leaves authoritative state untouched");
  await until(() => host.run("session.tick") === 1,"Host clock advanced from foreground guest input");

  for (const roundTrip of [100,180]) {
    const link = delayGameplay(host,guest,roundTrip/2);
    const start = now;
    const initialTick = host.run("session.tick");
    for (let frame=0;frame<16;frame++) {
      now += 34;
      link.flush();
      await wait(1);
      host.run(`advanceCoop(${now})`);
      guest.run(`sendCoopInput(${now},false,{aim:0,elevation:0})`);
    }
    assert.ok(now-start > roundTrip);
    assert.ok(guest.run("session.tick") > initialTick);
    assert.ok(guest.run("activeCoop.view.pending.length") > 0,"Unconfirmed inputs remain available for replay");
    assert.ok(guest.run("activeCoop.view.pending.length") < 16,"Prediction buffer stayed bounded");
    link.restore();
    for (let frame=0;frame<4;frame++) {
      now += 34;
      host.run(`advanceCoop(${now})`);
      await wait(1);
    }
    await until(() => guest.run("activeCoop.view.pending.length") === 0,"Confirmed inputs removed from replay history");
  }
  await until(() => guest.run("session.tick") >= host.run("session.tick")-1,"Playing tabs agree on the latest snapshot");
  assert.ok(host.run("session.players[1].z > -109"));
  assert.equal(guest.run("session.player.hover"),true);
  assert.ok(Math.abs(guest.run("session.player.z") - host.run("session.players[1].z")) < 1);

  guest.run(`
    const view = activeCoop.view;
    const early = view.frames.at(-2), late = view.frames.at(-1);
    early.players[0] = {...early.players[0],x:0,angle:Math.PI-.1};
    late.players[0] = {...late.players[0],x:2,angle:-Math.PI+.1};
    view.drawTick = early.tick;
    const midpoint = (early.tick+late.tick)/2;
    view.sample(view.receivedAt+COOP_INTERPOLATION_MS+(midpoint-late.tick)*COOP_STEP*1000,.016);
  `);
  assert.ok(Math.abs(guest.run("coopPlayerPose(session.players[0]).x") - 1) < .001);
  assert.ok(Math.abs(Math.abs(guest.run("coopPlayerPose(session.players[0]).angle")) - Math.PI) < .001);

  host.run(`
    const shooter = session.players[1], target = session.targets[0];
    const surface = new GroundGrid(session.mission,COOP_MISSION);
    surface.samples.fill(0);
    surface.maxHeight = 0;
    session.terrain.surface = surface;
    session.terrain.solidIndex = new Map();
    shooter.speed = 0;
    Object.assign(target,{x:shooter.x,z:shooter.z+15,groundY:0,hp:60});
  `);
  guest.run('keys.clear(); action("Digit4"); fireWhenReady();');
  const unconfirmedAmmo = guest.run("session.player.ammo");
  now += 68;
  guest.run(`sendCoopInput(${now},false,{aim:0,elevation:0})`);
  assert.equal(guest.run("cameraPlayer().ammo"),unconfirmedAmmo,"Predicted fire did not spend ammunition");
  assert.ok(guest.run("session.targets[0].hp > 0"),"Predicted fire did not destroy the target");
  await until(() => guest.run("session.targets[0].hp === 0"),"Guest shot destroyed a shared target");
  assert.equal(guest.run("session.player.ammo"),7);
  assert.equal(host.run("session.players[0].ammo"),8);

  guest.blur();
  await until(() => host.run("activeCoop.inputs[1].drive === undefined"),"Background tab neutralized its input");
  host.run(`
    Object.assign(session.players[1],{x:0,z:6,hover:false,sinkDepth:3.155,speed:0});
    Object.assign(session.players[0],{x:10,z:-110});
  `);
  now += 68;
  host.run(`advanceCoop(${now})`);
  await until(() => guest.run("session.player.drowned"),"Drowning replicated");
  assert.equal(host.run("session.result"),null);
  assert.equal(guest.run("cameraPlayer().id"),0);
  guest.run(`frame(${now})`);
  assert.equal(guest.element("mode").textContent,"SPECTATING");

  third.close();
  await until(() => host.run("session.players[2].hp === 0"),"Departing player was eliminated");
  host.run(`
    session.targets.forEach(target => { target.hp = 0; });
    Object.assign(session.players[0],session.exit,{speed:0});
    Object.assign(session.players[3],session.exit,{speed:0});
  `);
  now += 68;
  host.run(`advanceCoop(${now})`);
  await until(() => guest.run('session.result === "success"'),"Shared extraction result replicated");
  guest.run(`frame(${now})`);
  assert.equal(guest.element("dialog-title").textContent,"Extraction successful");

  host.close();
  await until(() => guest.run("!coopRoom") && fourth.run("!coopRoom"),"Host closure returned guests to the menu");
  assert.equal(guest.element("launcher").hidden,false);
}

async function fileInvitationTest() {
  const host = makeTab({allowBroadcast:false});
  assert.equal(host.element("coop-file-help").hidden,false);
  host.click("coop-tab");
  host.click("coop-create");
  let guest;
  const guestProxy = {
    postMessage(data,origin) {
      assert.equal(origin,"*");
      queueMicrotask(() => guest.message(hostProxy,structuredClone(data)));
    }
  };
  const hostProxy = {
    postMessage(data,origin) {
      assert.equal(origin,"*");
      queueMicrotask(() => host.message(guestProxy,structuredClone(data)));
    }
  };
  host.window.open = href => {
    guest = makeTab({allowBroadcast:false,href,opener:hostProxy});
    queueMicrotask(guest.load);
    return guestProxy;
  };
  host.click("coop-invite");
  await until(() => guest.run('coopRoom?.phase === "lobby"'),"Invitation works for opaque file origins");
  assert.equal(guest.element("coop-panel").hidden,false);
  assert.equal(guest.element("coop-code").value,host.element("coop-room-code").textContent);
  assert.equal(host.run("coopRoom.members.length"),2);
  host.close();
  await until(() => guest.run("!coopRoom"),"File invitation room closed");
}

function wirePeerConnection() {
  const connections = new Map();
  class MemoryDataChannel {
    constructor(label) {
      this.label = label;
      this.readyState = "connecting";
      this.bufferedAmount = 0;
    }

    send(data) {
      assert.equal(this.readyState,"open");
      assert.ok(Buffer.byteLength(data) < 65536,"Snapshots fit the default WebRTC message limit");
      queueMicrotask(() => this.other.onmessage?.({data}));
    }

    close() {
      if (this.readyState === "closed") return;
      this.readyState = "closed";
      queueMicrotask(() => this.onclose?.());
      this.other?.close();
    }
  }

  return class MemoryPeerConnection {
    constructor({iceServers}) {
      assert.match(iceServers[0].urls,/^stun:/);
      this.id = connections.size+1;
      this.iceGatheringState = "new";
      connections.set(this.id,this);
    }

    createDataChannel(label) {
      this.channel = new MemoryDataChannel(label);
      return this.channel;
    }

    async createOffer() {
      return {type:"offer",sdp:`v=0\r\na=iron-surge:${this.id}\r\n`};
    }

    async createAnswer() {
      return {type:"answer",sdp:`v=0\r\na=iron-surge:${this.id}\r\n`};
    }

    async setLocalDescription(description) {
      this.localDescription = {...description,sdp:description.sdp+"a=candidate:mock\r\n"};
      this.iceGatheringState = "complete";
    }

    async setRemoteDescription({type,sdp}) {
      assert.match(sdp,/a=candidate:/);
      if (type !== "answer") return;
      const guest = connections.get(Number(sdp.match(/a=iron-surge:(\d+)/)[1]));
      const invited = new MemoryDataChannel(this.channel.label);
      this.channel.other = invited;
      invited.other = this.channel;
      guest.ondatachannel({channel:invited});
      queueMicrotask(() => {
        invited.readyState = this.channel.readyState = "open";
        this.channel.onopen();
        invited.onopen();
      });
    }

    close() {
      this.channel?.close();
    }
  };
}

async function peerMatchTest() {
  const options = {RTCPeerConnection:wirePeerConnection(),href:"https://example.github.io/iron-surge/"};
  const host = makeTab(options);
  const guests = Array.from({length:3},() => makeTab(options));
  assert.equal(host.element("coop-mode").value,"peer","Static HTTPS pages default to WebRTC");
  host.click("coop-create");
  host.click("coop-peer-new");
  await until(() => Boolean(host.element("coop-peer-output").value),"First invitation generated");
  const cancelled = host.element("coop-peer-output").value;
  host.click("coop-peer-cancel");
  assert.equal(host.element("coop-peer-output").value,"");

  for (const [index,guest] of guests.entries()) {
    host.click("coop-peer-new");
    await until(() => Boolean(host.element("coop-peer-output").value),"Invitation generated");
    const offer = host.element("coop-peer-output").value;
    assert.notEqual(offer,cancelled);
    guest.element("coop-peer-offer").value = offer;
    guest.element("coop-peer-join").listeners.submit({preventDefault(){}});
    await until(() => Boolean(guest.element("coop-peer-output").value),"Answer generated from invitation");
    const answer = guest.element("coop-peer-output").value;
    if (index === 0) {
      host.element("coop-peer-answer").value = JSON.stringify({...JSON.parse(answer),token:JSON.parse(cancelled).token});
      host.element("coop-peer-accept").listeners.submit({preventDefault(){}});
      await until(() => /does not match/.test(host.element("coop-peer-status").textContent),"Unrelated answer rejected");
      assert.equal(host.run("coopRoom.members.length"),1);
    }
    host.element("coop-peer-answer").value = answer;
    host.element("coop-peer-accept").listeners.submit({preventDefault(){}});
    await until(() => guest.run('coopRoom?.phase === "lobby"'),"Invited peer joined the same lobby");
    assert.equal(guest.run("coopRoom.slot"),index+1);
  }
  assert.equal(host.run("coopRoom.members.length"),4);
  assert.equal(host.element("coop-peer-new").disabled,true);
  for (const tab of [host,...guests]) tab.click("coop-ready");
  await until(() => host.run("coopRoom.canStart"),"All WebRTC participants ready");
  host.click("coop-start");
  await until(() => [host,...guests].every(tab => tab.run('state === "playing"')),"All WebRTC peers started the match");
  const guest = guests[2];
  const initial = host.run("session.players[3].z");
  guest.run('keys.add("KeyW")');
  for (let frame=0;frame<6;frame++) {
    now += 34;
    guest.run(`sendCoopInput(${now},false,{aim:0,elevation:0})`);
    await wait(1);
  }
  await until(() => guest.run("session.tick") === host.run("session.tick"),"Game snapshots reached the peer");
  assert.ok(host.run("session.players[3].z") > initial);
  assert.equal(guest.run("session.player.z"),host.run("session.players[3].z"));
  host.close();
  await until(() => guests.every(tab => tab.run("!coopRoom")),"Closing the host ended the peer match");
}


function mapDraftStorage() {
  let draft;
  return {
    open() {
      const request = {result:{transaction() {
        const transaction = {objectStore() {
          return {
            get() {
              const read = {result:draft && structuredClone(draft)};
              queueMicrotask(() => read.onsuccess());
              return read;
            },
            put(value) {
              draft = structuredClone(value);
              queueMicrotask(() => transaction.oncomplete());
            }
          };
        }};
        return transaction;
      }}};
      queueMicrotask(() => request.onsuccess());
      return request;
    }
  };
}

async function editorTest() {
  const indexedDB = mapDraftStorage();
  const tab = makeTab({indexedDB});
  tab.click("editor-tab");
  assert.equal(tab.element("editor-panel").hidden,false);
  assert.equal(tab.run("mapEditor.map.objects.length"),93);
  tab.element("map-template").value = "empty";
  tab.click("map-new");
  assert.equal(tab.run("mapEditor.map.objects.length"),0);
  assert.equal(tab.element("map-issues").children.length,3);
  for (const kind of ["start","target","exit"]) {
    tab.element("map-kind").value = kind;
    tab.click("map-add");
  }
  assert.equal(tab.element("map-issues").children.length,0);
  tab.run(`
    const editor = mapEditor;
    const preview = editor.preview;
    const positions = {start:{x:-18,z:-12},target:{x:0,z:0},exit:{x:25,z:28}};
    editor.commit({...editor.map,objects:editor.map.objects.map(object => ({...object,...positions[object.kind]}))});
    Object.assign(preview,{focusX:0,focusZ:0,pitch:1.32,yaw:0,distance:85});
    const markerFor = kind => preview.marker(editor.map.objects.find(object => object.kind === kind));
    const onScreen = (x,y,pointerId,extra = {}) => ({
      button:0,pointerId,clientX:x*640/preview.canvas.clientWidth,clientY:y*640/preview.canvas.clientHeight,
      preventDefault(){},...extra
    });
    const fromWorld = (point,id,extra) => {
      const [x,y] = preview.renderer.project(point);
      return onScreen(x*preview.canvas.clientWidth,y*preview.canvas.clientHeight,id,extra);
    };
  `);
  tab.flushFrame();
  assert.match(tab.element("map-preview-status").textContent,/Preparing terrain/);
  tab.flushFrame();
  assert.equal(tab.element("map-preview-status").hidden,true);
  assert.equal(tab.run("preview.simulation.mission.name"),"New Map");
  const surfaceBeforeLighting = tab.run("preview.renderer.surface");
  tab.element("map-lighting").value = "night";
  tab.element("map-lighting").listeners.change();
  tab.element("map-exposure").value = "1";
  tab.element("map-exposure").listeners.change();
  tab.flushFrame();
  assert.equal(tab.run("preview.simulation.mission.sunlight"),tab.run("MAP_LIGHTING_PRESETS.night.sunlight"));
  assert.equal(tab.run("preview.simulation.mission.exposure"),1);
  assert.equal(tab.element("map-preview-canvas").style.filter,"brightness(2)");
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeLighting);
  tab.click("map-undo");
  tab.click("map-undo");
  tab.flushFrame();
  assert.equal(tab.run("editor.map.lighting"),undefined);
  assert.equal(tab.run("preview.simulation.mission.sunlight"),tab.run("missions[0].sunlight"));
  assert.equal(tab.element("map-preview-canvas").style.filter,"");
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeLighting);
  const hdr = Buffer.concat([Buffer.from("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 1 +X 2\n"),
    Buffer.from([128,64,32,130,32,64,128,130])]);
  await tab.run("editor.importPanorama").call(tab.run("editor"),{
    name:"sunset.hdr",size:hdr.length,arrayBuffer:async () => Uint8Array.from(hdr).buffer
  },-.5);
  tab.flushFrame();
  assert.equal(tab.run("editor.map.lighting.panorama.name"),"sunset.hdr");
  assert.equal(tab.run("preview.simulation.mission.environmentPanorama.exposure"),-.5);
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeLighting);
  tab.element("map-lighting").value = "sunset";
  tab.element("map-lighting").listeners.change();
  assert.equal(tab.run("editor.map.lighting.panorama.name"),"sunset.hdr");
  tab.click("map-hdr-remove");
  assert.equal(tab.run("editor.map.lighting.panorama"),undefined);
  tab.click("map-undo");
  assert.equal(tab.run("editor.map.lighting.panorama.name"),"sunset.hdr");
  tab.click("map-undo");
  tab.click("map-undo");
  tab.flushFrame();
  assert.equal(tab.run("editor.map.lighting"),undefined);
  tab.element("map-kind").value = "probe";
  tab.click("map-add");
  tab.flushFrame();
  assert.equal(tab.run("preview.simulation.mission.reflectionProbe.width"),24);
  tab.run("editor.changeObject(editor.selected,{x:10,height:6})");
  tab.flushFrame();
  assert.equal(tab.run("preview.simulation.mission.reflectionProbe.x"),10);
  assert.equal(tab.run("preview.simulation.mission.reflectionProbe.height"),6);
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeLighting);
  tab.click("map-remove");
  tab.flushFrame();
  assert.equal(tab.run("preview.simulation.mission.reflectionProbe"),undefined);
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeLighting);
  tab.element("map-kind").value = "light";
  tab.click("map-add");
  tab.flushFrame();
  assert.equal(tab.run("preview.simulation.mission.pointLights.length"),1);
  assert.equal(tab.run("editor.selectedObjects[0].tone"),"neutral");
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeLighting);
  tab.run('editor.changeObject(editor.selected,{x:10,height:6,tone:"cool"})');
  tab.flushFrame();
  assert.equal(tab.run("preview.simulation.mission.pointLights[0].x"),10);
  assert.equal(tab.run("preview.simulation.mission.pointLights[0].height"),6);
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeLighting);
  tab.click("map-remove");
  tab.flushFrame();
  assert.equal(tab.run("preview.simulation.mission.pointLights.length"),0);
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeLighting);


  tab.run(`
    const drawnTargets = [];
    const originalDrawTarget = drawTarget;
    drawTarget = (mesh,target,...args) => {
      drawnTargets.push(target.x);
      originalDrawTarget(mesh,target,...args);
    };
  `);
  tab.run(`
    get("map-snap").checked = true;
    const history = editor.history.length;
    const targetWorld = markerFor("target").world;
    preview.beginPointer(fromWorld(targetWorld,1));
    preview.movePointer(fromWorld([targetWorld[0]+10,targetWorld[1],targetWorld[2]],1));
  `);
  assert.equal(tab.run("markerFor('target').object.x"),0);
  const surfaceBeforeDrag = tab.run("preview.renderer.surface");
  tab.flushFrame();
  assert.equal(tab.run("drawnTargets.at(-1)"),10,"The target model renders at its dragged position before pointerup");
  assert.equal(tab.run("preview.renderer.surface"),surfaceBeforeDrag,"No terrain generation happens during the movement");
  assert.equal(tab.run("preview.simulation.targets[0].x"),0,"The preview simulation retains the committed position");
  tab.run("preview.endPointer({pointerId:1},true)");
  assert.equal(tab.run("editor.history.length"),tab.run("history+1"));
  assert.equal(tab.run("editor.selectedObjects[0].x"),10);
  tab.click("map-undo");
  tab.flushFrame();
  tab.flushFrame();
  assert.equal(tab.run("markerFor('target').object.x"),0);

  tab.run(`preview.beginPointer(fromWorld(markerFor("start").world,2,{shiftKey:true}));`);
  assert.equal(tab.run("editor.selection.size"),2,"Shift adds a second object in the 3D scene");
  const objectPositions = tab.run("JSON.stringify(editor.selectedObjects.map(({id,x,z}) => ({id,x,z})))");
  const historyBeforeGroup = tab.run("editor.history.length");
  const previewSurface = tab.run("preview.renderer.surface");
  tab.run(`
    preview.beginPointer(fromWorld(targetWorld,3));
    preview.movePointer(fromWorld([targetWorld[0]+15,targetWorld[1],targetWorld[2]],3));
  `);
  assert.equal(tab.run("JSON.stringify(editor.selectedObjects.map(({id,x,z}) => ({id,x,z})))"),objectPositions);
  assert.equal(tab.run("preview.renderer.surface"),previewSurface,"Drag feedback uses the existing scene");
  tab.run("preview.endPointer({pointerId:3},true)");
  const shifted = JSON.parse(tab.run("JSON.stringify(editor.selectedObjects.map(({id,x,z}) => ({id,x,z})))"));
  const expected = JSON.parse(objectPositions).map(object => ({...object,x:object.x+15}));
  assert.deepEqual(shifted,expected,"The whole group moves by the same snapped delta");
  assert.equal(tab.run("editor.history.length"),historyBeforeGroup+1);
  tab.click("map-undo");
  tab.flushFrame();
  tab.flushFrame();
  assert.equal(tab.run("JSON.stringify(editor.selectedObjects.map(({id,x,z}) => ({id,x,z})))"),objectPositions);
  assert.equal(tab.run('mapEditorMoveDelta([{kind:"start",x:215,z:0},{kind:"target",x:210,z:0}],220,20,0).x'),2);

  tab.element("map-area-select").checked = true;
  tab.run(`
    {
      const a = markerFor("start"), b = markerFor("target");
      preview.beginPointer(onScreen(Math.min(a.x,b.x)-5,Math.min(a.y,b.y)-5,4));
      preview.movePointer(onScreen(Math.max(a.x,b.x)+5,Math.max(a.y,b.y)+5,4));
      preview.endPointer({pointerId:4},true);
    }
  `);
  tab.element("map-area-select").checked = false;
  assert.equal(tab.run("JSON.stringify(editor.selectedObjects.map(object => object.kind))"),'["start","target"]');

  tab.element("map-kind").value = "supply";
  tab.click("map-place");
  tab.run(`
    {
      const x = 10, z = -25;
      const ground = preview.renderer.surface.heightAt(x,z);
      preview.movePointer(fromWorld([x,ground,z],5));
      preview.beginPointer(fromWorld([x,ground,z],5));
    }
  `);
  assert.equal(tab.run("JSON.stringify(editor.selectedObjects.map(({kind,x,z}) => [kind,x,z]))"),'[["supply",10,-25]]');
  tab.click("map-undo");

  const layer = tab.element("map-layer-mission");
  layer.listeners.change({target:{checked:false}});
  assert.equal(tab.element("map-objects").children.length,0);
  assert.equal(tab.run("editor.selection.size"),0);
  assert.equal(tab.run("editor.map.objects.length"),3,"Layer controls do not alter the draft");
  layer.listeners.change({target:{checked:true}});
  const options = tab.element("map-objects").children;
  tab.element("map-objects").listeners.change({target:{selectedOptions:[options[0],options[1]]}});
  assert.equal(tab.run("editor.selection.size"),2,"The object list supports multiple selection");

  tab.element("map-kind").value = "road";
  tab.click("map-add");
  assert.equal(tab.element("map-rotate").hidden,false);
  tab.click("map-rotate");
  assert.equal(tab.run("JSON.stringify(missionFromMapDefinition(editor.map).roads[0])"),"[0,0,70,14]");
  tab.click("map-undo");
  assert.equal(tab.run("JSON.stringify(missionFromMapDefinition(editor.map).roads[0])"),"[0,0,14,70]");
  tab.click("map-undo");
  assert.equal(tab.run("editor.map.objects.length"),3);

  const changed = tab.run('JSON.stringify({...mapEditor.map,title:"Próba zapisu",lighting:{profile:"sunset",exposure:-.5}})');
  tab.element("map-file").listeners.change({target:{files:[{size:changed.length,text:async () => changed}]}});
  await until(() => tab.run('mapEditor.map.title === "Próba zapisu"'),"Imported a map file");
  await until(() => /Draft saved/.test(tab.element("map-status").textContent),"Draft saved");
  const restored = makeTab({indexedDB});
  restored.click("editor-tab");
  await until(() => restored.run('mapEditor.map.title === "Próba zapisu"'),"Draft restored in a fresh page");
  assert.equal(restored.run("mapEditor.map.objects.length"),3);
  assert.equal(restored.element("map-lighting").value,"sunset");
  assert.equal(restored.run("mapEditor.map.lighting.exposure"),-.5);

  tab.click("map-test");
  assert.equal(tab.run("state"),"playing");
  assert.equal(tab.run("session.mission.name"),"Próba zapisu");
  assert.equal(tab.run("renderer.mission.sunlight"),tab.run("MAP_LIGHTING_PRESETS.sunset.sunlight"));
  assert.equal(tab.run("renderer.mission.exposure"),-.5);
  assert.equal(tab.element("menu").textContent,"BACK TO EDITOR");
  tab.run("endMission(true)");
  assert.equal(tab.run("completed.size"),0);
  tab.click("dialog-action");
  assert.equal(tab.run("state"),"menu");
  assert.equal(tab.element("editor-panel").hidden,false);
  assert.equal(tab.run("mapEditor.map.title"),"Próba zapisu");
  assert.equal(tab.run("mapEditor.selected"),null);

  tab.element("map-kind").value = "scenery";
  tab.click("map-add");
  tab.run(`
    const spawn = editor.map.objects.find(object => object.kind === "start");
    editor.changeObject(editor.selected,{x:spawn.x,z:spawn.z});
  `);
  tab.click("map-test");
  assert.equal(tab.run("state"),"menu");
  assert.match(tab.element("map-issues").children[0].children[0].textContent,/inside an obstacle/);

  tab.element("map-template").value = "1";
  tab.click("map-new");
  tab.flushFrame();
  tab.flushFrame();
  assert.equal(tab.run("mapEditor.preview.simulation.mission.name"),"Flood Zone");
  assert.equal(tab.element("map-preview-status").hidden,true);
  const surface = tab.run("mapEditor.preview.renderer.surface");
  tab.run(`
    editor.select("crossing-2");
    preview.focusSelected();
    preview.orbit(1,.25);
    preview.dolly(.5);
    const bridgeSegments = mapPreviewLiquidSegments(preview.simulation.mission,0,4,95,145);
  `);
  assert.equal(tab.run("preview.focusX"),120);
  assert.equal(tab.run("preview.focusZ"),4);
  assert.equal(tab.run("JSON.stringify(bridgeSegments)"),"[[[95,4],[112,4]],[[128,4],[145,4]]]");
  for (const id of ["map-preview-height","map-preview-collision","map-preview-hazard"]) {
    tab.element(id).checked = true;
    tab.element(id).listeners.change();
  }
  tab.run("ironPerformance.start({frames:1})");
  tab.flushFrame();
  const editorSample = tab.run("ironPerformance.report().frames[0]");
  assert.equal(editorSample.source,"editor");
  assert.equal(editorSample.backend,"canvas2d");
  assert.ok(editorSample.counts.canvasFaces>0);
  assert.ok(tab.run("preview.overlays.length") > 0);
  assert.equal(tab.element("map-preview-status").hidden,true);
  assert.equal(tab.run("preview.renderer.surface"),surface,"Camera and overlays reuse existing terrain");

  tab.click("campaign-tab");
  tab.run('editor.changeObject("crossing-2",{x:123})');
  tab.flushFrame();
  assert.equal(tab.run("preview.renderer.surface"),surface,"Hidden preview does not rebuild terrain");
  tab.click("editor-tab");
  tab.flushFrame();
  tab.flushFrame();
  assert.notEqual(tab.run("preview.renderer.surface"),surface);
  assert.equal(tab.run("preview.simulation.mission.crossings[1][0]"),123);
  tab.run(`
    {
      const container = editor.map.objects.find(object => object.kind === "scenery" && object.model === "container");
      editor.select(container.id);
      preview.focusSelected();
      preview.requestRender();
    }
  `);
  tab.flushFrame();
  const liveScenery = tab.run(`
    ({id:editor.selected,x:editor.selectedObjects[0].x,z:editor.selectedObjects[0].z})
  `);
  const originalVertices = tab.run("preview.editorAssets.get(editor.selected).prop.vertices");
  const originalX = originalVertices[0];
  const beforeSceneryDrag = tab.run("preview.renderer.surface");
  tab.run(`
    {
      const object = editor.selectedObjects[0];
      const {world} = preview.marker(object);
      preview.beginPointer(fromWorld(world,7));
      preview.movePointer(fromWorld([world[0]+10,world[1],world[2]],7));
    }
  `);
  tab.flushFrame();
  assert.equal(tab.run("preview.renderer.surface"),beforeSceneryDrag);
  const xOffset = tab.run("preview.renderer.editorMoves.get(editor.selected)[0]");
  assert.ok(xOffset >= 9 && xOffset <= 13);
  assert.equal(tab.run("preview.editorAssets.get(editor.selected).prop.vertices[0]"),originalX);
  assert.ok(tab.run(`preview.entities.vertices.some((value,i) => i%VERTEX_SIZE === 0 && Math.abs(value-(${originalX}+${xOffset})) < .0001)`));
  tab.run("preview.endPointer({pointerId:7},false)");
  tab.flushFrame();
  assert.equal(tab.run("preview.renderer.editorMoves.size"),0,"Cancelling restores the original scene");
  assert.equal(tab.run("editor.selectedObjects[0].x"),liveScenery.x);
  tab.run('editor.select("crossing-2"); preview.focusSelected();');
  tab.flushFrame();
  const pose = tab.run("JSON.stringify([preview.focusX,preview.focusZ,preview.yaw,preview.pitch,preview.distance])");
  tab.click("map-test");
  assert.equal(tab.run("state"),"playing");
  assert.notEqual(tab.run("preview.renderer.surface"),tab.run("renderer.surface"),"Test mission has independent terrain state");
  tab.run("ironPerformance.start({frames:1})");
  tab.flushFrame();
  const gameSample = tab.run("ironPerformance.report().frames[0]");
  assert.equal(gameSample.mode,"map-test");
  assert.equal(gameSample.backend,"canvas2d");
  assert.ok(Number.isFinite(gameSample.cpu.ai) && Number.isFinite(gameSample.cpu.physics));
  tab.click("menu");
  tab.flushFrame();
  assert.equal(tab.element("editor-panel").hidden,false);
  assert.equal(tab.run("JSON.stringify([preview.focusX,preview.focusZ,preview.yaw,preview.pitch,preview.distance])"),pose);
  assert.equal(tab.run("editor.selected"),"crossing-2");

  tab.run(`
    editor.commit({...emptyMapDefinition(),radius:60,profile:1,hazard:{type:"water",south:-12,north:12},objects:[
      {id:"spawn",kind:"start",x:0,z:-35},{id:"goal",kind:"target",x:0,z:35,model:1,core:false},
      {id:"escape",kind:"exit",x:10,z:48}
    ]},[]);
  `);
  tab.click("map-analyze");
  assert.match(tab.element("map-analysis-status").textContent,/Checking routes/);
  tab.flushFrame();
  tab.flushFrame();
  assert.match(tab.element("map-analysis-status").textContent,/Tracks: targets 0\/1.*Hovercraft: targets 1\/1/);
  assert.equal(tab.element("map-warnings").children.length,2);
  assert.equal(tab.element("map-issues").children.length,0);
  tab.element("map-warnings").children[0].children[0].listeners.click();
  assert.equal(tab.run("editor.selected"),"goal");
  assert.equal(tab.run("preview.focusZ"),35);
  tab.run('editor.changeObject("goal",{z:34})');
  assert.equal(tab.element("map-warnings").children.length,0);
  assert.equal(tab.element("map-analysis-status").textContent,"");


}

function renderSettingsTest() {
  const values = new Map();
  const localStorage = {getItem:key => values.get(key),setItem:(key,value) => values.set(key,value)};
  const tab = makeTab({localStorage});
  const gl = new Proxy({FRAMEBUFFER_COMPLETE:1}, {get(target,key) {
    if (key in target) return target[key];
    if (key==="getShaderPrecisionFormat") return () => ({precision:23});
    if (key==="getShaderParameter" || key==="getProgramParameter") return () => true;
    if (key==="checkFramebufferStatus") return () => 1;
    if (key==="getParameter") return () => 4096;
    if (key==="getExtension") return () => null;
    if (key.startsWith("create")) return () => ({});
    return () => {};
  }});
  tab.window.matchMedia = () => ({matches:false});
  tab.element("scene").getContext = type => type==="webgl" ? gl : null;
  tab.click("launch");
  tab.flushFrame();
  assert.equal(tab.run("renderer.quality.preset"),"high");
  assert.equal(tab.run("renderer.hasShadows"),true);
  const surface = tab.run("renderer.surface");
  const session = tab.run("session");
  const time = tab.run("session.time");
  tab.click("pause");
  assert.equal(tab.element("pause-render-settings").hidden,false);
  assert.equal(tab.element("pause-render-fallback").hidden,true);
  assert.equal(tab.element("render-settings-fields").parentElement,tab.element("pause-render-settings"));
  const preset = tab.element("render-preset");
  preset.value = "low";
  preset.listeners.change();
  assert.equal(tab.run("renderer.quality.preset"),"low");
  assert.equal(tab.run("renderer.hasShadows"),false);
  assert.equal(tab.run("renderer.surface"),surface);
  assert.equal(tab.run("session.time"),time);
  assert.equal(tab.element("scene").width,Math.round(tab.element("scene").clientWidth*.7));

  preset.value = "custom";
  preset.listeners.change();
  const shadows = tab.element("render-shadows");
  shadows.value = "0.5";
  shadows.listeners.change();
  assert.equal(tab.run("renderer.shadow.width"),1024);
  const environmentLighting = tab.element("render-environment-lighting");
  environmentLighting.checked = true;
  environmentLighting.listeners.change();
  assert.equal(tab.run("renderer.quality.environmentLighting"),true);
  const environmentProgram = tab.run("renderer.environmentScene");
  assert.ok(environmentProgram);
  environmentLighting.checked = false;
  environmentLighting.listeners.change();
  environmentLighting.checked = true;
  environmentLighting.listeners.change();
  assert.equal(tab.run("renderer.environmentScene"),environmentProgram);
  assert.equal(tab.run("session.time"),time);
  tab.click("dialog-action");
  assert.equal(tab.run("state"),"playing");
  assert.equal(tab.run("session"),session);
  assert.equal(tab.element("pause-render-settings").hidden,true);
  assert.equal(tab.element("render-settings-fields").parentElement,tab.element("launcher-render-settings"));
  tab.flushFrame();
  assert.ok(tab.run("session.time")>time);

  tab.click("pause");
  tab.click("menu");
  assert.equal(tab.run("state"),"menu");
  assert.equal(tab.element("render-settings-fields").parentElement,tab.element("launcher-render-settings"));
  const fresh = makeTab({localStorage});
  assert.equal(fresh.element("render-preset").value,"custom");
  assert.equal(fresh.element("render-shadows").value,"0.5");
  assert.equal(fresh.element("render-environment-lighting").checked,true);
}

matchTest()
  .then(fileInvitationTest)
  .then(peerMatchTest)
  .then(editorTest)
  .then(renderSettingsTest)
  .then(() => console.log("Local rooms, four tabs, file invitations, version checks, prediction at 100–180 ms, interpolation, spectators, extraction and four-player WebRTC signaling and editor groups, layers, live model movement, 3D overlays, passage warnings and test play passed."))
  .catch(error => { console.error(error); process.exitCode = 1; })
  .finally(() => tabs.forEach(tab => tab.close()));
