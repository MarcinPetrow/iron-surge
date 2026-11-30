"use strict";

class VehicleGenerator extends ModelPreview {
  constructor(panel) {
    super(panel,"generator");
    this.seed = get("generator-seed");
    this.profile = get("generator-profile");
    this.tracks = get("generator-tracks");
    this.equipment = get("generator-equipment");
    this.result = get("generator-result");
    this.profile.replaceChildren(...[["auto","Według seeda"],["classic","IS-09 · klasyczna"],
      ...Object.entries(vehicleProfiles).map(([id,{name}]) => [id,name])].map(([value,name]) => {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = name;
      return option;
    }));
    get("generator-form").addEventListener("submit",event => {
      event.preventDefault();
      this.generate();
    });
    get("generator-random").addEventListener("click",() => {
      const [value] = crypto.getRandomValues(new Uint32Array(1));
      this.seed.value = value.toString(36).toUpperCase().padStart(7,"0");
      this.generate();
    });
    for (const select of [this.profile,this.tracks,this.equipment]) select.addEventListener("change",() => this.generate());
    this.generate();
  }

  generate() {
    const spec = vehicleSpec(this.seed.value,this.tracks.value,this.equipment.value,this.profile.value || "auto");
    if (!spec) {
      this.showStatus("Wpisz seed od 1 do 80 znaków lub wylosuj nowy.");
      return;
    }
    try {
      const asset = galleryAsset({draw:mesh => drawGeneratedVehicle(mesh,spec)});
      const name = spec.concept?.name ?? spec.loadout.name;
      this.setAsset(asset,`${name} · ${spec.seed}`,!this.asset);
      this.seed.value = spec.seed;
      this.result.textContent = `${name} · ${spec.seed} · ${spec.loadout.equipment} · ${spec.tandem ? "4 gąsienice" : "2 gąsienice"}`;
    } catch (error) {
      console.error(error);
      this.showStatus("Nie udało się wyświetlić pojazdu.");
    }
  }
}

let vehicleGenerator;
function openVehicleGenerator(panel) {
  if (vehicleGenerator) vehicleGenerator.requestRender();
  else vehicleGenerator = new VehicleGenerator(panel);
}
