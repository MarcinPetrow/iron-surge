"use strict";

const CITY_START = [21.0122,52.2297];
const CITY_MAPLIBRE = "https://cdn.jsdelivr.net/npm/maplibre-gl@4.7.1/dist/maplibre-gl";
const CITY_SEARCH = "https://photon.komoot.io/api/";
let cityMapLibrary;

function cityLoadMapLibrary() {
  if (cityMapLibrary) return cityMapLibrary;
  const css = document.createElement("link");
  css.rel = "stylesheet";
  css.href = CITY_MAPLIBRE+".css";
  document.head.append(css);
  cityMapLibrary = new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = CITY_MAPLIBRE+".js";
    script.onload = () => resolve(window.maplibregl);
    script.onerror = () => {
      script.remove();
      css.remove();
      reject(new Error("Could not open the basemap."));
    };
    document.head.append(script);
  }).catch(error => {
    cityMapLibrary = null;
    throw error;
  });
  return cityMapLibrary;
}

function cityLocationFromText(text) {
  const clean = text.trim();
  const coordinates = clean.match(/^(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)$/);
  let latitude, longitude;
  if (coordinates) [,latitude,longitude] = coordinates;
  else if (/^https?:\/\//i.test(clean)) {
    const url = new URL(clean);
    const match = url.hash.match(/(?:^#|&)map=\d+(?:\.\d+)?\/(-?[\d.]+)\/(-?[\d.]+)/) ??
      url.href.match(/@(-?[\d.]+),(-?[\d.]+),/);
    if (match) [,latitude,longitude] = match;
    else {
      latitude = url.searchParams.get("mlat");
      longitude = url.searchParams.get("mlon");
    }
    if (latitude === null || latitude === undefined || longitude === null || longitude === undefined) {
      throw new Error("This link has no coordinates. Paste a map view link or enter a latitude and longitude.");
    }
  } else return null;
  const lat = Number(latitude), lon = Number(longitude);
  if (!mapNumber(lat,-85,85) || !mapNumber(lon,-180,180)) throw new Error("The coordinates are outside the map bounds.");
  return [lon,lat];
}

class CityMapEditor {
  constructor(editor) {
    this.editor = editor;
    this.dialog = get("city-dialog");
    this.query = get("city-query");
    this.results = get("city-results");
    this.status = get("city-status");
    this.importButton = get("city-generate");
    this.flatButton = get("city-flat");
    this.size = get("city-size");
    this.center = CITY_START;
    this.namedCenter = CITY_START;
    this.name = "Warsaw";
    this.geocodes = new Map();
    const form = get("city-search");
    this.controls = [this.query,form.querySelector("button"),this.results,this.size,
      get("city-use-center"),get("city-fit"),get("city-elevation")];
    form.addEventListener("submit",event => {
      event.preventDefault();
      this.search();
    });
    this.results.addEventListener("change",() => {
      const match = this.matches?.[Number(this.results.value)];
      if (match) this.place(match.center,match.name);
    });
    this.size.addEventListener("input",() => this.updateFrame());
    this.size.addEventListener("change",() => this.fit());
    get("city-fit").addEventListener("click",() => this.fit());
    get("city-use-center").addEventListener("click",() => {
      if (!this.basemap) return;
      const {lng,lat} = this.basemap.getCenter();
      this.place([cityWrapLongitude(lng),lat],"");
    });
    get("city-close").addEventListener("click",() => {
      if (this.request) this.cancelImport("Download canceled. Adjust the selection or try again.");
      else this.dialog.close();
    });
    this.dialog.addEventListener("close",() => {
      this.cancelImport("");
      this.lookup?.abort();
    });
    this.importButton.addEventListener("click",() => this.generate());
    this.flatButton.addEventListener("click",() => this.generate(true));
    this.updateFrame();
  }

  get radius() {
    return Math.max(100,Math.min(CITY_MAX_RADIUS,Math.round(Number(this.size.value)*500) || 500));
  }

  async open() {
    this.dialog.showModal();
    try {
      if (this.basemap) {
        this.basemap.resize();
        return;
      }
      const {Map:Basemap,Marker,NavigationControl} = await cityLoadMapLibrary();
      if (!this.dialog.open || this.basemap) return;
      this.basemap = new Basemap({
        container:get("city-basemap"),style:"https://tiles.openfreemap.org/styles/liberty",
        center:this.center,zoom:12,bearing:0,pitch:0,dragRotate:false,pitchWithRotate:false,
        touchPitch:false,attributionControl:true
      });
      this.basemap.touchZoomRotate.disableRotation();
      this.basemap.addControl(new NavigationControl({showCompass:false}),"top-right");
      const pin = document.createElement("div");
      pin.className = "city-frame-pin";
      pin.title = "Drag the selection center";
      this.marker = new Marker({element:pin,draggable:true}).setLngLat(this.center).addTo(this.basemap);
      this.marker.on("drag",() => {
        const {lng,lat} = this.marker.getLngLat();
        this.center = [cityWrapLongitude(lng),clamp(lat,-85,85)];
        if (this.name && Math.hypot(...cityCoordinates(this.namedCenter).project(this.center))>Math.max(800,this.radius)) {
          this.name = "";
        }
        this.updateFrame();
      });
      this.basemap.on("load",() => {
        this.basemap.addSource("iron-frame",{type:"geojson",data:this.frame()});
        this.basemap.addLayer({id:"iron-frame-area",type:"fill",source:"iron-frame",paint:{"fill-color":"#ff8b38","fill-opacity":.18}});
        this.basemap.addLayer({id:"iron-frame-border",type:"line",source:"iron-frame",paint:{"line-color":"#ee6214","line-width":3}});
        this.fit();
      });
    } catch (error) {
      this.status.textContent = error.message || "Basemap unavailable.";
    }
  }

  frame() {
    const {unproject} = cityCoordinates(this.center), r = this.radius;
    return {
      type:"Feature",properties:{},geometry:{type:"Polygon",coordinates:[
        [[-r,-r],[r,-r],[r,r],[-r,r],[-r,-r]].map(unproject)
      ]}
    };
  }

  updateFrame() {
    const kilometres = this.radius/500;
    get("city-size-output").textContent = kilometres+" × "+kilometres+" km";
    const [lon,lat] = this.center;
    get("city-location").textContent = [this.name,lat.toFixed(5)+"°, "+lon.toFixed(5)+"°"].filter(Boolean).join(" · ");
    this.basemap?.getSource("iron-frame")?.setData(this.frame());
    this.flatButton.hidden = this.prepared?.key !== this.selectionKey;
  }

  get selectionKey() {
    return JSON.stringify([this.center,this.radius]);
  }

  fit() {
    if (!this.basemap) return;
    const {unproject} = cityCoordinates(this.center), r = this.radius;
    this.basemap.fitBounds([unproject([-r,r]),unproject([r,-r])],{padding:42,duration:0,maxZoom:17});
  }

  place(center,name) {
    this.center = center;
    this.namedCenter = center;
    this.name = name;
    this.marker?.setLngLat(center);
    this.updateFrame();
    this.fit();
  }

  async search() {
    if (this.request) return;
    const text = this.query.value.trim();
    if (!text) return;
    this.lookup?.abort();
    const lookup = new AbortController();
    this.lookup = lookup;
    this.results.hidden = true;
    try {
      const coordinates = cityLocationFromText(text);
      if (coordinates) {
        this.place(coordinates,"");
        this.status.textContent = "Centered the selection on the coordinates.";
        return;
      }
      if (text.length<3) throw new Error("Enter at least three characters of a place name.");
      this.status.textContent = "Searching for places…";
      const key = text.toLocaleLowerCase("en");
      let matches = this.geocodes.get(key);
      if (!matches) {
        const url = new URL(CITY_SEARCH);
        url.search = new URLSearchParams({q:text,limit:"7"});
        for (const type of ["city","district","locality"]) url.searchParams.append("layer",type);
        const response = await fetch(url,{signal:lookup.signal});
        if (!response.ok) throw new Error("Search is temporarily unavailable. Move the selection or paste coordinates.");
        matches = (await response.json()).features.flatMap(({properties,geometry}) => {
          const [lon,lat] = geometry.coordinates;
          return mapNumber(lon,-180,180) && mapNumber(lat,-85,85) ?
            [{center:[lon,lat],name:[...new Set([properties.name,properties.city,properties.state,properties.country].filter(Boolean))].join(", ")}] : [];
        });
        lookup.signal.throwIfAborted();
        this.geocodes.set(key,matches);
      }
      if (!matches.length) throw new Error("No places found.");
      this.matches = matches;
      this.results.replaceChildren(...matches.map((item,index) => mapOption(index,item.name)));
      this.results.hidden = matches.length<2;
      this.place(matches[0].center,matches[0].name);
      this.status.textContent = "";
    } catch (error) {
      if (!lookup.signal.aborted) this.status.textContent = error instanceof TypeError ?
        "Could not reach the search service. Move the selection or paste coordinates." : error.message;
    }
  }

  setBusy(busy) {
    this.dialog.toggleAttribute("data-loading",busy);
    this.importButton.disabled = this.flatButton.disabled = busy;
    for (const control of this.controls) control.disabled = busy;
    this.marker?.setDraggable(!busy);
    get("city-close").textContent = busy ? "Cancel download" : "Close";
    get("city-progress-panel").hidden = !busy;
  }

  cancelImport(message) {
    if (!this.request) return;
    this.request.abort();
    this.request = null;
    this.setBusy(false);
    this.status.textContent = message;
  }

  async generate(useFlat = false) {
    if (this.request) return;
    const {center,radius,name,selectionKey} = this;
    const requestedElevation = !useFlat && get("city-elevation").checked;
    if (Math.abs(center[1])+radius/(CITY_EARTH*CITY_RAD)>85.05) {
      this.status.textContent = "Move the selection within the basemap limits of 85°S to 85°N.";
      return;
    }
    const request = new AbortController();
    this.request = request;
    this.lookup?.abort();
    this.setBusy(true);
    const bar = get("city-progress"), detail = get("city-progress-detail");
    bar.removeAttribute("value");
    detail.textContent = "Connecting to map data sources…";
    this.status.textContent = "";
    const layers = new Map(["Streets and bridges","Rivers and water bodies","Buildings",
      ...(requestedElevation ? ["Elevation"] : [])].map(label => [label,[0,null]]));
    const report = (layer,done,total) => {
      if (this.request !== request) return;
      layers.set(layer,[done,total]);
      bar.max = layers.size;
      bar.value = [...layers.values()].reduce((sum,[loaded,count]) => sum+(count === null ? 0 : count ? loaded/count : 1),0);
      detail.textContent = [...layers].map(([label,[loaded,count]]) => count === null ? label+" — connecting" :
        `${label} ${loaded}/${count}`).join(" · ");
    };
    const timeout = setTimeout(() => {
      if (this.request === request) this.cancelImport("The data source timed out after 90 seconds. Try again or select a smaller area.");
    },90000);
    try {
      const prepared = !requestedElevation && this.prepared?.key === selectionKey ? this.prepared :
        await cityLoadLayer(center,radius,requestedElevation,request.signal,report);
      request.signal.throwIfAborted();
      const {city,limited} = prepared;
      if (requestedElevation && !city.elevation) {
        this.prepared = {key:selectionKey,city,limited};
        this.flatButton.hidden = false;
        this.status.textContent = "Elevation data is unavailable. Try again or use the downloaded data with flat terrain.";
        return;
      }
      this.prepared = null;
      this.flatButton.hidden = true;
      bar.value = bar.max;
      detail.textContent = "Preparing 3D terrain and finding a playable mission layout…";
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      request.signal.throwIfAborted();
      const map = cityMapDefinition(city,radius,name || `${center[1].toFixed(4)}°, ${center[0].toFixed(4)}°`);
      const messages = [`${radius/500} × ${radius/500} km · buildings: ${city.buildings.length.toLocaleString("en")} · ${city.elevation ? "elevated terrain" : "flat terrain"}.`];
      if (limited.length) messages.push("Some layers were simplified to cover the selected area.");
      if (!city.roads.length && !city.bridges.length && !city.buildings.length) messages.push("The source returned no streets or buildings.");
      if (!map.objects.length) messages.push("Add a spawn point, a target, and an extraction point. The generator could not find a playable layout.");
      if (new Blob([JSON.stringify(map)]).size>CITY_MAX_BYTES) throw new Error("The selection exceeds the map file size limit. Select a smaller area.");
      if (!this.editor.commit(map,[])) throw new Error("The generated map did not pass validation.");
      get("city-summary").textContent = messages.join(" ");
      get("map-template").value = "empty";
      this.dialog.close();
    } catch (error) {
      if (!request.signal.aborted) {
        console.error(error);
        this.status.textContent = error instanceof TypeError ?
          "Could not download map data. Check your connection and try again." : error.message;
      }
    } finally {
      clearTimeout(timeout);
      if (this.request === request) {
        request.abort();
        this.request = null;
        this.setBusy(false);
      }
    }
  }
}

function openCityMap(editor) {
  editor.cityMapEditor ??= new CityMapEditor(editor);
  editor.cityMapEditor.open();
}
