"use strict";

const get = id => document.getElementById(id);
const canvas = get("scene");
const fpsLabel = get("fps");
const radar = get("radar").getContext("2d");
const radarToggle = get("radar-toggle");
const gameRoot = get("game");
const hudLayer = gameRoot.querySelector(".hud");
const hud = {
  aim:get("hud-aim"), warning:get("hud-warning"), warningIcon:get("hud-warning-icon"), warningText:get("hud-warning-text"),
  target:get("target-label"), reticle:get("reticle"), notice:get("notice"), sector:get("hud-sector"),
  goal:get("hud-goal"), distance:get("hud-distance"), taskIcon:get("hud-task-icon"),
  vehicle:get("hud-vehicle"), health:get("health"), healthBar:get("health-bar"), mode:get("mode"),
  condition:get("hud-condition"), speed:get("speed"), ammo:get("ammo"), weapon:get("weapon-info"),
  weaponState:get("weapon-state"), damage:get("damage"), chill:get("chill")
};
const hudText = new Map(), hudValues = {};
radar.setTransform(2,0,0,2,0,0);
const weaponButtons = WEAPONS.map(({name,info,color},index) => {
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.weapon = index;
  button.title = info;
  button.setAttribute("aria-label",`${index+1}. ${name}. ${info}`);
  button.style.setProperty("--weapon-color",`rgb(${color.map(value => Math.round(value*255)).join(",")})`);
  const label = name.split(" ",1)[0];
  button.innerHTML = `<kbd>${index+1}</kbd><span class="weapon-label">${label}</span><span class="weapon-short">${label.slice(0,4)}</span>`;
  get("weapon-bank").append(button);
  return button;
});
const audioButtons = [...document.querySelectorAll(".audio")];
const musicButtons = [...document.querySelectorAll(".music")];
const soundtrackSelectors = [...document.querySelectorAll(".soundtrack")];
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

let graphicsLevel = recall("iron-surge-graphics","auto");

function bindRenderSettings() {
  const graphics = get("render-graphics");
  if (graphics) {
    graphics.value = graphicsLevel;
    graphics.addEventListener("change",() => {
      graphicsLevel = graphics.value;
      save("iron-surge-graphics",graphicsLevel);
      if (state==="paused" && renderer instanceof Renderer) renderScene();
    });
  }
  const preset = get("render-preset"), custom = get("render-custom");
  const resolution = get("render-resolution"), shadows = get("render-shadows");
  const reflections = get("render-reflections"), bloom = get("render-bloom");
  const colorGrade = get("render-color-grade"), toneMapping = get("render-tone-mapping");
  const ambientOcclusion = get("render-ambient-occlusion"), volumetric = get("render-volumetric");
  const filter = get("render-filter"), forest = get("render-forest"), grass = get("render-grass");
  const viewDistance = get("render-view-distance"), lod = get("render-lod");
  const shadowReach = get("render-shadow-reach"), localLights = get("render-local-lights");
  const particles = get("render-particles"), floodHaze = get("render-flood-haze");
  const textureSize = get("render-texture-size"), terrainDetail = get("render-terrain-detail"), waterDetail = get("render-water-detail");
  const environmentLighting = get("render-environment-lighting"), aa = get("render-aa");
  const authoredBaseColor = get("render-authored-base-color");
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
    authoredBaseColor.checked = quality.authoredBaseColor;
    hdrScene.checked = quality.hdrScene;
    toneMapping.disabled = !quality.hdrScene;
    toneMapping.value = quality.toneMapping;
    environmentMap.checked = quality.environmentMap;
    forest.value = String(quality.forestScale);
    grass.value = String(quality.grassDensity);
    viewDistance.value = String(quality.viewDistanceScale);
    lod.value = String(quality.lodScale);
    particles.value = String(quality.particleDensity);
    floodHaze.checked = quality.floodHaze;
    bloom.value = String(quality.bloomStrength);
    colorGrade.value = quality.colorGrade;
    ambientOcclusion.value = quality.ambientOcclusion;
    volumetric.checked = quality.volumetricLight;
    aa.checked = quality.antiAliasing;
  };
  const update = () => {
    const quality = savePlayerRenderQuality({preset:preset.value,resolutionScale:Number(resolution.value),
      shadowScale:Number(shadows.value),reflectionScale:Number(reflections.value),
      bloomStrength:Number(bloom.value),colorGrade:colorGrade.value,toneMapping:toneMapping.value,
      ambientOcclusion:ambientOcclusion.value,volumetricLight:volumetric.checked,
      shadowReach:Number(shadowReach.value),localLights:Number(localLights.value),
      antiAliasing:aa.checked,environmentLighting:environmentLighting.checked,hdrScene:hdrScene.checked,environmentMap:environmentMap.checked,
      authoredBaseColor:authoredBaseColor.checked,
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
    particles,floodHaze,textureSize,terrainDetail,waterDetail,environmentLighting,authoredBaseColor,hdrScene,environmentMap,bloom,colorGrade,toneMapping,ambientOcclusion,volumetric,aa]) {
    control.addEventListener("change",update);
  }
  display(getPlayerRenderQuality());
}

bindRenderSettings();

const savedMissions = recall("iron-surge-completed", []);
const completed = new Set(Array.isArray(savedMissions) ? savedMissions.filter(i => Number.isInteger(i) && missions[i]) : []);
let muted = recall("iron-surge-muted",false) === true;
let musicOff = recall("iron-surge-music-off",false) === true;
const sound = new GameAudio(muted,musicOff,recall("iron-surge-soundtrack","adaptive"));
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
let lastRadarDraw = -Infinity;
const hudSettings = bindHudSettings();

function bindHudSettings() {
  const scale = get("hud-scale"), opacity = get("hud-opacity"), contrast = get("hud-high-contrast");
  const motion = get("hud-motion"), effects = get("hud-screen-effects");
  const media = window.matchMedia?.("(prefers-reduced-motion: reduce)");
  const key = "iron-surge-hud";
  const stored = recall(key,{});
  const settings = {
    scale:[.9,1,1.15,1.3].includes(stored.scale) ? stored.scale : 1,
    opacity:[.8,.9,1].includes(stored.opacity) ? stored.opacity : .9,
    highContrast:stored.highContrast === true,
    motion:["system","reduce","full"].includes(stored.motion) ? stored.motion : "system",
    screenEffects:stored.screenEffects !== false
  };
  function apply() {
    const reduced = settings.motion === "reduce" || settings.motion === "system" && media?.matches === true;
    const motionChanged = reduced !== settings.reduced;
    settings.reduced = reduced;
    gameRoot.style.setProperty("--hud-scale",settings.scale);
    gameRoot.style.setProperty("--hud-opacity",settings.opacity);
    gameRoot.dataset.hudHighContrast = String(settings.highContrast);
    gameRoot.dataset.hudReducedMotion = String(settings.reduced);
    if (state === "paused") {
      updateHud(performance.now());
      if (motionChanged) renderScene();
    }
  }
  scale.value = String(settings.scale);
  opacity.value = String(settings.opacity);
  contrast.checked = settings.highContrast;
  motion.value = settings.motion;
  effects.checked = settings.screenEffects;
  const change = () => {
    const highContrast = contrast.checked;
    if (highContrast !== settings.highContrast) lastRadarDraw = -Infinity;
    Object.assign(settings,{scale:Number(scale.value),opacity:Number(opacity.value),highContrast,
      motion:motion.value,screenEffects:effects.checked});
    const {reduced,...preferences} = settings;
    save(key,preferences);
    apply();
  };
  for (const control of [scale,opacity,contrast,motion,effects]) control.addEventListener("change",change);
  media?.addEventListener?.("change",() => {
    if (settings.motion !== "system") return;
    apply();
  });
  apply();
  return settings;
}

function setHudText(node,value) {
  if (hudText.get(node) === value) return;
  hudText.set(node,value);
  node.textContent = value;
}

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
  sound.registerCue(effect,source);
  sound.effect(effect,source,source ? soundBlocked(source) : false);
}

function updateVehicleAudio() {
  if (muted || sound.ctx?.state !== "running" || session.time < (session.nextEngineAudio ?? 0)) return;
  session.nextEngineAudio = session.time+.075;
  const {player,enemies} = session;
  const nearEnemies = enemies.filter(unit => unit.hp > 0 && near(unit,player,65))
    .sort((a,b) => distance(a,player)-distance(b,player)).slice(0,2);
  const danger = nearEnemies[0] ? clamp(1-distance(nearEnemies[0],player)/54,0,1) : 0;
  const elapsed = session.time-(session.lastAudioUpdate ?? session.time-.075);
  session.lastAudioUpdate = session.time;
  sound.situation(clamp(elapsed,0,.5),danger,player.hp,session.targets.every(t=>t.hp<=0));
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
  for (const select of soundtrackSelectors) select.value = sound.soundtrack;
}

const landscapeChoice = get("landscape");
for (const [id,b] of Object.entries(landscapes)) {
  const option = document.createElement("option");
  option.value = id;
  option.textContent = b.label;
  landscapeChoice.append(option);
}
const savedLandscape = recall("iron-surge-landscape","sector");
landscapeChoice.value = savedLandscape==="original" || landscapeFor(savedLandscape) ? savedLandscape : "sector";
landscapeChoice.onchange = ()=>{
  save("iron-surge-landscape",landscapeChoice.value);
  updateMenu();
};
const sectorBiome = index=>landscapeChoice.value==="sector" ? sectorLandscapes[index] : landscapeChoice.value;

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
    button.querySelector(".terrain").textContent = landscapeFor(sectorBiome(i))?.label ?? missions[i].terrain;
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

function startMission(index,frontOrder = null) {
  const mission = frontOrder ? frontMission(frontOrder) : landscapeMission(missions[index],sectorBiome(index));
  coopRoom?.close();
  if (prepareMission(index,null,{mission,frontOrder})) beginMission();
  else {
    get("launcher").hidden = true;
    get("game").hidden = false;
    openDialog("error", "GRAPHICS ERROR", "Graphics unavailable", "This browser could not initialize the graphics mode required to run the game.", "TRY AGAIN", () => startMission(index,frontOrder));
  }
}

function prepareMission(index,room,{mission = missions[index],mapTest = false,frontOrder = null} = {}) {
  if (!mapTest) selected = index;
  cancelAnimationFrame(raf);
  resetInput();
  const demolition = !room && typeof DestructionEngine!=="undefined";
  if (demolition) mission = {...mission,gaps:[],breakableBridges:!mission.city && !mission.lava};
  session = new MissionSimulation(index,{mission,playerCount:room?.members.length ?? 1,
    onEffect:room ? presentCoopEffect : presentEffect});
  if (frontOrder) applyOrder(session,frontOrder);
  session.mapTest = mapTest;
  get("menu").textContent = mapTest ? "BACK TO EDITOR" : "BACK TO MENU";
  Object.assign(session, {
    cameraAngle: 0, cameraPitch: .256, cameraLift: 0, fullMap: false, lookAngle: 0, lookPitch: .256, cockpit: false,
    wrecks: new Wreckage(), particles: new ParticleSystem(mission), mesh: new Mesh(), effects: new Mesh(), focus: null,
    weatherCarry:0, weatherRandom:mission.weather ? randomFrom((mission.generationSeed ?? index)^0x7261696e) : null
  });
  lastRadarDraw = -Infinity;
  showRadarMode(false);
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
    session.battlefield = new LivingBattlefield(renderer,session.particles,session.wrecks,Boolean(room));
    if (!room && !mapTest && typeof LivingWorld!=="undefined" && renderer.setEnvironment) {
      session.world = new LivingWorld(session.battlefield,session.player,{audio:sound});
    }
    if (!room && !mapTest && typeof TacticalAI!=="undefined") session.tactics = new TacticalAI(session);
    if (session.tactics && typeof WingCommand!=="undefined") session.wing = new WingCommand(session);
    renderer.operationScale = 1;
    renderer.filmStock = 0;
    gameRoot.classList.toggle("reel",false);
    if (session.wing) {
      session.operation = new FieldOperation(session);
      session.reel = new ActionReel();
    }
    get("wing-status").hidden = !session.wing;
    if (!room && typeof CombatPhysics!=="undefined") {
      session.physics = new CombatPhysics(session,session.particles,session.wrecks,renderer.surface);
      if (demolition) session.destruction = new DestructionEngine(session,renderer,session.particles,session.wrecks);
    }
    if (session.destruction && typeof BattlefieldEvolution!=="undefined") new BattlefieldEvolution(session.destruction);
    if (frontOrder) {
      if (session.evolution) Frontline.restore(session);
      get("menu").textContent = "WITHDRAW TO MAP";
    }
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

function movePauseSettings(kind,paused) {
  const panel = get(`pause-${kind}-settings`);
  const fields = get(`${kind}-settings-fields`);
  const container = paused ? panel : get(`launcher-${kind}-settings`);
  if (fields.parentElement !== container) {
    container.append(fields);
    if (paused) panel.open = false;
  }
  panel.hidden = !paused;
}

function setPauseSettings(paused) {
  movePauseSettings("render",paused);
  movePauseSettings("hud",paused);
  get("pause-render-fallback").hidden = !(renderer instanceof CanvasRenderer);
}

function beginMission() {
  get("launcher").hidden = true;
  get("game").hidden = false;
  setPauseSettings(false);
  get("overlay").hidden = true;
  hudLayer.inert = false;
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
  const strategic = session?.frontOrder != null;
  if (strategic) {
    if (state !== "error") Frontline.finish(session,false);
    session.frontOrder = null;
  }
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
  setPauseSettings(false);
  get("overlay").hidden = true;
  get("launcher").hidden = false;
  updateMenu();
  if (strategic) return Frontline.open();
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
  setPauseSettings(kind === "paused");
  get("pause-soundtrack").hidden = kind !== "paused";
  get("overlay").hidden = false;
  hudLayer.inert = true;
  get("dialog-action").focus();
}

function pause() {
  if (state !== "playing") return;
  if (session.reel?.active) {
    session.reel.active = false;
    gameRoot.classList.toggle("reel",false);
    updateCamera(1);
  }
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
  setPauseSettings(false);
  lastRadarDraw = -Infinity;
  get("overlay").hidden = true;
  hudLayer.inert = false;
  canvas.focus();
  raf = requestAnimationFrame(frame);
}

function endMission(success) {
  if (session.frontOrder) {
    Frontline.finish(session,success);
    if (success) play("success");
    openDialog(success ? "success" : "failure","STRATEGIC CAMPAIGN",
      success ? "Sector secured" : "Vehicle lost",Frontline.report(),"SECTOR MAP",showMenu);
    get("menu").textContent = "SECTOR MAP";
    return;
  }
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

function cockpitView() {
  return session.cockpit && !(cameraPlayer().sinkDepth>.12) && (!activeCoop || session.player.hp > 0);
}

function look(dx, dy) {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;
  session.lookAngle = angleDelta(session.lookAngle + dx * .0032, 0);
  session.lookPitch = clamp(session.lookPitch + dy * .0026, -.82, .86);
}

function updateCamera(dt) {
  const response = session.physics && !renderer.reduceMotion ? 1-Math.exp(-dt*14) : Math.min(1, dt * 21);
  session.cameraAngle += angleDelta(session.lookAngle, session.cameraAngle) * response;
  session.cameraPitch = lerp(session.cameraPitch, session.lookPitch, response);
  const player = cameraPlayer(), cockpit = cockpitView();
  const lift = player.groundY+jumpChassis(player)-Math.min(.58,player.sinkDepth ?? 0);
  session.cameraLift = lerp(session.cameraLift,lift,Math.min(1,dt*13));
  renderer.camera(player, session.cameraAngle, cockpit, session.cameraPitch - (cockpit ? .155 : 0),
    (x,y,z) => session.blocked(x,z,.28,y), cockpit ? lift+.66 : session.cameraLift);
  session.physics?.camera(renderer,player,cockpit);
  sound.listener(renderer.eye,renderer.front,renderer.up);
}

function updateAim(apply = true) {
  const player = apply ? session.player : cameraPlayer();
  const ray = renderer.aimRay();
  const origin = renderer.eye;
  const hit = session.traceShot(origin,ray,145);
  session.focus = hit?.unit ?? hit?.prop ?? null;
  session.focusType = hit?.structure ? "objective" : hit?.unit ? "hostile" : "cover";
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
    if (!activeCoop && !renderer.reduceMotion && CINEMA.finisher &&
        near(unit,session.player,36) && session.time >= (session.nextFinisher ?? 0)) {
      session.finisherAt = session.time;
      session.nextFinisher = session.time+4;
    }
    session.wrecks.burst(unit,session.time,entityLod(unit,renderer.eye,23,65),point,renderer.surface);
    session.physics?.destroy(unit);
    delete unit.vehicleMeshes;
  } else if (type === "sceneryWreck") session.wrecks.burstScenery(...args);
  else session.particles[type](...args);
}

function updateGroundMarks() {
  const {particles,players,enemies} = session;
  for (const player of players) particles.trackPrints(player);
  const camera = cameraPlayer();
  for (const enemy of enemies) if (near(enemy,camera,56)) particles.trackPrints(enemy);
}

function updateParticles(dt) {
  const {particles,mission} = session;
  const rate = session.world ? 0 : weatherParticleRate(mission.weather);
  if (rate) {
    session.weatherCarry += dt*rate;
    const count = Math.floor(session.weatherCarry);
    if (count) {
      session.weatherCarry -= count;
      spawnWeather(particles,mission.weather,renderer,count,session.weatherRandom,true);
    }
  }
  particles.update(dt);
}

function update(dt) {
  const result = session.step(dt, [readPlayerInput()], () => {
    updateCamera(dt);
    updateAim();
  });
  if (!session.player.drowned) {
    if (!result) {
      session.wing?.update(dt);
      session.operation?.update(dt);
    }
    session.physics?.update(dt);
    session.destruction?.update(dt);
    session.wrecks.update(dt,renderer.surface,session.particles,renderer.solidIndex);
    updateGroundMarks();
    updateParticles(dt);
    session.reel?.record(session);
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
  updateGroundMarks();
  updateParticles(dt);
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
      if (session.physics) session.physics.draw(mesh,ally,time,true,followed && !cockpit ? 0 : 1);
      else drawTank(mesh,ally,time,true,followed && !cockpit ? 0 : 1,undefined,renderer.surface);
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
      if (session.physics) session.physics.draw(mesh,enemy,time,false,selectedLod);
      else drawTank(mesh,enemy,time,false,selectedLod,undefined,renderer.surface);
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
  session.battlefield.draw(mesh);
  drawOperation(mesh,session.operation,time,renderer.surface);
  if (session.wing) drawWing(mesh,session.wing.units,session.wing.effects,time,renderer.surface);
  session.physics?.drawWorld(mesh);
  session.destruction?.draw(mesh);
  if (targets.every(t => t.hp <= 0)) drawExit(mesh, exit, time);
  for (const pack of supplies) {
    if (pack.used || !near(pack,player,130)) continue;
    if (supplyVisible(pack,views)) {
      drawSupplyCrate(mesh,pack,time,near(pack,player,31));
    } else viewRejected++;
  }
  drawActiveProjectiles(effects,shots,session.beams,time);
  for (const unit of enemies) {
    if (!unit.warning || unit.hp <= 0) continue;
    const {base,muzzle} = enemyFiringPose(unit,time), bearing = gunDirection(unit);
    const hit = session.traceShot(base,bearing,unit.profile.range,true);
    const end = hit?.point ?? base.map((v,i) => v+bearing[i]*unit.profile.range);
    if (dot(sub(end,muzzle),bearing) > 0) {
      const width = hudSettings.reduced ? .035 : .022+.017*Math.sin(time*28)**2;
      drawBeam(effects,muzzle,end,[1,.15,.28],width);
    }
  }
  for (const unit of [...players,...enemies]) {
    if (unit.hp <= 0 || !session.chilled(unit) || !near(unit,player,85)) continue;
    const floor = tankRideHeight(unit,time);
    for (let i=0;i<4;i++) {
      const phase = i*TAU/4+(hudSettings.reduced ? 0 : time*1.8);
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
  renderer.reduceMotion = hudSettings.reduced || !hudSettings.screenEffects;
  if (typeof GraphicsPipeline!=="undefined" && renderer instanceof Renderer) {
    const pipeline = renderer.graphics ??= new GraphicsPipeline(renderer);
    const preset = renderer.quality.preset;
    const level = graphicsLevel==="auto" ? (preset==="custom" ? "low" : preset) : graphicsLevel;
    if (level!==pipeline.level || pipeline.reduced!==renderer.reduceMotion) {
      pipeline.reduced = renderer.reduceMotion;
      pipeline.configure(level,pipeline.reduced ? {taa:0,chroma:0,dof:0} : null);
    }
  }
  renderer.render(mesh, effects, time, particles.live, player,false);
  if (sample) sample.cpu.renderer = performance.now()-submitStarted;
}

const HUD_BEARINGS = ["↑","↗","→","↘","↓","↙","←","↖"];
const RADAR_INTERVAL = 100;
const RADAR_LEVELS = [.92,.62,.34];
const RADAR_TINT = {
  normal:{terrain:"#232c33", edge:"#6d808d", hostile:"#ff716b", friendly:"#71ddf2", objective:"#ffd174", supply:"#81d69b", self:"#eaf1f8"},
  contrast:{terrain:"#151a1e", edge:"#eaf1f8", hostile:"#ffaca7", friendly:"#a9f5ff", objective:"#fff2a1", supply:"#b8ffbd", self:"#ffffff"}
};

function hudBearing(x,z) {
  if (x == null || z == null || x*x+z*z < 1e-6) return "!";
  const octant = Math.round(angleDelta(Math.atan2(x,z),session.cameraAngle)/(TAU/8));
  return HUD_BEARINGS[(octant+8)%8];
}

function updateHudNavigation(now) {
  lastRadarDraw = now;
  const {targets,exit,enemies,mission} = session;
  const player = cameraPlayer();
  let next = exit, closest = Infinity, remaining = 0;
  for (const target of targets) {
    if (target.hp <= 0) continue;
    remaining++;
    const d = (target.x-player.x)**2+(target.z-player.z)**2;
    if (d >= closest) continue;
    next = target;
    closest = d;
  }
  const extracting = next === exit;
  const meters = Math.round(extracting ? distance(player,exit) : Math.sqrt(closest));
  const zone = mission.sectors.find(([,x,z,r]) => (player.x-x)**2+(player.z-z)**2 < r*r);
  setHudText(hud.sector,zone ? zone[0].toUpperCase() : `SECTOR 0${selected+1}`);
  setHudText(hud.taskIcon,extracting ? "Ⅱ" : "◆");
  setHudText(hud.goal,extracting ? "Extraction" : `${mission.goal} · ${targets.length-remaining}/${targets.length}`);
  setHudText(hud.distance,extracting ? `${meters} m` : `Nearest target · ${meters} m`);
  let threat = null, threatRange = 73**2;
  for (const enemy of enemies) {
    if (!enemy.warning || enemy.hp <= 0) continue;
    const d = (enemy.x-player.x)**2+(enemy.z-player.z)**2;
    if (d >= threatRange) continue;
    threat = enemy;
    threatRange = d;
  }
  session.hudThreat = threat;
  drawRadar(next,player);
}

function drawRadar(next,player) {
  const {players,enemies,targets,mission,supplies,exit,fullMap} = session;
  const tint = hudSettings.highContrast ? RADAR_TINT.contrast : RADAR_TINT.normal;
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
  radar.fillStyle = "#0e151b";
  radar.fillRect(0,0,160,160);
  radar.save();
  radar.beginPath(); radar.rect(4,4,152,152); radar.clip();
  square([0,0,world*2,world*2],tint.terrain);
  if (mission.city) radar.drawImage(cityRadarImage(mission.city,world),xAt(-world),zAt(world),world*2*scale,world*2*scale);
  for (const [x,z,rx,rz,lift] of mission.relief) {
    const px=xAt(x),py=zAt(z),w=rx*scale,h=rz*scale;
    if (px+w<4 || px-w>156 || py+h<4 || py-h>156) continue;
    radar.fillStyle = lift > 0 ? "#b8b0a515" : "#02071053";
    for (const level of RADAR_LEVELS) {
      radar.beginPath(); radar.ellipse(px,py,w*level,h*level,0,0,TAU); radar.fill();
    }
  }
  if (mission.hazard) {
    const [a,b] = mission.hazard;
    square([0,(a+b)*.5,world*2,b-a],mission.lava ? "#68372a" : "#27475c");
    const left = Math.max(4,xAt(-world)), right = Math.min(156,xAt(world));
    const top = Math.max(4,zAt(b)), bottom = Math.min(156,zAt(a));
    if (left < right && top < bottom) {
      radar.save();
      radar.beginPath(); radar.rect(left,top,right-left,bottom-top); radar.clip();
      radar.beginPath();
      for (let x=left-(bottom-top);x<right;x+=7) {
        radar.moveTo(x,bottom); radar.lineTo(x+bottom-top,top);
      }
      radar.strokeStyle = "#ffa65c80";
      radar.lineWidth = .7;
      radar.stroke();
      radar.restore();
    }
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
  // Markers are outlined for contrast over map tiles and keep distinct silhouettes in grayscale.
  const mark = (unit,type) => {
    const x = xAt(unit.x), y = zAt(unit.z);
    if (!onMap(x,y)) return;
    radar.beginPath();
    if (type === "hostile") {
      radar.moveTo(x,y-4); radar.lineTo(x+4,y+3); radar.lineTo(x-4,y+3);
    } else if (type === "friendly") {
      radar.moveTo(x-4.5,y+3); radar.lineTo(x,y-3.5); radar.lineTo(x+4.5,y+3);
      radar.lineTo(x,y+.4);
    } else if (type === "supply") {
      radar.rect(x-1,y-3.5,2,7); radar.rect(x-3.5,y-1,7,2);
    } else if (unit === exit) {
      radar.rect(x-4,y-4,2.4,8); radar.rect(x+1.6,y-4,2.4,8);
    } else {
      const r = unit === next ? 5.3 : 3.9;
      radar.moveTo(x,y-r); radar.lineTo(x+r,y); radar.lineTo(x,y+r); radar.lineTo(x-r,y);
    }
    radar.closePath();
    radar.strokeStyle = "#070b0e";
    radar.lineWidth = 2.4;
    radar.stroke();
    radar.fillStyle = tint[type];
    radar.fill();
    if (unit === next || unit === session.hudThreat) {
      radar.strokeStyle = tint[type];
      radar.lineWidth = 1.15;
      radar.strokeRect(x-7,y-7,14,14);
    }
  };
  for (const e of enemies) if (e.hp > 0 && near(e,player,73)) mark(e,"hostile");
  for (const ally of players) if (ally.id !== player.id && ally.hp > 0) mark(coopPlayerPose(ally),"friendly");
  for (const p of supplies) if (!p.used) mark(p,"supply");
  for (const t of targets) if (t.hp > 0) mark(t,"objective");
  if (next === exit) mark(exit,"objective");
  if (!fullMap) {
    const dx = xAt(next.x)-80, dy = zAt(next.z)-80;
    const max = Math.max(Math.abs(dx),Math.abs(dy));
    if (max > 71) {
      const shrink = 69/max;
      radar.save(); radar.translate(80+dx*shrink,80+dy*shrink);
      radar.rotate(Math.atan2(dx,-dy));
      radar.strokeStyle = "#070b0e";
      radar.lineWidth = 2.6;
      radar.beginPath(); radar.moveTo(-5,3); radar.lineTo(0,-5); radar.lineTo(5,3);
      radar.stroke();
      radar.strokeStyle = tint.objective;
      radar.lineWidth = 1.6;
      radar.stroke(); radar.restore();
    }
  }
  radar.save(); radar.translate(xAt(player.x),zAt(player.z));
  radar.rotate(player.angle);
  radar.fillStyle = tint.self;
  radar.beginPath(); radar.moveTo(0,-6); radar.lineTo(4.2,4.8); radar.lineTo(0,2.6); radar.lineTo(-4.2,4.8);
  radar.closePath(); radar.fill(); radar.restore();
  radar.restore();
  radar.strokeStyle = tint.edge;
  radar.lineWidth = 1;
  radar.strokeRect(4,4,152,152);
  radar.fillStyle = tint.self;
  radar.font = "bold 7px monospace";
  radar.fillText(fullMap ? "SECTOR" : "RADAR",8,13);
  if (mission.city) radar.fillText("N",145,13);
}

function showRadarMode(expanded) {
  radarToggle.classList.toggle("expanded",expanded);
  radarToggle.setAttribute("aria-pressed",String(expanded));
}

function toggleMap() {
  if (state !== "playing") return;
  session.fullMap = !session.fullMap;
  showRadarMode(session.fullMap);
  updateHudNavigation(performance.now());
}

function updateHud(now) {
  if (session.wing) {
    const w = session.wing;
    const wait = key=>Math.ceil(Math.max(0,w.ready[key]-session.time)) || "READY";
    get("wing-status").textContent = "WING "+w.units.filter(u=>u.hp>0).length+"  /  "+w.mode.toUpperCase()+
      "\n[Z] FOLLOW   [X] HOLD   [V] ATTACK\n[B] ARC "+wait("arc")+"   [N] SALVO "+wait("salvo")+
      "\n"+session.operation.objective()+
      (session.operation.pulse ? "\n⚠ WARDEN  /  MOVE OUT" : "")+
      "\n[R] REPLAY  [G] "+["FIELD","COPPER","SILVER"][renderer.filmStock]+
      "  [J] "+(session.reel.adaptive ? "AUTO " : "FIXED ")+Math.round(renderer.operationScale*100)+"%";
  }
  const {player,damage,mission,focus,focusType,time} = session;
  if (now-lastRadarDraw >= RADAR_INTERVAL) updateHudNavigation(now);
  const pose = coopPlayerPose(player);
  const lost = player.hp <= 0, spectating = activeCoop && lost;
  const chilled = !lost && session.chilled(player);
  const critical = player.hp <= 25;
  const hp = Math.ceil(player.hp);
  if (hudValues.hp !== hp) {
    hudValues.hp = hp;
    setHudText(hud.health,`${hp}%`);
    hud.healthBar.style.transform = `scaleX(${hp/100})`;
  }
  if (hudValues.critical !== critical) {
    hudValues.critical = critical;
    hud.vehicle.classList.toggle("critical",critical);
  }
  const inLiquid = !lost && !pose.hover && (mission.city || mission.lava) && pose.jump.stage !== "air" && session.inHazard(pose.x,pose.z);
  const wading = inLiquid && mission.city;
  const mode = spectating ? "SPECTATING" : player.drowned ? "SUNK" : lost ? "DISABLED" : pose.hover ? "HOVER" :
    wading ? (pose.sinkDepth>CITY_WADING_DEPTH ? "SINKING" : "WADING") :
    pose.sinkDepth>.12 ? "SINKING" : pose.jump.stage === "air" ? "AIRBORNE" : "TRACKS";
  setHudText(hud.mode,mode);
  const speed = lost ? -1 : Math.round(Math.abs(pose.speed)*3.6);
  if (hudValues.speed !== speed) {
    hudValues.speed = speed;
    setHudText(hud.speed,speed < 0 ? "—" : `${speed} km/h`);
  }
  const condition = lost ? "✕ VEHICLE LOST" : inLiquid && mission.lava ? "⚠ LAVA · SWITCH TO HOVER" :
    mode === "SINKING" ? "⚠ WATER HAZARD" :
    critical && chilled ? "⚠ CRITICAL · SLOWED" : critical ? "⚠ CRITICAL" : chilled ? "❄ CHILLED · SLOWED" : "";
  setHudText(hud.condition,condition);
  if (hud.condition.hidden === Boolean(condition)) hud.condition.hidden = !condition;

  const {ammo,weapon,cooldown} = player;
  const activeWeapon = WEAPONS[weapon];
  if (hudValues.weapon !== weapon || hudValues.ammo !== ammo || hudValues.lost !== lost) {
    const previousWeapon = hudValues.weapon, previousAmmo = hudValues.ammo, previousLost = hudValues.lost;
    hudValues.weapon = weapon;
    hudValues.ammo = ammo;
    hudValues.lost = lost;
    setHudText(hud.weapon,activeWeapon.name);
    setHudText(hud.ammo,ammo);
    for (let i=0;i<weaponButtons.length;i++) {
      const button = weaponButtons[i], active = weapon === i, cost = WEAPONS[i].cost;
      if (previousWeapon === undefined || active !== (previousWeapon === i)) {
        button.classList.toggle("active",active);
        button.setAttribute("aria-pressed",String(active));
      }
      if (previousAmmo === undefined || (ammo < cost) !== (previousAmmo < cost)) button.classList.toggle("depleted",ammo < cost);
      if (previousLost !== lost) button.disabled = lost;
    }
  }
  setHudText(hud.weaponState,lost ? "OFFLINE" : ammo < activeWeapon.cost ? "NO CHARGES" :
    cooldown > 0 ? "LOADING" : activeWeapon.cost ? "READY" : "NO COST");

  const aim = renderer.reticleY;
  if (hudValues.aim !== aim) {
    hudValues.aim = aim;
    hud.aim.style.top = `${aim*100}%`;
  }
  if (hud.reticle.hidden !== lost) hud.reticle.hidden = lost;
  const aimState = lost ? "" : session.aimLimited ? "limited" : focus ? focusType : "";
  if (hudValues.aimState !== aimState) {
    hudValues.aimState = aimState;
    hud.reticle.className = aimState;
    hud.target.className = aimState;
  }
  const targetRange = aimState && focus ? Math.round(distance(player,focus)) : 0;
  if (hudValues.focus !== focus || hudValues.targetRange !== targetRange || hudValues.targetState !== aimState) {
    hudValues.focus = focus;
    hudValues.targetRange = targetRange;
    hudValues.targetState = aimState;
    const label = aimState === "limited" ? "GUN DEPRESSION LIMIT" : aimState ?
      `${aimState.toUpperCase()}${focus.profile?.name || focus.name ? ` · ${focus.profile?.name ?? focus.name}` : ""} · ${targetRange} m` : "";
    setHudText(hud.target,label);
    if (hud.target.hidden === Boolean(label)) hud.target.hidden = !label;
  }

  const threat = session.hudThreat;
  const hit = time-(player.hitAt ?? -Infinity) < .75 || damage > 0;
  const windingUp = threat?.warning && threat.hp > 0;
  const warning = hit && !spectating ? "HIT TAKEN" : windingUp ? "HOSTILE CHARGING" : "";
  if (hud.warning.hidden === Boolean(warning)) hud.warning.hidden = !warning;
  setHudText(hud.warningText,warning);
  if (warning === "HIT TAKEN") setHudText(hud.warningIcon,hudBearing(player.hitFromX,player.hitFromZ));
  else if (windingUp) {
    const observer = spectating ? cameraPlayer() : pose;
    setHudText(hud.warningIcon,hudBearing(threat.x-observer.x,threat.z-observer.z));
  }
  setHudText(hud.notice,time < session.hintExpires ? session.hint : "");
  const flash = hudSettings.screenEffects && !hudSettings.reduced ? Math.round(damage*24)/24 : 0;
  const frost = hudSettings.screenEffects && chilled ? hudSettings.reduced ? .4 : .8 : 0;
  if (hudValues.flash !== flash) {
    hudValues.flash = flash;
    hud.damage.style.opacity = String(flash);
  }
  if (hudValues.frost !== frost) {
    hudValues.frost = frost;
    hud.chill.style.opacity = String(frost);
  }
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
  if (session.reel?.active) {
    const reel = session.reel;
    reel.draw(renderer,session,clamp((now-previousTime)/1000,0,.1));
    previousTime = now;
    get("wing-status").textContent = "REPLAY   "+(reel.cursor-reel.frames[0].time).toFixed(1)+" s   "+
      ["CHASE","ORBIT","SIDE"][reel.camera]+"   "+reel.speed+"×   [C] CAMERA  [T] SPEED  [G] GRADE  [SPACE] PAUSE  [R] EXIT";
    raf = requestAnimationFrame(frame);
    return;
  }
  if (session.reel) {
    session.reel.sample(now-previousTime);
    renderer.operationScale = session.reel.scale;
  }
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
    else update(dt*finisherSpeed(session.time-(session.finisherAt ?? -1)));
    if (sample) sample.cpu.update = performance.now()-updateStarted;
    renderScene(sample);
    const hudStarted = sample ? performance.now() : 0;
    updateHud(now);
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
  if (session?.reel?.active) return;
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
  if (state==="playing" && session.wing && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey) {
    const reel = session.reel;
    if (event.code==="KeyG") renderer.filmStock = (renderer.filmStock+1)%3;
    if (event.code==="KeyJ") {
      reel.adaptive = !reel.adaptive;
      reel.scale = 1;
    }
    if (event.code==="KeyR") {
      if (reel.active) reel.active = false;
      else if (!reel.start()) return;
      resetInput();
      gameRoot.classList.toggle("reel",reel.active);
      renderer.graphics?.reset();
      sound.setScene(reel.active ? "paused" : "playing");
      if (!reel.active) updateCamera(1);
      return;
    }
    if (reel.active) {
      event.preventDefault();
      if (event.code==="Space") reel.paused = !reel.paused;
      if (event.code==="KeyC") reel.camera = (reel.camera+1)%3;
      if (event.code==="KeyT") reel.speed = reel.speed===1 ? .25 : reel.speed*2;
      return;
    }
    const command = {KeyZ:"follow",KeyX:"hold",KeyV:"attack"}[event.code];
    if (command) session.wing.order(command);
    if (event.code==="KeyB") session.wing.fire("arc");
    if (event.code==="KeyN") session.wing.fire("salvo");
  }
  if (state !== "playing" || session.reel?.active || !controls.has(event.code)) return;
  if (event.code === "Space" && event.target?.closest?.("button:not([data-key]), a[href]")) return;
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
soundtrackSelectors.forEach(select => select.addEventListener("change",() => {
  sound.setSoundtrack(select.value);
  save("iron-surge-soundtrack",sound.soundtrack);
  updateAudio();
  sound.unlock();
}));
document.addEventListener("pointerdown",() => {
  if (state === "menu") sound.unlock();
});
radarToggle.addEventListener("click",toggleMap);
gameRoot.addEventListener("click",event => {
  // Pointer-operated HUD buttons must not capture the driver's next Space press.
  if (state === "playing" && event.detail > 0 && event.target.closest(".hud button")) canvas.focus();
});
get("launch").addEventListener("click", () => startMission(selected));
get("pause").addEventListener("click", pause);
get("dialog-action").addEventListener("click", () => afterDialog());
get("menu").addEventListener("click", showMenu);
updateMenu();
updateAudio();
