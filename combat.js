"use strict";

const WEAPONS = [
  {name:"Działo", info:"Szybkie pociski kinetyczne · nielimitowane", effect:"shot",
    color:[1,.75,.34], speed:64, range:144, damage:32, reload:.28, cost:0},
  {name:"Impuls", info:"Silny pocisk jonowy · dodatkowe obrażenia celów misji", effect:"pulse",
    color:[.28,.92,1], speed:89, range:186, damage:83, reload:.80, cost:1, structure:1.12},
  {name:"Granatnik", info:"Jeden ciężki pocisk lecący łukiem · wybuch do 5 m", effect:"grenade",
    color:[1,.48,.21], speed:35, range:87, damage:78, reload:.91, cost:1, gravity:17.6, splash:5},
  {name:"Promień", info:"Natychmiastowa wiązka · przebija pojazdy, zatrzymuje się na osłonach", effect:"rail",
    color:[.96,.36,1], range:150, damage:72, reload:1.03, cost:1, pierce:4},
  {name:"Plazma", info:"Wolna kula plazmy · obrażenia obszarowe do 6 m", effect:"plasma",
    color:[.49,1,.25], speed:30, range:102, damage:66, reload:.94, cost:1, splash:6},
  {name:"Krio", info:"Odłamek kriogeniczny · na krótko spowalnia trafiony pojazd", effect:"cryo",
    color:[.47,.72,1], speed:56, range:112, damage:42, reload:.63, cost:1, chill:3.8}
];

const ENEMY_TYPES = {
  scout: {name:"Zwiadowca", weapon:0, hp:41, damage:7, reload:1.85, speed:10, range:34, spacing:14,
    tactic:"orbit", paint:[.35,.29,.25], model:"sensor"},
  gunner: {name:"Strzelec", weapon:0, hp:64, damage:10, reload:1.45, speed:6.5, range:42, spacing:23,
    tactic:"orbit", paint:[.35,.26,.28], model:"shield"},
  raider: {name:"Szarżownik", weapon:2, hp:53, damage:13, reload:2.1, speed:11, range:23, spacing:8,
    tactic:"rush", paint:[.49,.25,.19], model:"twin"},
  guard: {name:"Bastion", weapon:2, hp:112, damage:17, reload:2.5, speed:3.2, range:27, spacing:13,
    tactic:"hold", paint:[.39,.26,.20], model:"shield"},
  ion: {name:"Jonowiec", weapon:1, hp:77, damage:15, reload:2.75, speed:5.5, range:52, spacing:31,
    tactic:"hold", paint:[.24,.33,.43], model:"coil"},
  sniper: {name:"Widmo", weapon:3, hp:48, damage:17, reload:3.45, speed:5.8, range:63, spacing:50,
    tactic:"hold", windup:.88, paint:[.33,.24,.43], model:"sensor"},
  mortar: {name:"Żużel", weapon:4, hp:72, damage:15, reload:3.15, speed:4.5, range:53, spacing:39,
    tactic:"hold", paint:[.30,.39,.24], model:"pods"},
  skimmer: {name:"Ślizgacz", weapon:4, hp:50, damage:10, reload:2.45, speed:10, range:39, spacing:22,
    tactic:"orbit", hover:true, paint:[.21,.40,.30], model:"pods"},
  frost: {name:"Szron", weapon:5, hp:64, damage:8, reload:2.35, speed:8.5, range:38, spacing:21,
    tactic:"orbit", hover:true, paint:[.26,.34,.51], model:"coil"},
  sentry: {name:"Wartownik", weapon:3, hp:130, damage:20, reload:4.25, speed:0, range:56, spacing:0,
    tactic:"hold", windup:1.15, paint:[.42,.28,.39], model:"twin"}
};

function aimElevation(vertical,horizontal,weapon,muzzleLength = GUN_LENGTH) {
  if (!weapon.gravity) return Math.atan2(vertical,horizontal);
  const travel = Math.min(weapon.range,Math.max(0,horizontal-muzzleLength));
  const duration = travel/weapon.speed;
  const lift = weapon.gravity*duration*duration*.5;
  return Math.atan2(vertical+lift,Math.max(.1,horizontal));
}

function drawProjectile(mesh, shot, time) {
  const {x,y,z,bearing,color,weapon} = shot;
  const tip = [x,y,z];
  const tail = length => tip.map((v,i) => v-bearing[i]*length);
  const glow = MATERIAL.glow;
  if (weapon.effect === "plasma") {
    mesh.crystal(x,y-.36,z,.43,.77,color,time*9,glow);
    mesh.cylinder(tail(2.2),tip,.025,.25,color,glow,8);
  } else if (weapon.effect === "cryo") {
    mesh.cylinder(tail(1),tip,.04,.125,color,glow,5);
    mesh.crystal(x,y-.14,z,.19,.32,[.77,.91,1],time*8,glow);
  } else if (weapon.effect === "pulse") {
    mesh.cylinder(tail(1.85),tip,.055,.19,color,glow,8);
    mesh.crystal(x,y-.17,z,.18,.35,[.69,1,1],time*9,glow);
  } else if (weapon.effect === "grenade") {
    const steel = [.26,.30,.25], olive = [.38,.43,.30];
    mesh.cylinder(tail(.50),tail(.12),.175,.173,olive,MATERIAL.metal,10);
    mesh.cylinder(tail(.12),tip,.173,.083,steel,MATERIAL.metal,10);
    mesh.cylinder(tail(.44),tail(.365),.19,.19,colorScale(color,.68),MATERIAL.paint,10);
    mesh.cylinder(tail(.57),tail(.50),.122,.16,steel,MATERIAL.metal,8);
    mesh.cylinder(tail(.593),tail(.57),.076,.076,colorScale(color,.65),glow,7);
  } else {
    mesh.cylinder(tail(1.22),tip,.023,.065,color,glow,5);
  }
}

function drawBeam(mesh, start, end, color, width) {
  if (width <= 0 || Math.hypot(...sub(start,end)) < .015) return;
  mesh.cylinder(start,end,width*.7,width,color,MATERIAL.glow,6,false);
}
