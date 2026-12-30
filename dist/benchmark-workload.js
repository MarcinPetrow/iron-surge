"use strict";

const ENGINE_BENCHMARK_SCENARIOS = ["BEN-010","BEN-013","BEN-014","BEN-015","BEN-016","BEN-018","VIS-REF"];
const ENGINE_BENCHMARK_SEED = 91273;

const VISUAL_REFERENCE_TICK = 60;
const VISUAL_SHADOW_MOTION_TICKS = 180;
const VISUAL_SHADOW_PATH = {start:[-31,-14],end:[23,-22]};
const VISUAL_FIREFIGHT_TICKS = 180;
const VISUAL_FIREFIGHT_DETONATIONS = [12,16,19];
const VISUAL_ARSENAL_SHOTS = {3:0,15:2,21:1,24:3,31:4,43:5,83:0,96:2,114:3,156:5};
const VISUAL_REFERENCE_VEHICLE_MODES = ["tracked","hover"];
const VISUAL_REFERENCE_CAMERAS = {
  gameplay:[[-8,6,-36],[-8,1.8,12]],
  vehicle:[[-17,4,-28],[-8,1.4,-22]],
  "shadow-motion":[[-14,4.2,-23],[-8,1,-14]],
  materials:[[-8,6.45,-20.3],[-8,2.55,-12]],
  "material-library":[[-8,6.45,-20.3],[-8,2.55,-12]],
  wide:[[-47,30,-44],[5,1,7]],
  forest:[[-47,8,-27],[-33,3,14]],
  industrial:[[6,9,-35],[26,5,12]],
  "floodgate-kit":[[6,9,-35],[26,5,12]],
  night:[[-8,7,-39],[15,2,11]],
  combat:[[-16,6,-32],[1,2,-7]],
  blast:[[-16,6,-32],[8,2,-6]],
  "blast-close":[[2,4.6,-14],[10,2,-5]],
  firefight:[[-9,7.8,-39],[3,2,-5]],
  "firefight-side":[[-17,4.8,-23],[-1,1.9,-11]],
  arsenal:[[-17,5.6,-25],[1,2.1,-10]]
};
const VISUAL_MATERIAL_SWATCHES = [
  ["painted-armor","Painted armor",MATERIAL.armor,[.30,.34,.38]],
  ["steel","Plated steel",MATERIAL.platedSteel,[.40,.42,.44]],
  ["rubber","Rubber",MATERIAL.rubber,[.13,.13,.13]],
  ["concrete","Concrete",MATERIAL.concrete,[.43,.42,.40]],
  ["soil","Soil",MATERIAL.earth,[.34,.27,.20]],
  ["asphalt","Asphalt",MATERIAL.asphalt,[.25,.26,.27]]
];
const VISUAL_LIBRARY_SWATCHES = [
  ["oxidized-steel","Oxidized steel",MATERIAL.oxidizedSteel,[.32,.30,.28]],
  ["ceramic","Ceramic armor",MATERIAL.ceramicArmor,[.34,.33,.31]],
  ["polymer","Industrial polymer",MATERIAL.industrialPolymer,[.28,.32,.32]],
  ["damaged-concrete","Damaged concrete",MATERIAL.damagedConcrete,[.43,.42,.40]],
  ["gravel","Gravel",MATERIAL.stone,[.36,.32,.28]],
  ["optics","Tinted optics",MATERIAL.optics,[.18,.27,.31]]
];
const visualMaterialSwatches = camera => camera==="materials" ? VISUAL_MATERIAL_SWATCHES :
  camera==="material-library" ? VISUAL_LIBRARY_SWATCHES : null;
const VISUAL_REFERENCE_ENVIRONMENTS = {
  clear:{profile:"clear"}, overcast:{profile:"overcast"}, sunset:{profile:"sunset"}, night:{profile:"night"},
  fog:{profile:"overcast",weather:"mist"}, rain:{profile:"overcast",weather:"rain"},
  dust:{profile:"clear",weather:"dust"}
};

function isVisualFirefightCamera(camera) {
  return camera==="firefight" || camera==="firefight-side" || camera==="arsenal";
}

function visualReferenceMap(environment = "clear",exposure = 0,pointLight = false,reflectionProbe = false,firefight = false,kit = false) {
  const {profile,weather} = VISUAL_REFERENCE_ENVIRONMENTS[environment];
  const place = (id,kind,x,z,props = {}) => ({id,kind,x,z,...props});
  const prop = (id,model,x,z,width,height,depth,finish) => place(id,"scenery",x,z,{model,width,height,depth,...finish});
  const route = (id,kind,x,z,width,depth) => place(id,kind,x,z,{width,depth});
  return {
    schemaVersion:MAP_SCHEMA_VERSION,generatorVersion:MAP_GENERATOR_VERSION,mapId:"visual-reference",
    title:"Southern Floodgates · reference scene",seed:ENGINE_BENCHMARK_SEED,radius:WORLD,profile:1,
    template:null,hazard:{type:"water",south:9,north:25},
    lighting:{profile,exposure}, ...(weather ? {weather:{profile:weather}} : {}),
    objects:[
      place("player","start",-8,-22),
      ...(reflectionProbe ? [place("service-probe","probe",-6,-21,{width:11,depth:12,height:7})] : []),
      ...(pointLight ? [place("service-light","light",-11,-21,{height:3.5,tone:"warm",strength:3})] : []),
      ...(firefight ? [
        place("blast-west","enemy",-6,-10,{model:"gunner"}),
        place("blast-center","enemy",3,-7,{model:"guard"}),
        place("blast-east","enemy",12,-8,{model:"raider"}),
        place("ion-cover","enemy",-14,0,{model:"ion"}),
        place("gunner-cover","enemy",20,-4,{model:"gunner"})
      ] : [place("opponent","enemy",10,-5,{model:"gunner"})]),
      place("floodgate-control","target",32,-3,{model:1,core:false}),
      place("supplies","supply",-1,-16),
      place("exit","exit",14,44),
      route("approach","road",-8,-21,9,58),
      route("crossing","crossing",-8,17,9,16),
      route("north-approach","road",-8,34,9,18),
      route("service-road","road",9,-11,48,7),
      route("gate-access","road",18,-1,6,20),
      route("gate-platform","island",22,12,22,10),
      ...(kit ? [
        prop("gate","floodgate",22,13,16,6,6,{variant:"weathered"}),
        prop("workshop","control-station",32,-14,13,8,11,{material:"coated"}),
        prop("power","power-unit",25,1,7,4,5,{material:"oxidized"}),
        prop("pump","pump-skid",14,3,7,3.8,5,{variant:"damaged"}),
        prop("barrier","flood-barrier",32,7,10,2.4,2,{variant:"weathered"}),
        place("gate-marking","decal",18,-3,{model:"warning",width:4,depth:3}),
        place("spillway-bank","terrain",32,8,{model:"gravel",width:25,depth:22,strength:.8,blend:.7})
      ] : [
        prop("gate","dam",22,13,16,6,6),
        prop("workshop","hangar",32,-14,13,8,11),
        prop("power","transformer",25,1,5,4,4)
      ]),
      prop("container","container",15,-19,7,3,4),
      prop("bank-rock","basalt",-28,-2,5,3,4),
      place("wooded-bank","relief",-31,-10,{width:36,depth:36,height:2}),
      place("southern-sector","sector",0,-9,{title:"Southern Floodgates",radius:40})
    ]
  };
}

function stageReferenceFirefight(sim,tick,arsenal) {
  const {player,enemies} = sim;
  const [west,,,ion,gunner] = enemies;
  const aimAndShoot = (shooter,target,enemy) => {
    if (shooter.hp<=0 || target.hp<=0) return;
    const dx = target.x-shooter.x, dz = target.z-shooter.z;
    shooter.aim = Math.atan2(dx,dz);
    const height = gunPivot(target,sim.time)[1]-gunPivot(shooter,sim.time)[1];
    shooter.elevation = aimElevation(height,Math.hypot(dx,dz),WEAPONS[shooter.weapon]);
    sim.shoot(shooter,enemy);
  };
  sim.time = tick/60;
  const detonation = VISUAL_FIREFIGHT_DETONATIONS.indexOf(tick);
  if (detonation>=0) sim.damageUnit(enemies[detonation],enemies[detonation].hp,false);
  if (arsenal) {
    const weapon = VISUAL_ARSENAL_SHOTS[tick];
    if (weapon!==undefined) {
      player.weapon = weapon;
      const target = tick<12 ? west : weapon===1 || weapon===3 || weapon===4 ? gunner : ion;
      aimAndShoot(player,target,false);
    }
  } else if (tick%18===3) {
    player.weapon = Math.floor(tick/18)%2;
    aimAndShoot(player,tick<12 ? west : tick%36===3 ? ion : gunner,false);
  }
  if (tick%87===8) aimAndShoot(gunner,player,true);
  if (tick%165===21) aimAndShoot(ion,player,true);
  sim.updateShots(1/60);
}

function createMaterialChart(ground,materialSwatches) {
  const mesh = new Mesh();
  const swatches = materialSwatches.map(([id,name,material,color],i) => {
    const x = -8+(i%3-1)*2.12;
    const y = ground+(i<3 ? 2.67 : .57);
    const z = i<3 ? -11.70 : -12.15;
    mesh.block(x,y,z,1.76,1.35,1.34,color,0,1,material);
    return {id,name,material,baseColor:color,front:[x,y+.675,z-.67],top:[x,y+1.35,z]};
  });
  const frameColor = [.18,.20,.21];
  for (const x of [-11.03,-4.97]) mesh.block(x,ground,-11.3,.16,3.8,.22,frameColor,0,1,MATERIAL.metal);
  for (const y of [.48,2.58]) mesh.block(-8,ground+y,-11.42,6.2,.09,.55,frameColor,0,1,MATERIAL.metal);
  return {mesh,swatches};
}

function createVisualReferenceBenchmark(renderer,options) {
  const camera = options.referenceCamera ?? "wide";
  const environment = options.referenceEnvironment ?? (camera==="night" ? "night" : "clear");
  const hover = options.referenceVehicleMode==="hover";
  const blastView = camera==="blast" || camera==="blast-close";
  const swatches = visualMaterialSwatches(camera);
  const firefight = isVisualFirefightCamera(camera);
  const shadowMotion = camera==="shadow-motion";
  const {start:casterStart,end:casterEnd} = VISUAL_SHADOW_PATH;
  const [eye,target] = VISUAL_REFERENCE_CAMERAS[camera];
  const [width,height] = options.drawingSize ?? [renderer.canvas.clientWidth,renderer.canvas.clientHeight];
  const front = normalized(sub(target,eye));
  const right = normalized(cross([0,1,0],front));
  const up = cross(front,right);
  const zoom = [CAMERA_ZOOM/Math.max(width/height,.65),CAMERA_ZOOM];
  const started = performance.now();
  const kit = camera==="floodgate-kit";
  const definition = visualReferenceMap(environment,options.referenceExposure,options.referencePointLight,options.referenceProbe,firefight,kit);
  const index = definition.profile;
  const mission = missionFromMapDefinition(definition);
  const adapterMs = performance.now()-started;
  const mesh = new Mesh(), effects = new Mesh();
  let sim, particles, wrecks, materialChart, destructibleHealth, cameraBase = eye;
  const weatherRate = weatherParticleRate(mission.weather);
  const weatherView = {eye,front,right,up,zoom};
  let weatherRandom;

  function resetActors() {
    const onEffect = blastView || firefight ? (type,...args) => {
      if (type==="wreck") wrecks.burst(args[0],sim.time,1,args[1],renderer.surface);
      else if (type==="sceneryWreck") wrecks.burstScenery(args[0]);
      else if (type==="explosion" || type==="muzzle" || type==="impact" || type==="weaponImpact" ||
        type==="add" || type==="grenadeTrail") particles[type](...args);
    } : undefined;
    sim = new MissionSimulation(index,{mission,onEffect});
    sim.player.hover = hover;
    sim.setTerrain(renderer);
    particles = new ParticleSystem(mission,FX_LIMIT,randomFrom(definition.seed));
    particles.floor = renderer.surface;
    if (blastView || firefight) wrecks = new Wreckage(randomFrom(definition.seed+1));
    if (weatherRate) weatherRandom = randomFrom(definition.seed^0x7261696e);
  }

  function seedWeather() {
    if (!weatherRate) return;
    weatherView.eye = cameraBase;
    spawnWeather(particles,mission.weather,weatherView,Math.round(weatherRate*1.35),weatherRandom);
  }

  function load() {
    const start = performance.now();
    const terrain = makeTerrain(mission,index);
    const generated = performance.now();
    renderer.prepare(mission,index,terrain);
    const prepared = performance.now();
    resetActors();
    burstTick = -1;
    if (firefight) destructibleHealth = renderer.destructibles.map(({hp}) => hp);
    if (shadowMotion) {
      const ground = renderer.surface.heightAt(-8,-14);
      cameraBase = [eye[0],eye[1]+ground,eye[2]];
      const bearing = Math.atan2(casterEnd[0]-casterStart[0],casterEnd[1]-casterStart[1]);
      Object.assign(sim.player,{angle:bearing,aim:bearing});
    }
    if (swatches) {
      const ground = renderer.surface.heightAt(-8,-12);
      materialChart = createMaterialChart(ground,swatches);
      cameraBase = [eye[0],eye[1]+ground,eye[2]];
    }
    if (camera==="combat") {
      const {x,z,groundY} = sim.enemies[0];
      particles.impact([x,groundY+1,z-1.6],[0,0,-1],"armor",[0,0,1],[1,.75,.34],false);
      particles.muzzle([-8,sim.player.groundY+2,-17],[0,0,1],WEAPONS[0].color,false,false,"shot");
      particles.update(1/60);
    }
    if (blastView && !options.burstPreview) advanceBurst(13);
    seedWeather();
    return {terrain,scene:mission.name,terrainMs:generated-start,prepareMs:prepared-generated,
      terrainStagingBytes:renderer.terrainStagingBytes ?? renderer.staticCount*VERTEX_SIZE*4,
      staticChunks:terrain.chunks.length,staticTriangles:renderer.staticCount/3,
      buildings:definition.objects.filter(({model}) => model==="dam" || model==="hangar" || model==="floodgate" || model==="control-station").length};
  }

  // The benchmark freezes at frame 13. The live effects viewer can rewind
  // the same seeded actors independently of terrain generation.
  let burstTick = -1, burstWeapon, revision, flight;
  function previewHit(weapon,point) {
    particles.impact(point,[0,0,-1],"armor",[0,0,1],weapon.color,!weapon.gravity,weapon.effect);
    particles.weaponImpact(weapon,point,[0,0,-1],weapon.color,"armor");
  }
  function advanceBurst(tick,weapon) {
    const preview = options.burstPreview;
    if (burstTick<0 || tick<burstTick || burstWeapon!==weapon || revision!==preview?.revision) {
      revision = preview?.revision;
      flight = null;
      if (burstTick>=0) resetActors();
      burstTick = 0;
      burstWeapon = weapon;
      const enemy = sim.enemies[0];
      if (!weapon) sim.damageUnit(enemy,enemy.hp,false);
      else {
        const point = [enemy.x,enemy.groundY+1.25,enemy.z-1.6];
        if (preview?.flight) {
          const velocity = [12,weapon.gravity*.375,-3];
          const origin = point.map((v,i) => v-(i===1 ? 0 : velocity[i]*.75));
          flight = {origin,point,velocity};
          particles.muzzle(origin,normalized(velocity),weapon.color,false,false,weapon.effect);
        } else previewHit(weapon,point);
      }
    }
    while (burstTick<tick) {
      if (flight && burstTick===45) previewHit(weapon,flight.point);
      wrecks.update(1/60,renderer.surface,particles,renderer.solidIndex);
      particles.update(1/60);
      burstTick++;
    }
    if (flight) {
      sim.shots.length = 0;
      if (tick<45) {
        const t = tick/60, {origin,velocity} = flight;
        const motion = velocity.slice();
        motion[1] -= t*weapon.gravity;
        const [x,y,z] = origin.map((v,i) => v+t*(velocity[i]+motion[i])*.5);
        const speed = Math.hypot(...velocity);
        sim.shots.push({x,y,z,motion,bearing:normalized(motion),weapon,color:weapon.color,velocity:speed,traveled:t*speed});
      }
    }
  }

  function frameAt(index = 0) {
    const start = performance.now();
    const preview = blastView && options.burstPreview;
    if (preview) advanceBurst(index,preview.weapon);
    const tick = preview ? index : shadowMotion ? index%VISUAL_SHADOW_MOTION_TICKS :
      firefight ? index%VISUAL_FIREFIGHT_TICKS : VISUAL_REFERENCE_TICK;
    const time = tick/60;
    if (firefight) {
      if (index>0 && tick===0) {
        renderer.destructibles.forEach((prop,i) => { prop.hp = destructibleHealth[i]; });
        resetActors();
        seedWeather();
      }
      stageReferenceFirefight(sim,tick,camera==="arsenal");
      wrecks.update(1/60,renderer.surface,particles,renderer.solidIndex);
      const drops = Math.floor((tick+1)*weatherRate/60)-Math.floor(tick*weatherRate/60);
      if (drops) {
        spawnWeather(particles,mission.weather,weatherView,drops,weatherRandom,true);
      }
      particles.update(1/60);
    }
    if (shadowMotion) {
      const caster = sim.player;
      const progress = tick/(VISUAL_SHADOW_MOTION_TICKS-1);
      caster.x = lerp(casterStart[0],casterEnd[0],progress);
      caster.z = lerp(casterStart[1],casterEnd[1],progress);
      caster.track = Math.hypot(caster.x-casterStart[0],caster.z-casterStart[1]);
      caster.groundY = renderer.surface.heightAt(caster.x,caster.z);
    }
    const simulated = performance.now();
    const shift = options.referenceShadowSweep ? 2.4*Math.sin(index*TAU/120) : 0;
    const viewEye = shift ? cameraBase.map((coordinate,axis) => coordinate+right[axis]*shift) : cameraBase;
    Object.assign(renderer,{eye:viewEye,front,right,up,zoom});
    mesh.clear();
    effects.clear();
    if (!materialChart) drawTank(mesh,sim.player,time,true,0,undefined,renderer.surface);
    let vehicles = materialChart ? 0 : sim.players.length;
    for (const enemy of sim.enemies) {
      if (enemy.hp<=0) continue;
      drawTank(mesh,enemy,time,false,0,undefined,renderer.surface);
      vehicles++;
    }
    for (const objective of sim.targets) drawTarget(mesh,objective,time,0);
    for (const supply of sim.supplies) drawSupplyCrate(mesh,supply,time,true);
    // Swatches use the scene shader and stay out of the caster batch so each row gets the same light.
    if (materialChart) effects.append(materialChart.mesh.vertices);
    const dynamicBytes = (mesh.length+effects.length)*4;
    renderer.drawDestructibles(mesh);
    if (wrecks) wrecks.draw(mesh,renderer.surface,sim.player);
    drawActiveProjectiles(effects,sim.shots,sim.beams,time);
    const assembled = performance.now();
    renderer.render(mesh,effects,time,particles.live,materialChart || shadowMotion ? null : sim.player,false);
    const ended = performance.now();
    return {simulationMs:firefight ? simulated-start : 0,assembleMs:assembled-simulated,renderMs:ended-assembled,cpuMs:ended-start,
      forestBytes:renderer.forestBytes,particles:particles.live.length,forestTiles:renderer.forestField.tiles.size,
      vehicles,models:vehicles+sim.targets.length+sim.supplies.length,
      dynamicBytes,destructionMs:0,wreckPhysicsMs:0,wreckDrawMs:0,wreckParts:wrecks?.parts.length ?? 0,
      ...(shadowMotion ? {shadowMotion:{tick,casterX:sim.player.x,casterZ:sim.player.z}} : {}),
      ...(firefight ? {combat:{tick,kills:sim.kills,shots:sim.shots.length,beams:sim.beams.length,
        weapon:WEAPONS[sim.player.weapon].effect,liveParticles:particles.live.length}} : {})};
  }

  function materialSamples() {
    return materialChart.swatches.map(({front,top,...swatch}) => ({
      ...swatch,front:renderer.project(front),top:renderer.project(top)
    }));
  }

  return {repeat:false,adapterMs,load,frameAt,materialSamples:swatches ? materialSamples : undefined};
}

function createCampaignReplayBenchmark(renderer,replay) {
  const {mission:index,inputs} = replay;
  const mission = missions[index], dt = 1/60;
  const input = {}, commands = [input], mesh = new Mesh(), effects = new Mesh();
  let sim, particles, wrecks;
  function load() {
    const start = performance.now();
    const terrain = makeTerrain(mission,index);
    const generated = performance.now();
    renderer.prepare(mission,index,terrain);
    const prepared = performance.now();
    particles = new ParticleSystem(mission,FX_LIMIT,randomFrom(ENGINE_BENCHMARK_SEED));
    particles.floor = renderer.surface;
    wrecks = new Wreckage(randomFrom(ENGINE_BENCHMARK_SEED+1));
    sim = new MissionSimulation(index,{onEffect(type,...args) {
      if (type === "sound") return;
      if (type === "wreck") {
        const [unit,point] = args;
        wrecks.burst(unit,sim.time,entityLod(unit,renderer.eye,23,65),point,renderer.surface);
        delete unit.vehicleMeshes;
      } else if (type === "sceneryWreck") wrecks.burstScenery(...args);
      else particles[type](...args);
    }});
    sim.setTerrain(renderer);
    return {scene:mission.name,terrainMs:generated-start,prepareMs:prepared-generated,
      terrainStagingBytes:renderer.terrainStagingBytes ?? renderer.staticCount*VERTEX_SIZE*4,
      staticChunks:terrain.chunks.length,staticTriangles:renderer.staticCount/3,buildings:0};
  }
  const shadow = (unit,friendly) => {
    if (sim.inHazard(unit.x,unit.z)) return;
    const base = mapMaterial(mission,unit.x,unit.z) === "pavement" ? colorScale(mission.wall,.77) : mission.ground;
    const color = base.map((value,i) => value*(mission.ambient[i]+mission.sunlight[i]*renderer.sun[1]));
    const [w,,l] = unit.vehicle?.scale ?? [1,1,friendly ? 1 : .57];
    drawShadow(effects,unit.x-renderer.sun[0]*1.15,unit.z-renderer.sun[2]*1.15,2.2*w,4.45*l,
      unit.angle,color,renderer.surface);
  };

  function frameAt(index) {
    const start = performance.now();
    applyCampaignReplayInput(inputs[index],input);
    sim.step(dt,commands);
    const simulated = performance.now();
    const {player,time,terrain,enemies,targets,supplies,exit,shots,beams} = sim;
    renderer.camera(player,0,false,.256,null,player.groundY);
    if (!player.drowned) {
      wrecks.update(dt,terrain.surface,particles,terrain.solidIndex);
      particles.trackPrints(player);
      for (const enemy of enemies) if (near(enemy,player,56)) particles.trackPrints(enemy);
      particles.update(dt);
    }
    mesh.clear();
    effects.clear();
    if (!renderer.hasShadows) {
      shadow(player,true);
      for (const enemy of enemies) if (enemy.hp>0 && near(enemy,player,90)) shadow(enemy,false);
    }
    const views = renderer.modelVisibility(player);
    drawTank(mesh,player,time,true,0,undefined,terrain.surface);
    let vehicles = 1, props = 0;
    for (const enemy of enemies) {
      if (enemy.hp<=0 || !near(enemy,player,150) || !tankVisible(enemy,time,views)) continue;
      drawTank(mesh,enemy,time,false,entityLod(enemy,renderer.eye,23,65),undefined,terrain.surface);
      vehicles++;
    }
    for (const target of targets) {
      if (!near(target,player,220) || !targetVisible(target,views)) continue;
      drawTarget(mesh,target,time,entityLod(target,renderer.eye,30,88));
      props++;
    }
    for (const pack of supplies) {
      if (pack.used || !near(pack,player,130) || !supplyVisible(pack,views)) continue;
      drawSupplyCrate(mesh,pack,time,near(pack,player,31));
      props++;
    }
    if (targets.every(target => target.hp<=0)) drawExit(mesh,exit,time);
    renderer.drawDestructibles(mesh);
    wrecks.draw(mesh,terrain.surface,player);
    drawActiveProjectiles(effects,shots,beams,time);
    const assembled = performance.now();
    renderer.render(mesh,effects,time,particles.live,player,false);
    const ended = performance.now();
    return {simulationMs:simulated-start,assembleMs:assembled-simulated,renderMs:ended-assembled,cpuMs:ended-start,
      vehicles,models:vehicles+props,replayResult:sim.result,liveParticles:particles.live.length,wreckParts:wrecks.parts.length};
  }
  return {repeat:false,adapterMs:0,load,frameAt,replayState:() => campaignReplayState(sim)};
}

function createEngineBenchmark(renderer,options) {
  const {scenario,samples,cameraSweep,reflectionTurn,streamingSweep,streamingWater,streamingPace = 1.25,missionIndex} = options;
  if (options.campaignReplay) return createCampaignReplayBenchmark(renderer,options.campaignReplay);
  if (scenario==="VIS-REF") return createVisualReferenceBenchmark(renderer,options);
  const dense = scenario==="BEN-013";
  const repeat = scenario==="BEN-018";
  const destruction = scenario==="BEN-015";
  const campaign = scenario==="BEN-016" || destruction || repeat;
  const buildings = [];
  if (dense) for (let row=0;row<100;row++) for (let column=0;column<100;column++) {
    const x=(column-50)*25+7, z=(row-50)*25+7;
    buildings.push([7+(row*23+column*17)%19,[[x,z],[x+10,z],[x+10,z+12],[x,z+12]]]);
  }
  const roads = dense ? Array.from({length:101},(_,i) => [(i-50)*25,-1250,(i-50)*25,1250,6]) :
    streamingWater ? [[-90,-11,15,-11,5],[-45,-80,-45,60,7],[56,-11,120,-11,5]] : [];
  const bridges = streamingWater ? [[14,-11,57,-11,6]] : [];
  const streams = streamingWater ? [[-180,-50,-115,65,8]] : [];
  const water = reflectionTurn ? [[0,[[-70,30],[20,30],[20,100],[-70,100]]]] :
    streamingWater ? [[0,[[15,-500],[57,-500],[57,250],[340,250],[340,450],[15,450]]]] : [];
  const city = {release:CITY_RELEASE,orientation:CITY_NORTH_UP,center:[17,51],roads,
    buildings,bridges,streams,water,
    elevation:{size:2,samples:[0,0,0,0]}};
  const started = performance.now();
  const imported = campaign ? null : missionFromMapDefinition(cityMapDefinition(city,2000,"Baseline"));
  const adapterMs = performance.now()-started;
  const mesh = new Mesh(), effects = new Mesh();
  let mission, index, sim, particles, wrecks, bursts;
  function load(pass) {
    index = repeat ? pass%2 : (missionIndex ?? Number(destruction));
    mission = campaign ? missions[index] : imported;
    const start = performance.now();
    const terrain = makeTerrain(mission,index);
    const generated = performance.now();
    renderer.prepare(mission,index,terrain);
    const prepared = performance.now();
    const onEffect = destruction ? (type,...args) => {
      if (type==="wreck") wrecks.burst(args[0],sim.time,1,args[1],renderer.surface);
      else if (type==="sceneryWreck") wrecks.burstScenery(args[0]);
      else if (type==="explosion") particles.explosion(...args);
    } : undefined;
    sim = new MissionSimulation(index,{mission,onEffect});
    sim.setTerrain(renderer);
    particles = new ParticleSystem(mission,FX_LIMIT,randomFrom(ENGINE_BENCHMARK_SEED));
    particles.floor = renderer.surface;
    if (destruction) {
      wrecks = new Wreckage(randomFrom(ENGINE_BENCHMARK_SEED+1));
      const closest = list => [...list].sort((a,b) => distance(a,sim.player)-distance(b,sim.player)).slice(0,3);
      const props = closest(terrain.destructibles);
      const enemies = closest(sim.enemies);
      bursts = props.flatMap((prop,i) => [() => sim.damageScenery(prop,prop.hp),
        () => sim.damageUnit(enemies[i],enemies[i].hp,false)]);
    }
    return {terrain,scene:mission.name,terrainMs:generated-start,prepareMs:prepared-generated,
      terrainStagingBytes:renderer.terrainStagingBytes ?? renderer.staticCount*VERTEX_SIZE*4,
      staticChunks:terrain.chunks.length,staticTriangles:renderer.staticCount/3,buildings:mission.city?.buildings.length ?? 0};
  }
  function frameAt(i) {
    const start = performance.now();
    const tank = sim.player;
    if (campaign) sim.step(1/60);
    else {
      tank.x = dense ? 0 : scenario==="BEN-014" ? -30+i*streamingPace : -30;
      tank.z = dense ? 0 : -20;
      if (streamingSweep) {
        const leg = i%80;
        if (leg<24) tank.x = -30+leg*1.25;
        else if (leg<40) {
          tank.x = -1.25;
          tank.z = -20+(leg-23)*1.25;
        } else if (leg<56) {
          tank.x = -1.25;
          tank.z = -(leg-39)*1.25;
        } else {
          tank.x = 690+(leg-56)*1.25;
          tank.z = -730;
        }
      }
      tank.groundY = renderer.surface.heightAt(tank.x,tank.z);
    }
    const simulated = performance.now();
    let destructionMs = 0, wreckPhysicsMs = 0, wreckDrawMs = 0;
    if (wrecks) {
      const firstBurst = 66, spacing = 12;
      const tick = i-firstBurst;
      if (tick>=0 && tick%spacing===0 && bursts[tick/spacing]) {
        const started = performance.now();
        bursts[tick/spacing]();
        destructionMs = performance.now()-started;
      }
      const started = performance.now();
      wrecks.update(1/60,renderer.surface,particles,renderer.solidIndex);
      wreckPhysicsMs = performance.now()-started;
    }
    const foes = campaign ? sim.enemies.filter(enemy => enemy.hp>0 && near(enemy,tank,150)) : [];
    if (campaign) {
      particles.trackPrints(tank);
      for (const enemy of foes) if (near(enemy,tank,56)) particles.trackPrints(enemy);
      if (i%10===0) particles.add("thickSmoke",[tank.x+6,tank.groundY+1,tank.z+10],[0,.8,0],.9,3,[.15,.15,.15]);
      particles.update(1/60);
    }
    const time = i/60;
    const yaw = cameraSweep ? .24+i*TAU/samples : reflectionTurn && i%10>=5 ? .24+Math.PI : .24;
    const streamingYaw = i%80<24 || i%80>=56 ? Math.PI/2 : i%80<40 ? 0 : Math.PI;
    renderer.camera(tank,streamingSweep ? streamingYaw : yaw,cameraSweep || reflectionTurn,.256);
    const views = cameraSweep ? renderer.modelVisibility?.(tank) : null;
    mesh.clear();
    effects.clear();
    drawTank(mesh,tank,time,true,0,undefined,renderer.surface);
    let vehicles = 1, models = 1;
    for (const enemy of foes) {
      if (views && !tankVisible(enemy,time,views)) continue;
      drawTank(mesh,enemy,time,false,1,undefined,renderer.surface);
      vehicles++;
      models++;
    }
    if (cameraSweep) {
      for (const target of sim.targets) {
        if (!near(target,tank,220) || (views && !targetVisible(target,views))) continue;
        drawTarget(mesh,target,time,1);
        models++;
      }
      for (const pack of sim.supplies) {
        if (pack.used || !near(pack,tank,130) || (views && !supplyVisible(pack,views))) continue;
        drawSupplyCrate(mesh,pack,time,near(pack,tank,31));
        models++;
      }
    }
    const dynamicBytes = mesh.length*4;
    renderer.drawDestructibles(mesh);
    if (wrecks) {
      const started = performance.now();
      wrecks.draw(mesh,renderer.surface,tank);
      wreckDrawMs = performance.now()-started;
    }
    const assembled = performance.now();
    renderer.render(mesh,effects,time,particles.live,tank,false);
    const ended = performance.now();
    return {simulationMs:simulated-start,assembleMs:assembled-simulated,
      renderMs:ended-assembled,cpuMs:ended-start,forestBytes:renderer.forestBytes,particles:particles.live.length,
      forestTiles:renderer.forestField.tiles.size,vehicles,models,dynamicBytes,
      destructionMs,wreckPhysicsMs,wreckDrawMs,wreckParts:wrecks?.parts.length ?? 0};
  }
  return {repeat,adapterMs,load,frameAt};
}
