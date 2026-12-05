"use strict";

const ENGINE_BENCHMARK_SCENARIOS = ["BEN-010","BEN-013","BEN-014","BEN-015","BEN-016","BEN-018","VIS-REF"];
const ENGINE_BENCHMARK_SEED = 91273;

const VISUAL_REFERENCE_TICK = 60;
const VISUAL_FIREFIGHT_TICKS = 180;
const VISUAL_FIREFIGHT_DETONATIONS = [12,16,19];
const VISUAL_ARSENAL_SHOTS = {3:0,15:2,21:1,24:3,31:4,43:5,83:0,96:2,114:3,156:5};
const VISUAL_REFERENCE_VEHICLE_MODES = ["tracked","hover"];
const VISUAL_REFERENCE_CAMERAS = {
  gameplay:[[-8,6,-36],[-8,1.8,12]],
  vehicle:[[-17,4,-28],[-8,1.4,-22]],
  wide:[[-47,30,-44],[5,1,7]],
  forest:[[-47,8,-27],[-33,3,14]],
  industrial:[[6,9,-35],[26,5,12]],
  night:[[-8,7,-39],[15,2,11]],
  combat:[[-16,6,-32],[1,2,-7]],
  blast:[[-16,6,-32],[8,2,-6]],
  "blast-close":[[2,4.6,-14],[10,2,-5]],
  firefight:[[-9,7.8,-39],[3,2,-5]],
  "firefight-side":[[-17,4.8,-23],[-1,1.9,-11]],
  arsenal:[[-17,5.6,-25],[1,2.1,-10]]
};
const VISUAL_REFERENCE_ENVIRONMENTS = {
  ...MAP_LIGHTING_PRESETS,
  fog:{sky:["#657177","#a1acac"],fog:[.58,.63,.64],mist:[.013,.028,13],
    sun:[-.57,.66,.48],sunlight:[.58,.58,.54],ambient:[.47,.50,.53]},
  rain:{sky:["#424b56","#717e82"],fog:[.36,.42,.46],mist:[.009,.011,21],
    sun:[-.57,.66,.48],sunlight:[.37,.41,.47],ambient:[.37,.43,.48]}
};

function isVisualFirefightCamera(camera) {
  return camera==="firefight" || camera==="firefight-side" || camera==="arsenal";
}

function visualReferenceMap(environment = "clear",exposure = 0,pointLight = false,reflectionProbe = false,firefight = false) {
  const profile = Object.hasOwn(MAP_LIGHTING_PRESETS,environment) ? environment : "default";
  const place = (id,kind,x,z,props = {}) => ({id,kind,x,z,...props});
  const prop = (id,model,x,z,width,height,depth) => place(id,"scenery",x,z,{model,width,height,depth});
  const route = (id,kind,x,z,width,depth) => place(id,kind,x,z,{width,depth});
  return {
    schemaVersion:MAP_SCHEMA_VERSION,generatorVersion:MAP_GENERATOR_VERSION,mapId:"visual-reference",
    title:"Southern Floodgates · reference scene",seed:ENGINE_BENCHMARK_SEED,radius:WORLD,profile:1,
    template:null,hazard:{type:"water",south:9,north:25},
    ...(profile !== "default" || exposure !== 0 ? {lighting:{profile,exposure}} : {}),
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
      prop("gate","dam",22,13,16,6,6),
      prop("workshop","hangar",32,-14,13,8,11),
      prop("power","transformer",25,1,5,4,4),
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

function stageReferenceRain(particles,seed,eye,front,right,up,zoom) {
  const random = randomFrom(seed^0x7261696e);
  for (let i=0;i<320;i++) {
    const depth = lerp(4,32,random());
    const x = (random()*2-1)*depth/zoom[0];
    const y = (random()*2-1)*depth/zoom[1];
    const position = eye.map((value,axis) => value+front[axis]*depth+right[axis]*x+up[axis]*y);
    if (position[1]<particles.floorAt(position[0],position[2])+.3) continue;
    particles.add("droplet",position,[1.6,-lerp(11,17,random()),-.6],
      lerp(.018,.034,random()),1,[.65,.77,.87],lerp(.24,.56,random()));
  }
}

function createVisualReferenceBenchmark(renderer,options) {
  const camera = options.referenceCamera ?? "wide";
  const environment = options.referenceEnvironment ?? (camera==="night" ? "night" : "clear");
  const hover = options.referenceVehicleMode==="hover";
  const blastView = camera==="blast" || camera==="blast-close";
  const firefight = isVisualFirefightCamera(camera);
  const [eye,target] = VISUAL_REFERENCE_CAMERAS[camera];
  const [width,height] = options.drawingSize ?? [renderer.canvas.clientWidth,renderer.canvas.clientHeight];
  const front = normalized(sub(target,eye));
  const right = normalized(cross([0,1,0],front));
  const up = cross(front,right);
  const zoom = [CAMERA_ZOOM/Math.max(width/height,.65),CAMERA_ZOOM];
  const started = performance.now();
  const definition = visualReferenceMap(environment,options.referenceExposure,options.referencePointLight,options.referenceProbe,firefight);
  const index = definition.profile;
  const mission = {...missionFromMapDefinition(definition),...VISUAL_REFERENCE_ENVIRONMENTS[environment]};
  const adapterMs = performance.now()-started;
  const mesh = new Mesh(), effects = new Mesh();
  let sim, particles, wrecks, destructibleHealth;

  function resetActors() {
    const onEffect = blastView || firefight ? (type,...args) => {
      if (type==="wreck") wrecks.burst(args[0],sim.time,1,args[1]);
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
    if (firefight && environment==="rain") stageReferenceRain(particles,definition.seed,eye,front,right,up,zoom);
  }

  function load() {
    const start = performance.now();
    const terrain = makeTerrain(mission,index);
    const generated = performance.now();
    renderer.prepare(mission,index,terrain);
    const prepared = performance.now();
    resetActors();
    if (firefight) destructibleHealth = renderer.destructibles.map(({hp}) => hp);
    if (camera==="combat") {
      const {x,z,groundY} = sim.enemies[0];
      particles.impact([x,groundY+1,z-1.6],[0,0,-1],"armor",[0,0,1],[1,.75,.34],false);
      particles.muzzle([-8,sim.player.groundY+2,-17],[0,0,1],WEAPONS[0].color,false,false,"shot");
      particles.update(1/60);
    }
    if (blastView) {
      const enemy = sim.enemies[0];
      sim.damageUnit(enemy,enemy.hp,false);
      for (let tick=0;tick<13;tick++) {
        wrecks.update(1/60,renderer.surface,particles,renderer.solidIndex);
        particles.update(1/60);
      }
    }
    if (environment==="rain" && !firefight) stageReferenceRain(particles,definition.seed,eye,front,right,up,zoom);
    return {terrain,scene:mission.name,terrainMs:generated-start,prepareMs:prepared-generated,
      terrainStagingBytes:renderer.terrainStagingBytes ?? renderer.staticCount*VERTEX_SIZE*4,
      staticChunks:terrain.chunks.length,staticTriangles:renderer.staticCount/3,
      buildings:definition.objects.filter(({model}) => model==="dam" || model==="hangar").length};
  }

  function frameAt(index = 0) {
    const start = performance.now();
    const tick = firefight ? index%VISUAL_FIREFIGHT_TICKS : VISUAL_REFERENCE_TICK;
    const time = tick/60;
    if (firefight) {
      if (index>0 && tick===0) {
        renderer.destructibles.forEach((prop,i) => { prop.hp = destructibleHealth[i]; });
        resetActors();
      }
      stageReferenceFirefight(sim,tick,camera==="arsenal");
      wrecks.update(1/60,renderer.surface,particles,renderer.solidIndex);
      particles.update(1/60);
    }
    const simulated = performance.now();
    const shift = options.referenceShadowSweep ? 2.4*Math.sin(index*TAU/120) : 0;
    const viewEye = shift ? eye.map((coordinate,axis) => coordinate+right[axis]*shift) : eye;
    Object.assign(renderer,{eye:viewEye,front,right,up,zoom});
    mesh.clear();
    effects.clear();
    drawTank(mesh,sim.player,time,true);
    let vehicles = sim.players.length;
    for (const enemy of sim.enemies) {
      if (enemy.hp<=0) continue;
      drawTank(mesh,enemy,time,false);
      vehicles++;
    }
    for (const objective of sim.targets) drawTarget(mesh,objective,time,0);
    for (const supply of sim.supplies) drawSupplyCrate(mesh,supply,time,true);
    const dynamicBytes = mesh.length*4;
    renderer.drawDestructibles(mesh);
    if (wrecks) wrecks.draw(mesh,renderer.surface,sim.player);
    drawActiveProjectiles(effects,sim.shots,sim.beams,time);
    const assembled = performance.now();
    renderer.render(mesh,effects,time,particles.live,sim.player,false);
    const ended = performance.now();
    return {simulationMs:firefight ? simulated-start : 0,assembleMs:assembled-simulated,renderMs:ended-assembled,cpuMs:ended-start,
      forestBytes:renderer.forestBytes,particles:particles.live.length,forestTiles:renderer.forestField.tiles.size,
      vehicles,models:vehicles+sim.targets.length+sim.supplies.length,
      dynamicBytes,destructionMs:0,wreckPhysicsMs:0,wreckDrawMs:0,wreckParts:wrecks?.parts.length ?? 0,
      ...(firefight ? {combat:{tick,kills:sim.kills,shots:sim.shots.length,beams:sim.beams.length,
        weapon:WEAPONS[sim.player.weapon].effect,liveParticles:particles.live.length}} : {})};
  }

  return {repeat:false,adapterMs,load,frameAt};
}

function createEngineBenchmark(renderer,options) {
  const {scenario,samples,cameraSweep,reflectionTurn,streamingSweep,streamingWater,streamingPace = 1.25} = options;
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
    index = repeat ? pass%2 : Number(destruction);
    mission = campaign ? missions[index] : imported;
    const start = performance.now();
    const terrain = makeTerrain(mission,index);
    const generated = performance.now();
    renderer.prepare(mission,index,terrain);
    const prepared = performance.now();
    const onEffect = destruction ? (type,...args) => {
      if (type==="wreck") wrecks.burst(args[0],sim.time,1,args[1]);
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
    drawTank(mesh,tank,time,true);
    let vehicles = 1, models = 1;
    for (const enemy of foes) {
      if (views && !tankVisible(enemy,time,views)) continue;
      drawTank(mesh,enemy,time,false,1);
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
