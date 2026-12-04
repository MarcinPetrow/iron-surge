"use strict";

const get = id => document.getElementById(id);
const canvas = get("scene");
const fpsLabel = get("fps");
const radar = get("radar").getContext("2d");
radar.setTransform(2,0,0,2,0,0);
const weaponButtons = WEAPONS.map(({name,info,color},index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.weapon = index;
  button.title = info;
  button.setAttribute("aria-label",`${index+1}. ${name}. ${info}`);
  button.style.setProperty("--weapon-color",`rgb(${color.map(value => Math.round(value*255)).join(",")})`);
  button.innerHTML = `<kbd>${index+1}</kbd><span>${name}</span>`;
  get("weapon-bank").append(button);
  return button;
});
const audioButtons = [...document.querySelectorAll(".audio")];
const musicButtons = [...document.querySelectorAll(".music")];
const keys = new Set();
const pointer = {firing: false, drag: null, lastMouse: null, locked: false, unlockedAt: -Infinity};

function recall(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}

function save(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Games can still be played with storage disabled. */ }
}

function bindRenderSettings() {
  const preset = get("render-preset"), custom = get("render-custom");
  const resolution = get("render-resolution"), shadows = get("render-shadows");
  const reflections = get("render-reflections"), post = get("render-post");
  const filter = get("render-filter"), forest = get("render-forest"), grass = get("render-grass");
  const viewDistance = get("render-view-distance"), lod = get("render-lod");
  const shadowReach = get("render-shadow-reach"), localLights = get("render-local-lights");
  const particles = get("render-particles"), floodHaze = get("render-flood-haze");
  const textureSize = get("render-texture-size"), terrainDetail = get("render-terrain-detail"), waterDetail = get("render-water-detail");
  const environmentLighting = get("render-environment-lighting"), aa = get("render-aa");
  const hdrScene = get("render-hdr-scene"), environmentMap = get("render-environment-map");
  const display = quality => {
    preset.value = quality.preset;
    custom.hidden = quality.preset!=="custom";
    resolution.value = String(quality.resolutionScale);
    shadows.value = String(quality.shadowScale);
    shadowReach.value = String(quality.shadowReach);
    localLights.value = String(quality.localLights);
    reflections.value = String(quality.reflectionScale);
    filter.value = quality.textureFilter;
    textureSize.value = String(quality.textureSize);
    terrainDetail.checked = quality.terrainDetail;
    waterDetail.checked = quality.waterDetail;
    environmentLighting.checked = quality.environmentLighting;
    hdrScene.checked = quality.hdrScene;
    environmentMap.checked = quality.environmentMap;
    forest.value = String(quality.forestScale);
    grass.value = String(quality.grassDensity);
    viewDistance.value = String(quality.viewDistanceScale);
    lod.value = String(quality.lodScale);
    particles.value = String(quality.particleDensity);
    floodHaze.checked = quality.floodHaze;
    post.checked = quality.postProcessing;
    aa.checked = quality.antiAliasing;
  };
  const update = () => {
    const quality = savePlayerRenderQuality({preset:preset.value,resolutionScale:Number(resolution.value),
      shadowScale:Number(shadows.value),reflectionScale:Number(reflections.value),postProcessing:post.checked,
      shadowReach:Number(shadowReach.value),localLights:Number(localLights.value),
      antiAliasing:aa.checked,environmentLighting:environmentLighting.checked,hdrScene:hdrScene.checked,environmentMap:environmentMap.checked,
      viewDistanceScale:Number(viewDistance.value),lodScale:Number(lod.value),
      particleDensity:Number(particles.value),floodHaze:floodHaze.checked,
      textureSize:Number(textureSize.value),terrainDetail:terrainDetail.checked,waterDetail:waterDetail.checked,
      textureFilter:filter.value,forestScale:Number(forest.value),grassDensity:Number(grass.value)});
    display(quality);
    if (state === "paused" && renderer instanceof Renderer) {
      renderer.applyRenderQuality(quality);
      renderScene();
    }
    modelGallery?.requestRender();
    vehicleGenerator?.requestRender();
    mapEditor?.preview?.requestRender();
  };
  for (const control of [preset,resolution,shadows,shadowReach,localLights,reflections,filter,forest,grass,viewDistance,lod,
    particles,floodHaze,textureSize,terrainDetail,waterDetail,environmentLighting,hdrScene,environmentMap,post,aa]) {
    control.addEventListener("change",update);
  }
  display(getPlayerRenderQuality());
}

bindRenderSettings();

const savedMissions = recall("iron-surge-completed", []);
const completed = new Set(Array.isArray(savedMissions) ? savedMissions.filter(i => Number.isInteger(i) && missions[i]) : []);
let muted = recall("iron-surge-muted",false) === true;
let musicOff = recall("iron-surge-music-off",false) === true;
const sound = new GameAudio(muted,musicOff);
let selected = 0;
let renderer;
let session;
let state = "menu";
let previousTime = 0;
let fpsStarted = null;
let fpsFrames = 0;
let raf;
let afterDialog;
let coopRoom;
let activeCoop;

function soundBlocked(source) {
  const eye = sound.ear;
  const delta = sub(source,eye);
  const length = Math.hypot(...delta);
  if (!renderer?.surface || length < 3) return false;
  const direction = delta.map(v => v/length);
  const probe = eye.map((v,i) => v+direction[i]*.55);
  const range = length-1.45;
  if (renderer.surface.hit(probe,direction,range) !== null) return true;
  return [...solidsAlongRay(renderer.solidIndex,probe,direction,range)].some(solid =>
    raySolid(probe,direction,solid,range) < range);
}

function play(effect,source) {
  if (muted || sound.ctx?.state !== "running") return;
  sound.effect(effect,source,source ? soundBlocked(source) : false);
}

function updateVehicleAudio() {
  if (muted || sound.ctx?.state !== "running" || session.time < (session.nextEngineAudio ?? 0)) return;
  session.nextEngineAudio = session.time+.075;
  const {player,enemies} = session;
  const nearEnemies = enemies.filter(unit => unit.hp > 0 && near(unit,player,65))
    .sort((a,b) => distance(a,player)-distance(b,player)).slice(0,2);
  const danger = nearEnemies[0] ? clamp(1-distance(nearEnemies[0],player)/54,0,1) : 0;
  sound.intensity = lerp(sound.intensity,danger,.18);
  sound.vehicles([player,...nearEnemies].map(unit => {
    const position = [unit.x,tankRideHeight(unit,session.time)+.62,unit.z];
    return {id:unit,position,speed:unit === player ? Math.abs(player.speed) : unit.lastSpeed ?? 0,hover:unit.hover,
      air:unit.jump?.stage === "air",wet:session.inHazard(unit.x,unit.z),occluded:unit !== player && soundBlocked(position)};
  }));
}

function updateAudio() {
  for (const button of audioButtons) {
    button.setAttribute("aria-pressed", String(muted));
    button.setAttribute("aria-label", muted ? "Enable sound" : "Mute sound");
    button.querySelector("span").textContent = muted ? "SOUND OFF" : "SOUND ON";
  }
  for (const button of musicButtons) {
    button.setAttribute("aria-pressed",String(musicOff));
    button.setAttribute("aria-label",musicOff ? "Enable music" : "Mute music");
    button.querySelector("span").textContent = musicOff ? "MUSIC OFF" : "MUSIC ON";
  }
}

const missionButtons = missions.map((mission, i) => {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "mission";
  button.innerHTML = `<span class="mission-art" aria-hidden="true"></span><span><small>SECTOR 0${i + 1}</small><strong>${mission.name}</strong><span class="terrain">${mission.terrain}</span></span><b class="mission-mark" aria-hidden="true"></b>`;
  button.style.setProperty("--art", `url("${mission.art}")`);
  button.addEventListener("click", () => {
    selected = i;
    sound.setScene("menu",selected);
    sound.unlock();
    updateMenu();
  });
  get("mission-list").append(button);
  return button;
});

function updateMenu() {
  get("progress").textContent = `${completed.size} / ${missions.length} COMPLETED`;
  missionButtons.forEach((button, i) => {
    button.setAttribute("aria-pressed", String(selected === i));
    button.setAttribute("aria-label", `${missions[i].name}, ${missions[i].terrain}${completed.has(i) ? ", completed" : ""}`);
    button.querySelector("b").textContent = completed.has(i) ? "✓" : selected === i ? "›" : "";
  });
  get("launch").setAttribute("aria-label", `Start mission: ${missions[selected].name}`);
}

function resetInput() {
  keys.clear();
  pointer.firing = false;
  pointer.drag = null;
  pointer.lastMouse = null;
}

function startMission(index) {
  coopRoom?.close();
  if (prepareMission(index)) beginMission();
  else {
    get("launcher").hidden = true;
    get("game").hidden = false;
    openDialog("error", "GRAPHICS ERROR", "Graphics unavailable", "This browser could not initialize the graphics mode required to run the game.", "TRY AGAIN", () => startMission(index));
  }
}

function prepareMission(index,room,{mission = missions[index],mapTest = false} = {}) {
  if (!mapTest) selected = index;
  cancelAnimationFrame(raf);
  resetInput();
  session = new MissionSimulation(index,{mission,playerCount:room?.members.length ?? 1,
    onEffect:room ? presentCoopEffect : presentEffect});
  session.mapTest = mapTest;
  get("menu").textContent = mapTest ? "BACK TO EDITOR" : "BACK TO MENU";
  Object.assign(session, {
    cameraAngle: 0, cameraPitch: .256, cameraLift: 0, fullMap: false, lookAngle: 0, lookPitch: .256, cockpit: false,
    wrecks: new Wreckage(), particles: new ParticleSystem(mission), mesh: new Mesh(), effects: new Mesh(), focus: null
  });
  get("radar").classList.toggle("expanded",false);
  get("hud-mission").textContent = mission.name;
  get("city-game-attribution").hidden = !mission.city;
  get("pause").querySelector("span").textContent = room ? "MATCH" : "PAUSE";
  const telemetry = globalThis.ironPerformance;
  const started = telemetry?.recording ? performance.now() : null;
  try {
    if (!renderer) {
      const gl = canvas.getContext("webgl", {alpha: true, antialias: true});
      renderer = gl ? new Renderer(canvas, gl) : new CanvasRenderer(canvas);
    }
    if (started!==null) {
      const terrainStarted = performance.now();
      const terrain = makeTerrain(mission,index);
      telemetry.event("game.terrain",performance.now()-terrainStarted,{scene:mission.name,chunks:terrain.chunks.length});
      renderer.prepare(mission,index,terrain);
    } else renderer.prepare(mission,index);
    session.particles.floor = renderer.surface;
    session.setTerrain(renderer);
    if (started!==null) telemetry.event("game.prepare",performance.now()-started,{scene:mission.name,mapTest});
    return true;
  } catch (error) {
    console.error(error);
    return false;
  }
}

function startMapTest(definition) {
  const issues = mapTestIssues(definition);
  if (issues.length) return issues;
  const mission = missionFromMapDefinition(definition);
  coopRoom?.close();
  if (!prepareMission(definition.profile,null,{mission,mapTest:true})) {
    session.mapTest = false;
    return [{message:"Could not initialize map rendering."}];
  }
  const {player} = session;
  if (session.playerHullBlocked(player.x,player.groundY+.08,player.z,player.angle)) {
    session.mapTest = false;
    return [{message:"The spawn point is inside an obstacle.",id:definition.objects.find(object => object.kind === "start").id}];
  }
  beginMission();
  return [];
}

function setPauseRenderSettings(paused) {
  const panel = get("pause-render-settings");
  const fields = get("render-settings-fields");
  const container = paused ? panel : get("launcher-render-settings");
  if (fields.parentElement !== container) {
    container.append(fields);
    if (paused) panel.open = false;
  }
  panel.hidden = !paused;
  get("pause-render-fallback").hidden = !(renderer instanceof CanvasRenderer);
}

function beginMission() {
  get("launcher").hidden = true;
  get("game").hidden = false;
  setPauseRenderSettings(false);
  get("overlay").hidden = true;
  updateCamera(1);
  state = "playing";
  canvas.focus();
  sound.setScene("playing",session.mission.terrainProfile ?? selected);
  sound.unlock();
  previousTime = performance.now();
  resetFps();
  raf = requestAnimationFrame(frame);
}

function showMenu() {
  const mapTest = session?.mapTest;
  if (mapTest) session.mapTest = false;
  const match = activeCoop;
  activeCoop = null;
  match?.room.close();
  state = "menu";
  sound.setScene("menu",selected);
  cancelAnimationFrame(raf);
  resetInput();
  get("game").hidden = true;
  setPauseRenderSettings(false);
  get("overlay").hidden = true;
  get("launcher").hidden = false;
  updateMenu();
  if (mapTest) openMapEditor();
  get(mapTest ? "map-test" : match ? "coop-create" : "launch").focus();
}

function openDialog(kind, kicker, title, description, action, onAction) {
  state = kind;
  sound.setScene(kind,selected);
  if (document.pointerLockElement === canvas) document.exitPointerLock();
  clearMatchInput();
  get("dialog-kicker").textContent = kicker;
  get("dialog-title").textContent = title;
  get("dialog-info").textContent = description;
  get("dialog-action").textContent = action;
  afterDialog = onAction;
  setPauseRenderSettings(kind === "paused");
  get("overlay").hidden = false;
  get("dialog-action").focus();
}

function pause() {
  if (state !== "playing") return;
  cancelAnimationFrame(raf);
  if (activeCoop) {
    openDialog("paused","MULTIPLAYER","Match menu","The match is still running. You can return to the game or leave the room.",
      "RETURN TO MATCH",resume);
    return;
  }
  openDialog("paused", `SECTOR 0${selected + 1}`, "Paused", "Resume the mission to return to the battlefield.", "RESUME MISSION", resume);
}

function resume() {
  state = "playing";
  sound.setScene("playing",session.mission.terrainProfile ?? selected);
  sound.unlock();
  previousTime = performance.now();
  resetFps();
  setPauseRenderSettings(false);
  get("overlay").hidden = true;
  canvas.focus();
  raf = requestAnimationFrame(frame);
}

function endMission(success) {
  if (session.mapTest) {
    openDialog(success ? "success" : "failure","MAP TEST",success ? "Mission complete" : "Mission failed",
      success ? "The draft map objectives are complete." : "The vehicle was lost during the test.","BACK TO EDITOR",showMenu);
    return;
  }
  if (success) {
    completed.add(selected);
    save("iron-surge-completed", [...completed]);
    play("success");
    const next = selected + 1;
    const last = next === missions.length;
    openDialog("success", last ? "OPERATION COMPLETE" : "EXTRACTION SUCCESSFUL", last ? "Belt secured" : "Mission complete",
      `Targets destroyed: ${session.targets.length}. Units defeated: ${session.kills}.`,
      last ? "SELECT MISSION" : "NEXT MISSION", last ? showMenu : () => startMission(next));
  } else {
    const drowned = session.player.drowned;
    if (!drowned) play("explosion",gunPivot(session.player,session.time));
    const reason = drowned ? "The tank sank. Cross using a bridge or switch to hover mode with Q." :
      "Your tank was destroyed. You can restart the mission.";
    openDialog("failure", "VEHICLE LOST", "Mission failed", reason,
      "RETRY MISSION", () => startMission(selected));
  }
}

function entityLod(entity,eye,close,medium) {
  const {x,z,groundY = 0} = entity;
  const distance = (x-eye[0])**2+(groundY-eye[1])**2+(z-eye[2])**2;
  return distance < close**2 ? 0 : distance < medium**2 ? 1 : 2;
}

function cockpitView() {
  return session.cockpit && !(cameraPlayer().sinkDepth>.12) && (!activeCoop || session.player.hp > 0);
}

function look(dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  session.lookAngle = angleDelta(session.lookAngle + dx * .0032, 0);
  session.lookPitch = clamp(session.lookPitch + dy * .0026, -.82, .86);
}

function updateCamera(dt) {
  const response = Math.min(1, dt * 21);
  session.cameraAngle += angleDelta(session.lookAngle, session.cameraAngle) * response;
  session.cameraPitch = lerp(session.cameraPitch, session.lookPitch, response);
  const player = cameraPlayer(), cockpit = cockpitView();
  const lift = player.groundY+jumpChassis(player)-Math.min(.58,player.sinkDepth ?? 0);
  session.cameraLift = lerp(session.cameraLift,lift,Math.min(1,dt*13));
  renderer.camera(player, session.cameraAngle, cockpit, session.cameraPitch - (cockpit ? .155 : 0),
    (x,y,z) => session.blocked(x,z,.28,y), cockpit ? lift+.66 : session.cameraLift);
  sound.listener(renderer.eye,renderer.front,renderer.up);
}

function updateAim(apply = true) {
  const player = apply ? session.player : cameraPlayer();
  const ray = renderer.aimRay();
  const origin = renderer.eye;
  const hit = session.traceShot(origin,ray,145);
  session.focus = hit?.unit ?? hit?.prop ?? null;
  const target = hit?.point ?? origin.map((value,i) => value + ray[i]*145);
  const delta = sub(target,gunPivot(player,session.time));
  const direction = dot(delta,ray) > .25 ? delta : ray;
  const horizontal = Math.hypot(direction[0],direction[2]);
  const aim = Math.atan2(direction[0],direction[2]);
  const weapon = activeCoop?.actions.weapon ?? player.weapon;
  const desired = aimElevation(direction[1],horizontal,WEAPONS[weapon],PLAYER_GUN_LENGTH);
  const elevation = clampIS09Depression({...player,aim},desired);
  if (apply) Object.assign(player,{aim,elevation});
  session.aimLimited = elevation>desired+1e-5;
  if (session.aimLimited) session.focus = null;
  return {aim,elevation:desired};
}

function readPlayerInput() {
  const pressed = (...codes) => Number(codes.some(code => keys.has(code)));
  return {
    turn: pressed("KeyD", "ArrowRight") - pressed("KeyA", "ArrowLeft"),
    drive: pressed("KeyW", "ArrowUp") - pressed("KeyS", "ArrowDown"),
    fire: keys.has("KeyF") || pointer.firing
  };
}

function presentEffect(type, ...args) {
  if (type === "sound") play(...args);
  else if (type === "wreck") {
    const [unit, point] = args;
    session.wrecks.burst(unit,session.time,entityLod(unit,renderer.eye,23,65),point);
    delete unit.vehicleMeshes;
  } else if (type === "sceneryWreck") session.wrecks.burstScenery(...args);
  else if (type === "grenadeTrail") {
    const [position,velocity] = args;
    session.particles.add("smoke",position,velocity,.11,.44,FX_SMOKE,.49);
  }
  else session.particles[type](...args);
}

function update(dt) {
  const result = session.step(dt, [readPlayerInput()], () => {
    updateCamera(dt);
    updateAim();
  });
  if (!session.player.drowned) {
    session.wrecks.update(dt,renderer.surface,session.particles,renderer.solidIndex);
    session.particles.update(dt);
    updateVehicleAudio();
  }
  if (result) endMission(result === "success");
}

function coopPlayerPose(player) {
  const view = activeCoop?.view;
  if (!view) return player;
  return player === session.player && player.hp > 0 ? view.localPose() : view.remotePose(player,"players",player.id);
}

function cameraPlayer() {
  const {player,players} = session;
  const followed = activeCoop && player.hp <= 0 ? players.find(unit => unit.hp > 0) ?? player : player;
  return coopPlayerPose(followed);
}

function prepareCoopMission(room) {
  activeCoop = {room,actions:{},inputs:[],effects:[],acknowledged:[],sequence:0,lastInput:-Infinity};
  if (!prepareMission(COOP_MISSION,room)) return false;
  session.player = session.players[room.slot];
  return true;
}

function startCoopMission() {
  activeCoop.lastTick = performance.now();
  if (!activeCoop.room.host) activeCoop.view = new CoopPresentation(session,activeCoop.lastTick);
  beginMission();
}

function clearMatchInput() {
  resetInput();
  if (!activeCoop || activeCoop.room.phase !== "playing") return;
  activeCoop.actions = {};
  sendCoopInput(performance.now(),true);
}

function sendCoopInput(now, neutral = false, aim = {}) {
  const match = activeCoop;
  if (!neutral && now-match.lastInput < COOP_STEP*1000-.5) return;
  match.lastInput = now;
  const input = {
    sequence:++match.sequence,
    ...(neutral ? {} : {...readPlayerInput(),...aim,...match.actions})
  };
  if (match.room.host) receiveCoopInput(0,input);
  else {
    match.view.predict(input);
    match.room.send("input",{input});
  }
  match.actions = {};
}

function receiveCoopInput(slot,input) {
  const now = performance.now();
  acceptCoopInput(activeCoop,slot,input,now);
  if (slot !== 0) advanceCoop(now);
}

function advanceCoop(now) {
  const match = activeCoop;
  if (!match?.room.host || match.room.phase !== "playing") return;
  stepCoopAuthority(match,session,now,snapshot => match.room.send("snapshot",{snapshot}));
}

function eliminateCoopPlayer(slot) {
  if (session.result) return;
  session.players[slot].hp = 0;
  activeCoop.inputs[slot] = undefined;
}

function presentCoopEffect(type, ...args) {
  presentEffect(type,...args);
  collectCoopEffect(session,activeCoop.effects,type,...args);
}

function receiveCoopSnapshot(snapshot) {
  const hp = session.player.hp;
  if (!applyCoopState(session,snapshot)) return;
  activeCoop.view.reconcile(snapshot,performance.now());
  if (session.player.hp < hp) {
    session.damage = .46;
    play("damage");
  }
  for (const [type,...args] of snapshot.effects) {
    if (type === "trackThrust") args[0] = session.players[args[0]];
    else if (type === "wreck") args[0] = session.enemies[args[0]];
    else if (type === "sceneryWreck") args[0] = session.terrain.destructibles[args[0]];
    presentEffect(type,...args);
  }
}

function updateCoop(now,dt) {
  activeCoop.view?.sample(now,dt);
  updateCamera(dt);
  if (session.player.hp > 0) sendCoopInput(now,false,updateAim(false));
  else {
    session.focus = null;
    sendCoopInput(now);
  }
  advanceCoop(now);
  if (!activeCoop.room.host) session.damage = Math.max(0,session.damage-dt*1.4);
  session.wrecks.update(dt,renderer.surface,session.particles,renderer.solidIndex);
  session.particles.update(dt);
  updateVehicleAudio();
  if (session.result) {
    const success = session.result === "success";
    if (success) play("success");
    openDialog(session.result,"MULTIPLAYER", success ? "Extraction successful" : "Mission failed",
      success ? "The team destroyed the targets and reached the extraction zone." : "All team vehicles were lost.",
      "BACK TO MENU",showMenu);
  }
}

function renderScene(sample) {
  const assemblyStarted = sample ? performance.now() : 0;
  const {targets,supplies,exit,shots,particles,time,mesh,effects} = session;
  const players = session.players.map(coopPlayerPose);
  const view = activeCoop?.view;
  const enemies = view ? session.enemies.map((unit,i) => view.remotePose(unit,"enemies",i)) : session.enemies;
  const player = cameraPlayer();
  const cockpit = cockpitView();
  const views = renderer.modelVisibility(player);
  let viewRejected = 0;
  mesh.clear();
  effects.clear();
  if (!renderer.hasShadows) {
    const shadow = (unit,friendly) => {
      if (session.inHazard(unit.x,unit.z)) return;
      const {mission} = session;
      const base = mapMaterial(mission,unit.x,unit.z) === "pavement" ? colorScale(mission.wall,.77) : mission.ground;
      const color = base.map((value,i) => value*(mission.ambient[i]+mission.sunlight[i]*renderer.sun[1]));
      const [w,,l] = unit.vehicle?.scale ?? [1,1,friendly ? 1 : .57];
      drawShadow(effects,unit.x-renderer.sun[0]*1.15,unit.z-renderer.sun[2]*1.15,2.2*w,4.45*l,
        unit.angle,color,renderer.surface);
    };
    for (const ally of players) if (ally.hp > 0 || !activeCoop) shadow(ally,true);
    for (const enemy of enemies) if (enemy.hp > 0 && near(enemy,player,90)) shadow(enemy);
  }
  for (const ally of players) {
    if (activeCoop && (ally.hp <= 0 || !near(ally,player,150))) continue;
    const followed = ally.id === player.id;
    if (!followed && !tankVisible(ally,time,views,true)) {
      viewRejected++;
      continue;
    }
    if (!followed || !cockpit || renderer.hasShadows) {
      drawTank(mesh,ally,time,true,followed && !cockpit ? 0 : 1);
    } else drawIS09Guns(mesh,ally,time,false);
  }
  for (const enemy of enemies) {
    if (enemy.hp <= 0) continue;
    if (near(enemy,player,150)) {
      if (!tankVisible(enemy,time,views)) {
        viewRejected++;
        continue;
      }
      const lod = entityLod(enemy,renderer.eye,23,65);
      const selectedLod = renderer instanceof CanvasRenderer ? Math.max(1,lod) : lod;
      if (sample) {
        const key = "enemyLod"+selectedLod;
        sample.counts[key] = (sample.counts[key] ?? 0)+1;
      }
      drawTank(mesh,enemy,time,false,selectedLod);
    } else if (sample) {
      sample.counts.enemyDistanceRejected = (sample.counts.enemyDistanceRejected ?? 0)+1;
    }
  }
  for (const target of targets) {
    if (!near(target,player,220)) continue;
    if (targetVisible(target,views)) {
      drawTarget(mesh,target,time,entityLod(target,renderer.eye,30,88));
    } else viewRejected++;
  }
  renderer.drawDestructibles(mesh);
  session.wrecks.draw(mesh,renderer.surface,player);
  if (targets.every(t => t.hp <= 0)) drawExit(mesh, exit, time);
  for (const pack of supplies) {
    if (pack.used || !near(pack,player,130)) continue;
    if (supplyVisible(pack,views)) {
      drawSupplyCrate(mesh,pack,time,near(pack,player,31));
    } else viewRejected++;
  }
  for (const shot of shots) drawProjectile(effects,shot,time);
  for (const beam of session.beams) {
    const fade = clamp((beam.expires-time)/.24,0,1);
    drawRailEffect(effects,beam.start,beam.end,beam.color,fade,time);
  }
  for (const unit of enemies) {
    if (!unit.warning || unit.hp <= 0) continue;
    const {base,muzzle} = enemyFiringPose(unit,time), bearing = gunDirection(unit);
    const hit = session.traceShot(base,bearing,unit.profile.range,true);
    const end = hit?.point ?? base.map((v,i) => v+bearing[i]*unit.profile.range);
    if (dot(sub(end,muzzle),bearing) > 0) {
      drawBeam(effects,muzzle,end,[1,.15,.28],.022+.017*Math.sin(time*28)**2);
    }
  }
  for (const unit of [...players,...enemies]) {
    if (unit.hp <= 0 || !session.chilled(unit) || !near(unit,player,85)) continue;
    const floor = tankRideHeight(unit,time);
    for (let i=0;i<4;i++) {
      const phase = i*TAU/4+time*1.8;
      effects.crystal(unit.x+Math.cos(phase)*1.64,floor+.46,unit.z+Math.sin(phase)*1.69,
        .13,.41,[.48,.78,1],phase,MATERIAL.glow);
    }
  }
  if (sample) {
    sample.cpu.assembly = performance.now()-assemblyStarted;
    sample.counts.livePlayers = players.filter(unit => unit.hp>0).length;
    sample.counts.liveEnemies = enemies.filter(unit => unit.hp>0).length;
    sample.counts.projectiles = shots.length;
    sample.counts.modelsRejectedByViews = viewRejected;
    sample.counts.liveParticles = particles.live.length;
    sample.counts.debris = session.wrecks.parts.length;
    sample.tick = session.tick;
  }
  const submitStarted = sample ? performance.now() : 0;
  // The combat batch contains vehicles, scenery and effects. Reflection receivers live in the terrain.
  renderer.render(mesh, effects, time, particles.live, player,false);
  if (sample) sample.cpu.renderer = performance.now()-submitStarted;
}

function nextObjective() {
  const {player,targets,exit} = session;
  let closest = null;
  for (const target of targets) {
    if (target.hp > 0 && (!closest || distance(target,player) < distance(closest,player))) closest = target;
  }
  return closest ?? exit;
}

function drawRadar(next) {
  const {players,enemies,targets,mission,supplies,exit,fullMap} = session;
  const player = cameraPlayer();
  const world = missionRadius(mission);
  const scale = fullMap ? 72/world : .99;
  const cx = fullMap ? 0 : player.x, cz = fullMap ? 0 : player.z;
  const xAt = x => 80+(x-cx)*scale;
  const zAt = z => 80-(z-cz)*scale;
  const square = ([x,z,w,d],color) => {
    const left = xAt(x-w*.5), top = zAt(z+d*.5);
    if (left >= 155 || top >= 155 || left+w*scale <= 5 || top+d*scale <= 5) return;
    radar.fillStyle = color;
    radar.fillRect(left,top,w*scale,d*scale);
  };
  const onMap = (x,y) => x > 8 && x < 152 && y > 8 && y < 152;
  radar.clearRect(0,0,160,160);
  radar.fillStyle = "#101520";
  radar.fillRect(0,0,160,160);
  radar.save();
  radar.beginPath(); radar.rect(4,4,152,152); radar.clip();
  square([0,0,world*2,world*2],"#191f2c");
  if (mission.city) radar.drawImage(cityRadarImage(mission.city,world),xAt(-world),zAt(world),world*2*scale,world*2*scale);
  for (const [x,z,rx,rz,lift] of mission.relief) {
    const px=xAt(x),py=zAt(z),w=rx*scale,h=rz*scale;
    if (px+w<4 || px-w>156 || py+h<4 || py-h>156) continue;
    radar.fillStyle = lift > 0 ? "#b8b0a515" : "#02071053";
    for (const level of [.92,.62,.34]) {
      radar.beginPath(); radar.ellipse(px,py,w*level,h*level,0,0,TAU); radar.fill();
    }
  }
  if (mission.hazard) {
    const [a,b] = mission.hazard;
    square([0,(a+b)*.5,world*2,b-a],mission.lava ? "#713126" : "#244d65");
    for (const rect of mission.islands) square(rect,"#303748");
  }
  for (const road of mission.roads) square(road,"#354254");
  for (const bridge of mission.crossings ?? []) square(bridge,"#90a3a6");
  for (const {rect,height,prop} of renderer.cover) {
    if (!prop || prop.hp > 0) square(rect,height > 8 ? "#758093" : "#545f74");
  }
  radar.strokeStyle = "#43536b71";
  radar.lineWidth = .65;
  const interval = fullMap ? (world > WORLD ? 250 : 50) : 24;
  const gridMin = Math.max(-world,Math.min(cx,cz)-80/scale);
  const gridMax = Math.min(world,Math.max(cx,cz)+80/scale);
  for (let i=Math.ceil(gridMin/interval)*interval;i<=gridMax;i+=interval) {
    const x = xAt(i), y = zAt(i);
    radar.beginPath();
    if (x > 4 && x < 156) { radar.moveTo(x,4); radar.lineTo(x,156); }
    if (y > 4 && y < 156) { radar.moveTo(4,y); radar.lineTo(156,y); }
    radar.stroke();
  }
  const mark = (unit,color,size,diamond = false) => {
    const x = xAt(unit.x), y = zAt(unit.z);
    if (!onMap(x,y)) return;
    radar.save();
    radar.translate(x,y);
    radar.fillStyle = color;
    if (diamond) radar.rotate(Math.PI/4);
    radar.fillRect(-size*.5,-size*.5,size,size);
    if (unit === next) {
      radar.strokeStyle = color;
      radar.strokeRect(-size*.83,-size*.83,size*1.66,size*1.66);
    }
    radar.restore();
  };
  for (const e of enemies) if (e.hp > 0 && near(e,player,73)) mark(e,"#ff654e",4);
  for (const ally of players) if (ally.id !== player.id && ally.hp > 0) mark(coopPlayerPose(ally),"#50d7ff",5,true);
  for (const p of supplies) if (!p.used) mark(p,"#75cf9d",2.8);
  for (const t of targets) if (t.hp > 0) mark(t,"#ffcb66",t === next ? 6.3 : 4.5,true);
  if (next === exit) mark(exit,"#75ff9c",7.7,true);
  if (!fullMap) {
    const dx = xAt(next.x)-80, dy = zAt(next.z)-80;
    const max = Math.max(Math.abs(dx),Math.abs(dy));
    if (max > 71) {
      const shrink = 69/max;
      radar.save(); radar.translate(80+dx*shrink,80+dy*shrink);
      radar.rotate(Math.atan2(dx,-dy));
      radar.fillStyle = next === exit ? "#75ff9c" : "#ffcb66";
      radar.beginPath(); radar.moveTo(0,-5.7); radar.lineTo(4.5,4.1); radar.lineTo(-4.5,4.1);
      radar.closePath(); radar.fill(); radar.restore();
    }
  }
  radar.save(); radar.translate(xAt(player.x),zAt(player.z));
  radar.rotate(player.angle);
  radar.fillStyle = "#e6f6ff";
  radar.beginPath(); radar.moveTo(0,-6); radar.lineTo(4.2,4.8); radar.lineTo(0,2.6); radar.lineTo(-4.2,4.8);
  radar.closePath(); radar.fill(); radar.restore();
  radar.restore();
  radar.strokeStyle = "#60758a";
  radar.strokeRect(4,4,152,152);
  radar.fillStyle = "#d9e4f1";
  radar.font = "bold 7px monospace";
  radar.fillText(fullMap ? "SECTOR" : "RADAR",8,13);
  if (mission.city) radar.fillText("N",145,13);
}

function toggleMap() {
  if (state !== "playing") return;
  session.fullMap = !session.fullMap;
  get("radar").classList.toggle("expanded",session.fullMap);
}

function updateHud() {
  const {player, targets, exit, damage, focus, mission} = session;
  const n = targets.filter(t => t.hp <= 0).length;
  const next = nextObjective();
  const meters = Math.round(distance(player,next));
  const zone = session.mission.sectors.find(([,x,z,r]) => Math.hypot(player.x-x,player.z-z) < r);
  get("hud-sector").textContent = zone ? zone[0].toUpperCase() : `SECTOR 0${selected+1}`;
  get("hud-distance").textContent = next === exit ? "" : `Nearest target · ${meters} m`;
  get("hud-goal").textContent = n === targets.length ? `Extraction · ${meters} m` :
    `${session.mission.goal} (${n}/${targets.length})`;
  get("health").textContent = `${Math.ceil(player.hp)}%`;
  get("health-bar").style.width = `${player.hp}%`;
  get("health-bar").style.background = player.hp > 25 ? "" : "#ff5739";
  const pose = coopPlayerPose(player);
  const wading = mission.city && pose.jump.stage !== "air" && session.inHazard(pose.x,pose.z);
  get("mode").textContent = activeCoop && player.hp <= 0 ? "SPECTATING" : player.drowned ? "SUNK" : pose.hover ? "HOVER MODE" :
    wading ? (pose.sinkDepth>CITY_WADING_DEPTH ? "SINKING" : "WADING") :
    pose.sinkDepth>.12 ? "SINKING" : pose.jump.stage === "air" ? "AIRBORNE" : "TRACKS";
  get("speed").textContent = `${Math.round(Math.abs(pose.speed) * 3.6)} km/h`;
  get("ammo").textContent = player.ammo;
  const activeWeapon = WEAPONS[player.weapon];
  get("weapon-info").textContent = activeWeapon.info;
  get("damage").style.opacity = damage;
  get("chill").style.opacity = session.chilled(player) ? .8 : 0;
  const reticle = get("reticle");
  reticle.style.top = `${renderer.reticleY*100}%`;
  reticle.classList.toggle("limited",session.aimLimited);
  reticle.style.borderColor = focus ? "#ff6246" : "";
  get("target-label").textContent = focus ?
    `${focus.profile?.name ?? focus.name ?? "Target"} · ${Math.round(distance(player,focus))} m` : "";
  get("notice").textContent = session.time < session.hintExpires ? session.hint : "";
  weaponButtons.forEach((button, i) => {
    const active = player.weapon === i;
    button.classList.toggle("active", active);
    button.classList.toggle("depleted",player.ammo < WEAPONS[i].cost);
    button.setAttribute("aria-pressed", String(active));
  });
  drawRadar(next);
}

function resetFps() {
  globalThis.ironPerformance?.gap("game");
  fpsStarted = null;
  fpsFrames = 0;
  fpsLabel.textContent = "—";
}

function sampleFps(now) {
  if (fpsStarted === null) {
    fpsStarted = now;
    return;
  }
  fpsFrames++;
  const elapsed = now-fpsStarted;
  if (elapsed < 500) return;
  fpsLabel.textContent = String(Math.round(fpsFrames*1000/elapsed));
  fpsStarted = now;
  fpsFrames = 0;
}

function frame(now) {
  if (state !== "playing") return;
  sampleFps(now);
  const dt = clamp((now - previousTime) / 1000, .001, .035);
  previousTime = now;
  const telemetry = globalThis.ironPerformance;
  const sample = telemetry?.begin("game",now,session.mission.name);
  if (sample) {
    sample.mode = activeCoop ? "coop" : session.mapTest ? "map-test" : "campaign";
    sample.seed = session.mission.generationSeed ?? 0;
    sample.cpu.ai = null;
    sample.cpu.physics = null;
    session.telemetry = sample;
  }
  try {
    const updateStarted = sample ? performance.now() : 0;
    if (activeCoop) updateCoop(now,dt);
    else update(dt);
    if (sample) sample.cpu.update = performance.now()-updateStarted;
    renderScene(sample);
    const hudStarted = sample ? performance.now() : 0;
    updateHud();
    if (sample) sample.cpu.hud = performance.now()-hudStarted;
  } finally {
    if (sample) {
      session.telemetry = null;
      telemetry.finish(sample);
    }
  }
  if (state === "playing") raf = requestAnimationFrame(frame);
}

function chooseWeapon(index) {
  if (state !== "playing") return;
  if (activeCoop) activeCoop.actions.weapon = index;
  else session.chooseWeapon(index);
}

function fireWhenReady() {
  if (activeCoop) {
    activeCoop.actions.firePressed = true;
    return;
  }
  if (session.player.cooldown > 0) return;
  updateAim();
  session.shoot(session.player);
}

function action(code) {
  if (code === "Space") {
    if (activeCoop) activeCoop.actions.jump = true;
    else session.jumpFromTracks();
  }
  if (code === "KeyM") toggleMap();
  if (code === "KeyF") fireWhenReady();
  if (/^Digit[1-6]$/.test(code)) chooseWeapon(Number(code.at(-1))-1);
  if (code === "KeyQ") {
    if (activeCoop) activeCoop.actions.toggleHover = !activeCoop.actions.toggleHover;
    else session.toggleHover();
  }
  if (code === "KeyC") session.cockpit = !session.cockpit;
}

const controls = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "KeyQ", "KeyC", "KeyF", "KeyM", "Space", ...WEAPONS.map((_,i) => `Digit${i+1}`)]);
document.addEventListener("keydown", event => {
  if (event.code === "Escape" && (state === "playing" || state === "paused")) {
    event.preventDefault();
    if (!event.repeat && performance.now() - pointer.unlockedAt > 230) state === "playing" ? pause() : resume();
    return;
  }
  if (state !== "playing" || !controls.has(event.code)) return;
  event.preventDefault();
  keys.add(event.code);
  if (!event.repeat) action(event.code);
});
document.addEventListener("keyup", event => keys.delete(event.code));
function gameLostFocus() {
  if (state !== "playing") return;
  if (activeCoop) clearMatchInput();
  else pause();
}

window.addEventListener("blur",gameLostFocus);
document.addEventListener("visibilitychange",() => {
  if (!document.hidden) return;
  globalThis.ironPerformance?.gap("game");
  gameLostFocus();
});

function releasePointer(event) {
  if (pointer.drag?.id === event.pointerId) pointer.drag = null;
  if (event.pointerType !== "touch") pointer.firing = false;
}

canvas.addEventListener("pointermove", event => {
  if (state !== "playing") return;
  const drag = pointer.drag;
  if (event.pointerType === "touch") {
    if (!drag || drag.id !== event.pointerId) return;
    look(event.clientX - drag.x, event.clientY - drag.y);
    drag.x = event.clientX;
    drag.y = event.clientY;
  } else if (document.pointerLockElement !== canvas) {
    const last = pointer.lastMouse;
    if (last) look(event.clientX - last.x, event.clientY - last.y);
    pointer.lastMouse = {x: event.clientX, y: event.clientY};
  }
});
canvas.addEventListener("pointerleave", () => { pointer.lastMouse = null; });
document.addEventListener("mousemove", event => {
  if (state === "playing" && document.pointerLockElement === canvas) look(event.movementX,event.movementY);
});
canvas.addEventListener("pointerdown", event => {
  if (state !== "playing" || event.pointerType !== "touch" || pointer.drag) return;
  pointer.drag = {id: event.pointerId, x: event.clientX, y: event.clientY};
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener("mousedown", event => {
  if (state !== "playing" || event.button !== 0 || event.sourceCapabilities?.firesTouchEvents) return;
  if (document.pointerLockElement !== canvas && canvas.requestPointerLock) {
    try {
      const request = canvas.requestPointerLock();
      request?.catch(() => {});
    } catch { /* Continue tracking the pointer with the canvas in focus. */ }
  }
  pointer.firing = true;
  fireWhenReady();
});
window.addEventListener("mouseup", () => { pointer.firing = false; });
window.addEventListener("pointerup", releasePointer);
window.addEventListener("pointercancel", releasePointer);
canvas.addEventListener("lostpointercapture", releasePointer);
document.addEventListener("pointerlockchange", () => {
  const locked = document.pointerLockElement === canvas;
  if (!locked && pointer.locked && state === "playing") {
    pointer.unlockedAt = performance.now();
    gameLostFocus();
  }
  pointer.locked = locked;
  pointer.lastMouse = null;
});
canvas.addEventListener("contextmenu", event => event.preventDefault());
canvas.tabIndex = -1;
for (const button of document.querySelectorAll("[data-key]")) {
  const code = button.dataset.key;
  button.addEventListener("pointerdown", event => {
    if (state !== "playing") return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    keys.add(code);
    action(code);
  });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"]) {
    button.addEventListener(type, () => keys.delete(code));
  }
}
weaponButtons.forEach((button, i) => button.addEventListener("click", () => chooseWeapon(i)));
audioButtons.forEach(button => button.addEventListener("click", () => {
  muted = !muted;
  save("iron-surge-muted", muted);
  sound.setMute(muted);
  updateAudio();
  sound.unlock();
}));
musicButtons.forEach(button => button.addEventListener("click",() => {
  musicOff = !musicOff;
  save("iron-surge-music-off",musicOff);
  sound.setMusic(musicOff);
  updateAudio();
  sound.unlock();
}));
document.addEventListener("pointerdown",() => {
  if (state === "menu") sound.unlock();
});
get("radar").addEventListener("click",toggleMap);
get("launch").addEventListener("click", () => startMission(selected));
get("pause").addEventListener("click", pause);
get("dialog-action").addEventListener("click", () => afterDialog());
get("menu").addEventListener("click", showMenu);
updateMenu();
updateAudio();
