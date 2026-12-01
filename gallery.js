"use strict";

const gallerySceneryNames = {
  gantry:"Suwnica", crane:"Żuraw", hangar:"Hangar", dam:"Zapora", basalt:"Formacja bazaltowa",
  "road-strip":"Listwa świetlna drogi", "road-lamp":"Lampa drogowa", crossing:"Balustrady przeprawy",
  island:"Oświetlenie wyspy", railway:"Tory z kozłem oporowym", pipes:"Rurociąg",
  overpass:"Estakada nad lawą", tower:"Wieża na obrzeżach", "loose-rock":"Odłamek skalny"
};

function galleryScenery() {
  const sources = new Map();
  for (const [index,mission] of missions.entries()) {
    const types = [...mission.works.map(([type]) => type),"crate","tower","road-strip","road-lamp","loose-rock"];
    if (mission.crossings?.length) types.push("crossing");
    if (mission.islands?.length) types.push("island");
    if (index === 0) types.push("railway");
    if (mission.lava) types.push("pipes","overpass");
    for (const type of types) {
      if (!sources.has(type)) sources.set(type,index);
    }
  }
  const catalogs = new Map();
  const scenery = [...sources].map(([type,source]) => ({
    name:gallerySceneryNames[type] ?? BREAKABLES[type]?.[0] ?? type,
    capture() {
      if (!catalogs.has(source)) {
        const models = new Map();
        makeTerrain(missions[source],source,models);
        catalogs.set(source,models);
      }
      return catalogs.get(source).get(type);
    }
  }));
  for (const [i,[name,kind,habitat,size]] of floraExhibits.entries()) {
    scenery.push({name,draw:mesh => drawFlora(mesh,{kind,habitat,size,x:0,y:0,z:0,seed:7643+i*356})});
  }
  return scenery.sort((a,b) => a.name.localeCompare(b.name,"pl"));
}

function galleryEntries() {
  const tank = {x:0,z:0,angle:0,aim:0,groundY:0};
  const models = (names,draw) => names.map((name,index) => ({name,draw:mesh => draw(mesh,index)}));
  return [
    {name:"Pojazdy", entries:[
      {name:"IS-09", draw:mesh => drawTank(mesh,tank,0,true)},
      {name:"IS-09 · poduszkowiec", draw:mesh => drawTank(mesh,{...tank,hover:true},0,true)},
      ...Object.entries(ENEMY_TYPES).map(([type,profile]) => ({name:profile.name,
        draw:mesh => drawTank(mesh,{...tank,profile,hover:profile.hover,vehicle:enemyVehicleSpec(type,`katalog:${type}`,profile)},0)}))
    ]},
    {name:"Obiekty misji", entries:[
      ...models(["Przekaźnik sieci","Generator","Rdzeń maszyn","Zniszczona instalacja"],
        (mesh,index) => drawTarget(mesh,{x:0,z:0,type:index,hp:index===3 ? 0 : 1,maxHp:1,core:index===2},0)),
      {name:"Skrzynka z zaopatrzeniem", draw:mesh => drawSupplyCrate(mesh,{x:0,z:0},0,true)},
      {name:"Strefa ewakuacji", draw:mesh => drawExit(mesh,{x:0,z:0},0)}
    ]},
    {name:"Sceneria", entries:galleryScenery()},
    {name:"Uzbrojenie i odłamki", entries:[
      ...WEAPONS.map(weapon => ({name:weapon.name,draw:mesh => {
        if (weapon.effect === "rail") {
          drawRailEffect(mesh,[0,.45,-1.2],[0,.45,1.2],weapon.color,1,0);
        } else {
          drawProjectile(mesh,{x:0,y:.48,z:0,bearing:[0,0,1],color:weapon.color,weapon},0);
        }
      }})),
      {name:"Odłamek pancerza", draw:mesh => drawGalleryFragment(mesh,tank,MATERIAL.fracture)},
      {name:"Oderwana gąsienica", draw:mesh => drawGalleryFragment(mesh,tank,MATERIAL.rubber)}
    ]}
  ];
}

function drawGalleryFragment(mesh,tank,material) {
  const wreck = new Wreckage(randomFrom(54)), profile = ENEMY_TYPES.raider;
  const vehicle = enemyVehicleSpec("raider","katalog:odłamki",profile);
  wreck.burst({...tank,profile,vehicle},0,0);
  let chosen, best = -1;
  for (const part of wreck.parts) {
    let matches = 0;
    for (let i=9;i<part.vertices.length;i+=VERTEX_SIZE) {
      if (part.vertices[i]===material) matches++;
    }
    if (matches>best || (matches===best && material===MATERIAL.rubber && part.x>chosen.x)) {
      chosen=part;
      best=matches;
    }
  }
  chosen.age = .82;
  if (material===MATERIAL.fracture) {
    for (let i=9;i<chosen.vertices.length;i+=VERTEX_SIZE) {
      if (chosen.vertices[i]!==material) continue;
      const bearing = Math.atan2(chosen.vertices[i-3],chosen.vertices[i-1]);
      const turn = (.66-bearing)*.5;
      chosen.axes=bodyAxes([0,Math.sin(turn),0,Math.cos(turn)]);
      break;
    }
  }
  poseWreck(chosen,0);
  const {min} = chunkBounds([chosen.pose]);
  poseWreck(chosen,-min[1]);
  mesh.append(chosen.pose);
}

function galleryAsset(entry) {
  let mesh,y = 0;
  if (entry.capture) {
    const sample = entry.capture();
    if (!sample) throw new Error(`Brak geometrii modelu ${entry.name}`);
    mesh = new Mesh(sample.mesh.length);
    mesh.append(sample.mesh.vertices);
    y = sample.y;
  } else {
    mesh = new Mesh();
    entry.draw(mesh);
  }
  const {min,max,center} = chunkBounds([mesh.vertices]);
  const height = Math.max(.03,max[1]-y);
  const width = max[0]-min[0], length = max[2]-min[2];
  for (let i=0;i<mesh.length;i+=VERTEX_SIZE) {
    mesh.data[i] -= center[0];
    mesh.data[i+1] -= y;
    mesh.data[i+2] -= center[2];
  }
  const corners = [];
  for (const x of [-width*.5,width*.5]) for (const z of [-length*.5,length*.5]) {
    corners.push([x,-height*.48,z],[x,height*.52,z]);
  }
  return {mesh,height,width,length,corners};
}

function galleryFloor() {
  const mesh = new Mesh(4096), empty = new Float32Array();
  const pavement = colorScale(missions[0].wall,.77), y = -.012;
  const size = 128, tile = 16;
  for (let x=-size;x<size;x+=tile) for (let z=-size;z<size;z+=tile) {
    mesh.quad([x,y,z],[x,y,z+tile],[x+tile,y,z+tile],[x+tile,y,z],pavement,MATERIAL.pavement);
  }
  const floor = mesh.vertices;
  return {chunks:[{...chunkBounds([floor]),ground:[floor,floor,floor],props:empty,details:empty}],
    surface:{heightAt:() => y},lights:[],floods:[],ballisticSolids:[],markers:[]};
}

class ModelPreview {
  constructor(panel,prefix) {
    this.panel = panel;
    const element = name => get(prefix+"-"+name);
    this.canvas = element("canvas");
    this.status = element("status");
    this.light = element("light");
    this.effects = new Mesh(64);
    this.options(this.light,missions);
    this.light.addEventListener("change",() => {
      if (this.renderer) this.prepareLighting();
      this.requestRender();
    });
    element("out").addEventListener("click",() => this.dolly(.83));
    element("in").addEventListener("click",() => this.dolly(1.20));
    element("reset").addEventListener("click",() => this.resetView());
    this.resetView();
    this.bindOrbit();
    if (typeof ResizeObserver === "function") {
      new ResizeObserver(() => this.requestRender()).observe(this.canvas);
    } else {
      window.addEventListener("resize",() => this.requestRender());
    }
  }

  setAsset(asset,name,reset = true) {
    if (!this.renderer) {
      const gl = this.canvas.getContext("webgl",{alpha:true,antialias:true});
      this.renderer = gl ? new Renderer(this.canvas,gl) : new CanvasRenderer(this.canvas);
      this.floor = galleryFloor();
      this.prepareLighting();
    }
    this.asset = asset;
    this.canvas.setAttribute("aria-label",`Podgląd modelu 3D — ${name}`);
    this.showStatus("");
    if (reset) this.resetView();
    else this.requestRender();
  }

  options(select,items) {
    select.replaceChildren(...items.map(({name},index) => {
      const option = document.createElement("option");
      option.value = String(index);
      option.textContent = name;
      return option;
    }));
    select.selectedIndex = 0;
  }

  prepareLighting() {
    const index = this.light.selectedIndex;
    // A flat dry stage uses the selected mission's light, fog and sky.
    const mission = {...missions[index],hazard:null,lava:false,crossings:[],islands:[]};
    this.renderer.prepare(mission,index,this.floor);
  }

  showStatus(message) {
    this.status.textContent = message;
    this.status.hidden = !message;
  }

  resetView() {
    this.yaw = .66;
    this.pitch = .30;
    this.magnification = 1;
    this.requestRender();
  }

  rotate(dx,dy) {
    this.yaw = (this.yaw+dx)%TAU;
    this.pitch = clamp(this.pitch+dy,.055,1.41);
    this.requestRender();
  }

  dolly(factor) {
    this.magnification = clamp(this.magnification*factor,.64,2.4);
    this.requestRender();
  }

  bindOrbit() {
    const canvas = this.canvas;
    canvas.addEventListener("pointerdown",event => {
      if (this.drag || event.button!==0) return;
      this.drag = {id:event.pointerId,x:event.clientX,y:event.clientY};
      canvas.setPointerCapture(event.pointerId);
    });
    canvas.addEventListener("pointermove",event => {
      const {drag} = this;
      if (drag?.id!==event.pointerId) return;
      this.rotate((drag.x-event.clientX)*.010,(event.clientY-drag.y)*.009);
      drag.x = event.clientX;
      drag.y = event.clientY;
    });
    for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
      canvas.addEventListener(type,event => { if (this.drag?.id===event.pointerId) this.drag = null; });
    }
    canvas.addEventListener("wheel",event => {
      event.preventDefault();
      this.dolly(event.deltaY < 0 ? 1.10 : .91);
    },{passive:false});
    const arrows = {ArrowLeft:[-.14,0],ArrowRight:[.14,0],ArrowUp:[0,.12],ArrowDown:[0,-.12]};
    canvas.addEventListener("keydown",event => {
      if (arrows[event.key]) this.rotate(...arrows[event.key]);
      else if (event.key==="+" || event.key==="=") this.dolly(1.20);
      else if (event.key==="-") this.dolly(.83);
      else if (event.key==="Home") this.resetView();
      else return;
      event.preventDefault();
    });
  }

  requestRender() {
    if (this.frame || !this.asset || this.panel.hidden) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      if (!this.panel.hidden) this.render();
    });
  }

  render() {
    const {renderer,asset,pitch} = this;
    const yaw = this.yaw+Math.PI, aspect = this.canvas.clientWidth/this.canvas.clientHeight;
    if (!(aspect > 0)) return;
    const [x,z] = forward(yaw), cos = Math.cos(pitch), sin = Math.sin(pitch);
    renderer.front = [x*cos,-sin,z*cos];
    renderer.right = [z,0,-x];
    renderer.up = [x*sin,cos,z*sin];
    renderer.zoom = [1.54/Math.max(.5,aspect),1.54];
    let clearance = .55, fit = .55;
    for (const point of asset.corners) {
      const depth = dot(point,renderer.front);
      const across = Math.abs(dot(point,renderer.right))*renderer.zoom[0];
      const vertical = Math.abs(dot(point,renderer.up))*renderer.zoom[1];
      clearance = Math.max(clearance,.27-depth);
      fit = Math.max(fit,Math.max(across,vertical)/.86-depth);
    }
    const distance = Math.max(clearance,fit/this.magnification);
    renderer.eye = renderer.front.map((v,i) => (i===1 ? asset.height*.48 : 0)-v*distance);
    this.effects.clear();
    if (!renderer.hasShadows) {
      const {mission,sun,surface} = renderer;
      const color = missions[0].wall.map((v,i) => v*.77*(mission.ambient[i]+mission.sunlight[i]*sun[1]));
      drawShadow(this.effects,0,0,asset.width*.45,asset.length*.45,0,color,surface);
    }
    renderer.render(asset.mesh,this.effects,0,[],null);
  }
}

class ModelGallery extends ModelPreview {
  constructor(panel) {
    super(panel,"gallery");
    this.category = get("gallery-category");
    this.model = get("gallery-model");
    this.previous = get("gallery-prev");
    this.next = get("gallery-next");
    this.entries = galleryEntries();
    this.assets = new Map();
    this.revision = 0;
    this.options(this.category,this.entries);
    this.updateModels();
    this.category.addEventListener("change",() => this.updateModels());
    this.model.addEventListener("change",() => this.load());
    this.previous.addEventListener("click",() => this.step(-1));
    this.next.addEventListener("click",() => this.step(1));
  }

  get models() {
    return this.entries[this.category.selectedIndex].entries;
  }

  updateModels() {
    this.options(this.model,this.models);
    this.load();
  }

  step(offset) {
    this.model.selectedIndex = clamp(this.model.selectedIndex+offset,0,this.models.length-1);
    this.load();
  }

  async load() {
    const version = ++this.revision;
    const count = this.models.length, index = this.model.selectedIndex;
    this.previous.disabled = index===0;
    this.next.disabled = index===count-1;
    if (this.panel.hidden) return;
    const entry = this.models[index];
    try {
      if (!this.assets.has(entry) && entry.capture) {
        this.showStatus("Ładowanie modelu…");
        await new Promise(resolve => setTimeout(resolve,0));
        if (version!==this.revision || this.panel.hidden) return;
      }
      if (!this.assets.has(entry)) this.assets.set(entry,galleryAsset(entry));
      const asset = this.assets.get(entry);
      this.setAsset(asset,entry.name,this.asset !== asset);
    } catch (error) {
      console.error(error);
      this.showStatus("Nie udało się wyświetlić tego modelu.");
    }
  }

}

const launcherTabs = [get("campaign-tab"),get("gallery-tab"),get("generator-tab"),get("coop-tab"),get("editor-tab")];
const launcherPanels = [get("campaign-panel"),get("gallery-panel"),get("generator-panel"),get("coop-panel"),get("editor-panel")];
let modelGallery;

function selectLauncherTab(index) {
  launcherTabs.forEach((tab,i) => {
    const active = i===index;
    tab.setAttribute("aria-selected",String(active));
    tab.tabIndex = active ? 0 : -1;
    launcherPanels[i].hidden = !active;
  });
  if (index===1) {
    if (modelGallery) modelGallery.load();
    else modelGallery = new ModelGallery(launcherPanels[1]);
  } else if (index===2) {
    openVehicleGenerator(launcherPanels[2]);
  } else if (launcherPanels[index] === get("editor-panel")) {
    openMapEditor();
  }
}

launcherTabs.forEach((tab,index) => {
  tab.addEventListener("click",() => selectLauncherTab(index));
  tab.addEventListener("keydown",event => {
    const count = launcherTabs.length;
    const keys = {ArrowLeft:(index+count-1)%count,ArrowRight:(index+1)%count,Home:0,End:count-1};
    if (!(event.key in keys)) return;
    const next = keys[event.key];
    event.preventDefault();
    selectLauncherTab(next);
    launcherTabs[next].focus();
  });
});
