"use strict";

const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const runtime = join(__dirname,"..","dist");
const context = vm.createContext({assert,btoa,atob});
for (const name of ["world","spatial","maps","particles","render","combat","hdr-environment"]) {
  vm.runInContext(readFileSync(join(runtime,name+".js"),"utf8"),context,{filename:name+".js"});
}

test("graphics presets use the reference defaults and restore validated custom settings", () => {
  vm.runInContext(`{
    const stored = new Map([[RENDER_QUALITY_STORAGE_KEY,"invalid"]]);
    globalThis.localStorage = {getItem:key => stored.get(key),setItem:(key,value) => stored.set(key,value)};
    assert.equal(getPlayerRenderQuality().preset,"high");
    const quality = savePlayerRenderQuality({preset:"custom",resolutionScale:.85,shadowScale:0,
      reflectionScale:100,postProcessing:false});
    assert.deepEqual(quality,{preset:"custom",volumetricLight:false,ambientOcclusion:"off",authoredBaseColor:false,
      colorGrade:"off",toneMapping:"shoulder",bloomStrength:0,resolutionScale:.85,shadowScale:0,reflectionScale:.43,postProcessing:false,
      antiAliasing:false,textureFilter:"trilinear",forestScale:1,grassDensity:1,viewDistanceScale:1,lodScale:1,
      shadowReach:1,localLights:4,particleDensity:1,floodHaze:true,textureSize:256,terrainDetail:true,waterDetail:true,environmentLighting:false,hdrScene:false,environmentMap:false});
    playerRenderQuality = undefined;
    assert.deepEqual(getPlayerRenderQuality(),quality);
    assert.equal(resolveRenderQuality({preset:"__proto__"}).preset,"high");
    assert.equal(resolveRenderQuality({preset:{toString:null}}).preset,"high");
    assert.equal(resolveRenderQuality({preset:"ultra",shadowScale:0}).shadowScale,2);
    assert.equal(resolveRenderQuality({preset:"custom",environmentLighting:true}).environmentLighting,true);
    assert.equal(resolveRenderQuality({preset:"high",environmentLighting:true}).environmentLighting,false);
    localStorage.setItem = () => { throw new Error("storage disabled"); };
    assert.equal(savePlayerRenderQuality({preset:"low"}).shadowScale,0);
    assert.equal(getPlayerRenderQuality().preset,"low");
  }`,context);
});

test("particle density filters a stable ambient subset and keeps combat cues", () => {
  vm.runInContext(`{
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      quality:resolveRenderQuality(),zoom:[1,1],particleData:new Float32Array(24*11)
    });
    const camera = {eye:[0,0,0],front:[0,0,1],right:[1,0,0],up:[0,1,0]};
    const particles = new ParticleSystem({},12,randomFrom(19));
    for (const [type,seed] of [["dust",8],["droplet",55],["muzzle",56],["smoke",60]]) {
      particles.add(type,[0,0,5],[0,1,0],.1,1,[1,1,1]);
      particles.live.at(-1).seed = seed;
    }
    const before = JSON.stringify(particles.live);
    assert.deepEqual(renderer.collectParticles(particles.live,camera,false),{alpha:18,total:24});
    renderer.quality = resolveRenderQuality({preset:"custom",particleDensity:.4,floodHaze:false});
    assert.equal(renderer.quality.floodHaze,false);
    assert.deepEqual(renderer.collectParticles(particles.live,camera,false),{alpha:12,total:18});
    assert.deepEqual([renderer.particleData[9],renderer.particleData[6*11+9],renderer.particleData[12*11+9]],[8,60,56]);
    assert.deepEqual(renderer.collectParticles(particles.live,camera,true),{alpha:0,total:6});
    assert.equal(JSON.stringify(particles.live),before);
  }`,context);
});

test("vehicle detonations preserve a flash and shockwave under particle pressure", () => {
  vm.runInContext(`{
    const particles = new ParticleSystem({ground:[.3,.3,.3]},64,randomFrom(19));
    particles.floorAt = () => 0;
    particles.surface = () => "pavement";
    for (let i=0;i<particles.capacity;i++) particles.add("spark",[0,0,10],[0,0,0],.1,1,[1,1,1]);
    particles.explosion([0,1.35,10],false,true);
    const flash = particles.live.find(p => p.type === "detonation");
    const wave = particles.live.find(p => p.type === "blastWave");
    assert.ok(flash.style.light && wave.style.surface);
    assert.equal(particles.live.length,particles.capacity);
    assert.equal(particles.free.length,0);
    const size = particleSize(wave), opacity = particleOpacity(wave);
    particles.update(.2);
    assert.ok(particleSize(wave) > size*2);
    assert.ok(particleOpacity(wave) < opacity);
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      quality:resolveRenderQuality({preset:"low"}),zoom:[1,1],particleData:new Float32Array(2*6*11)
    });
    const camera = {eye:[0,1,0],front:[0,0,1],right:[1,0,0],up:[0,1,0]};
    assert.deepEqual(renderer.collectParticles([flash,wave],camera,false),{alpha:0,total:12});
    particles.explosion([0,1.35,10],false);
    assert.equal(particles.live.filter(p => p.type === "detonation").length,1);
    assert.equal(particles.live.filter(p => p.type === "blastWave").length,1);
  }`,context);
});

test("cannon and Pulse preserve distinct muzzle, contact and tracer shapes", () => {
  vm.runInContext(`{
    const particles = new ParticleSystem({ground:[.3,.3,.3]},96,randomFrom(19));
    const point = [0,1,10], incoming = [0,0,1], normal = [0,0,-1];
    const [cannon,pulse] = WEAPONS;
    particles.muzzle(point,incoming,cannon.color,false,false,cannon.effect);
    particles.muzzle(point,incoming,pulse.hostileColor,true,true,pulse.effect);
    particles.impact(point,normal,"armor",incoming,pulse.hostileColor,true,pulse.effect);
    assert.equal(particles.live.find(p => p.type==="cannonFlash").style.oriented,true);
    assert.equal(particles.live.find(p => p.type==="pulseFlash").color,pulse.hostileColor);
    const impact = particles.live.find(p => p.type==="pulseImpact");
    assert.equal(impact.normal,normal);
    assert.equal(impact.style.ambient,undefined);
    assert.equal(particles.live.filter(p => p.type==="ion").length,1);

    const cylinders = [], fins = [];
    const mesh = {cylinder:(...args) => cylinders.push(args),triangle:(...args) => fins.push(args)};
    const shot = {x:0,y:1,z:10,bearing:incoming,color:cannon.color,weapon:cannon,traveled:1.75};
    drawProjectile(mesh,shot,0);
    assert.equal(cylinders[0][0][2],8.25);
    assert.equal(cylinders.length,4);
    cylinders.length = 0;
    drawProjectile(mesh,{...shot,enemy:true,color:cannon.hostileColor},0);
    assert.equal(cylinders.length,5);
    assert.ok(cylinders[1][0][2]>cylinders[0][1][2]);
    drawProjectile(mesh,{...shot,weapon:pulse,color:pulse.color},0);
    assert.equal(fins.length,5);
    fins.length = 0;
    drawProjectile(mesh,{...shot,enemy:true,weapon:pulse,color:pulse.hostileColor},0);
    assert.equal(fins.length,3);
  }`,context);
});

test("special weapons keep separate impact cues and a bounded rail mesh", () => {
  vm.runInContext(`{
    const point = [0,1,10], normal = [0,1,0];
    for (const [index,type] of [[2,"blastWave"],[3,"pulseImpact"],[4,"detonation"],[5,"ice"]]) {
      const weapon = WEAPONS[index];
      const particles = new ParticleSystem({ground:[.3,.3,.3]},96,randomFrom(19));
      particles.weaponImpact(weapon,point,normal,weapon.hostileColor);
      const effect = particles.live.find(p => p.type===type);
      assert.ok(effect);
      const tint = effect.color[1]/weapon.hostileColor[1];
      assert.ok(Math.abs(effect.color[0]-weapon.hostileColor[0]*tint)<1e-8);
    }
    const friendly = new Mesh(), hostile = new Mesh();
    const rail = WEAPONS[3], origin = [0,1,0], end = [0,1,100];
    drawRailEffect(friendly,origin,end,rail.color,1,0);
    drawRailEffect(hostile,origin,end,rail.hostileColor,1,0,true);
    assert.ok(hostile.length>0 && hostile.length<friendly.length);
    assert.ok(friendly.length/VERTEX_SIZE/3<240);
  }`,context);
});

test("geometry detail shifts terrain and vegetation LOD without moving props", () => {
  vm.runInContext(`{
    const chunk = {min:[0,0,51],max:[1,1,52],
      ground:[{first:0,count:3},{first:10,count:3},{first:20,count:3}],
      props:{first:30,count:3},details:{first:40,count:3},
      vegetation:[{first:50,count:3},{first:60,count:3},{first:70,count:3}]};
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      quality:resolveRenderQuality(),staticTree:{visit(visible,draw) { if (visible(chunk)) draw(chunk); }}
    });
    const selected = () => renderer.staticRanges([],[0,0,0],[54,126],54).map(range => range.first);
    assert.deepEqual(selected(),[0,30,40,50]);
    renderer.quality = resolveRenderQuality({preset:"custom",lodScale:.7});
    assert.deepEqual(selected(),[10,30,60]);
  }`,context);
});

test("shadow reach scales the light-space box and snaps the center at that scale", () => {
  vm.runInContext(`{
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      quality:resolveRenderQuality(),shadow:{width:2048},eye:[0,6,0],front:[0,0,1],
      lightRight:[1,0,0],lightUp:[0,0,1],sun:[0,1,0]
    });
    const distantCaster = {min:[49,0,24],max:[51,2,26]};
    const nearCaster = {min:[10,0,14],max:[12,2,16]};
    assert.ok(boundsInPlanes(distantCaster,renderer.shadowProjection().planes));
    renderer.quality = resolveRenderQuality({preset:"custom",shadowReach:.65});
    const projection = renderer.shadowProjection(), step = 116*.65/2048;
    assert.equal(boundsInPlanes(distantCaster,projection.planes),false);
    assert.ok(boundsInPlanes(nearCaster,projection.planes));
    assert.equal(projection.center[1],Math.round(25*.65/step)*step);
    assert.equal(projection.planes[0][3]+projection.planes[1][3],116*.65);
  }`,context);
});

test("local light budgets choose nearby fixtures and keep the player headlamp", () => {
  vm.runInContext(`{
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      quality:resolveRenderQuality({preset:"custom",localLights:1}),
      eye:[0,6,0],surface:{heightAt:() => .5},terrainFixtures:[
        {point:[3,2,0],color:[1,0,0],prop:{hp:0}},
        {point:[9,2,0],color:[0,1,0]}
      ],
      floods:[{point:[0,10,5],strength:.6},{point:[0,10,2],strength:.4}],
      editorMoves:new Map([["moved",[-6,0,0]]]),floodData:new Float32Array(12),profileFrame:{counts:{}}
    });
    const player = {x:0,z:0,angle:0,groundY:0,jump:{stage:"ground"}};
    renderer.setPointLights([{id:"moved",x:8,z:0,height:1.5,color:[0,0,1]}]);
    assert.deepEqual(renderer.fixtures.at(-1).point,[8,2,0]);
    renderer.focusLights(player);
    assert.deepEqual(renderer.lightPoints.slice(0,3),[2,2,0]);
    assert.deepEqual(renderer.lightColors.slice(0,3),[0,0,1]);
    assert.ok(renderer.lightPoints.slice(3).every(value => value===0));
    assert.equal(renderer.floodData[2],2);
    assert.deepEqual(renderer.profileFrame.counts,{fixtureLights:1,floodLights:1});
    const headlamp = renderer.headlamp;
    renderer.quality = resolveRenderQuality({preset:"custom",localLights:0});
    renderer.focusLights(player);
    assert.ok(renderer.lightColors.every(value => value===0));
    assert.ok(renderer.floodData.every(value => value===0));
    assert.deepEqual(renderer.headlamp,headlamp);
    renderer.setPointLights([]);
    assert.equal(renderer.fixtures,renderer.terrainFixtures);
  }`,context);
});

test("standalone edge smoothing reuses the scene target when bloom is switched on or off", () => {
  vm.runInContext(`{
    const allocated = [], deleted = [];
    const quality = (postProcessing,antiAliasing) => resolveRenderQuality({preset:"custom",postProcessing,antiAliasing});
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      gl:{activeTexture(){}},quality:quality(false,true),composite:{},bloom:{},postSize:"",
      createRenderTarget(width,height,filter,depth = true) {
        const target = {width,height,depth};
        allocated.push(target);
        return target;
      },
      deleteRenderTarget: target => deleted.push(target)
    });
    renderer.preparePost(640,360);
    const scene = renderer.post.scene;
    assert.deepEqual(allocated,[scene]);
    renderer.applyRenderQuality(quality(true,true));
    renderer.preparePost(640,360);
    assert.equal(renderer.post.scene,scene);
    assert.equal(allocated.length,3);
    assert.deepEqual(deleted,[]);
    renderer.applyRenderQuality(quality(true,false));
    renderer.preparePost(640,360);
    assert.equal(allocated.length,3);
    renderer.applyRenderQuality(quality(false,true));
    renderer.preparePost(640,360);
    assert.equal(renderer.post.scene,scene);
    assert.deepEqual(deleted,allocated.slice(1));
    renderer.applyRenderQuality(quality(false,false));
    assert.equal(renderer.post,null);
    assert.equal(deleted.at(-1),scene);
  }`,context);
});

test("standalone edge smoothing can use the scene target when bloom targets are unavailable", () => {
  vm.runInContext(`{
    const deleted = [];
    let attempts = 0;
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      gl:{activeTexture(){}},quality:resolveRenderQuality({preset:"custom",colorGrade:"off"}),composite:{},bloom:{},postSize:"",
      createRenderTarget(width,height,filter,depth = true) {
        attempts++;
        return depth ? {width,height} : null;
      },
      deleteRenderTarget: target => deleted.push(target)
    });
    renderer.preparePost(640,360);
    assert.equal(renderer.post,null);
    assert.equal(deleted.length,1);
    renderer.preparePost(640,360);
    assert.equal(attempts,3);
    renderer.applyRenderQuality(resolveRenderQuality({preset:"custom",antiAliasing:true}));
    renderer.preparePost(640,360);
    assert.ok(renderer.post.scene);
    assert.equal(renderer.post.vertical,undefined);
    assert.equal(attempts,6);
  }`,context);
});

test("environment cubes preserve highlights, filter rough reflections and follow the map palette", () => {
  vm.runInContext(`{
    const sky = [.6,.6,.6], ground = [.2,.2,.2], sun = [1,0,0], sunlight = [1,1,1];
    const {sharp,rough,rangeLog} = buildEnvironmentCube(sky,ground,sun,sunlight);
    assert.deepEqual(buildEnvironmentCube(sky,ground,sun,sunlight),{sharp,rough,rangeLog});
    const peak = face => Math.max(...face.filter((value,index) => index%4===0));
    assert.equal(sharp.length,6);
    assert.equal(sharp[0].length,32*32*4);
    assert.ok(peak(sharp[0])*4/255>1);
    assert.ok(peak(sharp[0])>peak(rough[0]));
    assert.ok(peak(sharp[1])*4/255<1);

    const deleted = [], uploads = [];
    const gl = {
      TEXTURE_CUBE_MAP_POSITIVE_X:0x8515,
      createTexture:() => ({}),activeTexture() {},bindTexture() {},texParameteri() {},
      texImage2D:target => uploads.push(target),deleteTexture:texture => deleted.push(texture)
    };
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      gl,environmentMapScene:{},quality:resolveRenderQuality({preset:"custom",environmentMap:true}),
      prepareSurfaceTextures() {},applyTextureFiltering() {}
    });
    renderer.setEnvironment(missions[0]);
    const original = renderer.environmentMaps;
    assert.equal(uploads.length,12);
    renderer.setEnvironment({...missions[0],exposure:1});
    assert.equal(renderer.environmentMaps,original);
    assert.equal(uploads.length,12);
    renderer.setEnvironment(missions[1]);
    assert.notEqual(renderer.environmentMaps,original);
    assert.equal(uploads.length,24);
    assert.deepEqual(deleted,[original.sharp,original.rough]);
    const replacement = renderer.environmentMaps;
    renderer.applyRenderQuality(resolveRenderQuality({preset:"custom"}));
    assert.equal(renderer.environmentMaps,undefined);
    assert.deepEqual(deleted.slice(2),[replacement.sharp,replacement.rough]);
    const panorama = packMapPanorama({...bakeEnvironmentCube(() => [2,1,.5],HDR_RANGE_LOG),
      width:64,height:32,exposure:0},"sunset.hdr");
    renderer.applyRenderQuality(resolveRenderQuality({preset:"high"}));
    renderer.setEnvironment({...missions[0],environmentPanorama:panorama});
    assert.equal(renderer.environmentMaps.rangeLog,HDR_RANGE_LOG);
    const authored = renderer.environmentMaps;
    const reflectionProbe = {id:"probe",x:2,z:5,width:10,depth:12,height:8};
    renderer.surface = {heightAt:() => 3};
    renderer.setEnvironment({...missions[1],environmentPanorama:panorama,reflectionProbe});
    assert.deepEqual(renderer.probeBounds,{id:"probe",center:[2,7,5],halfSize:[5,4,6]});
    assert.equal(renderer.environmentMaps,authored);
    renderer.applyRenderQuality(resolveRenderQuality({preset:"low"}));
    assert.equal(renderer.environmentMaps,undefined);
    renderer.applyRenderQuality(resolveRenderQuality({preset:"high"}));
    assert.equal(renderer.environmentMaps.rangeLog,HDR_RANGE_LOG);
    renderer.setEnvironment(missions[0]);
    assert.equal(renderer.environmentMaps,undefined);
  }`,context);
});

test("Radiance RGBE import keeps bright values, decodes runs and rejects truncated rows", () => {
  vm.runInContext(String.raw`{
    const fixture = (height,width,rows) => Uint8Array.from([
      ...Array.from("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y "+height+" +X "+width+"\n",character => character.charCodeAt(0)),
      ...rows.flat()
    ]);
    const row = [2,2,0,8,136,128,136,64,136,32,136,131];
    const bytes = fixture(4,8,[row,row,row,row]);
    const image = readRadianceHdr(bytes);
    assert.deepEqual(sampleRadiancePanorama(image,[0,0,1]),[4,2,1]);
    const baked = importHdrEnvironment(bytes,-1);
    const decoded = 2**(baked.sharp[0][0]/255*baked.rangeLog)-1;
    assert.ok(Math.abs(decoded-2)<.06);
    assert.equal(baked.width,8);
    assert.equal(baked.exposure,-1);
    assert.throws(() => readRadianceHdr(bytes.slice(0,-1)),/incomplete/);
    const invalid = row.slice();
    invalid[4] = 137;
    assert.throws(() => readRadianceHdr(fixture(4,8,[invalid,row,row,row])),/corrupt/);
    assert.throws(() => readRadianceHdr(fixture(4,12,[])),/2:1/);
    assert.throws(() => importHdrEnvironment(bytes,9),/HDR panorama exposure/);
    const flat = fixture(1,2,[[128,64,32,129,1,1,1,1]]);
    assert.deepEqual(Array.from(readRadianceHdr(flat).pixels),[128,64,32,129,128,64,32,129]);
  }`,context);
});

test("HDR scene targets are reused and fall back when allocation fails", () => {
  vm.runInContext(`{
    const halfFloat = 0x8d61, deleted = [], attempts = [];
    let halfFloatAvailable = true;
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      gl:{activeTexture() {},getExtension(name) {
        return name==="OES_texture_half_float" ? {HALF_FLOAT_OES:halfFloat} : {};
      }},
      fragmentPrecision:"highp",bloom:{},postSize:"",
      quality:resolveRenderQuality({preset:"custom",postProcessing:false,hdrScene:true}),
      createComposite(hdr) { return {hdr}; },
      createRenderTarget(width,height,filter,depth = true,type = null) {
        const hdr = type===halfFloat;
        attempts.push(hdr);
        return hdr && !halfFloatAvailable ? null : {width,height,depth,hdr};
      },
      deleteRenderTarget: target => deleted.push(target)
    });
    renderer.preparePost(640,360);
    assert.deepEqual(attempts,[true]);
    assert.equal(renderer.sceneColorFormat(),"rgba16f");
    const hdr = renderer.post.scene;
    renderer.applyRenderQuality(resolveRenderQuality({preset:"custom",hdrScene:true}));
    renderer.preparePost(640,360);
    assert.equal(renderer.post.scene,hdr);
    assert.deepEqual(attempts,[true,false,false]);
    halfFloatAvailable = false;
    renderer.preparePost(1280,720);
    assert.ok(deleted.includes(hdr));
    assert.equal(renderer.sceneColorFormat(),"rgba8");
    const attemptsAfterFallback = attempts.length;
    renderer.preparePost(1280,720);
    assert.equal(attempts.length,attemptsAfterFallback);
    renderer.applyRenderQuality(resolveRenderQuality({preset:"custom",postProcessing:false,hdrScene:true}));
    renderer.preparePost(1280,720);
    assert.equal(renderer.sceneColorFormat(),"canvas");
    assert.equal(renderer.post,null);
  }`,context);
});

test("quality transitions retire replaced targets and reuse unchanged targets", () => {
  vm.runInContext(`{
    const deleted = [], created = [];
    const shadow = {}, reflection = {}, post = {scene:{},horizontal:{},vertical:{}};
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      quality:resolveRenderQuality(),shadow,reflection,post,shadowCapable:true,hasShadows:true,
      postSize:"20x20",reflectionSize:"10x10",reflectionActive:true,
      deleteRenderTarget: target => deleted.push(target),applyTextureFiltering() {},prepareSurfaceTextures() {},
      createShadowMap(scale) {
        created.push(scale);
        return {scale};
      }
    });
    renderer.applyRenderQuality(resolveRenderQuality({preset:"custom",resolutionScale:.7}));
    assert.deepEqual(deleted,[]);
    assert.equal(renderer.shadow,shadow);
    renderer.applyRenderQuality(resolveRenderQuality({preset:"low"}));
    assert.deepEqual(deleted,[shadow,reflection,post.scene,post.horizontal,post.vertical]);
    assert.equal(renderer.hasShadows,false);
    assert.equal(renderer.reflection,null);
    assert.equal(renderer.reflectionActive,false);
    assert.equal(renderer.post,null);
    assert.equal(renderer.postSize,"");
    renderer.applyRenderQuality(resolveRenderQuality({preset:"medium"}));
    assert.equal(renderer.hasShadows,true);
    assert.deepEqual(created,[.5]);
    renderer.applyRenderQuality(resolveRenderQuality({preset:"medium"}));
    assert.deepEqual(created,[.5]);
  }`,context);
});

test("texture resolution replaces the material textures and retains the foliage atlas", () => {
  vm.runInContext(`{
    const uploads = [], deleted = [];
    let remaining = Infinity, sequence = 0;
    const gl = {
      createTexture() { return remaining-- > 0 ? ++sequence : null; },
      activeTexture(){},bindTexture(){},texParameteri(){},generateMipmap(){},
      texImage2D(target,level,format,width,height) { uploads.push([width,height]); },
      deleteTexture(texture) { deleted.push(texture); }
    };
    const renderer = Object.assign(Object.create(Renderer.prototype),{
      gl,grain:"prior-grain",surfaceDetail:"prior-detail",leafMask:"foliage",textureSize:256,
      quality:resolveRenderQuality()
    });
    renderer.applyRenderQuality(resolveRenderQuality({preset:"custom",textureSize:128}));
    assert.deepEqual(uploads,[[128,128],[128,128]]);
    assert.deepEqual(deleted,["prior-grain","prior-detail"]);
    assert.equal(renderer.textureSize,128);
    assert.equal(renderer.leafMask,"foliage");
    const grain = renderer.grain, detail = renderer.surfaceDetail;
    renderer.applyRenderQuality(resolveRenderQuality({preset:"custom",textureSize:128,waterDetail:false}));
    assert.equal(uploads.length,2);
    remaining = 1;
    renderer.applyRenderQuality(resolveRenderQuality({preset:"high"}));
    assert.equal(renderer.textureSize,128);
    assert.equal(renderer.grain,grain);
    assert.equal(renderer.surfaceDetail,detail);
    assert.deepEqual(deleted,["prior-grain","prior-detail",3]);
  }`,context);
});

test("texture quality changes existing texture parameters and falls back without anisotropy", () => {
  vm.runInContext(`{
    const calls = [], extension = {MAX_TEXTURE_MAX_ANISOTROPY_EXT:17,TEXTURE_MAX_ANISOTROPY_EXT:18};
    let supported = true;
    const gl = {TEXTURE0:0,TEXTURE_2D:1,TEXTURE_MIN_FILTER:2,LINEAR_MIPMAP_NEAREST:3,LINEAR_MIPMAP_LINEAR:4,
      activeTexture(){},bindTexture(target,texture){calls.push(texture);},
      getExtension(){return supported ? extension : null;},getParameter(){return 2;},
      texParameteri(...args){calls.push(args);},texParameterf(...args){calls.push(args);}
    };
    const renderer = Object.assign(Object.create(Renderer.prototype),{gl,grain:"grain",surfaceDetail:"surface",leafMask:"leaf"});
    renderer.applyTextureFiltering("anisotropic");
    assert.equal(renderer.textureFilter,"anisotropic");
    assert.deepEqual(calls,["grain",[1,2,4],[1,18,2],"surface",[1,2,4],[1,18,2],"leaf",[1,2,4],[1,18,2]]);
    calls.length = 0;
    renderer.applyTextureFiltering("bilinear");
    assert.deepEqual(calls,["grain",[1,2,3],[1,18,1],"surface",[1,2,3],[1,18,1],"leaf",[1,2,3],[1,18,1]]);
    supported = false;
    renderer.anisotropyExtension = undefined;
    calls.length = 0;
    renderer.applyTextureFiltering("anisotropic");
    assert.equal(renderer.textureFilter,"trilinear");
    assert.deepEqual(calls,["grain",[1,2,4],"surface",[1,2,4],"leaf",[1,2,4]]);
  }`,context);
});

test("sun shafts and ambient occlusion share depth but can be selected independently", () => {
  vm.runInContext(`{
    for (const preset of ["low","medium","high","ultra"]) {
      const quality = resolveRenderQuality({preset});
      const detailed = preset==="high" || preset==="ultra";
      assert.equal(quality.volumetricLight,detailed);
      assert.equal(quality.ambientOcclusion,detailed ? "high" : "off");
    }
    function prepare(settings,depth,shadow) {
      const renderer = Object.assign(Object.create(Renderer.prototype),{
        quality:resolveRenderQuality({preset:"custom",postProcessing:false,...settings}),
        gl:{activeTexture(){},getExtension:() => depth},fragmentPrecision:"highp",
        ambientProgram:{},composite:{},shadow,postSize:"",
        createRenderTarget(width,height,filter,mode) {
          return {width,height,sampledDepth:mode==="texture"};
        }
      });
      renderer.preparePost(640,360);
      return renderer.post;
    }
    const shafts = {volumetricLight:true};
    const ao = {ambientOcclusion:"low"};
    assert.equal(prepare(shafts,true,{}).ao.width,320);
    assert.equal(prepare(ao,true,null).ao.width,160);
    assert.equal(prepare({...shafts,...ao},true,{}).ao.width,320);
    assert.equal(prepare(shafts,true,null),null);
    assert.equal(prepare(shafts,false,{}),null);
    assert.equal(prepare(ao,false,{}),null);
  }`,context);
});

test("forest presets opt into filmic HDR while custom and low quality stay optional", () => {
  vm.runInContext(`{
    for (const preset of ["high","ultra"]) {
      const quality = resolveRenderQuality({preset});
      assert.equal(quality.hdrScene,true);
      assert.equal(quality.toneMapping,"aces");
      assert.equal(quality.ambientOcclusion,"high");
    }
    assert.equal(resolveRenderQuality({preset:"low"}).hdrScene,false);
    assert.equal(resolveRenderQuality({preset:"custom"}).hdrScene,false);
  }`,context);
});

test("energy shells expand, slow down and release pooled particles", () => {
  vm.runInContext(`{
    const particles = new ParticleSystem({ground:[.3,.3,.3]},100,randomFrom(43));
    particles.surface = () => "earth";
    particles.floorAt = () => 0;
    particles.weaponImpact(WEAPONS[4],[0,2,10],[0,1,0]);
    const shell = particles.live.find(p => p.type==="shell");
    const rings = particles.live.filter(p => p.type==="orbit");
    assert.equal(rings.length,2);
    assert.ok(dot(rings[0].normal,rings[1].normal)<.9);
    assert.equal(particles.live.filter(p => p.type==="comet").length,22);
    const start = particleSize(shell);
    particles.update(.2);
    const mid = particleSize(shell);
    particles.update(.2);
    assert.ok(particleSize(shell)>mid && particleSize(shell)-mid<mid-start);
    assert.ok(particleOpacity(shell)<shell.opacity);
    for (let i=0;i<120;i++) particles.update(1/60);
    assert.equal(particles.free.length,particles.capacity);
  }`,context);
});

test("forest buffers retain the Estuary working set at Ultra without increasing Low", () => {
  vm.runInContext(`{
    for (const [preset,mib] of [["low",24],["medium",48],["high",64],["ultra",80]]) {
      const quality = resolveRenderQuality({preset});
      assert.equal(forestBufferBudget(quality),mib*1024*1024);
    }
    assert.equal(forestBufferBudget({forestScale:1.15}),80*1024*1024);
  }`,context);
});
