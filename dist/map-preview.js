"use strict";

const MAP_PREVIEW_ZOOM = 1.54;
const MAP_PREVIEW_RANGE = 215;

function mapPreviewLine(mesh,a,b,radius,color) {
  if (Math.hypot(...sub(a,b)) > .01) mesh.cylinder(a,b,radius,radius,color,MATERIAL.glow,4,false);
}

function appendMapPreviewMesh(mesh,vertices,offset) {
  const start = mesh.length;
  mesh.append(vertices);
  for (let i=start;i<mesh.length;i+=VERTEX_SIZE) {
    for (let axis=0;axis<3;axis++) mesh.data[i+axis] += offset[axis];
  }
}

function mapPreviewLiquidSegments(mission,axis,fixed,first,last) {
  const edges = [first,last];
  for (const [x,z,width,depth] of [...mission.crossings,...mission.islands]) {
    const center = axis === 0 ? x : z, half = (axis === 0 ? width : depth)*.5;
    for (const edge of [center-half,center+half]) if (edge > first && edge < last) edges.push(edge);
  }
  edges.sort((a,b) => a-b);
  const position = value => axis === 0 ? [value,fixed] : [fixed,value];
  const segments = [];
  for (let i=1;i<edges.length;i++) {
    const a = edges[i-1], b = edges[i];
    if (b-a > .01 && hazardAt(mission,...position((a+b)*.5))) segments.push([position(a),position(b)]);
  }
  return segments;
}

class MapPreview {
  constructor(editor) {
    this.editor = editor;
    this.canvas = get("map-preview-canvas");
    this.labels = get("map-preview-labels");
    this.context = this.labels.getContext("2d");
    this.entities = new Mesh();
    this.overlays = new Mesh();
    this.overlayHeight = get("map-preview-height");
    this.overlayCollision = get("map-preview-collision");
    this.overlayHazard = get("map-preview-hazard");
    this.detail = get("map-preview-detail");
    this.detail.value = "player";
    this.stats = get("map-preview-stats");
    this.drag = null;
    this.resetCamera();
    this.bindControls();
    if (typeof ResizeObserver === "function") new ResizeObserver(() => this.requestRender()).observe(this.canvas);
    else window.addEventListener("resize",() => this.requestRender());
  }

  get visible() {
    return !get("editor-panel").hidden && !get("launcher").hidden;
  }

  get viewRange() {
    return Math.max(this.editor.map.city ? 320 : MAP_PREVIEW_RANGE,this.distance*1.6);
  }

  setDefinition(definition) {
    const old = this.definition;
    this.definition = definition;
    if (old && old !== definition) {
      this.drag = null;
      this.placement = null;
      this.warningPoint = null;
      this.updateAction();
    }
    if (old && old.mapId !== definition.mapId) this.resetCamera();
    else {
      this.focusX = clamp(this.focusX,-definition.radius,definition.radius);
      this.focusZ = clamp(this.focusZ,-definition.radius,definition.radius);
    }
    get("map-preview-north").hidden = !definition.city;
    this.requestRender();
  }

  resetCamera() {
    this.warningPoint = null;
    const start = this.editor.map.objects.find(object => object.kind === "start");
    this.focusX = start?.x ?? 0;
    this.focusZ = start?.z ?? 0;
    this.yaw = this.editor.map.city ? 0 : .25;
    this.pitch = .60;
    this.distance = this.editor.map.city ? 120 : 65;
  }

  showOverview() {
    if (this.drag) return;
    this.warningPoint = null;
    const {radius,city} = this.editor.map;
    if (radius <= 100) this.focusX = this.focusZ = 0;
    this.yaw = 0;
    this.pitch = 1.52;
    this.distance = Math.min(radius*1.8,city ? 205 : 170);
    this.requestRender();
  }

  showGround() {
    if (this.drag) return;
    this.warningPoint = null;
    this.pitch = .23;
    this.distance = 13;
    this.requestRender();
  }

  focusSelected() {
    if (this.drag) return;
    const objects = this.editor.selectedObjects;
    if (!objects.length) return;
    this.warningPoint = null;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, height = 0;
    for (const object of objects) {
      const {x,z,width = 0,depth = 0,radius = 0} = object;
      const halfWidth = Math.max(width*.5,radius), halfDepth = Math.max(depth*.5,radius);
      minX = Math.min(minX,x-halfWidth);
      maxX = Math.max(maxX,x+halfWidth);
      minZ = Math.min(minZ,z-halfDepth);
      maxZ = Math.max(maxZ,z+halfDepth);
      height = Math.max(height,object.height ?? 0);
    }
    this.focusX = (minX+maxX)*.5;
    this.focusZ = (minZ+maxZ)*.5;
    this.pitch = 1.05;
    const aspect = clamp(this.canvas.clientWidth/(this.canvas.clientHeight || 1),.56,1);
    const fit = (Math.hypot(maxX-minX,maxZ-minZ)+height)/aspect;
    this.distance = clamp(fit,24,this.editor.map.city ? 220 : 170);
    this.requestRender();
  }

  focusWarning([x,z]) {
    this.warningPoint = [x,z];
    this.focusX = x;
    this.focusZ = z;
    this.distance = clamp(this.distance,22,55);
    this.requestRender();
  }

  orbit(dx,dy) {
    this.yaw = angleDelta(this.yaw+dx,0);
    this.pitch = clamp(this.pitch+dy,.06,1.52);
    this.requestRender();
  }

  pan(side,ahead) {
    const [x,z] = forward(this.yaw), {radius} = this.editor.map;
    this.focusX = clamp(this.focusX+z*side+x*ahead,-radius,radius);
    this.focusZ = clamp(this.focusZ-x*side+z*ahead,-radius,radius);
    this.requestRender();
  }

  dolly(factor) {
    this.distance = clamp(this.distance*factor,5,this.editor.map.city ? 260 : 170);
    this.requestRender();
  }

  bindControls() {
    const {canvas} = this;
    canvas.addEventListener("pointerdown",event => this.beginPointer(event));
    canvas.addEventListener("pointermove",event => this.movePointer(event));
    canvas.addEventListener("pointerup",event => this.endPointer(event,true));
    for (const type of ["pointercancel","lostpointercapture"]) {
      canvas.addEventListener(type,event => this.endPointer(event,false));
    }
    canvas.addEventListener("wheel",event => {
      event.preventDefault();
      if (!this.drag) this.dolly(Math.exp(clamp(event.deltaY,-180,180)*.0023));
    },{passive:false});
    canvas.addEventListener("keydown",event => {
      if (event.key === "Escape" && (this.drag || this.placement)) {
        this.cancelEditing();
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (this.drag) return;
      const step = Math.max(2,this.distance*.17);
      const directions = {KeyW:[0,step],KeyS:[0,-step],KeyA:[-step,0],KeyD:[step,0]};
      const angles = {ArrowLeft:[-.13,0],ArrowRight:[.13,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]};
      if (Object.hasOwn(directions,event.code)) this.pan(...directions[event.code]);
      else if (Object.hasOwn(angles,event.code)) this.orbit(...angles[event.code]);
      else if (event.key === "+" || event.key === "=") this.dolly(.82);
      else if (event.key === "-") this.dolly(1.22);
      else if (event.key === "Home") {
        this.resetCamera();
        this.requestRender();
      } else return;
      event.preventDefault();
    });
    const pan = get("map-preview-pan");
    pan.addEventListener("click",() => {
      this.panDrag = !this.panDrag;
      pan.setAttribute("aria-pressed",String(this.panDrag));
    });
    for (const [id,action] of [
      ["map-preview-reset",() => { this.resetCamera(); this.requestRender(); }],
      ["map-preview-north",() => { this.yaw = 0; this.pitch = 1.52; this.requestRender(); }],
      ["map-preview-overview",() => this.showOverview()],
      ["map-preview-ground",() => this.showGround()],
      ["map-preview-focus",() => this.focusSelected()],
      ["map-preview-in",() => this.dolly(.82)],["map-preview-out",() => this.dolly(1.22)]
    ]) get(id).addEventListener("click",action);
    for (const checkbox of [this.overlayHeight,this.overlayCollision,this.overlayHazard]) {
      checkbox.addEventListener("change",() => this.requestRender());
    }
    this.detail.addEventListener("change",() => {
      const preset = this.detail.value;
      this.qualityOverride = preset === "player" ? null : resolveRenderQuality({preset});
      this.requestRender();
    });
  }

  pointer(event) {
    const {left,top,width,height} = this.canvas.getBoundingClientRect();
    return [(event.clientX-left)*this.canvas.clientWidth/width,(event.clientY-top)*this.canvas.clientHeight/height];
  }

  ray([x,y]) {
    const {renderer} = this;
    const horizontal = (2*x/this.canvas.clientWidth-1)/renderer.zoom[0];
    const vertical = (1-2*y/this.canvas.clientHeight)/renderer.zoom[1];
    return normalized(renderer.front.map((value,i) => value+renderer.right[i]*horizontal+renderer.up[i]*vertical));
  }

  groundPoint(screen) {
    const ray = this.ray(screen);
    const {eye,surface} = this.renderer;
    const depth = surface.hit(eye,ray,this.viewRange);
    return depth === null ? null : eye.map((value,i) => value+ray[i]*depth);
  }

  planePoint(screen,height) {
    const {eye} = this.renderer;
    const ray = this.ray(screen);
    const depth = (height-eye[1])/ray[1];
    return depth > 0 && depth < this.viewRange*1.5 ? eye.map((value,i) => value+ray[i]*depth) : null;
  }

  marker(object) {
    const {x,z,kind} = object;
    const ground = this.renderer.surface.heightAt(x,z);
    const lift = kind === "scenery" ? (object.height ?? 5)+.45 : kind === "target" ? 5.5 :
      kind === "light" ? (object.height ?? 3) : kind === "start" || kind === "enemy" ? 2.4 : 1.15;
    const world = [x,ground+(kind === "probe" ? (object.height ?? 8)*.5 : lift),z];
    const distance = Math.hypot(...sub(world,this.renderer.eye));
    if (distance > this.viewRange) return null;
    const point = this.renderer.project(world);
    if (!point) return null;
    return {object,world,distance,x:point[0]*this.canvas.clientWidth,y:point[1]*this.canvas.clientHeight};
  }

  markerList() {
    return this.editor.visibleObjects().map(object => this.marker(object)).filter(Boolean);
  }

  pick(screen) {
    let candidate = null, nearest = 14;
    for (const marker of this.markerList()) {
      const gap = Math.hypot(marker.x-screen[0],marker.y-screen[1]);
      if (gap < nearest || gap === nearest && marker.distance < candidate?.distance) {
        candidate = marker;
        nearest = gap;
      }
    }
    if (candidate) return candidate;
    const ground = this.groundPoint(screen);
    if (!ground) return null;
    const [x,,z] = ground;
    const objects = this.editor.visibleObjects();
    const ray = this.ray(screen), eye = this.renderer.eye;
    let depth = Math.hypot(...sub(ground,eye));
    for (const object of objects) {
      if (object.kind !== "scenery") continue;
      const {x,z,width,depth:span,height} = object;
      const bottom = this.renderer.surface.heightAt(x,z);
      const hit = rayBox(eye,ray,[x-width*.5,bottom-1.4,z-span*.5],[x+width*.5,bottom+height,z+span*.5],depth);
      if (hit < depth) {
        depth = hit;
        candidate = {object,world:eye.map((value,i) => value+ray[i]*hit)};
      }
    }
    if (candidate) return candidate;
    const area = objects.findLast(object => object.kind !== "probe" && MAP_RECTANGLES.has(object.kind) &&
      insideRect(x,z,[object.x,object.z,object.width,object.depth]));
    return area ? {object:area,world:ground} : null;
  }

  startPlacement(kind) {
    this.cancelEditing();
    this.panDrag = false;
    get("map-preview-pan").setAttribute("aria-pressed","false");
    this.placement = {kind};
    this.updateAction();
    this.canvas.focus();
  }

  updateAction() {
    const action = get("map-preview-action");
    this.canvas.classList.toggle("placing",Boolean(this.placement));
    action.textContent = this.placement ? `${MAP_KINDS[this.placement.kind]}: choose a position in the scene. Press Esc to cancel.` : "";
  }

  cancelEditing() {
    this.drag = null;
    this.placement = null;
    this.updateAction();
    this.paintOverlay();
    this.requestRender();
  }

  placementPosition(screen) {
    const point = this.groundPoint(screen);
    if (!point) return null;
    const edge = mapObjectLimit(this.definition.radius,this.placement.kind);
    const step = get("map-snap").checked ? 5 : .1;
    const snap = value => clamp(Math.round(value/step)*step,-edge,edge);
    return {x:snap(point[0]),z:snap(point[2])};
  }

  beginPointer(event) {
    if (this.drag || event.button !== 0 && event.button !== 1 || !this.simulation || this.needsTerrain()) return;
    this.canvas.focus();
    event.preventDefault();
    const screen = this.pointer(event);
    const extend = event.shiftKey || event.ctrlKey || event.metaKey;
    if (this.placement && event.button === 0 && !this.panDrag) {
      const position = this.placementPosition(screen);
      if (position) this.editor.add(position,this.placement.kind);
      return;
    }
    const drag = {id:event.pointerId,screen,last:screen,extend};
    if (this.panDrag || event.button === 1) drag.mode = "pan";
    else if (get("map-area-select").checked) drag.mode = "area";
    else {
      const picked = this.pick(screen);
      if (picked && extend) {
        this.editor.select(picked.object.id,true);
        return;
      }
      if (picked) {
        if (!this.editor.selection.has(picked.object.id)) this.editor.select(picked.object.id);
        const {object,world} = picked;
        const origin = this.planePoint(screen,world[1]);
        if (!origin) return;
        Object.assign(drag,{mode:"move",anchor:object,height:world[1],origin,objects:this.editor.selectedObjects});
      } else drag.mode = event.shiftKey ? "pan" : "orbit";
    }
    this.drag = drag;
    this.canvas.setPointerCapture(event.pointerId);
  }

  movePointer(event) {
    const drag = this.drag;
    const screen = this.pointer(event);
    if (!drag) {
      if (this.placement && this.simulation && !this.needsTerrain()) {
        this.placement.point = this.placementPosition(screen);
        this.paintOverlay();
      }
      return;
    }
    if (drag.id !== event.pointerId) return;
    const dx = screen[0]-drag.last[0], dy = screen[1]-drag.last[1];
    drag.last = screen;
    drag.moved ||= Math.hypot(screen[0]-drag.screen[0],screen[1]-drag.screen[1]) >= 3;
    if (drag.mode === "move") {
      const point = this.planePoint(screen,drag.height);
      if (!point || !drag.moved) return;
      const snap = (delta,origin) => {
        if (Math.abs(delta) < .05) return 0;
        return get("map-snap").checked ? Math.round((origin+delta)/5)*5-origin : Math.round(delta*10)/10;
      };
      drag.delta = mapEditorMoveDelta(drag.objects,this.definition.radius,
        snap(point[0]-drag.origin[0],drag.anchor.x),snap(point[2]-drag.origin[2],drag.anchor.z));
      this.requestRender();
    } else if (drag.mode === "area") this.paintOverlay();
    else if (drag.mode === "pan") {
      const scale = this.distance*.004;
      this.pan(-dx*scale,dy*scale);
    } else this.orbit(-dx*.009,dy*.007);
  }

  endPointer(event,commit) {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) return;
    this.drag = null;
    if (commit && drag.mode === "move" && drag.delta && (drag.delta.x || drag.delta.z)) {
      this.editor.moveObjects(drag.objects,drag.delta);
    } else if (commit && drag.mode === "area") {
      const {left,right,top,bottom} = this.selectionArea(drag);
      const ids = drag.extend ? [...this.editor.selection] : [];
      if (drag.moved) for (const {object,x,y} of this.markerList()) {
        if (x >= left && x <= right && y >= top && y <= bottom) ids.push(object.id);
      }
      this.editor.setSelection(ids);
    } else if (commit && drag.mode === "orbit" && !drag.moved) this.editor.select(null);
    this.paintOverlay();
    if (drag.mode === "move") this.requestRender();
  }

  selectionArea({screen,last}) {
    return {left:Math.min(screen[0],last[0]),right:Math.max(screen[0],last[0]),
      top:Math.min(screen[1],last[1]),bottom:Math.max(screen[1],last[1])};
  }

  requestRender() {
    if (!this.visible || !this.definition || this.frame) return;
    const paint = now => {
      this.frame = 0;
      if (this.visible) this.render(now);
    };
    this.frame = requestAnimationFrame(now => {
      if (this.visible && this.needsTerrain()) {
        this.status(this.simulation ? "Updating terrain…" : "Preparing terrain…",Boolean(this.simulation));
        this.frame = requestAnimationFrame(paint);
      } else paint(now);
    });
  }

  status(text,keepScene = false) {
    const status = get("map-preview-status");
    status.classList.toggle("map-preview-updating",keepScene);
    status.textContent = text;
    status.hidden = !text;
  }

  needsTerrain() {
    if (!this.source) return true;
    const a = this.source, b = this.definition;
    if (a.radius !== b.radius || a.profile !== b.profile || a.template !== b.template ||
        a.seed !== b.seed || a.hazard !== b.hazard || a.city !== b.city || a.biome !== b.biome) return true;
    if (a.objects === b.objects) return false;
    const before = a.objects.filter(({kind}) => kind !== "light" && kind !== "probe");
    const after = b.objects.filter(({kind}) => kind !== "light" && kind !== "probe");
    return before.length !== after.length || before.some((object,i) => object !== after[i]);
  }

  prepare(quality) {
    if (!this.renderer) {
      const gl = this.canvas.getContext("webgl",{alpha:true,antialias:true});
      this.renderer = gl ? new Renderer(this.canvas,gl,{quality}) : new CanvasRenderer(this.canvas);
      this.detail.disabled = !gl;
      this.appliedQuality = quality;
    }
    const definition = this.definition;
    const mission = missionFromMapDefinition(definition);
    const simulation = new MissionSimulation(definition.profile,{mission});
    const objects = {};
    for (const object of definition.objects) (objects[object.kind] ??= []).push(object);
    const telemetry = globalThis.ironPerformance;
    const started = telemetry?.frame ? performance.now() : null;
    const terrain = makeTerrain(mission,definition.profile,null,objects);
    if (started!==null) telemetry.event("editor.terrain",performance.now()-started,{scene:mission.name,chunks:terrain.chunks.length});
    this.renderer.prepare(mission,definition.profile,terrain);
    simulation.setTerrain(this.renderer);
    this.terrainChunks = terrain.chunks.length;
    this.editorAssets = terrain.editorAssets;
    this.objects = objects;
    this.simulation = simulation;
    this.source = definition;
  }

  positionCamera() {
    const {renderer} = this;
    const [x,z] = forward(this.yaw);
    const focus = [this.focusX,renderer.surface.heightAt(this.focusX,this.focusZ)+1.2,this.focusZ];
    const forwardDistance = this.distance*Math.cos(this.pitch);
    const eye = [focus[0]-x*forwardDistance,focus[1]+this.distance*Math.sin(this.pitch),focus[2]-z*forwardDistance];
    eye[1] = Math.max(eye[1],renderer.surface.heightAt(eye[0],eye[2])+1.35);
    renderer.eye = eye;
    renderer.front = normalized(sub(focus,eye));
    renderer.right = [z,0,-x];
    renderer.up = cross(renderer.front,renderer.right);
    renderer.zoom = [MAP_PREVIEW_ZOOM/Math.max(this.canvas.clientWidth/this.canvas.clientHeight,.56),MAP_PREVIEW_ZOOM];
    renderer.grassFocus = this.definition.city ? [this.focusX,this.focusZ] : null;
  }

  mapMoveOffsets() {
    const offsets = new Map(), drag = this.drag;
    if (!drag?.delta || (!drag.delta.x && !drag.delta.z)) return offsets;
    const {x:dx,z:dz} = drag.delta;
    const {surface} = this.renderer;
    for (const {id,x,z} of drag.objects) {
      offsets.set(id,[dx,surface.heightAt(x+dx,z+dz)-surface.heightAt(x,z),dz]);
    }
    return offsets;
  }

  drawEntities() {
    const {renderer,simulation,entities,objects} = this;
    const eye = renderer.eye;
    const inView = unit => Math.hypot(unit.x-eye[0],unit.z-eye[2]) < this.viewRange;
    const draw = (kind,units,model) => {
      for (const [i,unit] of units.entries()) {
        const object = objects[kind]?.[i];
        if (!object) continue;
        const offset = renderer.editorMoves.get(object.id);
        const positioned = offset ? {...unit,x:unit.x+offset[0],z:unit.z+offset[2],groundY:unit.groundY+offset[1]} : unit;
        if (!inView(positioned)) continue;
        if (offset && (kind === "enemy" || kind === "start")) {
          if (unit.vehicle) positioned.vehicleMeshes = unit.vehicleMeshes ??= [];
          simulation.updateRide(positioned,1,kind === "start");
        }
        model(positioned);
      }
    };
    entities.clear();
    renderer.drawDestructibles(entities);
    draw("start",[simulation.player],unit => drawTank(entities,unit,1,true,1));
    draw("enemy",simulation.enemies,unit => drawTank(entities,unit,1,false,1));
    draw("target",simulation.targets,unit => drawTarget(entities,unit,1,1));
    draw("supply",simulation.supplies,unit => drawSupplyCrate(entities,unit,1,false));
    draw("exit",[simulation.exit],unit => drawExit(entities,unit,1));
    this.drawMovedScenery();
  }

  drawMovedScenery() {
    const {renderer,entities} = this;
    const moves = renderer.editorMoves;
    if (!moves.size) return;
    const planes = cameraPlanes(renderer,this.viewRange);
    for (const object of this.drag.objects) {
      const offset = moves.get(object.id);
      if (object.kind === "decal") {
        const {mission,surface} = renderer;
        drawGroundDecal(entities,{...object,x:object.x+offset[0],z:object.z+offset[2]},surface,mission);
        continue;
      }
      if (["road","crossing","island","relief"].includes(object.kind)) {
        this.drawMovedGround(object,offset);
      }
      const asset = this.editorAssets.get(object.id);
      if (!asset || !Number.isFinite(asset.bounds.min[0])) continue;
      const bounds = Object.fromEntries(["min","max"].map(key => [key,asset.bounds[key].map((value,i) => value+offset[i])]));
      if (!boundsInPlanes(bounds,planes)) continue;
      for (const vertices of [asset.props,asset.details,asset.prop?.vertices]) {
        if (vertices?.length) appendMapPreviewMesh(entities,vertices,offset);
      }
    }
  }

  drawMovedGround(object,offset) {
    const {focusX,focusZ,distance,renderer,entities} = this;
    const {kind,width,depth} = object;
    const x = object.x+offset[0], z = object.z+offset[2], r = this.definition.radius;
    const span = distance+90;
    const left = Math.max(-r,x-width*.5,focusX-span), right = Math.min(r,x+width*.5,focusX+span);
    const south = Math.max(-r,z-depth*.5,focusZ-span), north = Math.min(r,z+depth*.5,focusZ+span);
    if (right <= left || north <= south) return;
    const cols = Math.min(20,Math.ceil((right-left)/4)), rows = Math.min(20,Math.ceil((north-south)/4));
    const {mission,surface} = renderer;
    const paved = kind === "road" || kind === "crossing";
    const color = paved ? colorScale(mission.wall,.88) : colorScale(mission.ground,1.15);
    const rise = kind === "relief" ? Math.max(0,object.height) : 0;
    const point = (column,row) => {
      const px = lerp(left,right,column/cols), pz = lerp(south,north,row/rows);
      const q = ((px-x)/(width*.5))**2+((pz-z)/(depth*.5))**2;
      return [px,surface.heightAt(px,pz)+.14+rise*Math.max(0,1-q)**2,pz];
    };
    const grid = Array.from({length:rows+1},(_,row) => Array.from({length:cols+1},(_,column) => point(column,row)));
    for (let row=0;row<rows;row++) {
      for (let column=0;column<cols;column++) {
        const a = grid[row][column], c = grid[row+1][column+1];
        const cx = (a[0]+c[0])*.5, cz = (a[2]+c[2])*.5;
        if (kind === "road" && hazardAt(mission,cx,cz)) continue;
        if (kind === "relief" && ((cx-x)/(width*.5))**2+((cz-z)/(depth*.5))**2 >= 1) continue;
        entities.quad(a,grid[row+1][column],c,grid[row][column+1],color,paved ? MATERIAL.pavement : MATERIAL.earth);
      }
    }
  }

  drawCollision() {
    const {renderer,overlays} = this;
    const planes = cameraPlanes(renderer,this.viewRange);
    const color = [1,.62,.20], radius = Math.max(.035,this.distance*.0019);
    let visibleSolids = 0;
    for (const solid of renderer.ballisticSolids) {
      const offset = renderer.editorMoves.get(solid.editorId);
      const bounds = offset ? {min:solid.min.map((value,i) => value+offset[i]),max:solid.max.map((value,i) => value+offset[i])} : solid;
      if (!boundsInPlanes(bounds,planes)) continue;
      visibleSolids++;
      const [x,y,z] = bounds.min, [w,h,d] = bounds.max;
      const perimeter = solid.footprint ?? [[x,z],[w,z],[w,d],[x,d]];
      const top = ([x,z]) => [x,solid.roof ? cityRoofHeight(solid,x,z) : h,z];
      for (let i=0;i<perimeter.length;i++) {
        const [a,b] = perimeter[i], [c,d] = perimeter[(i+1)%perimeter.length];
        const ridge = solid.roof?.ends.get(i);
        mapPreviewLine(overlays,[a,y,b],[c,y,d],radius,color);
        mapPreviewLine(overlays,top([a,b]),ridge ?? top([c,d]),radius,color);
        if (ridge) mapPreviewLine(overlays,ridge,top([c,d]),radius,color);
        mapPreviewLine(overlays,[a,y,b],top([a,b]),radius,color);
      }
      if (solid.roof) {
        const [start,end] = [...solid.roof.ends.values()];
        mapPreviewLine(overlays,start,end,radius,color);
      }
    }
    return visibleSolids;
  }

  drawHazard() {
    const {simulation,overlays,distance} = this;
    const {mission} = simulation;
    if (mission.city) {
      const extent = Math.min(this.viewRange,distance*1.6+45);
      const bounds = [this.focusX-extent,this.focusZ-extent,this.focusX+extent,this.focusZ+extent];
      const surface = this.renderer.surface, thickness = Math.max(.055,distance*.0018);
      const line = (a,b,color) => {
        const edge = cityClipEdge(a,b,bounds);
        if (!edge) return;
        const position = ([x,z]) => [x,surface.heightAt(x,z)+.42,z];
        mapPreviewLine(overlays,position(edge[0]),position(edge[1]),thickness,color);
      };
      for (const [,outer,holes] of mission.city.water) {
        for (const ring of [outer,...(holes ?? [])]) {
          for (let i=0;i<ring.length;i++) line(ring[i],ring[(i+1)%ring.length],[.26,.78,1]);
        }
      }
      for (const [a,b,c,d] of mission.city.streams) line([a,b],[c,d],[.26,.78,1]);
      for (const [a,b,c,d] of mission.city.bridges) line([a,b],[c,d],[.98,.83,.49]);
      return;
    }
    if (!mission.hazard) return;
    const [south,north] = mission.hazard;
    const radius = missionRadius(mission);
    const firstX = Math.max(-radius+.02,this.focusX-distance-45);
    const lastX = Math.min(radius-.02,this.focusX+distance+45);
    const firstZ = Math.max(south+.025,this.focusZ-distance-45);
    const lastZ = Math.min(north-.025,this.focusZ+distance+45);
    if (firstZ >= lastZ) return;
    const color = mission.lava ? [1,.24,.14] : [.21,.78,1];
    const step = distance > 90 ? 14 : 7, lineWidth = Math.max(.05,distance*.0016);
    const draw = (axis,fixed,first,last) => {
      for (const [a,b] of mapPreviewLiquidSegments(mission,axis,fixed,first,last)) {
        mapPreviewLine(overlays,[a[0],.18,a[1]],[b[0],.18,b[1]],lineWidth,color);
      }
    };
    const bands = new Set([firstZ,lastZ]);
    for (let z=Math.ceil(firstZ/step)*step;z<lastZ;z+=step) bands.add(z);
    for (const [,z,,depth] of [...mission.crossings,...mission.islands]) {
      for (const edge of [z-depth/2-.025,z+depth/2+.025]) if (edge > firstZ && edge < lastZ) bands.add(edge);
    }
    for (const z of bands) draw(0,z,firstX,lastX);
    for (const [x,,width] of [...mission.crossings,...mission.islands]) {
      for (const edge of [x-width/2-.025,x+width/2+.025]) if (edge > firstX && edge < lastX) draw(1,edge,firstZ,lastZ);
    }
  }

  drawHeights() {
    const {context:ctx,labels,renderer,distance} = this;
    if (!ctx || !this.overlayHeight.checked) return;
    const step = distance < 35 ? 8 : distance < 85 ? 16 : 32;
    const radius = this.definition.radius;
    const x0 = Math.ceil(Math.max(-radius,this.focusX-step*6)/step)*step;
    const z0 = Math.ceil(Math.max(-radius,this.focusZ-step*6)/step)*step;
    ctx.font = "12px monospace";
    ctx.textAlign = "center";
    for (let x=x0;x<=Math.min(radius,x0+step*12);x+=step) {
      for (let z=z0;z<=Math.min(radius,z0+step*12);z+=step) {
        const height = renderer.surface.heightAt(x,z);
        const point = [x,height+.20,z];
        const projected = renderer.project(point);
        if (!projected || projected.some(value => value < .02 || value > .98)) continue;
        const delta = sub(point,renderer.eye), range = Math.hypot(...delta);
        if (range > this.viewRange || renderer.surface.hit(renderer.eye,normalized(delta),range-.35) !== null) continue;
        const [px,py] = projected.map((value,i) => value*(i === 0 ? labels.width : labels.height));
        const depth = this.definition.city ? renderer.surface.waterDepthAt(x,z) : 0;
        const text = depth>.02 ? `↓ ${depth.toFixed(1)} m · dno ${renderer.surface.bedHeightAt(x,z).toFixed(1)} m` : `${height.toFixed(1)} m`;
        const width = ctx.measureText(text).width+8;
        ctx.fillStyle = "#101820d9";
        ctx.fillRect(px-width*.5,py-16,width,15);
        ctx.fillStyle = "#e8f7ff";
        ctx.fillText(text,px,py-5);
      }
    }
  }

  paintOverlay() {
    const {context:ctx,labels,renderer,drag} = this;
    if (!ctx || !renderer?.eye || !this.visible) return;
    ctx.clearRect(0,0,labels.width,labels.height);
    this.drawHeights();
    const moved = new Set(drag?.delta ? drag.objects.map(object => object.id) : []);
    const markers = this.markerList().filter(({object}) => !moved.has(object.id)).sort((a,b) => b.distance-a.distance);
    for (const marker of markers) this.drawMarker(marker);
    if (drag?.delta) {
      for (const object of drag.objects) {
        const moved = {...object,x:object.x+drag.delta.x,z:object.z+drag.delta.z};
        const marker = this.marker(moved);
        if (marker) this.drawMarker(marker,true);
      }
    }
    if (this.placement?.point) {
      const marker = this.marker({kind:this.placement.kind,...this.placement.point});
      if (marker) this.drawMarker(marker,true);
    }
    if (this.warningPoint) {
      const [x,z] = this.warningPoint;
      const coords = renderer.project([x,renderer.surface.heightAt(x,z)+.35,z]);
      if (coords) {
        const [px,py] = [coords[0]*labels.width,coords[1]*labels.height];
        ctx.strokeStyle = "#ffb56e";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(px,py,12,0,TAU);
        ctx.stroke();
      }
    }
    if (drag?.mode === "area" && drag.moved) {
      const {left,right,top,bottom} = this.selectionArea(drag);
      ctx.fillStyle = "#8aeaff28";
      ctx.strokeStyle = "#8aeaff";
      ctx.lineWidth = 1;
      ctx.fillRect(left,top,right-left,bottom-top);
      ctx.strokeRect(left,top,right-left,bottom-top);
    }
  }

  drawMarker({object,x,y},preview = false) {
    const {context:ctx,renderer} = this;
    const selected = this.editor.selection.has(object.id);
    ctx.strokeStyle = "#121b22";
    ctx.fillStyle = preview || selected ? "#fff3c9" : MAP_COLORS[object.kind];
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x,y,preview || selected ? 6 : 4,0,TAU);
    ctx.fill();
    ctx.stroke();
    if (!(selected || preview)) return;
    if (MAP_RECTANGLES.has(object.kind) && Number.isFinite(object.width)) {
      const corners = [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v]) => {
        const x = object.x+u*object.width*.5, z = object.z+v*object.depth*.5;
        const floor = object.kind === "probe" ? renderer.surface.heightAt(object.x,object.z) : renderer.surface.heightAt(x,z);
        return renderer.project([x,floor+.22,z]);
      });
      if (corners.every(Boolean)) {
        ctx.strokeStyle = "#fff3c9";
        ctx.beginPath();
        corners.forEach(([u,v],i) => {
          const px = u*this.canvas.clientWidth, py = v*this.canvas.clientHeight;
          if (i) ctx.lineTo(px,py);
          else ctx.moveTo(px,py);
        });
        ctx.closePath();
        ctx.stroke();
      }
    }
    if (this.editor.selection.size > 1 && (!preview || this.drag?.anchor && this.drag.anchor.id !== object.id)) return;
    const text = preview ? `X ${object.x.toFixed(1)} · Z ${object.z.toFixed(1)} m` : this.editor.renameObject(object);
    ctx.font = "12px monospace";
    ctx.textAlign = "center";
    const width = ctx.measureText(text).width+10;
    ctx.fillStyle = "#101820e6";
    ctx.fillRect(x-width*.5,y-25,width,16);
    ctx.fillStyle = "#fff3c9";
    ctx.fillText(text,x,y-13);
  }

  updateStats(cpuMs,renderMs,rebuildMs,visibleSolids) {
    const {renderer,canvas} = this;
    const quality = renderer.quality;
    const backend = quality
      ? `WebGL ${quality.preset} · LOD ${quality.lodScale}× · terrain detail ${quality.terrainDetail ? "on" : "off"}`
      : "Canvas 2D · LOD/detail presets require WebGL";
    const buffers = quality
      ? ` · ${((renderer.terrainBytes+renderer.forestBytes)/1048576).toFixed(1)} MiB terrain + forest buffers`
      : "";
    const rebuild = rebuildMs === null ? "" : ` · rebuild ${rebuildMs.toFixed(1)} ms CPU`;
    const collision = visibleSolids === null ? "" : ` · ${visibleSolids} collision solids in view`;
    const triangles = (this.entities.length+this.overlays.length)/(VERTEX_SIZE*3);
    this.stats.textContent = `${backend} · ${canvas.width} × ${canvas.height} px · `+
      `last update ${cpuMs.toFixed(1)} ms CPU (renderer ${renderMs.toFixed(1)} ms${rebuild}) · `+
      `${this.terrainChunks} terrain chunks${buffers} · ${triangles} object/overlay triangles${collision}. `+
      "On-demand preview; not a frame-rate or GPU timing measurement.";
  }

  render(now) {
    const {clientWidth:width,clientHeight:height} = this.canvas;
    if (!width || !height) return;
    const telemetry = globalThis.ironPerformance;
    const sample = telemetry?.recording ? telemetry.begin("editor",now ?? performance.now(),this.definition.title) : null;
    if (sample) sample.seed = this.definition.seed;
    const started = sample?.started ?? performance.now();
    try {
      const rebuilt = this.needsTerrain();
      const quality = this.qualityOverride ?? getPlayerRenderQuality();
      if (this.renderer?.gl && this.appliedQuality !== quality) {
        this.renderer.applyRenderQuality(quality);
        this.appliedQuality = quality;
      }
      const buildStarted = rebuilt || sample ? performance.now() : 0;
      if (rebuilt) this.prepare(quality);
      else if (this.source !== this.definition) {
        const {definition} = this;
        const mission = {...this.simulation.mission,name:definition.title};
        if (this.source.lighting !== definition.lighting || this.source.weather !== definition.weather) {
          Object.assign(mission,mapLightingFor(definition));
        }
        if (this.source.objects !== definition.objects) {
          mission.pointLights = mapPointLights(definition.objects);
          mission.reflectionProbe = definition.objects.find(({kind}) => kind==="probe");
          this.renderer.setPointLights?.(mission.pointLights);
        }
        this.renderer.setEnvironment(mission);
        this.simulation.mission = mission;
        this.source = definition;
      }
      const prepared = rebuilt || sample ? performance.now() : 0;
      if (sample) sample.cpu.prepare = prepared-started;
      this.positionCamera();
      this.renderer.editorMoves = this.mapMoveOffsets();
      this.drawEntities();
      this.overlays.clear();
      const visibleSolids = this.overlayCollision.checked ? this.drawCollision() : null;
      if (this.overlayHazard.checked) this.drawHazard();
      const renderStarted = performance.now();
      if (sample) sample.cpu.assembly = renderStarted-prepared;
      // Dragging a road or crossing can add reflective pavement to the dynamic mesh.
      const {mission} = this.simulation;
      const weatherRate = weatherParticleRate(mission.weather);
      if (weatherRate) {
        const previewWeather = this.previewWeather ??= new ParticleSystem(mission,180,randomFrom(1));
        previewWeather.floor = this.renderer.surface;
        previewWeather.free.push(...previewWeather.live);
        previewWeather.live.length = 0;
        previewWeather.random = randomFrom(this.definition.seed^0x7261696e);
        spawnWeather(previewWeather,mission.weather,this.renderer,Math.round(weatherRate*1.35));
      }
      this.renderer.render(this.entities,this.overlays,1,weatherRate ? this.previewWeather.live : [],
        null,Boolean(this.renderer.editorMoves.size));
      const rendered = performance.now();
      if (sample) sample.cpu.renderer = rendered-renderStarted;
      if (this.labels.width !== width) this.labels.width = width;
      if (this.labels.height !== height) this.labels.height = height;
      this.paintOverlay();
      this.status("");
      const finished = performance.now();
      if (sample) sample.cpu.overlay = finished-rendered;
      this.updateStats(finished-started,rendered-renderStarted,rebuilt ? prepared-buildStarted : null,visibleSolids);
    } catch (error) {
      console.error(error);
      this.status("Could not display the 3D scene. You can edit coordinates in the object list.");
      this.stats.textContent = "Update statistics are unavailable because the preview could not draw.";
    } finally {
      if (sample) telemetry.finish(sample);
    }
  }
}
