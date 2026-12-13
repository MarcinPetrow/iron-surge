"use strict";

const MAP_COLORS = {
  start:"#8aeaff", exit:"#86f7ae", target:"#ffbb69", enemy:"#f78177", supply:"#a3cf9a",
  road:"#555f6a", crossing:"#b6bfc7", island:"#526b54", relief:"#9b8e63", terrain:"#91ac72",
  scenery:"#ab8999", decal:"#e0b351", light:"#fbe693", probe:"#9ccaff", sector:"#aeb5bf"
};
const MAP_SCENERY_NAMES = {crane:"Crane",basalt:"Basalt Formation",gantry:"Gantry",dam:"Dam",hangar:"Hangar"};
const mapSceneryName = model => INDUSTRIAL_PREFABS[model]?.name ?? MAP_SCENERY_NAMES[model] ?? BREAKABLES[model]?.[0] ?? model;

const MAP_EDITOR_LAYERS = {
  heights:["relief","terrain"],
  roads:["road"],
  hazards:["crossing","island"],
  scenery:["scenery","decal","light","probe"],
  mission:["sector","start","exit","target","enemy","supply"]
};
function mapEditorLayer(kind) {
  return Object.keys(MAP_EDITOR_LAYERS).find(layer => MAP_EDITOR_LAYERS[layer].includes(kind));
}

function mapEditorCanRotate(object) {
  if (object.kind === "scenery" && Object.hasOwn(INDUSTRIAL_PREFABS,object.model)) return true;
  return object.width !== object.depth && (["road","island","relief","terrain","decal","probe"].includes(object.kind) ||
    object.kind === "scenery" && object.model === "container");
}

function mapEditorMoveDelta(objects,radius,dx,dz) {
  const limits = {left:-Infinity,right:Infinity,south:-Infinity,north:Infinity};
  for (const {kind,x,z} of objects) {
    const edge = mapObjectLimit(radius,kind);
    limits.left = Math.max(limits.left,-edge-x);
    limits.right = Math.min(limits.right,edge-x);
    limits.south = Math.max(limits.south,-edge-z);
    limits.north = Math.min(limits.north,edge-z);
  }
  return {x:clamp(dx,limits.left,limits.right),z:clamp(dz,limits.south,limits.north)};
}

const mapFieldNumber = field => field.value === "" ? NaN : Number(field.value);

function mapOption(value,label) {
  const option = document.createElement("option");
  option.value = value;
  option.textContent = label;
  return option;
}

function mapDraftFromCampaign(index) {
  return {...campaignMapDefinition(index),mapId:`map-${mapObjectId()}`};
}

function openMapDraftDatabase() {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open("iron-surge-map-editor",1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function readMapDraft(database) {
  return new Promise((resolve,reject) => {
    const request = database.transaction("drafts").objectStore("drafts").get("current");
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function saveMapDraft(database,draft) {
  return new Promise((resolve,reject) => {
    const transaction = database.transaction("drafts","readwrite");
    transaction.objectStore("drafts").put(draft,"current");
    transaction.oncomplete = resolve;
    transaction.onabort = () => reject(transaction.error);
    transaction.onerror = () => reject(transaction.error);
  });
}

class MapEditor {
  constructor() {
    this.map = mapDraftFromCampaign(0);
    this.history = [];
    this.selection = new Set();
    this.layers = new Set(Object.keys(MAP_EDITOR_LAYERS));
    this.revision = 0;
    this.preview = new MapPreview(this);
    get("map-template").replaceChildren(mapOption("empty","Blank map"),...missions.map((mission,i) => mapOption(i,mission.name)));
    get("map-template").value = "0";
    get("map-kind").replaceChildren(...Object.entries(MAP_KINDS).map(([kind,title]) => mapOption(kind,title)));
    const sceneryGroup = (label,models) => {
      const group = document.createElement("optgroup");
      group.label = label;
      group.append(...models.map(model => mapOption(model,mapSceneryName(model))));
      return group;
    };
    get("map-scenery-model").replaceChildren(
      sceneryGroup("Existing scenery",MAP_SCENERY.filter(model => !Object.hasOwn(INDUSTRIAL_PREFABS,model))),
      sceneryGroup("Industrial prefabs",Object.keys(INDUSTRIAL_PREFABS)));
    get("map-scenery-model").value = "container";
    get("map-kind").addEventListener("change",() => { get("map-scenery-choice").hidden = get("map-kind").value !== "scenery"; });
    for (const [field,options] of [["biome",vegetationBiomes],["weather",MAP_WEATHER_PRESETS]]) {
      get("map-"+field).replaceChildren(mapOption("","Use map profile"),
        ...Object.entries(options).map(([id,{label}]) => mapOption(id,label)));
      get("map-"+field).addEventListener("change",event => {
        const map = {...this.map};
        const value = event.target.value;
        if (value) map[field] = field === "weather" ? {profile:value} : value;
        else delete map[field];
        this.commit(map);
      });
    }
    for (const name of Object.keys(MAP_WEATHER_RANGES)) {
      get("map-weather-"+name).addEventListener("change",event => this.commit({...this.map,
        weather:{...this.map.weather,[name]:mapFieldNumber(event.target)}}));
    }
    for (const [id,action] of [
      ["map-new",() => this.loadTemplate()],["map-undo",() => this.undo()],["map-add",() => this.add()],
      ["map-city",() => openCityMap(this)],
      ["map-place",() => this.preview.startPlacement(get("map-kind").value || "start")],
      ["map-analyze",() => this.analyze()],
      ["map-remove",() => this.remove()],["map-rotate",() => this.rotate()],["map-export",() => this.export()],["map-test",() => this.test()],
      ["map-import",() => get("map-file").click()]
    ]) get(id).addEventListener("click",action);
    get("map-file").addEventListener("change",event => {
      const file = event.target.files[0];
      if (file) this.import(file);
      event.target.value = "";
    });
    for (const [field,id] of [["title","map-title"],["seed","map-seed"],["radius","map-radius"],["profile","map-profile"]]) {
      get(id).addEventListener("change",event => this.commit({...this.map,[field]:field === "title" ? event.target.value.trim() : mapFieldNumber(event.target)}));
    }
    const changeLighting = () => {
      const profile = get("map-lighting").value;
      const exposure = mapFieldNumber(get("map-exposure"));
      this.setLighting({profile,exposure,panorama:this.map.lighting?.panorama});
    };
    get("map-lighting").addEventListener("change",changeLighting);
    get("map-exposure").addEventListener("change",changeLighting);
    get("map-hdr-file").addEventListener("change",event => {
      const file = event.target.files[0];
      if (file) this.importPanorama(file,mapFieldNumber(get("map-hdr-exposure")));
      event.target.value = "";
    });
    get("map-hdr-remove").addEventListener("click",() => {
      this.panoramaRequest = null;
      const {profile,exposure} = this.map.lighting ?? {};
      this.setLighting({profile,exposure});
    });
    get("map-hazard").addEventListener("change",event => {
      const type = event.target.value;
      const hazard = type ? {...this.map.hazard,south:this.map.hazard?.south ?? -15,north:this.map.hazard?.north ?? 15,type} : null;
      this.commit({...this.map,hazard});
    });
    for (const edge of ["south","north"]) {
      get("map-hazard-"+edge).addEventListener("change",event => {
        if (this.map.hazard) this.commit({...this.map,hazard:{...this.map.hazard,[edge]:mapFieldNumber(event.target)}});
      });
    }
    get("map-objects").addEventListener("change",event => {
      this.setSelection([...event.target.selectedOptions].map(option => option.value));
    });
    for (const layer of Object.keys(MAP_EDITOR_LAYERS)) {
      get("map-layer-"+layer).addEventListener("change",event => this.setLayer(layer,event.target.checked));
    }
    this.render();
    this.database = openMapDraftDatabase();
    this.database.then(readMapDraft).then(draft => {
      if (this.revision) return;
      if (draft && !validateMapDefinition(draft).length) {
        this.map = normalizeMapOrientation(draft);
        get("map-template").value = draft.template ?? "empty";
        this.render();
        if (this.map === draft) this.status("Restored the saved draft.");
        else this.persist();
      } else if (draft) this.status("The saved draft uses an unsupported format.");
    }).catch(() => this.status("Local storage is unavailable. You can export the map file."));
  }

  status(message) {
    get("map-status").textContent = message;
  }

  setIssues(issues,list = "map-issues") {
    get(list).replaceChildren(...issues.map(({message,id,point}) => {
      const item = document.createElement("li");
      if (point || id && this.map.objects.some(object => object.id === id)) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "quiet";
        button.textContent = message;
        button.addEventListener("click",() => {
          if (id) this.revealObject(id);
          if (point) this.preview.focusWarning(point);
          else this.preview.focusSelected();
        });
        item.append(button);
      } else item.textContent = message;
      return item;
    }));
  }

  analyze() {
    const {map} = this;
    const issues = mapTestIssues(map);
    this.setIssues(issues);
    this.setIssues([],"map-warnings");
    const status = get("map-analysis-status"), button = get("map-analyze");
    if (issues.length) {
      status.textContent = "Complete the map before checking routes.";
      return;
    }
    button.disabled = true;
    status.textContent = "Checking routes…";
    let analysis;
    const advance = () => {
      if (this.map !== map) {
        button.disabled = false;
        return;
      }
      try {
        if (!analysis) {
          let simulation = this.preview.simulation;
          if (!simulation || this.preview.needsTerrain()) {
            const mission = missionFromMapDefinition(map);
            simulation = new MissionSimulation(map.profile,{mission});
            simulation.setTerrain(makeTerrain(mission,map.profile,new Map()));
          }
          analysis = analyzeMapPassage(map,simulation);
        }
        const {done,value} = analysis.next();
        if (!done) {
          requestAnimationFrame(advance);
          return;
        }
        const {issues,warnings,modes} = value;
        this.setIssues(issues);
        this.setIssues(warnings,"map-warnings");
        status.textContent = issues.length ? "Fix the spawn point first." : modes.map(({name,targets,total,exit}) =>
          `${name}: targets ${targets}/${total}, extraction ${exit ? "reachable" : "no route found"}`).join(" · ");
      } catch (error) {
        console.error(error);
        status.textContent = "Could not analyze routes.";
      }
      button.disabled = false;
    };
    requestAnimationFrame(() => requestAnimationFrame(advance));
  }

  persist() {
    const revision = ++this.revision;
    const map = this.map;
    this.status("Saving draft…");
    this.database.then(database => saveMapDraft(database,map)).then(() => {
      if (revision === this.revision) this.status("Draft saved in this browser.");
    },() => {
      if (revision === this.revision) this.status("Local storage is unavailable. You can export the map file.");
    });
  }

  commit(map,selection = this.selection) {
    const issues = validateMapDefinition(map);
    if (issues.length) {
      this.render();
      this.setIssues(issues);
      return false;
    }
    this.history.push({map:this.map,selection:this.selection});
    if (this.history.length > 50) this.history.shift();
    this.map = normalizeMapOrientation(map);
    this.selection = new Set(selection);
    this.render();
    this.persist();
    return true;
  }

  undo() {
    if (!this.history.length) return;
    ({map:this.map,selection:this.selection} = this.history.pop());
    get("map-template").value = this.map.template ?? "empty";
    this.render();
    this.persist();
  }

  loadTemplate() {
    const index = get("map-template").value;
    this.commit(index === "empty" ? emptyMapDefinition() : mapDraftFromCampaign(Number(index)),[]);
  }

  renameObject(object) {
    const value = object.kind === "sector" ? object.title :
      object.kind === "enemy" ? ENEMY_TYPES[object.model].name :
      object.kind === "scenery" ? mapSceneryName(object.model) :
      object.kind === "terrain" ? terrainPaintProfiles[object.model].label :
      object.kind === "decal" ? terrainDecalStyles[object.model].label : "";
    return value ? `${MAP_KINDS[object.kind]} · ${value}` : MAP_KINDS[object.kind];
  }

  add(position,kind = get("map-kind").value || "start") {
    const {map} = this;
    const z = kind === "start" ? -Math.round(map.radius*.6) :
      kind === "exit" ? Math.round(map.radius*.6) : kind === "target" ? Math.round(map.radius*.28) : 0;
    const object = {id:mapObjectId(),kind,x:0,z};
    if (MAP_RECTANGLES.has(kind)) Object.assign(object,{width:kind === "relief" ? 45 : 14,depth:kind === "relief" ? 45 : 14});
    if (kind === "road") object.depth = 70;
    if (kind === "crossing" && map.hazard) {
      object.z = (map.hazard.south+map.hazard.north)*.5;
      object.depth = map.hazard.north-map.hazard.south;
    }
    if (position) Object.assign(object,position);
    if (kind === "relief") object.height = 8;
    if (kind === "terrain") {
      const size = map.city ? Math.max(42,Math.round(map.radius*.024)) : 42;
      Object.assign(object,{width:size,depth:size,model:"grass",strength:.85,blend:.55});
    }
    if (kind === "decal") Object.assign(object,{width:5,depth:3,model:"warning"});
    if (kind === "scenery") {
      const model = get("map-scenery-model").value;
      const preset = INDUSTRIAL_PREFABS[model];
      if (preset) Object.assign(object,{width:preset.width,height:preset.height,depth:preset.depth});
      else object.height = 5;
      object.model = model;
    }
    if (kind === "light") Object.assign(object,{height:3,tone:"neutral",strength:1.5});
    if (kind === "probe") Object.assign(object,{width:24,depth:24,height:8});
    if (kind === "enemy") object.model = "scout";
    if (kind === "target") Object.assign(object,{model:map.profile,core:false});
    if (kind === "sector") Object.assign(object,{title:"New Sector",radius:35});
    this.setLayer(mapEditorLayer(kind),true,false);
    return this.commit({...map,objects:[...map.objects,object]},[object.id]);
  }

  get selected() {
    return [...this.selection].at(-1) ?? null;
  }

  get selectedObjects() {
    return this.map.objects.filter(object => this.selection.has(object.id));
  }

  visibleObjects() {
    return this.map.objects.filter(object => this.layers.has(mapEditorLayer(object.kind)));
  }

  setLayer(layer,visible,refresh = true) {
    if (visible) this.layers.add(layer);
    else this.layers.delete(layer);
    get("map-layer-"+layer).checked = visible;
    if (refresh) {
      this.renderObjectList();
      this.preview.cancelEditing();
    }
  }

  revealObject(id) {
    const object = this.map.objects.find(entry => entry.id === id);
    if (!object) return;
    this.setLayer(mapEditorLayer(object.kind),true);
    this.select(id);
  }

  remove() {
    if (this.selection.size) {
      this.commit({...this.map,objects:this.map.objects.filter(object => !this.selection.has(object.id))},[]);
    }
  }

  rotate() {
    const objects = this.selectedObjects;
    if (objects.length !== 1 || !mapEditorCanRotate(objects[0])) return;
    const {id,kind,model,width,depth,rotation = 0} = objects[0];
    const fields = {width:depth,depth:width};
    if (kind === "scenery" && Object.hasOwn(INDUSTRIAL_PREFABS,model)) fields.rotation = (rotation+1)%4;
    this.changeObject(id,fields);
  }

  select(id,extend = false) {
    const selection = new Set(extend ? this.selection : []);
    if (extend && selection.has(id)) selection.delete(id);
    else if (id) selection.add(id);
    this.setSelection(selection);
  }

  setSelection(ids) {
    this.selection = new Set(ids);
    this.renderSelection();
    this.preview.paintOverlay();
  }

  renderObjectList() {
    get("map-objects").replaceChildren(...this.visibleObjects().map(object => mapOption(object.id,this.renameObject(object))));
    this.renderSelection();
  }

  renderSelection() {
    const list = get("map-objects");
    const visible = new Set([...list.children].map(option => option.value));
    this.selection = new Set([...this.selection].filter(id => visible.has(id)));
    for (const option of list.children) option.selected = this.selection.has(option.value);
    this.renderProperties();
    if (this.preview) get("map-preview-focus").disabled = !this.selection.size;
  }

  changeObject(id,fields) {
    const objects = this.map.objects.map(object => {
      if (object.id !== id) return object;
      if (object.kind === "scenery" && fields.model !== undefined && fields.model !== object.model) {
        const {rotation,variant,material,...base} = object;
        const prefab = INDUSTRIAL_PREFABS[fields.model];
        if (prefab) {
          const {width,height,depth} = prefab;
          return {...base,...fields,width,height,depth};
        }
        return {...base,...fields};
      }
      return {...object,...fields};
    });
    this.commit({...this.map,objects});
  }

  renderProperties() {
    const objects = this.selectedObjects;
    const remove = get("map-remove");
    remove.hidden = !objects.length;
    remove.textContent = objects.length > 1 ? `Remove selected objects (${objects.length})` : "Remove selected object";
    const object = objects.length === 1 ? objects[0] : null;
    get("map-rotate").hidden = !object || !mapEditorCanRotate(object);
    const container = get("map-properties");
    container.replaceChildren();
    if (!object) {
      if (objects.length > 1) {
        const summary = document.createElement("p");
        summary.className = "preview-help";
        summary.textContent = `Selected ${objects.length} objects.`;
        container.append(summary);
      }
      return;
    }
    const field = (key,title,type,choices,current = object[key]) => {
      const label = document.createElement("label");
      label.textContent = title;
      const input = document.createElement(choices ? "select" : "input");
      if (choices) input.replaceChildren(...choices.map(([value,name]) => mapOption(value,name)));
      else {
        input.type = type;
        if (type === "number") input.step = "any";
      }
      if (type === "checkbox") input.checked = current;
      else input.value = current;
      input.addEventListener("change",() => {
        const value = type === "checkbox" ? input.checked : type === "number" ? mapFieldNumber(input) : input.value;
        this.changeObject(object.id,{[key]:value});
      });
      label.append(input);
      container.append(label);
    };
    for (const [key,label] of [["x","X (m)"],["z","Z (m)"],["width","Width (m)"],["depth","Depth (m)"],
      ["height","Height (m)"],["radius","Radius (m)"]]) {
      if (Object.hasOwn(object,key)) field(key,label,"number");
    }
    if (object.kind === "scenery") {
      field("model","Model","text",MAP_SCENERY.map(model => [model,mapSceneryName(model)]));
      if (Object.hasOwn(INDUSTRIAL_PREFABS,object.model)) {
        field("variant","Finish","text",Object.entries(INDUSTRIAL_VARIANTS),object.variant ?? "auto");
        field("material","Cladding","text",Object.entries(INDUSTRIAL_CLADDING).map(([id,{label}]) => [id,label]),object.material ?? "default");
      }
    }
    if (object.kind === "terrain") {
      field("model","Surface","text",Object.entries(terrainPaintProfiles).map(([id,{label}]) => [id,label]));
      field("strength","Paint strength (0.1–1)","number");
      field("blend","Edge blend (0.05–1)","number");
    }
    if (object.kind === "decal") {
      field("model","Marking","text",Object.entries(terrainDecalStyles).map(([id,{label}]) => [id,label]));
    }
    if (object.kind === "enemy") field("model","Enemy profile","text",Object.entries(ENEMY_TYPES).map(([key,{name}]) => [key,name]));
    if (object.kind === "target") {
      field("model","Target model","number",[[0,"Relay"],[1,"Generator"],[2,"Power Unit"],[3,"Industrial Relay"]]);
      field("core","Core","checkbox");
    }
    if (object.kind === "light") {
      field("tone","Color","text",Object.entries(MAP_LIGHT_TONES).map(([key,{name}]) => [key,name]));
      field("strength","Intensity","number");
    }
    if (object.kind === "sector") field("title","Sector name","text");
  }

  render() {
    const {map} = this;
    if (!this.preview.definition || Boolean(this.preview.definition.city) !== Boolean(map.city)) {
      get("map-profile").replaceChildren(...MAP_PROFILES.map((title,i) => mapOption(i,map.city && i===0 ? "City · Day" : title)));
    }
    for (const [field,id] of [["title","map-title"],["seed","map-seed"],["radius","map-radius"],["profile","map-profile"]]) {
      get(id).value = map[field];
    }
    get("map-lighting").value = map.lighting?.profile ?? "default";
    get("map-exposure").value = map.lighting?.exposure ?? 0;
    get("map-biome").value = map.biome ?? "";
    get("map-weather").value = map.weather?.profile ?? "";
    get("map-weather-fields").hidden = !map.weather;
    for (const name of Object.keys(MAP_WEATHER_RANGES)) {
      get("map-weather-"+name).value = map.weather?.[name] ?? MAP_WEATHER_PRESETS[map.weather?.profile ?? "clear"][name];
    }
    const panorama = map.lighting?.panorama;
    const hdrLabel = get("map-hdr-label");
    hdrLabel.hidden = !panorama;
    hdrLabel.textContent = panorama ? `${panorama.name} · ${panorama.width} × ${panorama.height} · ${panorama.exposure} EV` : "";
    get("map-hdr-remove").hidden = !panorama;
    const hazard = map.hazard;
    get("map-radius").disabled = !!map.city;
    get("map-hazard").disabled = !!map.city;
    get("city-attribution").hidden = !map.city;
    get("city-elevation-credit").hidden = !map.city?.elevation;
    if (this.preview.definition?.city !== map.city) get("city-summary").textContent = "";
    get("map-hazard").value = hazard?.type ?? "";
    get("map-hazard-range").hidden = !hazard;
    get("map-hazard-south").value = hazard?.south ?? "";
    get("map-hazard-north").value = hazard?.north ?? "";
    get("map-undo").disabled = !this.history.length;
    this.renderObjectList();
    if (this.preview.definition !== map) {
      this.setIssues([],"map-warnings");
      get("map-analysis-status").textContent = "";
    }
    this.setIssues(mapTestIssues(map));
    this.preview.setDefinition(map);
  }

  moveObjects(objects,delta) {
    const moved = new Set(objects.map(object => object.id));
    this.commit({...this.map,objects:this.map.objects.map(object => moved.has(object.id) ?
      {...object,x:object.x+delta.x,z:object.z+delta.z} : object)});
  }

  setLighting({profile = "default",exposure = 0,panorama} = {}) {
    const map = {...this.map};
    if (profile === "default" && exposure === 0 && !panorama) delete map.lighting;
    else map.lighting = {profile,exposure,...(panorama ? {panorama} : {})};
    if (map.city && panorama && panorama !== this.map.lighting?.panorama &&
        new Blob([JSON.stringify(map)+"\n"]).size > CITY_MAX_BYTES) {
      this.status("The city map with the HDR panorama exceeds 16 MB.");
      return false;
    }
    return this.commit(map);
  }

  async importPanorama(file,exposure) {
    const request = {};
    this.panoramaRequest = request;
    const mapId = this.map.mapId;
    this.status("Loading HDR panorama…");
    try {
      if (file.size > HDR_MAX_BYTES) throw new Error("The HDR file exceeds 40 MiB.");
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (this.panoramaRequest !== request || this.map.mapId !== mapId) return;
      const panorama = packMapPanorama(importHdrEnvironment(bytes,exposure),file.name);
      const {profile,exposure:mapExposure} = this.map.lighting ?? {};
      this.setLighting({profile,exposure:mapExposure,panorama});
    } catch (error) {
      if (this.panoramaRequest === request && this.map.mapId === mapId) this.status(error.message);
    }
  }

  async import(file) {
    try {
      if (file.size > CITY_MAX_BYTES) throw new Error("The map file exceeds 16 MB.");
      const map = readMapDefinition(await file.text());
      if (!map.city && file.size > MAP_MAX_BYTES) throw new Error("The standard map exceeds 256 KB.");
      if (this.commit(map,[])) get("map-template").value = map.template ?? "empty";
    } catch (error) {
      this.status(error.message);
    }
  }

  export() {
    const blob = new Blob([JSON.stringify(this.map,null,this.map.city ? 0 : 2)+"\n"],{type:"application/json"});
    const url = URL.createObjectURL(blob);
    const download = document.createElement("a");
    download.href = url;
    download.download = this.map.mapId+".ironmap.json";
    download.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
  }

  test() {
    this.setIssues(startMapTest(this.map));
  }
}

let mapEditor;
function openMapEditor() {
  mapEditor ??= new MapEditor();
  mapEditor.preview?.requestRender();
}
