"use strict";

const CITY_EARTH = 6371008.8;
const CITY_RAD = Math.PI/180;
const CITY_OVERTURE = "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/";
const CITY_DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/";
const cityWrapLongitude = longitude => ((longitude+180)%360+360)%360-180;

function cityCoordinates(center) {
  // Tile clipping uses north-to-south rows. Convert to +Z north at the map-definition boundary.
  const [longitude,latitude] = center;
  const longitudeScale = CITY_EARTH*CITY_RAD*Math.cos(latitude*CITY_RAD);
  const latitudeScale = CITY_EARTH*CITY_RAD;
  return {
    project:([lon,lat]) => [cityWrapLongitude(lon-longitude)*longitudeScale,(latitude-lat)*latitudeScale],
    unproject:([x,z]) => [longitude+x/longitudeScale,latitude-z/latitudeScale]
  };
}

function cityTilePoint(longitude,latitude,zoom) {
  const count = 2**zoom;
  const phi = clamp(latitude,-85.05112878,85.05112878)*CITY_RAD;
  return [(longitude+180)/360*count,(1-Math.asinh(Math.tan(phi))/Math.PI)*.5*count];
}

function cityTileLocation(x,y,zoom) {
  const count = 2**zoom;
  return [x/count*360-180,Math.atan(Math.sinh(Math.PI*(1-2*y/count)))/CITY_RAD];
}

function cityTiles(coordinates,radius,zoom) {
  const [a,b] = cityTilePoint(...coordinates.unproject([-radius,-radius]),zoom);
  const [c,d] = cityTilePoint(...coordinates.unproject([radius,radius]),zoom);
  const count = 2**zoom, tiles = [];
  for (let x=Math.floor(a);x<=Math.floor(c);x++) for (let y=Math.max(0,Math.floor(b));y<=Math.min(count-1,Math.floor(d));y++) {
    tiles.push({x,y,wrapped:((x%count)+count)%count});
  }
  return tiles;
}

function cityClipRing(ring,bounds) {
  let result = ring;
  for (const [axis,edge,sign] of [[0,bounds[0],1],[1,bounds[1],1],[0,bounds[2],-1],[1,bounds[3],-1]]) {
    const input = result;
    result = [];
    for (let i=0;i<input.length;i++) {
      const current = input[i], previous = input[(i+input.length-1)%input.length];
      const inside = (current[axis]-edge)*sign>=0;
      if (inside !== ((previous[axis]-edge)*sign>=0)) {
        const t = (edge-previous[axis])/(current[axis]-previous[axis]);
        const cross = [lerp(previous[0],current[0],t),lerp(previous[1],current[1],t)];
        cross[axis] = edge;
        result.push(cross);
      }
      if (inside) result.push(current);
    }
  }
  return result;
}

function cityCleanRing(ring,radius) {
  const round = value => clamp(Math.round(value*10)/10,-radius,radius);
  const points = [];
  for (const p of ring) {
    const point = p.map(round), previous = points[points.length-1];
    if (!previous || previous[0]!==point[0] || previous[1]!==point[1]) points.push(point);
  }
  if (points.length>1 && points[0].every((v,i) => v===points[points.length-1][i])) points.pop();
  for (let i=points.length-1;i>=0 && points.length>=3;i--) {
    const a = points[(i+points.length-1)%points.length], b = points[i], c = points[(i+1)%points.length];
    if (Math.abs((b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0]))<.01) points.splice(i,1);
  }
  if (points.length<=120) return points;
  return Array.from({length:120},(_,i) => points[Math.floor(i*points.length/120)]);
}

function cityWaterRing(ring,radius) {
  const round = value => clamp(Math.round(value*20)/20,-radius,radius);
  const points = [];
  for (const [x,z] of ring) {
    const point = [round(x),round(z)], previous = points[points.length-1];
    if (!previous || point[0]!==previous[0] || point[1]!==previous[1]) points.push(point);
  }
  if (points.length>1 && points[0].every((v,i) => v===points[points.length-1][i])) points.pop();
  if (points.length<=CITY_WATER_RING_LIMIT) return points;
  const closed = [...points,points[0]];
  let tolerance = .06;
  for (;;) {
    const mid = Math.floor(points.length/2), keep = new Uint8Array(closed.length);
    keep[0] = keep[mid] = keep[points.length] = 1;
    const spans = [[0,mid],[mid,points.length]];
    while (spans.length) {
      const [a,b] = spans.pop(), edge = [...closed[a],...closed[b]];
      let farthest = -1, distance = tolerance;
      for (let i=a+1;i<b;i++) {
        const gap = citySegmentDistance(edge,...closed[i]);
        if (gap>distance) {
          distance = gap;
          farthest = i;
        }
      }
      if (farthest!==-1) {
        keep[farthest] = 1;
        spans.push([a,farthest],[farthest,b]);
      }
    }
    const simplified = points.filter((_,i) => keep[i]);
    if (simplified.length<=CITY_WATER_RING_LIMIT) return simplified;
    tolerance *= 1.65;
  }
}

function cityWaterPolygons(rings,bounds,radius) {
  const polygons = [];
  let exteriorSign, polygon;
  for (const source of rings) {
    const area = cityRingArea(source);
    if (!area) continue;
    const sign = Math.sign(area);
    exteriorSign ??= sign;
    const ring = cityWaterRing(cityClipRing(source,bounds),radius);
    const usable = ring.length>=3 && Math.abs(cityRingArea(ring))>=.12;
    if (sign===exteriorSign) {
      polygon = usable ? [0,ring,[]] : null;
      if (polygon) polygons.push(polygon);
    } else if (polygon && usable) polygon[2].push(ring);
  }
  return polygons.map(([height,ring,holes]) => holes.length ? [height,ring,holes] : [height,ring]);
}

function cityUnmappedStreams(streams,water) {
  if (!water.length || !streams.length) return streams;
  const outlines = water.map(([,outer]) => cityWaterRegion([outer]));
  const areas = cityFeatureIndex(outlines,region => region.bounds);
  return streams.flatMap(([x,z,a,b,width]) => {
    const length = Math.hypot(a-x,b-z);
    const point = t => [lerp(x,a,t),lerp(z,b,t)];
    const spans = cityFeatureSpans(length,t => {
      const [x,z] = point(t);
      return !areas(x,z,region => region.outer(x,z));
    },3);
    return spans.map(([from,to]) => [...point(from),...point(to),width]);
  });
}

function cityRoadFlags(value) {
  if (typeof value !== "string") return [];
  try {
    const flags = JSON.parse(value);
    return Array.isArray(flags) ? flags : [];
  } catch {
    return [];
  }
}

function cityRoadSections(points,properties) {
  const flags = cityRoadFlags(properties.road_flags);
  const spans = flags.flatMap(flag => {
    if (!flag) return [];
    const values = typeof flag === "string" ? [flag] : flag.values ?? (flag.value ? [flag.value] : []);
    if (!Array.isArray(values) || !values.some(value => value === "is_bridge" || value === "is_tunnel")) return [];
    return [{from:flag.between?.[0] ?? 0,to:flag.between?.[1] ?? 1,values}];
  });
  const result = [], cumulative = [0];
  for (let i=1;i<points.length;i++) cumulative.push(cumulative[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
  const length = cumulative[cumulative.length-1];
  if (!length) return result;
  for (let i=1;i<points.length;i++) {
    const start = cumulative[i-1]/length, end = cumulative[i]/length;
    if (end<=start) continue;
    const boundaries = [start,end,...spans.flatMap(span => [span.from,span.to]).filter(p => p>start && p<end)].sort((a,b) => a-b);
    const at = p => points[i-1].map((v,j) => lerp(v,points[i][j],(p-start)/(end-start)));
    for (let j=1;j<boundaries.length;j++) {
      const a = boundaries[j-1], b = boundaries[j], middle = (a+b)*.5;
      const active = spans.filter(flag => middle>=flag.from && middle<=flag.to).flatMap(flag => flag.values);
      if (b>a && !active.includes("is_tunnel")) result.push([at(a),at(b),active.includes("is_bridge") ? "bridges" : "roads"]);
    }
  }
  return result;
}

async function cityPool(items,limit,visit,signal,report) {
  let next = 0, completed = 0;
  const results = [];
  report?.(0,items.length);
  const worker = async () => {
    while (next<items.length) {
      signal.throwIfAborted();
      const index = next++;
      results[index] = await visit(items[index]);
      report?.(++completed,items.length);
    }
  };
  await Promise.all(Array.from({length:Math.min(limit,items.length)},worker));
  return results;
}

let cityTileLibraries;
async function cityTileDecoder() {
  cityTileLibraries ??= Promise.all([
    import("https://cdn.jsdelivr.net/npm/pmtiles@4.3.0/+esm"),
    import("https://cdn.jsdelivr.net/npm/@mapbox/vector-tile@2.0.4/+esm"),
    import("https://cdn.jsdelivr.net/npm/pbf@4.0.1/+esm")
  ]).catch(error => {
    cityTileLibraries = null;
    throw error;
  });
  const [{PMTiles},{VectorTile},{default:Pbf}] = await cityTileLibraries;
  return {PMTiles,decode:data => new VectorTile(new Pbf(new Uint8Array(data)))};
}

function cityTileFeatures(tile,zooms,coordinates,radius,theme,tileData,result) {
  const {x,y} = tile, [a,b] = coordinates.project(cityTileLocation(x,y,zooms));
  const [c,d] = coordinates.project(cityTileLocation(x+1,y+1,zooms));
  const bounds = [Math.max(a,-radius),Math.max(b,-radius),Math.min(c,radius),Math.min(d,radius)];
  const layers = theme === "base" ? ["water"] : theme === "buildings" ? ["building"] : ["segment"];
  const quantize = value => clamp(Math.round(value*10)/10,-radius,radius);
  const addLine = (a,b,width,kind) => {
    const edge = cityClipEdge(a,b,bounds);
    if (!edge) return;
    const [p,q] = edge.map(point => point.map(quantize));
    if (Math.hypot(p[0]-q[0],p[1]-q[1])>=.4) result[kind].push([...p,...q,width]);
  };
  for (const name of layers) {
    const layer = tileData.layers[name];
    for (let i=0;i<(layer?.length ?? 0);i++) {
      const feature = layer.feature(i), properties = feature.properties;
      if (feature.type === 1 || (name === "segment" && properties.subtype !== "road")) continue;
      const lines = feature.loadGeometry().map(ring => ring.map(point =>
        coordinates.project(cityTileLocation(x+point.x/feature.extent,y+point.y/feature.extent,zooms))));
      if (!lines.length) continue;
      if (feature.type === 3) {
        if (name === "water") {
          result.water.push(...cityWaterPolygons(lines,bounds,radius));
          continue;
        }
        const positive = cityRingArea(lines[0])>0;
        for (const source of lines) {
          if ((cityRingArea(source)>0) !== positive) continue;
          const ring = cityCleanRing(cityClipRing(source,bounds),radius);
          if (ring.length<3 || Math.abs(cityRingArea(ring))<4) continue;
          const height = clamp(Number(properties.height) || Number(properties.num_floors)*3 || 9,3,180);
          result.buildings.push([height,ring]);
        }
      } else {
        const roadWidths = {motorway:14,trunk:12,primary:11,secondary:10,tertiary:8,service:5,living_street:6};
        const width = name === "water" ? (properties.subtype === "river" ? 10 : 4) : roadWidths[properties.class] ?? 7;
        for (const line of lines) {
          if (name === "segment") {
            for (const [p,q,kind] of cityRoadSections(line,properties)) addLine(p,q,kind === "bridges" ? Math.max(6,width) : width,kind);
          } else {
            for (let i=1;i<line.length;i++) addLine(line[i-1],line[i],width,"streams");
          }
        }
      }
    }
  }
}

async function cityLoadVector(theme,coordinates,radius,signal,report) {
  const {PMTiles,decode} = await cityTileDecoder();
  const archive = new PMTiles(CITY_OVERTURE+CITY_RELEASE+"/"+theme+".pmtiles");
  const {maxZoom,minZoom} = await archive.getHeader();
  let zoom = theme === "base" ? maxZoom : Math.min(maxZoom,14), tiles = cityTiles(coordinates,radius,zoom);
  const tileLimit = theme === "base" ? 196 : 140;
  while (tiles.length>tileLimit && zoom>minZoom) tiles = cityTiles(coordinates,radius,--zoom);
  const batches = await cityPool(tiles,5,async tile => {
    const result = {roads:[],bridges:[],streams:[],water:[],buildings:[]};
    const payload = await archive.getZxy(zoom,tile.wrapped,tile.y,signal);
    if (payload) cityTileFeatures(tile,zoom,coordinates,radius,theme,decode(payload.data),result);
    return result;
  },signal,report);
  return Object.fromEntries(Object.keys(CITY_FEATURE_LIMITS).map(key => [key,batches.flatMap(batch => batch[key])]));
}

async function cityLoadElevation(coordinates,radius,signal,report) {
  const size = Math.min(257,Math.max(33,Math.ceil(radius*2/45)+1));
  let zoom = 12, tiles = cityTiles(coordinates,radius,zoom);
  while (tiles.length>36) tiles = cityTiles(coordinates,radius,--zoom);
  const images = await cityPool(tiles,5,async ({x,y,wrapped}) => {
    const response = await fetch(CITY_DEM+zoom+"/"+wrapped+"/"+y+".png",{signal});
    if (!response.ok) throw new Error("Missing elevation tile.");
    const bitmap = await createImageBitmap(await response.blob(),{colorSpaceConversion:"none"});
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 256;
    const context = canvas.getContext("2d",{willReadFrequently:true});
    context.drawImage(bitmap,0,0);
    bitmap.close();
    return [x+":"+y,context.getImageData(0,0,256,256).data];
  },signal,report);
  const rasters = new Map(images), samples = [];
  for (let j=0;j<size;j++) for (let i=0;i<size;i++) {
    const [x,y] = cityTilePoint(...coordinates.unproject([lerp(-radius,radius,i/(size-1)),lerp(-radius,radius,j/(size-1))]),zoom);
    const raster = rasters.get(Math.floor(x)+":"+Math.floor(y));
    if (!raster) throw new Error("Incomplete elevation data.");
    const k = 4*(Math.floor((y%1)*256)*256+Math.floor((x-Math.floor(x))*256));
    samples.push(Math.round((raster[k]*256+raster[k+1]+raster[k+2]/256-32768)*10)/10);
  }
  return {size,samples};
}

async function cityLoadLayer(center,radius,withElevation,signal,report) {
  const coordinates = cityCoordinates(center);
  const progress = layer => (completed,total) => report?.(layer,completed,total);
  const vector = async (theme,label) => {
    try {
      return await cityLoadVector(theme,coordinates,radius,signal,progress(label));
    } catch (error) {
      signal.throwIfAborted();
      throw new Error(`Could not download the “${label}” layer. Check your connection or try again.`,{cause:error});
    }
  };
  const [transport,base,buildings,elevation] = await Promise.all([
    vector("transportation","Streets and bridges"),
    vector("base","Rivers and water bodies"),
    vector("buildings","Buildings"),
    withElevation ? cityLoadElevation(coordinates,radius,signal,progress("Elevation")).catch(() => null) : null
  ]);
  signal.throwIfAborted();
  const features = {...transport,water:base.water,streams:cityUnmappedStreams(base.streams,base.water),
    buildings:buildings.buildings};
  const limited = [];
  const area = ring => Math.abs(cityRingArea(ring));
  const span = line => Math.hypot(line[0]-line[2],line[1]-line[3]);
  for (const [key,limit] of Object.entries(CITY_FEATURE_LIMITS)) {
    const meshLimit = CITY_MESH_LIMITS[key];
    if (features[key].length<=limit && features[key].reduce((sum,feature) => sum+cityFeatureMeshSize(key,feature),0)<=meshLimit) continue;
    limited.push(key);
    const weight = key === "buildings" || key === "water" ? ([,ring]) => area(ring) : span;
    const sorted = features[key].map(entry => [weight(entry),entry]).sort((a,b) => b[0]-a[0]);
    let meshSize = 0;
    features[key] = [];
    for (const [,entry] of sorted) {
      if (features[key].length===limit) break;
      const size = cityFeatureMeshSize(key,entry);
      if (meshSize+size>meshLimit) continue;
      meshSize += size;
      features[key].push(entry);
    }
  }
  return {city:{release:CITY_RELEASE,center,elevation,...features},limited};
}
