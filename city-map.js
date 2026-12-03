"use strict";

const CITY_MAX_RADIUS = 5000;
const CITY_MAX_BYTES = 16 * 1024 * 1024;
const CITY_FEATURE_LIMITS = {roads:42000,bridges:4000,streams:5000,water:4000,buildings:28000};
const CITY_MESH_LIMITS = {roads:90000,bridges:12000,streams:18000,water:100000,buildings:145000};
const CITY_WATER_RING_LIMIT = 8192;
const CITY_NORTH_UP = "east-x-north-z";
const CITY_RELEASE = "2026-11-18.0";
const CITY_DATA_CREDITS = [
  "© Overture Maps Foundation — https://docs.overturemaps.org/attribution/",
  "© OpenStreetMap contributors — https://www.openstreetmap.org/copyright",
  "Open Database License 1.0 — https://opendatacommons.org/licenses/odbl/1-0/"
];
const CITY_ELEVATION_CREDIT = "Terrain Tiles — https://registry.opendata.aws/terrain-tiles/";
const CITY_CELL = 64;
const CITY_BANK_SEARCH = 80;
const CITY_WADING_DEPTH = 1.15;
const CITY_RUNTIME = new WeakMap();

function validCityLayer(city,radius) {
  if (!city || typeof city !== "object" || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(city.release) ||
      (Object.hasOwn(city,"orientation") && city.orientation!==CITY_NORTH_UP) ||
      !Array.isArray(city.center) || city.center.length !== 2 ||
      !mapNumber(city.center[0],-180,180) || !mapNumber(city.center[1],-85,85)) return false;
  const point = ([x,z]) => mapNumber(x,-radius,radius) && mapNumber(z,-radius,radius);
  const validRing = (ring,limit) => Array.isArray(ring) && ring.length>=3 && ring.length<=limit &&
    ring.every(p => Array.isArray(p) && p.length===2 && point(p));
  for (const [layer,limit] of Object.entries(CITY_FEATURE_LIMITS)) {
    const features = city[layer];
    if (!Array.isArray(features) || features.length > limit) return false;
    let meshSize = 0;
    for (const feature of features) {
      if (!Array.isArray(feature)) return false;
      if (layer === "water") {
        const [height,ring,holes] = feature;
        if (height!==0 || !validRing(ring,CITY_WATER_RING_LIMIT) || feature.length>3 ||
            (feature.length===3 && (!Array.isArray(holes) ||
              holes.some(hole => !validRing(hole,CITY_WATER_RING_LIMIT))))) return false;
      } else if (layer === "buildings") {
        const [height,ring] = feature;
        if (feature.length!==2 || !mapNumber(height,0,180) || !validRing(ring,120)) return false;
      } else if (feature.length !== 5 || !point(feature) || !point(feature.slice(2,4)) || !mapNumber(feature[4],1,100)) return false;
      meshSize += cityFeatureMeshSize(layer,feature);
      if (meshSize>CITY_MESH_LIMITS[layer]) return false;
    }
  }
  const elevation = city.elevation;
  if (elevation === null) return true;
  return elevation && Number.isInteger(elevation.size) && mapNumber(elevation.size,2,257) &&
    Array.isArray(elevation.samples) && elevation.samples.length === elevation.size**2 &&
    elevation.samples.every(sample => mapNumber(sample,-12000,12000));
}

function cityFeatureMeshSize(layer,feature) {
  if (layer === "water") return feature[1].length+(feature[2] ?? []).reduce((sum,ring) => sum+ring.length,0);
  if (layer === "buildings") return feature[1].length;
  return Math.ceil(Math.hypot(feature[0]-feature[2],feature[1]-feature[3])/18);
}

function cityNorthUp(city) {
  if (city.orientation===CITY_NORTH_UP) return city;
  const line = ([x,z,a,b,w]) => [x,-z,a,-b,w];
  const ring = points => points.map(([x,z]) => [x,-z]);
  const {elevation} = city;
  let orientedElevation = null;
  if (elevation) {
    const {size,samples} = elevation;
    orientedElevation = {...elevation,samples:Array.from({length:samples.length},(_,i) =>
      samples[(size-1-Math.floor(i/size))*size+i%size])};
  }
  return {...city,orientation:CITY_NORTH_UP,
    roads:city.roads.map(line),bridges:city.bridges.map(line),streams:city.streams.map(line),
    buildings:city.buildings.map(([height,points]) => [height,ring(points)]),
    water:city.water.map(([height,outer,holes]) => holes ? [height,ring(outer),holes.map(ring)] : [height,ring(outer)]),
    elevation:orientedElevation};
}

function cityElevation(city,radius,x,z) {
  if (!city.elevation) return 0;
  const {size,samples} = city.elevation, last = size-1;
  const u = clamp((x/radius+1)*last*.5,0,last), v = clamp((z/radius+1)*last*.5,0,last);
  const i = Math.min(last-1,Math.floor(u)), j = Math.min(last-1,Math.floor(v)), k = j*size+i;
  return lerp(lerp(samples[k],samples[k+1],u-i),lerp(samples[k+size],samples[k+size+1],u-i),v-j);
}

function cityRingBounds(ring) {
  const box = [Infinity,Infinity,-Infinity,-Infinity];
  for (const [x,z] of ring) {
    box[0] = Math.min(box[0],x);
    box[1] = Math.min(box[1],z);
    box[2] = Math.max(box[2],x);
    box[3] = Math.max(box[3],z);
  }
  return box;
}

function cityPointInRing(ring,x,z) {
  let inside = false;
  for (let i=0,j=ring.length-1;i<ring.length;j=i++) {
    const [a,b] = ring[i], [c,d] = ring[j];
    if ((b>z) !== (d>z) && x < (c-a)*(z-b)/(d-b)+a) inside = !inside;
  }
  return inside;
}

function cityWaterRegion(rings) {
  const parts = rings.map(ring => {
    const [left,top,right,bottom] = cityRingBounds(ring);
    if (ring.length<72 || bottom===top) return (x,z) => x>=left && x<=right && z>=top && z<=bottom &&
      cityPointInRing(ring,x,z);
    const count = Math.min(96,Math.ceil(ring.length/22));
    const bands = Array.from({length:count},() => []);
    const band = z => Math.min(count-1,Math.floor((z-top)/(bottom-top)*count));
    for (let i=0;i<ring.length;i++) {
      const a = ring[i], b = ring[(i+1)%ring.length];
      if (a[1]===b[1]) continue;
      const first = band(Math.min(a[1],b[1])), last = band(Math.max(a[1],b[1]));
      for (let row=first;row<=last;row++) bands[row].push([a,b]);
    }
    return (x,z) => {
      if (x<left || x>right || z<top || z>bottom) return false;
      let inside = false;
      for (const [[a,b],[c,d]] of bands[band(z)]) {
        if ((b>z)!==(d>z) && x<(c-a)*(z-b)/(d-b)+a) inside = !inside;
      }
      return inside;
    };
  });
  const [outer,...holes] = parts;
  return {bounds:cityRingBounds(rings[0]),outer,
    contains:(x,z) => outer(x,z) && !holes.some(test => test(x,z))};
}

function citySegmentDistance(segment,x,z) {
  const [a,b,c,d] = segment, dx = c-a, dz = d-b;
  const t = clamp(((x-a)*dx+(z-b)*dz)/(dx*dx+dz*dz || 1),0,1);
  return Math.hypot(x-a-dx*t,z-b-dz*t);
}

function cityNearRing(ring,x,z,padding) {
  if (cityPointInRing(ring,x,z)) return true;
  for (let i=0;i<ring.length;i++) {
    const [a,b] = ring[i], [c,d] = ring[(i+1)%ring.length];
    if (citySegmentDistance([a,b,c,d],x,z)<padding) return true;
  }
  return false;
}

function cityClipEdge(a,b,[left,top,right,bottom]) {
  const dx = b[0]-a[0], dz = b[1]-a[1];
  let from = 0, to = 1;
  for (const [direction,offset] of [[-dx,a[0]-left],[dx,right-a[0]],[-dz,a[1]-top],[dz,bottom-a[1]]]) {
    if (!direction && offset<0) return null;
    if (direction<0) from = Math.max(from,offset/direction);
    if (direction>0) to = Math.min(to,offset/direction);
  }
  return from<=to ? [[a[0]+dx*from,a[1]+dz*from],[a[0]+dx*to,a[1]+dz*to]] : null;
}

function cityHullIntersects(ring,x,z,cos,sin,halfWidth,halfLength) {
  if (!ring.length) return false;
  if (cityPointInRing(ring,x,z)) return true;
  const bounds = [-halfWidth,-halfLength,halfWidth,halfLength];
  const local = ([a,b]) => [(a-x)*cos-(b-z)*sin,(a-x)*sin+(b-z)*cos];
  let previous = local(ring[ring.length-1]);
  for (const point of ring) {
    const current = local(point);
    if (cityClipEdge(previous,current,bounds)) return true;
    previous = current;
  }
  return false;
}

function cityRoofHeight(solid,x,z) {
  if (!solid.roof) return solid.max[1];
  return Math.min(...solid.roof.planes.map(plane => cityRoofPlaneHeight(plane,x,z)));
}

function cityRoofPlaneHeight({normal:[a,b,c],point:[px,py,pz]},x,z) {
  return py-(a*(x-px)+c*(z-pz))/b;
}

function citySolidSection(solid,height) {
  if (!solid.roof || height<=solid.roof.eaves) return solid.footprint;
  let ring = solid.footprint;
  for (const {normal:[a,b,c],point:[px,py,pz]} of solid.roof.planes) {
    const side = ([x,z]) => a*(x-px)+b*(height-py)+c*(z-pz);
    const clipped = [];
    for (let i=0;i<ring.length;i++) {
      const current = ring[i], previous = ring[(i+ring.length-1)%ring.length];
      const at = side(current), from = side(previous);
      if ((at<=0)!==(from<=0)) {
        const t = from/(from-at);
        clipped.push([lerp(previous[0],current[0],t),lerp(previous[1],current[1],t)]);
      }
      if (at<=0) clipped.push(current);
    }
    ring = clipped;
  }
  return ring;
}

function cityRayPrism(start,ray,solid,range) {
  const {min,max,footprint,roof} = solid, near = rayBox(start,ray,min,max,range);
  if (near === Infinity) return null;
  const [x,y,z] = start, [dx,dy,dz] = ray;
  const enteringHeight = y+dy*near;
  const onFloor = Math.abs(enteringHeight-min[1])<.00001;
  const onFlatRoof = !roof && Math.abs(enteringHeight-max[1])<.00001;
  if ((near===0 || onFloor || onFlatRoof) && cityPointInRing(footprint,x+dx*near,z+dz*near) &&
      enteringHeight<=cityRoofHeight(solid,x+dx*near,z+dz*near)+.00001) {
    return {distance:near,normal:[0,dy>0 ? -1 : 1,0]};
  }
  let contact = null;
  for (const {normal,point} of roof?.planes ?? []) {
    const facing = dot(normal,ray);
    if (facing>=-1e-8) continue;
    const distance = dot(normal,sub(point,start))/facing;
    if (distance<Math.max(0,near-.00001) || distance>range) continue;
    const px = x+dx*distance, pz = z+dz*distance;
    if (y+dy*distance>cityRoofHeight(solid,px,pz)+.00001 || !cityPointInRing(footprint,px,pz)) continue;
    contact = {distance,normal};
    range = distance;
  }
  for (let i=0;i<footprint.length;i++) {
    const [a,b] = footprint[i], [c,d] = footprint[(i+1)%footprint.length];
    const sx = c-a, sz = d-b, divisor = dx*sz-dz*sx;
    if (Math.abs(divisor)<1e-8) continue;
    const ox = a-x, oz = b-z;
    const t = (ox*sz-oz*sx)/divisor, edge = (ox*dz-oz*dx)/divisor, at = y+dy*t;
    if (t<Math.max(0,near-.00001) || t>range || edge<0 || edge>1 || at<min[1] ||
        at>cityRoofHeight(solid,x+dx*t,z+dz*t)+.00001) continue;
    const sign = divisor>0 ? 1 : -1;
    const span = Math.hypot(sx,sz);
    contact = {distance:t,normal:[-sz/span*sign,0,sx/span*sign]};
    range = t;
  }
  return contact;
}

function cityGable(ring,floor,top,height,tone) {
  if (ring.length!==4 || height<5 || height>18 || tone<.27) return null;
  const edges = ring.map(([x,z],i) => [ring[(i+1)%4][0]-x,ring[(i+1)%4][1]-z]);
  const lengths = edges.map(edge => Math.hypot(...edge)), short = Math.min(...lengths);
  if (short<5 || short>23 || Math.max(...lengths)>short*3.1) return null;
  for (let i=0;i<4;i++) {
    const next = (i+1)%4, opposite = (i+2)%4;
    const angle = edges[i][0]*edges[next][0]+edges[i][1]*edges[next][1];
    if (Math.abs(angle)/(lengths[i]*lengths[next])>.10 ||
        Math.abs(lengths[i]-lengths[opposite])>Math.min(lengths[i],lengths[opposite])*.15) return null;
  }
  const start = lengths[0]+lengths[2] <= lengths[1]+lengths[3] ? 0 : 1;
  const rise = Math.min(3.2,height*.32,short*.23);
  const eaves = Math.max(floor+3,top-rise);
  const [a,b,c,d] = Array.from({length:4},(_,i) => {
    const [x,z] = ring[(start+i)%4];
    return [x,eaves,z];
  });
  const ridge = (a,b) => [(a[0]+b[0])*.5,top,(a[2]+b[2])*.5];
  const first = ridge(a,b), second = ridge(c,d);
  const faces = [[a,first,second,d],[first,b,c,second]];
  const plane = (a,b,c) => ({point:a,normal:normalized(cross(sub(b,a),sub(c,a)))});
  const planes = [plane(a,first,second),plane(first,b,second)];
  d[1] = cityRoofPlaneHeight(planes[0],d[0],d[2]);
  c[1] = cityRoofPlaneHeight(planes[1],c[0],c[2]);
  if ([c,d].some(point => Math.abs(point[1]-eaves)>.35)) return null;
  return {eaves:Math.min(eaves,c[1],d[1]),faces,planes,ends:new Map([[start,first],[(start+2)%4,second]])};
}

function citySegmentBounds([a,b,c,d,width]) {
  const pad = width*.5;
  return [Math.min(a,c)-pad,Math.min(b,d)-pad,Math.max(a,c)+pad,Math.max(b,d)+pad];
}

function cityStreamRing([a,b,c,d,width]) {
  const length = Math.hypot(c-a,d-b) || 1, pad = width*.5;
  const dx = (d-b)/length*pad, dz = (a-c)/length*pad;
  return [[a-dx,b-dz],[c-dx,d-dz],[c+dx,d+dz],[a+dx,b+dz]];
}

function cityWaterDepth(shoreDistance) {
  return 7.4*shoreDistance/(shoreDistance+16);
}

function cityFeatureIndex(features,boundsFor) {
  const cells = new Map(), large = [];
  for (const feature of features) {
    const bounds = boundsFor(feature), [a,b,c,d] = bounds.map(value => Math.floor(value/CITY_CELL));
    const entry = {feature,bounds};
    if ((c-a+1)*(d-b+1)>256) {
      large.push(entry);
      continue;
    }
    for (let x=a;x<=c;x++) {
      let column = cells.get(x);
      if (!column) cells.set(x,column = new Map());
      for (let z=b;z<=d;z++) {
        let entries = column.get(z);
        if (!entries) column.set(z,entries = []);
        entries.push(entry);
      }
    }
  }
  const matches = (entries,x,z,visit) => {
    for (const {feature,bounds:[a,b,c,d]} of entries) {
      if (x>=a && x<=c && z>=b && z<=d && visit(feature)) return true;
    }
    return false;
  };
  const query = features.length ? (x,z,visit) => {
    const local = cells.get(Math.floor(x/CITY_CELL))?.get(Math.floor(z/CITY_CELL));
    return (local && matches(local,x,z,visit)) || matches(large,x,z,visit);
  } : () => false;
  query.overlaps = (minX,minZ,maxX,maxZ) => {
    const intersects = ({bounds:[a,b,c,d]}) => minX<=c && maxX>=a && minZ<=d && maxZ>=b;
    if (large.some(intersects)) return true;
    for (let x=Math.floor(minX/CITY_CELL);x<=Math.floor(maxX/CITY_CELL);x++) {
      const column = cells.get(x);
      if (!column) continue;
      for (let z=Math.floor(minZ/CITY_CELL);z<=Math.floor(maxZ/CITY_CELL);z++) {
        if (column.get(z)?.some(intersects)) return true;
      }
    }
    return false;
  };
  return query;
}

function cityRuntime(city,radius = Infinity) {
  const cached = CITY_RUNTIME.get(city);
  if (cached?.radius === radius) return cached.runtime;
  const channels = [...city.water.map(([,outer,holes]) => [outer,...(holes ?? [])]),
    ...city.streams.map(line => [cityStreamRing(line)])];
  const water = cityFeatureIndex(channels.map(cityWaterRegion),region => region.bounds);
  const bridges = cityFeatureIndex(city.bridges,citySegmentBounds);
  const roads = cityFeatureIndex(city.roads,([a,b,c,d,w]) => citySegmentBounds([a,b,c,d,w+14]));
  const buildings = cityFeatureIndex(city.buildings,entry => {
    const [a,b,c,d] = cityRingBounds(entry[1]);
    return [a-3,b-3,c+3,d+3];
  });
  const bridge = (x,z) => bridges(x,z,line => citySegmentDistance(line,x,z) < line[4]*.5);
  const covered = (x,z) => water(x,z,region => region.contains(x,z));
  let banks;
  const coveredShoreDistance = (x,z) => {
    banks ??= cityFeatureIndex(channels.flat().flatMap(ring => ring.map(([a,b],i) => {
      const [c,d] = ring[(i+1)%ring.length];
      return [a,b,c,d,CITY_BANK_SEARCH*2];
    })),citySegmentBounds);
    let shore = CITY_BANK_SEARCH;
    banks(x,z,([a,b,c,d]) => {
      const dx = c-a, dz = d-b, length = Math.hypot(dx,dz);
      if (length<.001) return false;
      if ((Math.abs(dx)<.02 && Math.abs(Math.abs(a)-radius)<.06) ||
          (Math.abs(dz)<.02 && Math.abs(Math.abs(b)-radius)<.06)) return false;
      const t = clamp(((x-a)*dx+(z-b)*dz)/(length*length),0,1);
      const gap = Math.hypot(x-a-dx*t,z-b-dz*t);
      if (gap>=shore) return false;
      const inset = Math.min(.25,.23/length), sample = clamp(t,inset,1-inset);
      const px = a+dx*sample, pz = b+dz*sample;
      const nx = -dz/length*.22, nz = dx/length*.22;
      // Interior edges shared by tiles or overlapping water features are not banks.
      if (covered(px+nx,pz+nz) !== covered(px-nx,pz-nz)) shore = gap;
      return false;
    });
    return shore;
  };
  const shoreDistance = (x,z) => covered(x,z) ? coveredShoreDistance(x,z) : 0;
  const wet = (x,z) => covered(x,z) && !bridge(x,z);
  const bridgeLift = (x,z) => Math.min(.7,coveredShoreDistance(x,z)*.12);
  const result = {
    wet,
    mayHaveWater:water.overlaps,
    mayHaveRoads:roads.overlaps,
    bridge,
    shoreDistance,
    deckLift:(x,z) => bridge(x,z) && covered(x,z) ? bridgeLift(x,z) : 0,
    waterLift(x,z,crossings,islands) {
      if (!covered(x,z)) return 0;
      if (bridge(x,z)) return bridgeLift(x,z);
      return dryCityGroundAt(x,z,crossings,islands) ? 0 : .09;
    },
    road:(x,z) => roads(x,z,line => citySegmentDistance(line,x,z) <= line[4]*.5),
    roadBuffer:(x,z,padding) => roads(x,z,line => citySegmentDistance(line,x,z)<line[4]*.5+padding),
    otherRoad:(x,z,excluded,before,after) => roads(x,z,line =>
      line!==excluded && line!==before && line!==after && citySegmentDistance(line,x,z)<=line[4]*.5),
    roadOutside:(x,z,excluded) => roads(x,z,line => !excluded.has(line) && citySegmentDistance(line,x,z)<=line[4]*.5),
    blocked:(x,z) => buildings(x,z,([,ring]) => cityNearRing(ring,x,z,3))
  };
  CITY_RUNTIME.set(city,{radius,runtime:result});
  return result;
}

function scatterCityDecoration(mission,surface,clearOf,solids,plantAt,streetAt) {
  const {city,cityGeography:geography} = mission;
  const radius = missionRadius(mission), random = randomFrom(mapGenerationSeed(mission,0x645ba97));
  const solidIndex = indexSolids(solids);
  const manualRoads = [...mission.roads,...mission.crossings];
  const occupied = new Map(), spacing = 7;
  const nearby = (x,z,range) => {
    const a = Math.floor(x/spacing), b = Math.floor(z/spacing);
    for (let i=a-1;i<=a+1;i++) for (let j=b-1;j<=b+1;j++) {
      if (occupied.get(i+":"+j)?.some(([px,pz]) => Math.hypot(x-px,z-pz)<range)) return true;
    }
    return false;
  };
  const claim = (x,z) => {
    const key = Math.floor(x/spacing)+":"+Math.floor(z/spacing);
    if (!occupied.has(key)) occupied.set(key,[]);
    occupied.get(key).push([x,z]);
  };
  const clear = (x,z,padding) => {
    if (Math.max(Math.abs(x),Math.abs(z))>radius-4 || geography.roadBuffer(x,z,padding) || geography.bridge(x,z) ||
        geography.blocked(x,z) || geography.wet(x,z) ||
        clearOf.some(([a,b]) => Math.hypot(x-a,z-b)<padding+5) ||
        manualRoads.some(([a,b,w,d]) => Math.abs(x-a)<w*.5+padding &&
          Math.abs(z-b)<d*.5+padding)) return false;
    return !nearbySolids(solidIndex,x,z).some(({min,max}) =>
      x>min[0]-padding && x<max[0]+padding && z>min[2]-padding && z<max[2]+padding);
  };
  const nearWater = (x,z) => geography.wet(x+2.3,z) || geography.wet(x-2.3,z) ||
    geography.wet(x,z+2.3) || geography.wet(x,z-2.3);
  const pitch = Math.max(12,radius/27);
  for (let bx=-radius;bx<radius;bx+=pitch) for (let bz=-radius;bz<radius;bz+=pitch) {
    const x = bx+random()*pitch, z = bz+random()*pitch;
    const canopy = Math.sin(x*.038+z*.017)*Math.cos(z*.047-x*.013);
    const variant = random(), chance = random();
    if (chance>.34+canopy*.23) continue;
    const tall = variant<.48, padding = tall ? 4.7 : 2.2;
    if (!clear(x,z,padding) || nearby(x,z,tall ? 6.8 : 3.2) ||
        surface.normalAt(x,z,2)[1]<(tall ? .89 : .76)) continue;
    if (tall && nearWater(x,z)) continue;
    const kind = tall ? (variant<.12 ? "birch" : "tree") : variant<.73 ? "shrub" : variant<.93 ? "grass" : "flowers";
    const size = kind==="grass" || kind==="flowers" ? .66+random()*.42 : tall ? 5.7+random()*3.5 : 1.2+random()*1.7;
    claim(x,z);
    plantAt({x,z,y:surface.heightAt(x,z),kind,size,habitat:"meadow",seed:Math.floor(random()*0x80000000)});
  }
  const limit = Math.min(140,Math.ceil(radius/2.5));
  const verges = radius<=1250 ? city.roads : city.roads.filter(([x,z,a,b]) =>
    Math.max(Math.abs(x+a),Math.abs(z+b))<=Math.max(2600,radius*.7));
  let placed = 0;
  for (const [x,z,a,b,width] of verges) {
    if (placed>=limit) break;
    const length = Math.hypot(a-x,b-z), chance = random();
    if (width<6 || length<9 || chance>Math.min(.56,length/79)) continue;
    const dx = (a-x)/length, dz = (b-z)/length, side = random()<.5 ? -1 : 1;
    const px = lerp(x,a,.5)+dz*side*(width*.5+2.3), pz = lerp(z,b,.5)-dx*side*(width*.5+2.3);
    if (!clear(px,pz,1.35) || nearby(px,pz,6) || surface.normalAt(px,pz,1)[1]<.94) continue;
    claim(px,pz);
    streetAt({x:px,z:pz,y:surface.heightAt(px,pz),dx,dz,side,kind:random()<.72 ? "lamp" : "bench"});
    placed++;
  }

  return new ForestField(mission,surface,(x,z) => clear(x,z,2.4) &&
    !nearby(x,z,3.8) && !nearWater(x,z));
}

function drawCityStreetFurniture(mesh,{x,y,z,dx,dz,side,kind}) {
  const metal = [.23,.28,.28];
  if (kind==="lamp") {
    const arm = [x-dz*side*.73,y+4.81,z+dx*side*.73];
    mesh.cylinder([x,y,z],[x,y+4.81,z],.085,.057,metal,MATERIAL.metal,6);
    mesh.cylinder([x,y+4.81,z],arm,.049,.043,metal,MATERIAL.metal,5);
    mesh.block(arm[0],arm[1]-.07,arm[2],.22,.13,.32,[.67,.66,.54],0,.94,MATERIAL.paint);
    return;
  }
  const angle = Math.atan2(dx,dz), wood = [.42,.30,.21];
  mesh.block(x,y+.43,z,.51,.08,1.66,wood,angle,1,MATERIAL.crate);
  mesh.block(x+dz*side*.23,y+.52,z-dx*side*.23,.08,.33,1.66,wood,angle,1,MATERIAL.crate);
  for (const end of [-1,1]) {
    mesh.block(x+dx*end*.60,y,z+dz*end*.60,.29,.43,.09,metal,angle,1,MATERIAL.metal);
  }
}

function cityMissionPoints(city,radius) {
  const geography = cityRuntime(city,radius), span = Math.min(radius-8,800);
  const step = span < 180 ? 8 : 13, middle = Math.floor(span/step), width = 2*middle+1;
  const coordinate = i => [(i%width-middle)*step,(Math.floor(i/width)-middle)*step];
  const open = new Uint8Array(width**2);
  const clear = (x,z) => !geography.blocked(x,z) && !geography.wet(x,z);
  for (let i=0;i<open.length;i++) open[i] = clear(...coordinate(i)) ? 1 : 0;
  const candidates = Array.from({length:open.length},(_,i) => i).filter(i => open[i]);
  candidates.sort((a,b) => {
    const quality = i => {
      const [x,z] = coordinate(i);
      return Math.hypot(x,z)-(geography.road(x,z) ? 45 : 0);
    };
    return quality(a)-quality(b);
  });
  let attempts = 0;
  for (const start of candidates) {
    if (open[start] !== 1) continue;
    if (++attempts>24) break;
    const queue = [start];
    open[start] = 2;
    const [sx,sz] = coordinate(start);
    for (let i=0;i<queue.length && queue.length<1400;i++) {
      const from = queue[i], column = from%width, [x,z] = coordinate(from);
      const neighbors = [column ? from-1 : -1,column<width-1 ? from+1 : -1,from-width,from+width];
      for (const to of neighbors) {
        if (open[to] !== 1) continue;
        const [nx,nz] = coordinate(to);
        const metres = Math.hypot(nx-sx,nz-sz);
        if (metres > 570 || ![.2,.4,.6,.8].every(t => clear(lerp(x,nx,t),lerp(z,nz,t))) ||
            Math.abs(cityElevation(city,radius,x,z)-cityElevation(city,radius,nx,nz))>step*.45) continue;
        open[to] = 2;
        queue.push(to);
      }
    }
    const distance = i => { const [x,z] = coordinate(i); return Math.hypot(x-sx,z-sz); };
    const mission = queue.filter(i => distance(i) >= Math.min(42,span*.38)).sort((a,b) => distance(a)-distance(b));
    if (mission.length < 2) continue;
    const make = (kind,i) => {
      const [x,z] = coordinate(i);
      return {id:"city-"+kind,kind,x,z};
    };
    const exit = mission[mission.length-1], [ex,ez] = coordinate(exit);
    const targets = [];
    for (const i of mission) {
      const [x,z] = coordinate(i);
      if (Math.hypot(x-ex,z-ez)<20 || distance(i)<distance(exit)*.30 ||
          targets.some(target => Math.hypot(x-target.x,z-target.z)<Math.min(105,span*.36))) continue;
      targets.push({...make("target",i),id:"city-target-"+targets.length,model:0,core:true});
      if (targets.length===3) break;
    }
    if (!targets.length) continue;
    return [make("start",start),...targets,make("exit",exit)];
  }
  return [];
}

function cityRoadJunctions(roads,detailRange = Infinity) {
  const locations = new Map(), crossings = new Map(), joins = new Map(), patches = [];
  for (const line of roads) {
    const [a,b,c,d,width] = line, length = Math.hypot(c-a,d-b);
    if (length<.4) continue;
    for (const [x,z,sign] of [[a,b,1],[c,d,-1]]) {
      const key = x+":"+z;
      if (!locations.has(key)) locations.set(key,{x,z,branches:[]});
      locations.get(key).branches.push({line,sign,length,width,dx:(c-a)*sign/length,dz:(d-b)*sign/length});
    }
  }
  for (const {x,z,branches} of locations.values()) {
    const directions = [];
    for (const branch of branches) {
      if (!directions.some(({dx,dz}) => dx*branch.dx+dz*branch.dz>.94)) directions.push(branch);
    }
    if (directions.length<2) continue;
    if (directions.length===2 && branches.length===2) {
      const [a,b] = directions;
      const [dx,,dz] = normalized([a.dx-b.dx,0,a.dz-b.dz]);
      const scale = 1/(dx*a.dx+dz*a.dz);
      const width = (a.width+b.width)*.5;
      const reach = Math.sqrt(Math.max(0,scale*scale-1))*width*.5;
      if (scale<=1.24 && reach+Math.abs(a.width-b.width)*.25<Math.min(a.length,b.length)*.45) {
        for (const [direction,side] of [[a,1],[b,-1]]) {
          if (!joins.has(direction.line)) joins.set(direction.line,[]);
          const sign = direction.sign*side;
          joins.get(direction.line)[direction.sign>0 ? 0 : 1] = {
            dx:dz*scale*sign*width*.5,dz:-dx*scale*sign*width*.5,neighbor:(side>0 ? b : a).line
          };
        }
        continue;
      }
    }
    const radius = Math.max(...directions.map(branch => branch.width))*.51;
    patches.push({x,z,radius});
    if (directions.length<3 || Math.max(Math.abs(x),Math.abs(z))>detailRange) continue;
    for (const branch of directions) {
      const distance = radius+2;
      if (branch.width<9 || branch.length<distance+4) continue;
      if (!crossings.has(branch.line)) crossings.set(branch.line,[]);
      crossings.get(branch.line).push({x,z,distance,...branch});
    }
  }
  return {patches,crossings,joins};
}

function cityRoundabouts(roads) {
  const nodes = new Map(), links = new Map(), roundabouts = [], selected = new Set();
  const nodeAt = (x,z) => {
    const key = x+":"+z;
    if (!nodes.has(key)) nodes.set(key,{key,point:[x,z],out:[]});
    return nodes.get(key);
  };
  for (const line of roads) {
    const [x,z,nx,nz,width] = line, length = Math.hypot(nx-x,nz-z);
    if (length<.4) continue;
    const a = nodeAt(x,z), b = nodeAt(nx,nz);
    const key = a.key<b.key ? a.key+"/"+b.key : b.key+"/"+a.key;
    if (links.has(key)) {
      links.get(key).lines.push(line);
      continue;
    }
    const link = {length,width,lines:[line]};
    const forward = {node:a,link,angle:Math.atan2(nz-z,nx-x)};
    const backward = {node:b,link,angle:Math.atan2(z-nz,x-nx)};
    forward.reverse = backward;
    backward.reverse = forward;
    a.out.push(forward);
    b.out.push(backward);
    links.set(key,link);
  }
  for (const node of nodes.values()) {
    node.out.sort((a,b) => a.angle-b.angle);
    for (let i=0;i<node.out.length;i++) {
      node.out[i].reverse.next = node.out[(i+node.out.length-1)%node.out.length];
    }
  }
  for (const node of nodes.values()) for (const start of node.out) {
    if (start.visited) continue;
    const loop = [];
    for (let edge=start;!edge.visited;edge=edge.next) {
      edge.visited = true;
      loop.push(edge);
    }
    if (loop.length<6 || loop.length>120 || new Set(loop.map(edge => edge.node)).size!==loop.length) continue;
    const points = loop.map(edge => edge.node.point), area = cityRingArea(points);
    const perimeter = loop.reduce((sum,edge) => sum+edge.link.length,0);
    if (perimeter<18 || perimeter>310 || Math.PI*4*area<perimeter**2*.79 ||
        loop.filter(edge => edge.node.out.length>2).length<2) continue;
    const widths = loop.map(edge => edge.link.width), maximum = Math.max(...widths);
    if (maximum>Math.min(...widths)*1.6 || loop.some(edge => edge.link.lines.some(line => selected.has(line)))) continue;
    const center = points.reduce(([x,z],[a,b]) => [x+a/points.length,z+b/points.length],[0,0]);
    const radii = points.map(([x,z]) => Math.hypot(x-center[0],z-center[1]));
    if (Math.min(...radii)<maximum*.5+1.6 || Math.max(...radii)>Math.min(...radii)*1.65) continue;
    const turns = loop.map((edge,i) => angleDelta(edge.angle,loop[(i+loop.length-1)%loop.length].angle));
    if (turns.some(turn => turn<-.075 || turn>1.46) || turns.filter(turn => turn>.13).length<5) continue;
    const lines = new Set(loop.flatMap(edge => edge.link.lines));
    for (const line of lines) selected.add(line);
    roundabouts.push({points,widths,lines});
  }
  return {roundabouts,selected};
}

function cityRoundaboutSamples(points,widths) {
  const samples = [], count = points.length;
  const tangents = points.map(([x,z],i) => {
    const [a,b] = points[(i+count-1)%count], [c,d] = points[(i+1)%count];
    const [beforeX,,beforeZ] = normalized([x-a,0,z-b]);
    const [afterX,,afterZ] = normalized([c-x,0,d-z]);
    return normalized([beforeX+afterX,0,beforeZ+afterZ]);
  });
  const widthsAtNodes = widths.map((width,i) => (width+widths[(i+count-1)%count])*.5);
  let distance = 0;
  for (let i=0;i<count;i++) {
    const next = (i+1)%count, [x,z] = points[i], [nx,nz] = points[next];
    const length = Math.hypot(nx-x,nz-z), steps = Math.max(3,Math.ceil(length/1.25));
    const [a,,b] = tangents[i].map(value => value*length), [c,,d] = tangents[next].map(value => value*length);
    for (let j=0;j<steps;j++) {
      const t = j/steps, s = t*t, q = s*t;
      const interpolate = (p,r,m,n) => (2*q-3*s+1)*p+(q-2*s+t)*m+(-2*q+3*s)*r+(q-s)*n;
      const derivative = (p,r,m,n) => (6*s-6*t)*(p-r)+(3*s-4*t+1)*m+(3*s-2*t)*n;
      const px = interpolate(x,nx,a,c), pz = interpolate(z,nz,b,d);
      const [dx,,dz] = normalized([derivative(x,nx,a,c),0,derivative(z,nz,b,d)]);
      const last = samples[samples.length-1];
      if (last) distance += Math.hypot(px-last.x,pz-last.z);
      samples.push({x:px,z:pz,dx,dz,width:lerp(widthsAtNodes[i],widthsAtNodes[next],t),distance});
    }
  }
  const first = samples[0], last = samples[samples.length-1];
  return [...samples,{...first,distance:distance+Math.hypot(first.x-last.x,first.z-last.z)}];
}

function cityClipSurface(points,distance) {
  const clipped = [];
  for (let i=0;i<points.length;i++) {
    const a = points[(i+points.length-1)%points.length], b = points[i];
    const from = distance(a), to = distance(b);
    if ((from>=0)!==(to>=0)) {
      const t = from/(from-to);
      clipped.push([lerp(a[0],b[0],t),lerp(a[1],b[1],t)]);
    }
    if (to>=0) clipped.push(b);
  }
  return clipped;
}

function cityPavementProjection(surface) {
  const {x:xs,z:zs,mission} = surface;
  const sloped = Boolean(mission.city.elevation || mission.relief.length);
  const pitchSide = (i,j) => ([x,z]) =>
    (x-xs[i])*(zs[j+1]-zs[j])-(z-zs[j])*(xs[i+1]-xs[i]);
  const project = ([x,z],lift) => [x,surface.rawHeightAt(x,z)+lift,z];
  const normal = ([x,z]) => normalized([surface.rawHeightAt(x-4,z)-surface.rawHeightAt(x+4,z),8,
    surface.rawHeightAt(x,z-4)-surface.rawHeightAt(x,z+4)]);
  const patch = (mesh,vertices,lift,color,material) => {
    const points = vertices.map(([x,,z]) => [x,z]);
    const emit = polygon => {
      // Clipping can leave coincident points on a grid edge.
      if (polygon.length<3 || Math.abs(cityRingArea(polygon))<.0000001) return;
      const projected = polygon.map(point => project(point,lift));
      const normals = sloped ? polygon.map(normal) : null;
      for (let i=1;i+1<projected.length;i++) {
        mesh.triangle(projected[0],projected[i],projected[i+1],color,material,
          normals && [normals[0],normals[i],normals[i+1]]);
      }
    };
    if (!sloped) {
      emit(points);
      return;
    }
    const [left,top,right,bottom] = cityRingBounds(points);
    const first = surface.lowerAxis(xs,left), last = surface.lowerAxis(xs,right);
    const upper = surface.lowerAxis(zs,top), lower = surface.lowerAxis(zs,bottom);
    for (let i=first;i<=last;i++) for (let j=upper;j<=lower;j++) {
      let polygon = points;
      if (i!==first || i!==last) {
        polygon = cityClipSurface(polygon,([x]) => x-xs[i]);
        polygon = cityClipSurface(polygon,([x]) => xs[i+1]-x);
      }
      if (j!==upper || j!==lower) {
        polygon = cityClipSurface(polygon,([,z]) => z-zs[j]);
        polygon = cityClipSurface(polygon,([,z]) => zs[j+1]-z);
      }
      if (polygon.length<3) continue;
      const side = pitchSide(i,j);
      if (polygon.every(p => side(p)>=0) || polygon.every(p => side(p)<=0)) emit(polygon);
      else {
        emit(cityClipSurface(polygon,side));
        emit(cityClipSurface(polygon,p => -side(p)));
      }
    }
  };
  const curb = (mesh,a,b,base,height) => {
    const [x,,z] = a, [nx,,nz] = b;
    const at = t => [lerp(x,nx,t),lerp(z,nz,t)];
    const emit = (a,b) => mesh.quad(project(a,base),project(b,base),
      project(b,base+height),project(a,base+height),[.52,.49,.43],MATERIAL.concrete);
    if (!sloped) {
      emit(at(0),at(1));
      return;
    }
    const splits = [0,1];
    for (const [axis,from,to] of [[xs,x,nx],[zs,z,nz]]) {
      if (Math.abs(to-from)<.00001) continue;
      const low = Math.min(from,to), high = Math.max(from,to);
      for (let i=surface.lowerAxis(axis,low)+1;axis[i]<high;i++) splits.push((axis[i]-from)/(to-from));
    }
    splits.sort((a,b) => a-b);
    for (let i=1;i<splits.length;i++) {
      if (splits[i]-splits[i-1]<.000001) continue;
      const a = at(splits[i-1]), b = at(splits[i]), [x,z] = at((splits[i-1]+splits[i])*.5);
      const side = pitchSide(surface.lowerAxis(xs,x),surface.lowerAxis(zs,z));
      const from = side(a), to = side(b);
      if (from*to<0 && Math.min(Math.abs(from),Math.abs(to))>.00001) {
        const t = from/(from-to), cross = [lerp(a[0],b[0],t),lerp(a[1],b[1],t)];
        emit(a,cross);
        emit(cross,b);
      } else emit(a,b);
    }
  };
  return {patch,curb};
}

function cityDrawRoundabout(roundabout,point,piece,geography,asphalt,sidewalkMinWidth,detailRange,paving) {
  const {samples,lines} = roundabout, lift = .074;
  const at = (sample,offset,height = 0) => point(sample.x+sample.dz*offset,sample.z-sample.dx*offset,lift+height);
  for (let i=0;i+1<samples.length;i++) {
    const a = samples[i], b = samples[i+1], aw = a.width*.5, bw = b.width*.5;
    const x = (a.x+b.x)*.5, z = (a.z+b.z)*.5;
    const mesh = piece(x,z);
    const left = at(a,-aw), nextLeft = at(b,-bw), right = at(a,aw), nextRight = at(b,bw);
    paving.patch(mesh,[left,nextLeft,nextRight,right],lift,asphalt,MATERIAL.asphalt);
    if (Math.min(a.width,b.width)<sidewalkMinWidth || Math.max(Math.abs(x),Math.abs(z))>detailRange) continue;
    const pavement = Math.min(a.width,b.width)>=9 ? 1.55 : 1.05;
    for (const side of [-1,1]) {
      const [sx,,sz] = at(a,side*(aw+pavement*.52));
      const [ex,,ez] = at(b,side*(bw+pavement*.52));
      const clear = t => {
        const x = lerp(sx,ex,t), z = lerp(sz,ez,t);
        return !geography.roadOutside(x,z,lines) && !geography.wet(x,z);
      };
      for (const [from,to] of cityFeatureSpans(b.distance-a.distance,clear)) {
        const curb = (t,extra,height) => {
          const [sx,,sz] = at(a,side*(aw+extra)), [ex,,ez] = at(b,side*(bw+extra));
          return point(lerp(sx,ex,t),lerp(sz,ez,t),lift+height);
        };
        const inner = curb(from,0,.10), nextInner = curb(to,0,.10);
        const outer = curb(from,pavement,.10), nextOuter = curb(to,pavement,.10);
        if (side<0) {
          paving.patch(mesh,[outer,nextOuter,nextInner,inner],lift+.10,[.39,.375,.348],MATERIAL.sidewalk);
          paving.curb(mesh,curb(from,0,0),curb(to,0,0),lift,.10);
        } else {
          paving.patch(mesh,[inner,nextInner,nextOuter,outer],lift+.10,[.39,.375,.348],MATERIAL.sidewalk);
          paving.curb(mesh,curb(to,0,0),curb(from,0,0),lift,.10);
        }
      }
    }
    if (aw+bw>=10 && (a.distance+b.distance)*.5%7<3.1 && !geography.roadOutside(x,z,lines)) {
      paving.patch(mesh,[at(a,-.08),at(b,-.08),at(b,.08),at(a,.08)],lift+.023,[.67,.66,.59],MATERIAL.paint);
    }
  }
}

function cityFeatureSpans(length,clear,pitch = 1.35) {
  const steps = Math.ceil(length/pitch), spans = [];
  let open = clear(0), last = 0, start = 0;
  for (let i=1;i<=steps;i++) {
    const t = i/steps, next = clear(t);
    if (open!==next) {
      let a = last, b = t;
      for (let pass=0;pass<4;pass++) {
        const mid = (a+b)*.5;
        if (clear(mid)===open) a = mid;
        else b = mid;
      }
      if (open) spans.push([start,a]);
      else start = b;
      open = next;
    }
    last = t;
  }
  if (open) spans.push([start,1]);
  return spans.filter(([a,b]) => (b-a)*length>.08);
}

function cityMapDefinition(city,radius,title) {
  city = cityNorthUp(city);
  const seed = Math.imul(Math.round(city.center[0]*1e5),374761393) ^
    Math.imul(Math.round(city.center[1]*1e5),668265263) ^ radius;
  return {
    ...emptyMapDefinition(),schemaVersion:2,mapId:"city-"+(seed>>>0).toString(16),
    title:title.trim().slice(0,80) || "Mapa miasta",radius,seed:seed>>>0,
    city:{...city,attribution:city.elevation ? [...CITY_DATA_CREDITS,CITY_ELEVATION_CREDIT] : [...CITY_DATA_CREDITS]},
    objects:cityMissionPoints(city,radius)
  };
}

function drawCityLayer(mission,surface,piece,solids,markers) {
  const {city,cityGeography} = mission;
  const radius = missionRadius(mission), sidewalkMinWidth = radius>1250 ? 8 : 6;
  const roadSteps = city.roads.reduce((count,line) => count+cityFeatureMeshSize("roads",line),0);
  const detailRange = radius>1250 && roadSteps>22000 ? Math.max(1250,radius*.35) : Infinity;
  const asphalt = [.185,.188,.186];
  const paving = cityPavementProjection(surface);
  const {roundabouts,selected} = cityRoundabouts(city.roads);
  const curves = roundabouts.map(loop => ({...loop,samples:cityRoundaboutSamples(loop.points,loop.widths)}));
  const ringRoads = cityFeatureIndex(curves.flatMap(({samples}) => samples.slice(1).map((b,i) => {
    const a = samples[i];
    return [a.x,a.z,b.x,b.z,(a.width+b.width)*.5];
  })),citySegmentBounds);
  const insideRingRoad = (x,z) => curves.length>0 && ringRoads(x,z,line => citySegmentDistance(line,x,z) <= line[4]*.5);
  const straightRoads = city.roads.filter(line => !selected.has(line));
  const {patches,crossings,joins} = cityRoadJunctions(straightRoads,detailRange);
  for (const [line,group] of crossings) {
    crossings.set(line,group.filter(({x,z,dx,dz,width,distance}) => {
      return [-1.25,0,1.25].every(along => [-.43,0,.43].every(across => {
        const px = x+dx*(distance+along)-dz*across*width, pz = z+dz*(distance+along)+dx*across*width;
        return !insideRingRoad(px,pz) && !cityGeography.otherRoad(px,pz,line) && !cityGeography.wet(px,pz);
      }));
    }));
  }
  const raised = ([x,y,z],height) => [x,y+height,z];
  const point = (x,z,lift) => [x,surface.rawHeightAt(x,z)+lift,z];
  const waterPoint = (x,z) => point(x,z,.09);
  const strip = (line,color,material,lift,deck = false,mark = false) => {
    const [a,b,c,d,width] = line, length = Math.hypot(c-a,d-b);
    if (length < .1) return;
    const dx = (d-b)/length*width*.5, dz = (a-c)/length*width*.5;
    const steps = Math.ceil(length/18);
    const normal = {dx,dz}, [start,end] = joins.get(line) ?? [];
    const edge = (x,z,side,offset = normal) => {
      const p = point(x+side*offset.dx,z+side*offset.dz,lift);
      if (deck) p[1] += mission.cityGeography.deckLift(x,z);
      return p;
    };
    for (let i=0;i<steps;i++) {
      const x = lerp(a,c,i/steps), z = lerp(b,d,i/steps);
      const nx = lerp(a,c,(i+1)/steps), nz = lerp(b,d,(i+1)/steps);
      const mx = (x+nx)*.5, mz = (z+nz)*.5;
      const mesh = piece(mx,mz);
      const first = i===0 ? start ?? normal : normal, last = i===steps-1 ? end ?? normal : normal;
      const coordinates = (t,across) => [lerp(x,nx,t)+across*lerp(first.dx,last.dx,t),
        lerp(z,nz,t)+across*lerp(first.dz,last.dz,t)];
      const at = (t,across) => {
        const p = point(...coordinates(t,across),lift);
        if (deck) p[1] += cityGeography.deckLift(lerp(x,nx,t),lerp(z,nz,t));
        return p;
      };
      const left = edge(x,z,-1,first), nextLeft = edge(nx,nz,-1,last);
      const right = edge(x,z,1,first), nextRight = edge(nx,nz,1,last);
      if (deck) mesh.quad(left,nextLeft,nextRight,right,color,material);
      else paving.patch(mesh,[left,nextLeft,nextRight,right],lift,color,material);
      if (material === MATERIAL.asphalt && !deck && width>=sidewalkMinWidth && Math.max(Math.abs(mx),Math.abs(mz))<=detailRange) {
        const pavement = width>=9 ? 1.55 : 1.05;
        const outside = 1+2*pavement/width;
        const intermediate = (1+outside)*.5;
        const shade = [.39,.375,.348];
        for (const side of [-1,1]) {
          const clear = t => {
            return [1.01,intermediate,outside].every(across => {
              const [sx,sz] = coordinates(t,side*across);
              return !insideRingRoad(sx,sz) && !cityGeography.otherRoad(sx,sz,line,first.neighbor,last.neighbor) &&
                !cityGeography.wet(sx,sz);
            });
          };
          for (const [from,to] of cityFeatureSpans(length/steps,clear)) {
            const lowerA = at(from,side), lowerB = at(to,side);
            const a = raised(lowerA,.10), b = raised(lowerB,.10);
            const c = raised(at(to,side*outside),.10), d = raised(at(from,side*outside),.10);
            if (side<0) {
              paving.patch(mesh,[d,c,b,a],lift+.10,shade,MATERIAL.sidewalk);
              paving.curb(mesh,lowerA,lowerB,lift,.10);
            } else {
              paving.patch(mesh,[a,b,c,d],lift+.10,shade,MATERIAL.sidewalk);
              paving.curb(mesh,lowerB,lowerA,lift,.10);
            }
          }
        }
      }
      if (deck) {
        mesh.quad(left,raised(left,.38),raised(nextLeft,.38),nextLeft,[.34,.38,.42],MATERIAL.concrete);
        mesh.quad(right,nextRight,raised(nextRight,.38),raised(right,.38),[.34,.38,.42],MATERIAL.concrete);
      }
      const atCrosswalk = crossings.get(line)?.some(({sign,distance}) => {
        const from = (sign>0 ? i : steps-i-1)*length/steps;
        return from<distance+2 && from+length/steps>distance-2;
      });
      if (mark && length/steps>6 && !atCrosswalk && (deck || ![.27,.5,.72].some(t => {
        const px = lerp(x,nx,t), pz = lerp(z,nz,t);
        return insideRingRoad(px,pz) || cityGeography.otherRoad(px,pz,line);
      }))) {
        const dash = (t,s) => {
          const p = at(t,s*.13/width);
          p[1] += .022;
          return p;
        };
        const stripe = [dash(.27,-1),dash(.72,-1),dash(.72,1),dash(.27,1)];
        if (deck) mesh.quad(...stripe,[.60,.55,.42],MATERIAL.paint);
        else paving.patch(mesh,stripe,lift+.022,[.60,.55,.42],MATERIAL.paint);
      }
    }
  };
  for (const line of straightRoads) strip(line,asphalt,MATERIAL.asphalt,.065,false,line[4]>=10);
  for (const roundabout of curves) cityDrawRoundabout(roundabout,point,piece,cityGeography,asphalt,sidewalkMinWidth,detailRange,paving);
  for (const {x,z,radius:patchRadius} of patches) {
    if (cityGeography.wet(x,z)) continue;
    const mesh = piece(x,z), middle = point(x,z,.083);
    const rim = i => point(x+Math.cos(i*TAU/8)*patchRadius,z-Math.sin(i*TAU/8)*patchRadius,.083);
    for (let i=0;i<8;i++) paving.patch(mesh,[middle,rim(i),rim(i+1)],.083,asphalt,MATERIAL.asphalt);
  }
  for (const group of crossings.values()) {
    for (const {x,z,dx,dz,width,distance} of group) {
      const cx = x+dx*distance, cz = z+dz*distance;
      if (cityGeography.wet(cx,cz)) continue;
      const mesh = piece(cx,cz), w = width*.5-.52;
      const position = (length,side) => point(cx+dx*length-dz*side,cz+dz*length+dx*side,.106);
      for (let side=-w+.25;side+.46<w;side+=.91) {
        paving.patch(mesh,[position(-1.28,side),position(-1.28,side+.46),position(1.28,side+.46),
          position(1.28,side)],.106,[.67,.66,.59],MATERIAL.paint);
      }
    }
  }
  for (const [a,b,c,d,width] of city.streams) {
    const steps = Math.ceil(Math.hypot(c-a,d-b)/18);
    for (let i=0;i<steps;i++) {
      const x = lerp(a,c,i/steps), z = lerp(b,d,i/steps);
      const nx = lerp(a,c,(i+1)/steps), nz = lerp(b,d,(i+1)/steps);
      cityDrawWater(piece((x+nx)*.5,(z+nz)*.5),[cityStreamRing([x,z,nx,nz,width])],waterPoint,cityGeography);
    }
  }
  for (const line of city.bridges) strip(line,[.215,.229,.234],MATERIAL.asphalt,.19,true,true);
  for (const [,outer,holes] of city.water) {
    const [a,b,c,d] = cityRingBounds(outer);
    cityDrawWater(piece((a+c)*.5,(b+d)*.5),[outer,...(holes ?? [])],waterPoint,cityGeography);
  }
  for (const [height,ring] of city.buildings) {
    const [a,b,c,d] = cityRingBounds(ring), x = (a+c)*.5, z = (b+d)*.5;
    const mesh = piece(x,z);
    const floor = Math.min(...ring.map(([x,z]) => surface.heightAt(x,z)))-.15;
    const roof = Math.max(...ring.map(([x,z]) => surface.heightAt(x,z)))+height;
    const tone = Math.sin(x*92+z*13)*.5+.5;
    const style = height>=25 && tone>.22 ? 1 : height<23 && tone>.48 ? 2 : 0;
    const color = colorScale(style===1 ? [.31,.39,.45] : style===2 ? [.58,.39,.29] : [.55,.52,.45],.83+tone*.30);
    const roofColor = style===2 ? [.30+tone*.13,.228+tone*.05,.205+tone*.03] :
      style===1 ? [.255,.292,.302] : [.31+tone*.13,.318+tone*.10,.311+tone*.08];
    const boundary = cityRingArea(ring)<0 ? ring : ring.slice().reverse();
    const gable = cityGable(boundary,floor,roof,height,tone);
    const eaves = gable?.eaves ?? roof;
    const solid = {min:[a,floor,b],max:[c,roof,d],prop:null,footprint:boundary,roof:gable};
    const top = ([x,z]) => [x,cityRoofHeight(solid,x,z),z], bottom = ([x,z]) => [x,floor,z];
    if (gable) {
      for (const face of gable.faces) mesh.quad(...face,roofColor,MATERIAL.cityRoof);
    } else cityDrawPolygon(mesh,boundary,top,roofColor,MATERIAL.cityRoof);
    const storeys = Math.max(1,Math.round((eaves-floor)/(style===1 ? 3.65 : 3.1)));
    const floorHeight = (eaves-floor)/storeys;
    for (let i=0;i<boundary.length;i++) {
      const p = boundary[i], q = boundary[(i+1)%boundary.length];
      const start = mesh.length;
      const [px,pz] = p, dx = q[0]-px, dz = q[1]-pz;
      const squaredLength = dx*dx+dz*dz;
      const wallLength = Math.sqrt(squaredLength);
      const bays = Math.max(1,Math.round(wallLength/(style===1 ? 2.45 : 3.15)));
      mesh.quad(bottom(p),bottom(q),top(q),top(p),color,MATERIAL.cityWall);
      for (let vertex=start;vertex<mesh.length;vertex+=VERTEX_SIZE) {
        const along = ((mesh.data[vertex]-px)*dx+(mesh.data[vertex+2]-pz)*dz)/(squaredLength || 1);
        mesh.data[vertex+10] = along*bays;
        mesh.data[vertex+11] = (mesh.data[vertex+1]-floor)/floorHeight;
        mesh.data[vertex+12] = style+tone*.95;
      }
      const ridge = gable?.ends.get(i);
      if (ridge) mesh.triangle(top(p),top(q),ridge,colorScale(color,.92),MATERIAL.concrete);
    }
    solids.push(solid);
    if (!gable && height>=15 && tone>.25 && boundary.length===4 && Math.abs(cityRingArea(boundary))>=160) {
      const ux = x+(tone-.5)*Math.min(7,(c-a)*.30), uz = z;
      const corners = [[ux-1.6,uz-2],[ux+1.6,uz-2],[ux+1.6,uz+2],[ux-1.6,uz+2]];
      if (corners.every(([x,z]) => cityPointInRing(boundary,x,z))) {
        mesh.block(ux,roof,uz,3.2,1.05,4,[.38,.40,.39],0,.94,MATERIAL.concrete);
        mesh.block(ux,roof+1.05,uz,2.77,.16,3.55,[.29,.34,.34],0,1,MATERIAL.facade);
        solids.push({min:[ux-1.6,roof,uz-2],max:[ux+1.6,roof+1.21,uz+2],prop:null});
      }
    }
    if (markers.length<3500) markers.push({rect:[x,z,c-a,d-b],height,prop:null});
  }
}

let lastCityGeometry;
function cityGeometry(mission,surface,chunkSize) {
  const {city,roads,crossings,islands,relief} = mission;
  const terrainKey = JSON.stringify([roads,crossings,islands,relief]);
  if (lastCityGeometry?.city===city && lastCityGeometry.terrainKey===terrainKey) return lastCityGeometry;
  const meshes = new Map(), solids = [], markers = [], empty = new Float32Array();
  const piece = (x,z) => {
    const key = Math.floor(x/chunkSize)+"/"+Math.floor(z/chunkSize);
    if (!meshes.has(key)) meshes.set(key,new Mesh(768));
    return meshes.get(key);
  };
  drawCityLayer(mission,surface,piece,solids,markers);
  const chunks = [...meshes.values()].map(({vertices}) => ({
    ...chunkBounds([vertices]),ground:[empty,empty,empty],props:vertices,details:empty
  }));
  lastCityGeometry = {city,terrainKey,chunks,solids,markers};
  return lastCityGeometry;
}

const cityRadarImages = new WeakMap();
function cityRadarImage(city,radius) {
  if (cityRadarImages.has(city)) return cityRadarImages.get(city);
  const image = document.createElement("canvas");
  image.width = image.height = 1024;
  const ctx = image.getContext("2d"), scale = image.width/(radius*2);
  const pixel = (x,z) => [(x+radius)*scale,(radius-z)*scale];
  ctx.fillStyle = "#244d65";
  for (const [,outer,holes] of city.water) {
    ctx.beginPath();
    for (const ring of [outer,...(holes ?? [])]) {
      ctx.moveTo(...pixel(...ring[0]));
      for (const p of ring.slice(1)) ctx.lineTo(...pixel(...p));
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  for (const [layer,color] of [["roads","#39465a"],["streams","#244d65"],["bridges","#90a3a6"]]) {
    ctx.strokeStyle = color;
    for (const [a,b,c,d,width] of city[layer]) {
      ctx.lineWidth = Math.max(.6,width*scale);
      ctx.beginPath();
      ctx.moveTo(...pixel(a,b));
      ctx.lineTo(...pixel(c,d));
      ctx.stroke();
    }
  }
  cityRadarImages.set(city,image);
  return image;
}

function cityRingArea(ring) {
  return ring.reduce((area,[x,z],i) => {
    const [a,b] = ring[(i+1)%ring.length];
    return area+x*b-z*a;
  },0)*.5;
}

function cityDrawPolygon(mesh,ring,point,color,material) {
  cityTriangulate(ring,(a,b,c) => mesh.triangle(point(a),point(b),point(c),color,material));
}

function cityDrawWater(mesh,rings,point,geography) {
  const water = [.095,.27,.33], samples = new Map();
  const midpoint = ([x,z],[a,b]) => [(x+a)*.5,(z+b)*.5];
  const sample = ([x,z]) => {
    const key = x+":"+z;
    if (!samples.has(key)) {
      const shore = geography.shoreDistance(x,z);
      samples.set(key,{position:point(x,z),shore,depth:cityWaterDepth(shore)});
    }
    return samples.get(key);
  };
  const draw = (a,b,c) => {
    const points = [sample(a),sample(b),sample(c)], start = mesh.length;
    mesh.triangle(points[0].position,points[1].position,points[2].position,water,MATERIAL.cityWater);
    for (let i=0;i<points.length;i++) {
      const {shore,depth} = points[i];
      mesh.data[start+i*VERTEX_SIZE+11] = shore;
      mesh.data[start+i*VERTEX_SIZE+12] = depth;
    }
  };
  const vertices = [], holes = [];
  for (const ring of rings) {
    if (vertices.length) holes.push(vertices.length);
    vertices.push(...ring);
  }
  const triangles = cityEarcut(vertices.flat(),holes,2);
  for (let i=0;i<triangles.length;i+=3) {
    const a = vertices[triangles[i]], b = vertices[triangles[i+1]], c = vertices[triangles[i+2]];
    const [left,right] = cityRingArea([a,b,c])<0 ? [b,c] : [c,b];
    if (Math.max(Math.hypot(a[0]-left[0],a[1]-left[1]),Math.hypot(left[0]-right[0],left[1]-right[1]),
        Math.hypot(right[0]-a[0],right[1]-a[1]))<7) {
      draw(a,left,right);
      continue;
    }
    const ab = midpoint(a,left), bc = midpoint(left,right), ca = midpoint(right,a);
    draw(a,ab,ca);
    draw(ab,left,bc);
    draw(ca,bc,right);
    draw(ab,bc,ca);
  }
}

function cityTriangulate(ring,triangle) {
  const boundary = cityRingArea(ring)<0 ? ring.slice() : ring.slice().reverse();
  const turn = (a,b,c) => (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  while (boundary.length>=3) {
    const ear = boundary.findIndex((b,i) => {
      const a = boundary[(i+boundary.length-1)%boundary.length], c = boundary[(i+1)%boundary.length];
      return turn(a,b,c)<-.0001 && !boundary.some(p =>
        p!==a && p!==b && p!==c && turn(a,b,p)<=0 && turn(b,c,p)<=0 && turn(c,a,p)<=0);
    });
    if (ear<0) return;
    triangle(boundary[(ear+boundary.length-1)%boundary.length],boundary[ear],boundary[(ear+1)%boundary.length]);
    boundary.splice(ear,1);
  }
}
