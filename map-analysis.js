"use strict";

const MAP_ROUTE_MODES = ["Gąsienice","Poduszkowiec"];
const MAP_TANK_WIDTH = 2*1.61*IS09_HULL_SCALE[0];
const MAP_TANK_LENGTH = 2*1.82*IS09_HULL_SCALE[2];
const MAP_STEEP_GRADE = .48;
const MAP_ROUTE_EDGE = {dry:1,liquid:2,blocked:3};

function mapRouteAxis(edge,pitch,special) {
  const count = Math.ceil(2*edge/pitch);
  const values = Array.from({length:count+1},(_,i) => lerp(-edge,edge,i/count));
  for (const value of special) if (value >= -edge && value <= edge) values.push(value);
  return [...new Set(values)].sort((a,b) => a-b);
}

class MapRouteGrid {
  constructor(simulation) {
    this.simulation = simulation;
    this.mission = simulation.mission;
    const {start,exit,crossings,islands} = this.mission;
    const edge = missionRadius(this.mission)-3;
    const pitch = Math.max(4,Math.ceil(edge*2/240));
    const dry = [...(crossings ?? []),...(islands ?? [])];
    this.x = mapRouteAxis(edge,pitch,[start[0],exit[0],...dry.map(rect => rect[0])]);
    this.z = mapRouteAxis(edge,pitch,[start[1],exit[1],...dry.flatMap(([,z,,d]) => [z,z-d*.5-2,z+d*.5+2])]);
    this.width = this.x.length;
    this.count = this.width*this.z.length;
    this.start = this.z.indexOf(start[1])*this.width+this.x.indexOf(start[0]);
    this.edges = [new Uint8Array(this.count),new Uint8Array(this.count)];
  }

  edge(from,to,axis) {
    const index = Math.min(from,to);
    const cached = this.edges[axis][index];
    if (cached) return cached;
    const x = this.x[from%this.width], z = this.z[Math.floor(from/this.width)];
    const nx = this.x[to%this.width], nz = this.z[Math.floor(to/this.width)];
    const {simulation,mission} = this;
    const {surface} = simulation.terrain;
    const samples = Math.ceil(Math.hypot(nx-x,nz-z)/2.5);
    let status = MAP_ROUTE_EDGE.dry;
    for (let i=0;i<=samples;i++) {
      const px = lerp(x,nx,i/samples), pz = lerp(z,nz,i/samples);
      const ground = surface.heightAt(px,pz);
      if (simulation.playerHullBlocked(px,ground+.08,pz,axis === 0 ? Math.PI/2 : 0)) {
        status = MAP_ROUTE_EDGE.blocked;
        break;
      }
      if (mission.city ? surface.waterDepthAt(px,pz)>CITY_WADING_DEPTH : hazardAt(mission,px,pz)) status = MAP_ROUTE_EDGE.liquid;
    }
    this.edges[axis][index] = status;
    return status;
  }

  *reachable(hover) {
    const seen = new Uint8Array(this.count);
    const queue = new Int32Array(this.count);
    seen[this.start] = 1;
    queue[0] = this.start;
    let size = 1;
    const visit = (from,to,axis) => {
      if (seen[to]) return;
      const edge = this.edge(from,to,axis);
      if (edge === MAP_ROUTE_EDGE.blocked || (!hover && edge === MAP_ROUTE_EDGE.liquid)) return;
      seen[to] = 1;
      queue[size++] = to;
    };
    for (let i=0;i<size;i++) {
      const point = queue[i], column = point%this.width;
      if (column > 0) visit(point,point-1,0);
      if (column+1 < this.width) visit(point,point+1,0);
      if (point >= this.width) visit(point,point-this.width,1);
      if (point+this.width < this.count) visit(point,point+this.width,1);
      if ((i+1)%1500 === 0) yield;
    }
    return seen;
  }

  hasApproach(object,seen,range) {
    const {surface,solidIndex} = this.simulation.terrain;
    const {x,z,kind} = object;
    const target = [x,surface.heightAt(x,z)+1.4,z];
    for (const [j,pz] of this.z.entries()) {
      if (Math.abs(pz-z)>range) continue;
      for (const [i,px] of this.x.entries()) {
        if (!seen[j*this.width+i] || Math.hypot(px-x,pz-z)>range) continue;
        if (kind === "exit") return true;
        const origin = [px,surface.heightAt(px,pz)+1.6,pz];
        const delta = sub(target,origin), distance = Math.hypot(...delta);
        if (distance < 1) return true;
        const ray = normalized(delta);
        if (surface.hit(origin,ray,distance) !== null) continue;
        const solids = solidsAlongRay(solidIndex,origin,ray,distance);
        if (![...solids].some(solid => raySolid(origin,ray,solid,distance) < distance-.05)) return true;
      }
    }
    return false;
  }
}

function mapClearanceWarnings(map) {
  const warnings = [];
  const scenery = map.objects.filter(object => object.kind === "scenery" && object.model !== "gantry");
  const add = (object,message,point = [object.x,object.z]) => warnings.push({id:object.id,message,point});
  for (const bridge of map.objects.filter(object => object.kind === "crossing")) {
    // Bridge rails are 0.63 m inward from each edge and 0.61 m wide.
    const clearance = bridge.width-1.87;
    if (clearance < MAP_TANK_WIDTH+.8) add(bridge,`Wąski most. Prześwit między barierami: ${Math.max(0,clearance).toFixed(1)} m.`);
  }
  for (const [i,a] of scenery.entries()) {
    for (const b of scenery.slice(i+1)) {
      const dx = Math.abs(b.x-a.x)-(a.width+b.width)*.5;
      const dz = Math.abs(b.z-a.z)-(a.depth+b.depth)*.5;
      const point = [(a.x+b.x)*.5,(a.z+b.z)*.5];
      if (dx < -.05 && dz < -.05) {
        add(a,"Nakładają się obrysy obiektów scenerii.",point);
        continue;
      }
      const gap = Math.max(dx,dz), overlap = -Math.min(dx,dz);
      if (gap >= 0 && gap < MAP_TANK_WIDTH+.8 && overlap >= MAP_TANK_LENGTH*.5) {
        add(a,`Wąski przejazd między obiektami. Prześwit: ${gap.toFixed(1)} m.`,point);
      }
    }
  }
  return warnings;
}

function mapSlopeWarnings(map,surface) {
  const warnings = [];
  for (const object of map.objects) {
    const {kind,x,z,width,depth} = object;
    if (!["road","crossing","relief"].includes(kind)) continue;
    const axes = kind === "relief" ? [0,1] : [Number(depth >= width)];
    let steepest = MAP_STEEP_GRADE, point;
    for (const axis of axes) {
      const span = (axis ? depth : width)*.5;
      const extent = span+(kind === "crossing" ? 9 : 0);
      const steps = Math.max(1,Math.ceil(extent*2/5));
      const position = t => axis ? [x,z+t] : [x+t,z];
      for (let i=0;i<steps;i++) {
        const a = position(lerp(-extent,extent,i/steps)), b = position(lerp(-extent,extent,(i+1)/steps));
        if ([...a,...b].some(value => Math.abs(value) > map.radius-3)) continue;
        const grade = Math.abs(surface.heightAt(...b)-surface.heightAt(...a))/Math.hypot(a[0]-b[0],a[1]-b[1]);
        if (grade > steepest) {
          steepest = grade;
          point = a.map((value,i) => (value+b[i])*.5);
        }
      }
    }
    if (point) warnings.push({id:object.id,point,message:`Stromy podjazd. Nachylenie około ${Math.round(Math.atan(steepest)*180/Math.PI)}°.`});
  }
  return warnings;
}

function* analyzeMapPassage(map,simulation) {
  const {player,terrain} = simulation;
  const start = map.objects.find(object => object.kind === "start");
  if (simulation.playerHullBlocked(player.x,player.groundY+.08,player.z,player.angle)) {
    return {issues:[{id:start.id,message:"Punkt startowy znajduje się w przeszkodzie."}],warnings:[],modes:[]};
  }
  const grid = new MapRouteGrid(simulation);
  const destinations = map.objects.filter(object => object.kind === "target" || object.kind === "exit");
  const clearance = mapClearanceWarnings(map);
  const warnings = [...clearance.slice(0,40),...mapSlopeWarnings(map,terrain.surface)];
  if (clearance.length > 40) warnings.push({message:`Pozostałe ostrzeżenia o odstępach: ${clearance.length-40}.`});
  const modes = [];
  for (const [i,name] of MAP_ROUTE_MODES.entries()) {
    const seen = yield* grid.reachable(i === 1);
    const reachable = destinations.filter(object => grid.hasApproach(object,seen,object.kind === "exit" ? 4.7 : 15));
    modes.push({name,reachable:new Set(reachable.map(object => object.id))});
  }
  const targets = destinations.filter(object => object.kind === "target");
  for (const object of destinations) {
    const missing = modes.filter(mode => !mode.reachable.has(object.id));
    if (!missing.length) continue;
    const label = object.kind === "exit" ? "ewakuacji" : `celu ${targets.indexOf(object)+1}`;
    warnings.push({id:object.id,point:[object.x,object.z],
      message:`Brak wykrytej trasy do ${label}. Tryb: ${missing.map(mode => mode.name.toLowerCase()).join(", ")}.`});
  }
  const totals = modes.map(({name,reachable}) => ({
    name,targets:targets.filter(object => reachable.has(object.id)).length,
    total:targets.length,exit:destinations.some(object => object.kind === "exit" && reachable.has(object.id))
  }));
  return {issues:[],warnings,modes:totals};
}
