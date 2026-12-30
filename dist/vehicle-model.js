"use strict";

const vehicleLoadouts = {
  assault:{name:"Assault", equipment:"Twin cannon and add-on armor", width:1.02, height:1.02, length:1},
  scout:{name:"Recon", equipment:"Light cannon and optical mast", width:.91, height:.87, length:.92},
  support:{name:"Pulse", equipment:"Pulse projector and side modules", width:1.04, height:.97, length:1.06},
  engineer:{name:"Engineering", equipment:"Work cab and dozer blade", width:1.08, height:1.03, length:.99}
};

const vehicleFinishes = [
  {armor:[.92,1.03,1.11], accent:[1,.10,.08]},
  {armor:[1.11,1.12,.83], accent:[1,.50,.13]},
  {armor:[1.15,.94,.81], accent:[.51,.91,1]},
  {armor:[.81,1.09,1.06], accent:[.52,1,.29]},
  {armor:[1.15,1.12,1.07], accent:[.99,.33,.22]}
];

const vehicleProfiles = {
  behemoth:{code:"EX-33", name:"EX-33 Behemoth", equipment:"Segmented blade and grabber", size:[1.12,1.04,1.08], accent:[1,.37,.08], armor:[1.07,1.02,.91]},
  goliath:{code:"HVT-9", name:"HVT-9 Goliath", equipment:"Lift fans and compact turret", size:[1.11,1.025,1.10], accent:[1,.17,.10], armor:[1.05,1.01,.99]},
  cerberus:{code:"ZR-44", name:"ZR-44 Cerberus", equipment:"Twin pods on a shared mount", size:[1.08,.95,1.08], accent:[1,.12,.07], armor:[1.04,1.02,.98]},
  forgehammer:{code:"RQ-88", name:"RQ-88 Forgehammer", equipment:"Wide emitter, dozer blade, and boom", size:[1.15,1.10,1.08], accent:[1,.48,.08], armor:[1.12,1.05,.91]},
  vigilant:{code:"SK-71", name:"SK-71 Vigilant", equipment:"Panel radar and side modules", size:[1.02,.96,1.02], accent:[.20,.82,1], armor:[.92,1.01,1.10]}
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
  const dimensions = [lerp(.91,1.11,shape()),lerp(.92,1.09,shape()),lerp(.92,1.12,shape())];
  const proportions = concept ? dimensions.map(value => lerp(1,value,.48)) : dimensions;
  const finish = vehicleFinishes[index(vehicleFinishes.length,"wykończenie")];
  const paint = concept ? {armor:concept.armor.map((v,i) => v*lerp(.92,1.08,finish.armor[i]-.45)),accent:concept.accent} : finish;
  return {seed,role,loadout,profile,concept,conceptEquipment,tandem:Boolean(tandem),proportions,detail:shape(),finish:paint};
}

const TANDEM_TRACK_GEOMETRY = {
  wheels:[-1.47,-.69,0,.69,1.47], radius:.48, height:.526,
  sprocketRadius:.435, roadRadius:.332, roadHeight:.362, innerHeight:.18, innerThickness:.54,
  innerLength:2.72, shoes:34, segments:[44,28,20]
};

const CONCEPT_TANDEM = [
  {center:-2.49,geometry:{...TANDEM_TRACK_GEOMETRY,
    wheels:[-1.22,-.61,0,.61,1.22],innerLength:2.25,shoes:30,widthScale:1.06,reinforced:true}},
  {center:1.87,geometry:{...TANDEM_TRACK_GEOMETRY,
    wheels:[-1.84,-1.22,-.61,0,.61,1.22,1.84],innerLength:3.33,shoes:40,widthScale:1.09,reinforced:true}}
];
const CONCEPT_SINGLE = {...IS09_TRACK_GEOMETRY,reinforced:true};

const stencilGlyphs = {
  "1":[2,6,2,2,7], "3":[7,1,3,1,7], "4":[5,5,7,1,1], "7":[7,1,2,2,2],
  "8":[7,5,7,5,7], "9":[7,5,7,1,7], "-":[0,0,7,0,0],
  E:[7,4,6,4,7], X:[5,5,2,5,5], H:[5,5,7,5,5], V:[5,5,5,5,2], T:[7,2,2,2,2],
  Z:[7,1,2,4,7], R:[6,5,6,5,5], Q:[7,5,5,7,1], S:[7,4,7,1,7], K:[5,5,6,5,5]
};

function drawConceptStencil(mesh,side,face,center,foot,code,accent) {
  const point = (z,y) => [face*side,y,center+z*side];
  const rect = (a,b,c,d,color) => {
    const points = [a,d,c,b].map(([z,y]) => point(z,y));
    mesh.quad(...points,color,MATERIAL.paint);
  };
  const ink = [.67,.66,.61], unit = .045;
  for (const [character,letter] of [...code].entries()) {
    for (const [row,bits] of stencilGlyphs[letter].entries()) {
      let column = 0;
      while (column < 3) {
        if (!(bits & (4>>column))) {
          column++;
          continue;
        }
        const first = column++;
        while (column < 3 && (bits & (4>>column))) column++;
        const low = (character*4+first)*unit, high = (character*4+column)*unit;
        const y = foot+(4-row)*unit;
        rect([low,y],[high,y],[high,y+unit],[low,y+unit],ink);
      }
    }
  }
  for (let i=0;i<2;i++) {
    const z = (code.length*4+1+i*3)*unit;
    rect([z,foot],[z+.086,foot],[z+.192,foot+.234],[z+.106,foot+.234],colorScale(accent,.88));
  }
}

function drawConceptSkirts(mesh,spec,lod) {
  const spans = spec.tandem ? CONCEPT_TANDEM.map(({center,geometry}) =>
    [center,geometry.wheels.at(-1)+geometry.radius,center>0]) : [[0,3.83,true]];
  const steel = [.242,.256,.271], bevel = [.377,.388,.398], dark = [.119,.132,.141];
  const scuff = [.297,.303,.302];
  const {accent} = spec.concept;
  const engineering = spec.profile === "behemoth" || spec.profile === "forgehammer";
  for (const side of [-1,1]) {
    for (const [center,extent,marked] of spans) {
      const top = spec.profile === "behemoth" ? 1.25 : 1.19;
      const heel = marked ? .53 : .58;
      const shoulder = engineering ? .82 : .89;
      const corner = spec.profile === "vigilant" ? .92 : .73;
      const profile = [[heel,-extent+.54],[heel,extent-.69],[shoulder,extent-.17],
        [.93,extent-.26],[top,extent-corner],[top,-extent+.55],[.92,-extent+.13],[shoulder,-extent+.16]];
      const plate = (x,y,z,scaleY,scaleZ) => {
        const points = profile.map(([height,length]) => [x*side,y+(height-.86)*scaleY,z+length*scaleZ]);
        return side===1 ? points.reverse() : points;
      };
      const shell = plate(2.013,.86,center,1,1);
      const edge = plate(2.048,.86,center,.76,.86);
      const base = plate(1.80,.86,center,1.06,1.017);
      for (let i=0;i<shell.length;i++) {
        const next = (i+1)%shell.length;
        mesh.quad(base[i],base[next],shell[next],shell[i],dark,MATERIAL.castArmor);
        const low = (shell[i][1]+shell[next][1])*.5<.72;
        mesh.quad(shell[i],shell[next],edge[next],edge[i],low ? scuff : bevel,
          low ? MATERIAL.trackSteel : MATERIAL.castArmor);
        if (i>0 && next!==0) mesh.triangle(edge[0],edge[i],edge[next],steel,MATERIAL.castArmor);
      }
      const length = extent*(marked ? .65 : .53), lampCenter = center+extent*.08;
      mesh.chamferedBlock(1.939*side,top+.009,lampCenter,.20,.085,length+.15,
        dark,0,.05,.86,MATERIAL.industrialPolymer);
      const segments = lod===2 ? 1 : marked ? 3 : 2;
      for (let i=0;i<segments;i++) {
        const z = lampCenter+length*((i+.5)/segments-.5);
        mesh.block(2.025*side,top+.046,z,.027,.024,length/segments-.035,
          colorScale(accent,.59),0,.92,MATERIAL.glow);
      }
      if (lod===2) continue;
      for (const z of [-extent*.58,extent*.53]) {
        for (const y of [heel+.16,top-.135]) {
          mesh.cylinder([2.043*side,y,center+z],[2.077*side,y,center+z],.043,.034,
            colorScale(bevel,.92),MATERIAL.castArmor,6);
        }
      }
      if (lod===0 && (spec.profile==="goliath" ? !marked || !spec.tandem : marked)) {
        drawConceptStencil(mesh,side,2.053,center-side*.62,heel+.17,spec.concept.code,accent);
      }
      if (!marked) {
        for (const offset of [-.57,.56]) {
          mesh.chamferedBlock(2.032*side,heel+.14,center+extent*offset,.093,top-heel-.14,.10,
            dark,0,.028,1,MATERIAL.castArmor);
        }
        if (lod===0 && engineering) for (let i=0;i<3;i++) {
          const z = center+(i-1)*.35;
          const color = spec.profile==="behemoth" ? colorScale(bevel,.83+i*.13) : colorScale(dark,1.28+i*.11);
          mesh.chamferedBlock(2.052*side,.703,z,.102,.113,.27,color,0,.028,.84,MATERIAL.castArmor);
          mesh.block(2.106*side,.735,z,.022,.038,.13,dark,0,1,MATERIAL.castArmor);
        }
      } else if (spec.tandem) {
        mesh.chamferedBlock(1.63*side,top-.19,-.63,.57,.35,.51,dark,0,.10,.95,MATERIAL.castArmor);
        mesh.cylinder([1.75*side,.65,-.63],[1.96*side,.65,-.63],.147,.135,bevel,MATERIAL.castArmor,8);
      }
    }
  }
}

function drawConceptHullHardware(mesh,spec,lod,checkpoint) {
  const graphite = [.105,.124,.141], plate = [.23,.254,.274], alloy = [.35,.36,.37];
  const lens = [.27,.55,.68], white = [.48,.72,.87];
  const cast = (x,y,z,w,h,d,color) =>
    mesh.chamferedBlock(x,y,z,w,h,d,color,0,Math.min(w,d)*.19,.91,MATERIAL.castArmor);
  const block = (x,y,z,w,h,d,color,material = MATERIAL.platedSteel) =>
    mesh.block(x,y,z,w,h,d,color,0,1,material);
  const engineering = spec.profile === "behemoth" || spec.profile === "forgehammer";
  if (lod===2) return;
  for (const side of [-1,1]) {
    const x = side*1.32;
    cast(x,.978,3.79,.435,.205,.48,graphite);
    cast(x,1.091,3.79,.46,.121,.39,plate);
    block(x,1.001,4.004,.350,.121,.042,graphite,MATERIAL.industrialPolymer);
    block(x,1.001,4.026,.326,.098,.047,lens,MATERIAL.optics);
    const cells = lod===0 ? 3 : 1;
    for (let i=0;i<cells;i++) {
      block(x+(i-(cells-1)*.5)*.090,1.021,4.054,.245/cells,.050,.010,white,MATERIAL.glow);
    }
    if (lod===0) {
      const nose = ([u,z]) => [u*side,1.565-(z-1.92)*.214,z];
      const cheek = engineering ? [[.97,2.45],[1.22,2.60],[1.18,3.34],[.91,3.25]] :
        [[1.02,2.64],[1.21,2.78],[1.18,3.31],[.97,3.25]];
      const face = cheek.map(nose);
      mesh.beveledPlate(side===1 ? face.reverse() : face,.105,plate,MATERIAL.castArmor);
      for (const z of [2.87,3.15]) {
        const p = nose([1.076,z]);
        mesh.cylinder(p,[p[0],p[1]+.028,p[2]+.005],.022,.017,alloy,MATERIAL.trackSteel,5);
      }
    }
    checkpoint("hull");

    const rear = side*1.22;
    cast(rear,1.257,-3.52,.62,.311,.83,plate);
    cast(rear,1.539,-3.51,.65,.094,.83,alloy);
    block(rear,1.318,-3.944,.31,.11,.050,graphite,MATERIAL.castArmor);
    block(rear,1.342,-3.975,.194,.044,.015,colorScale(spec.concept.accent,.64),MATERIAL.glow);
    if (lod===0) {
      for (const offset of [-.282,.282]) {
        block(rear+offset,1.621,-3.52,.038,.023,.74,graphite,MATERIAL.castArmor);
        block(rear+offset,1.404,-3.946,.052,.138,.044,alloy,MATERIAL.castArmor);
      }
      const deck = side*.84;
      if (engineering) {
        cast(deck,1.555,-2.76,.60,.346,.78,graphite);
        cast(deck,1.851,-2.76,.62,.099,.80,plate);
        for (const dx of [-.174,.174]) block(deck+dx,1.941,-2.75,.064,.025,.75,alloy,MATERIAL.castArmor);
      } else {
        cast(deck,1.379,-2.62,.61,.17,.89,graphite);
        for (let i=0;i<5;i++) block(deck,1.532,-2.97+i*.135,.48,.041,.058,alloy,MATERIAL.castArmor);
      }
    }
    checkpoint("hull");
  }
}

function drawConceptEquipment(mesh,spec,lod,checkpoint,rig) {
  const {profile,detail} = spec;
  const steel = [.29,.32,.36], dark = [.105,.119,.143], rib = [.198,.226,.256];
  const glow = [.78,.095,.053], glass = [.28,.62,.80];
  const heat = [.242,.201,.172];
  const accent = spec.concept.accent;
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
    const width=columns*.22+.19, height=rows*.22+.18, length=profile==="cerberus" ? 2.76 : 1.39;
    box(0,0,0,width,height,length,rib,.92,MATERIAL.castArmor);
    box(0,.063,length*.51,width*.91,height-.102,.095,dark,.94,MATERIAL.castArmor);
    for (let row=0;row<rows;row++) for (let column=0;column<columns;column++) {
      const u=(column-(columns-1)*.5)*.22, v=.20+row*.22, forward=length*.51;
      tube([u,v,forward],[u,v,forward+.088],.084,.084,heat,8,MATERIAL.platedSteel,false);
      tube([u,v,forward+.060],[u,v,forward+.069],.062,.062,colorScale(accent,.68),8,MATERIAL.glow);
      tube([u,v,forward+.071],[u,v,forward+.076],.036,.037,dark,8);
      if (rig && firingPort && row===1 && column===columns-1) {
        const end=forward+.089, cos=Math.cos(pitch), sin=Math.sin(pitch);
        rig.muzzle=[x+u,y+v*cos-end*sin,z+v*sin+end*cos];
        rig.weaponPivot=[0,y,z];
        rig.restElevation=-pitch;
      }
    }
    for (const side of [-1,1]) {
      box(side*width*.49,height*.73,-.05,.13,.14,length*.87,steel,.93,MATERIAL.castArmor);
      box(side*width*.47,height*.22,.14,.16,.13,length*.65,steel,.93,MATERIAL.castArmor);
      box(side*width*.51,height*.53,-length*.26,.042,.052,.32,glow,.91,MATERIAL.glow);
      if (lod===0) for (const offset of [-.32,.12,.38]) {
        box(side*width*.51,height*.55,length*offset,.060,height*.32,.104,dark);
      }
    }
    box(0,height-.018,-length*.21,width*.60,.070,length*.35,dark);
  });

  if (profile === "behemoth" || profile === "forgehammer") {
    const width = profile === "behemoth" ? 3.78 : 3.67;
    for (let i=0;i<7;i++) {
      const step=width/7, x=(i-3)*step, left=x-step*.48, right=x+step*.48;
      const outer=Math.abs(i-3)*.070, toe=5.08-outer, bend=4.75-outer*.43, crown=4.62-outer*.30;
      mesh.beveledPlate([[left,.14,toe],[right,.14,toe],[right,.57,bend],[left,.57,bend]],.15,steel,MATERIAL.castArmor);
      mesh.beveledPlate([[left,.55,bend],[right,.55,bend],[right,1.04,crown],[left,1.04,crown]],.18,rib,MATERIAL.castArmor);
      const y = i%2===0 ? .085 : .127;
      mesh.beveledPlate([[x-.13,y,toe+.16],[x+.12,y,toe+.16],[x+.20,.28,toe-.025],[x-.20,.28,toe-.025]],.11,rib,MATERIAL.castArmor);
      if (lod<2) {
        const face = y => lerp(bend,crown,(y-.55)/.49)+.037;
        mesh.quad([left+.045,.66,face(.66)],[left+.113,.66,face(.66)],
          [left+.278,.87,face(.87)],[left+.21,.87,face(.87)],[.88,.44,.10],MATERIAL.paint);
        const head = face(.915);
        tube([x,.915,head-.034],[x,.915,head],.047,.035,steel,6);
      }
    }
    box(0,.97,4.543,width*.98,.12,.19,steel,.94,MATERIAL.castArmor);
    for (const side of [-1,1]) tube([side*1.31,.64,3.92],[side*1.48,.55,4.56],.105,.101,dark,8);
    checkpoint("hull");
    const forgehammer = profile === "forgehammer";
    const joint = [.63,1.93,-1.65], elbow = [.63,3.10+detail*.23,-2.50],
      wrist = [.63,3.39+detail*.19,forgehammer ? -3.92 : -4.17];
    box(joint[0],1.42,joint[2],.74,.37,.93,dark,.92,MATERIAL.castArmor);
    tube([joint[0],1.68,joint[2]],joint,.301,.262,rib);
    for (const [a,b] of [[joint,elbow],[elbow,wrist]]) {
      for (const side of [-1,1]) {
        tube([a[0]+side*.13,a[1],a[2]],[b[0]+side*.12,b[1],b[2]],.168,.124,steel,8,MATERIAL.castArmor);
        tube([a[0]+side*.22,a[1]-.12,a[2]],[b[0]+side*.22,b[1]-.13,b[2]],.051,.041,rib,8);
      }
      tube([b[0]-.253,b[1],b[2]],[b[0]+.253,b[1],b[2]],.185,.171,dark);
      if (lod===0) tube([b[0]+.251,b[1],b[2]],[b[0]+.276,b[1],b[2]],.106,.099,accent,8,MATERIAL.paint);
    }
    const [x,y,z] = wrist;
    tube(wrist,[x,y-.30,z],.103,.083,steel);
    box(x,y-.38,z,.265,.139,.16,rib,.84,MATERIAL.castArmor);
    const fingers = forgehammer ? 2 : 3;
    for (let i=0;i<fingers;i++) {
      const angle = i*TAU/fingers;
      const finger = (r,lift) => [x+Math.cos(angle)*r,y-lift,z+Math.sin(angle)*r];
      tube(finger(.105,.35),finger(.239,.55),.082,.062,rib,8,MATERIAL.castArmor);
      tube(finger(.239,.55),finger(.157,.81),.060,.031,steel,8,MATERIAL.trackSteel);
    }
    checkpoint("hull");
    if (forgehammer) {
      pitched(0,2.095,1.42,-.33,() => {
        box(0,-.34,.33,1.44,.67,1.08,dark);
        tube([0,0,.28],[0,0,1.79],.362,.314,steel,16,MATERIAL.castArmor);
        tube([0,0,.69],[0,0,1.14],.425,.398,rib,16,MATERIAL.castArmor);
        tube([0,0,1.17],[0,0,1.78],.406,.445,rib,16,MATERIAL.castArmor);
        tube([0,0,1.77],[0,0,1.91],.444,.436,heat,16,MATERIAL.platedSteel,false);
        tube([0,0,1.832],[0,0,1.841],.349,.34,dark,16);
      });
      if (rig) {
        rig.muzzle=[0,2.095+1.91*Math.sin(.33),1.42+1.91*Math.cos(.33)];
        rig.weaponPivot=[0,2.095,1.42];
        rig.restElevation=.33;
      }
    } else {
      for (const side of [-1,1]) pod(side*1.08,2.28,.50,-.10,2,2,side===-1);
      checkpoint("weapon");
      box(0,1.87,1.54,.58,.29,.57,dark,.88,MATERIAL.castArmor);
      for (const side of [-1,1]) {
        tube([side*.11,2.02,1.70],[side*.11,2.02,3.69],.091,.060,steel,10);
        tube([side*.11,2.02,3.45],[side*.11,2.02,3.72],.102,.082,heat,10);
      }
      box(.02,2.43,.18,.45,.18,.29,dark,.91,MATERIAL.castArmor);
      box(.02,2.48,.324,.254,.075,.025,[.23,.50,.62],1,MATERIAL.optics);
      checkpoint("turret");
    }
    checkpoint("weapon");
  } else if (profile === "goliath") {
    for (const side of [-1,1]) {
      const x=side*1.31, y=2.94, z=-3.11;
      box(x,1.41,-2.7,.70,.38,1.05,rib);
      const knee=[side*1.13,2.46,-3.23];
      tube([side*.66,1.60,-2.62],knee,.191,.179,dark,8,MATERIAL.castArmor);
      tube(knee,[x,y-.14,z],.149,.156,steel,8,MATERIAL.castArmor);
      tube([knee[0]-.18,knee[1],knee[2]],[knee[0]+.18,knee[1],knee[2]],.147,.138,rib,8);
      const segments = [24,16,8][lod];
      mesh.cylinder([x,y-.18,z],[x,y+.11,z],.697,.718,steel,MATERIAL.castArmor,segments,false);
      mesh.cylinder([x,y-.18,z],[x,y+.11,z],.565,.573,dark,MATERIAL.platedSteel,segments,false);
      for (let i=0;i<segments;i++) {
        const ring = (index,r) => [x+Math.cos(index*TAU/segments)*r,y+.11,z+Math.sin(index*TAU/segments)*r];
        mesh.quad(ring(i,.718),ring(i,.573),ring(i+1,.573),ring(i+1,.718),steel,MATERIAL.castArmor);
      }
      tube([x,y-.215,z],[x,y+.10,z],.172,.133,dark,14);
      const blades=lod===2 ? 5 : 8;
      for (let i=0;i<blades;i++) {
        const angle=(i+detail)*TAU/blades;
        const point = (radius,offset,height) => [x+radius*Math.cos(angle+offset),y+height,z+radius*Math.sin(angle+offset)];
        mesh.beveledPlate([point(.13,-.12,-.06),point(.551,-.31,-.028),point(.552,.125,-.025),point(.16,.22,-.008)],.033,rib);
      }
      if (lod===0) for (const angle of [.4,2.54,4.59]) {
        const dx=Math.cos(angle), dz=Math.sin(angle);
        tube([x+dx*.24,y-.151,z+dz*.24],[x+dx*.59,y-.151,z+dz*.59],.036,.052,dark,6);
        tube([x+dx*.646,y+.109,z+dz*.646],[x+dx*.646,y+.136,z+dz*.646],.043,.036,rib,6);
      }
      checkpoint("hull");
      pod(side*.94,2.23,-.68,-.11,3,2);
      checkpoint("turret");
    }
    box(0,1.87,1.53,1.02,.38,.72,steel);
    for (const offset of [-.12,.12]) {
      tube([offset,2.06,1.72],[offset,2.06,3.64],.09,.080,rib,12,MATERIAL.platedSteel,false);
      tube([offset,2.06,3.64],[offset,2.06,3.97],.080,.077,heat);
    }
    if (rig) {
      rig.muzzle=[-.12,2.06,3.97];
      rig.weaponPivot=[0,2.06,1.72];
      rig.restElevation=0;
    }
    checkpoint("weapon");
  } else if (profile === "cerberus") {
    box(0,1.36,-.54,2.31,.34,2.73,rib,.90,MATERIAL.castArmor);
    for (const side of [-1,1]) {
      tube([side*.68,1.63,-1.35],[side*.68,2.31,-.69],.215,.193,dark,8);
      tube([side*.48,1.59,.30],[side*.64,2.13,-.37],.092,.083,steel,8);
    }
    box(0,1.36,1.61,1.61,.29,1.32,rib,.79,MATERIAL.castArmor);
    box(0,1.58,1.65,1.36,.42,.90,steel,.77,MATERIAL.castArmor);
    box(0,1.69,2.10,.92,.19,.056,[.115,.242,.30],.87,MATERIAL.optics);
    for (const side of [-1,1]) box(side*.51,1.70,2.14,.22,.067,.031,glass,1,MATERIAL.glow);
    if (lod===0) for (const x of [-.30,0,.30]) box(x,1.70,2.136,.035,.15,.033,dark,.94);
    checkpoint("turret");
    for (const side of [-1,1]) pod(side*.71,2.17,-.44,-.39-detail*.12,4,3,side===-1);
    checkpoint("weapon");
  } else if (profile === "vigilant") {
    for (const side of [-1,1]) {
      tube([side*.36,2.045,1.37],[side*.48,2.33,4.25],.096,.059,steel,10);
      tube([side*.46,2.29,3.86],[side*.48,2.33,4.25],.106,.084,heat,10);
    }
    if (rig) {
      rig.muzzle=[-.48,2.33,4.25];
      rig.weaponPivot=[0,2.045,1.37];
      rig.restElevation=Math.atan2(.285,2.88);
    }
    checkpoint("weapon");
    for (const side of [-1,1]) pod(side*1.10,2.13,-.92,-.48,2,3);
    box(0,2.46,-.93,.52,.17,.49,dark,.87,MATERIAL.castArmor);
    tube([0,2.49,-.93],[0,3.08,-.93],.167,.131,dark,12);
    pitched(0,3.04,-.93,.26,() => {
      box(0,0,0,1.78,.73,.19,rib,.83,MATERIAL.castArmor);
      box(0,.069,.104,1.59,.553,.076,[.14,.28,.31],.90,MATERIAL.optics);
      if (lod<2) for (let i=0;i<9;i++) {
        box((i-4)*.145,.142,.147,.014,.397,.015,[.215,.352,.393],1);
      }
      for (const side of [-1,1]) {
        box(side*.735,.112,.145,.024,.446,.022,colorScale(glow,.74),1,MATERIAL.glow);
        box(0,.341+side*.246,.143,1.39,.018,.020,colorScale(glow,.66),1,MATERIAL.glow);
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
    tube([0,2.065,reach-.24],[0,2.065,reach],.13,.117,[.254,.216,.186]);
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
    tube([0,2.075,front-.22],[0,2.075,front],.29,.27,[.254,.216,.186]);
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

const SINGLE_TRACK_LAYOUT = [{center:0,geometry:IS09_TRACK_GEOMETRY}];
const CONCEPT_SINGLE_LAYOUT = [{center:0,geometry:CONCEPT_SINGLE}];
const TANDEM_TRACK_LAYOUT = [-2.26,2.26].map(center => ({center,geometry:TANDEM_TRACK_GEOMETRY}));

function vehicleTrackLayout(tandem,concept) {
  if (tandem) return concept ? CONCEPT_TANDEM : TANDEM_TRACK_LAYOUT;
  return concept ? CONCEPT_SINGLE_LAYOUT : SINGLE_TRACK_LAYOUT;
}

function trackShoePitch(geometry) {
  return (geometry.wheels.at(-1)*4+TAU*geometry.radius)/geometry.shoes;
}

function drawVehicleTracks(mesh,tandem,concept,lod,progress,checkpoint,shared = false) {
  const layout = vehicleTrackLayout(tandem,concept);
  for (const side of [-1,1]) {
    const x = side*1.235*IS09_HULL_SCALE[0];
    for (const {center,geometry} of layout) {
      const tank = {angle:0,groundY:0,track:progress*trackShoePitch(geometry)};
      const rig = shared && lod===0 ? {x,center,geometry,wheels:[]} : undefined;
      drawIS09Track(mesh,tank,[x,.012,center],side,lod,geometry,undefined,rig);
      checkpoint(rig);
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
    drawVehicleTracks(mesh,tandem,Boolean(concept),lod,detail*7,() => checkpoint("hull"));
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
    drawConceptSkirts(mesh,spec,lod);
    checkpoint("hull");
    drawConceptHullHardware(mesh,spec,lod,checkpoint);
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
    if (material === MATERIAL.armor || material === MATERIAL.platedSteel || material === MATERIAL.checkerPlate || material === MATERIAL.castArmor) {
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
    const vertices = mesh.vertices.slice();
    rig.parts = rig.parts.map(({start,end,...part}) => ({...part,vertices:vertices.subarray(start,end)}));
    cache[lod] = rig;
  }
  return cache[lod];
}

const sharedEnemyTracks = [];
const ENEMY_TRACK_PHASES = 6;
const TRACK_BIND_SCALE = 256;

function enemyTracks(unit,lod) {
  const {tandem,scale,concept} = unit.vehicle;
  const {geometry} = vehicleTrackLayout(tandem,concept).at(-1);
  const pitch = trackShoePitch(geometry);
  const distance = (unit.track ?? 0)/scale[2]/pitch;
  const phase = lod===0 ? Math.floor((distance-Math.floor(distance))*ENEMY_TRACK_PHASES) : 0;
  const key = ((Number(tandem)*2+Number(Boolean(concept)))*3+lod)*ENEMY_TRACK_PHASES+phase;
  let parts = sharedEnemyTracks[key];
  if (!parts) {
    parts = [];
    const mesh = new Mesh();
    let start = 0;
    drawVehicleTracks(mesh,tandem,Boolean(concept),lod,phase/ENEMY_TRACK_PHASES,rig => {
      const vertices = mesh.data.slice(start,mesh.length);
      if (rig) {
        rig.beltStart -= start;
        // Bind the running belt once per cached phase to the adjacent road wheels.
        rig.bind = new Uint16Array((vertices.length-rig.beltStart)/VERTEX_SIZE);
        for (let i=0;i<rig.bind.length;i++) {
          const z = vertices[rig.beltStart+i*VERTEX_SIZE+2]-rig.center;
          rig.bind[i] = Math.round(trackOffsetWeight(rig.geometry.wheels,z)*TRACK_BIND_SCALE);
        }
        for (const wheel of rig.wheels) {
          wheel.start -= start;
          wheel.boltsStart -= start;
          wheel.end -= start;
        }
      }
      parts.push({vertices,rig});
      start = mesh.length;
    },true);
    sharedEnemyTracks[key] = parts;
  }
  return parts;
}

function enemyHullPose(unit,time,hull) {
  const up = hull[1], base = tankRideHeight(unit,time);
  return [hull,[unit.x-up[0]*.55,base+.55-up[1]*.55,unit.z-up[2]*.55]];
}

function enemyPose(unit,time,rig,basis = tankBasis(unit),visual = false) {
  const [hull,origin] = enemyHullPose(unit,time,basis), up = hull[1];
  const place = (axes,offset,[x,y,z]) => offset.map((v,i) => v+x*axes[0][i]+y*axes[1][i]+z*axes[2][i]);
  const yaw = unit.aim-unit.angle, cos = Math.cos(yaw), sin = Math.sin(yaw);
  const turret = [hull[0].map((v,i) => v*cos-hull[2][i]*sin),up,hull[2].map((v,i) => v*cos+hull[0][i]*sin)];
  const turretZ = IS09_TURRET_OFFSET*unit.vehicle.scale[2];
  const turretOrigin = origin.map((v,i) => v+(hull[2][i]-turret[2][i])*turretZ);
  const pitch = (unit.elevation ?? 0)-rig.restElevation, cp=Math.cos(pitch), sp=Math.sin(pitch);
  const [x,z] = forward(unit.aim);
  const weapon = [[z,0,-x],[-x*sp,cp,-z*sp],[x*cp,sp,z*cp]];
  const mount = place(turret,turretOrigin,rig.weaponPivot);
  // The rendered recovery has weight; firing and hit queries keep their original pose.
  const recoil = visual ? vehicleRecoil(time,unit.lastShot,unit.chassis ? .21 : .17)*(unit.chassis ? .31*unit.recoilScale : .12) :
    Math.max(0,1-(time-(unit.lastShot ?? -1))*12)*.12;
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

function deformEnemyTrack(data,start,rig,offsets,travel) {
  for (let i=0;i<rig.wheels.length;i++) {
    const {start:wheelStart,end,boltsStart,y,z,wheelRadius} = rig.wheels[i];
    const lift = offsets?.[i] ?? 0;
    if (!travel && !lift) continue;
    const rotateStart = travel ? boltsStart : end;
    if (lift) {
      for (let j=start+wheelStart;j<start+rotateStart;j+=VERTEX_SIZE) data[j+1] += lift;
    }
    if (travel) {
      const c = Math.cos(travel/wheelRadius), s = Math.sin(travel/wheelRadius);
      for (let j=start+boltsStart;j<start+end;j+=VERTEX_SIZE) {
        const dy = data[j+1]-y, dz = data[j+2]-z, ny = data[j+7], nz = data[j+8];
        data[j+1] = y+lift+c*dy-s*dz;
        data[j+2] = z+s*dy+c*dz;
        data[j+7] = c*ny-s*nz;
        data[j+8] = s*ny+c*nz;
      }
    }
  }
  if (offsets) {
    for (let i=0,j=start+rig.beltStart;i<rig.bind.length;i++,j+=VERTEX_SIZE) {
      data[j+1] += trackOffsetAt(offsets,rig.bind[i]/TRACK_BIND_SCALE);
    }
  }
}

function appendEnemyPart(mesh,vertices,[[right,up,front],origin],sections,fracture,scale,track,offsets,travel) {
  const offset = mesh.length;
  mesh.append(vertices);
  const {data} = mesh;
  const deformed = track && (offsets || travel);
  if (deformed) deformEnemyTrack(data,offset,track,offsets,travel);
  for (let i=offset;i<mesh.length;i+=VERTEX_SIZE) {
    let x=data[i], y=data[i+1], z=data[i+2];
    let nx=data[i+6], ny=data[i+7], nz=data[i+8];
    if (scale) {
      x*=scale[0]; y*=scale[1]; z*=scale[2];
      nx/=scale[0]; ny/=scale[1]; nz/=scale[2];
      const norm = Math.sqrt(nx*nx+ny*ny+nz*nz) || 1;
      nx/=norm; ny/=norm; nz/=norm;
      data[i+10]=x;
      data[i+11]=deformed ? vertices[i-offset+1]*scale[1] : y;
      data[i+12]=deformed ? vertices[i-offset+2]*scale[2] : z;
    }
    for (let axis=0;axis<3;axis++) {
      data[i+axis]=origin[axis]+right[axis]*x+up[axis]*y+front[axis]*z;
      data[i+6+axis]=right[axis]*nx+up[axis]*ny+front[axis]*nz;
    }
  }
  if (sections) sections.ranges.push({start:offset,end:mesh.length,fracture});
}

function drawGeneratedEnemy(mesh,unit,time,lod,sections,surface,damage) {
  const rig = enemyMesh(unit,lod), basis = tankBasis(unit);
  const visual = visualTankBasis(unit,time,damage,basis), pose = enemyPose(unit,time,rig,visual,true);
  const scale = unit.vehicle.scale, pulse = vehicleDamagePulse(damage,time);
  if (rig.sharedTracks) {
    const start = mesh.length;
    const trackPose = visual===basis ? pose.hull : enemyHullPose(unit,time,basis);
    const contact = lod===0 ? vehicleTrackContact(unit,surface,basis) : undefined;
    const travel = (unit.track ?? 0)/scale[2];
    for (const {vertices,rig:track} of enemyTracks(unit,lod)) {
      const offsets = track && trackWheelOffsets(contact,track.x,track.center,track.geometry,...scale);
      appendEnemyPart(mesh,vertices,trackPose,sections,false,scale,track,offsets,travel);
    }
    finishVehicleDamage(mesh,start,damage,pulse,false,scale);
  }
  for (const {kind,vertices,fracture} of rig.parts) {
    const start = mesh.length;
    appendEnemyPart(mesh,vertices,pose[kind],sections,fracture);
    if (sections) sections.ranges[sections.ranges.length-1].kind = kind;
    finishVehicleDamage(mesh,start,damage,pulse,unit.hover,scale,kind==="weapon");
  }
}

