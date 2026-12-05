"use strict";

const MAP_SCHEMA_VERSION = 1;
const MAP_GENERATOR_VERSION = 1;
const MAP_PROFILES = ["Refinery","Flood Zone","Caldera","Industrial Belt"];
const MAP_LIGHTING_PRESETS = {
  clear:{sky:["#526779","#9fb3bb"],fog:[.42,.51,.55],mist:[.003,.002,26],
    sun:[-.57,.66,.48],sunlight:[.96,.89,.75],ambient:[.45,.49,.53]},
  overcast:{sky:["#71787c","#a2a7a5"],fog:[.51,.54,.54],mist:[.005,.004,24],
    sun:[-.57,.66,.48],sunlight:[.50,.52,.52],ambient:[.50,.52,.54]},
  sunset:{sky:["#485668","#bc8969"],fog:[.43,.34,.29],mist:[.004,.003,24],
    sun:[-.74,.23,.63],sunlight:[1,.64,.38],ambient:[.35,.37,.45]},
  night:{sky:["#101b2c","#2d4356"],fog:[.14,.20,.27],mist:[.009,.008,18],
    sun:[-.67,.39,.63],sunlight:[.26,.32,.46],ambient:[.21,.25,.32]}
};
const MAP_EXPOSURE_LIMIT = 1.5;
const CITY_MAP_LIGHTING = {
  sky:["#263945","#81959d"],fog:[.47,.53,.55],mist:[.003,.002,26],
  sun:[-.42,.76,.35],sunlight:[.86,.86,.81],ambient:[.53,.56,.58]
};
const MAP_LIGHT_TONES = {
  neutral:{name:"Neutral",color:[1,.94,.83]},
  cool:{name:"Cool",color:[.59,.78,1]},
  warm:{name:"Warm",color:[1,.60,.29]}
};
const MAP_SCENERY = ["container","wreck","silo","crane","antenna","pylon","basalt","solar","transformer","gantry","bastion","dam","hangar"];
const MAP_KINDS = {
  start:"Start", exit:"Extraction", target:"Target", enemy:"Enemy", supply:"Supplies",
  road:"Road", crossing:"Bridge", island:"Island", relief:"Elevation", scenery:"Scenery", light:"Point Light", probe:"Reflection Probe", sector:"Sector"
};
const MAP_RECTANGLES = new Set(["road","crossing","island","relief","scenery","probe"]);
const MAP_FIELDS = ["schemaVersion","generatorVersion","mapId","title","seed","radius","profile","template","hazard","objects","city","lighting"];
const MAP_OBJECT_FIELDS = {
  start:[], exit:[], target:["model","core"], enemy:["model"], supply:[],
  road:["width","depth"], crossing:["width","depth"], island:["width","depth"],
  relief:["width","depth","height"], scenery:["width","depth","height","model"], light:["height","tone","strength"], probe:["width","depth","height"], sector:["title","radius"]
};
const MAP_MAX_OBJECTS = 220;
const MAP_MAX_BYTES = 256 * 1024;
const mapNumber = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
const mapText = (value,max) => typeof value === "string" && value.trim().length > 0 && value.length <= max;

const mapObjectLimit = (radius,kind) => radius-(kind === "start" || kind === "exit" ? 3 : 0);

function validateMapDefinition(map) {
  const issues = [];
  if (!map || typeof map !== "object" || Array.isArray(map)) return [{message:"The file must contain a map object."}];
  const add = (message,id) => issues.push({message,id});
  if (Object.keys(map).some(key => !MAP_FIELDS.includes(key))) add("The file contains unknown map fields.");
  const urban = map.schemaVersion === 2;
  if ((!urban && map.schemaVersion !== MAP_SCHEMA_VERSION) || map.generatorVersion !== MAP_GENERATOR_VERSION) {
    add("The map schema or generator version is unsupported.");
  }
  if (!mapText(map.mapId,80) || !/^[\w-]+$/.test(map.mapId)) add("The map ID is invalid.");
  if (!mapText(map.title,80)) add("The map title must contain 1 to 80 characters.");
  if (!Number.isInteger(map.seed) || !mapNumber(map.seed,0,0xffffffff)) add("The seed must be an integer from 0 to 4,294,967,295.");
  if (!mapNumber(map.radius,60,urban ? CITY_MAX_RADIUS : 1250)) add("Invalid map radius.");
  if (urban ? !validCityLayer(map.city,map.radius) || map.template !== null || map.hazard !== null : Object.hasOwn(map,"city")) {
    add("Invalid city map layer.");
  }
  if (!Number.isInteger(map.profile) || !Object.hasOwn(MAP_PROFILES,map.profile)) add("Unknown visual profile.");
  if (map.template !== null && (!Number.isInteger(map.template) || !Object.hasOwn(MAP_PROFILES,map.template))) {
    add("Unknown campaign template.");
  }
  if (Object.hasOwn(map,"lighting")) {
    const {lighting} = map;
    if (!lighting || typeof lighting !== "object" || Array.isArray(lighting) ||
        Object.keys(lighting).some(key => key !== "profile" && key !== "exposure" && key !== "panorama") ||
        typeof lighting.profile !== "string" ||
        (lighting.profile !== "default" && !Object.hasOwn(MAP_LIGHTING_PRESETS,lighting.profile)) ||
        !mapNumber(lighting.exposure,-MAP_EXPOSURE_LIMIT,MAP_EXPOSURE_LIMIT)) {
      add("Lighting requires a supported profile and an exposure from −1.5 to +1.5 EV.");
    } else if (Object.hasOwn(lighting,"panorama") && !validMapPanorama(lighting.panorama)) {
      add("The HDR panorama in the map file uses an unsupported format.");
    }
  }
  if (map.hazard !== null) {
    const {type,south,north} = map.hazard ?? {};
    if (!map.hazard || typeof map.hazard !== "object" || Object.keys(map.hazard).some(key => !["type","south","north"].includes(key)) ||
      !["water","lava"].includes(type) || !mapNumber(south,-map.radius,map.radius) ||
      !mapNumber(north,-map.radius,map.radius) || north-south < 3) add("The hazard band must have a valid type and be at least 3 m wide.");
  }
  if (!Array.isArray(map.objects) || map.objects.length > MAP_MAX_OBJECTS) {
    add("The object list can contain up to 220 entries.");
    return issues;
  }
  const ids = new Set();
  for (const object of map.objects) {
    if (!object || typeof object !== "object" || (typeof object.kind !== "string" || !Object.hasOwn(MAP_KINDS,object.kind))) {
      add("The list contains an unknown object type.");
      continue;
    }
    const {id,kind,x,z,width,depth,height,model,core,radius,title} = object;
    const label = MAP_KINDS[kind];
    const fields = ["id","kind","x","z",...MAP_OBJECT_FIELDS[kind]];
    if (Object.keys(object).some(key => !fields.includes(key))) add(`${label}: the object contains unknown fields.`,id);
    if (!mapText(id,80) || !/^[\w-]+$/.test(id) || ids.has(id)) add(`${label}: invalid or duplicate ID.`,id);
    ids.add(id);
    const edge = mapObjectLimit(map.radius,kind);
    if (!mapNumber(x,-edge,edge) || !mapNumber(z,-edge,edge)) add(`${label}: the position is outside the map.`,id);
    if (MAP_RECTANGLES.has(kind) && (!mapNumber(width,.5,map.radius*2) || !mapNumber(depth,.5,map.radius*2))) {
      add(`${label}: width and depth are out of range.`,id);
    }
    if (kind === "relief" && !mapNumber(height,-80,120)) add("Elevation must be between −80 and 120 m.",id);
    if (kind === "scenery" && (!MAP_SCENERY.includes(model) || !mapNumber(height,.5,90))) add("Invalid scenery model or height.",id);
    if (kind === "light" && (!mapNumber(height,.5,30) || !mapNumber(object.strength,.25,4) ||
        typeof object.tone !== "string" || !Object.hasOwn(MAP_LIGHT_TONES,object.tone))) {
      add("A light requires a color, a height of 0.5 to 30 m, and an intensity of 0.25 to 4.",id);
    }
    if (kind === "probe" && (!mapNumber(width,3,120) || !mapNumber(depth,3,120) || !mapNumber(height,2,40))) {
      add("Reflection probe width and depth must be 3 to 120 m, and height must be 2 to 40 m.",id);
    }
    if (kind === "enemy" && (typeof model !== "string" || !Object.hasOwn(ENEMY_TYPES,model))) add("Unknown enemy profile.",id);
    if (kind === "target" && (!Number.isInteger(model) || !mapNumber(model,0,3) || typeof core !== "boolean")) add("Invalid target model.",id);
    if (kind === "sector" && (!mapText(title,60) || !mapNumber(radius,1,map.radius))) add("Invalid sector name or radius.",id);
  }
  for (const kind of ["start","exit","probe"]) {
    if (map.objects.filter(object => object?.kind === kind).length > 1) add(`Only one object of this type is allowed: “${MAP_KINDS[kind]}”.`);
  }
  if (map.objects.filter(object => object?.kind === "crossing" || object?.kind === "island").length > 4) {
    add("The map supports up to four bridges and islands combined.");
  }
  return issues;
}

function readMapDefinition(text) {
  let map;
  try { map = JSON.parse(text); } catch { throw new Error("The file is not valid JSON."); }
  const issues = validateMapDefinition(map);
  if (issues.length) throw new Error(issues[0].message);
  return normalizeMapOrientation(map);
}

function normalizeMapOrientation(map) {
  if (!map.city || map.city.orientation===CITY_NORTH_UP) return map;
  return {...map,city:cityNorthUp(map.city),objects:map.objects.map(object => ({...object,z:-object.z}))};
}

function campaignMapDefinition(index) {
  const mission = missions[index];
  const objects = [];
  const append = (kind,entries,fields) => entries?.forEach((entry,i) => {
    objects.push({id:`${kind}-${i+1}`,kind,...fields(entry,i)});
  });
  const point = ([x,z]) => ({x,z});
  const rect = ([x,z,width,depth]) => ({x,z,width,depth});
  append("start",[mission.start],point);
  append("exit",[mission.exit],point);
  append("target",mission.targets,([x,z],i) =>
    ({x,z,model:mission.targetType ?? index,core:Boolean(mission.lava && i === mission.targets.length-1)}));
  append("enemy",mission.enemies,([x,z,model]) => ({x,z,model}));
  append("supply",mission.supplies,point);
  append("road",mission.roads,rect);
  append("crossing",mission.crossings,rect);
  append("island",mission.islands,rect);
  append("relief",mission.relief,([x,z,width,depth,height]) => ({x,z,width:width*2,depth:depth*2,height}));
  append("scenery",mission.works,([model,x,z,width,height,depth]) => ({x,z,width,height,depth,model}));
  append("sector",mission.sectors,([title,x,z,radius]) => ({title,x,z,radius}));
  const hazard = mission.hazard ? {type:mission.lava ? "lava" : "water",south:mission.hazard[0],north:mission.hazard[1]} : null;
  return {schemaVersion:MAP_SCHEMA_VERSION,generatorVersion:MAP_GENERATOR_VERSION,mapId:`campaign-${index+1}`,
    title:mission.name,seed:0,radius:missionRadius(mission),profile:index,template:index,hazard,objects};
}

function mapObjectId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)),value => value.toString(16).padStart(2,"0")).join("");
}

function emptyMapDefinition() {
  return {schemaVersion:MAP_SCHEMA_VERSION,generatorVersion:MAP_GENERATOR_VERSION,mapId:`map-${mapObjectId()}`,
    title:"New Map",seed:0,radius:WORLD,profile:0,template:null,hazard:null,objects:[]};
}

function mapLightingFor(map) {
  const lighting = map.lighting;
  const preset = lighting && MAP_LIGHTING_PRESETS[lighting.profile];
  const {sky,fog,mist,sun,sunlight,ambient} = preset ?? (map.city && map.profile === 0 ? CITY_MAP_LIGHTING : missions[map.profile]);
  return {sky,fog,mist,sun,sunlight,ambient,exposure:lighting?.exposure ?? 0,environmentPanorama:lighting?.panorama};
}

function mapPointLights(objects) {
  return objects.filter(({kind}) => kind === "light").map(({id,x,z,height,tone,strength}) =>
    ({id,x,z,height,color:colorScale(MAP_LIGHT_TONES[tone].color,strength)}));
}

function missionFromMapDefinition(map) {
  map = normalizeMapOrientation(map);
  const profile = missions[map.profile];
  const template = missions[map.template];
  const objects = kind => map.objects.filter(object => object.kind === kind);
  const point = ({x,z}) => [x,z];
  const rect = ({x,z,width,depth}) => [x,z,width,depth];
  const large = map.radius > WORLD;
  const targets = objects("target");
  const starts = objects("start");
  const exits = objects("exit");
  return {
    ...profile,
    ...(map.city && map.profile === 0 ? {
      ground:[.31,.37,.31],rock:[.37,.39,.39]
    } : {}),
    ...mapLightingFor(map), pointLights:mapPointLights(map.objects), reflectionProbe:objects("probe")[0],
    name:map.title, terrainProfile:map.profile, generationSeed:map.seed,
    landmarkSet:map.template === 0 ? "railway" : map.template === 2 ? "caldera" : null,
    worldRadius:map.radius === WORLD ? undefined : map.radius,
    gridPitch:map.city ? Math.max(12,map.radius/100) : large ? 22 : undefined,
    chunkSize:map.city ? Math.max(80,map.radius/28) : large ? 96 : undefined,
    city:map.city, cityGeography:map.city ? cityRuntime(map.city,map.radius) : undefined,
    goal:template?.goal ?? "Destroy the mission targets.", hint:template?.hint ?? "The yellow diamond marks the nearest target.",
    start:starts.length ? point(starts[0]) : [0,0], exit:exits.length ? point(exits[0]) : [0,0],
    hazard:map.hazard ? [map.hazard.south,map.hazard.north] : undefined, lava:map.hazard?.type === "lava",
    roads:objects("road").map(rect), crossings:objects("crossing").map(rect), islands:objects("island").map(rect),
    relief:objects("relief").map(({x,z,width,depth,height}) => [x,z,width/2,depth/2,height]),
    works:objects("scenery").map(({model,x,z,width,height,depth}) => [model,x,z,width,height,depth]),
    sectors:objects("sector").map(({title,x,z,radius}) => [title,x,z,radius]),
    supplies:objects("supply").map(point), enemies:objects("enemy").map(({x,z,model}) => [x,z,model]),
    targets:targets.map(point), targetModels:targets.map(({model,core}) => ({model,core}))
  };
}

function mapTestIssues(map) {
  const issues = validateMapDefinition(map);
  if (issues.length) return issues;
  map = normalizeMapOrientation(map);
  for (const [kind,message] of [["start","Add a spawn point."],["target","Add at least one target."],["exit","Add an extraction point."]]) {
    if (!map.objects.some(object => object.kind === kind)) issues.push({message});
  }
  const start = map.objects.find(object => object.kind === "start");
  if (start && hazardAt(missionFromMapDefinition(map),start.x,start.z)) {
    issues.push({message:"The spawn point is in liquid.",id:start.id});
  }
  return issues;
}
