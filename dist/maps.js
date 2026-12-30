"use strict";

const INDUSTRIAL_PREFABS = {
  floodgate:{name:"Floodgate Bay",width:26,height:12,depth:9},
  "control-station":{name:"Control Station",width:18,height:8,depth:12},
  "pump-skid":{name:"Pump Skid",width:11,height:4.5,depth:7},
  "pipe-rack":{name:"Pipe Rack",width:18,height:6,depth:4.5},
  "service-deck":{name:"Maintenance Walkway",width:18,height:6,depth:4},
  "power-unit":{name:"Generator and Switchgear",width:10,height:4,depth:6},
  "flood-barrier":{name:"Concrete Flood Barrier",width:10,height:2.6,depth:2.4}
};
const INDUSTRIAL_VARIANTS = {auto:"Seeded finish",standard:"Serviceable",weathered:"Weathered",damaged:"Damaged"};
const INDUSTRIAL_CLADDING = {
  default:{label:"Prefab default"},
  oxidized:{label:"Oxidized steel",material:MATERIAL.oxidizedSteel},
  coated:{label:"Polymer composite",material:MATERIAL.industrialPolymer},
  ceramic:{label:"Ceramic panel",material:MATERIAL.ceramicArmor},
  damaged:{label:"Damaged concrete",material:MATERIAL.damagedConcrete}
};
const INDUSTRIAL_AXES = [[1,0],[0,1],[-1,0],[0,-1]];

const missions = [
  {
    name:"Broken Signal", terrain:"Refinery and Freight Terminal", art:"desert.webp",
    goal:"Destroy the network relays.", hint:"The yellow diamond marks the nearest target. Press M to expand the sector map.",
    sky:["#171728","#674038"], fog:[.287,.195,.201], mist:[.014,.010,15], ground:[.36,.315,.283],
    sun:[.51,.40,.77], sunlight:[.94,.82,.77], ambient:[.27,.29,.37],
    rock:[.33,.277,.26], wall:[.34,.37,.44], neon:[1,.123,.15],
    relief:[[0,-135,82,64,8],[-120,-106,70,59,13],[87,-110,61,51,11],[-153,14,56,65,20],
      [71,13,58,52,-8],[133,-39,68,53,15],[-102,88,71,64,12],[117,135,62,72,20],[-37,165,65,59,-7]],
    start:[0,-179], targets:[[-111,-109],[115,-43],[-105,78],[105,141]], exit:[6,195],
    enemies:[[-15,-145,"scout"],[19,-132,"gunner"],[-80,-119,"raider"],[-134,-90,"guard"],[88,-66,"ion"],
      [133,-28,"mortar"],[43,-10,"skimmer"],[-93,53,"frost"],[-135,83,"gunner"],[-66,108,"sniper"],
      [76,122,"guard"],[117,117,"raider"],[128,159,"sentry"],[23,180,"gunner"]],
    supplies:[[8,-160],[-73,-109],[-134,-76],[70,-61],[142,2],[-84,76],[-138,110],[48,130],[128,171],[18,181]],
    roads:[[0,0,24,416],[-70,-110,152,18],[76,-46,165,17],[-70,76,154,17],[62,141,151,18],[-139,-16,16,194],[143,41,15,187]],
    sectors:[
      ["Rail Terminal",0,-146,74],["Scrapyard", -122,-104,66],["Fuel Depot",124,-45,65],
      ["West Workshops",-113,77,73],["Communications Hub",106,143,67],["North Landing Pad",4,191,52]
    ],
    works:[
      ["container",-21,-154,9,4,4],["container",-32,-154,8,7,4],["container",22,-148,4,4,11],
      ["container",31,-154,4,6,12],["crane",-46,-139,7,18,6],["hangar",36,-181,25,12,16],
      ["gantry",0,-158,34,9,2.3],["gantry",0,-84,30,11,2.3],
      ["wreck",-100,-138,13,3,6],["wreck",-135,-127,10,4,7],["wreck",-147,-95,9,4,5],
      ["container",-89,-89,10,5,5],["hangar",-108,-80,18,9,13],["container",-157,-107,11,4,4],
      ["silo",100,-61,9,15,9],["silo",124,-68,11,19,11],["silo",153,-62,10,14,10],
      ["silo",103,-23,10,11,10],["silo",131,-12,8,15,8],["crane",72,-55,6,17,6],
      ["hangar",55,-108,21,10,18],["container",83,-98,11,6,5],["bastion",-32,-26,24,4,7],
      ["bastion",29,24,8,5,20],["hangar",-66,54,23,10,15],["hangar",-130,57,25,13,17],
      ["container",-85,96,6,7,11],["container",-144,101,12,4,5],["crane",-113,104,8,18,6],
      ["antenna",89,162,7,22,7],["antenna",130,144,8,28,8],["antenna",119,183,6,19,6],
      ["hangar",68,111,24,11,14],["transformer",83,126,10,6,7],["bastion",9,163,14,5,7],
      ["bastion",-17,179,8,5,13],["pylon",-16,190,5,15,5],["pylon",24,207,6,17,6],
      ["solar",-122,-3,13,7,8],["solar",-150,15,14,7,9],["wreck",171,-119,14,3,8]
    ]
  },
  {
    name:"Flood Zone", terrain:"Dam, Bridges, and Service Islands", art:"flood.webp",
    goal:"Destroy the dam generators.", hint:"Follow the lit service road to the generators. Use a bridge or hover to cross the spillway.",
    sky:["#10273d","#446e76"], fog:[.208,.353,.427], mist:[.017,.015,12], ground:[.25,.36,.385],
    sun:[-.57,.48,.66], sunlight:[.76,.95,1.03], ambient:[.24,.31,.37],
    rock:[.223,.31,.36], wall:[.29,.39,.46], neon:[.12,.77,1],
    relief:[[-34,-152,84,64,10],[-117,-100,70,52,12],[122,-108,81,67,10],[-179,-64,47,39,14],
      [-127,104,60,63,15],[21,103,68,60,-9],[120,141,73,71,16],[4,184,61,45,8],[-94,176,63,55,9]],
    start:[-10,-175], hazard:[-35,43], crossings:[[-119,4,16,78],[120,4,16,78]],
    islands:[[53,15,34,35],[-44,-7,26,29]],
    targets:[[-89,-108],[55,17],[-122,97],[116,132]], exit:[12,196],
    enemies:[[-25,-146,"scout"],[17,-137,"gunner"],[-69,-113,"raider"],[-104,-92,"ion"],[100,-75,"guard"],
      [134,-59,"mortar"],[52,7,"skimmer"],[-112,64,"frost"],[-144,104,"sniper"],[-88,112,"gunner"],
      [86,101,"skimmer"],[145,120,"sentry"],[123,149,"ion"],[21,165,"raider"],[-6,182,"scout"]],
    supplies:[[-4,-154],[-70,-92],[-119,-48],[103,-54],[-45,-2],[53,26],[-119,67],[-148,127],[90,136],[27,171],[-15,187]],
    roads:[[-10,-111,24,128],[-71,-110,124,16],[57,-63,137,16],[-119,-72,17,84],[120,-73,17,82],
      [-119,102,17,124],[120,106,17,133],[-60,96,130,16],[62,132,138,17],[12,158,24,114]],
    sectors:[
      ["Southern Floodgates",-10,-145,65],["West Pumping Station",-98,-105,61],["East Bridge",120,-23,56],
      ["Service Island",52,16,34],["Turbine Hall",-126,103,67],["North Substation",120,133,65],
      ["Extraction Wharf",11,189,58],["Spillway Intake",-24,-41,44]
    ],
    works:[
      ["control-station",-39,-153,18,8,12,0,"weathered"],
      ["service-deck",-10,-163,33,7,5,0,"standard"],
      ["power-unit",-37,-138,10,4,6,0,"weathered"],
      ["flood-barrier",10,-155,2.4,2.6,12,1,"standard"],
      ["wreck",28,-153,10,3,5],
      ["pump-skid",23,-121,13,5,9,2,"damaged"],
      ["floodgate",-42,-36,28,12,9,0,"weathered"],
      ["pump-skid",-42,-65,11,4.5,8,1,"standard"],
      ["pipe-rack",-42,-51,4.5,6,20,1,"weathered"],
      ["flood-barrier",-57,-42,2.4,2.6,13,1,"weathered"],
      ["flood-barrier",-27,-42,2.4,2.6,13,1,"standard"],
      ["transformer",-70,-126,10,7,8],["transformer",-104,-122,10,8,9],["silo",-112,-89,10,16,10],["hangar",-70,-76,22,12,16],
      ["container",-152,-57,11,5,7],["crane",-96,-52,7,23,8],["dam",85,-69,19,15,13],
      ["transformer",143,-44,11,8,9],["pylon",140,-115,6,21,7],["container",111,-117,12,5,7],
      ["transformer",44,7,6,6,6],["pylon",64,23,5,14,5],["container",-48,-15,9,4,5],
      ["dam",-147,69,19,19,12],["dam",-144,95,21,20,14],["hangar",-105,115,20,14,17],
      ["silo",-140,124,12,20,12],["crane",-101,63,7,19,7],["dam",145,68,22,18,16],
      ["transformer",101,151,11,8,9],["transformer",137,148,10,8,10],["silo",146,112,10,19,10],
      ["crane",48,153,8,22,7],["hangar",-26,141,19,13,22],["container",34,161,13,5,7],
      ["container",-27,179,11,7,6],["pylon",34,198,6,17,6],["solar",-161,167,15,7,11]
    ]
  },
  {
    name:"Machine Core", terrain:"Caldera and Core Fortress", art:"core.webp",
    goal:"Destroy the core and its power towers.", hint:"Use the west causeway to avoid the lava, or switch to hover mode to cross the caldera.",
    sky:["#220e21","#853443"], fog:[.325,.183,.209], mist:[.015,.011,17], ground:[.30,.252,.27],
    sun:[.40,.39,.82], sunlight:[1.03,.73,.65], ambient:[.29,.24,.32],
    rock:[.34,.244,.277], wall:[.36,.33,.40], neon:[1,.108,.17],
    relief:[[-103,-131,84,68,22],[-148,-97,58,53,-10],[-23,-112,69,61,12],[120,-80,73,57,14],
      [-163,69,58,74,21],[-71,101,59,74,-11],[99,101,77,62,13],[84,155,57,58,15],
      [7,155,66,73,22],[-61,179,59,52,11]],
    start:[10,-177], hazard:[-18,48], lava:true, crossings:[[-108,15,16,66]],
    islands:[[89,16,31,28],[-8,7,25,23]],
    targets:[[-112,-113],[120,-71],[92,101],[9,153]], exit:[-38,195],
    enemies:[[-8,-148,"raider"],[29,-142,"frost"],[-82,-127,"gunner"],[-138,-108,"guard"],[-120,-72,"sniper"],
      [91,-92,"mortar"],[148,-70,"ion"],[108,-47,"skimmer"],[-112,70,"scout"],[-83,95,"guard"],
      [65,87,"ion"],[114,107,"frost"],[79,131,"mortar"],[-11,134,"sentry"],[38,155,"raider"],
      [-48,176,"sniper"]],
    supplies:[[8,-156],[-73,-119],[-126,-83],[96,-91],[145,-42],[-114,-38],[87,18],[-107,69],[69,103],[25,132],[-16,168],[-51,185]],
    roads:[[10,-106,23,142],[-64,-113,129,17],[71,-71,133,16],[-108,-61,17,91],
      [-108,97,17,112],[-55,93,132,16],[57,101,130,17],[9,149,21,121],[-19,189,76,17]],
    sectors:[
      ["South Bridgehead",9,-151,70],["Quarry",-118,-115,63],["Thermal Collectors",119,-72,67],
      ["Basalt Causeway",-108,14,53],["Geothermal Island",89,16,37],["Cooling Corridors",94,102,64],
      ["Core Citadel",9,155,74],["Extraction Platform",-42,193,37]
    ],
    works:[
      ["bastion",-23,-144,23,7,10],["bastion",34,-156,8,9,23],["pylon",-21,-169,6,19,6],
      ["basalt",-72,-133,13,17,10],["basalt",-133,-134,15,24,13],["basalt",-150,-108,17,19,10],
      ["basalt",-113,-84,17,18,13],["basalt",-155,-73,21,27,14],["wreck",-89,-83,12,5,7],
      ["silo",105,-88,9,21,9],["silo",136,-86,10,24,10],["silo",140,-48,8,16,8],
      ["transformer",104,-54,12,8,8],["crane",69,-52,7,22,8],["basalt",164,-105,15,27,14],
      ["basalt",-145,-39,17,20,12],["pylon",85,13,6,18,7],["basalt",98,19,9,12,8],
      ["dam",65,77,21,17,11],["dam",107,77,24,19,13],["transformer",123,106,12,9,11],
      ["silo",113,122,12,22,12],["basalt",-131,82,19,20,12],["bastion",-79,102,23,8,7],
      ["bastion",-22,126,12,13,24],["bastion",35,131,13,13,24],["pylon",-21,147,8,27,8],
      ["pylon",38,149,8,29,8],["bastion",-28,162,16,11,11],["bastion",36,174,23,12,12],
      ["transformer",-4,175,11,7,9],["basalt",-73,167,21,21,19],["pylon",-64,192,7,21,7],
      ["bastion",-46,209,26,9,7],["basalt",135,180,17,22,16],["basalt",-162,121,19,27,14]
    ]
  }
];


// Positions are in metres. Keep vehicle and building scale consistent across missions.
function industrialBelt() {
  const sectors = [
    ["South Terminal",0,-960,155],["West Mine",-750,-710,230],
    ["East Refinery",740,-545,210],["West Dam",-510,-185,155],
    ["Substation Island",64,17,125],["North Port",520,286,170],
    ["Collector Field",-682,642,230],["Terminal Citadel",55,927,212]
  ];
  const roads = [
    [0,-948,27,365],[0,-742,1550,25],[-750,-446,21,613],[740,-525,24,454],
    [-6,-548,1540,24],[-510,-407,23,666],[510,-247,24,352],
    [0,-176,1170,22],[-510,400,24,590],[510,367,22,543],
    [0,286,1190,23],[-670,649,27,467],[30,649,1440,23],
    [55,912,28,515],[-285,926,816,23]
  ];
  const crossings = [[-510,17.5,23,185],[510,17.5,24,185]];
  const islands = [[64,17,112,94],[-317,-15,56,49]];
  const enemies = [], supplies = [[4,-1100],[11,-1034],[522,-96],[-505,-93],[-493,133],[515,139],[50,1090]];
  const works = [["gantry",0,-1075,35,11,2.8],["gantry",0,-996,36,10,2.8]];
  const types = ["scout","gunner","raider","guard","ion","sniper","mortar","skimmer","frost","sentry"];
  const layout = [
    ["hangar",-40,36,22,10,14],["container",24,-42,9,4,5],["container",39,-39,8,4,5],
    ["transformer",42,24,8,7,7],["pylon",-34,-38,6,16,6],["bastion",-23,-58,12,5,6],
    ["solar",49,48,14,7,10],["silo",-72,17,12,15,12],["wreck",32,60,11,5,7],
    ["antenna",62,-7,6,19,6]
  ];
  for (const [i,[,x,z]] of sectors.entries()) {
    const side = i%2 ? -1 : 1;
    for (const [kind,dx,dz,width,h,d] of layout) {
      if (i === 4 && (Math.abs(dx)+width*.5>53 || Math.abs(dz)+d*.5>45)) continue;
      works.push([kind,x+dx*side,z+dz,width,h,d]);
    }
    const positions = [[-16,-29],[28,-23],[-28,12],[23,37],[0,58],[65,-36],[-68,-24]];
    for (const [j,[dx,dz]] of positions.entries()) {
      if (i === 4 && (Math.abs(dx) > 48 || Math.abs(dz) > 40)) continue;
      enemies.push([x+dx*side,z+dz,types[(i*4+j)%types.length]]);
    }
    supplies.push([x+side*15,z-(i === 4 ? 35 : 52)],[x-side*40,z+(i === 4 ? 27 : 50)]);
  }
  return {
    name:"Industrial Belt", terrain:"Eight sectors · 5.8 km²", art:"hero.webp",
    goal:"Destroy the industrial belt relays.", hint:"Press M to view the entire belt. Use hover mode to reach the island.",
    worldRadius:WORLD*Math.sqrt(30), gridPitch:22, chunkSize:96, targetType:1,
    sky:["#18192c","#584433"], fog:[.275,.241,.207], mist:[.012,.008,18], ground:[.30,.31,.275],
    sun:[-.42,.48,.77], sunlight:[.99,.86,.72], ambient:[.25,.30,.36],
    rock:[.28,.29,.268], wall:[.31,.37,.42], neon:[.91,.68,.31],
    start:[0,-1120], exit:[53,1140], hazard:[-75,110], crossings,islands,roads,works,enemies,supplies,sectors,
    targets:sectors.map(([,x,z]) => [x,z]),
    relief:[[-835,-930,303,197,33],[780,-1007,281,237,24],[-792,-559,287,246,40],
      [850,-470,260,255,24],[-210,-638,283,219,-7],[223,-338,155,113,15],
      [-900,-214,232,145,38],[841,386,300,216,35],[-891,350,241,284,42],
      [-747,705,261,268,25],[379,721,251,229,-8],[-320,971,202,226,37],
      [166,975,235,200,28],[925,979,240,285,41]]
  };
}

missions.push(industrialBelt());

const missionRadius = mission => mission.worldRadius ?? WORLD;

const mapGenerationSeed = (mission,seed) => seed ^ Math.imul(mission.generationSeed ?? 0,0x9e3779b1);

// A landform controls macro relief and the local mixture of sand, silt and ash.
const terrainProfiles = [
  {soil:[.67,.06,0], forms:[[-105,-58,81,52,-.28,3.4,2.1,[.26,.03,0]],
    [89,37,71,56,.47,-2.1,1.65,[.92,0,0]],[-49,120,49,76,-.51,3.6,1.45,[.39,.09,0]]]},
  {soil:[.15,.64,0], forms:[[-143,-62,56,32,.38,2,1.75,[.11,.90,0]],
    [79,-94,69,62,-.38,3.2,1.9,[.16,.23,0]],[-61,85,73,51,.14,-2.1,1.1,[.05,.90,0]]]},
  {soil:[.20,.03,.80], forms:[[-122,-137,60,53,.29,6.3,2.7,[.12,0,.97]],
    [108,-43,55,30,-.31,-2.3,1.8,[.27,.01,.91]],[110,132,72,52,.5,5.8,2.3,[.08,.02,.92]]]},
  {soil:[.46,.17,.12], forms:[[-760,-650,231,149,-.48,12,6.5,[.12,.05,.76]],
    [700,-587,188,114,.31,-4.6,2.7,[.67,.10,.12]],[-375,-178,184,105,.45,4.2,2.8,[.17,.77,0]],
    [537,257,159,107,-.32,2.8,2,[.19,.68,0]],[-654,670,196,144,-.31,8.5,4.1,[.90,.03,.08]],
    [160,947,124,155,.36,6.5,3.6,[.23,.13,.56]]]}
];

function terrainFields(index) {
  const profile = terrainProfiles[index] ?? terrainProfiles[0];
  return profile.forms.map(([x,z,radiusX,radiusZ,angle,rise,fold,soil]) =>
    ({x,z,radiusX,radiusZ,cos:Math.cos(angle),sin:Math.sin(angle),rise,fold,soil}));
}

function landformPosition(field,x,z) {
  const dx=x-field.x, dz=z-field.z;
  return [(dx*field.cos+dz*field.sin)/field.radiusX,(dz*field.cos-dx*field.sin)/field.radiusZ];
}

const CHUNK = 40;
const insideRect = (x,z,[cx,cz,w,d]) => Math.abs(x-cx) < w*.5 && Math.abs(z-cz) < d*.5;

function dryCityGroundAt(x,z,crossings,islands) {
  return crossings.some(rect => insideRect(x,z,rect)) || islands.some(rect => insideRect(x,z,rect));
}

function hazardAt(mission,x,z) {
  if (mission.gaps?.some(rect=>insideRect(x,z,rect))) return true;
  if (mission.city) return mission.cityGeography.wet(x,z) && !dryCityGroundAt(x,z,mission.crossings,mission.islands);
  const strip = mission.hazard;
  if (!strip || z <= strip[0] || z >= strip[1] || Math.abs(x) >= missionRadius(mission)) return false;
  return !(mission.crossings ?? []).some(rect => insideRect(x,z,rect)) && !(mission.islands ?? []).some(rect => insideRect(x,z,rect));
}

function liquidDistanceAt(mission,x,z) {
  if (mission.city) return hazardAt(mission,x,z) ? -mission.cityGeography.shoreDistance(x,z) : 0;
  const distanceToBox = (cx,cz,halfWidth,halfDepth) => {
    const dx = Math.abs(x-cx)-halfWidth, dz = Math.abs(z-cz)-halfDepth;
    return Math.hypot(Math.max(0,dx),Math.max(0,dz))+Math.min(Math.max(dx,dz),0);
  };
  const [south,north] = mission.hazard;
  let edge = distanceToBox(0,(south+north)*.5,missionRadius(mission),(north-south)*.5);
  for (const rects of [mission.crossings,mission.islands]) {
    for (const [cx,cz,w,d] of rects ?? []) edge = Math.max(edge,-distanceToBox(cx,cz,w*.5,d*.5));
  }
  return edge;
}

function mapMaterial(mission,x,z) {
  if (hazardAt(mission,x,z)) return mission.lava ? "lava" : "water";
  if (mission.city && mission.cityGeography.road(x,z)) return "pavement";
  return mission.roads.some(rect => insideRect(x,z,rect)) ||
    (mission.crossings ?? []).some(rect => insideRect(x,z,rect)) ? "pavement" : "earth";
}

function terrainLines(mission,axis) {
  const world = missionRadius(mission), extent = world+78;
  const count = Math.ceil(2*extent/(mission.gridPitch ?? 10));
  const values = Array.from({length:count+1},(_,i) => lerp(-extent,extent,i/count));
  values.push(-world,world);
  if (axis === 1 && mission.hazard) values.push(...mission.hazard);
  for (const rect of [...mission.roads,...(mission.crossings ?? []),...(mission.islands ?? [])]) {
    values.push(rect[axis]-rect[axis+2]/2,rect[axis]+rect[axis+2]/2);
  }
  for (const [,x,z,w,,d] of mission.gridPitch ? [] : mission.works) {
    const mid = axis === 0 ? x : z;
    const half = (axis === 0 ? w : d)*.52;
    if (half >= 3.5) values.push(mid-half,mid+half);
  }
  return [...new Set(values)].sort((a,b) => a-b).filter((v,i,list) => i === 0 || v-list[i-1] > .012);
}

// Domain-warped ridges with branching drainage channels outside the playable square.
function erodedRidge(x,z,index) {
  function sample(i,j) {
    const value = Math.sin(i*127.1+j*311.7+index*59.3)*43758.5453;
    return value-Math.floor(value);
  }
  function noise(u,v) {
    const i = Math.floor(u), j = Math.floor(v);
    const a = smoothMotion(u-i), b = smoothMotion(v-j);
    return lerp(lerp(sample(i,j),sample(i+1,j),a),lerp(sample(i,j+1),sample(i+1,j+1),a),b);
  }
  const u = x+22*noise(x/51,z/51), v = z+22*noise(z/46,x/46);
  const crest = 1-Math.abs(2*noise(u/63,v/63)-1);
  const drainage = Math.abs(2*noise(u/27,v/27)-1);
  return 16+49*crest*crest+14*noise(u/15,v/15)-18*(1-smoothMotion(drainage*3));
}

function gradeTerrain(mission,index) {
  if (mission.city) return (x,z) => mission.relief.reduce((height,[cx,cz,rx,rz,lift]) => {
    const distance = ((x-cx)/rx)**2+((z-cz)/rz)**2;
    return distance<1 ? height+lift*(1-distance)**2 : height;
  },cityElevation(mission.city,missionRadius(mission),x,z));
  const {hazard} = mission;
  const world = missionRadius(mission);
  const landforms = terrainFields(index);
  const landscape = landscapeFor(mission.biome);
  const shoreBlend = z => {
    if (!hazard) return 1;
    const gap = Math.max(hazard[0]-z,z-hazard[1],0);
    return smoothMotion(gap/36);
  };
  const base = (x,z) => {
    let h = 2.1 + Math.sin(x*.034+index)*1.24 + Math.sin(z*.037-x*.014)*1.47;
    for (const [cx,cz,rx,rz,lift] of mission.relief) {
      const q = ((x-cx)/rx)**2+((z-cz)/rz)**2;
      if (q < 1) h += lift*(1-q)**2;
    }
    return Math.max(.35,h)*shoreBlend(z);
  };
  const fields = [...mission.roads,...(mission.crossings ?? [])];
  const graded = (x,z) => {
    const natural = base(x,z);
    let level = natural;
    let best = 0;
    for (const road of fields) {
      const [cx,cz,w,d] = road;
      const vertical = w < d;
      const lateral = vertical ? Math.abs(x-cx)-w*.5 : Math.abs(z-cz)-d*.5;
      const longitudinal = vertical ? Math.abs(z-cz)-d*.5 : Math.abs(x-cx)-w*.5;
      if (lateral > 13 || longitudinal > 14) continue;
      const weight = (1-smoothMotion(Math.max(0,lateral)/13))*(1-smoothMotion(Math.max(0,longitudinal)/14));
      if (weight <= best) continue;
      const axisProfile = vertical ? base(cx,z) : base(x,cz);
      level = lerp(natural,axisProfile*.72,weight);
      best = weight;
    }
    if (best===1) return level;
    let relief = Math.sin(x*.049+z*.025+index)*Math.sin(z*.061-x*.019)*.74;
    for (const field of landforms) {
      const [u,v] = landformPosition(field,x,z);
      const q = u*u+v*v;
      if (q >= 1) continue;
      const ridge = Math.cos((u+v*v*.62)*16.5)*.64+Math.sin(v*8.2)*.36;
      relief += (field.rise+field.fold*ridge)*(1-q)**2;
    }
    if (landscape) {
      const wave = Math.sin(.092*x+.064*z+Math.sin(z*.068))*Math.cos(.098*z-.034*x);
      if (mission.biome==="canyon") relief += 2.6*smoothMotion((wave+.18)*1.6)+.42*Math.sin(x*.29+z*.15);
      if (mission.biome==="taiga") relief += 1.65*Math.abs(wave);
      if (mission.biome==="delta") relief = relief*.53+wave*.52;
      if (mission.biome==="cinder") relief += 2.25*Math.abs(wave)+.34*Math.sin(z*.33-x*.18);
    }
    return Math.max(.12*shoreBlend(z),level+relief*shoreBlend(z)*(1-best)**2);
  };
  const pads = mission.works.filter(([type]) => type !== "basalt" && type !== "gantry").map(([,x,z,w,,d]) => ({
    x,z,w,d,height:graded(x,z)
  }));
  const [ex,ez] = mission.exit;
  pads.push({x:ex,z:ez,w:13,d:13,height:graded(ex,ez)});
  return (x,z) => {
    const edge = Math.max(Math.abs(x),Math.abs(z));
    if (edge > world) {
      const a = Math.atan2(z,x);
      const uneven = Math.sin(a*9+2)*15 + Math.cos(a*19)*7;
      const rise = Math.max(0,1-Math.abs(edge-world-39+uneven)/53)*clamp((edge-world)/12,0,1);
      return graded(x,z)+rise*(landscape?.ridge ?? 1)*Math.max(5,erodedRidge(x,z,index)+8*Math.sin(a*5+index));
    }
    if (hazard && z >= hazard[0] && z <= hazard[1]) return 0;
    let grade = graded(x,z);
    let sum = 0, weightSum = 0, strongest = 0;
    for (const {x:cx,z:cz,w,d,height} of pads) {
      const shoulder = Math.max(Math.abs(x-cx)-w*.58,Math.abs(z-cz)-d*.58,0);
      if (shoulder >= 9) continue;
      const weight = 1-smoothMotion(shoulder/9);
      sum += height*weight**4;
      weightSum += weight**4;
      strongest = Math.max(strongest,weight);
    }
    if (weightSum > 0) grade = lerp(grade,sum/weightSum,strongest);
    return grade;
  };
}

class GroundGrid {
  constructor(mission,index) {
    this.mission = mission;
    this.x = terrainLines(mission,0);
    this.z = terrainLines(mission,1);
    const grade = gradeTerrain(mission,mission.terrainProfile ?? index);
    this.samples = new Float32Array(this.x.length*this.z.length);
    this.maxHeight = 0;
    for (let j=0;j<this.z.length;j++) {
      for (let i=0;i<this.x.length;i++) {
        const h = grade(this.x[i],this.z[j]);
        this.samples[j*this.x.length+i] = h;
        this.maxHeight = Math.max(this.maxHeight,h);
      }
    }
  }

  vertex(i,j) {
    return this.samples[j*this.x.length+i];
  }

  lowerAxis(values,p) {
    let lo=0,hi=values.length-1;
    while (lo+1 < hi) {
      const m = (lo+hi)>>1;
      if (values[m] <= p) lo=m;
      else hi=m;
    }
    return lo;
  }

  heightAt(x,z) {
    if (this.mission.hazard && hazardAt(this.mission,x,z)) return -.10;
    const ground = this.rawHeightAt(x,z);
    if (!this.mission.city) return ground;
    return ground+this.mission.cityGeography.waterLift(x,z,this.mission.crossings,this.mission.islands);
  }

  waterDepthAt(x,z) {
    if (!this.mission.city || !hazardAt(this.mission,x,z)) return 0;
    return cityWaterDepth(this.mission.cityGeography.shoreDistance(x,z));
  }

  bedHeightAt(x,z) {
    return this.heightAt(x,z)-this.waterDepthAt(x,z);
  }

  rawHeightAt(x,z) {
    const i = this.lowerAxis(this.x,x), j = this.lowerAxis(this.z,z);
    const u = clamp((x-this.x[i])/(this.x[i+1]-this.x[i]),0,1);
    const v = clamp((z-this.z[j])/(this.z[j+1]-this.z[j]),0,1);
    const a = this.vertex(i,j), c = this.vertex(i+1,j+1);
    if (u <= v) {
      const b = this.vertex(i,j+1);
      return a+(b-a)*v+(c-b)*u;
    }
    const d = this.vertex(i+1,j);
    return a+(d-a)*u+(c-d)*v;
  }

  hit(origin,direction,range) {
    if (origin[1] > this.maxHeight && direction[1] >= 0) return null;
    const difference = d => origin[1]+direction[1]*d-
      this.heightAt(origin[0]+direction[0]*d,origin[2]+direction[2]*d);
    let prior = 0;
    const floor = difference(0);
    if (floor < -.025) return 0;
    if (floor < .001 && direction[1] < 0) return 0;
    for (let d=Math.min(range,1.55);d<=range;) {
      if (difference(d) < -.00001) {
        let lo=prior,hi=d;
        for (let i=0;i<14;i++) {
          const middle = (lo+hi)*.5;
          if (difference(middle) > 0) lo=middle;
          else hi=middle;
        }
        return (lo+hi)*.5;
      }
      if (d >= range) break;
      prior=d;
      d=Math.min(range,d+1.55);
    }
    return null;
  }

  normalAt(x,z,span = .3) {
    return normalized([this.heightAt(x-span,z)-this.heightAt(x+span,z),span*2,
      this.heightAt(x,z-span)-this.heightAt(x,z+span)]);
  }
}

// The same ids are serialized by the editor and used by the solo launcher.
const landscapes = {
  taiga:{
    label:"Frostline · Snow taiga",cover:.21,trees:.67,pine:1,birch:0,snag:.035,size:[6,12],ridge:1.55,
    ground:[.84,.89,.95],rock:[.30,.365,.46],grass:[.50,.57,.59],leaf:[.20,.34,.32],wood:[.21,.17,.13],
    sky:["#54739c","#e1e9fa"],fog:[.68,.78,.88],mist:[.004,.003,30],
    sun:[-.72,.37,.59],sunlight:[1,.92,.84],ambient:[.51,.61,.76],weather:"snow"
  },
  canyon:{
    label:"Red Mesa · Sonoran desert",cover:.19,trees:.22,pine:0,birch:0,snag:.08,size:[2.4,5.3],ridge:1.3,
    ground:[.74,.47,.265],rock:[.62,.27,.15],grass:[.69,.55,.29],leaf:[.28,.42,.225],wood:[.33,.195,.11],
    sky:["#3374a0","#ffc084"],fog:[.78,.53,.35],mist:[.003,.003,25],
    sun:[-.71,.56,.43],sunlight:[1,.83,.62],ambient:[.49,.42,.41],weather:"dust"
  },
  amber:{
    label:"Copperwood · Autumn forest",cover:.68,trees:.66,pine:.06,birch:.29,snag:.035,size:[6,10.6],ridge:.9,
    ground:[.44,.285,.14],rock:[.36,.30,.275],grass:[.61,.425,.145],leaf:[.76,.25,.043],wood:[.22,.15,.09],
    sky:["#636a88","#ffb976"],fog:[.61,.39,.255],mist:[.005,.004,24],
    sun:[-.59,.29,.75],sunlight:[1,.715,.42],ambient:[.44,.37,.365],weather:"leaves"
  },
  delta:{
    label:"Monsoon Reach · Tropical delta",cover:.85,trees:.52,pine:0,birch:0,snag:.03,size:[5.5,10],ridge:.65,
    ground:[.225,.31,.16],rock:[.26,.34,.325],grass:[.23,.49,.125],leaf:[.14,.42,.17],wood:[.28,.19,.12],
    sky:["#28788e","#cce7db"],fog:[.385,.615,.59],mist:[.005,.005,24],
    sun:[-.32,.78,.54],sunlight:[.98,.96,.78],ambient:[.37,.52,.52],weather:"mist"
  },
  cinder:{
    label:"Cinder Rift · Volcanic wastes",cover:.105,trees:.19,pine:0,birch:0,snag:1,size:[4,8],ridge:1.45,
    ground:[.19,.176,.19],rock:[.21,.197,.235],grass:[.36,.265,.17],leaf:[.26,.17,.11],wood:[.115,.098,.092],
    sky:["#282234","#e3653f"],fog:[.465,.205,.15],mist:[.007,.006,28],
    sun:[.46,.21,.86],sunlight:[1,.44,.22],ambient:[.36,.31,.395],weather:"embers"
  }
};
const sectorLandscapes = ["canyon","delta","cinder","taiga"];
const landscapeFor = id=>Object.hasOwn(landscapes,id) ? landscapes[id] : null;
function landscapeMission(mission,id) {
  const b = landscapeFor(id);
  if (!b) return mission;
  const {ground,rock,sky,fog,mist,sun,sunlight,ambient} = b;
  return {...mission,biome:id,ground,rock,sky,fog,mist,sun,sunlight,ambient,
    weather:{...MAP_WEATHER_PRESETS[b.weather],profile:b.weather}};
}

const vegetationBiomes = {
  meadow:{label:"Meadow",habitat:"meadow",cover:.78,patch:.29,bank:.12,grassLine:43,
    trees:.57,groves:.46,treeLine:28,slope:.86,pine:.17,birch:.25,snag:.035,size:[5.5,11.4]},
  heath:{label:"Heath",habitat:"heath",cover:.59,patch:.28,bank:.06,grassLine:58,
    trees:.69,groves:.57,treeLine:43,slope:.79,pine:.70,birch:.10,snag:.05,size:[5.5,10.6]},
  marsh:{label:"Marsh",habitat:"marsh",cover:.86,patch:.26,bank:.16,grassLine:28,
    trees:.52,groves:.55,treeLine:17,slope:.90,pine:.08,birch:.46,snag:.04,size:[5.1,10.8]},
  dry:{label:"Dryland",habitat:"dry",cover:.49,patch:.31,bank:.15,grassLine:43,
    trees:.44,groves:.47,treeLine:32,slope:.83,pine:.57,birch:.12,snag:.06,size:[5.2,10.9]},
  ash:{label:"Ashland",habitat:"ash",cover:.32,patch:.33,bank:.06,grassLine:48,
    trees:.21,groves:.37,treeLine:39,slope:.83,pine:.10,birch:.01,snag:.82,size:[4.4,8.5]}
};
for (const [habitat,b] of Object.entries(landscapes)) {
  vegetationBiomes[habitat] = {...vegetationBiomes.meadow,...b,habitat,
    groves:Math.min(.5,b.trees*.83),bank:habitat==="delta" ? .19 : .05,treeLine:habitat==="taiga" ? 37 : 45};
}
const vegetationBiome = mission => typeof mission.biome==="string" && Object.hasOwn(vegetationBiomes,mission.biome)
  ? vegetationBiomes[mission.biome] : null;

const terrainPaintProfiles = {
  grass:{label:"Grass",color:[.27,.33,.16],soil:[.96,.29,.04],trees:.62},
  soil:{label:"Bare soil",color:[.34,.265,.19],soil:[.04,.23,.09],trees:.12},
  gravel:{label:"Gravel",color:[.40,.37,.31],soil:[.01,.12,.19],trees:0},
  mud:{label:"Mud",color:[.256,.223,.181],soil:[.09,.94,.06],trees:.10},
  ash:{label:"Ash",color:[.29,.28,.27],soil:[.02,.16,.96],trees:0}
};
const terrainPaintKey = (ix,iz) => (ix << 16) | (iz & 65535);
const noTerrainPaint = [];

function compileTerrainPaint(regions) {
  if (!regions?.length) return null;
  const tiles = new Map();
  for (const {model,x,z,width,depth,strength,blend} of regions) {
    const halfX = width*.5, halfZ = depth*.5;
    const paint = {profile:terrainPaintProfiles[model],x,z,strength,blend,scaleX:1/halfX,scaleZ:1/halfZ};
    for (let iz=Math.floor((z-halfZ)/CHUNK);iz<=Math.floor((z+halfZ)/CHUNK);iz++) {
      for (let ix=Math.floor((x-halfX)/CHUNK);ix<=Math.floor((x+halfX)/CHUNK);ix++) {
        const key = terrainPaintKey(ix,iz);
        const entries = tiles.get(key);
        if (entries) entries.push(paint);
        else tiles.set(key,[paint]);
      }
    }
  }
  return tiles;
}

function terrainPaintAt(tiles,x,z) {
  return tiles.get(terrainPaintKey(Math.floor(x/CHUNK),Math.floor(z/CHUNK))) ?? noTerrainPaint;
}

function terrainPaintWeight({x,z,scaleX,scaleZ,strength,blend},px,pz) {
  const distance = Math.max(Math.abs(px-x)*scaleX,Math.abs(pz-z)*scaleZ);
  return distance < 1 ? strength*smoothMotion((1-distance)/blend) : 0;
}

function paintedCover(tiles,x,z,cover,trees) {
  for (const paint of terrainPaintAt(tiles,x,z)) {
    const weight = terrainPaintWeight(paint,x,z);
    if (weight) cover = lerp(cover,trees ? paint.profile.trees : paint.profile.soil[0],weight);
  }
  return cover;
}

function paintGround(tiles,x,z,color,soil) {
  if (tiles) {
    for (const paint of terrainPaintAt(tiles,x,z)) {
      const weight = terrainPaintWeight(paint,x,z);
      if (!weight) continue;
      for (let channel=0;channel<3;channel++) {
        color[channel] = lerp(color[channel],paint.profile.color[channel],weight);
        soil[channel] = lerp(soil[channel],paint.profile.soil[channel],weight);
      }
    }
  }
  return {color,soil};
}

const terrainDecalStyles = {
  warning:{label:"Hazard stripes",color:[.73,.56,.25]},
  lane:{label:"Lane dashes",color:[.64,.63,.53]},
  crack:{label:"Surface crack",color:[.17,.155,.14]},
  oil:{label:"Oil stain",color:[.14,.122,.103]},
  runoff:{label:"Silt and runoff",color:[.27,.239,.181]}
};

function drawGroundDecal(mesh,{model,x,z,width,depth},surface,mission) {
  const r = missionRadius(mission);
  const {color} = terrainDecalStyles[model];
  const put = (a,b,c,shade,lift = .051) => {
    if ([a,b,c].some(([px,pz]) => Math.max(Math.abs(px),Math.abs(pz))>=r || hazardAt(mission,px,pz))) return;
    const point = ([px,pz]) => [px,surface.heightAt(px,pz)+lift,pz];
    const p = point(a), q = point(b), s = point(c);
    const normal = normalized(cross(sub(q,p),sub(s,p)));
    if (normal[1]>=.49) mesh.triangle(p,q,s,shade,MATERIAL.paint,[normal,normal,normal]);
    else if (normal[1]<=-.49) {
      const up = [-normal[0],-normal[1],-normal[2]];
      mesh.triangle(p,s,q,shade,MATERIAL.paint,[up,up,up]);
    }
  };
  const position = (u,v) => [x+u*width,z+v*depth];
  const stroke = (a,b,half) => {
    const dx = b[0]-a[0], dz = b[1]-a[1], length = Math.hypot(dx,dz);
    const du = -dz/length*half, dv = dx/length*half;
    const count = Math.ceil(Math.hypot(dx*width,dz*depth)/1.5);
    const at = (i,side) => position(a[0]+dx*i/count+du*side,a[1]+dz*i/count+dv*side);
    for (let i=0;i<count;i++) {
      const p = at(i,-1), q = at(i,1), s = at(i+1,1), t = at(i+1,-1);
      put(p,q,s,color);
      put(p,s,t,color);
    }
  };
  if (model === "warning") {
    for (const u of [-.32,-.11,.10,.31]) stroke([u-.09,-.38],[u+.09,.38],.045);
  } else if (model === "lane") {
    for (const u of [-.32,0,.32]) stroke([u-.11,0],[u+.11,0],.085);
  } else if (model === "crack") {
    const path = [[-.48,-.17],[-.26,.04],[-.10,-.04],[.15,.21],[.30,.12],[.47,.37]];
    for (let i=1;i<path.length;i++) stroke(path[i-1],path[i],.023);
    stroke(path[2],[.02,-.31],.015);
  } else {
    const random = randomFrom(mapGenerationSeed(mission,Math.imul(Math.round(x*8),8191)^Math.round(z*8)));
    const stain = Array.from({length:14},(_,i) => {
      const angle = i*TAU/14, radius = .32+random()*.16;
      return [Math.cos(angle)*radius,Math.sin(angle)*radius];
    });
    for (let i=0;i<stain.length;i++) {
      const [au,av] = stain[i], [bu,bv] = stain[(i+1)%stain.length];
      const middleA = position(au*.62,av*.62), middleB = position(bu*.62,bv*.62);
      const edgeA = position(au,av), edgeB = position(bu,bv);
      put([x,z],middleA,middleB,color);
      const fade = colorScale(color,1.22);
      put(middleA,edgeA,edgeB,fade);
      put(middleA,edgeB,middleB,fade);
    }
  }
}

function grassCoverAt(mission,index,x,z,up,coast,biome = vegetationBiome(mission),height = 0) {
  const basin = Math.sin(x*.020+z*.023+index*2.3)*Math.cos(z*.017-x*.005);
  const bank = mission.hazard && !mission.lava ? 1-smoothMotion(Math.max(0,coast)/64) : 0;
  const heat = mission.lava ? .21*(1-smoothMotion(Math.max(0,coast)/36)) : 0;
  const slope = (1-up)*2.35;
  if (biome) {
    const patches = Math.sin(x*.081-z*.059)*Math.cos(z*.072+x*.027);
    const altitude = smoothMotion((height-biome.grassLine+12)/12);
    return clamp((biome.cover+(basin*.72+patches*.28)*biome.patch+bank*biome.bank-heat-slope)*(1-altitude),0,1);
  }
  const climate = [.76,.91,.29,.82][index] ?? .73;
  const recovery = index===2 ? .31*Math.max(0,Math.sin(x*.022-z*.028+1.1)) : 0;
  return clamp(climate+basin*.36+bank*.21+recovery-heat-slope,0,1);
}

function groundAppearance(mission,index,surface,normals,paint) {
  const profile = terrainProfiles[index] ?? terrainProfiles[0];
  const fields = terrainFields(index), {ground,rock,hazard} = mission;
  const biome = vegetationBiome(mission);
  const coverAt = (x,z,i,j,coast) => grassCoverAt(mission,index,x,z,normals[j][i][1],coast,biome,
    biome ? surface.vertex(i,j) : 0);
  const earth = surface.z.map((z,j) => surface.x.map((x,i) => {
    if (mission.city) {
      const slope = clamp((1-normals[j][i][1])*6.5,0,1);
      const meadow = biome ? coverAt(x,z,i,j,Infinity) :
        lerp(.28,.96,smoothMotion(.5+Math.sin(x*.027+z*.016)*Math.cos(z*.024-x*.012)*.49));
      const tint = ground.map((value,k) => lerp(lerp(value*.79,[.315,.376,.247][k],meadow),rock[k]*.94,slope));
      return paintGround(paint,x,z,tint,[meadow*(1-slope),.36+(1-meadow)*.30,.16+slope*.37]);
    }
    const soil = [...profile.soil];
    for (const field of fields) {
      const [u,v] = landformPosition(field,x,z);
      const weight = smoothMotion(Math.max(0,1-u*u-v*v));
      for (let k=0;k<3;k++) soil[k]=lerp(soil[k],field.soil[k],weight);
    }
    const lowland = Math.sin(x*.033-z*.039+index)*Math.cos(z*.051+x*.026);
    const erosion = clamp((1-normals[j][i][1])*7.5,0,1);
    const distance = hazard ? liquidDistanceAt(mission,x,z) : Infinity;
    const coast = 1-smoothMotion(Math.max(0,distance)/18);
    soil[0] = clamp(soil[0]+lowland*.17-erosion*.37-coast*.23,0,1);
    soil[1] = clamp(soil[1]-lowland*.12+(mission.lava ? 0 : coast*.42)-erosion*.40,0,1);
    soil[2] = clamp(soil[2]+(mission.lava ? coast*.29 : 0),0,1);
    const color = ground.map((value,k) => lerp(value,rock[k]*(index===2 ? .86 : 1.03),erosion)*
      (.94+lowland*.09+soil[0]*.115-soil[1]*.11));
    const cover = coverAt(x,z,i,j,distance);
    const moss = landscapeFor(mission.biome)?.grass ?? [.214,.269,.134];
    const tint = color.map((value,k) => lerp(value,moss[k],cover*.24));
    return paintGround(paint,x,z,tint,[cover,soil[1],soil[2]]);
  }));
  return (mesh,cell,corners) => {
    const start = mesh.length;
    mesh.reserve(start+3*VERTEX_SIZE);
    mesh.length += 3*VERTEX_SIZE;
    for (const [k,[i,j]] of corners.entries()) {
      const point = [surface.x[i],cell.flat ? -.10 : surface.vertex(i,j),surface.z[j]];
      const [nx,ny,nz] = cell.flat ? [0,1,0] : normals[j][i];
      const natural = cell.material === MATERIAL.earth ? earth[j][i] : null;
      const offset = start+k*VERTEX_SIZE;
      mesh.vertex(offset,point,natural?.color ?? cell.color,nx,ny,nz,cell.material);
      // Earth uses world-space UVs, leaving this attribute available for soil weights.
      if (natural) mesh.data.set(natural.soil,offset+10);
      // Signed distances interpolate exactly along both edges of a road,
      // including triangles spanning its full width. Suppress edges at junctions.
      if (cell.road) {
        const [cx,cz,w,d] = cell.road;
        const across = d>w ? point[0]-cx : point[2]-cz;
        const half = Math.min(w,d)*.5;
        mesh.data.set([half-across,-100,half+across],offset+10);
      }
    }
  };
}

const grassLod = {
  near:{tile:10,radius:5,cells:18,fadeStart:34,fadeEnd:48},
  far:{tile:20,radius:4,cells:24,fadeStart:49,fadeEnd:70}
};
const cityGrassLod = {
  near:{tile:10,radius:4,cells:26,fadeStart:24,fadeEnd:36},
  far:{tile:16,radius:5,cells:22,fadeStart:57,fadeEnd:76}
};
const PACKED_TERRAIN_VERTEX_BYTES = 24;

function packTerrainVertices(data) {
  const count = data.length/VERTEX_SIZE;
  const vertices = new Uint8Array(count*PACKED_TERRAIN_VERTEX_BYTES);
  const view = new DataView(vertices.buffer);
  for (let i=0;i<count;i++) {
    const source = i*VERTEX_SIZE, offset = i*PACKED_TERRAIN_VERTEX_BYTES;
    for (let axis=0;axis<3;axis++) {
      view.setFloat32(offset+axis*4,data[source+axis],true);
      vertices[offset+12+axis] = Math.round(clamp(data[source+3+axis],0,1)*255);
      view.setInt8(offset+16+axis,Math.round(clamp(data[source+6+axis],-1,1)*127));
      vertices[offset+20+axis] = Math.round(clamp(data[source+10+axis],0,1)*255);
    }
    vertices[offset+15] = data[source+9];
  }
  return vertices;
}

const grassTriangle = [0,1,4];
const grassBentBlade = [0,1,2,0,2,3,3,2,4];
const grassVertexWords = PACKED_TERRAIN_VERTEX_BYTES/4;
const grassRootLength = Math.sqrt(1+.52**2+.19**2);
const grassShoulderY = .19+.61*.67;
const grassShoulderLength = Math.sqrt(1+.42**2+grassShoulderY**2);
const grassTipY = .19+.67;
const grassTipLength = Math.sqrt(1+grassTipY**2);

function grassByte(value) {
  return Math.round(clamp(Math.fround(value),0,1)*255);
}

class GrassTileMesh {
  constructor(material) {
    this.material = material;
    this.words = new Uint32Array(512);
    this.length = 0;
    this.corners = new Uint32Array(5*grassVertexWords);
    this.cornerBytes = new Uint8Array(this.corners.buffer);
    this.positions = new DataView(this.corners.buffer);
    this.min = [Infinity,Infinity,Infinity];
    this.max = [-Infinity,-Infinity,-Infinity];
  }

  corner(index,x,y,z,nx,ny,nz,normalLength,level,height) {
    const offset = index*PACKED_TERRAIN_VERTEX_BYTES;
    x = Math.fround(x);
    y = Math.fround(y);
    z = Math.fround(z);
    this.positions.setFloat32(offset,x,true);
    this.positions.setFloat32(offset+4,y,true);
    this.positions.setFloat32(offset+8,z,true);
    const scaledX = nx/normalLength*127, scaledY = ny/normalLength*127, scaledZ = nz/normalLength*127;
    let byteX = Math.round(scaledX), byteY = Math.round(scaledY), byteZ = Math.round(scaledZ);
    // At a byte rounding boundary, preserve the original length and float32 rounding.
    if (Math.abs(scaledX-byteX)>.49999 || Math.abs(scaledY-byteY)>.49999 || Math.abs(scaledZ-byteZ)>.49999) {
      const length = Math.hypot(nx,ny,nz);
      byteX = Math.round(Math.fround(nx/length)*127);
      byteY = Math.round(Math.fround(ny/length)*127);
      byteZ = Math.round(Math.fround(nz/length)*127);
    }
    this.cornerBytes[offset+16] = byteX;
    this.cornerBytes[offset+17] = byteY;
    this.cornerBytes[offset+18] = byteZ;
    this.cornerBytes[offset+21] = grassByte(level);
    this.cornerBytes[offset+22] = grassByte(height*level);
    const {min,max} = this;
    min[0] = Math.min(min[0],x);
    min[1] = Math.min(min[1],y);
    min[2] = Math.min(min[2],z);
    max[0] = Math.max(max[0],x);
    max[1] = Math.max(max[1],y);
    max[2] = Math.max(max[2],z);
  }

  blade(x,y,z,dx,dz,bend,width,height,color,shade,rank,bent) {
    // The horizontal normal combines a unit bearing with its perpendicular.
    this.corner(0,x+dz*width,y,z-dx*width,dx-dz*.52,.19,dz+dx*.52,grassRootLength,0,height);
    this.corner(1,x-dz*width,y,z+dx*width,dx+dz*.52,.19,dz-dx*.52,grassRootLength,0,height);
    if (bent) {
      const shoulderX = x+dx*bend*.61*.61, shoulderZ = z+dz*bend*.61*.61;
      const shoulderY = y+height*.61, shoulderWidth = width*.63;
      this.corner(2,shoulderX-dz*shoulderWidth,shoulderY,shoulderZ+dx*shoulderWidth,
        dx+dz*.42,grassShoulderY,dz-dx*.42,grassShoulderLength,.61,height);
      this.corner(3,shoulderX+dz*shoulderWidth,shoulderY,shoulderZ-dx*shoulderWidth,
        dx-dz*.42,grassShoulderY,dz+dx*.42,grassShoulderLength,.61,height);
    }
    this.corner(4,x+dx*bend,y+height,z+dz*bend,dx,grassTipY,dz,grassTipLength,1,height);
    const layout = bent ? grassBentBlade : grassTriangle;
    const needed = this.length+layout.length*grassVertexWords;
    if (needed>this.words.length) {
      const words = new Uint32Array(this.words.length*2);
      words.set(this.words);
      this.words = words;
    }
    const red = grassByte(color[0]*shade), green = grassByte(color[1]*shade), blue = grassByte(color[2]*shade);
    const visibility = grassByte(rank);
    for (const index of layout) {
      const offset = index*PACKED_TERRAIN_VERTEX_BYTES;
      this.cornerBytes[offset+12] = red;
      this.cornerBytes[offset+13] = green;
      this.cornerBytes[offset+14] = blue;
      this.cornerBytes[offset+15] = this.material;
      this.cornerBytes[offset+20] = visibility;
      const first = index*grassVertexWords;
      for (let word=0;word<grassVertexWords;word++) this.words[this.length++] = this.corners[first+word];
    }
  }

  finish() {
    const count = this.length/grassVertexWords, {min,max} = this;
    const vertices = new Uint8Array(this.words.slice(0,this.length).buffer);
    const center = min.map((v,i) => (v+max[i])*.5);
    if (count) for (const axis of [0,2]) {
      min[axis] -= .30;
      max[axis] += .30;
    }
    return {vertices,count,bounds:{min,max,center}};
  }
}

const GRASS_RETAINED_TILE_BYTES = 4*1024*1024;
const GRASS_RETAINED_TILE_LIMIT = 128;
const GRASS_SLOPE_SAMPLE_SPAN = 1.4;

class GrassCoverField {
  constructor(mission,index,surface,solids,near = false,paint = null) {
    this.mission = mission;
    this.index = index;
    this.surface = surface;
    this.biome = vegetationBiome(mission);
    this.paint = paint;
    if (mission.cityGeography?.mayHaveWater && surface instanceof GroundGrid) {
      // The same normal sampler uses the raw height function on known dry tiles.
      this.drySurface = {heightAt:surface.rawHeightAt.bind(surface),normalAt:surface.normalAt};
    }
    this.solids = solids;
    this.paths = [...mission.roads,...(mission.crossings ?? [])];
    this.near = near;
    this.lod = (mission.city ? cityGrassLod : grassLod)[near ? "near" : "far"];
    this.tiles = new Map();
    this.retained = new Map();
    this.retainedBytes = 0;
    this.count = 0;
    this.cell = "";
  }

  update(x,z,stats) {
    const {tile:span,radius} = this.lod;
    const cx = Math.floor(x/span), cz = Math.floor(z/span), cell = cx+":"+cz;
    if (cell===this.cell) return false;
    this.cell = cell;
    this.prefetchCell = null;
    this.count = 0;
    const previous = this.tiles, retained = this.retained;
    this.tiles = new Map();
    for (let iz=cz-radius;iz<=cz+radius;iz++) {
      for (let ix=cx-radius;ix<=cx+radius;ix++) {
        const key = ix+":"+iz;
        if (!this.coversCell(ix-cx,iz-cz)) continue;
        let tile = previous.get(key);
        if (tile) {
          if (stats) stats.grassTileHits = (stats.grassTileHits ?? 0)+1;
        } else {
          tile = retained.get(key);
          if (tile) {
            retained.delete(key);
            this.retainedBytes -= tile.vertices.byteLength;
            const prefetched = this.prefetched?.delete(key);
            if (stats) {
              const kind = prefetched ? "grassTilePrefetched" : "grassTileRestored";
              stats[kind] = (stats[kind] ?? 0)+1;
            }
          } else if (this.prefetchWork?.key===key) {
            tile = this.fillTileRows(this.prefetchWork,this.lod.cells);
            this.prefetchWork = null;
            if (stats) stats.grassTileResumed = (stats.grassTileResumed ?? 0)+1;
          } else {
            tile = this.makeTile(ix,iz,span);
            if (stats) stats.grassTileMisses = (stats.grassTileMisses ?? 0)+1;
          }
        }
        this.tiles.set(key,tile);
        this.count += tile.count;
      }
    }
    // Retained tiles belong to this terrain and never enter its active draw window.
    for (const [key,tile] of previous) {
      if (this.tiles.has(key)) continue;
      retained.set(key,tile);
      this.retainedBytes += tile.vertices.byteLength;
    }
    this.trimRetained();
    return true;
  }

  coversCell(x,z) {
    const {tile:span,fadeEnd} = this.lod;
    const dx = Math.max(0,Math.abs(x)-1)*span, dz = Math.max(0,Math.abs(z)-1)*span;
    if (dx*dx+dz*dz>=(fadeEnd+.5)**2) return false;
    if (!this.mission.city || this.near) return true;
    // Omit coarse tiles wholly inside the detailed coverage for the entire camera cell.
    const farX = (Math.abs(x)+1)*span, farZ = (Math.abs(z)+1)*span;
    return farX*farX+farZ*farZ>=(cityGrassLod.near.fadeStart-.5)**2;
  }

  trimRetained() {
    const retained = this.retained;
    while (this.retainedBytes>GRASS_RETAINED_TILE_BYTES || retained.size>GRASS_RETAINED_TILE_LIMIT) {
      const oldest = retained.keys().next().value;
      this.retainedBytes -= retained.get(oldest).vertices.byteLength;
      retained.delete(oldest);
      this.prefetched?.delete(oldest);
    }
  }

  cancelPrefetch() {
    this.prefetchWork = null;
    this.prefetchCell = null;
  }

  prefetch(x,z,deadline) {
    const {tile:span,radius} = this.lod;
    const cx = Math.floor(x/span), cz = Math.floor(z/span), cell = cx+":"+cz;
    if (cell===this.cell) {
      this.cancelPrefetch();
      return null;
    }
    if (cell!==this.prefetchCell) {
      this.prefetchCell = cell;
      this.prefetchOffset = 0;
      const work = this.prefetchWork;
      if (work && (Math.abs(work.ix-cx)>radius || Math.abs(work.iz-cz)>radius ||
          !this.coversCell(work.ix-cx,work.iz-cz))) this.prefetchWork = null;
    }
    const width = 2*radius+1;
    // Visit each tile once per prediction, even when the retained cache evicts it.
    while (!this.prefetchWork && this.prefetchOffset<width*width) {
      const offset = this.prefetchOffset++;
      const ix = cx-radius+offset%width, iz = cz-radius+Math.floor(offset/width);
      if (!this.coversCell(ix-cx,iz-cz)) continue;
      const key = ix+":"+iz;
      if (this.tiles.has(key) || this.retained.has(key)) continue;
      this.prefetchWork = this.startTile(ix,iz,span);
      this.prefetchWork.key = key;
    }
    const work = this.prefetchWork;
    if (!work) return null;
    while (deadline.timeRemaining()>=.75) {
      const tile = this.fillTileRows(work,1);
      if (tile) {
        this.retained.set(work.key,tile);
        this.retainedBytes += tile.vertices.byteLength;
        (this.prefetched ??= new Set()).add(work.key);
        this.prefetchWork = null;
        this.trimRetained();
        return "ready";
      }
    }
    return "partial";
  }

  makeTile(ix,iz,span) {
    return this.fillTileRows(this.startTile(ix,iz,span),this.lod.cells);
  }

  startTile(ix,iz,span) {
    const {mission,index,near} = this;
    const random = randomFrom(mapGenerationSeed(mission,Math.imul(ix+413,73856093)^Math.imul(iz+719,19349663)^Math.imul(index+1,83492791)));
    const mesh = new GrassTileMesh(near ? MATERIAL.grassBlade : MATERIAL.grassCarpet);
    const minX = ix*span, minZ = iz*span, maxX = (ix+1)*span, maxZ = (iz+1)*span;
    const city = mission.cityGeography;
    const pad = GRASS_SLOPE_SAMPLE_SPAN;
    const dryCity = Boolean(this.drySurface && !city.mayHaveWater(minX-pad,minZ-pad,maxX+pad,maxZ+pad));
    // The city road index pads beyond the grass exclusion distance.
    const checkRoads = city && (city.mayHaveRoads?.(minX,minZ,maxX,maxZ) ?? true);
    const paths = this.paths.length ? this.paths.filter(([x,z,width,depth]) =>
      Math.max(minX-x,x-maxX) <= width*.5+.60 && Math.max(minZ-z,z-maxZ) <= depth*.5+.60) : this.paths;
    const solids = grassTileSolids(this.solids,minX,minZ,maxX,maxZ);
    return {ix,iz,span,random,mesh,dryCity,checkRoads,paths,solids,row:0};
  }

  fillTileRows(work,rows) {
    const {mission,index,near,biome,paint} = this;
    const {ix,iz,span,random,mesh,dryCity,checkRoads,paths,solids} = work;
    const minX = ix*span, minZ = iz*span;
    const surface = dryCity ? this.drySurface : this.surface;
    const city = mission.cityGeography, world = missionRadius(mission);
    const {cells} = this.lod, step = span/cells;
    const end = Math.min(work.row+rows,cells);
    for (let row=work.row;row<end;row++) {
      for (let column=0;column<cells;column++) {
        const x=minX+(column+random())*step, z=minZ+(row+random())*step;
        if (Math.max(Math.abs(x),Math.abs(z))>world-1 || (!dryCity && hazardAt(mission,x,z)) ||
          (checkRoads && city.roadBuffer(x,z,2.8)) ||
          paths.some(([a,b,w,d]) => Math.abs(x-a)<w*.5+.60 && Math.abs(z-b)<d*.5+.60)) continue;
        const shore = mission.hazard ? (dryCity ? 0 : liquidDistanceAt(mission,x,z)) : Infinity;
        if (shore<(mission.lava ? 3 : .48)) continue;
        const naturalCover = grassCoverAt(mission,index,x,z,surface.normalAt(x,z,GRASS_SLOPE_SAMPLE_SPAN)[1],shore,
          biome,biome ? surface.heightAt(x,z) : 0);
        const cover = paint ? paintedCover(paint,x,z,naturalCover,false) : naturalCover;
        const cluster = .94+.16*Math.sin(x*.89+z*.36)*Math.sin(z*.72-x*.48);
        const density = biome || cover !== naturalCover ? smoothMotion((cover-.12)/.68) : city ? lerp(.42,.93,smoothMotion(cover)) :
          mission.lava ? smoothMotion((cover-.24)/.65) : smoothMotion((cover-.16)/.54);
        if (random()>density*cluster ||
          solids?.some(({min,max}) => x>min[0]-.48 && x<max[0]+.48 && z>min[2]-.48 && z<max[2]+.48)) continue;
        const habitat = biome?.habitat ?? (city ? "meadow" : index===2 ? "ash" :
          shore<37 || index===1 ? "marsh" : cover>.75 ? "meadow" : "dry");
        const patch = meadowGrowth(x,z);
        const height = lerp(city ? .29 : .24,habitat==="marsh" ? .67 : habitat==="ash" ? .43 : city ? .61 : .55,patch);
        const young = floraPalettes[habitat].grass;
        const mature = landscapeFor(habitat)?.ground ?? [.47,.395,.171];
        const dry = .5+.5*Math.sin(x*.31-z*.15)*Math.cos(z*.18+x*.12);
        const mix = smoothMotion((dry-.39)/.56)*.58+patch*.12;
        const color = young.map((v,k) => lerp(v,mature[k],mix));
        meadowBlades(mesh,surface,x,z,height,color,random,near,Boolean(city));
      }
    }
    work.row = end;
    if (end===cells) return mesh.finish();
    return null;
  }
}

function meadowGrowth(x,z) {
  return clamp(.50+.29*Math.sin(x*.54+z*.36)*Math.cos(z*.41-x*.17)
    +.20*Math.sin(x*.22-z*.18)*Math.cos(z*.29+x*.21),0,1);
}

// Retain the full perimeter so neighboring patches and LODs share the same terrain edge.
function simplifyGround(surface, cells, emit, tile, limit, tolerance) {
  const mesh = new Mesh();
  const {x: xs, z: zs} = surface;
  const patch = (a,b,c,d) => {
    const first = cells[c][a], flat = first.flat;
    if (b-a === 1 && d-c === 1) {
      emit(mesh,first,[[a,c],[a,d],[b,d]]);
      emit(mesh,first,[[a,c],[b,d],[b,c]]);
      return;
    }
    const mx = (a+b)>>1, mz = (c+d)>>1;
    if (b-a > 2 && d-c > 2 && Math.max(b-a,d-c) <= limit) {
      const center = [xs[mx],surface.vertex(mx,mz),zs[mz]], color = [0,0,0];
      let merge = true;
      for (let j=c;j<d && merge;j++) {
        for (let i=a;i<b;i++) {
          const cell = cells[j][i];
          if (cell.material !== first.material || cell.color.some((v,k) => Math.abs(v-first.color[k]) > .09)) {
            merge = false;
            break;
          }
          for (let k=0;k<3;k++) color[k] += cell.color[k];
        }
      }
      for (let j=c+1;j<d && merge && !flat;j++) {
        for (let i=a+1;i<b;i++) {
          if (i === mx && j === mz) continue;
          const dx = xs[i]-center[0], dz = zs[j]-center[2];
          const edgeX = dx < 0 ? a : b, edgeZ = dz < 0 ? c : d;
          const fx = dx/(xs[edgeX]-center[0]), fz = dz/(zs[edgeZ]-center[2]);
          const f = Math.max(fx,fz);
          let height;
          if (fx > fz) {
            const z = center[2]+dz/f, k = surface.lowerAxis(zs,z);
            height = lerp(surface.vertex(edgeX,k),surface.vertex(edgeX,k+1),(z-zs[k])/(zs[k+1]-zs[k]));
          } else {
            const x = center[0]+dx/f, k = surface.lowerAxis(xs,x);
            height = lerp(surface.vertex(k,edgeZ),surface.vertex(k+1,edgeZ),(x-xs[k])/(xs[k+1]-xs[k]));
          }
          if (Math.abs(lerp(center[1],height,f)-surface.vertex(i,j)) > tolerance) {
            merge = false;
            break;
          }
        }
      }
      if (merge) {
        const cell = {...first,color:colorScale(color,1/((b-a)*(d-c)))};
        const edge = (i,j,k,l) => emit(mesh,cell,[[mx,mz],[i,j],[k,l]]);
        for (let j=c;j<d;j++) { edge(a,j,a,j+1); edge(b,j+1,b,j); }
        for (let i=a;i<b;i++) { edge(i,d,i+1,d); edge(i+1,c,i,c); }
        return;
      }
    }
    if (b-a >= d-c) {
      patch(a,mx,c,d);
      patch(mx,b,c,d);
    } else {
      patch(a,b,c,mz);
      patch(a,b,mz,d);
    }
  };
  patch(tile.a,tile.b,tile.c,tile.d);
  return mesh.vertices;
}

function drawBoulder(mesh,surface,x,z,size,stone,random) {
  const floor = surface.heightAt(x,z);
  const phase = random()*TAU;
  const aspect = .64+random()*.51;
  const height = size*(.29+random()*.45);
  const base = [], shoulders = [];
  for (let i=0;i<5;i++) {
    const angle = phase+i*TAU/5+(random()-.5)*.22;
    const radius = size*(.72+random()*.28);
    const dx = Math.cos(angle)*radius, dz = Math.sin(angle)*radius*aspect;
    const y = surface.heightAt(x+dx,z+dz);
    base.push([x+dx,y-.045,z+dz]);
    shoulders.push([x+dx*.72,lerp(floor,y,.4)+height*(.35+random()*.46),z+dz*.72]);
  }
  const summit = [x+(random()-.5)*size*.64,floor+height,z+(random()-.5)*size*.57];
  for (let i=0;i<5;i++) {
    const j = (i+1)%5;
    mesh.quad(base[i],shoulders[i],shoulders[j],base[j],colorScale(stone,.71+random()*.24));
    mesh.triangle(shoulders[i],summit,shoulders[j],colorScale(stone,.94+random()*.18));
  }
}

const floraPalettes = {
  ...landscapes,
  dry: {grass:[.40,.37,.20], leaf:[.29,.32,.185], wood:[.245,.212,.156]},
  marsh: {grass:[.28,.40,.23], leaf:[.224,.358,.211], wood:[.205,.212,.147]},
  heath: {grass:[.33,.39,.22], leaf:[.225,.317,.191], wood:[.231,.224,.164]},
  ash: {grass:[.32,.276,.184], leaf:[.237,.259,.168], wood:[.204,.172,.144]},
  meadow: {grass:[.33,.43,.19], leaf:[.26,.36,.185], wood:[.23,.21,.14]}
};

const floraSites = [
  [[-31,-170,19,34,"dry",82],[51,-13,48,49,"dry",123],[80,62,45,37,"heath",125],
    [-126,122,49,52,"heath",115],[-78,-152,41,37,"dry",87],[-69,1,55,60,"heath",94],
    [146,163,46,47,"dry",73]],
  [[-138,-46,37,23,"marsh",166],[34,-57,53,23,"marsh",182],[110,67,48,27,"marsh",145],
    [-60,62,49,25,"marsh",159],[53,15,18,17,"marsh",71],[-43,-5,13,13,"marsh",53],
    [74,-122,53,54,"heath",118],[-148,148,54,60,"heath",106]],
  [[-112,-158,44,46,"ash",68],[90,-61,57,21,"ash",62],[-129,76,42,23,"ash",48],
    [102,146,47,36,"ash",64],[35,-118,38,39,"dry",58],[-52,155,53,49,"ash",69]],
  [[-35,-1082,39,95,"heath",200],[-720,-666,95,82,"dry",160],[678,-580,92,80,"dry",157],
    [-426,-109,138,48,"marsh",345],[478,140,126,41,"marsh",316],[59,18,59,49,"marsh",129],
    [520,269,108,74,"heath",215],[-628,614,115,87,"heath",254],[111,966,105,72,"dry",168],
    [140,-509,147,105,"dry",133],[-763,188,198,76,"marsh",164],[291,455,176,112,"heath",170],
    [-374,822,187,144,"heath",169]]
];

function grassFlex(mesh,start,root,height) {
  for (let i=start;i<mesh.length;i+=VERTEX_SIZE) {
    const flex = clamp((mesh.data[i+1]-root)/height,0,1);
    mesh.data[i+11] = flex*flex*Math.min(1.4,height);
    for (let k=3;k<=5;k++) mesh.data[i+k] *= .65+flex*.46;
  }
}

function meadowBlades(mesh,surface,x,z,height,color,random,near,city) {
  const phase = random()*TAU, count = (city ? (near ? 3 : 2) : near ? 6 : 5)+Math.floor(random()*3);
  for (let i=0;i<count;i++) {
    const bearing = phase+i*2.399+random()*.43, dx=Math.cos(bearing), dz=Math.sin(bearing);
    const spread = lerp(.05,.23,random());
    const px=x+dx*spread, pz=z+dz*spread;
    const y = surface.heightAt(px,pz)-.027;
    const h = height*lerp(.51,1.31,random()), bend=h*lerp(.25,.78,random());
    const width = lerp(.013,near ? .031 : city ? .052 : .039,random());
    const shade = lerp(.68,1.23,random());
    // Both sides and all segments of a blade share one stable visibility rank.
    const rank = ((Math.imul(Math.round(px*8192),73856093)^Math.imul(Math.round(pz*8192),19349663))>>>0)/4294967296;
    // Reuse the blade rank for independent variation without advancing the tile RNG.
    const mature = !city && near && (rank*31)%1 > .89;
    const length = h*(mature ? 1.41 : .78+.33*((rank*17)%1));
    const straw = (rank*23)%1>.84;
    const pigment = straw ? [.52,.42,.216] : color;
    mesh.blade(px,y,pz,dx,dz,mature ? bend*.63 : bend,city ? width : width*(near ? .78 : .94),
      length,pigment,shade,rank,near && length>=(city ? .49 : .32));
  }
}

function grassTuft(mesh,plant,random) {
  const {x,y,z,size,habitat} = plant;
  const wet = habitat === "marsh", color = floraPalettes[habitat].grass;
  const count = 8+Math.floor(random()*4);
  for (let i=0;i<count;i++) {
    const angle = i*TAU/count+random()*.76, dx = Math.cos(angle), dz = Math.sin(angle);
    const foot = random()*.30*size, height = size*(.43+random()*.63);
    const width = size*(.013+random()*.030), bend = (.15+random()*.42)*size;
    const root = [x+dx*foot,y-.025,z+dz*foot];
    const middle = [root[0]+dx*bend*.38,root[1]+height*.61,root[2]+dz*bend*.38];
    const tip = [root[0]+dx*bend,root[1]+height,root[2]+dz*bend];
    const edge = (p,w) => [p[0]-dz*w,p[1],p[2]+dx*w];
    const start = mesh.length;
    const tint = colorScale(color,.69+random()*.62);
    if (i%4===0) {
      const crease = [middle[0]+dx*width*.46,middle[1],middle[2]+dz*width*.46];
      for (const side of [-1,1]) {
        const turn = colorScale(tint,side<0 ? .85 : 1.11);
        mesh.quad(root,edge(root,side*width),edge(middle,side*width*.62),crease,turn,MATERIAL.grass);
        mesh.triangle(crease,edge(middle,side*width*.62),tip,turn,MATERIAL.grass);
      }
    } else {
      mesh.quad(edge(root,-width),edge(root,width),edge(middle,width*.58),edge(middle,-width*.58),tint,MATERIAL.grass);
      mesh.triangle(edge(middle,-width*.58),edge(middle,width*.58),tip,tint,MATERIAL.grass);
    }
    if ((wet || habitat==="dry") && i%5===0) {
      const seed = [tip[0]+dx*.045,tip[1]+height*.19,tip[2]+dz*.045];
      const center = tip.map((v,k) => lerp(v,seed[k],.53));
      const color = wet ? [.46,.33,.17] : [.58,.48,.26];
      for (const side of [-1,1]) {
        mesh.triangle(tip,edge(center,side*width*.92),seed,color,MATERIAL.grass);
        mesh.triangle(tip,[center[0]+side*dx*width*.82,center[1],center[2]+side*dz*width*.82],seed,
          colorScale(color,.85),MATERIAL.grass);
      }
    }
    grassFlex(mesh,start,root[1],height);
  }
}

function drawUnderstory(mesh,plant,random) {
  const {x,y,z,size,kind,habitat} = plant;
  const palette = floraPalettes[habitat].grass;
  const first = mesh.length, turn = random()*TAU;
  if (kind === "flowers") {
    const bouquet = [[.68,.61,.26],[.59,.47,.53],[.67,.66,.53]];
    const petals = bouquet[Math.floor(random()*bouquet.length)];
    for (let i=0;i<5;i++) {
      const angle = turn+i*2.399, dx=Math.cos(angle), dz=Math.sin(angle);
      const r = size*lerp(.12,.37,random()), h=size*lerp(.43,1.20,random());
      const top = [x+dx*r,y+h,z+dz*r], foot = [x+dx*r*.18,y-.02,z+dz*r*.18];
      mesh.triangle([foot[0]-.013,foot[1],foot[2]],[foot[0]+.013,foot[1],foot[2]],top,palette,MATERIAL.grass);
      const bud = size*lerp(.045,.088,random());
      const cup = [top[0],top[1]+bud*.14,top[2]];
      for(let p=0;p<5;p++) {
        const a = turn+p*TAU/5;
        const point = (offset,scale) => [top[0]+Math.cos(a+offset)*bud*scale,top[1]+bud*scale*.38,top[2]+Math.sin(a+offset)*bud*scale];
        mesh.triangle(cup,point(-.44,.83),point(.44,1),colorScale(petals,lerp(.86,1.14,random())),MATERIAL.grass);
      }
    }
  } else if (kind==="weed") {
    for (let i=0;i<7;i++) {
      const angle = turn+2.4*i, u = Math.cos(angle), v = Math.sin(angle);
      const reach = size*(.43+.64*random()), h = size*(.25+.78*random());
      const point = (r,w,lift) => [x+u*r*reach-v*w,y+lift*h,z+v*r*reach+u*w];
      const leaf = colorScale(palette,.84+.55*random());
      const base = point(0,0,-.04), mid = point(.48,0,.81), tip = point(1,0,.63);
      for (const side of [-1,1]) {
        mesh.quad(base,point(.46,side*size*.14,.69),tip,mid,leaf,MATERIAL.grass);
      }
    }
  } else {
    for (let i=0;i<6;i++) {
      const a = turn+i*TAU/6, dx=Math.cos(a), dz=Math.sin(a);
      const reach = size*lerp(.71,1.09,random()), h = size*lerp(.46,.71,random());
      const axis = (t,side = 0) => [x+dx*reach*t-dz*side,y+h*Math.sin(t*1.95),z+dz*reach*t+dx*side];
      mesh.triangle(axis(0,-.017),axis(.02,.017),axis(.58),colorScale(palette,.83),MATERIAL.grass);
      for (let row=1;row<=6;row++) {
        const t = row/7, span = Math.sin(Math.PI*(t+.093))*.18*size;
        for (const side of [-1,1]) {
          mesh.triangle(axis(t-.075),axis(t+.073),axis(t+.13,span*side),
            colorScale(palette,lerp(.76,1.19,random())),MATERIAL.grass);
        }
      }
    }
  }
  grassFlex(mesh,first,y-.02,size);
}

// The leaf atlas uses red and alpha; turf keeps independent green and blue channels.
const leafAtlasRegions = {tree:[0,0,.5,.5],birch:[0,.5,.5,.5],pine:[.5,0,.5,1]};
const LEAF_ATLAS_INSET = 1/128;

function leafSpray(mesh,a,b,c,d,tint,normal,species,mirror = false) {
  const start = mesh.length;
  const second = start+VERTEX_SIZE, third = second+VERTEX_SIZE;
  const fourth = third+VERTEX_SIZE, fifth = fourth+VERTEX_SIZE, sixth = fifth+VERTEX_SIZE;
  mesh.length = sixth+VERTEX_SIZE;
  mesh.reserve(mesh.length);
  const [nx,ny,nz] = normal, {data} = mesh;
  mesh.vertex(start,a,tint,nx,ny,nz,MATERIAL.leaves);
  mesh.vertex(second,b,tint,nx,ny,nz,MATERIAL.leaves);
  mesh.vertex(third,c,tint,nx,ny,nz,MATERIAL.leaves);
  mesh.vertex(sixth,d,tint,nx,ny,nz,MATERIAL.leaves);
  const [u,v,w,h] = leafAtlasRegions[species], inset = LEAF_ATLAS_INSET;
  const left = u+(mirror ? w-inset : inset), right = u+(mirror ? inset : w-inset);
  const foot = v+inset, tip = v+h-inset;
  data[start+10] = left;
  data[start+11] = foot;
  data[second+10] = right;
  data[second+11] = foot;
  data[third+10] = right;
  data[third+11] = tip;
  data[sixth+10] = left;
  data[sixth+11] = tip;
  for (const k of [start,second,third,sixth]) data[k+12] = 0;
  // Triangle order is A, B, C, A, C, D.
  data.copyWithin(fourth,start,second);
  data.copyWithin(fifth,third,fourth);
}

function leafCrown(mesh,center,radius,height,tint,seed,lod,pointed = false) {
  if (lod===0) {
    shrubSprays(mesh,center,radius,height,tint,seed);
    return;
  }
  const random = randomFrom(seed);
  const phase = random()*TAU;
  const [x,y,z] = center;
  const facets = lod===1 ? 6 : 5;
  const rim = [], base = [];
  const bottom = [x,y-height*.44,z];
  const top = [x+radius*.09,y+height*(pointed ? .85 : .65),z-radius*.068];
  for (let i=0;i<facets;i++) {
    const a = phase+i*TAU/facets, r = radius*(.83+random()*.19);
    const dx = Math.cos(a)*r, dz = Math.sin(a)*r;
    rim.push([x+dx,y+height*(random()*.20-.17),z+dz]);
    base.push([x+dx*.63,y-height*(.26+random()*.12),z+dz*.63]);
  }
  const normal = p => normalized([(p[0]-x)/radius,(p[1]-y)/height,(p[2]-z)/radius]);
  for (let i=0;i<facets;i++) {
    const j = (i+1)%facets, c = colorScale(tint,.92+random()*.15);
    const ni=normal(rim[i]), nj=normal(rim[j]), bi=normal(base[i]), bj=normal(base[j]);
    mesh.triangle(top,rim[j],rim[i],colorScale(c,1.09),MATERIAL.foliage,[[0,1,0],nj,ni]);
    mesh.quad(rim[i],rim[j],base[j],base[i],colorScale(c,.88),MATERIAL.foliage,[ni,nj,bj,bi]);
    mesh.triangle(bottom,base[i],base[j],colorScale(c,.69),MATERIAL.foliage,[[0,-1,0],bi,bj]);
  }
}

function shrubSprays(mesh,[x,y,z],radius,height,tint,seed) {
  const phase = randomFrom(seed)()*TAU;
  for (let ring=0;ring<3;ring++) {
    const count = ring===2 ? 4 : 6;
    for (let i=0;i<count;i++) {
      const random = randomFrom(seed^Math.imul(i+1+ring*11,0x9e3779b1));
      const angle = phase+(i+.42*ring)*TAU/count+(random()-.5)*.40;
      const dx = Math.cos(angle), dz = Math.sin(angle);
      const reach = (ring===2 ? .55 : .99)*lerp(.87,1.20,random());
      const level = -.34+ring*.31+(random()-.5)*.18;
      const lift = .08+random()*.55+ring*.066;
      const width = lerp(.39,.63,random())*(ring===2 ? .75 : 1);
      const roll = (random()-.5)*.54;
      const point = (r,w,h) => [x+radius*(dx*r-dz*w),y+height*(h+w*roll),z+radius*(dz*r+dx*w)];
      const normal = normalized([dx,.43+ring*.16,dz]);
      leafSpray(mesh,point(.12,-width,level),point(.12,width,level),
        point(reach,width,level+lift),point(reach,-width,level+lift),
        colorScale(tint,lerp(.79,1.31,random())*(.84+ring*.09)),normal,"tree");
    }
  }
}

function crownLobe(mesh,[x,y,z],radius,height,tint,bearing,species,cards,random) {
  for (let i=0;i<cards;i++) {
    const angle = bearing+i*2.18+(random()-.5)*.49;
    const dx = Math.cos(angle), dz = Math.sin(angle), width = radius*lerp(.81,1.04,random());
    const tilt = radius*(i===1 ? 1.24 : i===2 ? .77 : .49)*lerp(.87,1.12,random());
    const rise = height*(i===1 ? .70 : 1)*lerp(.84,1.11,random());
    const leanX = -dz*tilt*.5, leanZ = dx*tilt*.5;
    const roll = width*(random()-.5)*.40, upper = width*lerp(.74,.97,random());
    const scale = 1/Math.hypot(rise,tilt);
    leafSpray(mesh,
      [x-dx*width-leanX,y-rise*.55-roll,z-dz*width-leanZ],
      [x+dx*width-leanX,y-rise*.55+roll,z+dz*width-leanZ],
      [x+dx*upper+leanX,y+rise*.45+roll*.71,z+dz*upper+leanZ],
      [x-dx*upper+leanX,y+rise*.45-roll*.83,z-dz*upper+leanZ],
      colorScale(tint,lerp(.83,1.13,random())),[dz*rise*scale,tilt*scale,-dx*rise*scale],species,random()<.5);
  }
}

function foldedTreeLeaf(mesh,origin,angle,length,birch,tint,random) {
  const [x,y,z] = origin, dx = Math.cos(angle)*length, dz = Math.sin(angle)*length;
  const side = lerp(.29,.42,random()), rise = length*lerp(-.34,.38,random());
  const middle = birch ? .34 : .48;
  const ax = x+dx*middle, az = z+dz*middle, ay = y+rise*middle;
  const left = [ax-dz*side,ay-length*.09,az+dx*side];
  const right = [ax+dz*side,ay-length*.14,az-dx*side];
  const rib = [ax,ay+length*.12,az], tip = [x+dx,y+rise,z+dz];
  const shade = colorScale(tint,.86);
  mesh.triangle(origin,left,rib,tint,MATERIAL.foliage);
  mesh.triangle(left,tip,rib,tint,MATERIAL.foliage);
  mesh.triangle(origin,rib,right,shade,MATERIAL.foliage);
  mesh.triangle(rib,tip,right,shade,MATERIAL.foliage);
}

function forestImpostor(mesh,[x,y,z],width,height,tint,angle,species) {
  // Tilt the crossed cards so overhead views keep a canopy instead of seeing edges.
  for (let i=0;i<3;i++) {
    const a = angle+i*Math.PI/3, cos = Math.cos(a), sin = Math.sin(a);
    const dx = cos*width, dz = sin*width, shift = width*(i===1 ? -.45 : .45);
    const u = x-sin*shift, v = z+cos*shift;
    leafSpray(mesh,[x-dx,y,z-dz],[x+dx,y,z+dz],
      [u+dx*.84,y+height,v+dz*.84],[u-dx*.84,y+height,v-dz*.84],
      tint,[-sin*.82,.57,cos*.82],species,i===1);
  }
}

// Keep planted footprints and clearances stable across all LODs.
function forestHeight(kind,size,seed) {
  const age = smoothMotion((size-5)/6);
  const reach = kind==="pine" ? 2.03 : kind==="birch" ? 1.76 : 1.65;
  const variation = randomFrom(seed^0x4ab93)();
  return kind==="snag" ? size : Math.min(23,size*lerp(1.14,reach,Math.sqrt(age))*(.95+.10*variation));
}

// Poly Haven Pine Tree 01. Height in metres, then 12 pairs of radius
// in millimetres and sampled bark luminance around the trunk.
const pineProfiles = [
  [0.067,485,56,273,41,168,43,317,49,206,35,505,47,531,29,531,29,531,29,536,66,536,66,536,66],
  [0.16,223,43,202,49,167,47,185,36,118,31,327,39,352,42,603,44,615,49,631,36,631,34,528,39],
  [0.32,180,54,169,45,154,62,138,49,143,47,192,45,176,49,137,35,129,33,206,37,221,43,165,54],
  [0.61,143,68,143,68,135,54,131,50,137,53,133,65,122,54,114,60,122,38,125,46,131,45,133,62],
  [1.1,146,55,109,73,109,73,117,80,128,75,130,77,124,82,119,57,129,58,113,72,156,75,110,86],
  [1.57,118,58,103,78,92,55,112,107,95,91,105,74,107,74,109,69,108,62,117,77,119,86,117,87],
  [2.0,109,81,104,96,97,95,93,73,94,89,96,82,96,65,92,79,90,71,95,75,106,82,109,87],
  [3.8,90,111,90,102,90,112,90,88,90,80,90,96,90,132,90,99,90,97,90,94,90,84,90,123],
  [6.7,85,103,85,102,85,102,86,94,86,97,86,71,85,101,85,85,85,98,85,76,85,65,85,67],
  [9.8,66,73,66,84,66,67,66,72,66,70,66,65,66,54,66,53,66,64,66,58,66,65,66,72],
  [13.4,45,31,45,31,45,31,45,30,45,31,45,31,45,31,45,31,45,31,45,31,45,31,45,31],
  [16.9,29,30,29,28,29,32,29,38,29,43,28,35,28,26,28,26,28,42,28,39,28,28,29,30]
];

// Tree Stump 01, simplified to 154 faces. Millimetres and baked RGB.
const stumpPoints = [
  [-268,59,-489,104,84,62],[110,227,-157,106,81,50],[-410,35,449,77,64,44],[-248,116,328,78,64,45],[-513,-26,590,84,65,46],
  [-409,115,-103,109,97,71],[597,-184,-487,106,95,82],[301,-164,-748,94,79,61],[493,-49,6,91,82,75],[257,219,-133,107,95,78],
  [165,311,95,80,66,36],[151,243,254,78,60,40],[419,19,172,106,84,58],[-575,-170,808,62,48,28],[-362,214,84,83,69,42],
  [272,50,-430,122,96,72],[-46,12,357,90,75,57],[-787,-176,-427,111,91,70],[6,269,206,77,62,42],[43,342,-43,62,51,19],
  [-371,-14,621,69,56,40],[293,118,143,100,82,58],[-161,-191,828,120,98,72],[-274,-34,602,82,67,48],[16,152,-246,46,40,28],
  [459,-66,553,96,80,64],[453,-43,-399,112,96,70],[123,12,419,84,72,54],[-205,288,-77,77,64,33],[578,-193,672,82,68,51],
  [-275,168,193,94,74,51],[-25,308,-158,68,61,41],[639,-172,92,116,96,73],[-21,-10,518,102,89,67],[215,107,344,79,66,43],
  [350,147,-17,97,78,57],[173,236,111,99,78,55],[489,-85,323,121,102,80],[249,-183,817,80,70,54],[247,16,507,82,69,55],
  [405,2,427,111,96,77],[641,-199,432,117,98,76],[15,-87,697,105,89,66],[-218,61,465,71,62,25],[-756,-183,539,84,64,47],
  [35,108,321,88,70,50],[-602,-172,-725,94,74,54],[-305,7,-552,97,75,54],[-261,56,-481,97,77,56],[-254,59,-474,99,80,59],
  [-173,82,-430,118,95,68],[-469,31,-498,115,97,74],[317,-40,-570,116,99,76],[-92,58,-501,109,92,71],[121,15,-556,93,71,49],
  [124,78,-312,85,70,48],[-171,258,233,89,74,49],[-347,192,170,94,70,44],[355,44,-167,122,104,78],[225,291,-27,88,74,51],
  [7,246,-220,81,61,40],[-149,177,-273,57,54,36],[-351,83,-365,102,80,58],[-361,210,-80,76,62,46],[-392,82,300,88,74,55],
  [-297,300,34,65,52,27],[-535,61,-234,99,83,63],[-755,-164,120,98,76,55],[-447,108,99,104,90,57],[-316,120,-343,78,63,35],
  [-621,-41,416,80,63,41],[-526,35,251,86,73,41],[401,40,297,125,106,83],[-588,13,-113,98,78,59],[-171,253,-236,87,76,52],
  [-263,325,221,81,69,32],[-78,367,184,75,64,30],[-287,352,152,73,60,20],[-34,302,291,81,68,53],[-150,164,345,79,62,44],
  [-313,276,150,90,79,52]
];
const stumpFaces = [
  50,49,69,48,49,50,30,75,65,31,19,1,54,46,53,49,48,69,16,79,43,54,53,55,25,39,38,43,33,16,48,50,0,36,10,11,0,62,49,
  24,60,1,42,33,23,53,50,24,58,55,1,10,21,59,43,2,23,47,51,62,68,64,57,30,80,77,73,66,17,66,5,69,62,48,49,13,23,4,
  15,26,52,33,42,39,24,50,61,66,73,5,15,52,54,47,62,0,78,18,76,74,61,69,39,40,34,3,30,64,1,55,24,27,16,33,75,80,65,
  73,67,71,66,69,62,76,77,75,23,33,43,14,30,65,64,71,2,35,12,8,1,9,58,34,78,45,79,3,43,51,66,62,71,64,68,58,26,15,
  51,47,46,30,14,80,34,40,72,79,56,3,57,80,14,72,21,34,31,60,74,30,77,57,12,35,21,59,9,1,79,78,56,18,78,11,68,73,71,
  11,10,18,60,61,74,28,31,74,64,30,57,42,22,38,25,37,40,2,43,3,75,56,76,20,4,23,63,69,5,55,53,24,9,35,58,69,48,62,
  14,5,68,67,73,17,41,25,29,11,34,21,57,65,80,19,59,1,32,72,37,23,22,42,51,17,66,47,0,50,23,2,20,46,17,51,78,79,45,
  37,72,40,27,33,39,36,21,10,5,14,63,77,28,65,11,21,36,67,70,71,58,8,26,50,69,61,2,71,70,19,28,77,6,7,26,14,68,57,
  53,47,50,58,35,8,54,55,15,22,23,13,37,41,32,55,58,15,2,70,4,28,74,63,39,34,27,44,70,67,75,3,56,75,30,3,12,72,32,
  59,35,9,77,76,19,21,35,59,12,32,8,7,52,26,18,10,19,42,38,39,49,48,0,3,64,2,25,38,29,16,45,79,78,76,56,25,41,37,
  13,4,44,31,28,19,54,52,7,34,45,27,19,10,59,5,73,68,60,24,61,70,44,4,6,8,32,77,80,75,8,6,26,74,69,63,46,54,7,
  21,72,12,34,11,78,46,47,53,2,4,20,76,18,19,40,39,25,28,63,65,1,60,31,45,16,27,57,77,65,14,65,63
];

function drawStump(mesh,plant,surface) {
  const angle = plant.seed*2.39996, c = Math.cos(angle), s = Math.sin(angle);
  const x = plant.x+.84*c, z = plant.z+.84*s, y = surface.heightAt(x,z)-.045;
  const scale = .00094+.00013*(plant.seed%4);
  const vertices = stumpPoints.map(([u,h,v])=>[x+(u*c-v*s)*scale,y+h*scale,z+(v*c+u*s)*scale]);
  for (let i=0;i<stumpFaces.length;i+=3) {
    const a=stumpFaces[i], b=stumpFaces[i+1], d=stumpFaces[i+2];
    const start = mesh.length;
    mesh.triangle(vertices[a],vertices[b],vertices[d],[0,0,0],MATERIAL.bark);
    let offset = start;
    for (const id of [a,b,d]) {
      const sample = stumpPoints[id];
      for (let k=3;k<6;k++) mesh.data[offset+k] = Math.min(.35,sample[k]/330);
      mesh.data[offset+11] = mesh.data[offset+12] = 0;
      offset += VERTEX_SIZE;
    }
  }
}

function drawForestTree(mesh,plant,lod,textured = true) {
  const start = mesh.length;
  buildForestTree(mesh,plant,lod,textured);
  // A common height weight bends bark and leaves together in all passes.
  const scale = 1/forestHeight(plant.kind,plant.size,plant.seed);
  for (let k=start;k<mesh.length;k+=VERTEX_SIZE) {
    mesh.data[k+12] = clamp((mesh.data[k+1]-plant.y)*scale,0,1);
  }
}

function desertCactus(mesh,x,y,z,height,random,lod) {
  const w = height*.048, phase = random()*TAU;
  const color = colorScale(landscapes.canyon.leaf,.75+random()*.42);
  const stem = (a,b,r,t)=>mesh.cylinder(a,b,r,t,color,MATERIAL.grass,lod ? 5 : 9);
  const tip = (a,b,r)=>{
    stem(a,b,r,r*.86);
    stem(b,[b[0],b[1]+r,b[2]],r*.86,r*.18);
  };
  tip([x,y-.15,z],[x,y+height-w,z],w);
  for (let i=0;i<2+Number(random()>.65);i++) {
    const angle = phase+i*2.7;
    const pos = (r,h)=>[x+Math.cos(angle)*r*w,y+h*height,z+Math.sin(angle)*r*w];
    const h = .26+.32*random(), reach = 2.45+random()*1.34;
    stem(pos(0,h),pos(reach-1,h+.02),w*.71,w*.71);
    stem(pos(reach-1,h+.02),pos(reach,h+.093),w*.76,w*.68);
    tip(pos(reach,h+.083),pos(reach,h+.2+.17*random()),w*.68);
  }
}

function deltaPalm(mesh,x,y,z,height,random,lod) {
  const phase = random()*TAU, lean = height*(.08+random()*.14);
  const trunk = t=>[x+lean*Math.sin(t*1.72)*Math.cos(phase),y+height*t,z+lean*Math.sin(t*1.72)*Math.sin(phase)];
  const steps = lod ? 4 : 11;
  for (let i=0;i<steps;i++) {
    const r = height*(.021-.010*i/steps);
    mesh.cylinder(trunk(i/steps),trunk((i+1)/steps),r,r*.86,
      colorScale(landscapes.delta.wood,1-.21*(i%2)),MATERIAL.bark,lod ? 4 : 7);
  }
  const [u,v,w] = trunk(1);
  for (let i=0;i<(lod===2 ? 9 : 15);i++) {
    const angle = phase+2.4*i, c = Math.cos(angle), s = Math.sin(angle);
    const reach = height*(.22+random()*.11), tilt = .72-i*.089;
    const color = colorScale(landscapes.delta.leaf,.81+random()*.46);
    const point = (t,k)=>[u+reach*(c*t-s*k),v+reach*(t*(1.13+tilt)-1.42*t*t-Math.abs(k)*.57),w+reach*(s*t+c*k)];
    const count = lod===2 ? 3 : lod ? 5 : 9;
    for (let j=0;j<count;j++) {
      const t = j/count, end = (j+1)/count, width = .15*Math.sin(Math.PI*(t+end)*.5);
      for (const sign of [-1,1]) {
        const a = point(t,0), b = point(end,0), d = point(t+.068,sign*width);
        const e = point(end+.035,sign*width*.84);
        mesh.quad(a,b,e,d,color,MATERIAL.foliage);
        mesh.quad(d,e,b,a,color,MATERIAL.foliage);
      }
    }
  }
}

function buildForestTree(mesh,{x,y,z,kind,size,seed,habitat},lod,textured) {
  const random = randomFrom(seed);
  const pine = kind==="pine", birch = kind==="birch", snag = kind==="snag";
  if (!snag && habitat==="canyon") return desertCactus(mesh,x,y,z,size,random,lod);
  if (!snag && habitat==="delta") return deltaPalm(mesh,x,y,z,forestHeight(kind,size,seed),random,lod);
  const {wood} = floraPalettes[habitat];
  const leaf = habitat==="amber" ? (pine ? [.17,.26,.12] :
    [[.73,.125,.032],[.91,.37,.035],[.87,.57,.095],[.61,.21,.057]][seed%4]) : floraPalettes[habitat].leaf;
  const vigor = random(), bearing = random()*TAU, bend = random()*TAU;
  const height = forestHeight(kind,size,seed)*lerp(.91,1.05,random());
  const lean = size*(pine ? lerp(.024,.081,random()) : lerp(.043,.124,random()));
  const trunk = size*(snag ? 1 : 1.08)*(birch ? lerp(.021,.029,vigor) : pine ? lerp(.026,.039,vigor) : lerp(.034,.051,vigor));
  const spread = size*(birch ? lerp(.205,.27,vigor) : pine ? lerp(.23,.36,vigor) : lerp(.30,.39,vigor));
  const baseCrown = pine ? lerp(.38,.23,vigor) : birch ? lerp(.45,.34,vigor) : lerp(.39,.28,vigor);
  const timber = colorScale(birch ? [.66,.63,.57] : wood,lerp(.85,1.11,random()));
  const leanX = Math.cos(bend)*lean, leanZ = Math.sin(bend)*lean;
  const at = (h,reach = 0,angle = bearing) => {
    const shift = h*(.30+.70*h);
    const u = x+leanX*shift, v = z+leanZ*shift;
    return reach ? [u+Math.cos(angle)*reach,y+height*h,v+Math.sin(angle)*reach] : [u,y+height*h,v];
  };
  const stem = (a,b,r,s,color = timber,sides = 3) => {
    const start = mesh.length;
    mesh.cylinder(a,b,r,s,color,MATERIAL.bark,sides,false);
    for (let k=start;k<mesh.length;k+=VERTEX_SIZE) mesh.data[k+11] = 0;
  };
  const foot = at(-.014), top = at(snag ? .85+vigor*.12 : .97);
  if (lod===2) stem(foot,top,trunk,size*.005);
  else {
    const fork = at(pine ? .56 : .48);
    const sides = 4;
    if (lod===0) {
      // Fit the scan to the seeded tree axis so branches keep their attachment
      // points. Compress the flared roots at the soil line on narrow birches.
      const sectors = 12;
      let previous;
      for (const profile of pineProfiles) {
        const h = (profile[0]-.067)/16.833;
        const center = at(h*(snag ? .85+vigor*.12 : .97)-.009*(1-h));
        const ring = [];
        for (let i=0;i<sectors;i++) {
          const a = bearing+TAU*i/sectors;
          const radius = profile[1+2*i]/119;
          const r = trunk*(radius>1.3 ? 1.3+(radius-1.3)*(birch ? .19 : .37) : radius);
          const u = Math.cos(a), v = Math.sin(a);
          ring.push({point:[center[0]+u*r,center[1],center[2]+v*r],
            normal:normalized([u,.03+.33*(1-smoothMotion(h*40)),v]),
            shade:clamp(.65+profile[2+2*i]/155,.68,1.3)});
        }
        if (previous) for (let i=0;i<sectors;i++) {
          const j = (i+1)%sectors;
          const face = [previous[i],ring[i],ring[j],previous[j]];
          const start = mesh.length;
          mesh.quad(...face.map(v=>v.point),timber,
            MATERIAL.bark,face.map(v=>v.normal));
          let k = start+10;
          for (const corner of [0,1,2,0,2,3]) {
            const shade = face[corner].shade;
            for (let channel=3;channel<6;channel++) mesh.data[k-10+channel] *= shade;
            mesh.data[k] = (corner<2 ? i : i+1)/sectors;
            mesh.data[k+1] = .5;
            mesh.data[k+2] = .5;
            k += VERTEX_SIZE;
          }
        }
        previous = ring;
      }
    } else {
      stem(foot,fork,trunk*1.18,trunk*.62,timber,sides);
      stem(fork,top,trunk*.62,size*.005,timber,sides);
    }
  }

  if (snag) {
    for (let i=0;i<(lod===0 ? 5 : lod===1 ? 4 : 2);i++) {
      const h = .36+i*.104, a = bearing+i*2.399;
      const reach = size*(.22-i*.023)*lerp(.72,1.12,random());
      const joint = at(h), end = at(h+lerp(.11,.25,random()),reach,a);
      const radius = trunk*(.48-i*.053);
      if (lod===0 && i%2===0) {
        const elbow = at(h+.063,reach*.57,a-.23);
        stem(joint,elbow,radius,radius*.61);
        stem(elbow,end,radius*.61,size*.003);
        stem(elbow,at(h+.24,reach*.84,a+.31),radius*.39,size*.002);
      } else stem(joint,end,radius,size*.003);
    }
    return;
  }

  const shade = lerp(.74,1.09,random());
  const palette = pine ? [.128,.234,.144] : birch ? [.24,.375,.145] : leaf;
  const tone = random();
  const tint = [palette[0]*shade*lerp(.87,1.25,tone),palette[1]*shade,palette[2]*shade*lerp(1.13,.77,tone)];
  if (!textured) {
    leafCrown(mesh,at(lerp(baseCrown,.94,.55)),spread*1.13,height*(1-baseCrown)*.88,tint,seed,2,pine);
    return;
  }
  if (lod===2) {
    const lower = pine ? baseCrown-.05 : lerp(baseCrown,.57,.53);
    const band = 1.06-lower;
    forestImpostor(mesh,at(lower,spread*.12,bearing),spread*(pine ? 1.11 : 1.25),
      height*band*.82,tint,bearing,kind);
    forestImpostor(mesh,at(lower+band*.33,spread*.16,bearing+1.42),spread*(pine ? .71 : .96),
      height*band*.68,colorScale(tint,1.13),bearing+.52,kind);
    return;
  }

  if (pine) {
    // Pines branch in irregular whorls: long, low leaders below shorter upper shoots.
    const tiers = vigor>.38 ? 5 : 4;
    for (let tier=0;tier<tiers;tier++) {
      const f = tier/tiers, level = lerp(baseCrown,.90,f);
      const branches = tier+1===tiers ? 3 : 4;
      const phase = bearing+tier*1.03;
      for (let i=0;i<branches;i++) {
        if (lod===1 && i%2) continue;
        const twig = randomFrom(seed^Math.imul(i+1+tier*5,0x9e3779b1));
        const angle = phase+(i+lerp(-.16,.16,twig()))*TAU/branches;
        const reach = spread*lerp(1.09,.29,f)*lerp(.77,1.06,twig());
        const tips = level+lerp(-.055,.031,f)+(twig()-.5)*.033;
        if (lod===0 ? (i+tier)%2===0 : i===0 && tier%2===0) {
          const radius = trunk*lerp(.34,.18,f);
          const tip = at(tips,reach,angle);
          if (lod===0 && tier<3) {
            const knee = at(tips-.021,reach*.59,angle+.14*Math.sin(seed+i+tier));
            stem(at(level),knee,radius,radius*.53);
            stem(knee,tip,radius*.53,size*.003);
          } else stem(at(level),tip,radius,size*.003);
        }
        crownLobe(mesh,at(tips+.072,reach*.77,angle),spread*lerp(.50,.29,f),height*lerp(.187,.125,f),
          colorScale(tint,lerp(.75,1.10,f)*lerp(.86,1.14,twig())),angle,kind,2,twig);
      }
    }
    crownLobe(mesh,at(.966),spread*.25,height*.20,colorScale(tint,1.11),bearing+.71,kind,2,random);
    return;
  }

  // Deciduous boughs rise and fork into a rounded, asymmetric crown.
  const count = (birch ? 7 : 8)+(seed%3), cards = lod===0 ? 3 : 2;
  const crownLimit = size*FOREST_CROWN_RADIUS;
  const lobes = (center,radius,depth,color,angle,layers,random) => {
    // Keep the tilted corners within the original tile radius so LOD distances do not move.
    const clearance = crownLimit-Math.max(Math.abs(center[0]-x),Math.abs(center[2]-z));
    crownLobe(mesh,center,Math.min(radius,clearance*.79),depth,color,angle,kind,layers,random);
  };
  for (let i=0;i<count;i++) {
    if (lod===1 && i%2) continue;
    const twig = randomFrom(seed^Math.imul(i+3,0x9e3779b1));
    const f = (i+lerp(.12,.79,twig()))/count;
    const angle = bearing+i*2.399+(twig()-.5)*.59;
    const level = lerp(baseCrown-.10,.76,f);
    const tip = lerp(birch ? .55 : .49,1.01,f)+(twig()-.5)*.062;
    const profile = (.72+.28*Math.sin((f*.83+.12)*Math.PI))*(birch ? 1.03 : 1.09);
    const reach = spread*profile*lerp(.77,1.04,twig())*(.90+.10*Math.cos(angle-bend));
    const end = at(tip,reach,angle);
    const color = colorScale(tint,lerp(.83,1.13,f)*lerp(.89,1.14,twig()));
    if (lod===0 || i%4===0) {
      const joint = at(level);
      const twist = Math.sin(seed+i*2.37);
      const elbow = at(lerp(level,tip,.43+.09*twist),reach*(.46-.11*twist),angle+.32*twist);
      const radius = trunk*lerp(.51,.21,f);
      stem(joint,elbow,radius,radius*.61);
      if (lod===0 && i<5) {
        const knuckle = at(lerp(level,tip,.72),reach*.81,angle-.16*twist);
        stem(elbow,knuckle,radius*.61,radius*.36);
        stem(knuckle,end,radius*.36,size*.003);
        stem(knuckle,at(tip-.052,reach*.92,angle+.39),radius*.24,size*.0018);
      } else stem(elbow,end,radius*.61,size*.003);
      if (lod===0 && i%3===0) {
        const sweep = angle-.55, fork = at(lerp(level,tip,.84),reach*.96,sweep);
        stem(elbow,fork,radius*.45,size*.002);
        lobes(fork,spread*.44,height*.175,colorScale(color,.92),sweep,2,twig);
        for (const side of [-1,1]) {
          foldedTreeLeaf(mesh,at(tip-.035,reach*(side>0 ? .98 : .82),angle+side*.11),
            angle+side*.81,size*lerp(.009,.021,twig()),birch,color,twig);
        }
      }
    }
    // Fill the innermost forks with shaded leaf clusters, keeping the outer silhouette uneven.
    if (i%2===0) {
      const inner = at(lerp(level,tip,.77),reach*.57,angle-.27);
      lobes(inner,spread*.53,height*.23,colorScale(color,.71),angle+.82,lod===0 ? 2 : 1,twig);
    }
    lobes(end,spread*lerp(.62,.49,f),height*lerp(.29,.215,f),color,angle,cards,twig);
  }
  lobes(at(.91,spread*.12,bearing+.31),spread*.51,height*.25,colorScale(tint,1.09),bearing,cards,random);
}

// Decorative deadwood stays low enough for tracks to pass over it.
function fallenTimber(mesh,plant,surface,lod) {
  const {x,z,size,seed} = plant;
  const random = randomFrom(seed), angle = random()*TAU;
  const dx = Math.cos(angle), dz = Math.sin(angle), radius = size*.042;
  const point = (fraction,side,lift) => {
    const along = (fraction-.5)*size;
    const u = x+dx*along-dz*side, v = z+dz*along+dx*side;
    return [u,surface.heightAt(u,v)+lift,v];
  };
  const start = mesh.length;
  const wood = [.215,.144,.085], moss = [.19,.239,.096];
  const a = point(0,0,radius*.61), b = point(.55,.07,radius*.57), c = point(1,0,radius*.36);
  mesh.cylinder(a,b,radius,radius*.82,wood,MATERIAL.bark,lod ? 4 : 7);
  mesh.cylinder(b,c,radius*.82,radius*.39,wood,MATERIAL.bark,lod ? 4 : 6);
  if (!lod) {
    for (let i=0;i<4;i++) {
      const t = .16+i*.18, side = (i%2 ? -1 : 1)*size*(.07+.10*random());
      mesh.cylinder(point(t,.04,radius*.54),point(t+.16,side,radius*(.27+random())),
        radius*.27,.009,wood,MATERIAL.bark,3);
      mesh.cylinder(point(t-.08,.04,radius*(1.46-t)),point(t+.05,.055,radius*(1.43-t)),
        radius*.43,radius*.23,colorScale(moss,.78+.41*random()),MATERIAL.foliage,4);
    }
  }
  for (let k=start;k<mesh.length;k+=VERTEX_SIZE) {
    mesh.data[k+11] = 0;
    mesh.data[k+12] = 0;
  }
}

function scatterLitter(mesh,plant,surface,mission) {
  const random = randomFrom(plant.seed^0x41bfe3);
  const count = plant.kind==="grass" ? 2 : 5;
  for (let i=0;i<count;i++) {
    const x = plant.x+(random()-.5)*2.1, z = plant.z+(random()-.5)*2.1;
    if (mapMaterial(mission,x,z)!=="earth") continue;
    const angle = random()*TAU, radius = .045+.093*random();
    const dx = radius*Math.cos(angle), dz = radius*Math.sin(angle);
    const point = (a,b,lift) => {
      const px = x+a*dx-b*dz, pz = z+a*dz+b*dx;
      return [px,surface.heightAt(px,pz)+lift,pz];
    };
    const stone = random()<.31;
    const tint = colorScale(stone ? [.32,.30,.27] : [.42,.238,.084],.57+random()*.66);
    const rim = [point(-1,0,.009),point(-.19,.47,.008),point(1,0,.012),point(.09,-.55,.007)];
    const peak = point(-.12,.06,.012+radius*(stone ? .59 : .15));
    for (let j=0;j<4;j++) mesh.triangle(rim[j],rim[(j+1)%4],peak,tint,stone ? MATERIAL.stone : MATERIAL.foliage);
  }
}

function drawFlora(mesh,plant,lod = 0) {
  const {kind,habitat,x,y,z,size,seed} = plant;
  const understory = isUnderstory(kind);
  if (!understory && kind!=="shrub") {
    drawForestTree(mesh,plant,lod);
    return;
  }
  const random = randomFrom(seed);
  if (kind === "grass") {
    grassTuft(mesh,plant,random);
    return;
  }
  if (understory) {
    drawUnderstory(mesh,plant,random);
    return;
  }
  const first = mesh.length;
  const {leaf,wood} = floraPalettes[habitat], phase = random()*TAU;
  random(); // Keep the existing seeded shrub shapes.
  const at = (u,r,a = phase) => [x+Math.cos(a)*r,y+size*u,z+Math.sin(a)*r];
  const crown = (p,r,h,i) => leafCrown(mesh,p,size*r,size*h,
    colorScale(leaf,lerp(.79,1.17,(i%4)/3)),seed+517*(i+1),lod);
  if (lod===2) {
    crown(at(.43,size*.10),.67,.52,0);
    return;
  }
  const count = lod===0 ? 5 : 3, base = [x,y-.14,z];
  for (let i=0;i<count;i++) {
    const a = phase+i*TAU/5, height = .36+random()*.22;
    const end = at(height,i===0 ? 0 : size*(.31+random()*.27),a);
    mesh.cylinder(base,end,size*.035,size*.014,wood,MATERIAL.bark,[7,5][lod]);
    crown(end,.46,.53,i);
  }
  for (let k=first;k<mesh.length;k+=VERTEX_SIZE) {
    mesh.data[k+12] = 0;
    if (mesh.data[k+9]===MATERIAL.bark) mesh.data[k+11] = 0;
  }
}

const floraExhibits = [
  ["Dry Grass Clump","grass","dry",1.08], ["Shore Reeds","grass","marsh",1.92],
  ["Heath Shrub","shrub","heath",2.13], ["Deciduous Tree","tree","marsh",10.25],
  ["Dry-Slope Pine","pine","heath",9.80], ["Dead Tree","snag","ash",6.05],
  ["Birch","birch","marsh",10.74], ["Fern","fern","heath",1.24],
  ["Wildflower Meadow","flowers","meadow",.73]
];

const isUnderstory = kind => kind === "grass" || kind === "fern" || kind === "flowers";

function forestKind(biome,variant,grove) {
  if (variant<biome.snag) return "snag";
  const pine = biome.snag+biome.pine*(1.15-grove*.30);
  return variant<pine ? "pine" : variant<pine+biome.birch ? "birch" : "tree";
}

// Independent from the tree RNG so changes to the understory never move trunks.
const understoryProfiles = {
  taiga:{density:.58,height:1.55,forms:["juniper","juniper","bracken"],green:[.13,.32,.25],tip:[.41,.57,.45]},
  canyon:{density:.39,height:1.45,forms:["agave","sage","agave"],green:[.22,.39,.33],tip:[.64,.58,.28]},
  amber:{density:.74,height:1.82,forms:["hazel","bracken","bracken"],green:[.34,.40,.105],tip:[.84,.32,.047]},
  delta:{density:.86,height:2.08,forms:["broadleaf","bracken","broadleaf"],green:[.085,.355,.125],tip:[.35,.61,.12]},
  cinder:{density:.31,height:1.52,forms:["thorn","thorn","sage"],green:[.147,.117,.103],tip:[.54,.207,.079]},
  meadow:{density:.51,height:1.46,forms:["hazel","bracken"],green:[.19,.36,.13],tip:[.44,.55,.18]},
  heath:{density:.55,height:1.51,forms:["juniper","bracken"],green:[.19,.32,.19],tip:[.46,.39,.32]},
  dry:{density:.38,height:1.38,forms:["agave","sage"],green:[.31,.37,.22],tip:[.58,.44,.18]},
  marsh:{density:.66,height:1.73,forms:["reed","bracken"],green:[.18,.39,.16],tip:[.47,.56,.27]},
  ash:{density:.27,height:1.29,forms:["thorn","sage"],green:[.22,.19,.15],tip:[.51,.29,.12]}
};

function scatterUnderstory(field,ix,iz,span,trees,min,max) {
  const {surface,profile,mission,paint} = field;
  const habitat = profile.habitat, spec = understoryProfiles[habitat];
  const plants = [];
  if (!spec || !field.understoryClear) return plants;
  const seed = field.seed^0x367b212^Math.imul(ix,19349663)^Math.imul(iz,73856093);
  const random = randomFrom(seed), cells = 12;
  for (let i=0;i<cells*cells;i++) {
    const x = (ix+(i%cells+.14+.72*random())/cells)*span;
    const z = (iz+(Math.floor(i/cells)+.14+.72*random())/cells)*span;
    const chance = random(), variant = random(), size = random(), plantSeed = Math.floor(random()*0x80000000);
    const patch = Math.sin(x*.31+z*.13+field.groveX)*Math.cos(z*.39-x*.18+field.groveZ);
    const density = spec.density*clamp(.78+patch*.85,.15,1.32);
    if (chance>density || !field.understoryClear(x,z) || (paint && chance>paintedCover(paint,x,z,density,true))) continue;
    if (trees.some(p=>(p.x-x)**2+(p.z-z)**2<.88) || surface.normalAt(x,z,1.2)[1]<.84) continue;
    const y = surface.heightAt(x,z);
    if (y>profile.grassLine || !Number.isFinite(y)) continue;
    const bank = mission.hazard && !mission.lava && liquidDistanceAt(mission,x,z)<7;
    const form = bank && (habitat==="delta" || habitat==="marsh") ? "reed" :
      spec.forms[Math.floor(variant*spec.forms.length)];
    const height = spec.height*(.56+.51*size+.12*patch);
    plants.push({x,y,z,form,habitat,size:height,seed:plantSeed,id:"low:"+ix+":"+iz+":"+i});
    min[0] = Math.min(min[0],x-height*1.25);
    min[1] = Math.min(min[1],y-.2);
    min[2] = Math.min(min[2],z-height*1.25);
    max[0] = Math.max(max[0],x+height*1.25);
    max[1] = Math.max(max[1],y+height*1.4);
    max[2] = Math.max(max[2],z+height*1.25);
  }
  return plants;
}

function drawBrush(mesh,{x,y,z,form,habitat,size,seed},lod) {
  const random = randomFrom(seed), phase = random()*TAU;
  const {green,tip} = understoryProfiles[habitat];
  const mix = form==="hazel" || form==="sage" ? .2+.73*random() : .28*random();
  const tint = green.map((v,k)=>lerp(v,tip[k],mix));
  const woody = form==="juniper" || form==="hazel" || form==="sage" || form==="thorn";
  const height = size*(form==="sage" ? .68 : form==="bracken" ? .82 : 1);
  const first = mesh.length;
  const count = woody ? (lod ? 5 : 10) : form==="reed" ? (lod ? 7 : 16) : lod ? 5 : 9;
  for (let i=0;i<count;i++) {
    const angle = phase+2.4*i, c = Math.cos(angle), s = Math.sin(angle);
    const h = height*(.61+.45*random()), r = size*(.36+.44*random());
    const point = (t,w,lift)=>[x+c*r*t-s*w*size,y+h*lift,z+s*r*t+c*w*size];
    const color = colorScale(tint,.79+random()*.48);
    if (woody) {
      const dead = form==="thorn", pine = form==="juniper";
      const top = point(.82,0,1), joint = point(.39,0,.53);
      if (!lod || dead) {
        const wood = floraPalettes[habitat].wood;
        mesh.triangle(point(0,-.024,-.06),point(0,.026,-.06),joint,wood,MATERIAL.grass);
        mesh.triangle(point(.33,-.011,.46),point(.34,.013,.46),top,wood,MATERIAL.grass);
        if (dead) {
          mesh.triangle(point(.3,-.016,.43),joint,point(.43,.19,.81),wood,MATERIAL.grass);
          mesh.triangle(point(.54,0,.67),point(.61,0,.77),point(.93,-.125,.79),wood,MATERIAL.grass);
          continue;
        }
      }
      const width = (lod ? .43 : .33)*(.79+.42*random());
      const normal = normalized([c,.57,s]);
      leafSpray(mesh,point(.06,-width,.04),point(.06,width,.04),point(1,width,1.08),
        point(1,-width,1.08),color,normal,pine ? "pine" : "tree",i%2===0);
      if (!lod) leafSpray(mesh,point(.28,-width,.31),point(.28,width,.31),
        point(1.23,width,.63),point(1.23,-width,.63),colorScale(color,1.1),normal,pine ? "pine" : "birch");
    } else if (form==="reed") {
      const base = i%3*.21;
      mesh.triangle(point(base,-.024,-.05),point(base,.024,-.05),point(base+.34,0,1),color,MATERIAL.grass);
      if (!lod && i%3===0) mesh.quad(point(base+.28,-.022,.8),point(base+.28,.022,.8),
        point(base+.36,.014,1.08),point(base+.36,-.014,1.08),[.48,.275,.093],MATERIAL.grass);
    } else if (form==="bracken" && !lod) {
      const axis = (t,w=0)=>point(1.35*t,w,1.06*Math.sin(t*2.36));
      for (let j=0;j<7;j++) {
        const t = j/7, width = .17*Math.sin((t+.08)*Math.PI);
        mesh.quad(axis(t,-.007),axis(t,.007),axis(t+1/7,.006),axis(t+1/7,-.006),tip,MATERIAL.grass);
        for (const sign of [-1,1]) mesh.triangle(axis(t),axis(t+.155),axis(t+.137,width*sign),
          colorScale(color,.78+t*.49),MATERIAL.grass);
      }
    } else {
      const spike = form==="agave", w = spike ? .095 : .176;
      const base = point(0,0,-.04), mid = point(.46,0,.79);
      const end = point(spike ? .91 : 1.31,0,spike ? 1.05 : .70);
      for (const sign of [-1,1]) {
        const edge = point(.48,w*sign,spike ? .66 : .61);
        mesh.triangle(base,edge,mid,color,MATERIAL.grass);
        mesh.triangle(mid,edge,end,colorScale(color,1.24),MATERIAL.grass);
      }
    }
  }
  // Leaf atlas UVs must survive the wind weighting step.
  for (let k=first;k<mesh.length;k+=VERTEX_SIZE) {
    const flex = clamp((mesh.data[k+1]-y)/size,0,1);
    if (mesh.data[k+9]===MATERIAL.leaves) mesh.data[k+12] = flex*.45;
    else mesh.data[k+11] = flex*flex*(form==="agave" ? .11 : .48);
  }
}

const FOREST_TILE_SPAN = 30;
const FOREST_CELLS = 6;
const FOREST_TILE_MARGIN = 9;
const FOREST_CROWN_RADIUS = .66;

class ForestField {
  constructor(mission,surface,clear,{density,habitat = "meadow"} = {}) {
    this.surface = surface;
    this.clear = clear;
    this.mission = mission;
    this.understoryClear = mission.biome && mission.understory!==false ? clear : null;
    this.radius = missionRadius(mission);
    this.seed = mapGenerationSeed(mission,0x2fb3c75);
    const biome = vegetationBiome(mission);
    this.profile = biome ?? vegetationBiomes[habitat];
    this.legacyCity = Boolean(mission.city && !biome);
    this.density = biome?.trees ?? density ?? (this.legacyCity ? .82 : this.profile.trees);
    if (!this.legacyCity) {
      const random = randomFrom(this.seed);
      this.groveX = random()*1130;
      this.groveZ = random()*1130;
    }
    this.tiles = new Map();
    this.minHeight = 0;
    for (const height of surface.samples) this.minHeight = Math.min(this.minHeight,height);
  }

  visibleTiles(planes,center,range,stats) {
    const span = FOREST_TILE_SPAN, margin = FOREST_TILE_MARGIN, {radius,tiles} = this;
    const firstX = Math.floor(Math.max(-radius,center[0]-range)/span);
    const lastX = Math.floor(Math.min(radius,center[0]+range)/span);
    const firstZ = Math.floor(Math.max(-radius,center[2]-range)/span);
    const lastZ = Math.floor(Math.min(radius,center[2]+range)/span);
    const visible = [];
    let distanceRejected = 0, frustumRejected = 0, descriptorHits = 0, descriptorMisses = 0, empty = 0;
    const rangeSquared = range**2;
    for (let iz=firstZ;iz<=lastZ;iz++) for (let ix=firstX;ix<=lastX;ix++) {
      const x = ix*span, z = iz*span;
      const envelope = {min:[x-margin,this.minHeight-1,z-margin],max:[x+span+margin,this.surface.maxHeight+31,z+span+margin]};
      if (terrainDistanceSquared(envelope,center)>rangeSquared) {
        if (stats) distanceRejected++;
        continue;
      }
      if (!boundsInPlanes(envelope,planes)) {
        if (stats) frustumRejected++;
        continue;
      }
      const key = ix+":"+iz;
      const cached = tiles.get(key);
      const tile = cached ?? this.makeTile(ix,iz,span);
      if (stats) {
        if (cached) descriptorHits++;
        else descriptorMisses++;
      }
      tiles.delete(key);
      tiles.set(key,tile);
      if (!tile.plants.length && !tile.brush.length) {
        if (stats) empty++;
      } else if (terrainDistanceSquared(tile,center)>rangeSquared) {
        if (stats) distanceRejected++;
      } else if (!boundsInPlanes(tile,planes)) {
        if (stats) frustumRejected++;
      } else visible.push(tile);
    }
    // Keep only nearby generated descriptions, even when crossing a 10 km map.
    while (tiles.size>256) tiles.delete(tiles.keys().next().value);
    if (stats) Object.assign(stats,{forestDistanceRejected:distanceRejected,forestFrustumRejected:frustumRejected,
      forestDescriptorHits:descriptorHits,forestDescriptorMisses:descriptorMisses,forestEmptyTiles:empty});
    return visible;
  }

  makeTile(ix,iz,span) {
    const {surface,seed,profile,density,legacyCity,paint} = this;
    const {habitat,slope,treeLine,groves,size:[small,tall]} = profile;
    const random = randomFrom(seed^Math.imul(ix,73856093)^Math.imul(iz,19349663));
    const plants = [], min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
    const step = span/FOREST_CELLS;
    for (let row=0;row<FOREST_CELLS;row++) for (let column=0;column<FOREST_CELLS;column++) {
      // Limited jitter on a world-aligned lattice guarantees 3 m between stems across tile seams.
      const x = ix*span+(column+lerp(.30,.70,random()))*step;
      const z = iz*span+(row+lerp(.30,.70,random()))*step;
      const chance = random(), variant = random(), growth = random();
      const treeSeed = Math.floor(random()*0x80000000);
      let grove, cover;
      if (legacyCity) {
        grove = Math.sin(x*.044+z*.019)*Math.cos(z*.039-x*.017);
        cover = density+grove*.15;
      } else {
        const u = x+this.groveX, v = z+this.groveZ;
        const stand = Math.sin(u*.035+v*.028)*Math.cos(v*.038-u*.015);
        const gaps = Math.sin(u*.094-v*.049)*Math.cos(v*.096+u*.026);
        grove = smoothMotion(.50+stand*.46+gaps*.24);
        cover = density+groves*(grove-.43);
      }
      if (paint) cover = paintedCover(paint,x,z,cover,true);
      if (chance>=cover || !this.clear(x,z) || surface.normalAt(x,z,2)[1]<(legacyCity ? .83 : slope)) continue;
      const y = surface.heightAt(x,z);
      if (!legacyCity && chance>=cover*(1-smoothMotion((y-treeLine+12)/12))) continue;
      const kind = legacyCity ? grove<-.12 && variant<.62 ? "pine" : variant<.82 ? "tree" : "birch" :
        forestKind(profile,variant,grove);
      const size = legacyCity ? lerp(5.5,11.4,growth) : kind==="snag" ? lerp(3.9,7.1,growth) : lerp(small,tall,growth);
      const crown = size*FOREST_CROWN_RADIUS+.10;
      plants.push({x,y,z,kind,size,seed:treeSeed,habitat});
      min[0] = Math.min(min[0],x-crown);
      min[1] = Math.min(min[1],y-.60);
      min[2] = Math.min(min[2],z-crown);
      max[0] = Math.max(max[0],x+crown);
      max[1] = Math.max(max[1],y+forestHeight(kind,size,treeSeed)*1.32+.1);
      max[2] = Math.max(max[2],z+crown);
    }
    const brush = scatterUnderstory(this,ix,iz,span,plants,min,max);
    return {key:ix+":"+iz,plants,brush,min,max};
  }

  mesh(tile,lod,textured = true,mesh = new Mesh(512)) {
    mesh.clear();
    if (lod<2) for (const plant of tile.brush ?? []) {
      if (!this.removed?.has(plant.id)) drawBrush(mesh,plant,lod);
    }
    for (const plant of tile.plants) if (!this.removed?.has(plant.seed)) drawForestTree(mesh,plant,lod,textured);
    return mesh.vertices;
  }
}

function scatterFlora(mission,index,surface,clearOf,solids,plantAt) {
  const world = missionRadius(mission);
  const biome = vegetationBiome(mission);
  const random = randomFrom(mapGenerationSeed(mission,84551+index*12977));
  const roads = [...mission.roads,...(mission.crossings ?? [])];
  const stems = new Map();
  const nearTrunk = (x,z,separation) => {
    const ix=Math.floor(x/8), iz=Math.floor(z/8);
    for (let a=ix-1;a<=ix+1;a++) for (let b=iz-1;b<=iz+1;b++) {
      if (stems.get(a+":"+b)?.some(([px,pz,r]) => (px-x)**2+(pz-z)**2<Math.max(r,separation)**2)) return true;
    }
    return false;
  };
  const claimTrunk = (x,z,size) => {
    const separation = Math.max(2.6,size*.30);
    if (nearTrunk(x,z,separation)) return false;
    const key=Math.floor(x/8)+":"+Math.floor(z/8), entries=stems.get(key) ?? [];
    entries.push([x,z,separation]);
    stems.set(key,entries);
    return true;
  };
  const grow = (x,z,habitat,kind,size) => {
    const tree = !isUnderstory(kind) && kind!=="shrub";
    const spacing = isUnderstory(kind) ? Math.max(.65,size*.92) : kind==="shrub" ? size*1.11 : size*.49;
    if (Math.max(Math.abs(x),Math.abs(z))>world-3 || hazardAt(mission,x,z)) return;
    if (mission.hazard) {
      const coast = liquidDistanceAt(mission,x,z);
      if (coast < (mission.lava ? 4.5 : spacing*.78)) return;
    }
    if (roads.some(([a,b,w,d]) => Math.abs(x-a)<w*.5+spacing && Math.abs(z-b)<d*.5+spacing) ||
      clearOf.some(([a,b]) => (x-a)**2+(z-b)**2<(spacing+(tree ? 5.8 : 2.7))**2) ||
      solids.some(({min,max}) => x>min[0]-spacing && x<max[0]+spacing && z>min[2]-spacing && z<max[2]+spacing)) return;
    if (surface.normalAt(x,z,1.8)[1] < (tree ? biome?.slope ?? .91 : .79)) return;
    const y = surface.heightAt(x,z);
    if (biome && y>=(tree ? biome.treeLine : biome.grassLine)) return;
    if (tree && !claimTrunk(x,z,size)) return;
    plantAt({x,y,z,kind,habitat,size,seed:Math.floor(random()*0x80000000)});
  };

  const sow = (x,z,habitat) => {
    habitat = biome?.habitat ?? habitat;
    const wet = habitat==="marsh", burnt = habitat==="ash", dry = habitat==="dry";
    const chance = random();
    if (chance < (wet ? .051 : burnt ? .065 : dry ? .037 : .050)) {
      const form = random();
      const kind = biome ? forestKind(biome,form,.5) :
        burnt ? "snag" : wet ? (form<.42 ? "birch" : "tree") : form<.53 ? "pine" : form<.72 ? "birch" : "tree";
      const size = kind==="snag" ? lerp(3.9,6.5,random()) :
        biome ? lerp(biome.size[0],biome.size[1],random()) : lerp(6.9,12.8,random());
      grow(x,z,habitat,kind,size);
    } else if (chance < (wet ? .185 : burnt ? .156 : .175)) {
      grow(x,z,habitat,"shrub",lerp(1.02,burnt ? 1.64 : 2.51,random()));
    } else if (!burnt && chance<.222 && !dry) {
      grow(x,z,habitat,"fern",lerp(.59,1.27,random()));
    } else if (!burnt && chance<.25 && !wet) {
      grow(x,z,"meadow","flowers",lerp(.34,.79,random()));
    } else {
      const size = lerp(burnt ? .35 : .51,wet ? 2.10 : burnt ? .83 : 1.34,random());
      grow(x,z,habitat,"grass",size);
      if (!burnt && chance>.80) {
        const companions = wet ? 4 : 2;
        for (let n=0;n<companions;n++) {
          grow(x+(random()-.5)*3.6,z+(random()-.5)*3.6,habitat,"grass",size*lerp(.63,1.02,random()));
        }
      }
    }
  };

  const sites = floraSites[index] ?? floraSites[0];
  for (const [cx,cz,rx,rz,habitat,count] of sites) {
    const attempts = Math.round(count*(biome ? lerp(.68,1.94,biome.cover) : habitat==="ash" ? 1.63 : 1.94));
    for (let i=0;i<attempts;i++) {
      const a = random()*TAU, r = Math.sqrt(random());
      const x = cx+Math.cos(a)*r*rx, z = cz+Math.sin(a)*r*rz;
      sow(x,z,habitat);
    }
  }
  const step = missionRadius(mission) > WORLD ? 26 : 8.5;
  const verge = biome?.habitat ?? (index===2 ? "ash" : index===1 ? "marsh" : "dry");
  for (const [cx,cz,w,d] of mission.roads) {
    const vertical = d>w, length = vertical ? d : w, width = (vertical ? w : d)*.5;
    for (let p=-length*.5+9; p<length*.5-7; p+=step*(.73+random()*.59)) {
      if ((biome ? verge==="ash" : index===2) && random()<.58) continue;
      const side = random()<.5 ? 1 : -1;
      const offset = side*(width+2.0+random()*3.8);
      const x = cx+(vertical ? offset : p), z = cz+(vertical ? p : offset);
      for (let i=0;i<4;i++) {
        grow(x+(random()-.5)*4.2,z+(random()-.5)*4.2,verge,"grass",
          lerp(.46,(biome ? verge==="marsh" : index===1) ? 1.56 : 1.16,random()));
      }
      if (random()<.26) grow(x,z,verge,"shrub",lerp(.86,1.74,random()));
    }
  }
  const background = missionRadius(mission) > WORLD ? 650 : index===2 ? 110 : 270;
  for (let i=0;i<background;i++) {
    const x=(random()-.5)*world*1.95, z=(random()-.5)*world*1.95;
    if (sites.some(([cx,cz,rx,rz]) => ((x-cx)/rx)**2+((z-cz)/rz)**2<.86)) continue;
    const shore=mission.hazard ? liquidDistanceAt(mission,x,z) : Infinity;
    const habitat=index===2 ? "ash" : shore<24 ? "marsh" : verge;
    sow(x,z,habitat);
  }

  const solidIndex = indexSolids(solids);
  const clearForest = (x,z) => Math.max(Math.abs(x),Math.abs(z))<=world-4 &&
    (!mission.hazard || liquidDistanceAt(mission,x,z)>=(mission.lava ? 4.5 : 2.4)) &&
    !roads.some(([a,b,w,d]) => insideRect(x,z,[a,b,w+4.8,d+4.8])) &&
    !clearOf.some(([a,b]) => (x-a)**2+(z-b)**2<9**2) &&
    !nearbySolids(solidIndex,x,z).some(({min,max}) =>
      x>min[0]-2.4 && x<max[0]+2.4 && z>min[2]-2.4 && z<max[2]+2.4) &&
    !nearTrunk(x,z,3.8);
  // Use the same clearance as the forest, with a separate stream for debris.
  const debris = randomFrom(mapGenerationSeed(mission,0x672c1f));
  for (let i=0;i<Math.min(800,world*1.6);i++) {
    const x = (debris()-.5)*world*1.95, z = (debris()-.5)*world*1.95;
    const seed = Math.floor(debris()*0x7fffffff), size = 1.5+debris()*2.5;
    if (!clearForest(x,z) || surface.normalAt(x,z,2)[1]<.955 || mission.lava ||
        (biome && surface.heightAt(x,z)>biome.treeLine)) continue;
    plantAt({x,z,seed,size,y:surface.heightAt(x,z),kind:"deadwood",habitat:biome?.habitat ?? verge});
  }
  const forest = new ForestField(mission,surface,clearForest,
    {density:mission.lava ? .32 : .80,habitat:mission.lava ? "ash" : index===1 ? "marsh" : "dry"});
  // Shorter plants can grow closer to a verge than a full tree crown.
  if (forest.understoryClear) forest.understoryClear = (x,z)=>
    Math.max(Math.abs(x),Math.abs(z))<world-2 &&
    (!mission.hazard || liquidDistanceAt(mission,x,z)>(mission.lava ? 3.8 : 1.05)) &&
    !roads.some(([a,b,w,d])=>Math.abs(x-a)<w*.5+1.6 && Math.abs(z-b)<d*.5+1.6) &&
    !clearOf.some(([a,b])=>(x-a)**2+(z-b)**2<25) &&
    !nearbySolids(solidIndex,x,z).some(({min,max})=>
      x>min[0]-1.6 && x<max[0]+1.6 && z>min[2]-1.6 && z<max[2]+1.6);
  return forest;
}

const BREAKABLES = {
  hangar:["Hangar",320], container:["Container",86], wreck:["Wreck",67], silo:["Storage Tank",160],
  pylon:["Pylon",93], antenna:["Antenna",112], transformer:["Transformer",107],
  solar:["Collector",52], bastion:["Barricade",143], crate:["Equipment Crate",38]
};

// Prefab space is normalized to its authored footprint and rotated in quarter-turns.
// The same major modules emit their visible mass and the AABB used by vehicles and shots.
function drawIndustrialPrefab(type,x,z,width,h,depth,rotation,variant,cladding,mission,kit) {
  const [cos,sin] = INDUSTRIAL_AXES[rotation];
  const w = sin ? depth : width, d = sin ? width : depth;
  const ox = (u,v) => x+u*w*cos+v*d*sin;
  const oz = (u,v) => z-u*w*sin+v*d*cos;
  const point = ([u,y,v]) => [ox(u,v),y*h,oz(u,v)];
  const random = randomFrom(mapGenerationSeed(mission,
    8191 ^ Math.imul(Math.round(x*10),0x6d2b79f5) ^ Math.imul(Math.round(z*10),0x85ebca6b)));
  if (variant === "auto") variant = random() < .48 ? "weathered" : "standard";
  const damaged = variant === "damaged", weathered = variant !== "standard";
  const shade = .91+random()*.18;
  const concrete = colorScale(weathered ? [.36,.359,.326] : [.405,.421,.407],shade);
  const panel = colorScale(weathered ? [.303,.336,.309] : [.259,.351,.361],shade);
  const steel = colorScale([.203,.239,.242],shade);
  const trim = colorScale([.329,.366,.366],shade);
  const recess = [.125,.159,.165], glass = [.135,.253,.291];
  const amber = [.82,.51,.14], yellow = [.78,.665,.299], cyan = [.22,.74,.85];
  const signal = damaged ? amber : cyan;
  const {block,detailBlock,pipe,solid,light} = kit;
  const materialFor = (color,material,y) => {
    if (cladding !== undefined && (color === panel || color === concrete && y >= 0 ||
        type === "service-deck" && material === MATERIAL.checkerPlate)) return cladding;
    return damaged && material === MATERIAL.concrete ? MATERIAL.damagedConcrete : material;
  };
  const box = (u,y,v,a,b,c,color = steel,material = MATERIAL.platedSteel,draw = block) =>
    draw(ox(u,v),y*h,oz(u,v),sin ? c*d : a*w,b*h,sin ? a*w : c*d,color,1,materialFor(color,material,y));
  const detail = (u,y,v,a,b,c,color,material) => box(u,y,v,a,b,c,color,material,detailBlock);
  const hit = (u,y,v,a,b,c,cover) => solid(ox(u,v),y*h,oz(u,v),sin ? c*d : a*w,b*h,sin ? a*w : c*d,cover);
  const mass = (u,y,v,a,b,c,color,material,cover) => {
    box(u,y,v,a,b,c,color,material);
    hit(u,y,v,a,b,c,cover);
  };
  const foundation = (u,v,a,c) => mass(u,-.19,v,a,.26,c,concrete,MATERIAL.concrete);
  const tube = (a,b,r,color = steel,sides = 10) =>
    pipe(point(a),point(b),r,r,color,sides,materialFor(color,MATERIAL.platedSteel,a[1]));
  const lamp = (u,y,v,a,c,color = signal) => box(u,y,v,a,.042,c,color,MATERIAL.glow);
  const fixture = (u,y,v,strength) => light(ox(u,v),y*h,oz(u,v),signal,strength);
  const caution = (u,y,v,a) => {
    for (const mark of [-.31,0,.31]) box(u+mark*a,y,v,a*.22,.074,.013,yellow,MATERIAL.paint);
  };
  const railDeck = (level,span) => {
    mass(0,level,0,span,.063,.76,steel,MATERIAL.checkerPlate,false);
    for (const side of [-1,1]) {
      const v = side*.365;
      box(0,level+.169,v,span,.035,.038,yellow);
      box(0,level+.105,v,span,.023,.027,trim);
      for (const u of [-.46,-.22,0,.22,.46]) {
        detail(u*span,level+.063,v,.012,.123,.039,steel);
      }
    }
  };
  const ladder = (u,level,v) => {
    for (const side of [-1,1]) box(u+side*.033,.065,v,.010,level-.045,.030,trim);
    for (let i=1;i<=8;i++) detail(u,.066+i*(level-.055)/9,v,.064,.013,.028,trim);
  };

  if (type === "floodgate") {
    for (const side of [-1,1]) {
      const u = side*.412;
      foundation(u,0,.176,.96);
      mass(u,.065,0,.156,.783,.86,concrete,MATERIAL.concrete);
      box(u,.065,-.432,.085,.67,.085,panel,MATERIAL.facade);
      box(u,.225,-.478,.041,.44,.022,recess);
      for (let i=0;i<6;i++) {
        const color = i < 3 ? cyan : yellow;
        detail(u-.008,.257+i*.073,-.490,.023+.010*(i%2),.016,.016,color,MATERIAL.paint);
      }
      lamp(u,.695,-.461,.074,.068);
      fixture(u,.73,-.49,1.35);
    }
    mass(0,-.17,-.065,.670,.77,.24,panel,MATERIAL.facade);
    for (const y of [.05,.22,.41,.58]) box(0,y,-.195,.657,.035,.095,steel);
    for (const u of [-.245,-.124,0,.124,.245]) {
      detail(u,.091,-.211,.023,.474,.055,trim);
    }
    caution(0,.485,-.201,.30);
    railDeck(.725,.96);
    ladder(.412,.74,-.463);
    for (const u of [-.238,.238]) {
      const r = Math.min(w*.024,h*.060,d*.11);
      tube([u,.60,.05],[u,.964,.05],r,trim);
      box(u,.876,.05,.101,.118,.24,steel);
      box(u,.942,.05,.059,.055,.169,panel);
    }
    mass(0,.832,.05,.76,.072,.235,trim,MATERIAL.platedSteel,false);
  } else if (type === "control-station") {
    foundation(0,.094,.96,.80);
    mass(0,.065,.094,.90,.794,.74,panel,MATERIAL.facade);
    mass(0,.849,.09,.976,.056,.80,steel,MATERIAL.platedSteel,false);
    for (const side of [-1,1]) {
      const u = side*.303;
      box(u,.456,-.278,.262,.248,.041,recess);
      box(u,.484,-.303,.226,.199,.012,glass,MATERIAL.optics);
      for (const mullion of [-.037,.037]) detail(u+mullion,.491,-.311,.008,.182,.014,trim);
      box(u,.432,-.299,.282,.043,.075,trim);
      box(side*.442,.16,.073,.032,.58,.710,steel);
      for (const v of [-.149,.122,.344]) detail(side*.451,.205,v,.037,.532,.021,trim);
      lamp(side*.388,.776,-.302,.086,.058);
    }
    box(0,.142,-.279,.249,.600,.053,trim);
    box(0,.174,-.313,.200,.531,.023,recess,MATERIAL.facade);
    box(0,.664,-.326,.134,.029,.010,signal,MATERIAL.glow);
    detail(.066,.30,-.327,.021,.082,.016,yellow,MATERIAL.paint);
    for (let i=0;i<4;i++) {
      mass(0,-.08,-.459+i*.052,.305,.123+i*.043,.059,trim,MATERIAL.checkerPlate,false);
    }
    for (const u of [-.274,.274]) {
      box(u,.900,.145,.304,.075,.53,trim);
      box(u,.975,.22,.176,.022,.21,recess);
      for (let i=0;i<5;i++) detail(u,.987,.151+i*.034,.145,.010,.011,steel);
    }
    fixture(0,.75,-.421,1.4);
  } else if (type === "pump-skid") {
    foundation(0,0,.96,.92);
    mass(-.12,.065,0,.55,.13,.69,steel);
    const r = Math.min(h*.244,d*.29,w*.18), rr = r*1.14;
    tube([-.424,.438,0],[.255,.438,0],r,panel,14);
    hit(-.0845,.438-r/h,0,.679,2*r/h,2*r/d);
    for (const u of [-.36,-.174,.025,.225]) tube([u-.018,.438,0],[u+.018,.438,0],rr,trim,12);
    const outlet = damaged ? .65 : .925;
    tube([.232,.437,0],[.232,outlet,0],r*.85,steel,12);
    hit(.232,.438,0,1.7*r/w,outlet-.438,1.7*r/d,false);
    if (!damaged) {
      tube([.232,.854,0],[.474,.854,0],r*.78,trim);
      hit(.353,.854-r*.78/h,0,.242,r*1.56/h,r*1.56/d,false);
    } else {
      tube([.232,.650,0],[.232,.669,0],r*.73,recess);
      box(.344,.079,-.253,.183,.105,.27,trim,MATERIAL.checkerPlate);
    }
    mass(.333,.07,.309,.244,.48,.224,concrete,MATERIAL.concrete);
    box(.333,.109,.191,.21,.376,.027,panel,MATERIAL.facade);
    lamp(.333,.37,.172,.12,.038);
    fixture(.333,.60,.105,.86);
  } else if (type === "pipe-rack") {
    for (const u of [-.374,.374]) {
      foundation(u,0,.122,.86);
      for (const v of [-.340,.340]) mass(u,.065,v,.045,.711,.125,steel);
      mass(u,.689,0,.043,.084,.783,trim,MATERIAL.platedSteel,false);
    }
    const r = Math.min(h*.109,d*.112,w*.146);
    for (const v of [-.196,.196]) {
      tube([-.5,.866,v],[.5,.866,v],r,panel,12);
      hit(0,.866-r/h,v,1,2*r/h,2*r/d,false);
      for (const u of [-.459,-.19,.19,.459]) tube([u-.019,.866,v],[u+.019,.866,v],r*1.15,trim);
    }
    caution(-.374,.21,-.408,.089);
    caution(.374,.21,-.408,.089);
  } else if (type === "service-deck") {
    for (const u of [-.405,.405]) {
      foundation(u,0,.129,.94);
      mass(u,.064,0,.080,.720,.57,steel);
      box(u,.123,-.289,.050,.607,.082,trim);
      caution(u,.24,-.336,.068);
      lamp(u,.687,-.334,.107,.079);
      fixture(u,.708,-.404,1.05);
    }
    railDeck(.767,1);
    ladder(-.411,.781,.329);
    // Clearance and identification panel, visible even when detail geometry is culled.
    box(0,.813,-.391,.24,.161,.078,steel);
    box(-.055,.851,-.432,.034,.086,.010,yellow,MATERIAL.paint);
    box(-.055,.851,-.437,.017,.065,.007,steel);
    box(.004,.851,-.432,.013,.086,.010,yellow,MATERIAL.paint);
    box(.049,.851,-.432,.033,.016,.010,yellow,MATERIAL.paint);
  } else if (type === "power-unit") {
    foundation(0,0,.98,.90);
    mass(-.117,.067,0,.727,.692,.79,panel,MATERIAL.facade);
    mass(.365,.067,.098,.233,.82,.59,steel);
    box(-.117,.196,-.405,.630,.455,.041,recess);
    for (let i=0;i<6;i++) detail(-.117,.222+i*.067,-.433,.622,.032,.029,trim);
    box(-.109,.758,0,.663,.089,.69,steel);
    for (const u of [-.32,-.033]) {
      const r = Math.min(h*.068,w*.054,d*.10);
      tube([u,.79,.18],[u,.960,.18],r,trim);
    }
    lamp(.365,.707,-.210,.116,.065);
    caution(-.117,.103,-.425,.258);
    fixture(.365,.77,-.280,.81);
  } else if (type === "flood-barrier") {
    foundation(0,0,1,1);
    mass(0,.066,0,.97,.72,.69,concrete,MATERIAL.concrete);
    box(0,.785,0,.972,.10,.723,trim);
    for (const side of [-1,1]) {
      box(0,.510,side*.353,.943,.192,.030,steel);
      caution(0,.568,side*.375,.83);
      lamp(side*.385,.85,0,.062,.61,amber);
    }
  }
  if (weathered) {
    if (type === "floodgate" || type === "flood-barrier") {
      const y = type === "floodgate" ? .105 : .09, v = type === "floodgate" ? -.186 : -.347;
      for (const u of [-.269,-.084,.11,.274]) {
        detail(u,y,v,.027+random()*.022,.06+random()*.16,.008,colorScale(concrete,.70),MATERIAL.paint);
      }
    }
    if (damaged) {
      // Detached cladding and an amber fault marker, not a second invisible obstacle.
      box(-.302,.004,-.366,.249,.023,.179,trim,MATERIAL.checkerPlate);
      lamp(-.337,.071,-.320,.121,.052,amber);
    }
  }
}

// The catalog pass captures scenery meshes without building terrain LODs.
function makeTerrain(mission,index,catalog,editorObjects) {
  index = mission.terrainProfile ?? index;
  const random = randomFrom(mapGenerationSeed(mission,914 + index*97));
  const world = missionRadius(mission), chunkSize = mission.chunkSize ?? CHUNK;
  const pieces = new Map(), lights = [], floods = [], solids = [], markers = [], destructibles = [];
  const surface = new GroundGrid(mission,index);
  const paint = catalog ? null : compileTerrainPaint(mission.surfacePaint);
  const terrain = {chunks:[],lights,floods,ballisticSolids:solids,markers,surface,destructibles};
  const editorAssets = editorObjects && new Map();
  if (editorAssets) terrain.editorAssets = editorAssets;
  let editorAsset = null;
  const captureEditorAsset = (kind,index) => {
    const object = editorObjects?.[kind]?.[index];
    editorAsset = object ? editorAssets.get(object.id) : null;
    if (object && !editorAsset) {
      editorAsset = {id:object.id,props:new Mesh(512),details:new Mesh(256)};
      editorAssets.set(object.id,editorAsset);
    }
  };
  let foundation = 0, active = null, exhibit = null;
  const beginExhibit = (key,y) => {
    if (catalog && !catalog.has(key)) exhibit = {key,y,mesh:new Mesh(1024)};
  };
  const finishExhibit = () => {
    if (exhibit?.mesh.length) catalog.set(exhibit.key,exhibit);
    exhibit = null;
  };
  const startScenery = (type,x,z,height) => {
    const record = BREAKABLES[type];
    if (!record) return;
    active = {name:record[0],hp:record[1],maxHp:record[1],x,z,height,groundY:foundation,parts:[],mesh:new Mesh(1024)};
    if (editorAsset) {
      active.editorId = editorAsset.id;
      editorAsset.prop = active;
    }
  };
  const finishScenery = () => {
    if (!active) return;
    active.vertices = active.mesh.vertices;
    delete active.mesh;
    Object.assign(active,chunkBounds([active.vertices]));
    destructibles.push(active);
    active = null;
  };
  const tileAt = (x,z) => {
    const key = Math.floor(x/chunkSize) + "/" + Math.floor(z/chunkSize);
    if (!pieces.has(key)) pieces.set(key,{});
    return pieces.get(key);
  };
  const piece = (x,z,layer = "props") => {
    const tile = tileAt(x,z);
    return tile[layer] ??= new Mesh(768);
  };
  const write = (x,z,layer,closed,draw) => {
    const mesh = active?.mesh ?? editorAsset?.[layer] ?? piece(x,z,layer);
    const start = mesh.length;
    draw(mesh);
    if (active) active.parts.push({start,end:mesh.length,closed});
    if (exhibit) exhibit.mesh.append(mesh.vertices.subarray(start));
  };
  const block = (x,y,z,w,h,d,color,taper = 1,material = MATERIAL.metal) =>
    write(x,z,"props",true,mesh => mesh.block(x,foundation+y,z,w,h,d,color,0,taper,material));
  const detailBlock = (x,y,z,w,h,d,color,taper = 1,material = MATERIAL.metal) =>
    write(x,z,"details",true,mesh => mesh.block(x,foundation+y,z,w,h,d,color,0,taper,material));
  const armor = (x,y,z,w,h,d,color,taper = .93) =>
    write(x,z,"props",true,mesh => mesh.chamferedBlock(x,foundation+y,z,w,h,d,color,0,
      Math.min(w,d)*.12,taper,MATERIAL.platedSteel));
  const pipe = (a,b,r,s,color,sides = 12,material = MATERIAL.metal) =>
    write((a[0]+b[0])*.5,(a[2]+b[2])*.5,"props",true,mesh =>
      mesh.cylinder([a[0],a[1]+foundation,a[2]],[b[0],b[1]+foundation,b[2]],r,s,color,material,sides));
  const solid = (x,y,z,w,h,d,cover = true) => {
    const box = {min:[x-w*.5,foundation+y,z-d*.5],max:[x+w*.5,foundation+y+h,z+d*.5],prop:active};
    if (editorAsset) box.editorId = editorAsset.id;
    solids.push(box);
    if (cover) markers.push({rect:[x,z,w,d],height:h,prop:active});
  };
  const light = (x,y,z,color,strength) => {
    const fixture = {point:[x,foundation+y,z],color:colorScale(color,strength),prop:active};
    if (editorAsset) fixture.editorId = editorAsset.id;
    lights.push(fixture);
  };
  const {wall,neon,rock,ground,hazard} = mission;
  const steel = colorScale(wall,.62);
  const slab = colorScale(wall,1.03);
  const trim = (x,y,z,w,h,d,color = neon) => block(x,y,z,w,h,d,color,1,MATERIAL.glow);

  const xLines = surface.x, zLines = surface.z;
  const normals = catalog ? [] : zLines.map(z => xLines.map(x => surface.normalAt(x,z,3.5)));
  const cells = catalog ? [] : Array.from(zLines, () => []);
  const emit = catalog ? null : groundAppearance(mission,index,surface,normals,paint);
  for (let i=1;i<xLines.length;i++) {
    for (let j=1;j<zLines.length;j++) {
      const jitter = random();
      if (catalog) continue;
      const [x0,x1,z0,z1] = [xLines[i-1],xLines[i],zLines[j-1],zLines[j]];
      const x = (x0+x1)*.5, z = (z0+z1)*.5;
      const ridge = Math.max(Math.abs(x),Math.abs(z)) > world;
      const deck = mission.breakableBridges && mission.crossings?.some(rect=>insideRect(x,z,rect));
      const kind = deck ? (mission.lava ? "lava" : "water") : ridge ? "stone" : mission.city ?
        (mission.roads.some(rect => insideRect(x,z,rect)) ? "pavement" : "earth") : mapMaterial(mission,x,z);
      const water = kind === "water" || kind === "lava";
      const color = kind === "water" ? [.115,.27,.322] : kind === "lava" ? [.82,.31,.11] :
        ridge ? rock : kind === "pavement" ? colorScale(wall,.77) : ground;
      const shade = (ridge ? .95 : .984)+jitter*(ridge ? .089 : .035);
      const cell = {color:colorScale(color,shade),material:MATERIAL[kind],flat:water};
      if (kind==="pavement") {
        const lanes = mission.roads.filter(rect=>insideRect(x,z,rect));
        if (lanes.length===1) cell.road = lanes[0];
      }
      cells[j-1][i-1] = cell;
      const tile = tileAt(x,z);
      tile.a ??= i-1;
      tile.c ??= j-1;
      tile.b = i;
      tile.d = j;
      const mesh = piece(x,z,"ground");
      emit(mesh,cell,[[i-1,j-1],[i-1,j],[i,j]]);
      emit(mesh,cell,[[i-1,j-1],[i,j],[i,j-1]]);
    }
  }

  if (mission.city && !catalog) {
    const city = cityGeometry(mission,surface,chunkSize);
    terrain.chunks.push(...city.chunks);
    solids.push(...city.solids);
    markers.push(...city.markers);
  }

  for (const [i,[cx,cz,w,d]] of mission.roads.entries()) {
    captureEditorAsset("road",i);
    const vertical = d > w;
    const length = vertical ? d : w;
    for (let along=-length*.5+4;along<length*.5-2;along+=11) {
      for (const side of [-1,1]) {
        const x = cx+(vertical ? side*(w*.39) : along), z = cz+(vertical ? along : side*(d*.39));
        if (hazardAt(mission,x,z)) continue;
        foundation = surface.heightAt(x,z);
        beginExhibit("road-strip",foundation);
        trim(x,.015,z,vertical ? .14 : 2.9,.02,vertical ? 2.9 : .14,colorScale(neon,.63));
        finishExhibit();
        if (side === 1 && Math.round(along+length*.5-4)%33 === 0) {
          beginExhibit("road-lamp",foundation);
          block(x,.02,z,.46,.24,.52,steel,.83);
          trim(x,.22,z,.33,.09,.38);
          light(x,.6,z,neon,.55);
          finishExhibit();
        }
      }
    }
  }

  const roadPaint = [[.60,.51,.36],[.43,.61,.62],[.73,.45,.29],[.66,.58,.43]][index];
  const surfaceMark = (x,z,vertical,length,width,color) => {
    const at = (side,end) => {
      const px = x+(vertical ? side*width : end*length)*.5;
      const pz = z+(vertical ? end*length : side*width)*.5;
      return [px,surface.heightAt(px,pz)+.034,pz];
    };
    const points = [at(-1,-1),at(-1,1),at(1,1),at(1,-1)];
    if (points.some(([px,,pz]) => mapMaterial(mission,px,pz) !== "pavement")) return;
    if (!vertical) points.reverse();
    const [a,b,c,d] = points;
    const ab = normalized(cross(sub(b,a),sub(c,a)));
    const ad = normalized(cross(sub(c,a),sub(d,a)));
    if (Math.min(ab[1],ad[1]) < .55) return;
    const mesh = editorAsset?.details ?? piece(x,z,"details");
    mesh.triangle(a,b,c,color,MATERIAL.paint,[ab,ab,ab]);
    mesh.triangle(a,c,d,color,MATERIAL.paint,[ad,ad,ad]);
  };
  for (const [i,road] of mission.roads.entries()) {
    captureEditorAsset("road",i);
    const [cx,cz,w,d] = road;
    const vertical = d > w;
    const length = vertical ? d : w, width = vertical ? w : d;
    for (let along=-length*.5+3.5;along<length*.5-2;along+=7.5) {
      const x = cx+(vertical ? 0 : along), z = cz+(vertical ? along : 0);
      if (mission.roads.some(rect => rect !== road && insideRect(x,z,rect))) continue;
      for (const step of [-.76,0,.76]) {
        surfaceMark(x+(vertical ? 0 : step),z+(vertical ? step : 0),vertical,.76,.17,roadPaint);
      }
      for (const side of [-1,1]) {
        const edge = side*width*.437;
        const px = x+(vertical ? edge : 0), pz = z+(vertical ? 0 : edge);
        surfaceMark(px,pz,vertical,1.15,.10,colorScale(roadPaint,.75));
        surfaceMark(px+(vertical ? .54*side : 0),pz+(vertical ? 0 : .54*side),
          vertical,.16,.54,colorScale(roadPaint,.81));
      }
    }
  }

  foundation = 0;
  for (const [i,[x,z,w,d]] of (mission.crossings ?? []).entries()) {
    if (mission.breakableBridges) continue;
    captureEditorAsset("crossing",i);
    beginExhibit("crossing",foundation);
    for (const side of [-1,1]) {
      const edge = x+side*(w*.5-.63);
      for (let p=-d*.5+4;p<d*.5-2;p+=5.2) {
        block(edge,.02,z+p,.55,1.18,.62,wall,.87);
        trim(edge,1.02,z+p,.39,.10,.63,colorScale(neon,.9));
      }
      block(edge,.36,z,.25,.18,d-2,steel);
      block(edge,.90,z,.29,.16,d-2,wall);
      solid(edge,0,z,.61,1.20,d-2);
      light(edge,1.35,z-d*.25,neon,1.1);
      light(edge,1.35,z+d*.25,neon,1.1);
    }
    finishExhibit();
  }

  for (const [i,[x,z,w,d]] of (mission.islands ?? []).entries()) {
    captureEditorAsset("island",i);
    beginExhibit("island",foundation);
    for (const side of [-1,1]) {
      trim(x+side*(w*.5-.52),.05,z,.24,.08,d*.89,colorScale(neon,.73));
      trim(x,.05,z+side*(d*.5-.52),w*.89,.08,.24,colorScale(neon,.73));
    }
    finishExhibit();
  }

  if (!catalog) {
    const decals = mission.surfaceDecals ?? [];
    for (let i=0;i<decals.length;i++) {
      const decal = decals[i];
      captureEditorAsset("decal",i);
      drawGroundDecal(editorAsset?.details ?? piece(decal.x,decal.z,"details"),decal,surface,mission);
    }
  }

  const kit = {block,detailBlock,pipe,solid,light};
  for (const [i,[type,x,z,w,h,d,rotation = 0,variant = "auto",cladding = "default"]] of mission.works.entries()) {
    captureEditorAsset("scenery",i);
    foundation = surface.heightAt(x,z);
    beginExhibit(type,foundation);
    if (Object.hasOwn(INDUSTRIAL_PREFABS,type)) {
      drawIndustrialPrefab(type,x,z,w,h,d,rotation,variant,INDUSTRIAL_CLADDING[cladding].material,mission,kit);
      finishExhibit();
      continue;
    }
    startScenery(type,x,z,h);
    if (type === "gantry") {
      const edge = w*.5-1.75;
      for (const side of [-1,1]) {
        const column = x+side*edge;
        const bottom = surface.heightAt(column,z)-foundation;
        armor(column,bottom,z,2.45,.48,3.0,steel);
        armor(column,bottom+.40,z,1.17,h-bottom-.40,1.67,steel,.92);
        for (const foot of [-1,1]) {
          block(column,bottom+.24,z+foot*.91,1.82,.31,.57,slab,.91,MATERIAL.platedSteel);
          block(column,bottom+.53,z+foot*.84,.81,h-bottom-.61,.16,slab,.94,MATERIAL.platedSteel);
          detailBlock(column,bottom+.61,z+foot*.952,.56,.20,.029,[.58,.32,.113],1,MATERIAL.paint);
          detailBlock(column,h-1.18,z+foot*.929,.48,.057,.041,colorScale(neon,.61),1,MATERIAL.glow);
        }
        armor(column,h-.51,z,1.70,.54,d*.88,slab,.96);
        pipe([column,h-1.86,z],[column-side*2.01,h+.07,z],.14,.13,slab,8,MATERIAL.platedSteel);
        solid(column,bottom,z,1.24,h-bottom,1.83);
        const lamp = x+side*w*.245;
        armor(lamp,h-.26,z-.93,1.17,.30,.74,steel,.91);
        for (const cell of [-1,0,1]) trim(lamp+cell*.257,h-.273,z-1.02,.20,.038,.34,[.61,.78,1]);
        light(lamp,h-.48,z-.94,[.45,.60,.90],1.2);
        const flood = {point:[lamp,foundation+h-.30,z-.93],strength:1.0};
        if (editorAsset) flood.editorId = editorAsset.id;
        floods.push(flood);
      }
      armor(x,h,z,w,.29,d,steel,.97);
      solid(x,h,z,w,1.34,d,false);
      armor(x,h+1.23,z,w*.98,.25,d*1.1,slab,.97);
      for (const side of [-1,1]) {
        const rail = z+side*d*.492;
        block(x,h+.23,rail,w*.97,.23,.21,slab,1,MATERIAL.platedSteel);
        block(x,h+1.07,rail,w*.97,.21,.19,steel,1,MATERIAL.platedSteel);
        for (let at=-edge+1;at+2.15<edge;at+=2.15) {
          const first = x+at, next = first+2.15;
          detailBlock(first,h+.34,rail,.15,.79,.16,slab,1,MATERIAL.platedSteel);
          const raised = Math.round((at+edge-1)/2.15)%2===0;
          pipe([first,h+(raised ? .42 : 1.12),rail],[next,h+(raised ? 1.12 : .42),rail],
            .080,.080,slab,5,MATERIAL.platedSteel);
          if (raised) trim((first+next)*.5,h+.163,rail,w*.046,.047,.090,colorScale(neon,.69));
        }
      }
      for (const side of [-1,1]) {
        const tube = z+side*d*.33;
        pipe([x-edge,h-.16,tube],[x+edge,h-.16,tube],.16,.16,steel,8);
      }
      finishExhibit();
      continue;
    }
    if (type !== "basalt" && type !== "solar") block(x,-.85,z,w*.98,1.01,d*.98,steel,.99);
    if (type === "container" || type === "wreck") {
      const cargo = type === "container" ? [.34,.232,.215] : [.283,.264,.273];
      const rotated = d>w;
      const length = rotated ? d:w, width = rotated ? w:d;
      const place = (draw,u,y,v,l,h,s,...finish) => rotated ? draw(x+v,y,z+u,s,h,l,...finish) :
        draw(x+u,y,z+v,l,h,s,...finish);
      armor(x,.045,z,w,h,d,cargo,.95);
      armor(x,h+.032,z,w*.98,.18,d*.98,steel,.96);
      for (const side of [-1,1]) {
        const edge = width*.499*side;
        place(block,0,h*.15,edge,length*.91,h*.70,.064,cargo,.97,MATERIAL.facade);
        place(block,0,.127,edge,length*.97,.24,.13,steel,.98,MATERIAL.platedSteel);
        place(block,0,h*.891,edge,length*.96,.16,.12,slab,.98,MATERIAL.platedSteel);
        const braces = Math.min(6,Math.round(length/1.4));
        for (let i=1;i<braces;i++) {
          place(detailBlock,length*(i/braces-.5),h*.20,edge+side*.043,.113,h*.63,.092,slab,.87,MATERIAL.platedSteel);
        }
        place(trim,-length*.28,.404,edge+side*.087,length*.24,.06,.036,colorScale(neon,.58));
      }
      for (const side of [-1,1]) {
        const door = side*length*.49;
        place(armor,door,h*.09,0,.17,h*.79,width*.85,steel,.97);
        for (const latch of [-1,1]) {
          place(detailBlock,door+side*.091,h*.155,latch*width*.229,.063,h*.64,.072,slab,.91,MATERIAL.platedSteel);
          place(detailBlock,door+side*.114,h*.388,latch*width*.229,.069,.093,width*.16,cargo,1,MATERIAL.platedSteel);
          place(detailBlock,door+side*.103,h*.72,latch*width*.31,.043,.081,width*.093,[.68,.37,.14],1,MATERIAL.paint);
        }
      }
      if (type === "wreck") {
        armor(x+w*.13,h,z,w*.4,h*.37,d*.52,steel,.77);
        pipe([x-w*.3,h,z],[x+w*.41,h+h*.21,z+d*.2],.32,.19,steel,12,MATERIAL.platedSteel);
        pipe([x-w*.16,h+.08,z-d*.12],[x+w*.19,h+h*.33,z-d*.23],.083,.081,slab,8,MATERIAL.platedSteel);
      }
    } else if (type === "silo") {
      const r = w*.46;
      block(x,0,z,w,.36,d,steel);
      pipe([x,.32,z],[x,h-1.05,z],r,r,steel,18,MATERIAL.platedSteel);
      pipe([x,h-1.05,z],[x,h,z],r,r*.61,slab,18,MATERIAL.platedSteel);
      for (const y of [h*.23,h*.58,h*.87]) pipe([x,y,z],[x,y+.22,z],r*1.04,r*1.04,slab,18,MATERIAL.platedSteel);
      pipe([x,h-.77,z],[x,h-.59,z],r*1.01,r*1.01,neon,18,MATERIAL.glow);
      pipe([x-r*.78,.1,z-r*.62],[x-r*.78,h*.84,z-r*.62],.20,.20,slab);
    } else if (type === "crane") {
      armor(x,0,z,w,1.19,d,steel,.89);
      const mastW = w*.155, mastD = d*.14;
      for (const flank of [-1,1]) for (const end of [-1,1]) {
        const px=x+flank*mastW,pz=z+end*mastD;
        block(px,.92,pz,.29,h-1.18,.29,slab,.98,MATERIAL.platedSteel);
        for (let y=1.10;y+2.75<h-.33;y+=2.75) {
          pipe([px,y,pz],[x-flank*mastW,y+2.75,pz],.074,.074,steel,6,MATERIAL.platedSteel);
          pipe([px,y,pz],[px,y+2.75,z-end*mastD],.067,.067,steel,6,MATERIAL.platedSteel);
        }
      }
      for (let y=1.1;y<h-1;y+=2.75) {
        block(x,y,z,mastW*2.28,.108,mastD*2.26,steel,.98,MATERIAL.platedSteel);
      }
      armor(x,h-.79,z,w*.55,.62,d*.52,steel,.97);
      const side = x < 0 ? 1 : -1;
      const reach = 13+w*.68;
      const center=x+side*reach*.31, trolley=x+side*reach*.69;
      armor(center,h-.61,z,reach,.22,1.09,steel,.99);
      armor(center,h+.40,z,reach*.97,.16,.79,slab,.99);
      for (const flank of [-1,1]) for (let i=0;i<9;i++) {
        const start=center+reach*(i/9-.48), end=center+reach*((i+1)/9-.48);
        pipe([start,h-.36,z+flank*.43],[end,h+.425,z+flank*.38],.068,.061,slab,6,MATERIAL.platedSteel);
      }
      armor(x-side*reach*.112,h-.83,z,reach*.137,.97,1.92,steel,.95);
      armor(x+side*1.07,h-.60,z-.59,1.32,1.03,1.14,wall,.89);
      detailBlock(x+side*1.07,h-.05,z-1.153,.82,.36,.038,[.175,.236,.286],1,MATERIAL.platedSteel);
      armor(trolley,h-.74,z,.78,.34,1.12,slab,.89);
      pipe([trolley,h-.65,z],[trolley,h*.52,z],.044,.044,steel,8,MATERIAL.platedSteel);
      armor(trolley,h*.51,z,.50,.31,.55,steel,.91);
      pipe([trolley,h*.51,z],[trolley+side*.172,h*.51-.24,z],.094,.086,slab,8,MATERIAL.platedSteel);
      pipe([trolley+side*.172,h*.51-.24,z],[trolley+side*.322,h*.51-.08,z],.086,.048,slab,8,MATERIAL.platedSteel);
      trim(x+side*reach*.19,h-.38,z-.56,reach*.31,.053,.045,colorScale(neon,.74));
      solid(x+side*reach*.31,h-.6,z,reach,1.1,1.08,false);
    } else if (type === "antenna" || type === "pylon") {
      block(x,0,z,w,1.15,d,steel,.82);
      block(x,1.03,z,w*.55,h-1.03,d*.48,wall,.63);
      const bar = w*.71;
      trim(x,2.7,z-d*.24,.13,h*.68,.20);
      trim(x,h-.35,z,bar,.22,d*.47);
      if (type === "antenna") {
        pipe([x,h,z],[x,h+1.9,z-.45],.25,.29,slab);
        pipe([x,h+1,z-.14],[x,h+2.9,z-2],.65,2.75,slab,18);
        pipe([x,h+2.9,z-2],[x,h+3.4,z-2.9],.38,.17,steel);
      }
    } else if (type === "basalt") {
      write(x,z,"props",false,mesh => {
        for (const [u,v,rx,rz,height] of [[0,0,.36,.37,1],[-.25,-.12,.23,.28,.77],[.22,.19,.25,.26,.60],[-.18,.27,.17,.19,.48],[.23,-.25,.18,.18,.71]]) {
          const ox = x+u*w, oz = z+v*d, phase = random()*.43;
          const base = surface.heightAt(ox,oz);
          const lower = [], lip = [], upper = [];
          for (let i=0;i<7;i++) {
            const angle = phase+i*TAU/7;
            const a = Math.cos(angle)*w*rx*(.86+.28*random());
            const b = Math.sin(angle)*d*rz*(.86+.28*random());
            lower.push([ox+a*1.13,base-2.8,oz+b*1.12]);
            lip.push([ox+a,base+.97+random()*1.7,oz+b]);
            upper.push([ox+a*.68+.16,base+h*height*(.76+random()*.23),oz+b*.73-.15]);
          }
          for (let i=0;i<7;i++) {
            const j = (i+1)%7;
            mesh.quad(lower[j],lower[i],lip[i],lip[j],colorScale(rock,.78+random()*.35));
            mesh.quad(lip[j],lip[i],upper[i],upper[j],colorScale(rock,.82+random()*.32));
            mesh.triangle(upper[j],upper[i],[ox,base+h*height*.97,oz],colorScale(rock,1.05));
          }
        }
      });
    } else if (type === "solar") {
      for (const side of [-1,1]) block(x+side*w*.3,0,z,1.1,h*.4,1.6,steel);
      for (let i=0;i<4;i++) {
        const a = x-w*.5+i*w*.252, b = a+w*.23;
        write(x,z,"props",false,mesh => mesh.quad([a,foundation+h*.4,z+d*.43],[b,foundation+h*.4,z+d*.43],
          [b,foundation+h*.86,z-d*.44],[a,foundation+h*.86,z-d*.44],[.15,.29,.43],MATERIAL.solar));
        trim(a+w*.113,h*.41,z+d*.424,w*.23,.08,.15,colorScale(neon,.6));
      }
      solid(x,h*.36,z,w,h*.52,d,false);
    } else if (type === "transformer") {
      armor(x,0,z,w,.55,d,steel,.92);
      armor(x,.43,z,w*.79,h*.72,d*.72,wall,.89);
      armor(x,h*.71,z,w*.82,.22,d*.77,slab,.94);
      for (let p=-w*.34;p<w*.39;p+=.76) {
        block(x+p,.77,z-d*.39,.22,h*.43,.37,slab,1,MATERIAL.platedSteel);
        if (p > -w*.26 && p<w*.29) {
          pipe([x+p,h*.73,z],[x+p,h,z],.13,.11,slab,8,MATERIAL.platedSteel);
          pipe([x+p,h*.85,z],[x+p,h*.885,z],.193,.193,colorScale(neon,.65),8,MATERIAL.glow);
        }
      }
      for (const side of [-1,1]) {
        const flank = x+side*w*.388;
        armor(flank,.63,z,.26,h*.44,d*.70,steel,.91);
        for (let i=0;i<4;i++) detailBlock(flank+side*.125,.75+i*h*.078,z,.050,.040,d*.54,slab,.94,MATERIAL.platedSteel);
        const grille = x+side*w*.196;
        armor(grille,h*.30,z+d*.351,w*.27,h*.31,.15,steel,.92);
        for (let i=0;i<4;i++) detailBlock(grille,h*(.34+i*.054),z+d*.375,w*.21,.045,.036,slab,.94,MATERIAL.platedSteel);
        trim(x+side*w*.21,.63,z-d*.47,w*.21,.065,.065,colorScale(neon,.72));
      }
    } else {
      const tall = type === "bastion" || type === "dam";
      const cladding = type === "dam" ? MATERIAL.concrete : type === "hangar" ? MATERIAL.facade : MATERIAL.metal;
      armor(x,0,z,w,.50,d,steel,.99);
      block(x,.49,z,w,h-.49,d,wall,tall ? .90 : .95,cladding);
      armor(x,h-.32,z,w*.95,.37,d*.96,steel,.96);
      for (const side of type === "bastion" ? [] : [-1,1]) {
        trim(x,h*.75,z+side*d*.494,w*.83,.12,.17,neon);
        for (let p=-w*.4;p<=w*.41;p+=2.7) {
          detailBlock(x+p,.45,z+side*d*.474,tall ? .47 : .27,h*.5,.29,steel);
          if (tall) detailBlock(x+p,h*.39,z+side*d*.51,.27,.10,.11,colorScale(neon,.67),1,MATERIAL.glow);
        }
      }
      if (type === "hangar") {
        const glass = [.17,.22,.27], cold = [.24,.39,.54];
        for (const face of [-1,1]) {
          const rail = z+face*d*.484;
          block(x,h*.73,rail,w*.89,.61,.26,steel,.97);
          for (let bay=-w*.389;bay<=w*.40;bay+=2.80) {
            detailBlock(x+bay,h*.808,rail,.15,.68,.24,slab,.94);
            const span = Math.min(1.55,w*.437-bay);
            if (span <= .25) continue;
            detailBlock(x+bay+span*.5,h*.813,rail+face*.037,span,.39,.22,glass,.96);
            if (Math.round(bay/2.8)%3 !== 0) {
              detailBlock(x+bay+span*.5,h*.93,rail+face*.154,span*.92,.11,.024,
                colorScale(cold,.78),1,MATERIAL.glow);
            }
          }
        }
        for (const side of [-1,1]) {
          const ox = x+side*w*.433;
          armor(ox,h+.05,z,.44,.43,d*.78,steel,.91);
          pipe([ox,h+.42,z-d*.36],[ox,h+.42,z+d*.35],.12,.12,slab,8,MATERIAL.platedSteel);
          armor(ox,h+.21,z-d*.281,.73,.53,1.16,slab,.91);
          const service = x+side*w*.243;
          armor(service,h+.04,z-d*.14,w*.221,.38,d*.449,steel,.92);
          const vent = z-d*.288;
          block(service,h+.391,vent,w*.165,.059,d*.15,glass,.89,MATERIAL.platedSteel);
          for (let i=0;i<5;i++) detailBlock(service,h+.426,vent+d*(i-2)*.024,w*.14,.046,.042,
            slab,1,MATERIAL.platedSteel);
          for (const position of [-.31,.29]) {
            const u=x+side*w*.477,v=z+d*position;
            armor(u,.43,v,.32,h*.704,.72,steel,.86);
            armor(u,h*.74,v,.39,.18,.82,slab,.93);
          }
        }
        const door = z-d*.50-.07, doorWidth = w*.62, doorHeight = h*.56;
        armor(x,.40,door,doorWidth+.42,doorHeight+.56,.52,slab,.95);
        block(x,.51,door-.261,doorWidth*.93,doorHeight*.94,.11,colorScale(wall,.46),.99,MATERIAL.facade);
        for (const side of [-1,1]) {
          const leaf = x+side*doorWidth*.234;
          armor(leaf,.63,door-.311,doorWidth*.45,doorHeight*.833,.14,steel,.97);
          for (let row=1;row<=6;row++) {
            detailBlock(leaf,.66+row*doorHeight*.113,door-.386,doorWidth*.406,.061,.040,
              slab,.99,MATERIAL.platedSteel);
          }
          armor(x+side*doorWidth*.50,.50,door-.03,.24,doorHeight,.53,slab,.95);
          detailBlock(x+side*doorWidth*.47,doorHeight*.84,door-.30,.13,.27,.081,
            colorScale(neon,.78),1,MATERIAL.glow);
          const rear = z+d*.496, ux=x+side*w*.229;
          armor(ux,.39,rear,w*.198,h*.49,.40,steel,.93);
          block(ux,.48,rear+.197,w*.141,h*.405,.050,colorScale(wall,.48),1,MATERIAL.facade);
          trim(ux,h*.491,rear+.225,w*.113,.066,.037,[.38,.51,.69]);
          for (let rung=0;rung<4;rung++) detailBlock(ux,h*(.27+rung*.043),rear+.225,w*.132,.045,.038,
            slab,1,MATERIAL.platedSteel);
        }
      }
      if (type === "dam") {
        const face=z-d*.501, cap=z-d*.386;
        armor(x,h*.78,face,w*.91,.42,.66,steel,.96);
        for (const position of [-.36,-.12,.12,.36]) {
          const u=x+position*w;
          armor(u,.38,face,w*.186,h*.574,.49,steel,.93);
          block(u,.44,face-.23,w*.148,h*.512,.089,colorScale(wall,.53),1,MATERIAL.facade);
          armor(u,h*.64,face,.52,h*.120,.53,slab,.91);
          trim(u,h*.674,face-.279,.304,.073,.046,colorScale(neon,.60));
          for (let i=1;i<=4;i++) detailBlock(u,h*(i*.087+.087),face-.281,w*.144,.049,.044,
            slab,.96,MATERIAL.platedSteel);
        }
        for (const position of [-.47,-.24,0,.24,.47]) {
          const u=x+position*w;
          armor(u,.39,face+.039,w*.047,h*.737,.63,slab,.77);
          block(u,h+.032,cap,.10,.48,.113,steel,.98,MATERIAL.platedSteel);
        }
        block(x,h+.443,cap,w*.94,.09,.109,steel,1,MATERIAL.platedSteel);
        for (const side of [-1,1]) {
          const u=x+side*w*.418;
          pipe([u,.53,z-d*.554],[u,h*.68,z-d*.554],.39,.37,slab,12,MATERIAL.platedSteel);
          pipe([u,h*.68,z-d*.554],[u,h*.68,z-d*.32],.37,.34,steel,12,MATERIAL.platedSteel);
          for (const level of [.145,.41,.645]) {
            pipe([u,h*level-.066,z-d*.554],[u,h*level+.066,z-d*.554],.425,.425,steel,12,MATERIAL.platedSteel);
          }
        }
      }
      if (type === "bastion") {
        const rotated=d>w, long=rotated ? d:w, deep=rotated ? w:d;
        for (const side of [-1,1]) {
          const over=side*deep*.475;
          const pos=rotated ? [x+over,z] : [x,z+over];
          armor(pos[0],h*.18,pos[1],rotated ? .63 : long*.88,h*.62,rotated ? long*.88 : .63,steel,.87);
          const inset=side*(deep*.475+.344);
          const front=rotated ? [x+inset,z] : [x,z+inset];
          block(front[0],h*.548,front[1],rotated ? .09 : long*.61,.109,rotated ? long*.61 : .09,
            colorScale(wall,.53),1,MATERIAL.checkerPlate);
          for (const end of [-1,1]) {
            const run=end*long*.27, u=rotated ? front[0]+side*.049 : x+run, v=rotated ? z+run : front[1]+side*.049;
            trim(u,h*.535,v,rotated ? .088 : long*.079,.060,rotated ? long*.079 : .088,colorScale(neon,.66));
          }
        }
      }
    }
    const width = type === "pylon" || type === "antenna" ? w*.93 : w;
    const height = type === "solar" ? h*.42 : h;
    solid(x,-1.4,z,width,(type === "solar" ? h*.89 : height)+1.4,d);
    if (type !== "basalt" && type !== "wreck") light(x,h*.56,z-d*.58,neon,type === "hangar" || type === "dam" ? 1.65 : .85);
    finishScenery();
    finishExhibit();
  }

  editorAsset = null;

  if (mission.landmarkSet === undefined ? index === 0 : mission.landmarkSet === "railway") {
    for (const trackX of [-16.8,16.8]) {
      foundation = 0;
      beginExhibit("railway",surface.heightAt(trackX,-147));
      for (let z=-178;z<-116;z+=3.4) {
        for (const rail of [-.85,.85]) {
          const x = trackX+rail;
          pipe([x,surface.heightAt(x,z)+.07,z],[x,surface.heightAt(x,z+3.4)+.07,z+3.4],.048,.048,slab,6);
        }
      }
      for (let z=-178;z<-116;z+=1.8) {
        foundation = surface.heightAt(trackX,z);
        block(trackX,.015,z,3.04,.06,.40,steel);
      }
      foundation = surface.heightAt(trackX,-111);
      block(trackX,.03,-111,3.6,1.05,.86,steel,.90);
      trim(trackX,.78,-111.44,3.39,.18,.07,neon);
      solid(trackX,0,-111,3.65,1.05,.9);
      finishExhibit();
    }
  }
  if (mission.landmarkSet === undefined ? mission.lava : mission.landmarkSet === "caldera") {
    foundation = Math.max(surface.heightAt(65,77),surface.heightAt(107,77))-.5;
    beginExhibit("pipes",foundation+13.16);
    for (const z of [74.7,77,79.3]) {
      pipe([65,14,z],[107,14,z],.84,.84,slab,14);
      solid(86,13.16,z,42,1.68,1.68,false);
      for (let x=72;x<=102;x+=6) pipe([x-.18,14,z],[x+.18,14,z],.91,.91,neon,14,MATERIAL.glow);
    }
    finishExhibit();
    foundation = surface.heightAt(8.5,146.5);
    beginExhibit("overpass",foundation+15.55);
    block(8.5,15.55,146.5,61,2.5,3.4,steel,.91);
    trim(8.5,16.2,144.75,54,.18,.16);
    solid(8.5,15.55,146.5,58,2.5,3.4,false);
    finishExhibit();
  }

  const clearOf = [...mission.targets,mission.start,mission.exit,...mission.supplies,...mission.enemies];
  const rows = new Set(["hangar","container","bastion","dam","transformer","silo","wreck"]);
  const pockets = [];
  for (const [type,x,z,w,h,d] of mission.works) {
    if (!rows.has(type)) continue;
    for (let i=0;i<4;i++) {
      const side = i%2 ? -1 : 1;
      const px = x + (random()-.5)*(w+10);
      const pz = z + side*(d*.5+3.6+random()*4);
      if (mapMaterial(mission,px,pz) !== "earth" ||
        clearOf.some(([a,b]) => Math.hypot(a-px,b-pz)<6.0) ||
        mission.works.some(([,a,b,ow,,od]) => insideRect(px,pz,[a,b,ow+4,od+4])) ||
        pockets.some(rect => insideRect(px,pz,rect))) continue;
      const wide = .9+random()*1.1, deep = .85+random()*.7;
      const height = i<2 ? .92+random()*.47 : .51+random()*.34;
      foundation = surface.heightAt(px,pz);
      beginExhibit("crate",foundation);
      startScenery("crate",px,pz,height);
      block(px,0,pz,wide,height,deep,i<2 ? colorScale(wall,.84) : steel,.88);
      block(px,height,pz,wide*.81,.095,deep*.78,slab,.97);
      trim(px,height*.72,pz-deep*.473,wide*.65,.063,.07,colorScale(neon,.71));
      solid(px,0,pz,wide,height,deep);
      finishScenery();
      finishExhibit();
      pockets.push([px,pz,wide+2.7,deep+2.7]);
    }
  }

  for (const side of mission.city ? [] : [-1,1]) {
    for (let i=0;i<15;i++) {
      const along = (missionRadius(mission) > WORLD ? lerp(-world*.94,world*.94,i/14) : -205+i*28)+random()*16;
      const x = i%2 ? side*(world+8+random()*19) : along;
      const z = i%2 ? along : side*(world+8+random()*17);
      const w = 8+random()*11, d = 8+random()*16, h = 17+random()*28;
      foundation = surface.heightAt(x,z)-1.3;
      beginExhibit("tower",foundation+1.3);
      block(x,0,z,w,h,d,colorScale(wall,.75),.87);
      trim(x,h,z,w*.91,.27,d*.91,colorScale(neon,.79));
      trim(x,6,z-d*.49,.16,h*.69,.33,colorScale(neon,.73));
      solid(x,0,z,w,h,d,false);
      finishExhibit();
    }
  }

  const debrisRandom = randomFrom(mapGenerationSeed(mission,5183+index*8191));
  const looseStone = (x,z,size) => {
    if (Math.abs(x)>world-1 || Math.abs(z)>world-1 || mapMaterial(mission,x,z) !== "earth" ||
      clearOf.some(([px,pz]) => Math.hypot(x-px,z-pz) < 3)) return;
    const color = rock.map((v,i) => lerp(v,ground[i],.23+debrisRandom()*.31));
    beginExhibit("loose-rock",surface.heightAt(x,z));
    write(x,z,"details",false,mesh => drawBoulder(mesh,surface,x,z,size,color,debrisRandom));
    finishExhibit();
  };
  const debrisCount = mission.city ? 0 : missionRadius(mission) > WORLD ? 1100 : index === 2 ? 470 : 340;
  for (let i=0;i<debrisCount;i++) {
    const span = (world-8)*2;
    looseStone((debrisRandom()-.5)*span,(debrisRandom()-.5)*span,.17+debrisRandom()*(index === 2 ? .97 : .63));
  }
  for (const [x,z,w,d] of mission.roads) {
    const vertical = d > w;
    const length = vertical ? d : w;
    for (let p=-length*.5+4;p<length*.5-4;p+=9+debrisRandom()*9) {
      const edge = ((vertical ? w : d)*.5+2.4+debrisRandom()*4)*(debrisRandom() < .5 ? -1 : 1);
      const px = x+(vertical ? edge : p), pz = z+(vertical ? p : edge);
      looseStone(px,pz,.16+debrisRandom()*.56);
      looseStone(px-.75+debrisRandom()*1.5,pz-.75+debrisRandom()*1.5,.12+debrisRandom()*.21);
    }
  }
  for (const field of mission.city ? [] : terrainFields(index)) {
    const count = missionRadius(mission) > WORLD ? 34 : 20;
    for (let i=0;i<count;i++) {
      const u = (debrisRandom()-.5)*1.43, v = (debrisRandom()-.5)*1.43;
      if (u*u+v*v > .76) continue;
      const x = field.x+u*field.radiusX*field.cos-v*field.radiusZ*field.sin;
      const z = field.z+u*field.radiusX*field.sin+v*field.radiusZ*field.cos;
      const scree = 1-surface.normalAt(x,z,4)[1];
      if (scree < .018 && (field.soil[0] > .66 || field.soil[1] > .63)) continue;
      const size = .20+debrisRandom()*(.33+field.soil[2]*.25+Math.min(.28,scree*1.6));
      looseStone(x,z,size);
    }
  }

  if (catalog) return terrain;
  const plantTiles = new Map(), plantTileSize = missionRadius(mission) > WORLD ? 32 : 24;
  const plantAt = plant => {
    const key = Math.floor(plant.x/plantTileSize)+"/"+Math.floor(plant.z/plantTileSize);
    const tile = plantTiles.get(key) ?? [];
    if (!plantTiles.has(key)) plantTiles.set(key,tile);
    if (plant.kind==="deadwood") {
      for (let lod=0;lod<2;lod++) fallenTimber(tile[lod] ??= new Mesh(512),plant,surface,lod);
      scatterLitter(tile[0],plant,surface,mission);
      if (plant.seed%3===1) drawStump(tile[0],plant,surface);
      if (plant.seed%3===0) drawUnderstory(tile[0],{...plant,kind:"fern",size:.73},randomFrom(plant.seed));
      return;
    }
    const levels = isUnderstory(plant.kind) ? (mission.city && plant.kind==="grass" ? 2 : 1) : 3;
    for (let lod=0;lod<levels;lod++) {
      tile[lod] ??= new Mesh(512);
      drawFlora(tile[lod],plant,lod);
      if (lod===0 && !mission.city && (plant.kind==="shrub" || plant.kind==="grass")) {
        scatterLitter(tile[lod],plant,surface,mission);
        if (plant.kind==="grass" && plant.habitat!=="ash" && plant.seed%9===0) {
          // A separate stream keeps placement of subsequent plants unchanged.
          const flower = plant.seed%4===0;
          drawUnderstory(tile[lod],{...plant,kind:flower ? "flowers" : "weed",
            size:flower ? .66 : .38},randomFrom(plant.seed^0x41528));
        }
      }
    }
  };
  if (mission.city) terrain.forestField = scatterCityDecoration(mission,surface,clearOf,solids,plantAt,prop => {
    drawCityStreetFurniture(piece(prop.x,prop.z,prop.kind==="bench" ? "details" : "props"),prop);
  });
  else terrain.forestField = scatterFlora(mission,index,surface,clearOf,solids,plantAt);
  if (paint) terrain.forestField.paint = paint;
  const empty = new Float32Array();
  for (const tile of pieces.values()) {
    const high = tile.ground?.vertices ?? empty;
    let medium = !mission.city && high.length ? simplifyGround(surface,cells,emit,tile,8,.12) : high;
    let low = !mission.city && high.length ? simplifyGround(surface,cells,emit,tile,16,.38) : high;
    if (medium.length === high.length) medium = high;
    if (low.length >= medium.length) low = medium;
    const props = tile.props?.vertices ?? empty;
    const details = tile.details?.vertices ?? empty;
    terrain.chunks.push({...chunkBounds([high,props,details]),ground:[high,medium,low],props,details});
  }
  for (const asset of editorAssets?.values() ?? []) {
    const {id,prop} = asset;
    asset.props = asset.props.vertices;
    asset.details = asset.details.vertices;
    const vertices = [asset.props,asset.details,prop?.vertices ?? empty];
    asset.bounds = chunkBounds(vertices);
    if (asset.props.length || asset.details.length) {
      terrain.chunks.push({...chunkBounds(vertices.slice(0,2)),editorId:id,ground:[empty,empty,empty],
        props:asset.props,details:asset.details});
    }
  }
  for (const tile of plantTiles.values()) {
    const vegetation = Array.from({length:3},(_,lod) => tile[lod]?.vertices ?? empty);
    const bounds = chunkBounds(vegetation);
    // Include the small bend of grass tips in view culling.
    bounds.min[0] -= .35;
    bounds.max[0] += .35;
    bounds.min[2] -= .16;
    bounds.max[2] += .16;
    terrain.chunks.push({...bounds,ground:[empty,empty,empty],props:empty,details:empty,vegetation});
  }
  const plantSolids = indexSolids(solids);
  terrain.grassField = new GrassCoverField(mission,index,surface,plantSolids,false,paint);
  terrain.grassBlades = new GrassCoverField(mission,index,surface,plantSolids,true,paint);
  return terrain;
}

const COLLISION_CELL = 26;

function indexSolids(solids) {
  const cells = new Map();
  const cell = v => Math.floor(v/COLLISION_CELL);
  for (const solid of solids) {
    for (let x=cell(solid.min[0]-1.5);x<=cell(solid.max[0]+1.5);x++) {
      for (let z=cell(solid.min[2]-1.5);z<=cell(solid.max[2]+1.5);z++) {
        const key = x + "/" + z;
        if (!cells.has(key)) cells.set(key,[]);
        cells.get(key).push(solid);
      }
    }
  }
  return cells;
}

function nearbySolids(cells,x,z) {
  return cells.get(Math.floor(x/COLLISION_CELL) + "/" + Math.floor(z/COLLISION_CELL)) ?? [];
}

function grassTileSolids(cells,minX,minZ,maxX,maxZ) {
  if (!cells?.size) return null;
  const firstX = Math.floor(minX/COLLISION_CELL), lastX = Math.floor(maxX/COLLISION_CELL);
  const firstZ = Math.floor(minZ/COLLISION_CELL), lastZ = Math.floor(maxZ/COLLISION_CELL);
  let candidates;
  for (let x=firstX;x<=lastX;x++) {
    for (let z=firstZ;z<=lastZ;z++) {
      const bucket = cells.get(x+"/"+z);
      if (!bucket) continue;
      for (const solid of bucket) {
        const {min,max} = solid;
        if (minX <= max[0]+.48 && maxX >= min[0]-.48 && minZ <= max[2]+.48 && maxZ >= min[2]-.48) {
          (candidates ??= new Set()).add(solid);
        }
      }
    }
  }
  return candidates ? [...candidates] : null;
}

function collectSolidCell(cells,hits,x,z) {
  const bucket = cells.get(x+"/"+z);
  if (!bucket) return;
  for (const solid of bucket) {
    if (!solid.prop || solid.prop.hp > 0) hits.add(solid);
  }
}

function solidsInGridRectangle(cells,firstX,firstZ,lastX,lastZ) {
  const hits = new Set();
  for (let i=firstX;i<=lastX;i++) {
    for (let j=firstZ;j<=lastZ;j++) collectSolidCell(cells,hits,i,j);
  }
  return hits;
}

function solidsInRectangle(cells,x,z,endX,endZ) {
  const cell = value => Math.floor(value/COLLISION_CELL);
  return solidsInGridRectangle(cells,cell(Math.min(x,endX)),cell(Math.min(z,endZ)),
    cell(Math.max(x,endX)),cell(Math.max(z,endZ)));
}

function solidsAlongRay(cells,start,direction,range) {
  const [x,,z] = start;
  const endX = x+direction[0]*range, endZ = z+direction[2]*range;
  const dx = endX-x, dz = endZ-z;
  const cell = value => Math.floor(value/COLLISION_CELL);
  const firstX = cell(Math.min(x,endX)), lastX = cell(Math.max(x,endX));
  const firstZ = cell(Math.min(z,endZ)), lastZ = cell(Math.max(z,endZ));
  if (firstX===lastX || firstZ===lastZ || (lastX-firstX)*(lastZ-firstZ)===1) {
    return solidsInGridRectangle(cells,firstX,firstZ,lastX,lastZ);
  }
  const hits = new Set();
  for (let column=firstX;column<=lastX;column++) {
    const startT = clamp((column*COLLISION_CELL-x)/dx,0,1);
    const endT = clamp(((column+1)*COLLISION_CELL-x)/dx,0,1);
    const a = z+dz*startT, b = z+dz*endT;
    // Include both cells at an interior grid crossing, even if the ray only touches a corner.
    const low = Math.max(firstZ,cell(Math.min(a,b)-.0000001));
    const high = Math.min(lastZ,cell(Math.max(a,b)+.0000001));
    for (let row=low;row<=high;row++) {
      collectSolidCell(cells,hits,column,row);
    }
  }
  return hits;
}
