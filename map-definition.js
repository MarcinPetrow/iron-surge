"use strict";

const MAP_SCHEMA_VERSION = 1;
const MAP_GENERATOR_VERSION = 1;
const MAP_PROFILES = ["Rafineria","Strefa zalewu","Kaldera","Pas przemysłowy"];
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
  neutral:{name:"Neutralna",color:[1,.94,.83]},
  cool:{name:"Chłodna",color:[.59,.78,1]},
  warm:{name:"Ciepła",color:[1,.60,.29]}
};
const MAP_SCENERY = ["container","wreck","silo","crane","antenna","pylon","basalt","solar","transformer","gantry","bastion","dam","hangar"];
const MAP_KINDS = {
  start:"Start", exit:"Ewakuacja", target:"Cel", enemy:"Przeciwnik", supply:"Zaopatrzenie",
  road:"Droga", crossing:"Most", island:"Wyspa", relief:"Wzniesienie", scenery:"Sceneria", light:"Światło punktowe", sector:"Sektor"
};
const MAP_RECTANGLES = new Set(["road","crossing","island","relief","scenery"]);
const MAP_FIELDS = ["schemaVersion","generatorVersion","mapId","title","seed","radius","profile","template","hazard","objects","city","lighting"];
const MAP_OBJECT_FIELDS = {
  start:[], exit:[], target:["model","core"], enemy:["model"], supply:[],
  road:["width","depth"], crossing:["width","depth"], island:["width","depth"],
  relief:["width","depth","height"], scenery:["width","depth","height","model"], light:["height","tone","strength"], sector:["title","radius"]
};
const MAP_MAX_OBJECTS = 220;
const MAP_MAX_BYTES = 256 * 1024;
const mapNumber = (value,min,max) => Number.isFinite(value) && value >= min && value <= max;
const mapText = (value,max) => typeof value === "string" && value.trim().length > 0 && value.length <= max;

const mapObjectLimit = (radius,kind) => radius-(kind === "start" || kind === "exit" ? 3 : 0);

function validateMapDefinition(map) {
  const issues = [];
  if (!map || typeof map !== "object" || Array.isArray(map)) return [{message:"Plik musi zawierać obiekt mapy."}];
  const add = (message,id) => issues.push({message,id});
  if (Object.keys(map).some(key => !MAP_FIELDS.includes(key))) add("Plik zawiera nieznane pola mapy.");
  const urban = map.schemaVersion === 2;
  if ((!urban && map.schemaVersion !== MAP_SCHEMA_VERSION) || map.generatorVersion !== MAP_GENERATOR_VERSION) {
    add("Wersja schematu lub generatora mapy jest nieobsługiwana.");
  }
  if (!mapText(map.mapId,80) || !/^[\w-]+$/.test(map.mapId)) add("Identyfikator mapy jest nieprawidłowy.");
  if (!mapText(map.title,80)) add("Tytuł mapy musi mieć od 1 do 80 znaków.");
  if (!Number.isInteger(map.seed) || !mapNumber(map.seed,0,0xffffffff)) add("Seed musi być liczbą całkowitą od 0 do 4294967295.");
  if (!mapNumber(map.radius,60,urban ? CITY_MAX_RADIUS : 1250)) add("Nieprawidłowy promień mapy.");
  if (urban ? !validCityLayer(map.city,map.radius) || map.template !== null || map.hazard !== null : Object.hasOwn(map,"city")) {
    add("Nieprawidłowa warstwa mapy miasta.");
  }
  if (!Number.isInteger(map.profile) || !Object.hasOwn(MAP_PROFILES,map.profile)) add("Profil wizualny jest nieznany.");
  if (map.template !== null && (!Number.isInteger(map.template) || !Object.hasOwn(MAP_PROFILES,map.template))) {
    add("Szablon kampanii jest nieznany.");
  }
  if (Object.hasOwn(map,"lighting")) {
    const {lighting} = map;
    if (!lighting || typeof lighting !== "object" || Array.isArray(lighting) ||
        Object.keys(lighting).some(key => key !== "profile" && key !== "exposure" && key !== "panorama") ||
        typeof lighting.profile !== "string" ||
        (lighting.profile !== "default" && !Object.hasOwn(MAP_LIGHTING_PRESETS,lighting.profile)) ||
        !mapNumber(lighting.exposure,-MAP_EXPOSURE_LIMIT,MAP_EXPOSURE_LIMIT)) {
      add("Oświetlenie wymaga znanego profilu i ekspozycji od −1,5 do +1,5 EV.");
    } else if (Object.hasOwn(lighting,"panorama") && !validMapPanorama(lighting.panorama)) {
      add("Panorama HDR w pliku mapy ma nieobsługiwany format.");
    }
  }
  if (map.hazard !== null) {
    const {type,south,north} = map.hazard ?? {};
    if (!map.hazard || typeof map.hazard !== "object" || Object.keys(map.hazard).some(key => !["type","south","north"].includes(key)) ||
      !["water","lava"].includes(type) || !mapNumber(south,-map.radius,map.radius) ||
      !mapNumber(north,-map.radius,map.radius) || north-south < 3) add("Pas zagrożenia musi mieć prawidłowy typ i co najmniej 3 m szerokości.");
  }
  if (!Array.isArray(map.objects) || map.objects.length > MAP_MAX_OBJECTS) {
    add("Lista obiektów może zawierać maksymalnie 220 pozycji.");
    return issues;
  }
  const ids = new Set();
  for (const object of map.objects) {
    if (!object || typeof object !== "object" || (typeof object.kind !== "string" || !Object.hasOwn(MAP_KINDS,object.kind))) {
      add("Lista zawiera nieznany typ obiektu.");
      continue;
    }
    const {id,kind,x,z,width,depth,height,model,core,radius,title} = object;
    const label = MAP_KINDS[kind];
    const fields = ["id","kind","x","z",...MAP_OBJECT_FIELDS[kind]];
    if (Object.keys(object).some(key => !fields.includes(key))) add(`${label}: obiekt zawiera nieznane pola.`,id);
    if (!mapText(id,80) || !/^[\w-]+$/.test(id) || ids.has(id)) add(`${label}: nieprawidłowy lub powtórzony identyfikator.`,id);
    ids.add(id);
    const edge = mapObjectLimit(map.radius,kind);
    if (!mapNumber(x,-edge,edge) || !mapNumber(z,-edge,edge)) add(`${label}: pozycja jest poza mapą.`,id);
    if (MAP_RECTANGLES.has(kind) && (!mapNumber(width,.5,map.radius*2) || !mapNumber(depth,.5,map.radius*2))) {
      add(`${label}: szerokość i głębokość są poza zakresem.`,id);
    }
    if (kind === "relief" && !mapNumber(height,-80,120)) add("Wysokość wzniesienia musi mieć od −80 do 120 m.",id);
    if (kind === "scenery" && (!MAP_SCENERY.includes(model) || !mapNumber(height,.5,90))) add("Nieprawidłowy model lub wysokość scenerii.",id);
    if (kind === "light" && (!mapNumber(height,.5,30) || !mapNumber(object.strength,.25,4) ||
        typeof object.tone !== "string" || !Object.hasOwn(MAP_LIGHT_TONES,object.tone))) {
      add("Światło wymaga barwy, wysokości od 0,5 do 30 m i natężenia od 0,25 do 4.",id);
    }
    if (kind === "enemy" && (typeof model !== "string" || !Object.hasOwn(ENEMY_TYPES,model))) add("Nieznany profil przeciwnika.",id);
    if (kind === "target" && (!Number.isInteger(model) || !mapNumber(model,0,3) || typeof core !== "boolean")) add("Nieprawidłowy model celu.",id);
    if (kind === "sector" && (!mapText(title,60) || !mapNumber(radius,1,map.radius))) add("Nieprawidłowa nazwa lub promień sektora.",id);
  }
  for (const kind of ["start","exit"]) {
    if (map.objects.filter(object => object?.kind === kind).length > 1) add(`Mapa może mieć tylko jeden obiekt „${MAP_KINDS[kind]}”.`);
  }
  if (map.objects.filter(object => object?.kind === "crossing" || object?.kind === "island").length > 4) {
    add("Mapa może mieć łącznie najwyżej cztery mosty i wyspy.");
  }
  return issues;
}

function readMapDefinition(text) {
  let map;
  try { map = JSON.parse(text); } catch { throw new Error("Plik nie jest poprawnym JSON-em."); }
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
    title:"Nowa mapa",seed:0,radius:WORLD,profile:0,template:null,hazard:null,objects:[]};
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
    ...mapLightingFor(map), pointLights:mapPointLights(map.objects),
    name:map.title, terrainProfile:map.profile, generationSeed:map.seed,
    landmarkSet:map.template === 0 ? "railway" : map.template === 2 ? "caldera" : null,
    worldRadius:map.radius === WORLD ? undefined : map.radius,
    gridPitch:map.city ? Math.max(12,map.radius/100) : large ? 22 : undefined,
    chunkSize:map.city ? Math.max(80,map.radius/28) : large ? 96 : undefined,
    city:map.city, cityGeography:map.city ? cityRuntime(map.city,map.radius) : undefined,
    goal:template?.goal ?? "Zniszcz cele misji.", hint:template?.hint ?? "Żółty romb wskazuje najbliższy cel.",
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
  for (const [kind,message] of [["start","Dodaj punkt startowy."],["target","Dodaj co najmniej jeden cel."],["exit","Dodaj punkt ewakuacji."]]) {
    if (!map.objects.some(object => object.kind === kind)) issues.push({message});
  }
  const start = map.objects.find(object => object.kind === "start");
  if (start && hazardAt(missionFromMapDefinition(map),start.x,start.z)) {
    issues.push({message:"Punkt startowy znajduje się w płynie.",id:start.id});
  }
  return issues;
}
