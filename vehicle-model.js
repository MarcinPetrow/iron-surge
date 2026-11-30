"use strict";

const vehicleLoadouts = {
  assault:{name:"Szturmowy", equipment:"Podwójne działo i pancerz dodatkowy", width:1.02, height:1.02, length:1},
  scout:{name:"Rozpoznawczy", equipment:"Lekkie działo i maszt optyczny", width:.91, height:.87, length:.92},
  support:{name:"Impulsowy", equipment:"Projektor impulsowy i boczne moduły", width:1.04, height:.97, length:1.06},
  engineer:{name:"Inżynieryjny", equipment:"Kabina robocza i lemiesz", width:1.08, height:1.03, length:.99}
};

const vehicleFinishes = [
  {armor:[.92,1.03,1.11], accent:[1,.10,.08]},
  {armor:[1.11,1.12,.83], accent:[1,.50,.13]},
  {armor:[1.15,.94,.81], accent:[.51,.91,1]},
  {armor:[.81,1.09,1.06], accent:[.52,1,.29]},
  {armor:[1.15,1.12,1.07], accent:[.99,.33,.22]}
];

const vehicleProfiles = {
  behemoth:{name:"EX-33 Behemoth", equipment:"Lemiesz segmentowy i chwytak", size:[1.12,1.02,1.06], accent:[1,.37,.08], armor:[1.07,1.02,.91]},
  goliath:{name:"HVT-9 Goliath", equipment:"Podnoszone wentylatory i kompaktowa wieża", size:[1.11,1.03,1.09], accent:[1,.17,.10], armor:[1.05,1.01,.99]},
  cerberus:{name:"ZR-44 Cerberus", equipment:"Podwójne zasobniki na wspólnej platformie", size:[1.08,.89,1.08], accent:[1,.12,.07], armor:[1.04,1.02,.98]},
  forgehammer:{name:"RQ-88 Forgehammer", equipment:"Szeroki emiter, lemiesz i wysięgnik", size:[1.15,1.10,1.08], accent:[1,.48,.08], armor:[1.12,1.05,.91]},
  vigilant:{name:"SK-71 Vigilant", equipment:"Radar panelowy i boczne moduły", size:[1.02,.96,1.02], accent:[.20,.82,1], armor:[.92,1.01,1.10]}
};

function vehicleRandom(seed,group) {
  let hash = 2166136261;
  for (const character of group+"\0"+seed) {
    hash = Math.imul(hash^character.codePointAt(0),16777619);
  }
  return randomFrom(hash>>>0);
}

function vehicleSpec(input,trackMode = "auto",equipment = "auto",profileMode = "classic") {
  const seed = input.trim().normalize("NFC");
  if (!seed || seed.length > 80) return null;
  const shape = vehicleRandom(seed,"kadłub");
  const roles = Object.keys(vehicleLoadouts);
  const index = (size,group) => Math.floor(vehicleRandom(seed,group)()*size);
  const profiles = Object.keys(vehicleProfiles);
  const profile = profileMode === "auto" ? profiles[index(profiles.length,"sylwetka")] : profileMode;
  const concept = Object.hasOwn(vehicleProfiles,profile) ? vehicleProfiles[profile] : null;
  const role = Object.hasOwn(vehicleLoadouts,equipment) ? equipment : roles[index(roles.length,"wyposażenie")];
  const conceptEquipment = Boolean(concept && !Object.hasOwn(vehicleLoadouts,equipment));
  const loadout = conceptEquipment ? {name:concept.name,equipment:concept.equipment,width:1,height:1,length:1} : vehicleLoadouts[role];
  const tandem = trackMode === "tandem" || (trackMode !== "single" && (concept || index(2,"gąsienice") === 1));
  const proportions = [lerp(.91,1.11,shape()),lerp(.92,1.09,shape()),lerp(.92,1.12,shape())];
  const finish = vehicleFinishes[index(vehicleFinishes.length,"wykończenie")];
  const paint = concept ? {armor:concept.armor.map((v,i) => v*lerp(.92,1.08,finish.armor[i]-.45)),accent:concept.accent} : finish;
  return {seed,role,loadout,profile,concept,conceptEquipment,tandem:Boolean(tandem),proportions,detail:shape(),finish:paint};
}

const TANDEM_TRACK_GEOMETRY = {
  wheels:[-1.47,-.69,0,.69,1.47], radius:.48, height:.526,
  sprocketRadius:.435, roadRadius:.332, roadHeight:.362, innerHeight:.18, innerThickness:.54,
  innerLength:2.72, shoes:34, segments:[44,28,20]
};

function drawConceptSkirts(mesh,spec,detail) {
  const spans = spec.tandem ? [[-2.26,1.63],[2.26,1.63]] : [[0,3.49]];
  const steel = [.263,.285,.312], edge = colorScale(steel,1.23);
  for (const side of [-1,1]) for (const [center,extent] of spans) {
    const top = spec.profile === "behemoth" ? 1.23 : 1.18;
    const heel = spec.profile === "vigilant" ? .66 : .56;
    const corners = [[heel,-extent+.33],[heel,extent-.42],[.85,extent],
      [top,extent-.41],[top,-extent+.25],[.87,-extent]];
    const face = corners.map(([y,z]) => [1.964*side,y,center+z]);
    if (side===1) face.reverse();
    const middle = [1.982*side,(top+heel)*.5,center];
    const front = face.map(point => point.map((value,i) => lerp(value,middle[i],.09)));
    const back = face.map(([x,y,z]) => [x-.215*side,y,z]);
    for (let i=0;i<face.length;i++) {
      const j = (i+1)%face.length;
      mesh.triangle(middle,front[i],front[j],steel,MATERIAL.platedSteel);
      mesh.quad(face[i],face[j],front[j],front[i],edge,MATERIAL.platedSteel);
      mesh.quad(back[i],back[j],face[j],face[i],colorScale(steel,.64),MATERIAL.platedSteel);
      if (i>0 && j!==0) mesh.triangle(back[0],back[j],back[i],steel,MATERIAL.platedSteel);
    }
    for (const offset of detail ? [-.58,0,.58] : []) {
      const z = center+extent*offset;
      for (const y of [heel+.135,top-.13]) {
        mesh.cylinder([1.978*side,y,z],[2.004*side,y,z],.032,.026,edge,MATERIAL.platedSteel,6);
      }
    }
    mesh.block(1.89*side,top+.083,center, .16,.048,extent*1.09,[.68,.064,.045],0,.91,MATERIAL.glow);
  }
}

function drawConceptEquipment(mesh,spec,lod,checkpoint,rig) {
  const {profile,detail} = spec;
  const steel = [.29,.32,.36], dark = [.105,.119,.143], rib = [.198,.226,.256];
  const glow = [.78,.095,.053], glass = [.28,.62,.80];
  const box = (x,y,z,w,h,d,color,taper = .91,material = MATERIAL.platedSteel) =>
    mesh.chamferedBlock(x,y,z,w,h,d,color,0,Math.min(w,d)*.18,taper,material);
  const tube = (a,b,r,s,color,faces = 12,material = MATERIAL.platedSteel,caps = true) =>
    mesh.cylinder(a,b,r,s,color,material,Math.max(5,Math.round(faces*[1,.7,.5][lod])),caps);
  const pitched = (x,y,z,pitch,draw) => {
    const start = mesh.length;
    draw();
    rotateTrackVertices(mesh,start,x,y,z,pitch);
  };
  const pod = (x,y,z,pitch,columns,rows,firingPort = false) => pitched(x,y,z,pitch,() => {
    const width=columns*.22+.19, height=rows*.22+.18, length=profile==="cerberus" ? 2.34 : 1.24;
    box(0,0,0,width,height,length,rib,.92);
    box(0,.063,length*.51,width*.91,height-.102,.095,dark,.94);
    for (let row=0;row<rows;row++) for (let column=0;column<columns;column++) {
      const u=(column-(columns-1)*.5)*.22, v=.20+row*.22, forward=length*.51;
      tube([u,v,forward],[u,v,forward+.088],.084,.084,steel,8,MATERIAL.platedSteel,false);
      tube([u,v,forward+.063],[u,v,forward+.070],.054,.054,glow,8,MATERIAL.glow);
      if (rig && firingPort && row===1 && column===columns-1) {
        const end=forward+.089, cos=Math.cos(pitch), sin=Math.sin(pitch);
        rig.muzzle=[x+u,y+v*cos-end*sin,z+v*sin+end*cos];
        rig.weaponPivot=[0,y,z];
        rig.restElevation=-pitch;
      }
    }
    for (const side of [-1,1]) {
      box(side*width*.45,height*.74,-.18,.122,.078,length*.71,steel);
      box(side*width*.51,height*.53,-length*.26,.029,.038,.27,glow,.91,MATERIAL.glow);
    }
  });

  if (profile === "behemoth" || profile === "forgehammer") {
    const width = profile === "behemoth" ? 3.78 : 3.67;
    for (let i=0;i<7;i++) {
      const step=width/7, x=(i-3)*step, left=x-step*.48, right=x+step*.48;
      mesh.beveledPlate([[left,.136,4.92],[right,.136,4.92],[right,.99,4.46],[left,.99,4.46]],.19,steel);
      const y = i%2===0 ? .085 : .127;
      mesh.beveledPlate([[x-.13,y,5.00],[x+.12,y,5.00],[x+.20,.31,4.83],[x-.20,.31,4.83]],.11,rib);
      mesh.quad([left+.04,.69,4.641],[left+.13,.69,4.641],[left+.30,.84,4.563],[left+.21,.84,4.563],
        [.88,.44,.10],MATERIAL.paint);
    }
    for (const side of [-1,1]) tube([side*1.31,.64,3.92],[side*1.48,.55,4.56],.105,.101,dark,8);
    checkpoint("hull");
    const joint = [.68,2.76,-1.92], elbow = [.68,3.52+detail*.31,-2.58], wrist = [.68,3.68+detail*.28,-3.87];
    tube([joint[0],1.40,joint[2]],joint,.225,.235,rib);
    for (const [a,b] of [[joint,elbow],[elbow,wrist]]) {
      tube(a,b,.192,.145,steel,8);
      tube(a.map((v,i)=>i===0 ? v-.142 : v),b.map((v,i)=>i===0 ? v-.111 : v),.062,.046,rib,8);
      tube([b[0]-.225,b[1],b[2]],[b[0]+.225,b[1],b[2]],.198,.16,dark);
    }
    const [x,y,z] = wrist;
    tube(wrist,[x,y-.40,z],.088,.066,steel);
    for (const side of [-1,1]) {
      tube([x,y-.39,z],[x+side*.205,y-.56,z],.084,.061,rib,8);
      tube([x+side*.205,y-.56,z],[x+side*.148,y-.73,z+.071],.060,.037,rib,8);
    }
    checkpoint("hull");
    if (profile === "forgehammer") {
      pitched(0,2.095,1.42,-.33,() => {
        box(0,-.34,.33,1.44,.67,1.08,dark);
        tube([0,0,.28],[0,0,1.79],.319,.314,steel,16);
        tube([0,0,1.17],[0,0,1.78],.406,.445,rib,16);
        tube([0,0,1.77],[0,0,1.91],.444,.436,steel,16,MATERIAL.platedSteel,false);
        tube([0,0,1.832],[0,0,1.841],.349,.34,dark,16);
      });
      if (rig) {
        rig.muzzle=[0,2.095+1.91*Math.sin(.33),1.42+1.91*Math.cos(.33)];
        rig.weaponPivot=[0,2.095,1.42];
        rig.restElevation=.33;
      }
    } else {
      for (const side of [-1,1]) pod(side*1.08,2.28,.50,-.10,2,2,side===-1);
    }
    checkpoint("weapon");
  } else if (profile === "goliath") {
    for (const side of [-1,1]) {
      const x=side*1.20, y=2.91, z=-3.05;
      box(x,1.41,-2.7,.70,.38,1.05,rib);
      tube([side*.60,1.63,-2.75],[x,y,z],.181,.145,dark,8);
      tube([x,y-.155,z],[x,y+.089,z],.638,.638,steel,22,MATERIAL.platedSteel,false);
      tube([x,y-.155,z],[x,y+.089,z],.529,.529,rib,22,MATERIAL.platedSteel,false);
      for (let i=0;i<22;i++) {
        const ring = (index,r) => [x+Math.cos(index*TAU/22)*r,y+.089,z+Math.sin(index*TAU/22)*r];
        mesh.quad(ring(i,.638),ring(i,.529),ring(i+1,.529),ring(i+1,.638),steel,MATERIAL.platedSteel);
      }
      tube([x,y-.215,z],[x,y+.10,z],.172,.133,dark,14);
      for (let i=0;i<8;i++) {
        const angle=(i+detail)*TAU/8;
        const point = (radius,offset,height) => [x+radius*Math.cos(angle+offset),y+height,z+radius*Math.sin(angle+offset)];
        mesh.beveledPlate([point(.13,-.12,-.06),point(.518,-.24,-.035),point(.514,.105,-.025),point(.16,.17,-.008)],.031,rib);
      }
      checkpoint("hull");
      pod(side*.94,2.23,-.68,-.11,3,2);
      checkpoint("turret");
    }
    box(0,1.87,1.53,1.02,.38,.72,steel);
    for (const offset of [-.12,.12]) tube([offset,2.06,1.72],[offset,2.06,3.97],.09,.077,rib);
    if (rig) {
      rig.muzzle=[-.12,2.06,3.97];
      rig.weaponPivot=[0,2.06,1.72];
      rig.restElevation=0;
    }
    checkpoint("weapon");
  } else if (profile === "cerberus") {
    box(0,1.38,-.29,2.25,.29,2.31,rib);
    for (const side of [-1,1]) {
      tube([side*.66,1.61,-.93],[side*.66,2.30,-.38],.19,.162,dark,8);
    }
    box(0,1.50,1.29,.75,.28,.67,rib);
    box(0,1.66,1.606,.36,.071,.052,glass,1,MATERIAL.glow);
    checkpoint("turret");
    for (const side of [-1,1]) pod(side*.64,2.19,-.15,-.36-detail*.16,4,3,side===-1);
    checkpoint("weapon");
  } else if (profile === "vigilant") {
    for (const side of [-1,1]) {
      tube([side*.36,2.045,1.37],[side*.48,2.33,4.25],.096,.059,steel,10);
      tube([side*.46,2.29,3.86],[side*.48,2.33,4.25],.106,.084,rib,10);
    }
    if (rig) {
      rig.muzzle=[-.48,2.33,4.25];
      rig.weaponPivot=[0,2.045,1.37];
      rig.restElevation=Math.atan2(.285,2.88);
    }
    checkpoint("weapon");
    for (const side of [-1,1]) pod(side*.98,2.25,-.73,-.35,2,2);
    tube([0,2.49,-.93],[0,3.08,-.93],.167,.131,dark,12);
    pitched(0,3.04,-.93,.19,() => {
      box(0,0,0,1.48,.68,.19,rib,.83);
      box(0,.064,.101,1.30,.514,.076,glass,.91);
      for (const side of [-1,1]) {
        box(side*.605,.092,.143,.040,.417,.023,glow,1,MATERIAL.glow);
        box(0,.300+side*.249,.142,1.22,.024,.023,glow,1,MATERIAL.glow);
      }
    });
  }
}

function drawGeneratorEquipment(mesh,spec) {
  const {role,detail} = spec;
  const steel = [.25,.30,.34], black = [.092,.110,.132], glass = [.15,.39,.52];
  const plate = (x,y,z,w,h,d,color,taper = .89,material = MATERIAL.platedSteel) =>
    mesh.chamferedBlock(x,y,z,w,h,d,color,0,Math.min(w,d)*.19,taper,material);
  const tube = (a,b,r,s,color,material = MATERIAL.platedSteel) => mesh.cylinder(a,b,r,s,color,material,10);
  const fireLight = [.64,.81,1];
  if (role === "assault") {
    drawIS09Guns(mesh,{x:0,z:0,angle:0,aim:0,groundY:0},0,true);
    for (const side of [-1,1]) {
      plate(side*1.18,1.25,2.88,.56,.21+detail*.13,.91,steel);
      plate(side*.68,2.37,-1.73,.51,.16,.59,black);
      plate(side*.68,2.519,-1.73,.44,.065,.53,steel);
    }
  } else if (role === "scout") {
    const reach = 4.8+detail*.82;
    plate(0,1.89,1.48,1.02,.40,.82,steel);
    tube([0,2.065,1.65],[0,2.065,2.57],.194,.15,steel);
    tube([0,2.065,2.50],[0,2.065,reach-.23],.11,.075,black);
    tube([0,2.065,reach-.24],[0,2.065,reach],.13,.117,steel);
    tube([0,2.065,reach],[0,2.065,reach+.005],.073,.064,black);
    const mast = 3.2+detail*.52;
    tube([.60,2.38,-.72],[.60,mast,-.72],.092,.055,steel);
    plate(.60,mast-.025,-.68,.57,.23,.51,steel);
    plate(.60,mast+.027,-.412,.31,.10,.045,fireLight,1,MATERIAL.glow);
  } else if (role === "support") {
    const front = 4.50+detail*.64;
    plate(0,1.83,1.75,1.18,.50,1.21,steel);
    tube([0,2.075,2.12],[0,2.075,front],.27,.20,black);
    for (let i=0;i<5;i++) {
      const z = 2.49+i*.34;
      tube([0,2.075,z],[0,2.075,z+.081],.31,.30,steel);
      tube([0,2.075,z+.080],[0,2.075,z+.108],.273,.270,[.23,.58,.83],MATERIAL.glow);
    }
    tube([0,2.075,front-.22],[0,2.075,front],.29,.27,steel);
    tube([0,2.075,front],[0,2.075,front+.019],.148,.145,fireLight,MATERIAL.glow);
    for (const side of [-1,1]) {
      plate(side*1.06,1.95,-1.10,.48,.38,.89,black);
      for (let i=0;i<3;i++) plate(side*1.31,2.00,-1.35+i*.24,.085,.18,.11,steel);
    }
  } else {
    plate(0,1.52,-.35,2.22,.89,2.39,steel,.84);
    plate(0,2.15,.706,1.57,.17,.083,glass,.95);
    for (const side of [-1,1]) {
      plate(side*.84,2.20,-.38,.079,.14,.64,glass,.94);
      tube([side*.98,.64,3.82],[side*1.37,.36,4.74],.111,.10,steel);
      plate(side*.78,1.48,-2.55,.77,.39,.87,black);
      plate(side*.78,1.82,-2.55,.69,.10,.78,steel);
    }
    const lip = [[-1.97,.18,4.94],[1.97,.18,4.94],[1.81,.96,4.65],[-1.81,.96,4.65]];
    mesh.beveledPlate(lip,.24,steel,MATERIAL.platedSteel);
    plate(0,.17,4.95,3.86,.104,.15,black,.94);
    plate(0,.71,4.775,2.99,.055,.035,[.90,.48,.13],1,MATERIAL.paint);
  }
}

function vehicleScale(spec) {
  const {loadout,proportions,concept} = spec;
  const size = concept?.size ?? [1,1,1];
  return [loadout.width,loadout.height,loadout.length].map((v,i) => v*proportions[i]*size[i]);
}

function drawVehicleTracks(mesh,tandem,lod,travel,checkpoint) {
  const tank = {angle:0,groundY:0,track:travel};
  for (const side of [-1,1]) {
    const x = side*1.235*IS09_HULL_SCALE[0];
    for (const z of tandem ? [-2.26,2.26] : [0]) {
      drawIS09Track(mesh,tank,[x,.012,z],side,lod,tandem ? TANDEM_TRACK_GEOMETRY : IS09_TRACK_GEOMETRY);
      checkpoint("hull");
    }
  }
}

function drawGeneratedVehicle(mesh,spec,lod = 0,rig) {
  const {role,finish,tandem,detail,profile,concept,conceptEquipment} = spec;
  const start = mesh.length;
  let sectionStart = start;
  const checkpoint = (kind,fracture = false) => {
    if (rig && mesh.length>sectionStart) rig.parts.push({start:sectionStart,end:mesh.length,kind,fracture});
    sectionStart = mesh.length;
  };
  const near = lod===0;
  if (spec.hover) {
    for (const side of [-1,1]) {
      const x = side*1.235*IS09_HULL_SCALE[0];
      mesh.chamferedBlock(x,.19,0,.90,.88,7.85,[.145,.195,.235],0,.30,.94,MATERIAL.platedSteel);
      for (const z of [-2.66,0,2.66]) {
        mesh.cylinder([x,.17,z],[x,.30,z],.28,.36,[.23,.30,.36],MATERIAL.platedSteel,near ? 12 : 8);
        mesh.cylinder([x,.13,z],[x,.18,z],.23,.24,[.34,.75,1],MATERIAL.glow,8);
      }
      checkpoint("hull");
    }
  } else if (!rig?.sharedTracks) {
    drawVehicleTracks(mesh,tandem,lod,detail*7,checkpoint);
  }
  const hullStart = mesh.length;
  const point = (x,y,z) => [x,y+.012,z];
  const block = (x,z,y,w,h,d,color,taper = 1,material = MATERIAL.platedSteel) =>
    mesh.block(...point(x,y,z),w,h,d,color,0,taper,material);
  mesh.chamferedBlock(...point(0,.229,0),2.57,.601,3.69,[.174,.201,.239],0,.39,.81,MATERIAL.platedSteel);
  checkpoint("hull",true);
  drawIS09Hull(mesh,point,block,near,tandem);
  scaleTankSection(mesh,hullStart,[0,.012,0],1,0,IS09_HULL_SCALE);
  checkpoint("hull");
  if (concept) {
    drawConceptSkirts(mesh,spec,near);
    checkpoint("hull");
  }

  if (conceptEquipment ? profile !== "cerberus" : role !== "engineer") {
    const turretStart = mesh.length;
    const height = IS09_GUN_HEIGHT-IS09_TURRET_CENTER_HEIGHT+.012;
    const turret = (x,y,z) => [x,y+height,z+IS09_TURRET_OFFSET];
    const top = (x,y,z,w,h,d,color,taper = 1) => mesh.block(...turret(x,y,z),w,h,d,color,0,taper,MATERIAL.platedSteel);
    mesh.cylinder(turret(0,.65,0),turret(0,1.06,0),.80,.87,[.13,.16,.19],MATERIAL.platedSteel,14);
    checkpoint("turret");
    mesh.chamferedBlock(...turret(0,1.02,-.05),2.40,.67,2.14,[.27,.31,.35],0,.36,.81,MATERIAL.platedSteel);
    checkpoint("turret",true);
    drawIS09Turret(mesh,turret,top,0,near);
    const [w,h,d] = IS09_TURRET_SCALE;
    const compact = conceptEquipment ? profile==="goliath" || profile==="vigilant" : role==="scout";
    const long = conceptEquipment ? profile==="forgehammer" : role==="support";
    scaleTankSection(mesh,turretStart,turret(0,IS09_TURRET_CENTER_HEIGHT,0),1,0,[
      w*(compact ? .83 : 1)*lerp(.95,1.05,detail),h,d*(long ? 1.11 : 1)
    ]);
    checkpoint("turret");
  }
  if (conceptEquipment) drawConceptEquipment(mesh,spec,lod,checkpoint,rig);
  else drawGeneratorEquipment(mesh,spec);
  checkpoint("turret");
  const scale = vehicleScale(spec);
  if (rig?.muzzle) {
    rig.muzzle = rig.muzzle.map((v,i) => v*scale[i]);
    rig.weaponPivot = rig.weaponPivot.map((v,i) => v*scale[i]);
    rig.restElevation = Math.atan2(Math.sin(rig.restElevation)*scale[1],Math.cos(rig.restElevation)*scale[2]);
  }
  scaleTankSection(mesh,start,[0,0,0],1,0,scale);
  mesh.localSurface(start,[0,0,0],[1,0,0],[0,1,0],[0,0,1]);
  for (let i=start;i<mesh.length;i+=VERTEX_SIZE) {
    const material = mesh.data[i+9];
    if (material === MATERIAL.armor || material === MATERIAL.platedSteel || material === MATERIAL.checkerPlate) {
      for (let channel=0;channel<3;channel++) mesh.data[i+3+channel] *= finish.armor[channel];
    } else if (material === MATERIAL.glow && mesh.data[i+3]>mesh.data[i+4]*2 && mesh.data[i+3]>mesh.data[i+5]*2) {
      const strength = mesh.data[i+3];
      for (let channel=0;channel<3;channel++) mesh.data[i+3+channel] = strength*finish.accent[channel];
    }
  }
}

const enemyChassis = {
  scout:["vigilant",.61], gunner:["goliath",.67], raider:["behemoth",.65], guard:["forgehammer",.74],
  ion:["goliath",.67], sniper:["vigilant",.63], mortar:["cerberus",.69],
  skimmer:["goliath",.64], frost:["vigilant",.63], sentry:["cerberus",.73]
};

function enemyVehicleSpec(type,seed,profile) {
  const [chassis,size] = enemyChassis[type];
  const tracks = vehicleRandom(seed,"układ napędowy")() < .44 ? "single" : "tandem";
  const spec = vehicleSpec(seed,profile.hover ? "single" : tracks,"auto",chassis);
  spec.proportions = spec.proportions.map(v => v*size);
  spec.hover = profile.hover;
  spec.finish.armor = spec.finish.armor.map((v,i) => v*lerp(.83,1.14,profile.paint[i]*1.9));
  spec.scale = vehicleScale(spec);
  return spec;
}

function enemyMesh(unit,lod) {
  const cache = unit.vehicleMeshes ??= [];
  if (!cache[lod]) {
    const mesh = new Mesh(), rig = {parts:[],sharedTracks:!unit.hover};
    drawGeneratedVehicle(mesh,unit.vehicle,lod,rig);
    cache[lod] = {...rig,vertices:mesh.vertices.slice()};
  }
  return cache[lod];
}

const sharedEnemyTracks = new Map();

function enemyTracks(unit,lod) {
  const {tandem,scale} = unit.vehicle;
  const geometry = tandem ? TANDEM_TRACK_GEOMETRY : IS09_TRACK_GEOMETRY;
  const pitch = (geometry.wheels.at(-1)*4+TAU*geometry.radius)/geometry.shoes;
  const phases = 6;
  const distance = (unit.track ?? 0)/scale[2]/pitch;
  const phase = lod===0 ? Math.floor((distance-Math.floor(distance))*phases) : 0;
  const key = `${Number(tandem)}:${lod}:${phase}`;
  if (!sharedEnemyTracks.has(key)) {
    const mesh = new Mesh(), parts = [];
    let start = 0;
    drawVehicleTracks(mesh,tandem,lod,pitch*phase/phases,() => {
      parts.push({start,end:mesh.length});
      start = mesh.length;
    });
    sharedEnemyTracks.set(key,{vertices:mesh.vertices.slice(),parts});
  }
  return sharedEnemyTracks.get(key);
}

function enemyPose(unit,time,rig) {
  const hull = tankBasis(unit);
  const up = hull[1], base = tankRideHeight(unit,time);
  const origin = [unit.x-up[0]*.55,base+.55-up[1]*.55,unit.z-up[2]*.55];
  const place = (axes,offset,[x,y,z]) => offset.map((v,i) => v+x*axes[0][i]+y*axes[1][i]+z*axes[2][i]);
  const yaw = unit.aim-unit.angle, cos = Math.cos(yaw), sin = Math.sin(yaw);
  const turret = [hull[0].map((v,i) => v*cos-hull[2][i]*sin),up,hull[2].map((v,i) => v*cos+hull[0][i]*sin)];
  const turretZ = IS09_TURRET_OFFSET*unit.vehicle.scale[2];
  const turretOrigin = origin.map((v,i) => v+(hull[2][i]-turret[2][i])*turretZ);
  const pitch = (unit.elevation ?? 0)-rig.restElevation, cp=Math.cos(pitch), sp=Math.sin(pitch);
  const [x,z] = forward(unit.aim);
  const weapon = [[z,0,-x],[-x*sp,cp,-z*sp],[x*cp,sp,z*cp]];
  const mount = place(turret,turretOrigin,rig.weaponPivot);
  const recoil = Math.max(0,1-(time-(unit.lastShot ?? -1))*12)*.12;
  const gun = gunDirection(unit);
  const weaponOrigin = place(weapon,mount,rig.weaponPivot.map(v => -v)).map((v,i) => v-gun[i]*recoil);
  return {hull:[hull,origin],turret:[turret,turretOrigin],weapon:[weapon,weaponOrigin]};
}

function enemyFiringPose(unit,time) {
  if (!unit.vehicle) {
    const base = gunPivot(unit,time,false), direction = gunDirection(unit);
    return {base,muzzle:base.map((v,i) => v+direction[i]*GUN_LENGTH),length:GUN_LENGTH};
  }
  const rig = enemyMesh(unit,2);
  const [axes,origin] = enemyPose(unit,time,rig).weapon;
  const [x,y,z] = rig.muzzle;
  const muzzle = origin.map((v,i) => v+x*axes[0][i]+y*axes[1][i]+z*axes[2][i]);
  const direction = gunDirection(unit), length = Math.max(.42,rig.muzzle[2]-rig.weaponPivot[2]+.23);
  return {base:muzzle.map((v,i) => v-direction[i]*length),muzzle,length};
}

function appendEnemyPart(mesh,vertices,[[right,up,front],origin],sections,fracture,scale) {
  const offset = mesh.length;
  mesh.append(vertices);
  const {data} = mesh;
  for (let i=offset;i<mesh.length;i+=VERTEX_SIZE) {
    let x=data[i], y=data[i+1], z=data[i+2];
    let nx=data[i+6], ny=data[i+7], nz=data[i+8];
    if (scale) {
      x*=scale[0]; y*=scale[1]; z*=scale[2];
      nx/=scale[0]; ny/=scale[1]; nz/=scale[2];
      const norm = Math.sqrt(nx*nx+ny*ny+nz*nz) || 1;
      nx/=norm; ny/=norm; nz/=norm;
      data[i+10]=x;
      data[i+11]=y;
      data[i+12]=z;
    }
    for (let axis=0;axis<3;axis++) {
      data[i+axis]=origin[axis]+right[axis]*x+up[axis]*y+front[axis]*z;
      data[i+6+axis]=right[axis]*nx+up[axis]*ny+front[axis]*nz;
    }
  }
  if (sections) sections.ranges.push({start:offset,end:mesh.length,fracture});
}

function drawGeneratedEnemy(mesh,unit,time,lod,sections) {
  const rig = enemyMesh(unit,lod), pose = enemyPose(unit,time,rig);
  if (rig.sharedTracks) {
    const tracks = enemyTracks(unit,lod);
    for (const {start,end} of tracks.parts) {
      appendEnemyPart(mesh,tracks.vertices.subarray(start,end),pose.hull,sections,false,unit.vehicle.scale);
    }
  }
  for (const {kind,start,end,fracture} of rig.parts) {
    appendEnemyPart(mesh,rig.vertices.subarray(start,end),pose[kind],sections,fracture);
  }
}

