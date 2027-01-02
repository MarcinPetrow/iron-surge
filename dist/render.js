"use strict";

const ENVIRONMENT_CUBE_SIZE = 32;
const ENVIRONMENT_RADIANCE_RANGE = 4;
const ENVIRONMENT_CUBE_BYTES = 2*6*ENVIRONMENT_CUBE_SIZE**2*4;
const DISABLED_PROBE_HALF_SIZE = [0,0,0];
const PAVING_ROUGHNESS = Object.freeze({base:.71,gritGain:.19});
const SURFACE_COLOR_SIZE = 128;
const SURFACE_COLOR_BYTES = (SURFACE_COLOR_SIZE**2*4-1)*4/3;
const SURFACE_COLOR_UNIT = 7;

const LIGHT_PROJECTION = `
  uniform vec3 sun, lightRight, lightUp;
  uniform vec2 lightCenter;
  uniform float lightDepthCenter, shadowReach;
  vec3 lightPosition(vec3 p) {
    vec2 xy = vec2(dot(lightRight,p), dot(lightUp,p));
    return vec3((xy-lightCenter)/(58.0*shadowReach), (lightDepthCenter-dot(p,sun))/124.0);
  }
`;

// Shared by the shadow map, mirrored scenery and main camera. Keep the twig base fixed.
const CANOPY_WIND = `
  uniform float windTime, windStrength;
  float windField(vec3 point) {
    float wave = dot(point.xz,vec2(.21,.125))-windTime*1.72;
    float envelope = sin(wave*.37+point.z*.08-windTime*.23);
    return (.65+.29*envelope)*sin(wave)+.21*sin(wave*1.91+point.x*.17);
  }
  vec3 branchOffset(vec3 point,float height) {
    return windStrength*vec3(.19,0.0,.084)*height*height*windField(point);
  }
  vec3 leafOffset(vec3 point,vec2 uv) {
    float weight = uv.x>.5 ? uv.y : fract(uv.y*2.0);
    float gust = windField(point);
    float flutter = sin(dot(point,vec3(.51,1.31,-.39))+windTime*3.19);
    return windStrength*weight*vec3(.108*gust+.032*flutter,.026*flutter,.049*gust);
  }
`;

// Cut soil and low vegetation in both the depth and colour passes.
const CRATER_CLIP = `
  uniform vec4 craters[16];
  bool excavated(vec3 p,float material) {
    bool soil = material>.5 && material<1.5;
    bool plant = material>21.5 && material<27.5;
    if (soil || plant) {
      for (int i=0;i<16;i++) {
        if (craters[i].z<=0.0) break;
        if ((soil || p.y<craters[i].w) && distance(p.xz,craters[i].xy)<craters[i].z*.97) return true;
      }
    }
    return false;
  }
`;

const SHADOW_VERTEX = `
  attribute vec3 point, surfacePoint;
  attribute float material;
  varying vec3 leaf, caster;
  ${CANOPY_WIND}
  ${LIGHT_PROJECTION}
  void main() {
    vec3 position = point;
    if (material > 23.5 && material < 25.5) {
      position += branchOffset(point,clamp(surfacePoint.z,0.0,1.0));
      if (material > 24.5) position += leafOffset(point,surfacePoint.xy);
    }
    gl_Position = vec4(lightPosition(position), 1.0);
    caster = position;
    leaf = vec3(surfacePoint.xy,material);
  }
`;

const SHADOW_FRAGMENT = `
  precision highp float;
  uniform sampler2D leafMask;
  varying vec3 leaf, caster;
  ${CRATER_CLIP}
  void main() {
    if (excavated(caster,leaf.z)) discard;
    if (leaf.z > 24.5 && leaf.z < 25.5 && texture2D(leafMask,leaf.xy).a < .41) discard;
    float d = gl_FragCoord.z;
    float detail = fract(d * 255.0);
    gl_FragColor = vec4(d - detail / 255.0, detail, 0.0, 1.0);
  }
`;

const GRASS_CONTACTS = 12;
const EMPTY_HOLES = new Float32Array(64), EMPTY_RIPPLES = new Float32Array(16);

const SCENE_VERTEX = `
  uniform vec4 treadMarks[${GRASS_CONTACTS}], trackPose;
  uniform int markCount;
  uniform float trackWidth;
  uniform vec4 shockFront;
  attribute vec3 point, color, normal, surfacePoint;
  attribute float material;
  uniform vec3 eye, right, up, front;
  uniform vec2 zoom;
  uniform vec2 sampleShift;
  ${CANOPY_WIND}
  uniform float clipNear, viewDistanceScale;
  varying vec3 worldPoint, tint, surfaceNormal, texturePoint;
  varying float kind, depth;
  void main() {
    vec3 position = point;
    vec3 shadeNormal = normal;
    if (material > 23.5 && material < 25.5) {
      position += branchOffset(point,clamp(surfacePoint.z,0.0,1.0));
      if (material > 24.5) position += leafOffset(point,surfacePoint.xy);
      vec2 radial = point.xz-shockFront.xy;
      float behind = shockFront.z-length(radial);
      float flex = clamp(surfacePoint.z,0.0,1.0);
      float push = smoothstep(-1.5,.1,behind)*exp(-.51*max(behind,0.0))*cos(behind*1.52);
      position.xz += radial/max(.01,length(radial))*shockFront.w*push*flex*1.36;
    }
    if ((material > 21.5 && material < 22.5) || (material > 25.5 && material < 27.5)) {
      float gust = windField(point);
      float flutter = sin(dot(point.xz,vec2(.51,-.39))+windTime*3.19);
      float flex = material > 25.5 ? surfacePoint.z : surfacePoint.y;
      if (material > 26.5) {
        float flow = sin(dot(point.xz,vec2(.34,.19))-windTime*2.54);
        flex *= mix(.52,1.34,surfacePoint.y);
        gust = gust*.41+flow*.59;
        shadeNormal.xz -= vec2(gust,flutter)*surfacePoint.y*.26;
      }
      position.xz += windStrength*vec2(.095+gust*.127, .024+flutter*.069)*flex;
      vec2 radial = point.xz-shockFront.xy;
      float bend = shockFront.w*(1.0-smoothstep(.22,2.25,abs(length(radial)-shockFront.z)));
      position.xz += radial/max(.01,length(radial))*bend*flex*1.72;
      position.y -= bend*flex*.66;
      if (material>25.5 && distance(point.xz,eye.xz)<40.0 && (trackWidth>0.0 || markCount>0)) {
        vec2 delta = point.xz-trackPose.xy;
        vec2 across = vec2(trackPose.w,-trackPose.z);
        float lane = abs(dot(delta,across))-trackWidth;
        float pressure = trackWidth>0.0 ? 1.0-smoothstep(.32,.68,max(abs(lane),abs(dot(delta,trackPose.zw))-1.6)) : 0.0;
        for (int i=0;i<${GRASS_CONTACTS};i++) {
          if (i>=markCount) break;
          vec2 offset = point.xz-treadMarks[i].xy;
          pressure = max(pressure,treadMarks[i].w*(1.0-smoothstep(.06,treadMarks[i].z,dot(offset,offset))));
        }
        position.y -= pressure*surfacePoint.z*.84;
        position.xz += pressure*surfacePoint.z*(vec2(.34,.18)+shadeNormal.xz*.22);
        shadeNormal = normalize(mix(shadeNormal,vec3(0.0,1.0,0.0),pressure));
      }
    }
    vec3 delta = position - eye;
    depth = dot(delta, front);
    gl_Position = vec4(dot(delta,right)*zoom.x, dot(delta,up)*zoom.y,
      depth*(1.0+clipNear*(.00375/viewDistanceScale))-2.0*clipNear, depth);
    gl_Position.xy += sampleShift*depth;
    worldPoint = position;
    texturePoint = surfacePoint;
    surfaceNormal = shadeNormal;
    tint = color;
    kind = material;
  }
`;

const ATMOSPHERIC_FOG = `
  uniform vec3 mist;
  float fogAmount(float range, float eyeHeight, float surfaceHeight, float pockets) {
    float height = max(0.0,(eyeHeight+surfaceHeight)*0.5);
    float density = mist.x+mist.y*exp(-height/mist.z)*pockets;
    float throughAir = exp(-max(0.0,range-10.0)*density);
    return 1.0-throughAir*(1.0-0.65*smoothstep(44.0,138.0,range));
  }
`;

const INDUSTRIAL_LIGHT = `
  uniform vec4 flood[3];
  uniform float floodHaze;
  vec3 floodFog(vec3 origin, vec3 ray, float limit) {
    if (floodHaze < .5) return vec3(0.0);
    float scatter = 0.0;
    for (int i=0;i<3;i++) {
      if (flood[i].w <= 0.0) continue;
      vec3 lamp = flood[i].xyz;
      float t = dot(lamp.xz-origin.xz,ray.xz)/max(.025,dot(ray.xz,ray.xz));
      if (t <= 0.0 || t >= limit) continue;
      vec3 point = origin+ray*t;
      float drop = lamp.y-point.y;
      if (drop <= 0.0 || drop >= 17.0) continue;
      float width = .28+drop*.24;
      vec2 gap = (lamp.xz-point.xz)/width;
      float cone = 1.0-smoothstep(.18,1.0,dot(gap,gap));
      float distanceFade = 1.0/(1.0+t*.048);
      scatter += flood[i].w*cone*distanceFade*smoothstep(.22,1.5,drop)*(1.0-smoothstep(8.0,16.5,drop));
    }
    return vec3(.245,.336,.465)*scatter;
  }
`;

const MATERIAL_ROUGHNESS = `
  // Linear roughness values shared by the main and reflection scene shaders.
  const float armorPaintRoughness = .31;
  const float armorDustRoughnessGain = .35;
  const float armorWearRoughnessLoss = .08;
  const float concreteRoughness = .72;
  const float concretePoreRoughnessGain = .19;
  const float pavingRoughness = ${PAVING_ROUGHNESS.base};
  const float pavingGritRoughnessGain = ${PAVING_ROUGHNESS.gritGain};
  const float pavementDryRoughness = .49;
  const float pavementGrimeRoughnessGain = .18;
  const float pavementWetRoughness = .13;
  const float soilDryRoughness = .86;
  const float soilDryLowDetailRoughness = .88;
  const float soilScreeRoughnessGain = .08;
  const float soilDampRoughness = .57;
  const float turfRoughness = .91;
`;

const LIGHTING_FRAGMENT = `
  precision highp float;
  ${LIGHT_PROJECTION}
  ${ATMOSPHERIC_FOG}
  ${INDUSTRIAL_LIGHT}
  ${MATERIAL_ROUGHNESS}
  uniform vec3 eye, right, up, front, fog, sunlight, ambient;
  uniform float exposureScale;
#ifdef HEMISPHERIC_LIGHTING
  uniform vec3 skyFill, groundFill;
#endif
#ifdef ENVIRONMENT_MAP
  uniform samplerCube sharpEnvironment, roughEnvironment;
  uniform float environmentRangeLog;
  uniform vec3 probeCenter, probeHalfSize;
  vec3 environmentRadiance(vec3 encoded) {
    if (environmentRangeLog > 0.0) return exp2(encoded*environmentRangeLog)-1.0;
    return encoded*${ENVIRONMENT_RADIANCE_RANGE.toFixed(1)};
  }
  vec3 sampleEnvironment(vec3 direction,float roughness) {
    vec3 sharp = environmentRadiance(textureCube(sharpEnvironment,direction).rgb);
    vec3 blurred = environmentRadiance(textureCube(roughEnvironment,direction).rgb);
    return mix(sharp,blurred,smoothstep(.15,.83,roughness));
  }
#endif
  uniform vec2 zoom;
  uniform vec2 sampleShift;
  uniform vec4 flashPosition, flashColor;
  uniform vec4 blastLight[2], burnSite[3];
  ${CRATER_CLIP}
  uniform vec4 impacts[4], charCenters[8];
  uniform int charCount;
  uniform vec3 blastTint[2];
  uniform vec4 chaseTarget;
  uniform vec3 fixture[4], glowColor[4];
  uniform float hullFilm;
  uniform float weatherWetness, headlampStrength, lowFog;
  uniform int fixtureLimit;
  uniform vec3 headlamp, lampDir;
  uniform sampler2D shadowMap, grain, reflectionMap, surfaceDetail, leafMask;
#ifdef FOREST_SOIL
  uniform sampler2D soilAlbedo, soilRelief;
  uniform bool scannedSoil;
#endif
  uniform sampler2D surfaceColor;
  uniform bool surfaceColorEnabled;
  uniform float time, shadowTexel, shadowsEnabled, reflectionPass, reflectionsEnabled;
  uniform vec2 viewportSize;
  uniform vec2 grassCenter;
  uniform float grassDensity;
  uniform float terrainDetail, waterDetail, parallaxStrength;
  uniform float mirrorHeight;
  uniform float cityMap;
  uniform float landscape, rainfall;
  uniform vec4 wheelRuts[18];
  uniform int rutCount;
  uniform vec4 liquidBounds, dryRects[4];
  varying vec3 worldPoint, tint, surfaceNormal, texturePoint;
  varying float kind, depth;

  float storedDepth(vec2 uv) {
    return dot(texture2D(shadowMap,uv).rg,vec2(1.0,1.0/255.0));
  }

  float shadowTap(vec2 uv, vec2 offset, float depth, vec2 slope) {
    return step(depth+dot(offset,slope),storedDepth(uv+offset));
  }

  vec2 shadowLight(vec3 p, vec3 n) {
    float facing = dot(n,sun);
    if (shadowsEnabled < 0.5 || facing < 0.01) return vec2(1.0);
    vec3 ls = lightPosition(p + n*.055)*0.5 + 0.5;
    float edge = min(min(ls.x,ls.y),min(1.0-ls.x,1.0-ls.y));
    if (edge < 0.004 || ls.z <= 0.0 || ls.z >= 1.0) return vec2(1.0);
    bool cityGround = cityMap>.5 && kind>.5 && kind<1.5;
    float pavingBias = (kind>29.5 && kind<31.5) || cityGround ? .0010 : 0.0;
    float depth = ls.z-mix(.00067,.00027,facing)-pavingBias;
    vec2 slope = vec2(dot(n,lightRight),dot(n,lightUp))*((116.0/248.0)*shadowReach)/max(.25,facing);
    float center = storedDepth(ls.xy);
    float separation = max(0.0,(depth-center)*248.0);
    // Estimate blocker distance on both sides of the shadow edge before filtering.
    float penumbra = mix(.83,2.75,smoothstep(.12,5.0,separation));
    if (terrainDetail>.5 && reflectionPass<.5 && edge>.012) {
      vec2 probe = vec2(2.4,.93)*shadowTexel;
      vec2 ortho = vec2(-probe.y,probe.x);
      vec4 blockers = vec4(storedDepth(ls.xy+probe),storedDepth(ls.xy-probe),
        storedDepth(ls.xy+ortho),storedDepth(ls.xy-ortho));
      vec2 tilt = vec2(dot(probe,slope),dot(ortho,slope));
      vec4 gap = (depth+vec4(tilt.x,-tilt.x,tilt.y,-tilt.y)-blockers)*248.0;
      vec4 valid = smoothstep(vec4(.03),vec4(.19),gap);
      float distanceToCaster = (dot(gap,valid)+separation)/(dot(valid,vec4(1.0))+step(.001,separation)+.001);
      penumbra = mix(.92,4.35,smoothstep(.0,7.0,distanceToCaster));
    }
    vec2 a = vec2(.92,.37)*shadowTexel*penumbra;
    vec2 b = vec2(-a.y,a.x);
    float light = step(depth,center)*4.0;
    light += 2.0*(shadowTap(ls.xy,a,depth,slope)+shadowTap(ls.xy,-a,depth,slope)
      +shadowTap(ls.xy,b,depth,slope)+shadowTap(ls.xy,-b,depth,slope));
    light += shadowTap(ls.xy,a+b,depth,slope)+shadowTap(ls.xy,-a-b,depth,slope)
      +shadowTap(ls.xy,a-b,depth,slope)+shadowTap(ls.xy,-a+b,depth,slope);
    if (penumbra>1.3 && terrainDetail>.5 && reflectionPass<.5) {
      vec2 c = (a+b)*.46, d = (a-b)*.46;
      float inner = shadowTap(ls.xy,c,depth,slope)+shadowTap(ls.xy,-c,depth,slope)
        +shadowTap(ls.xy,d,depth,slope)+shadowTap(ls.xy,-d,depth,slope);
      light = mix(light,inner*4.0,smoothstep(1.3,3.8,penumbra)*.43);
    }
    float guard = smoothstep(.004,.065,edge);
    float direct = mix(1.0,light/16.0,guard);
    float contact = (1.0-step(depth,center))*(1.0-smoothstep(.35,2.9,separation))*guard;
    float indirect = mix(.70,1.0,direct)-contact*(1.0-direct)*.23;
    return vec2(direct,indirect);
  }

  float meadowLight(vec3 p) {
    if (shadowsEnabled<.5) return 1.0;
    vec3 ls = lightPosition(p+vec3(0.0,.04,0.0))*.5+.5;
    float edge = min(min(ls.x,ls.y),min(1.0-ls.x,1.0-ls.y));
    if (edge<.004 || ls.z<=0.0 || ls.z>=1.0) return 1.0;
    float depth = ls.z-.00062;
    vec2 a = vec2(.83,.38)*shadowTexel*1.35;
    vec2 b = vec2(-a.y,a.x);
    float light = step(depth,storedDepth(ls.xy+a))+step(depth,storedDepth(ls.xy-a))
      +step(depth,storedDepth(ls.xy+b))+step(depth,storedDepth(ls.xy-b));
    return mix(1.0,light*.25,smoothstep(.004,.065,edge));
  }

  float noiseAt(vec2 p) {
    return texture2D(grain, p).r;
  }

  // Weathered bitumen patches and branching fissures, shared by city and field roads.
  vec3 roadWear(vec2 p,float detail) {
    vec2 cell = p*vec2(.17,.23);
    vec2 id = floor(cell);
    vec2 local = abs(fract(cell)-.5);
    float seed = noiseAt(id*.37);
    float grit = noiseAt(p*.87)-.5;
    float warp = noiseAt(p*.17)-.5;
    vec2 bounds = local-vec2(.12+.15*seed,.14+.16*seed);
    float edge = max(bounds.x,bounds.y)+warp*.038+grit*.014;
    float repair = smoothstep(.56,.64,seed)*(1.0-smoothstep(-.012,.012,edge));
    float crack = noiseAt(p*.042+warp*.032+grit*.009)-.5;
    float fork = noiseAt(p*.097+.37+grit*.011)-.51;
    float split = min(abs(crack),abs(fork)+max(0.0,abs(crack)-.09));
    float damage = (1.0-smoothstep(.003,.019,split))*smoothstep(.38,.69,noiseAt(p*.073));
    float tar = (1.0-smoothstep(.003,.013,abs(edge)))*smoothstep(.56,.64,seed);
    return vec3(repair,tar+damage*(1.0-repair),grit)*detail;
  }

  // Integrate an advected density field up to the visible surface. Clip the
  // segment to the low layer first to avoid sampling the clear upper sky.
  vec3 valleyFog(vec3 radiance,vec3 ray,float distanceLimit) {
    if (lowFog<=.0 || reflectionPass>.5 || distanceLimit<2.0) return radiance;
    float start = 1.5, stop = min(90.0,distanceLimit);
    if (ray.y>.001) stop = min(stop,(7.5-eye.y)/ray.y);
    else if (ray.y<-.001) start = max(start,(7.5-eye.y)/ray.y);
    if (stop<=start) return radiance;
    float stepLength = (stop-start)/8.0;
    float opacity = 0.0, lit = 0.0;
    vec2 drift = time*vec2(-.008,.0037);
    for (int i=0;i<8;i++) {
      vec3 w = eye+ray*(start+(float(i)+.5)*stepLength);
      float bank = noiseAt(w.xz*.012+drift+vec2(.021,-.013)*w.y);
      float strand = noiseAt(w.zx*.039-drift.yx*1.65+w.y*.032);
      float ceiling = 1.05+bank*4.4+strand*1.6;
      float falloff = 1.0-smoothstep(.35,ceiling,max(w.y,0.0));
      float density = falloff*mix(.09,1.0,smoothstep(.26,.72,bank*.69+strand*.31));
      float weight = (1.0-opacity)*(1.0-exp(-density*lowFog*stepLength));
      vec3 ls = lightPosition(w)*.5+.5;
      vec3 edge = min(ls,1.0-ls);
      float coverage = smoothstep(.0,.08,min(min(edge.x,edge.y),edge.z))*shadowsEnabled;
      lit += weight*mix(.7,step(ls.z-.0005,storedDepth(ls.xy)),coverage);
      opacity += weight;
    }
    float forward = pow(max(.0,dot(ray,sun)),6.0);
    return radiance*(1.0-opacity)+fog*opacity*.83+sunlight*lit*(.20+.39*forward);
  }

  float boxDistance(vec2 p, vec4 bounds) {
    vec2 d = abs(p-bounds.xy)-bounds.zw;
    return length(max(d,0.0))+min(max(d.x,d.y),0.0);
  }

  float liquidDistance(vec2 p) {
    float distance = boxDistance(p,vec4(0.0,(liquidBounds.y+liquidBounds.z)*.5,
      liquidBounds.x,(liquidBounds.z-liquidBounds.y)*.5));
    for (int i=0;i<4;i++) {
      if (dryRects[i].z > 0.0) distance = max(distance,-boxDistance(p,dryRects[i]));
    }
    return distance;
  }

  // Rotated octaves break up the repeating grain across large surfaces.
  float weathering(vec2 p) {
    mat2 turn = mat2(.8,.6,-.6,.8);
    float field = noiseAt(p)*.54;
    p = turn*p*2.13+vec2(.34,.18);
    field += noiseAt(p)*.29;
    return field+noiseAt(turn*p*2.07)*.17;
  }

  // Intersect a local height field, interpolating the last two samples.
  vec2 parallaxUV(vec2 uv,vec2 tangent,float incidence,vec2 scale,float distanceToEye) {
    if (parallaxStrength<=0.0 || distanceToEye>=20.0) return uv;
    vec2 delta = tangent*.003*parallaxStrength*(1.0-smoothstep(9.0,20.0,distanceToEye))/max(.28,abs(incidence));
    float prev = 1.0-texture2D(surfaceDetail,uv*scale).g;
    for (int i=1;i<=12;i++) {
      vec2 nextUV = uv-delta;
      float gap = 1.0-texture2D(surfaceDetail,nextUV*scale).g-float(i)/12.0;
      if (gap<=0.0) return mix(uv,nextUV,prev/max(.0001,prev-gap));
      uv = nextUV;
      prev = gap;
    }
    return uv;
  }

#ifdef FOREST_SOIL
  // Bound apparent displacement at grazing angles and interpolate the first crossing.
  vec2 reliefUV(vec2 uv,vec3 view,float strength) {
    vec2 shift = view.xz*(.012*strength/max(.28,view.y));
    float layer = 0.0;
    float gap = 1.0-texture2D(soilRelief,uv).a;
    for (int i=0;i<8;i++) {
      vec2 nextUV = uv-shift*.125;
      layer += .125;
      float nextGap = 1.0-texture2D(soilRelief,nextUV).a-layer;
      if (nextGap<=0.0) return mix(uv,nextUV,gap/max(.0001,gap-nextGap));
      uv = nextUV;
      gap = nextGap;
    }
    return uv;
  }
#endif

  vec3 wave(vec2 p, vec2 travel, float frequency, float amplitude, float speed) {
    float phase = dot(p,travel)*frequency-time*speed;
    return vec3(travel*(cos(phase)*frequency*amplitude),sin(phase)*amplitude);
  }

  vec3 waterColor(vec3 p, vec3 view, float shore, float range, float estimatedDepth) {
    vec2 flow = p.xz;
    float fineFade = 0.0;
    vec2 ripples = flow;
    if (waterDetail > .5) {
      fineFade = 1.0-smoothstep(8.0,36.0,range);
      vec2 wind = vec2(-time*.027,time*.012);
      vec2 warp = vec2(noiseAt(flow*.117+wind),noiseAt(flow*.148-wind+vec2(.29,.41)))-.5;
      ripples = flow+warp*2.8;
    }
    vec3 waves = wave(ripples,vec2(.93,.37),1.37,.046,1.78)
      + wave(ripples,vec2(-.46,.89),2.62,.023,2.39)
      + wave(ripples,vec2(.56,-.83),4.3,.010,2.92);
    if (waterDetail > .5) {
      waves += fineFade*(wave(ripples,vec2(.81,.58),10.2,.0044,5.18)
        + wave(ripples,vec2(-.91,.41),16.4,.0021,7.22));
      if (weatherWetness > .5) {
        float rain = (weatherWetness-.5)*fineFade;
        waves += rain*(wave(flow,vec2(.73,.68),19.7,.0014,11.4)+wave(flow,vec2(-.83,.56),23.1,.0013,13.7));
      }
    }
    if (waterDetail > .5) {
      // Long wind waves and a phase-locked second harmonic sharpen the crests.
      vec2 wind = vec2(.8,.6);
      vec3 swell = wave(flow,wind,.72,.126,1.52)+wave(flow,wind,1.44,.028,3.04);
      waves += swell*smoothstep(.15,2.4,shore)*(1.0-smoothstep(42.0,126.0,range));
    }
    for (int i=0;i<4;i++) {
      vec2 radial = flow-impacts[i].xy;
      float d = length(radial);
      float crest = d-impacts[i].z;
      waves.xy += radial/max(.1,d)*cos(crest*6.0)*exp(-abs(crest)*1.24)*impacts[i].w*.82;
    }
    vec3 normal = normalize(vec3(-waves.x,1.0,-waves.y));
    float incidence = clamp(dot(normal,view),0.0,1.0);
    float fresnel = .024+.976*pow(1.0-incidence,5.0);
    float sediment = noiseAt(flow*.082+vec2(-time*.008,time*.003));
    float column = estimatedDepth >= 0.0 ? max(.025,estimatedDepth) : mix(.20,4.3,smoothstep(0.0,10.5,shore));
    vec3 transmission = exp(-column*vec3(1.17,.54,.43)/max(.48,incidence));
    vec3 bed = mix(vec3(.13,.18,.16),vec3(.33,.35,.252),sediment);
    if (waterDetail > .5) {
      float pattern = noiseAt(ripples*.64+waves.xy*.51);
      float caustic = 1.0-smoothstep(.018,.096,abs(pattern-.61));
      bed += vec3(.106,.126,.091)*caustic*fineFade*(1.0-smoothstep(.44,1.67,column))*incidence;
    }
    vec3 body = mix(vec3(.024,.092,.113),vec3(.061,.152,.171),sediment);
    vec3 refracted = mix(body,bed,transmission);
    vec3 reflection = fog*1.02+sunlight*.035;
    if (reflectionsEnabled > 0.5) {
      vec2 screenUV = gl_FragCoord.xy/viewportSize;
      vec2 offset = normal.xz*vec2(.12,.087)*(0.55+0.45*incidence);
      reflection = texture2D(reflectionMap,clamp(screenUV+offset,vec2(.001),vec2(.999))).rgb;
    }
    float shadow = shadowLight(p,vec3(0.0,1.0,0.0)).x;
    vec3 color = mix(refracted*mix(.76,1.0,shadow),reflection,fresnel);
    float alignment = max(0.0,dot(normal,normalize(sun+view)));
    float glitter = pow(alignment,94.0)*.34+pow(alignment,22.0)*.069;
    if (waterDetail > .5) glitter += .65*pow(alignment,370.0);
    color += sunlight*glitter*shadow;
    float wash = noiseAt(flow*.59+vec2(time*.07,-time*.022));
    float shoreBand = 1.0-smoothstep(.12,.65+wash*.56,shore+waves.z*.86);
    float broken = smoothstep(.43,.77,wash+waves.z*1.7);
    float crests = smoothstep(.057,.087,waves.z)*smoothstep(.59,.81,wash)*fineFade;
    float foam = clamp(shoreBand*broken*(estimatedDepth >= 0.0 ? .50 : .79)+crests*.27,0.0,.75);
    return mix(color,mix(vec3(.37,.49,.49),vec3(.63,.71,.68),shadow),foam);
  }

  vec2 lavaSeed(vec2 cell) {
    vec3 seed = fract(cell.xyx*vec3(.1031,.1030,.0973));
    seed += dot(seed,seed.yzx+19.19);
    return fract((seed.xx+seed.yz)*seed.zy);
  }

  vec2 lavaPlates(vec2 point) {
    vec2 cell = floor(point), local = fract(point);
    float first = 8.0, second = 8.0;
    for (int y=-1;y<=1;y++) {
      for (int x=-1;x<=1;x++) {
        vec2 offset = vec2(float(x),float(y));
        vec2 site = offset+mix(vec2(.10),vec2(.90),lavaSeed(cell+offset))-local;
        float distance = dot(site,site);
        if (distance < first) {
          second = first;
          first = distance;
        } else {
          second = min(second,distance);
        }
      }
    }
    return vec2(sqrt(first),sqrt(second)-sqrt(first));
  }

  vec3 lavaColor(vec3 p, float shore, float range) {
    vec2 flow = p.xz-vec2(time*.48,time*.14);
    vec2 warp = vec2(noiseAt(flow*.073),noiseAt(flow*.089+vec2(.37,.18)))-.5;
    vec2 viewPoint = (flow+warp*3.2)*vec2(.24,.34);
    vec2 plates = lavaPlates(viewPoint);
    float fineFade = 1.0-smoothstep(20.0,99.0,range);
    float texture = noiseAt(flow*.41+warp*.14);
    float folds = sin(plates.x*40.0+texture*5.8+warp.x*3.5);
    float openings = smoothstep(.24,.77,noiseAt(flow*.13+vec2(.19,.61)));
    float width = mix(.062,.17,openings);
    float fissure = 1.0-smoothstep(width*.24,width,plates.y);
    float molten = smoothstep(.14,.9,shore);
    float pool = openings*openings*smoothstep(.32,.78,1.0-plates.x);
    float heat = clamp((fissure*(.44+.56*texture)+pool*.90)*(.22+.78*molten),0.0,1.0);
    vec3 crust = mix(vec3(.031,.024,.023),vec3(.157,.066,.038),
      clamp(texture*.76 + folds*.14*fineFade,0.0,1.0));
    vec3 glow = vec3(.90,.145,.014)*heat + vec3(1.0,.65,.095)*pow(heat,3.3);
    float hotSpots = pow(max(0.0,folds),12.0)*smoothstep(.55,.8,texture)*fissure*fineFade;
    return crust+glow+vec3(.30,.104,.016)*hotSpots*molten;
  }

  float specularLobe(vec3 n, vec3 view, vec3 light, float roughness) {
    vec3 halfway = normalize(view+light);
    float facing = max(0.0,dot(n,light));
    float alignment = max(0.0,dot(n,halfway));
    float width = mix(.035,.37,roughness*roughness);
    float peak = (alignment*alignment)*(width-1.0)+1.0;
    return min(2.6,width/(3.14159*peak*peak))*facing;
  }

  vec2 reflectedSurfaceUV(vec3 p) {
    vec3 delta = p-eye;
    delta.y += 2.0*(mirrorHeight-p.y);
    float depth = dot(delta,front);
    if (depth < .2) return gl_FragCoord.xy/viewportSize;
    return .5 + .5*zoom*vec2(dot(delta,right),dot(delta,up))/depth;
  }

  float heightBlend(float cover,float upper,float lower) {
    float edge=4.0*cover*(1.0-cover);
    return clamp(cover+(upper-lower)*edge*.52,0.0,1.0);
  }

  void main() {
    vec3 p = worldPoint;
    vec3 geometryNormal = normalize(surfaceNormal);
    vec3 n = geometryNormal;
    vec3 view = normalize(eye - p);
    vec3 color = tint;
    bool serviced = abs(fract(kind)-.125)<.02;
    bool pavement = kind > 7.5 && kind < 8.5;
    bool armor = kind > 8.5 && kind < 9.5;
    bool solar = kind > 9.5 && kind < 10.5;
    bool beacon = kind > 10.5 && kind < 11.5;
    bool paint = kind > 11.5 && kind < 12.5;
    bool crate = kind > 12.5 && kind < 13.5;
    bool checkerPlate = kind > 15.5 && kind < 16.5;
    bool fracture = kind > 16.5 && kind < 17.5;
    bool damagedConcrete = abs(kind-float(${MATERIAL.damagedConcrete})) < .5;
    bool concrete = (kind > 17.5 && kind < 18.5) || damagedConcrete;
    bool castArmor = kind > 18.5 && kind < 19.5;
    bool trackSteel = kind > 19.5 && kind < 20.5;
    bool optics = kind > 20.5 && kind < 21.5;
    bool grass = kind > 21.5 && kind < 22.5;
    bool grassCarpet = kind > 25.5 && kind < 26.5;
    bool grassBlade = kind > 26.5 && kind < 27.5;
    bool cityWall = kind > 27.5 && kind < 28.5;
    bool cityRoof = kind > 28.5 && kind < 29.5;
    bool asphalt = kind > 29.5 && kind < 30.5;
    bool sidewalk = kind > 30.5 && kind < 31.5;
    bool cityWater = kind > 31.5 && kind < 32.5;
    if (excavated(p,kind)) discard;
    bool ceramic = abs(kind-float(${MATERIAL.ceramicArmor})) < .5;
    bool polymer = abs(kind-float(${MATERIAL.industrialPolymer})) < .5;
    bool oxideSteel = abs(kind-float(${MATERIAL.oxidizedSteel})) < .5;
    bool foliage = kind > 22.5 && kind < 23.5;
    bool bark = kind > 23.5 && kind < 24.5;
    bool leaves = kind > 24.5 && kind < 25.5;
    bool plated = (kind > 13.5 && kind < 14.5) || checkerPlate || fracture || castArmor || trackSteel || oxideSteel;
    bool facade = kind > 14.5 && kind < 15.5;
    if (reflectionPass > 0.5 && (p.y < mirrorHeight + .012 || (kind > 3.5 && kind < 5.5) || cityWater)) discard;
    if (kind < 3.5 || pavement || armor || solar || paint || crate || plated || facade || concrete ||
        cityWall || cityRoof || asphalt || sidewalk || ceramic || polymer) {
      vec3 weights = abs(n);
      weights *= weights;
      weights *= weights;
      weights /= dot(weights,vec3(1.0));
      vec3 t = texturePoint;
      vec2 surfaceUV = (kind > .5 && kind < 1.5) || cityWall || pavement ? p.xz : t.xz;
      float coarse = noiseAt(surfaceUV * 0.053);
      float fine = noiseAt(surfaceUV * 0.51 + vec2(0.2));
      float roughness = 0.58;
      float wetMask = 0.0;
      float soilSheen = 0.0;
      float puddle = 0.0;
      float micro = 1.0-smoothstep(23.0,104.0,depth);
      float wornMetal = 0.0;
      if (cityWall) {
        if (t.z>=2.0) t.xy = parallaxUV(t.xy,vec2(dot(view.xz,vec2(n.z,-n.x)),view.y),dot(n,view),vec2(2.0),depth);
        vec2 bay = fract(t.xy);
        float glassTower = step(1.0,t.z)* (1.0-step(2.0,t.z));
        float masonry = step(2.0,t.z);
        float age = fract(t.z);
        float groundFloor = 1.0-step(1.0,t.y);
        float storefront = groundFloor*step(.40,age);
        vec2 halfPane = mix(vec2(.28,.29),vec2(.435,.37),glassTower);
        halfPane = mix(halfPane,vec2(.37,.34),storefront*.74);
        vec2 edge = abs(bay-vec2(.5,.56))-halfPane;
        float border = max(edge.x,edge.y);
        float panel = noiseAt(floor(t.xy)*.19+age);
        float entrance = (1.0-step(1.0,mod(floor(t.x)+floor(age*5.0),5.0)))*groundFloor;
        float doorway = max(abs(bay.x-.5)-.22,abs(bay.y-.38)-.37);
        float trimEdge = mix(border,min(border,doorway),entrance);
        float opening = 1.0-smoothstep(-.008,.023,trimEdge);
        float frame = (1.0-smoothstep(.018,.056,trimEdge))-opening;
        vec3 textureGrain = texture2D(grain,t.xy*vec2(1.8,2.4)).rgb;
        float course = floor(t.y*8.0);
        float bedJoint = smoothstep(.442,.49,abs(fract(t.y*8.0)-.5));
        float headJoint = smoothstep(.456,.50,abs(fract(t.x*5.0+mod(course,2.0)*.5)-.5));
        float joint = max(bedJoint,headJoint*.74)*masonry;
        float base = 1.0-smoothstep(.16,.29,t.y);
        float story = 1.0-smoothstep(.015,.052,abs(bay.y-.06));
        float sill = storefront*(1.0-smoothstep(.019,.046,abs(bay.y-.13)));
        color *= (.82+textureGrain.r*.39*micro)*(1.0-joint*.19*micro-base*.22-story*.13-sill*.28);
        float ledge = (1.0-smoothstep(.013,.031,abs(bay.y-.22)))*
          (1.0-smoothstep(halfPane.x+.05,halfPane.x+.09,abs(bay.x-.5)))*micro*(1.0-glassTower);
        color = mix(color,tint*1.23,ledge*.37);
        color += tint*frame*.34*micro;
        float reflectionSky = clamp(reflect(-view,n).y*.55+.46,0.0,1.0);
        vec3 glazing = mix(vec3(.045,.065,.080),vec3(.31,.44,.49),reflectionSky);
        glazing *= .70+panel*.58+glassTower*.13;
        float blind = step(.67,panel)*(1.0-smoothstep(.5,.53,bay.y))*(1.0-entrance);
        glazing = mix(glazing,vec3(.40,.37,.31),blind*.58);
        glazing = mix(glazing,vec3(.125,.17,.17),storefront*.48);
        glazing = mix(glazing,vec3(.206,.22,.205),entrance*(1.0-smoothstep(.33,.51,bay.y))*.68);
        glazing *= .88+.12*smoothstep(.03,.07,abs(bay.x-.5)*2.0);
        float detail = 1.0-smoothstep(38.0,126.0,depth);
        color = mix(color,glazing,opening*(.28+detail*.72));
        roughness = mix(.77,.23,opening*.78);
      } else if (cityRoof || asphalt || sidewalk) {
        vec4 grit = texture2D(grain,p.xz*(sidewalk ? 1.6 : 1.12));
        float wear = noiseAt(p.xz*.19+.35);
        float patch = smoothstep(.43,.64,noiseAt(p.xz*.071+.19));
        color *= .85+coarse*.20+(grit.r-.5)*(asphalt ? .29 : .51)*micro-patch*(asphalt ? .055 : .10);
        if (sidewalk) {
          vec2 tile = p.xz*vec2(.85,1.35);
          tile.x += mod(floor(tile.y),2.0)*.5;
          vec2 slab = abs(fract(tile)-.5);
          float seam = smoothstep(.447,.495,max(slab.x,slab.y));
          float shade = noiseAt(floor(tile)*.33);
          color *= (1.0-seam*.24*micro)*(.86+wear*.16+shade*.10);
        } else if (cityRoof) {
          vec2 roofPanel = abs(fract(p.xz*vec2(.22,.74))-.5);
          float seam = smoothstep(.46,.498,max(roofPanel.x,roofPanel.y));
          color *= 1.0-seam*.3*micro+(wear-.5)*.17;
        } else {
          if (surfaceColorEnabled) {
            float detailColor = texture2D(surfaceColor,p.xz*.25).r*(255.0/128.0);
            color *= mix(1.0,detailColor,micro);
          }
          float repair = smoothstep(.48,.52,wear+grit.g*.08)*patch;
          color *= 1.0-repair*.105+(grit.b-.5)*.10*micro;
          float sealedEdge = (1.0-smoothstep(.009,.028,abs(wear+grit.g*.045-.50)))*patch*micro;
          color *= 1.0-sealedEdge*.095;
          vec2 serviceCell = floor((p.xz+vec2(4.0,2.0))/12.0);
          vec2 servicePoint = mod(p.xz+vec2(4.0,2.0),12.0)-6.0;
          float serviceRadius = length(servicePoint);
          float cover = step(.71,noiseAt(serviceCell*.37))*(1.0-smoothstep(.31,.39,serviceRadius))*micro;
          float rim = smoothstep(.27,.31,serviceRadius);
          float grooves = smoothstep(.42,.48,abs(fract(servicePoint.x*24.0)-.5))*.17;
          color = mix(color,vec3(.195,.204,.20)*(1.0-rim*.41-grooves),cover*.87);
        }
        roughness = asphalt ? grit.a : pavingRoughness+grit.g*pavingGritRoughnessGain;
      } else if (plated) {
        vec2 uv = abs(n.y)>.63 ? t.xz : vec2(t.x+t.z,t.y);
        vec3 grainSteel = texture2D(grain,uv*vec2(1.31,.68)).rgb;
        vec3 striations = texture2D(grain,uv*vec2(.45,4.6)+.21).rgb;
        float pitting = smoothstep(.58,.82,grainSteel.g)*smoothstep(.32,.57,1.0-grainSteel.r);
        vec2 score = texture2D(grain,vec2(uv.x+uv.y*.24,uv.y)*vec2(.84,7.3)).gb;
        float scored = texture2D(surfaceDetail,uv*vec2(.58,.69)).r;
        float gouge = 1.0-smoothstep(.12,.48,scored);
        float scrape = max(smoothstep(.60,.87,scored),smoothstep(.68,.89,score.g)*.38);
        float grime = smoothstep(.52,.76,noiseAt(uv*vec2(.24,1.08)+.47));
        color *= 1.0-grime*.19*micro;
        float chips = smoothstep(.64,.85,striations.b*.53+grainSteel.r*.56);
        wornMetal = max(chips*.36,scrape*.74)*micro;
        color *= .82+grainSteel.r*.39-(pitting*.33+gouge*.43)*micro;
        color = mix(color,vec3(.42,.44,.46),wornMetal*.61);
        roughness = .30+grainSteel.b*.24+striations.g*.14+grime*.12-wornMetal*.26;
        if (oxideSteel) {
          float scale = smoothstep(.34,.59,grime*.36+grainSteel.b*.72+pitting*.25);
          color = mix(color,vec3(.30,.154,.086)*(.72+striations.g*.44),scale);
          roughness = mix(roughness,.86,scale);
          wornMetal *= 1.0-scale;
        }
        n = normalize(n+vec3(striations.g-.5,0.0,(scored-.5)*.94)*.12*micro);
        if (castArmor) {
          vec4 casting = texture2D(surfaceDetail,uv*vec2(.62,.92));
          float deposits = texture2D(surfaceDetail,uv*vec2(.22,.71)+.33).a;
          float worn = smoothstep(.56,.81,deposits*.64+casting.g*.52);
          float oxide = smoothstep(.51,.75,deposits*.70+grainSteel.b*.39);
          float pits = (1.0-smoothstep(.14,.45,casting.g))*micro;
          color *= 1.0+(casting.g-.53)*.38*micro-pits*.28;
          color = mix(color,vec3(.36,.32,.28),oxide*.42);
          color += vec3(.108,.115,.120)*worn*micro;
          wornMetal = max(wornMetal,worn*.49*micro);
          roughness = mix(.54,.81,oxide)-wornMetal*.26;
        } else if (trackSteel) {
          float tarnish = smoothstep(.47,.72,grainSteel.g*.62+grime*.44+striations.b*.14);
          float contact = max(scrape*.87,smoothstep(.61,.83,striations.r)*.54)*micro;
          color = mix(color,vec3(.25,.19,.13),tarnish*.54);
          color = mix(color,vec3(.49,.48,.44),contact*.57);
          roughness = mix(.52,.76,tarnish)-contact*.40;
          wornMetal = max(wornMetal,contact);
        } else if (fracture) {
          float torn = smoothstep(.36,.79,striations.g);
          float scale = smoothstep(.40,.76,grainSteel.r);
          color *= .68+.35*scale+.27*torn*micro;
          color += vec3(.093,.062,.039)*max(pitting,gouge*.68)*micro;
          roughness = mix(.54,.84,grime);
        } else if (checkerPlate) {
          vec2 weave = fract(vec2(uv.x+uv.y,uv.x-uv.y)*29.0);
          vec2 ridge = 1.0-smoothstep(vec2(.07),vec2(.31),abs(weave-.5));
          float diamond = ridge.x*ridge.y;
          float fade = 1.0-smoothstep(12.0,25.0,depth);
          color *= mix(1.0,.78+diamond*.66,fade);
          roughness = mix(roughness,.55,fade*.64);
        }
      } else if (concrete) {
        vec2 face = abs(n.y) > .64 ? t.xz : (abs(n.x) > abs(n.z) ? t.zy : t.xy);
        face = parallaxUV(face,abs(n.y)>.64 ? view.xz : (abs(n.x)>abs(n.z) ? view.zy : view.xy),dot(n,view),vec2(.8),depth);
        if (surfaceColorEnabled) {
          float detailColor = texture2D(surfaceColor,face*vec2(.21,.32)).g*(255.0/128.0);
          color *= mix(1.0,detailColor,micro);
        }
        vec4 mineral = texture2D(surfaceDetail,face*vec2(.29,.38));
        float formwork = 1.0-smoothstep(.012,.048,abs(fract(face.y*.62+.18)-.5));
        float seepage = texture2D(surfaceDetail,face*vec2(.71,.081)).a;
        float deposits = smoothstep(.51,.77,seepage);
        float pores = 1.0-smoothstep(.13,.43,mineral.g);
        color *= .81+mineral.g*.31+(fine-.5)*.17-(formwork*.23+pores*.24)*micro;
        color = mix(color,color*vec3(1.29,1.22,1.05)+vec3(.031,.024,.015),deposits*.58);
        color *= 1.0-smoothstep(.48,.70,coarse)*.19;
        roughness = concreteRoughness+pores*concretePoreRoughnessGain;
        if (damagedConcrete) {
          float spall = smoothstep(.50,.70,deposits*.59+pores*.49+coarse*.28);
          color *= 1.0-spall*.37;
          color += vec3(.092,.075,.061)*spall*micro*mineral.g;
          roughness = mix(roughness,.95,spall);
        }
      } else if (ceramic || polymer) {
        vec2 face = abs(n.y)>.63 ? t.xz : vec2(t.x+t.z,t.y);
        vec4 finish = texture2D(surfaceDetail,face*vec2(.45,.84));
        float rub = smoothstep(.52,.75,fine*.56+finish.a*.55);
        float chip = (1.0-smoothstep(.15,.43,finish.r))*micro;
        if (ceramic) {
          color *= .92+finish.g*.16+rub*.09;
          color = mix(color,vec3(.38,.34,.28),chip*.48);
          roughness = .71+finish.g*.17;
        } else {
          color *= .94+finish.a*.14-rub*.06;
          roughness = mix(.49,.29,rub);
        }
      } else if (facade) {
        vec2 face = abs(n.x) > abs(n.z) ? t.zy : t.xy;
        face = parallaxUV(face,abs(n.y)>.64 ? view.xz : (abs(n.x)>abs(n.z) ? view.zy : view.xy),dot(n,view),vec2(.8),depth);
        float plate = smoothstep(.42,.493,abs(fract(face.x*.24+.37)-.5));
        float ribAngle = face.x*13.3;
        float rib = .5+.5*cos(ribAngle);
        vec3 runoff = texture2D(grain,face*vec2(1.7,.063)).rgb;
        float stains = texture2D(surfaceDetail,face*vec2(.96,.083)).a;
        float damp = smoothstep(.44,.70,runoff.r*.76+coarse*.24);
        float texture = (.81+fine*.27)*mix(1.0,.66+rib*.51,micro)+(runoff.g-.5)*.17*micro;
        color *= texture*(1.0-.37*plate-.23*damp);
        float rust = smoothstep(.52,.80,stains*.79+runoff.b*.31);
        color = mix(color,color*vec3(1.43,.71,.48)+vec3(.032,.009,0.0),rust*.74);
        roughness = .49+damp*.24;
        vec3 across = abs(n.x) > abs(n.z) ? vec3(0.0,0.0,1.0) : vec3(1.0,0.0,0.0);
        n = normalize(n+across*sin(ribAngle)*.18*micro*(1.0-abs(n.y)));
      } else if (crate) {
        vec2 board = abs(n.y) > .70 ? t.xz : vec2(t.x+t.z,t.y);
        vec3 fibers = texture2D(grain,board*vec2(.52,3.7)).rgb;
        float plank = floor(board.y/.18+.1);
        float grainLine = texture2D(surfaceDetail,board*vec2(.44,.79)+vec2(plank*.317,plank*.071)).b;
        float darkLine = 1.0-smoothstep(.17,.55,grainLine);
        float seam = .5-abs(fract(board.y/.18+.1)-.5);
        float joint = 1.0-smoothstep(.014,.056,seam);
        float dirt = smoothstep(.58,.82,fibers.b*.78+fibers.g*.33);
        color *= .83+fibers.r*.31+grainLine*.18*micro-micro*(darkLine*.36+joint*.40+dirt*.29);
        color = mix(color,color*vec3(1.14,.83,.62),darkLine*.38*micro);
        roughness = .77+fibers.g*.13;
      } else if (paint) {
        vec2 face = abs(n.y)>.65 ? t.xz : vec2(t.x+t.z,t.y);
        vec3 wear = texture2D(grain,face*vec2(.57,1.06)).rgb;
        float score = texture2D(surfaceDetail,face*vec2(.77,.86)).r;
        float chip = max(smoothstep(.56,.83,wear.g*.56+wear.b*.54),1.0-smoothstep(.17,.46,score));
        color *= .79+wear.r*.36-chip*.57*micro;
        roughness = .73;
      } else if (pavement) {
        vec2 panel = abs(fract(p.xz / vec2(3,6) + .5) - .5);
        float seam = smoothstep(.475,.498,max(panel.x,panel.y));
        vec4 aggregate = texture2D(grain,p.xz*.53);
        float cement = texture2D(surfaceDetail,p.xz*.52).g;
        float chip = smoothstep(.74,.94,aggregate.g)*micro;
        float grime = smoothstep(.50,.76,coarse*.74+aggregate.b*.36);
        vec2 scuff = texture2D(grain,p.xz*vec2(.59,.072)).gb;
        float rubberMark = smoothstep(.52,.68,scuff.g+scuff.r*.14)*micro;
        float hairline = (1.0-smoothstep(.016,.072,abs(aggregate.b-.45+aggregate.r*.22)))*micro;
        color *= (.77+fine*.28+(cement-.5)*.34*micro-grime*.15)
          * (1.0-seam*.33+chip*.17-rubberMark*.105-hairline*.085);
        n = normalize(n + vec3(coarse-.51,0.0,cement-.5)*.15*micro);
        float patch = noiseAt(p.xz*.097 + vec2(.19,.44))*.76 + aggregate.r*.24;
        wetMask = smoothstep(.43,.63,patch);
        float grooves = smoothstep(.42,.72,coarse);
        color *= 1.0-wetMask*(.19+grooves*.11);
        roughness = mix(pavementDryRoughness+grime*pavementGrimeRoughnessGain,pavementWetRoughness,wetMask*.91);
        float shoulder=t.y< -99.0 ? 0.0 : clamp(-64.0-t.y,0.0,1.0);
        float verge=smoothstep(.03,1.0,shoulder+shoulder*(aggregate.r-.5)*.60*micro);
        color=mix(color,color*vec3(1.23,1.13,.91),verge*.64);
        roughness=mix(roughness,.82,verge*.75);
      } else if (armor) {
        vec2 face = vec2(t.x+t.z,t.y);
        if (surfaceColorEnabled) {
          vec2 uv=abs(n.y)>.63 ? t.xz : face;
          float paintColor=texture2D(surfaceColor,uv*vec2(.50,.72)).b*(255.0/128.0);
          color*=mix(1.0,paintColor,micro);
        }
        vec2 plate = texture2D(grain,t.xz*vec2(.30,1.20)).gb;
        vec2 sides = texture2D(grain,face*vec2(.35,1.10)).gb;
        vec2 paint = mix(sides,plate,smoothstep(.25,.76,abs(n.y)));
        float scrape = smoothstep(.61,.88,texture2D(surfaceDetail,face*vec2(.55,.84)).r)*micro;
        float exposed = max(scrape*.77,smoothstep(.65,.87,paint.g*.68+paint.r*.48)*micro);
        float dust = smoothstep(.60,.81,coarse+paint.r*.11);
        color *= .90+paint.r*.22*micro;
        color = mix(color,vec3(.43,.46,.49),exposed*.58);
        color = mix(color,vec3(.29,.243,.207),dust*.18);
        wornMetal = exposed*(1.0-dust*.6);
        roughness = armorPaintRoughness+dust*armorDustRoughnessGain-exposed*armorWearRoughnessLoss;
      } else if (solar) {
        vec2 panel = abs(fract(p.xz*vec2(.92,.82))-.5);
        float frame = smoothstep(.455,.494,max(panel.x,panel.y));
        float bus = 1.0-smoothstep(.014,.036,abs(panel.x-.26));
        color *= .71+fine*.44;
        color = mix(color,vec3(.33,.42,.48),max(frame*.49,bus*.22)*micro);
        roughness = .19;
      } else if (kind < 1.5 && terrainDetail < .5) {
        float slope = smoothstep(.025,.145,1.0-n.y);
        float grassCover = smoothstep(.24,.75,t.x+(coarse-.5)*.24-slope*.37);
        grassCover=heightBlend(grassCover,coarse,fine);
        float seep = smoothstep(.23,.89,t.y)*(1.0-slope*.85);
        float ash = smoothstep(.19,.85,t.z);
        if (kind < .5) {
          color *= .85+coarse*.25+fine*.15;
          roughness = .73;
        } else {
          if (surfaceColorEnabled) {
            float soilColor=texture2D(surfaceColor,p.xz*.19).a*(255.0/128.0);
            color*=mix(1.0,soilColor,micro);
          }
          vec3 soil = color*mix(vec3(1.13,1.01,.87),vec3(.65,.76,.70),seep*.68);
          soil = mix(soil,soil*vec3(.74,.76,.80),ash*.68);
          vec3 turf = mix(vec3(.31,.296,.144),vec3(.19,.31,.14),smoothstep(.44,.81,t.x));
          color = mix(soil,turf,grassCover*.90)*(.75+coarse*.40+fine*.16);
          color = mix(color,color*vec3(.77,.84,.91),slope*.34);
          roughness = mix(mix(soilDryLowDetailRoughness,soilDampRoughness,seep),turfRoughness,grassCover);
          soilSheen = seep*.24*(1.0-grassCover*.83);
        }
      } else if (kind < 0.5) {
        if (weights.x>max(weights.y,weights.z)) t.zy = parallaxUV(t.zy,view.zy,view.x,vec2(.29),depth);
        else if (weights.y>weights.z) t.xz = parallaxUV(t.xz,view.xz,view.y,vec2(.29),depth);
        else t.xy = parallaxUV(t.xy,view.xy,view.z,vec2(.29),depth);
        vec3 rock = texture2D(grain,t.zy*.24).rgb*weights.x
          +texture2D(grain,t.xz*.24).rgb*weights.y+texture2D(grain,t.xy*.24).rgb*weights.z;
        float mineral = texture2D(surfaceDetail,t.zy*.29).g*weights.x
          +texture2D(surfaceDetail,t.xz*.29).g*weights.y+texture2D(surfaceDetail,t.xy*.29).g*weights.z;
        float outcrop = weathering(p.xz*.019+p.y*.007);
        float stratum = sin(t.y*1.25+rock.r*3.1+t.x*.31+t.z*.24+outcrop*13.0);
        float fissure = (1.0-smoothstep(.14,.40,mineral))*micro;
        float flecks = smoothstep(.63,.87,mineral)*micro;
        color *= (.79+rock.r*.39+flecks*.28-fissure*.30)*(.70+.43*outcrop+.075*stratum);
        float snow = smoothstep(31.0,56.0,p.y+17.0*(outcrop-.5)+9.0*(coarse-.5))*smoothstep(.34,.79,n.y+.18*(fine-.5));
        color = mix(color,vec3(.69,.75,.81)*(.89+.11*rock.r),snow);
        color += vec3(.064,.102,.136)*snow*(1.0-abs(dot(n,sun)))*(.6+.4*rock.r);
        roughness = mix(.65+rock.b*.21,.48,snow);
      } else if (kind < 1.5) {
        if (surfaceColorEnabled) {
          float soilColor=texture2D(surfaceColor,p.xz*.19).a*(255.0/128.0);
          color*=mix(1.0,soilColor,micro);
        }
        vec3 grit = texture2D(grain,p.xz*.21).rgb;
        vec4 spread = texture2D(surfaceDetail,p.xz*.076+vec2(.19,.36));
        vec2 warped = parallaxUV(p.xz,view.xz,view.y,vec2(.57),depth)+vec2(grit.r-.5,grit.b-.5)*1.30;
        float mineral = texture2D(surfaceDetail,warped*.291).g;
        float aggregate = texture2D(surfaceDetail,p.xz*.91+vec2(.13,.31)).g;
        float grainFade = 1.0-smoothstep(17.0,76.0,depth);
        float slope = smoothstep(.025,.145,1.0-n.y+(spread.a-.5)*.11);
        float sod = smoothstep(.24,.75,t.x+(spread.a-.5)*.41-slope*.37);
        sod=heightBlend(sod,spread.g,mineral);
        float dust = smoothstep(.28,.80,1.0-t.y*.73-t.z*.78-sod*.43+(spread.a-.5)*.45)*(1.0-slope*.87);
        float seep = smoothstep(.23,.89,t.y+(spread.a-.51)*.54)*(1.0-slope*.85);
        float ash = smoothstep(.19,.85,t.z+(spread.a-.53)*.54);
        float scree = clamp(slope+smoothstep(.54,.76,spread.g)*.34,0.0,1.0);
        float ripple = sin(dot(warped,vec2(4.8,6.3))+spread.a*7.4);
        float stratum = sin(p.y*3.4+dot(warped,vec2(.48,.29))+coarse*6.2);
        float cracks = 1.0-smoothstep(.19,.35,mineral);
        float gravel = smoothstep(.64,.85,mineral)*grainFade;
        float deposits = smoothstep(.46,.71,spread.a*.71+grit.b*.34);
        float drifts = smoothstep(.41,.70,coarse*.70+spread.a*.30);
        float siltBands = sin(p.y*6.7+dot(warped,vec2(.32,.51))+spread.a*4.8);
        vec3 drySoil = color*mix(vec3(1.04,.97,.86),vec3(1.28,1.12,.83),drifts)
          *(1.0+ripple*.137*grainFade);
        vec3 wetSoil = color*vec3(.65,.76,.70)*(.81+spread.a*.31+siltBands*.062);
        vec3 ashSoil = color*vec3(.74,.76,.80)*(.85+deposits*.26-cracks*.58*grainFade);
        color = mix(color,drySoil,dust*.82);
        color = mix(color,wetSoil,seep*.86);
        color = mix(color,ashSoil,ash*.83);
        color *= .75+coarse*.40+fine*.16+(aggregate-.5)*.21*grainFade;
        color = mix(color,color*vec3(.77,.84,.91),slope*.34);
        color *= 1.0+scree*(stratum*.20+gravel*.37-cracks*.24*grainFade);
        color += gravel*mix(vec3(.038,.039,.040),vec3(.095,.091,.079),scree)*(1.0-seep*.60);
        vec2 lawn = texture2D(leafMask,warped*.42).gb;
        float blades = (lawn.r-.48)*grainFade;
        float gaps = smoothstep(.33,.70,lawn.g*.72+spread.a*.31);
        float thatch = .79+fine*.27+aggregate*.15+blades*.67;
        vec3 hay = mix(vec3(.31,.296,.144),vec3(.223,.312,.145),smoothstep(.44,.81,t.x+spread.a*.22));
        vec3 turf = mix(hay,vec3(.164,.275,.139),seep*.82)*thatch;
        float clumps = sin(p.x*.54+p.z*.36)*cos(p.z*.41-p.x*.17)*.29
          +sin(p.x*.22-p.z*.18)*cos(p.z*.29+p.x*.21)*.20;
        turf = mix(turf,turf*vec3(1.28,1.03,.68),smoothstep(.04,.37,clumps)*.64);
        float meadow = weathering(p.xz*.021+vec2(.12,.34));
        color *= mix(vec3(.71,.66,.61),vec3(1.14,1.10,1.03),smoothstep(.24,.74,meadow));
        turf *= .65+meadow*.49+coarse*.24+(spread.g-.5)*.19;
        turf *= mix(vec3(.73,.92,.89),vec3(1.32,1.11,.77),smoothstep(.26,.74,meadow));
        color = mix(color,turf,sod*(.96-gaps*.35*grainFade));
        n = normalize(n+vec3(grit.g-.5,0.0,mineral-.5)*(.10+scree*.12+sod*.12)*grainFade);
        soilSheen = seep*.24*(1.0-sod*.83);
        roughness = mix(mix(soilDryRoughness+scree*soilScreeRoughnessGain,soilDampRoughness,seep),turfRoughness,sod);
#ifdef FOREST_SOIL
        if (scannedSoil && depth<78.0) {
          vec3 coord = p/3.2;
          vec2 uv = coord.xz;
          if (reflectionPass<.5 && depth<14.0 && weights.y>.65)
            uv = reliefUV(uv,view,(1.0+1.6*parallaxStrength)*weights.y*(1.0-smoothstep(6.0,14.0,depth)));
          vec4 relief = texture2D(soilRelief,uv);
          vec3 earth = texture2D(soilAlbedo,uv).rgb;
          vec2 topNormal = relief.rg*2.0-1.0;
          vec3 bump = vec3(topNormal.x,0.0,-topNormal.y)*weights.y;
          if (weights.y<.995) {
            vec4 side = texture2D(soilRelief,coord.zy), frontRock = texture2D(soilRelief,coord.xy);
            relief = relief*weights.y+side*weights.x+frontRock*weights.z;
            earth = earth*weights.y+texture2D(soilAlbedo,coord.zy).rgb*weights.x
              +texture2D(soilAlbedo,coord.xy).rgb*weights.z;
            bump += vec3(0.0,1.0-2.0*side.g,2.0*side.r-1.0)*weights.x
              +vec3(2.0*frontRock.r-1.0,1.0-2.0*frontRock.g,0.0)*weights.z;
          }
          float detail = 1.0-smoothstep(38.0,78.0,depth);
          float bare = smoothstep(.19,.81,1.0-sod*.63+(meadow-.5)*.81+(relief.a-.5)*.51);
          vec3 mulch = earth*mix(vec3(.77,.94,.71),vec3(.99,.88,.77),bare);
          mulch = mix(mulch,mulch*vec3(.51,.55,.63),max(ash,seep*.78));
          float cover = detail*(.22+.66*bare);
          color = mix(color,mulch,cover);
          roughness = mix(roughness,relief.b,cover);
          n = normalize(n+(bump-n*dot(n,bump))*.68*detail);
        }
#endif
        float moistureField = weathering(p.xz*.043+vec2(.24,.57));
        float lowSpot = smoothstep(.49,.58,moistureField+.045*(fine-.5));
        puddle = lowSpot*smoothstep(.975,.998,geometryNormal.y)*(1.0-sod*.81)
          *clamp(weatherWetness*1.22+seep*.32,0.0,1.0);
        color *= 1.0-puddle*.52;
        roughness = mix(roughness,.08,puddle);
        n = normalize(mix(n,vec3(.025*(fine-.5),1.0,.019*(coarse-.5)),puddle));
      } else if (kind < 2.5) {
        vec2 uv = abs(n.y) > .65 ? t.xz : vec2(abs(n.x)>abs(n.z) ? t.z : t.x,t.y);
        vec3 finish = texture2D(grain,uv*vec2(.19,.73)).rgb;
        float wear = smoothstep(.53,.80,coarse*.75+finish.g*.38);
        float oxidation = smoothstep(.62,.83,finish.b);
        color = mix(color*(.83+.32*finish.r),vec3(.38,.36,.38),wear*.42);
        color = mix(color,color*vec3(1.03,.76,.62),oxidation*.28);
        roughness = .32+coarse*.27+oxidation*.13;
      } else {
        vec3 rubber = texture2D(grain,t.xz*vec2(.71,.37)).rgb;
        color *= .70+coarse*.24+rubber.g*.25+rubber.b*.11;
        roughness = .81;
      }
      // Hull, turret and tracks carry their own local surface coordinates.
      // Keep dirt attached to moving parts as the vehicle turns and pitches.
      float clearCoat = 0.0;
      if ((armor || castArmor || trackSteel || ceramic || (serviced && plated)) && micro>.0) {
        vec2 face = vec2(t.x+t.z,t.y);
        vec2 panelUV = abs(geometryNormal.y)>.68 ? t.xz : face;
        vec4 grit = texture2D(grain,panelUV*.78);
        vec4 flecks = texture2D(surfaceDetail,panelUV*vec2(.91,1.42));
        float stains = noiseAt(face*vec2(.92,.094)+.29);
        float buildup = smoothstep(.27,.78,grit.r*.49+stains*.35+flecks.a*.28);
        float mudLine = 1.0-smoothstep(-.23,.57,t.y+.34*(stains-.5)+.22*(grit.b-.5));
        float mud = buildup*mix(mudLine,1.0,trackSteel ? .53 : .035)*micro;
        float abrasions = texture2D(surfaceDetail,vec2(panelUV.x+panelUV.y*.24,panelUV.y)*vec2(.14,1.86)).b;
        float scratches = (1.0-smoothstep(.22,.37,abrasions))*smoothstep(.42,.64,grit.r)*micro;
        float chips = smoothstep(.58,.78,grit.b*.52+flecks.g*.56)*micro;
        float bare = ceramic ? 0.0 : clamp(scratches*.68+chips*.77,0.0,1.0);
        float water = weatherWetness*smoothstep(.24,.74,grit.r+.23*geometryNormal.y);
        if (serviced) {
          // LOD-filtered beads in part space. Avoid subpixel glints at combat distances.
          vec2 uv = panelUV*12.0;
          vec2 bead = fract(uv)-.5;
          float density = texture2D(grain,(floor(uv)+.5)*.021).r;
          float cap = (1.0-smoothstep(.04,.31,length(bead)))*smoothstep(.48,.71,density);
          cap *= hullFilm*(1.0-smoothstep(3.0,10.0,depth));
          water = clamp(hullFilm*(.52+.44*grit.g)+cap,0.0,1.0);
          n = normalize(n+vec3(bead.x,bead.y,-bead.x)*cap*.62);
          mud *= .37;
          bare *= .65;
        }
        float rust = smoothstep(.48,.71,stains)*bare*(trackSteel ? .65 : .41);
        color = mix(color,vec3(.49,.51,.52),bare);
        color = mix(color,vec3(.32,.147,.056),rust);
        vec3 silt = mix(vec3(.32,.241,.15),vec3(.133,.093,.058),water);
        color = mix(color,silt*(.73+.54*grit.g),mud*.82);
        color *= 1.0-.18*water;
        wornMetal = clamp(max(wornMetal,bare)*(1.0-mud)*(1.0-rust),0.0,1.0);
        roughness = mix(roughness,.25,bare);
        roughness = mix(roughness,.88,mud);
        roughness = mix(roughness,.16,water*.79);
        clearCoat = (trackSteel ? .06 : .38)*(1.0-wornMetal)*(1.0-mud)+water*.49;
        vec3 grainNormal = vec3(flecks.g-.5,grit.g-.5,flecks.r-.5);
        n = normalize(n+grainNormal*(castArmor ? .21 : .088)*micro);
      }
      if (serviced) {
        if (kind<3.5) roughness = mix(.87,.49,hullFilm);
        if (ceramic) { roughness = max(.38,roughness); wornMetal = 0.0; }
        roughness = max(roughness,mix(.21,.41,smoothstep(4.0,19.0,depth)));
      }
      if ((pavement || asphalt) && micro>.0) {
        vec3 wear = roadWear(p.xz,micro);
        color *= 1.0-.24*wear.x-.54*wear.y+.19*wear.z;
        roughness = clamp(roughness-.11*wear.x+.14*wear.y,.09,.96);
        if (pavement && t.y< -99.0) {
          float edge = min(t.x,t.z);
          float gravel = noiseAt(p.xz*.24)+.52*wear.z;
          float dust = 1.0-smoothstep(.08,.75,edge-.66*(gravel-.4));
          color = mix(color,vec3(.29,.238,.163)*(.62+.82*gravel),dust*.86);
          roughness = mix(roughness,.86,dust);
          wetMask *= 1.0-.79*dust;
        }
      }
      if (weatherWetness > 0.0 && (kind < 1.5 || pavement || asphalt || sidewalk || concrete)) {
        float pooling = smoothstep(.27,.75,coarse*.72+fine*.28)*smoothstep(.76,.985,n.y);
        float moisture = weatherWetness*(.35+pooling*.65);
        color *= 1.0-moisture*.28;
        roughness = mix(roughness,.25,moisture);
        if (pavement) wetMask = max(wetMask,moisture);
        else soilSheen = max(soilSheen,moisture*.36);
      }
      float facing = max(0.0, dot(n,sun));
      vec2 shadow = shadowLight(p,geometryNormal);
      vec3 halfway = normalize(sun + view);
      float shine = pow(max(0.0,dot(n,halfway)), mix(52.0,9.0,roughness));
      float skyExposure = mix(.64,1.12,smoothstep(-.44,.84,n.y));
      vec3 towardFlash = flashPosition.xyz - p;
      float flashRange = max(dot(towardFlash,towardFlash),.20);
      float flash = max(0.0,dot(n,towardFlash*inversesqrt(flashRange))) / (1.0+flashRange*.31);
      if (landscape>.5 && kind>.5 && kind<1.5) {
        float variation = .74+.36*coarse+.17*fine;
        float flatness = smoothstep(.77,.98,geometryNormal.y);
        if (landscape<1.5) {
          float frost = smoothstep(.18,.58,flatness*.66+coarse*.34-t.x*.28);
          color = mix(color,vec3(.82,.90,.99)*variation,frost);
          roughness = mix(roughness,.67,frost);
        } else if (landscape<2.5) {
          float ripples = sin(6.5*p.x+2.7*p.z+8.0*coarse+fine);
          color = mix(color,tint*variation*(1.0+.069*ripples*flatness),.74);
        } else if (landscape<3.5) {
          color = mix(color,vec3(.49,.272,.091)*variation,.37);
        } else if (landscape<4.5) {
          color *= vec3(.79,1.08,.91);
        } else {
          color = mix(color,tint*variation,.8);
        }
      }
      vec3 localLight = flashColor.rgb*flash*flashPosition.w;
      vec3 localReflection = vec3(0.0);
      float sheen = plated ? (oxideSteel ? .13 : .30)+wornMetal*.49 : wetMask*.62+soilSheen+(polymer ? .12 : 0.0);
      for (int i=0;i<4;i++) {
        if (i>=fixtureLimit) break;
        vec3 delta = fixture[i]-p;
        float d2 = max(dot(delta,delta),.1);
        vec3 incident = delta*inversesqrt(d2);
        float incidence = max(0.0,dot(n,incident));
        vec3 value = glowColor[i]/(1.0+d2*.16);
        localLight += value*(.14+.86*incidence);
        if (sheen > .025) localReflection += value*specularLobe(n,view,incident,roughness)*sheen;
      }
      for (int i=0;i<3;i++) {
        if (flood[i].w <= 0.0 || flood[i].y < p.y) continue;
        vec3 delta = flood[i].xyz-p;
        float d2 = max(dot(delta,delta),.1);
        vec3 incident = delta*inversesqrt(d2);
        float beam = smoothstep(.89,.973,incident.y);
        vec3 value = vec3(.51,.69,1.0)*beam*flood[i].w*1.8/(1.0+d2*.075);
        localLight += value*max(0.0,dot(n,incident));
        if (sheen > .025) localReflection += value*specularLobe(n,view,incident,roughness)*sheen;
      }
      // An absent headlamp is vertical. Do not normalize its zero horizontal projection.
      float lampHorizontal = dot(lampDir.xz,lampDir.xz);
      if (lampHorizontal > 0.0) {
        vec3 axle = vec3(lampDir.z,0.0,-lampDir.x)*inversesqrt(lampHorizontal);
        for (int lamp=0;lamp<2;lamp++) {
          vec3 source = headlamp+axle*(float(lamp)*2.0-1.0)*1.03;
          vec3 fromLamp = p-source;
          float lampRange = max(dot(fromLamp,fromLamp),.1);
          vec3 beam = fromLamp*inversesqrt(lampRange);
          float cone = smoothstep(.91,.988,dot(beam,lampDir));
          float facingLamp = max(.03,dot(n,-beam));
          vec3 value = vec3(.53,.76,1.0)*cone*1.57*headlampStrength/(1.0+lampRange*.016);
          localLight += value*facingLamp;
          if (pavement) localReflection += value*specularLobe(n,view,-beam,.19)*wetMask*.45;
        }
      }
#ifdef HEMISPHERIC_LIGHTING
      vec3 ambientFill = mix(groundFill,skyFill,clamp(n.y*.5+.5,0.0,1.0))*shadow.y;
      color *= ambientFill + sunlight*(1.04*facing*shadow.x) + localLight;
#else
      color *= ambient*(skyExposure*shadow.y) + sunlight*(1.04*facing*shadow.x) + localLight;
#endif
      if (pavement && reflectionsEnabled>.5 && abs(p.y-mirrorHeight)<.56 && n.y>.91) {
        vec2 ripple = vec2(coarse-.5,fine-.5)*mix(.011,.003,wetMask);
        vec2 at = clamp(reflectedSurfaceUV(p)+ripple,vec2(.002),vec2(.998));
        vec3 mirror = texture2D(reflectionMap,at).rgb;
        float fresnel = pow(1.0-clamp(dot(n,view),0.0,1.0),3.0);
        float planar = 1.0-smoothstep(.16,.56,abs(p.y-mirrorHeight));
        float weight = (.11+fresnel*.61)*wetMask*planar*mix(.76,1.0,shadow.x);
        color = mix(color,mirror,weight);
      }
      if (puddle>.005) {
        float fresnel = pow(1.0-clamp(dot(view,n),0.0,1.0),4.0);
        vec3 sky = fog*(.91+.25*max(0.0,reflect(-view,n).y));
        color = mix(color,sky*(.58+.42*shadow.x),puddle*(.16+.76*fresnel));
        color += sunlight*puddle*shadow.x*pow(max(0.0,dot(n,halfway)),190.0)*.62;
      }
      color += localReflection;
      if (clearCoat>.001) {
        vec3 reflected = reflect(-view,n);
        float grazing = pow(1.0-clamp(dot(view,n),0.0,1.0),4.0);
        vec3 sky = mix(ambient*vec3(.53,.46,.32),fog*1.21,smoothstep(-.25,.62,reflected.y));
        float gloss = pow(max(.0,dot(n,halfway)),mix(165.0,46.0,roughness));
        color += clearCoat*(sky*(.14+.62*grazing)+sunlight*shadow.x*gloss*.72);
      }
      if (terrainDetail > .5 && (kind < .5 || plated || armor)) {
        // GGX distribution, Schlick Fresnel and Smith visibility for direct sunlight.
        float nv = max(.01,dot(n,view));
        float nh = clamp(dot(n,halfway),0.0,1.0);
        float r = clamp(roughness,.24,1.0);
        float a2 = r*r*r*r;
        float denom = 1.0-nh*nh*(1.0-a2);
        float distribution = a2/(3.14159*denom*denom);
        float k = (r+1.0)*(r+1.0)*.125;
        float visibility = .25/(mix(nv,1.0,k)*mix(facing,1.0,k));
        vec3 f0 = mix(vec3(.04),vec3(.53,.56,.59),wornMetal);
        vec3 fresnel = mix(f0,vec3(1.0),pow(1.0-clamp(dot(view,halfway),0.0,1.0),5.0));
        color *= (1.0-fresnel)*(1.0-.65*wornMetal);
        color += sunlight*shadow.x*facing*min(vec3(2.0),fresnel*distribution*visibility);
      } else {
        color += sunlight*shine*shadow.x*facing*(.26-roughness*.15);
      }
      if (plated) {
        vec3 reflectedSky = reflect(-view,n);
        float upperSky = smoothstep(-.16,.71,reflectedSky.y);
        float rim = pow(1.0-clamp(dot(geometryNormal,view),0.0,1.0),3.0);
#ifdef HEMISPHERIC_LIGHTING
        float reflectedHemisphere = mix(upperSky,reflectedSky.y*.5+.5,roughness);
        vec3 environment = mix(groundFill,skyFill,reflectedHemisphere);
#ifdef ENVIRONMENT_MAP
        if (probeHalfSize.x <= 0.0) {
          environment = sampleEnvironment(reflectedSky,roughness);
        } else {
          vec3 fromCenter = p-probeCenter;
          vec3 fraction = abs(fromCenter)/probeHalfSize;
          float edge = max(fraction.x,max(fraction.y,fraction.z));
          if (edge < 1.0) {
            vec3 directionSign = mix(vec3(-1.0),vec3(1.0),step(vec3(0.0),reflectedSky));
            vec3 travel = (directionSign*probeHalfSize-fromCenter)/
              (directionSign*max(abs(reflectedSky),vec3(.0001)));
            vec3 hitFromCenter = fromCenter+reflectedSky*min(travel.x,min(travel.y,travel.z));
            environment = mix(sampleEnvironment(hitFromCenter,roughness),environment,smoothstep(.75,1.0,edge));
          }
        }
#endif
        color += environment*(.12+rim*.16)*(1.0-roughness*.55)*(oxideSteel ? .38 : 1.0);
#else
        float scatter = .28 + upperSky*.72;
        color += vec3(.064,.084,.112)*scatter*(.62+rim*.65)*(oxideSteel ? .38 : 1.0);
#endif
      }
      if (liquidBounds.w > .5 && p.y < 7.0) {
        float bank = max(0.0,liquidDistance(p.xz));
        if (liquidBounds.w < 1.5) {
          float wet = (1.0-smoothstep(.12,2.6,bank))*(1.0-smoothstep(.07,1.3,p.y));
          color *= mix(vec3(1.0),vec3(.66,.76,.77),wet);
        } else {
          float glow = (1.0-smoothstep(.2,9.0,bank))*exp(-max(0.0,p.y)*.28);
          glow *= .72+noiseAt(p.xz*.12+vec2(time*.12,0.0))*.38;
          color += vec3(.138,.045,.010)*glow;
        }
      }
    } else if (kind < 4.5 || cityWater) {
      float shore = cityWater ? texturePoint.y : max(0.0,-liquidDistance(p.xz));
      color = waterColor(p,view,shore,depth,cityWater ? texturePoint.z : -1.0);
    } else if (kind < 5.5) {
      color = lavaColor(p,max(0.0,-liquidDistance(p.xz)),depth);
    } else if (grassCarpet || grassBlade) {
      float range = length(p.xz-grassCenter);
      float end = cityMap>.5
        ? (grassBlade ? ${cityGrassLod.near.fadeEnd.toFixed(1)} : ${cityGrassLod.far.fadeEnd.toFixed(1)})
        : (grassBlade ? ${grassLod.near.fadeEnd.toFixed(1)} : ${grassLod.far.fadeEnd.toFixed(1)});
      float start = cityMap>.5
        ? (grassBlade ? ${cityGrassLod.near.fadeStart.toFixed(1)} : ${cityGrassLod.far.fadeStart.toFixed(1)})
        : (grassBlade ? ${grassLod.near.fadeStart.toFixed(1)} : ${grassLod.far.fadeStart.toFixed(1)});
      float fade = smoothstep(start,end,range);
      if (cityMap>.5 && grassCarpet) {
        float detail = smoothstep(${cityGrassLod.near.fadeStart.toFixed(1)},${cityGrassLod.near.fadeEnd.toFixed(1)},range);
        if (detail <= texturePoint.x) discard;
      }
      if (range >= end || fade > texturePoint.x) discard;
      if (grassDensity < 1.0) {
        // Permute the stable blade rank so density does not select a single end of the fade range.
        float rank = floor(texturePoint.x*255.0+.5);
        if (mod(rank*5.0,256.0) >= grassDensity*256.0) discard;
      }
      float light = meadowLight(p);
      float v = texturePoint.y;
      vec3 leafColor = tint;
      vec3 bladeNormal = normalize(vec3(n.x,n.y+.38*v,n.z));
      float exposure = smoothstep(.03,.93,v);
      float shade = mix(.38,1.21,exposure);
      float straw = smoothstep(.68,.98,fract(texturePoint.x*31.0));
      leafColor *= mix(vec3(.93,.95,.89),vec3(1.31,1.04,.74),straw);
      leafColor = mix(leafColor,vec3(.58,.47,.23),straw*exposure*.44);
      float incidence = abs(dot(bladeNormal,sun));
      float transmission = pow(max(0.0,dot(sun,-view)),3.0)*(.27+.73*exposure);
      vec3 halfway = normalize(sun+view);
      float highlight = pow(max(0.0,dot(bladeNormal,halfway)),21.0)*exposure;
      color = leafColor*shade*
        (ambient*(.85+.27*light)+sunlight*(.17+light*(.35+incidence*.32)));
      color += light*(leafColor*sunlight*vec3(.76,.88,.29)*transmission*(.72+.65*exposure)+sunlight*highlight*(grassBlade ? .106 : .043))*(1.0-fade*.68);
    } else if (grass || foliage || bark || leaves) {
      if (!grass && chaseTarget.w>.5) {
        vec3 sight = chaseTarget.xyz-eye;
        vec3 offset = p-eye;
        float along = dot(offset,sight)/max(.1,dot(sight,sight));
        if (along>0.0 && along<1.14) {
          float radius = mix(1.0,2.4,min(1.0,along));
          float clearance = length(offset-sight*along);
          float fade = (1.0-smoothstep(radius,radius+.65,clearance))*(1.0-smoothstep(.95,1.14,along));
          if (fade > fract(dot(floor(gl_FragCoord.xy),vec2(.7548,.5698)))) discard;
        }
      }
      // Diffuse sky and ground bounce. Keep the low-uniform variant usable.
      float upper = clamp(.53+.45*n.y,0.0,1.0);
#ifdef HEMISPHERIC_LIGHTING
      vec3 soilLight = groundFill;
      vec3 skyLight = skyFill;
#else
      vec3 soilLight = ambient*vec3(.85,.82,.69);
      vec3 skyLight = ambient*.90+fog*.18;
#endif
      vec3 bounce = soilLight*(vec3(.92,1.12,.78)+sunlight*.24*max(sun.y,0.0));
      vec3 forestFill = mix(bounce,skyLight,upper);
      forestFill += sunlight*vec3(.046,.068,.024)*(1.0-upper)*max(sun.y,0.0);
      if (leaves) {
        vec4 canopy = texture2D(leafMask,texturePoint.xy);
        float visibility = smoothstep(.36,1.70,length(eye-p));
        float cutoff = mix(.41,.28,smoothstep(65.0,170.0,depth));
        if (canopy.a < cutoff || visibility < fract(dot(floor(gl_FragCoord.xy),vec2(.7548,.5698)))) discard;
        vec2 light = shadowLight(p,geometryNormal);
        float tip = texturePoint.x>.5 ? texturePoint.y : fract(texturePoint.y*2.0);
        float age = smoothstep(.34,.81,canopy.r);
        vec3 leafColor = color*mix(vec3(.53,.57,.55),vec3(1.29,1.09,.86),age);
        leafColor *= (.78+.34*tip)*vec3(1.06,.94,.96);
        leafColor = mix(leafColor,vec3(dot(leafColor,vec3(.25,.62,.13))),.13);
        float incidence = abs(dot(n,sun));
        float transmit = pow(max(0.0,dot(-view,sun)),3.0)*mix(.30,1.0,light.x);
        color = leafColor*(forestFill*mix(.81,1.09,clamp(n.y+.24,0.0,1.0))*light.y
          + sunlight*(.29+incidence*.60)*mix(.36,1.0,light.x));
        // Thin leaf transmission with less light through dense overlapping leaves.
        float thickness = smoothstep(.16,.88,canopy.r)*(.58+.42*tip);
        vec3 diffusion = exp(-vec3(1.32,.68,2.8)*(1.12-thickness));
        color += leafColor*sunlight*diffusion*transmit*(1.12+.68*age);
        color += sunlight*leafColor*.14*max(0.0,dot(-n,sun))*light.x;
        color += leafColor*vec3(.055,.078,.092)*light.y;
      } else if (bark) {
        vec2 light = shadowLight(p,geometryNormal);
        bool birch = tint.r > .36;
        float warp = weathering(p.xz*.19+p.y*.037);
        bool trunk = abs(texturePoint.y-.5)<.004;
        float around = trunk ? texturePoint.x*2.0 : p.x+p.z;
        vec2 barkUV = vec2(around+.054*warp,p.y+.043*warp);
        barkUV = parallaxUV(barkUV,vec2(dot(view.xz,vec2(n.z,-n.x)),view.y),dot(n,view),vec2(1.0,.36),depth);
        vec3 fibers = texture2D(grain,barkUV*vec2(2.0,.24)).rgb;
        float relief = texture2D(surfaceDetail,barkUV*vec2(1.0,.36)).g;
        float nearBark = 1.0-smoothstep(9.0,32.0,depth);
        if (birch) {
          // Break up repeated lenticels along the trunk without opening the UV seam.
          float patches = noiseAt(barkUV*vec2(1.5,.37));
          float scars = noiseAt(vec2(barkUV.x*1.5+p.y*.23,barkUV.y*3.71+patches*.13));
          float marks = smoothstep(.63,.78,scars*.73+patches*.22+fibers.g*.13);
          float peel = texture2D(surfaceDetail,barkUV*vec2(.5,.41)).b;
          color = mix(color*(.82+relief*.28+.21*peel),vec3(.064,.061,.055),marks*.91);
          n = normalize(n+vec3(0.0,(peel-.5)*nearBark*.57,0.0));
        } else {
          // Warp the wood grain lengthwise, then sample the adjacent ridge
          // to tilt the surface normal across the furrow.
          vec2 uv = vec2(barkUV.y*.105,barkUV.x*.5+.022*relief);
          float ridge = texture2D(surfaceDetail,uv).b;
          float slope = texture2D(surfaceDetail,uv+vec2(0.0,.004)).b-ridge;
          n = normalize(n+vec3(-n.z,0.0,n.x)*slope*nearBark*1.65);
          float grooves = smoothstep(.43,.75,fibers.b*.73+relief*.43);
          color *= (.84+fibers.r*.56-grooves*.49)*mix(1.0,.49+ridge,nearBark);
          float moss = smoothstep(.49,.76,warp)*smoothstep(-.25,.84,-dot(n,sun));
          color = mix(color,vec3(.16,.205,.083)*(.59+fibers.r*.74),moss*.62);
        }
        color *= forestFill*mix(.69,1.13,light.y)+sunlight*max(0.0,dot(n,sun))*.83*light.x;
        color += vec3(.021,.018,.013)*(.4+fibers.r*.92);
      } else {
        if (grass) {
          float fade = smoothstep(39.0,61.0,length(eye-p));
          if (fade > fract(dot(floor(gl_FragCoord.xy),vec2(.7548,.5698)))) discard;
        }
        vec2 light = shadowLight(p,geometryNormal);
        vec2 plantUV = p.xz*.43+p.y*.18;
        vec3 fibers = texture2D(grain,plantUV).rgb;
        float relief = texture2D(surfaceDetail,plantUV*vec2(1.25,1.71)).g;
        float scatter = .24+.58*abs(dot(n,sun));
        float veins = smoothstep(.51,.77,relief*.65+fibers.g*.43);
        color *= .78+fibers.r*.45+veins*.23;
        color *= forestFill*mix(.79,1.11,clamp(n.y+.25,0.0,1.0))*light.y
          + sunlight*scatter*mix(.42,1.0,light.x);
        color += tint*vec3(.22,.29,.105)*pow(max(0.0,dot(-view,sun)),3.0)*light.x;
      }
    } else if (optics) {
      float fresnel = pow(1.0-clamp(dot(n,view),0.0,1.0),3.5);
      vec3 reflected = reflect(-view,n);
      float sky = smoothstep(-.23,.68,reflected.y);
      float sparkle = pow(max(0.0,dot(reflected,sun)),56.0);
      vec3 coating = mix(tint*.59,vec3(.13,.35,.46)+tint*.29,sky);
      vec3 horizon = mix(ambient*vec3(.31,.38,.28),fog,smoothstep(-.06,.12,reflected.y));
      color = tint*.43+coating*(.26+fresnel*.55)+sunlight*sparkle*.62;
      if (serviced) color += vec3(.14,.43,.54)*fresnel + vec3(.28,.11,.06)*sky*sky;
      color += horizon*vec3(.29,.44,.47)*(.34+.66*fresnel);
    } else if (kind < 6.5 || beacon) {
      color *= 1.23;
    }
    if (landscape>.5 && landscape<1.5 && (foliage || leaves)) {
      float cap = smoothstep(.1,.94,geometryNormal.y+.52*noiseAt(p.xz*.78));
      color = mix(color,vec3(.71,.81,.94)*(ambient+.51*sunlight),cap*.86);
    }
    vec2 wind = vec2(time*.013,-time*.007);
    vec2 mistUV = mix(eye.xz,p.xz,.59)*vec2(.008,.015)+wind;
    if (weatherWetness>.08) {
      if ((pavement || asphalt || sidewalk || (kind>.5 && kind<1.5)) && n.y>.78) {
        float puddle = smoothstep(.49,.69,noiseAt(p.xz*.054)+noiseAt(p.xz*.28)*.18)*weatherWetness;
        float rings = sin(98.0*length(fract(p.xz*1.9)-.5)-time*17.0);
        color = mix(color,color*.34+fog*(.23+.6*pow(1.0-abs(view.y),3.0)+rings*.023*rainfall),puddle);
      }
      if ((armor || plated || paint || castArmor) && depth<30.0) {
        float lateral = texturePoint.x+.73*texturePoint.z;
        float flow = texturePoint.y+time*.34;
        float streak = noiseAt(vec2(lateral*14.0+noiseAt(texturePoint.xy*3.0)*.62,flow*.82));
        float film = smoothstep(.57,.84,streak)*weatherWetness*(1.0-abs(n.y));
        color = mix(color,color*.71+fog*.21,film*(.26+.74*rainfall));
      }
    }
    float pockets = mix(.76,1.30,noiseAt(mistUV));
    if (grass || grassBlade || grassCarpet || (kind>.5 && kind<1.5)) {
      if (rutCount>0 && depth<50.0) {
        for (int j=0;j<18;j++) {
          if (j>=rutCount) break;
          vec4 rut = wheelRuts[j];
          vec2 off = p.xz-rut.xy;
          float width = abs(abs(dot(off,vec2(rut.w,-rut.z)))-1.1);
          if (width<.39 && abs(dot(off,rut.zw))<.79) {
            if (grass || grassBlade || grassCarpet) discard;
            color *= .53+.47*smoothstep(.22,.39,width);
            break;
          }
        }
      }
      if (charCount>0) {
        float nearest = 10.0;
        for (int i=0;i<8;i++) {
          if (2*i>=charCount) break;
          vec2 off = p.xz-charCenters[i].xy;
          nearest = min(nearest,dot(off,off));
          if (2*i+1<charCount) {
            off = p.xz-charCenters[i].zw;
            nearest = min(nearest,dot(off,off));
          }
        }
        if (nearest<5.0) {
          float soot = 1.0-smoothstep(.35,2.4,nearest+(noiseAt(p.xz*.58)-.5)*2.1);
          if ((grassBlade || grassCarpet) && soot>.76) discard;
          color *= mix(vec3(1.0),vec3(.29,.145,.086),soot);
        }
      }
      for (int i=0;i<3;i++) {
        vec4 site = burnSite[i];
        if (site.z>0.0) {
          float d = length(p.xz-site.xy)/site.z;
          float charred = (1.0-smoothstep(.57,1.0,d))*site.w;
          color = mix(color,color*vec3(.21,.105,.065),charred);
        }
      }
    }
    // Apply the transient lights to vegetation as well as solid surfaces.
    for (int i=0;i<2;i++) {
      if (blastLight[i].w>0.0) {
        vec3 delta = blastLight[i].xyz-p;
        float d2 = dot(delta,delta);
        float diffuse = .23+.77*max(dot(n,delta*inversesqrt(d2+.01)),0.0);
        color += (color+.095)*blastTint[i]*blastLight[i].w*diffuse/(1.0+.12*d2);
      }
    }
    float range = length(p-eye);
    float haze = fogAmount(range,eye.y,p.y,pockets);
    vec3 hazeLight = reflectionPass < .5 ? floodFog(eye,-view,range)*pockets : vec3(0.0);
    float forwardSun = pow(max(dot(-view,sun),0.0),10.0);
    vec3 air = fog+sunlight*forwardSun*(.08+.22*(1.0-smoothstep(.2,.6,sun.y)));
    float aerial = smoothstep(18.0,112.0,range);
    float blue = aerial*(1.0-forwardSun)*smoothstep(.04,.44,sun.y);
    air = mix(air,fog*vec3(.86,.95,1.09),blue*.66);
    haze += (1.0-haze)*aerial*.19;
    if (kind < .5) haze *= 1.0-.43*smoothstep(12.0,55.0,p.y);
    vec3 radiance = mix(color,air,haze*(beacon ? .78 : 1.0))+hazeLight;
    gl_FragColor = vec4(valleyFog(radiance,-view,range)*exposureScale,1.0);
  }
`;

const SCREEN_VERTEX = `
  attribute vec2 corner;
  varying vec2 screen;
  void main() {
    screen = corner;
    gl_Position = vec4(corner, 0.0, 1.0);
  }
`;

const SKY_FRAGMENT = `
  precision highp float;
  uniform vec3 eye, right, up, front, sun, sunlight, zenith, fog;
  uniform float exposureScale;
  ${INDUSTRIAL_LIGHT}
  uniform float mirrorSky;
  uniform vec2 zoom;
  uniform vec2 sampleShift;
  uniform sampler2D grain;
  uniform float time, volumeEnabled;
  uniform vec2 storm;
  varying vec2 screen;

  // Horizontal slices of a moving cloud bank, bounded at 85 and 126 metres.
  float cloudDensity(vec3 point) {
    vec2 uv = (point.xz+time*vec2(.91,-.43))*.00145;
    float height = (point.y-85.0)/41.0;
    float shape = texture2D(grain,uv+height*.027).r*.68
      +texture2D(grain,uv*2.85-height*.09).r*.23
      +texture2D(grain,uv*7.1+height*.16).r*.09;
    return smoothstep(.44,.67,shape-.44*(height-.45)*(height-.45));
  }

  void main() {
    vec3 ray = normalize(front + right*(screen.x-sampleShift.x)/zoom.x + up*(screen.y-sampleShift.y)/zoom.y);
    float rise = clamp(ray.y, 0.0, 1.0);
    float facing = clamp(dot(ray,sun),0.0,1.0);
    float sunset = 1.0-smoothstep(.22,.54,sun.y);
    float path = 1.0/(rise+.14);
    vec3 opticalDepth = vec3(.07,.14,.29)*path;
    vec3 transmittance = exp(-opticalDepth);
    float rayleigh = .375*(1.0+facing*facing);
    float mie = .013/pow(1.64-1.6*facing,1.5);
    vec3 color = mix(fog,zenith,smoothstep(.0,.56,rise));
    color += sunlight*((1.0-transmittance)*rayleigh*.32+transmittance*mie*.68);
    color += sunlight*sunset*vec3(.38,.16,.07)*exp(-rise*4.0)*(.35+facing);
    color += sunlight*(.16*pow(facing,165.0)+1.55*smoothstep(.99948,.99987,facing));
    float layer = .45;
    if (volumeEnabled > .5 && abs(ray.y) > .025) {
      float a = (85.0-eye.y)/ray.y;
      float b = (126.0-eye.y)/ray.y;
      float entry = max(0.0,min(a,b));
      float stepSize = (min(1800.0,max(a,b))-entry)/8.0;
      if (stepSize > 0.0) {
        float visibility = 1.0;
        vec3 radiance = vec3(0.0);
        for (int i=0;i<8;i++) {
          vec3 point = eye+ray*(entry+(float(i)+.5)*stepSize);
          float density = cloudDensity(point);
          float opacity = 1.0-exp(-density*stepSize*.041);
          float light = clamp(.43+(point.y-105.0)*.014+.64*(density-cloudDensity(point+sun*12.0)),.0,1.0);
          vec3 lit = fog*.47+sunlight*(.09+light*(.47+.35*pow(facing,8.0)));
          radiance += visibility*opacity*lit;
          visibility *= 1.0-opacity;
        }
        layer = 1.0-visibility;
        color = mix(color,color*visibility+radiance,1.0-smoothstep(720.0,1800.0,entry));
      }
    } else if (volumeEnabled < .5) {
      vec2 uv = ray.xz/(.17+rise)*.128+vec2(time*.00073,-time*.00041);
      layer = texture2D(grain,uv).r;
      color = mix(color,fog*.64+sunlight*.22,smoothstep(.45,.68,layer)*smoothstep(.0,.17,rise));
    }
    vec3 horizon = fog+sunlight*pow(facing,10.0)*(.08+.22*sunset);
    color = mix(horizon,color,smoothstep(.0,.14,abs(ray.y)));
    if (storm.x>0.0) {
      float cloud = texture2D(grain,ray.xz/(.29+abs(ray.y))*.27+time*.012).r;
      color = mix(color,vec3(.09,.132,.21)*(.43+cloud*.92),storm.x*.88);
      float bolt = abs(screen.x-.46-.04*sin(screen.y*17.0)-.024*sin(screen.y*51.0)-.009*sin(screen.y*173.0));
      color += storm.y*(vec3(.37,.55,.88)+vec3(3.0)*exp(-bolt*170.0)*smoothstep(.0,.15,screen.y));
    }
    if (mirrorSky < .5) color += floodFog(eye,ray,125.0)*(.83+layer*.31);
    gl_FragColor = vec4(color*exposureScale,1.0);
  }
`;

const PARTICLE_VERTEX = `
  attribute vec3 point;
  attribute vec2 uv;
  attribute vec4 shade;
  attribute vec2 variation;
  uniform vec3 eye, right, up, front;
  uniform vec2 zoom;
  uniform vec2 sampleShift;
  uniform float clipNear, viewDistanceScale;
  varying vec2 coord, detail;
  varying vec4 diffuse;
  varying float depth, altitude, viewerDistance;
  void main() {
    vec3 delta = point-eye;
    depth = dot(delta,front);
    altitude = point.y;
    viewerDistance = length(delta);
    gl_Position = vec4(dot(delta,right)*zoom.x,dot(delta,up)*zoom.y,
      depth*(1.0+clipNear*(.00375/viewDistanceScale))-2.0*clipNear,depth);
    gl_Position.xy += sampleShift*depth;
    coord = uv;
    diffuse = shade;
    detail = variation;
  }
`;

const PARTICLE_FRAGMENT = `
  precision highp float;
  uniform sampler2D grain;
  uniform vec3 eye, fog;
  uniform float exposureScale;
  ${ATMOSPHERIC_FOG}
  uniform float time, mirrorClip;
  varying vec2 coord, detail;
  varying vec4 diffuse;
  varying float depth, altitude, viewerDistance;
  void main() {
    if (altitude < mirrorClip) discard;
    float radius = length(coord);
    float alpha;
    vec3 color = diffuse.rgb;
    float kind = detail.y;
    vec2 drift = vec2(detail.x,detail.x*.683-time*.041);
    if (kind < .5) {
      float broad = texture2D(grain,coord*.20+drift).r;
      float fine = texture2D(grain,coord*.57+drift*.69).r;
      float density = broad*.74 + fine*.26;
      alpha = (1.0-smoothstep(.23,1.0,radius + (.53-density)*.52)) * (.47+density*.71);
      color *= .69 + broad*.52 + clamp(coord.y,0.0,1.0)*.10;
      alpha *= smoothstep(-.16,.19,altitude);
    } else if (kind < 1.5) {
      float ray = max(.21,1.0-abs(coord.y)*4.3) * (1.0-abs(coord.x));
      float center = 1.0-smoothstep(.01,.66,radius);
      alpha = max(center,ray*.39)*(1.0-smoothstep(.62,1.0,radius));
      color = mix(color,vec3(1.0,.94,.83),center*.42);
    } else if (kind < 2.5) {
      float spine = 1.0-smoothstep(.06,.95,abs(coord.y));
      float head = smoothstep(-1.0,.36,coord.x) * (1.0-smoothstep(.69,1.0,coord.x));
      alpha = spine*head;
      color = mix(color,vec3(1.0,.94,.83),head*.33*spine);
    } else if (kind < 3.5) {
      float edge = max(abs(coord.x)*.87+abs(coord.y)*.56,abs(coord.y));
      alpha = 1.0-smoothstep(.52,.88,edge);
      color *= .75+.28*coord.y;
    } else if (kind < 4.5) {
      float rough = (texture2D(grain,coord*.44+drift).r-.5)*.035;
      float ring = 1.0-smoothstep(.026,.095,abs(radius-.77+rough));
      float inner = 1.0-smoothstep(.021,.065,abs(radius-.55+rough));
      alpha = ring*.81 + inner*.26;
    } else if (kind > 16.5) {
      vec2 flame = coord*vec2(1.38,.88);
      float noise = texture2D(grain,flame*.31+drift-vec2(0.0,time*.47)).r;
      float core = 1.0-smoothstep(.07,.87,length(flame)+(.49-noise)*.66);
      color = mix(vec3(1.6,.12,.012),vec3(2.2,1.43,.34),core*core);
      alpha = core;
    } else if (kind > 15.5) {
      // March a noisy density volume along the local eye ray through a sphere.
      if (radius>=1.0) discard;
      float h = sqrt(1.0-radius*radius);
      float trans = 1.0;
      vec3 scatter = vec3(0.0);
      for (int i=0;i<8;i++) {
        vec3 q = vec3(coord,h*(.875-float(i)*.25));
        float a = texture2D(grain,q.xy*.38+q.z*.19+drift).r;
        float b = texture2D(grain,q.yz*.57+q.x*.14+drift*.64).r;
        float density = max(0.0,a*.6+b*.4-.32)*(1.0-dot(q,q));
        float opacity = 1.0-exp(-density*h*2.7);
        scatter += trans*opacity*(color+vec3(.27,.235,.20)*max(.0,q.y+q.z*.39));
        trans *= 1.0-opacity;
      }
      alpha = 1.0-trans;
      color = scatter/max(alpha,.001);
    } else if (kind > 14.5) {
      float beam = exp2(-abs(coord.y)*68.0)*(1.0-smoothstep(.04,1.0,abs(coord.x)));
      float star = exp2(-abs(coord.x)*84.0-abs(coord.y)*9.0);
      alpha = beam+star+exp2(-radius*9.0);
      color = mix(color*1.65,vec3(2.0),min(1.0,beam+star));
    } else if (kind > 13.5) {
      // Concentric light fronts with a fragmented trailing arc.
      float edge = abs(radius-.82);
      float arc = texture2D(grain,coord*.44+drift).r;
      float rim = 1.0-smoothstep(.004,.016,edge);
      float echo = 1.0-smoothstep(.002,.012,abs(radius-.744));
      alpha = rim+.54*exp2(-edge*32.0)+echo*smoothstep(.34,.66,arc);
      color = color*1.7+vec3(.55)*rim;
    } else if (kind > 12.5) {
      // Reconstruct a hemisphere on the billboard to wrap the turbulent plasma.
      float z = sqrt(max(0.0,1.0-radius*radius*1.4872));
      vec2 uv = coord/(.68+z)+drift;
      float field = texture2D(grain,uv*.36).r*.68+texture2D(grain,uv*.83-time*.13).r*.32;
      float edge = abs(radius-.82+(field-.5)*.064);
      float rim = 1.0-smoothstep(.004,.023,edge);
      float veins = exp2(-abs(field-.54)*46.0);
      alpha = rim+.76*exp2(-edge*18.0)+
        (1.0-smoothstep(.78,.83,radius))*(.08+veins*.47+field*.26)*(1.0-z*.74);
      color = color*1.65+vec3(.85,.76,.62)*rim;
    } else if (kind > 11.5) {
      float lug = 1.0-smoothstep(.15,.43,abs(fract(coord.x*3.1+abs(coord.y)*.19)-.5));
      float edge = (1.0-smoothstep(.67,1.0,abs(coord.x)))*(1.0-smoothstep(.58,1.0,abs(coord.y)));
      alpha = (.40+lug*.60)*edge;
    } else if (kind > 10.5) {
      float ring = 1.0-smoothstep(.03,.13,abs(radius-.63));
      float outer = 1.0-smoothstep(.02,.07,abs(radius-.85));
      float core = 1.0-smoothstep(.05,.45,radius);
      alpha = ring*.72 + outer*.23 + core*.55;
      color = mix(color,vec3(.87,.97,1.0),core*.53);
    } else if (kind > 9.5) {
      float advance = clamp((coord.x+.52)/1.52,0.0,1.0);
      float cone = (1.0-smoothstep(.04,.44*(1.0-advance)+.05,abs(coord.y))) *
        smoothstep(-.73,-.28,coord.x)*(1.0-smoothstep(.58,1.0,coord.x));
      float halo = 1.0-smoothstep(.1,.77,length(vec2(coord.x+.28,coord.y)));
      alpha = max(cone*.91,halo*.42);
      color = mix(color,vec3(1.0,.95,.82),cone*.46);
    } else if (kind > 8.5) {
      float grainValue = texture2D(grain,coord*.52+drift).r;
      float edge = radius + (grainValue-.5)*.13;
      float front = 1.0-smoothstep(.016,.095,abs(edge-.78));
      float shoulder = 1.0-smoothstep(.045,.19,abs(edge-.70));
      alpha = (front*.82+shoulder*.29) * (.44+grainValue*.56);
      color = mix(color*.48,vec3(1.0,.90,.69),front*.52);
    } else if (kind > 7.5) {
      float core = 1.0-smoothstep(.035,.34,radius);
      float halo = exp2(-5.5*radius)*(1.0-smoothstep(.47,1.0,radius));
      alpha = core*.72 + halo*.28;
      color = mix(color,vec3(1.0,.98,.90),core);
    } else if (kind > 6.5) {
      float foam = texture2D(grain,coord*vec2(.52,.81)+drift).r;
      float taper = 1.0-smoothstep(.56,1.0,abs(coord.x));
      float bend = coord.y + .29*coord.x*coord.x + (foam-.5)*.21;
      float front = 1.0-smoothstep(.025,.26,abs(bend+.19));
      float rear = 1.0-smoothstep(.03,.27,abs(bend-.25));
      alpha = max(front,rear*.54)*taper*smoothstep(.15,.73,foam+.12);
      color = mix(color*.82,color*1.16,foam);
    } else if (kind > 5.5) {
      float broad = texture2D(grain,coord*.33+drift*.82).r;
      float fine = texture2D(grain,coord*.89-drift*.38).r;
      float turbulent = radius+(broad-.5)*.59+(fine-.5)*.17;
      float envelope = 1.0-smoothstep(.31,1.04,turbulent);
      float core = 1.0-smoothstep(.08,.78,turbulent);
      alpha = envelope*(.49+broad*.43);
      color = mix(color*.65,vec3(1.0,.83,.58),core*.76);
    } else {
      float rough = texture2D(grain,coord*.29+vec2(detail.x,detail.x*.683)).r;
      alpha = (1.0-smoothstep(.16,.87,radius+(rough-.51)*.37))*(.59+rough*.42);
    }
    float haze = fogAmount(viewerDistance,eye.y,altitude,1.0);
    color = mix(color,fog,haze);
    gl_FragColor = vec4(color*exposureScale,alpha*diffuse.a*(1.0-haze*.87));
  }
`;

const BLOOM_FRAGMENT = `
  precision highp float;
  varying vec2 screen;
  uniform sampler2D source;
  uniform vec2 stepUV;
  uniform float extract;
  vec3 sampleLight(vec2 uv) {
    vec3 rgb = texture2D(source,uv).rgb;
    float bright = max(rgb.r,max(rgb.g,rgb.b));
    return rgb*mix(1.0,smoothstep(.56,.98,bright),extract);
  }
  void main() {
    vec2 uv=screen*.5+.5;
    vec3 blur=sampleLight(uv)*.227;
    blur+=(sampleLight(uv+stepUV*1.385)+sampleLight(uv-stepUV*1.385))*.316;
    blur+=(sampleLight(uv+stepUV*3.231)+sampleLight(uv-stepUV*3.231))*.070;
    gl_FragColor=vec4(blur,1.0);
  }
`;

const AMBIENT_OCCLUSION_FRAGMENT = `
  precision highp float;
  varying vec2 screen;
  uniform sampler2D depthSource, sunDepth;
  uniform vec3 eye, right, up, front;
  uniform float shafts;
  ${LIGHT_PROJECTION}

  // Integrate single scattering only between the camera and the first visible surface.
  float sunlightVolume(vec3 ray,float distanceLimit) {
    float alignment = clamp(dot(ray,sun),0.0,1.0);
    float phase = .045+.042/pow(1.49-1.4*alignment,1.5);
    float travel = min(66.0,distanceLimit);
    vec3 origin = lightPosition(eye)*.5+.5;
    vec3 span = lightPosition(eye+ray*travel)*.5+.5-origin;
    float jitter = fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    float integral = 0.0;
    for (int i=0;i<20;i++) {
      float t = (float(i)+jitter)*.05;
      vec3 samplePoint = origin+span*t;
      vec3 bounds = min(samplePoint,1.0-samplePoint);
      float margin = min(bounds.x,min(bounds.y,bounds.z));
      float blocker = dot(texture2D(sunDepth,samplePoint.xy).rg,vec2(1.0,1.0/255.0));
      float visible = step(samplePoint.z-.0004,blocker)*smoothstep(.0,.08,margin);
      float altitude = max(.0,eye.y+ray.y*t*travel);
      integral += visible*exp(-t*travel*.022-altitude*.048);
    }
    return clamp(phase*integral*travel*.00148,0.0,1.0);
  }
  uniform vec2 scenePixel, zoom;
  uniform float clipNear, clipLimit, quality;
  float depthAt(vec2 uv) { return texture2D(depthSource,uv).r; }
  vec3 reconstruct(vec2 uv,float depth) {
    float z=clipNear/(clipLimit-depth);
    return vec3((uv*2.0-1.0)*z/zoom,z);
  }
  // Short screen-space rays catch thin occluders below the sun map texel size.
  float contactShadow(vec3 p,vec3 normal) {
    vec3 dir = vec3(dot(right,sun),dot(up,sun),dot(front,sun));
    float facing = dot(dir,normal);
    if (facing<=.03 || p.z>32.0) return 0.0;
    float shadow = 0.0;
    for (int i=1;i<=7;i++) {
      float t = float(i);
      vec3 q = p+normal*(.009+.0007*p.z)+dir*(.022*t+.006*t*t);
      if (q.z<clipNear) break;
      vec2 uv = .5+.5*zoom*q.xy/q.z;
      if (any(lessThan(uv,vec2(.0))) || any(greaterThan(uv,vec2(1.0)))) break;
      float gap = q.z-clipNear/(clipLimit-depthAt(uv));
      float blocker = smoothstep(.009,.034,gap)*(1.0-smoothstep(.08,.22,gap));
      shadow = max(shadow,blocker*(1.0-t*.105));
    }
    return shadow*smoothstep(.03,.34,facing)*(1.0-smoothstep(16.0,32.0,p.z));
  }
  float sampleOccluder(vec2 uv,vec3 p,vec3 normal) {
    vec3 delta=reconstruct(uv,depthAt(uv))-p;
    float d2=dot(delta,delta);
    float angle=dot(normal,delta)*inversesqrt(max(d2,.00001));
    return smoothstep(.10,.65,angle)*(1.0-smoothstep(.35,2.25,d2));
  }
  void main() {
    vec2 uv=screen*.5+.5;
    float bufferDepth=depthAt(uv);
    vec3 p=reconstruct(uv,bufferDepth);
    float volume = 0.0;
    if (shafts>.5) volume = sunlightVolume(normalize(right*p.x+up*p.y+front*p.z),length(p));
    float coarse=floor(bufferDepth*255.0);
    gl_FragColor=vec4(0.0,coarse/255.0,fract(bufferDepth*255.0),volume);
    if (quality<.5 || p.z>95.0 || bufferDepth>=1.0) return;
    vec2 x=vec2(scenePixel.x,0.0), y=vec2(0.0,scenePixel.y);
    vec3 left=reconstruct(uv-x,depthAt(uv-x)), east=reconstruct(uv+x,depthAt(uv+x));
    vec3 bottom=reconstruct(uv-y,depthAt(uv-y)), top=reconstruct(uv+y,depthAt(uv+y));
    vec3 dx=abs(left.z-p.z)<abs(east.z-p.z) ? p-left : east-p;
    vec3 dy=abs(bottom.z-p.z)<abs(top.z-p.z) ? p-bottom : top-p;
    vec3 surface=cross(dy,dx);
    vec3 normal=surface*inversesqrt(max(dot(surface,surface),.00000000001));
    vec2 radius=min(vec2(.12),.55*zoom/p.z);
    float amount=sampleOccluder(uv+vec2(radius.x,0.0),p,normal)+sampleOccluder(uv-vec2(radius.x,0.0),p,normal)+
      sampleOccluder(uv+vec2(0.0,radius.y),p,normal)+sampleOccluder(uv-vec2(0.0,radius.y),p,normal);
    if (quality>1.5) {
      vec2 diagonal=radius*.36;
      amount=(amount+sampleOccluder(uv+diagonal,p,normal)+sampleOccluder(uv-diagonal,p,normal)+
        sampleOccluder(uv+vec2(diagonal.x,-diagonal.y),p,normal)+
        sampleOccluder(uv+vec2(-diagonal.x,diagonal.y),p,normal))*.5;
    }
    // Store depth beside the visibility factor to reject upsampling across silhouettes.
    float contact = quality>1.5 ? contactShadow(p,normal) : 0.0;
    gl_FragColor.r=min(.93,amount*.25*(1.0-smoothstep(48.0,95.0,p.z))+.48*contact);
  }
`;

const COMPOSITE_FRAGMENT = `
  precision highp float;
  varying vec2 screen;
  uniform sampler2D source, glow;
  uniform sampler2D occlusion, sceneDepth;
  uniform vec2 scenePixel;
  uniform float antiAliasing, bloomStrength;
  uniform vec3 cameraMotion;
  uniform vec4 frontWave, hotAir[4], impulse, streak;
  vec2 shimmer(vec2 uv,vec4 area,vec2 aspect) {
    vec2 p = (uv-area.xy)*aspect;
    if (area.w<=0.0 || length(p)>area.z) return vec2(0.0);
    float fade = 1.0-smoothstep(.1,1.0,length(p)/area.z);
    float phase = p.y*155.0-impulse.z*13.0+sin(p.x*97.0+impulse.z*5.0);
    return vec2(sin(phase),.44*cos(phase*1.63))*fade*area.w*scenePixel*3.1;
  }
  uniform int colorGrade, toneOperator;
  uniform float aoEnabled, aoNear, aoClipLimit;
  uniform vec3 shaftColor;
  uniform vec2 aoPixel;
  uniform vec2 projectionScale;
  vec3 visiblePoint(vec2 uv) {
    float z = aoNear/max(.00001,aoClipLimit-texture2D(sceneDepth,uv).r);
    return vec3((uv*2.0-1.0)*z/projectionScale,z);
  }
  // One diffuse bounce from this frame's illuminated surfaces, in view space.
  // Choose the shorter depth gradients to avoid bridging silhouette edges.
  vec3 screenBounce(vec2 uv,float z,vec3 receiver) {
    if (z>45.0) return vec3(.0);
    vec3 p = vec3((uv*2.0-1.0)*z/projectionScale,z);
    vec2 x=vec2(scenePixel.x,0.0), y=vec2(0.0,scenePixel.y);
    vec3 l=p-visiblePoint(uv-x), r=visiblePoint(uv+x)-p;
    vec3 b=p-visiblePoint(uv-y), t=visiblePoint(uv+y)-p;
    vec3 n = cross(abs(b.z)<abs(t.z) ? b : t,abs(l.z)<abs(r.z) ? l : r);
    n *= inversesqrt(max(dot(n,n),1.e-12));
    vec3 incoming = vec3(.0);
    vec2 dir = vec2(.924,.383);
    for (int i=0;i<10;i++) {
      float radius = .14+float(i)*.138;
      vec2 sampleUV = uv+dir*projectionScale*min(.12,.5*radius/z);
      dir = mat2(-.73737,.67549,-.67549,-.73737)*dir;
      if (any(lessThan(sampleUV,vec2(.0))) || any(greaterThan(sampleUV,vec2(1.0)))) continue;
      vec3 delta = visiblePoint(sampleUV)-p;
      float d2 = dot(delta,delta);
      float cosine = max(.0,dot(delta,n)*inversesqrt(max(.0001,d2))-.065);
      float weight = cosine*(1.0-smoothstep(.25,5.0,d2));
      vec3 sourceLight = min(texture2D(source,sampleUV).rgb,vec3(1.45));
      incoming += weight*sourceLight;
    }
    vec3 albedo = clamp(sqrt(max(receiver,vec3(.0)))*1.38,.22,1.0);
    return incoming*albedo*.136*(1.0-smoothstep(23.0,45.0,z));
  }
  vec3 depthWeight(vec2 uv,float z) {
    vec4 sampleData=texture2D(occlusion,uv);
    float sampleZ=aoNear/max(.00001,aoClipLimit-sampleData.g-sampleData.b/255.0);
    float delta=abs(z-sampleZ)/(.08+.024*z);
    float weight=1.0/(1.0+delta*delta);
    return vec3(sampleData.r,sampleData.a,1.0)*weight;
  }
#ifdef HDR_SCENE
  vec3 toneMap(vec3 color) {
    color = max(color,vec3(0.0));
    if (toneOperator == 1) return clamp((color*(2.51*color+.03))/(color*(2.43*color+.59)+.14),0.0,1.0);
    float peak = max(color.r,max(color.g,color.b));
    if (peak <= .75) return color;
    float excess = peak-.75;
    return color*((.75+excess/(1.0+4.0*excess))/peak);
  }
#endif
  float brightness(vec3 color) {
    return dot(color,vec3(.2126,.7152,.0722));
  }
  vec3 smoothEdge(vec2 uv,vec3 center) {
    float west = brightness(texture2D(source,uv-vec2(scenePixel.x,0.0)).rgb);
    float east = brightness(texture2D(source,uv+vec2(scenePixel.x,0.0)).rgb);
    float south = brightness(texture2D(source,uv-vec2(0.0,scenePixel.y)).rgb);
    float north = brightness(texture2D(source,uv+vec2(0.0,scenePixel.y)).rgb);
    float middle = brightness(center);
    float darkest = min(middle,min(min(west,east),min(south,north)));
    float brightest = max(middle,max(max(west,east),max(south,north)));
    if (brightest-darkest < max(.04,brightest*.13)) return center;
    vec2 gradient = vec2(east-west,north-south);
    float peak = max(abs(gradient.x),abs(gradient.y));
    if (peak < .02) return center;
    vec2 stepAlong = vec2(-gradient.y,gradient.x)/peak*scenePixel*.75;
    vec3 neighborhood = (texture2D(source,uv-stepAlong).rgb+texture2D(source,uv+stepAlong).rgb)*.5;
    return mix(center,neighborhood,.70);
  }
  void main() {
    vec2 uv=screen*.5+.5+impulse.xy;
    vec2 aspect=vec2(scenePixel.y/scenePixel.x,1.0);
    if (frontWave.w>0.0) {
      vec2 radial=(uv-frontWave.xy)*aspect;
      float r=length(radial);
      float band=(r-frontWave.z)/max(.009,frontWave.z*.19);
      float push=band*exp2(-band*band*1.9);
      uv+=radial/max(.001,r)/aspect*push*frontWave.w*.053;
    }
    for (int i=0;i<4;i++) uv+=shimmer(uv,hotAir[i],aspect);
    uv=clamp(uv,vec2(0.0),vec2(1.0));
    vec3 rgb=texture2D(source,uv).rgb;
    if (antiAliasing > .5) rgb = smoothEdge(uv,rgb);
    // Approximate camera flow, leaving the central aiming area sharp.
    vec2 flow = (cameraMotion.xy+screen*cameraMotion.z)*smoothstep(.26,1.08,length(screen));
    if (dot(flow,flow) > .25) {
      vec2 offset = scenePixel*flow*.25;
      rgb = (rgb*2.0+texture2D(source,uv+offset).rgb+texture2D(source,uv-offset).rgb
        +texture2D(source,uv+offset*2.0).rgb+texture2D(source,uv-offset*2.0).rgb)/6.0;
    }
    vec3 color=rgb;
    if (aoEnabled>.5) {
      float d=texture2D(sceneDepth,uv).r;
      float z=aoNear/max(.00001,aoClipLimit-d);
      vec2 grid=uv/aoPixel-.5;
      vec2 base=(floor(grid)+.5)*aoPixel;
      vec2 f=fract(grid);
      vec3 bottom=mix(depthWeight(base,z),depthWeight(base+vec2(aoPixel.x,0.0),z),f.x);
      vec3 top=mix(depthWeight(base+vec2(0.0,aoPixel.y),z),depthWeight(base+aoPixel,z),f.x);
      vec3 filtered=mix(bottom,top,f.y);
      vec2 factors=filtered.xy/max(.025,filtered.z);
      color*=1.0-factors.x*.64;
      if (aoEnabled>1.5) color+=screenBounce(uv,z,rgb);
      color+=shaftColor*factors.y;
    }
    if (colorGrade == 1) {
      float luma=brightness(color);
      float grade=mix(1.12,1.02,smoothstep(.035,.56,luma));
      color=mix(vec3(luma),color,.93);
      grade=mix(grade,1.0,smoothstep(.61,.96,luma));
      vec3 balance = mix(vec3(.96,.99,1.07),vec3(1.055,1.005,.945),smoothstep(.05,.55,brightness(rgb)));
      color = max(vec3(0.0),color*grade*balance+vec3(.012,.017,.024)*(1.0-smoothstep(.0,.24,brightness(rgb))));
    } else if (colorGrade == 2) {
      // Lift near-black detail without whitening the sky or bloom highlights.
      color*=mix(1.20,1.0,smoothstep(.035,.36,brightness(rgb)));
    }
    if (bloomStrength > 0.0) {
      vec3 light=texture2D(glow,uv).rgb;
      color+=sqrt(light)*.16*bloomStrength;
      color+=light*.16*bloomStrength;
      if (streak.w>0.0 && abs(uv.y-streak.y)<streak.z) {
        vec3 rays=vec3(0.0);
        for (int i=1;i<=5;i++) {
          vec2 offset=vec2(float(i*i)*.005,0.0);
          rays+=(texture2D(glow,uv-offset).rgb+texture2D(glow,uv+offset).rgb)/(1.0+float(i));
        }
        vec2 delta=abs(uv-streak.xy)*aspect;
        float line=exp2(-delta.y*190.0-delta.x*5.0);
        float fade=1.0-smoothstep(.0,streak.z,delta.y);
        color+=(rays*.19*fade+vec3(1.0,.62,.27)*line*.85)*bloomStrength*streak.w;
      }
    }
#ifdef HDR_SCENE
    // The field palette was authored in display space. Keep dark values
    // legible through the ACES toe and reserve headroom for sun and fire.
    if (toneOperator == 1 && colorGrade == 1) {
      color = color*.79+.023*(1.0-smoothstep(.0,.30,brightness(color)));
    }
    color = toneMap(color);
#endif
    if (colorGrade == 1) {
      float vignette=1.0-.19*smoothstep(.22,1.9,dot(screen,screen));
      float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
      color=color*vignette+(grain-.5)*.009;
    }
    gl_FragColor=vec4(color,1.0);
  }
`;

function gpuProgram(gl, vertex, fragment, attributes, uniforms, precision) {
  const telemetry = globalThis.ironPerformance;
  const started = (telemetry?.profilingRenderer ?? telemetry?.recording) ? performance.now() : null;
  const shader = (type, source) => {
    const id = gl.createShader(type);
    gl.shaderSource(id, source);
    gl.compileShader(id);
    if (!gl.getShaderParameter(id, gl.COMPILE_STATUS)) {
      const error = gl.getShaderInfoLog(id);
      gl.deleteShader(id);
      throw new Error(error);
    }
    return id;
  };
  const vs = shader(gl.VERTEX_SHADER, "precision " + precision + " float;\n" + vertex);
  let fs;
  try {
    fs = shader(gl.FRAGMENT_SHADER, fragment.replace("precision highp", "precision " + precision));
  } catch (error) {
    gl.deleteShader(vs);
    throw error;
  }
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const error = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    throw new Error(error);
  }
  if (started!==null) telemetry.event("webgl.program",performance.now()-started,{precision,attributes});
  return {
    program,
    attributes: Object.fromEntries(attributes.map(name => [name, gl.getAttribLocation(program, name)])),
    uniforms: Object.fromEntries(uniforms.map(name => [name, gl.getUniformLocation(program, name)]))
  };
}

function textureNoise(n, random) {
  const field = Float32Array.from({length: n*n}, random);
  return (u,v) => {
    const x = u*n, y = v*n, i = Math.floor(x), j = Math.floor(y);
    const f = x-i, g = y-j, s = f*f*(3-2*f), t = g*g*(3-2*g);
    const ix = (i+1)%n, jy = (j+1)%n;
    return lerp(lerp(field[j*n+i], field[j*n+ix], s), lerp(field[jy*n+i], field[jy*n+ix], s), t);
  };
}

function grainTexture(gl,size) {
  const random = randomFrom(38517);
  const noise = [7, 15, 33, 73, 149].map(n => textureNoise(n,random));
  const pixels = new Uint8Array(size*size*4);
  const weight = [.48, .258, .134, .079, .049];
  const {base,gritGain} = PAVING_ROUGHNESS;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (y*size+x)*4;
      const value = noise.reduce((sum, band, i) => sum + band(x/size,y/size)*weight[i], 0);
      pixels[k] = Math.round(clamp((value-.5)*1.49+.5,0,1)*255);
      const grit = random();
      const fleck = noise[3](x/size,y/size);
      pixels[k+1] = Math.round((grit*.48+fleck*.52)*255);
      const patches = noise[1](x/size,y/size)*.63+noise[2](x/size,y/size)*.37;
      pixels[k+2] = Math.round(patches*255);
      // Alpha holds linear asphalt roughness alongside the three existing grain masks.
      pixels[k+3] = Math.round(base*255+pixels[k+1]*gritGain);
    }
  }
  return repeatingTexture(gl,size,pixels);
}

function surfaceColorTexture(gl) {
  const size = SURFACE_COLOR_SIZE;
  const random = randomFrom(14029);
  const granite = textureNoise(21,random), aggregate = textureNoise(65,random);
  const formwork = textureNoise(11,random), binder = textureNoise(39,random);
  const paintCloud = textureNoise(17,random), pigment = textureNoise(41,random);
  const silt = textureNoise(13,random), stones = textureNoise(51,random);
  const linear = value => ((value/255+.055)/1.055)**2.4;
  const asphalt = 128/linear(137), concrete = 128/linear(157);
  const armorPaint = 128/linear(153), earth = 128/linear(147);
  const pixels = new Uint8Array(size*size*4);
  for (let y=0;y<size;y++) {
    const v = y/size;
    for (let x=0;x<size;x++) {
      const u = x/size, offset = (y*size+x)*4;
      // Decode sRGB sources before packing four independent linear tint multipliers.
      pixels[offset] = Math.round(linear(137+10*(granite(u,v)-.5)+12*(aggregate(u,v)-.5))*asphalt);
      pixels[offset+1] = Math.round(linear(157+20*(formwork(u,v)-.5)+10*(binder(u,v)-.5))*concrete);
      pixels[offset+2] = Math.round(linear(153+8*(paintCloud(u,v)-.5)+8*(pigment(u,v)-.5))*armorPaint);
      pixels[offset+3] = Math.round(linear(147+16*(silt(u,v)-.5)+10*(stones(u,v)-.5))*earth);
    }
  }
  return repeatingTexture(gl,size,pixels);
}

function materialTexture(gl,size) {
  const cells = 32;
  const random = randomFrom(51823);
  const wash = textureNoise(7,random), grain = textureNoise(49,random);
  const stones = Array.from({length:cells*cells},() => [random(),random(),random()]);
  const knots = [[.17,.29],[.63,.72],[.37,.84],[.89,.47]];
  const pixels = new Uint8Array(size*size*4);
  const encode = value => Math.round(clamp(value,0,1)*255);

  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      const u = x/size, v = y/size;
      const fine = grain(u,v), broad = wash(u,v);
      const cx = Math.floor(u*cells), cy = Math.floor(v*cells);
      let nearest = Infinity, next = Infinity, shade = 0;
      for (let j=cy-1;j<=cy+1;j++) {
        for (let i=cx-1;i<=cx+1;i++) {
          const [sx,sy,value] = stones[((j+cells)%cells)*cells+(i+cells)%cells];
          const dx = u*cells-i-sx*.66-.17, dy = v*cells-j-sy*.66-.17;
          const distance = dx*dx+dy*dy;
          if (distance < nearest) {
            next = nearest;
            nearest = distance;
            shade = value;
          } else {
            next = Math.min(next,distance);
          }
        }
      }
      const boundary = 1-clamp((next-nearest)*8,0,1);
      const pebble = Math.max(0,1-nearest*6);
      let bend = (broad-.5)*.029;
      let knotRing = 0;
      for (const [kx,ky] of knots) {
        const dx = u-kx-Math.round(u-kx), dy = v-ky-Math.round(v-ky);
        const radius = Math.hypot(dx*.43,dy);
        const knot = Math.max(0,1-radius*12);
        bend += Math.sign(dy)*knot*knot*.038;
        knotRing += knot*(.23+.22*Math.cos(radius*380));
      }
      const rings = .5+.5*Math.sin((v+bend)*Math.PI*84+fine*.67);
      const index = (y*size+x)*4;
      // R stores steel wear, G mineral relief, B wood fibers and A deposits.
      pixels[index] = encode(.5+(fine-.5)*.24);
      pixels[index+1] = encode(.52+(shade-.5)*.35+(fine-.5)*.16+pebble*.32-boundary*.25);
      pixels[index+2] = encode(.60-(rings**3)*.39+(fine-.5)*.19-knotRing);
      pixels[index+3] = encode(.5+(broad-.5)*1.12+(fine-.5)*.28);
    }
  }
  for (let i=0;i<200;i++) {
    const x = Math.floor(random()*size), y = Math.floor(random()*size);
    const length = Math.max(2,Math.round((2+Math.floor(random()**2*32))*size/256)), slope = (random()-.5)*.59;
    const strength = .27+random()*.49;
    for (let step=0;step<length;step++) {
      const row = y+Math.round(step*slope);
      const column = (x+step)%size;
      const cut = strength*Math.sin(Math.PI*(step+.5)/length);
      const dark = (((row+size)%size)*size+column)*4;
      const bright = (((row+1+size)%size)*size+column)*4;
      pixels[dark] = encode(Math.min(pixels[dark]/255,.53-cut*.69));
      pixels[bright] = encode(Math.max(pixels[bright]/255,.54+cut*.57));
    }
  }
  return repeatingTexture(gl,size,pixels);
}

// Four 20x44 luminance cutouts from Poly Haven Island Tree 03 (CC0).
// Zero marks transparent texels. Keep the samples local for file:// play.
const leafCutouts = typeof atob==="function" ? atob("AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAMkAAAAAAAAAAAAAAAAAAAAAAADWuQAAAAAAAAAAAAAAAAAAAAAAyLyckAAAAAAAAAAAAAAAAAAAAMzDq4uOlgAAAAAAAAAAAAAAAADb07OojoOWjgAAAAAAAAAAAAAA28zBuLSOi46IAAAAAAAAAAAAAADMtLyxsJGRloGIAAAAAAAAAAAA5M6kppyekZaZfIaIAAAAAAAAAADcwZyWi4yGiZF7fokAAAAAAAAAANG5o5GEkIh8gXt8jJYAAAAAAAAAzriumJCWi3t7gIuDkQAAAAAAANbBrK6hmZmTfoiRiISWoAAAAAAAqaGjrKSQlJaDjIuEiJCZAAAAAJyUjpShnpOUlIaEg4SJiJgAAAAAlIuOkJGRkYyYhIaLjomInKkAAJSLiYmJjoyMjJaIjpOLhombngCjkIaIiISJkY6MmImIiISIiZumAJyJhoaQk4iJjJOciYaIiIiLm6gAmYyMho6YjouJjKGRiYiIkJOcqYyZi4yIhomLi4yLoZuIjJOYlJ6skJmEi4mIho6OjoyelIuWlIuQpLCem4OIiYmIiZCQjJ6Wi5GMjpOpuKughIiLiImJiYuLnpuOkJGUmKwApKOIhoaLiIiJi4uepJGUnJObsACepIaIhomJiImLjqiojJajoKCzAACsjIyJiIiIiY6MoaaOkZSWpKsAALyTk5GMiIiMlJCZqZGTlpOorgAA0KuYmZmMiYuOkJmumJGTlKkAAAAArqicmZiOjIyOoLGTkJibsQAAAAC4rJyTlJOQkZCYqZCZnJmwAAAAAKOulpGOkZSRkZOklJSUnLEAAAAAAKaWiYuLkI6MkKigkY6guQAAAAAAjJSEho6QkJaRqaCTjKMAAAAAAACLkI6DkJCQlpGkm5OUoAAAAAAAAAAAjpCBiI6Tk6amnJyoAAAAAAAAAAAAkJCAho6Rpqmbrr4AAAAAAAAAAAAAiJCDho6rsZy7AAAAAAAAAAAAAAAAiYyIjq6zoLYAAAAAAAAAAAAAAACJkJGRoLSwsQAAAAAAAAAAAAAAAACLjJOkwawAAAAAAAAAAAAAAAAAAI6Ui7bQAAAAAAAAAAAAAAAAAAAAAJGR3P4AAAAAAAAAAAAAAAAAAAAAAJbmAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAk5wAAAAAAAAAAAAAAAAAAAAAAImJmAAAAAAAAAAAAAAAAAAAAACEg3yJiwAAAAAAAAAAAAAAAAAAhoF5fHyBAAAAAAAAAAAAAAAAAAB+dHZ5eHiBAAAAAAAAAAAAAAAAfHZxcHN0c3t+AAAAAAAAAAAAAIh5cHBrcHBwc3uIAAAAAAAAAAAAfHFwbmlpaWtwcYQAAAAAAAAAAIF5a2tpaGlmaGtpeYQAAAAAAAAAeW5raGZpaWZmaGhugwAAAAAAAH50bGloZGRjY2RmZnBxAAAAAACEe3BuaWZmZGFjY2NkaWwAAAAAkIR0cGxrZGFjYGZhY2RkeH4AAKaZg3lxbGhjY2NgYWRmZGt0ewAAqZaIfHFsaGNjZGNoZmRobGx2AL6ulIh8cGtoY2RucG5oZmZma4AAsZ6LgXhxbmljaG5ubGZmZmlweQCkjIF8eXNxbGhubGhoZmZpbGx4AJOGgHt4dHFuaWxuZmZoaWlwc34AkISDfHZ2dHBpbG5oa25ucHl7iJ6Tg4F8eHZ2cGtudm5ucHNxcHiMmJGBgHx4dHFwbHF4cHBxcXBxfoCUi4F+fHt5dHFufHlxc3NzdHiEgZmLgX55dnR0c3B4fnNxdHR2eYYAm5CBfHl4dHNzc3l+cXN0dnt+hgCTkYB8eXh0dnRzdn50dHiBhIGJAACJgYGDfHh2dHN5iHx4e4aJhokAAJCLiY6Lhnx5dHyLdnZ5iYmLiwAAAJuJiYaAfH5+eIR4eHuGiIaTAAAAm5aMhHt4eHl7iXl4fISDiZkAAAAAjoyGgHh2dnmQe3Z+hIaWpgAAAACJjICEgHt4c4yDeYOLiZkAAAAAAACLiHl7e3l0jJB8homIlAAAAAAAAACGhnh4eHaRjnyEiY6gAAAAAAAAAACEhnx5e5iUfoOGnLwAAAAAAAAAAAAAhIN7kJR7gIyZAAAAAAAAAAAAAAAAi4iGlHt+jgAAAAAAAAAAAAAAAAAAiISWg4yYAAAAAAAAAAAAAAAAAAAAg56RpAAAAAAAAAAAAAAAAAAAAAAAu5MAAAAAAAAAAAAAAAAAAAAAAAC8nAAAAAAAAAAAAAAAAAAAAAAAALazAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAC4tgAAAAAAAAAAAAAAAAAAAAAAALvQuAAAAAAAAAAAAAAAAAAAAAAAsbvBvLAAAAAAAAAAAAAAAAAAAACss7a7uKaoAAAAAAAAAAAAAAAArq6ss7OxrLGjAAAAAAAAAAAAAACwoaSsq7Oso6ymAAAAAAAAAAAAnqumpKmoq6iho6sAAAAAAAAAAJibo7GpqKampKGjngAAAAAAAACUoZmeqaujoKOhqKAAAAAAAAAAAJuYm5uhpJ6cnJuopAAAAAAAAACQm5aenqChm5iYoKmmnKCoAAAAAI6Yk56opKCZmZarsaOblqOhAAAAjJGRmKamnpaWmKaom5SUnJwAAACTkZaWnJyblpaTlpaUkZOUmwAAAJSQlpiYmZmRkJCUlJGQnKCgAACLlo6Wm5mWlI6MjJORjJSsqJyZAI6bkJignpuTjo6Ii4uLm6iYoJsAkKCUk5ucm5SLjoSIjpOcmJCemQAAk5yUk5aZmJCTiYyTm5mQkJyYAACTlpiUk5aYkJSMi4yRkY6Tm5YAAKCUm56Yk5GMkIuLi4mLk5iclgAAnpaZpKGblJCRiYuLiIyUlJ6ZAACboJaZoJyYkJOJiImOkZSWnpkAAIObnJaYmZaMlI6Lk5aUlJCZmAAAeZyenpiUlIyUi4uOkJGOjqQAAAAAnJuenp6ZkZOJiIiLi4yTlgAAAACYoZmYnJyRloiJiYmGlpYAAAAAAJymm5uYmZCWiIaIiIiOkQAAAAAAAKOgm6GckZiGhImIjqCcAAAAAAAAqbScmZuRnIiIiYmRkwAAAAAAAAAAqK6elpSbhoaBkI4AAAAAAAAAAAAApKGWlJ6JhIOEAAAAAAAAAAAAAACUoYyYnoiGg4YAAAAAAAAAAAAAAACUi5mUfIiOscQAAAAAAAAAAAAAAACMmJCGk5u8tgAAAAAAAAAAAAAAAIGchpObu7YAAAAAAAAAAAAAAAAAAJGTnLOsAAAAAAAAAAAAAAAAAACMnoOWpgAAAAAAAAAAAAAAAAAAAIuhAAAAAAAAAAAAAAAAAAAAAAAAg5kAAAAAAAAAAAAAAAAAAAAAAAAAjAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADeAAAAAAAAAAAAAAAAAAAAAAAAAADk4wAAAAAAAAAAAAAAAAAAAAAAAAD/3gAAAAAAAAAAAAAAAAAAAAAAAOHh3MkAAAAAAAAAAAAAAAAAAAAA29nOxMvRAAAAAAAAAAAAAAAAAADJy87EvMzJAAAAAAAAAAAAAAAAAMzAy8nAvsDOAAAAAAAAAAAAAAC8wcnJwMHGuNvRAAAAAAAAAAAAALa0w8nOy8vBwMnEAAAAAAAAAAAAu7O7wcjGwcHGxsvJAAAAAAAAALa4sLnAwcG+w8bGw9jDAAAAAAAAsauwtsDEy8TLybvDw8TEAAAAAACwpq60s7vIxNTJvMO8tMQAAAAAqaukqby4tMDBzMPBxLy2vsEAAAChpKOktruzwby8xMC+ubSzxAAAAJucoaOpwLm8xLu+ubuzs7TAxAAAm5yeo6S7xLnEtLa2rLCxs7PAAACgm6Ghpqi0sb6utKyrtLy7scDBAKOboKOepqirvqyrqbGzu7SwuLwAoaGZq6OgqKzDsamrs7uxrLC4tACeoZmms6Oeo8O4q7S4s6usrLGwAKOkmJyssaaevLauubGmpKmssK4AAKaWmZuss6O5uaapqaimrrOzqQAAnpmbm5yjpLa4nqSppqawrLMAAACYoZuWlpyctsGjpquurqyxtAAAAJuglpaWlpu8wKOrrrCjqbysAAAAAKCYmJ6YlLS8oayjnpmcoQAAAAAAoJSWmKCYsL6eppmUmKObAAAAAAChm5ibmZmuwJmYlpajngAAAAAAAKCpnJucm6zDnJihsLimAAAAAAAAAKienpyZs8OjrrOsoQAAAAAAAAAAm5uZpJmuvpyuppiUAAAAAAAAAACgoJacoazBmZmRmZwAAAAAAAAAAACem5mWqcackJOgAAAAAAAAAAAAAJyhlpSrw5iRk5wAAAAAAAAAAAAAAJaYka7AlpycoAAAAAAAAAAAAAAAlJyLq7yUlJurAAAAAAAAAAAAAAAAmZSwwZiOlgAAAAAAAAAAAAAAAAAAlrvBkJmQAAAAAAAAAAAAAAAAAAAA27uTjAAAAAAAAAAAAAAAAAAAAAD/2KMAAAAAAAAAAAAAAAAAAAAAAPHRAAAAAAAAAAAAAAAAAAAAAAAAudkAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==") : null;

function leafTexture(gl,size) {
  const pixels = new Uint8Array(size*size*4);
  for (let i=0;i<pixels.length;i+=4) pixels[i]=140;
  for (const [species,[u0,v0,w,h]] of Object.entries(leafAtlasRegions)) {
    const pine = species==="pine", birch = species==="birch";
    const random = randomFrom(pine ? 81619 : birch ? 139972 : 381695);
    const width = w*size, height = h*size, start = (v0*size*size+u0*size)*4;
    const margin = size/64;
    // Keep a transparent gutter at every region edge through linear filtering.
    function blade(u,v,length,breadth,angle,tone,sample = -1) {
      const cos = Math.cos(angle), sin = Math.sin(angle), radius = Math.hypot(length,breadth);
      const left = Math.max(margin,Math.floor((u-radius)*width));
      const right = Math.min(width-1-margin,Math.floor((u+radius)*width));
      const low = Math.max(margin,Math.floor((v-radius)*height));
      const high = Math.min(height-1-margin,Math.floor((v+radius)*height));
      for (let y=low;y<=high;y++) for (let x=left;x<=right;x++) {
        const dx = (x+.5)/width-u, dy = (y+.5)/height-v, along = (dx*cos+dy*sin)/length;
        if (Math.abs(along)>=1) continue;
        const across = (dy*cos-dx*sin)/breadth;
        const edge = pine ? 1 : birch ? .95-.21*along+.07*Math.cos(along*37) : .93+.12*Math.cos(along*12.7);
        const profile = Math.abs(along)**(pine ? 1.68 : birch ? 1.30 : 1.57)+(across/edge)**2;
        let alpha = Math.round(clamp((1.02-profile)*8,0,1)*255);
        let variation = 0;
        if (sample>=0 && leafCutouts && !pine) {
          const col = Math.floor((across/edge+1)*10);
          if (col<0 || col>=20) continue;
          const row = Math.min(43,Math.floor((1-along)*22));
          const value = leafCutouts.charCodeAt((sample*44+row)*20+col);
          if (!value) continue;
          alpha = 255;
          variation = (value/255-.49)*.63;
        }
        const at = start+(y*size+x)*4;
        if (!alpha || alpha<pixels[at+3]) continue;
        const rib = Math.max(0,1-Math.abs(across)*7);
        const veins = pine ? 0 : .034*Math.cos((along-Math.abs(across)*.43)*30);
        const rim = clamp((profile-.57)*2.5,0,1);
        pixels[at] = Math.round(clamp(tone+variation+rib*.131-across*.087+veins-rim*.145,0,1)*255);
        pixels[at+3] = alpha;
      }
    }

    const sprays = pine ? 12 : birch ? 12 : 13, rows = pine ? 22 : birch ? 12 : 11;
    for (let twig=0;twig<sprays;twig++) {
      const fan = lerp(-1,1,twig/(sprays-1));
      const base = lerp(.035,.18,random()), foot = lerp(.40,.60,random());
      const dx = fan*lerp(.32,.43,random())+.50-foot;
      const dy = lerp(.82,.98,random())-.41*Math.abs(fan)-base;
      const bend = (random()-.5)*.25, bearing = Math.atan2(dy,dx);
      const value = lerp(.39,.76,random());
      // Tapering branchlets keep the outer leaves attached across transparent gaps.
      let prevX = foot, prevY = base;
      for (let i=1;i<=12;i++) {
        const f = i/12;
        const x = foot+dx*f+Math.sin(f*Math.PI)*bend, y = base+dy*f;
        blade((x+prevX)*.5,(y+prevY)*.5,Math.hypot(x-prevX,y-prevY)*.71,
          .008-.005*f,Math.atan2(y-prevY,x-prevX),.19+.16*f);
        prevX = x;
        prevY = y;
      }
      for (let row=0;row<rows;row++) {
        const f = lerp(.15,1,(row+lerp(.22,.88,random()))/rows);
        const x = foot+dx*f+Math.sin(f*Math.PI)*bend, y = base+dy*f;
        for (const side of [-1,1]) {
          const angle = bearing+side*lerp(pine ? .68 : .63,1.45,random());
          const length = lerp(pine ? .074 : birch ? .045 : .054,pine ? .025 : birch ? .022 : .028,f)
            *lerp(.68,1.16,random());
          const breadth = length*lerp(pine ? .095 : birch ? .46 : .50,pine ? .19 : birch ? .65 : .71,random());
          const reach = length*lerp(.61,.96,random());
          blade(x+Math.cos(angle)*reach,y+Math.sin(angle)*reach,length,breadth,angle,value+lerp(-.10,.17,random()),(twig+row+(side>0 ? 2 : 0))%4);
        }
      }
    }
  }
  writeTurfTexture(pixels,size);
  return repeatingTexture(gl,size,pixels);
}

// Leaf cards use red and alpha. The other two channels hold a repeating turf texture.
function writeTurfTexture(pixels,size) {
  const random = randomFrom(461121), scatter = textureNoise(39,random), thatch = textureNoise(13,random);
  const encode = value => Math.round(clamp(value,0,1)*255);
  const addr = (a,b) => (((b+size)%size)*size+(a+size)%size)*4+1;
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      const at = (y*size+x)*4;
      pixels[at+1] = encode(.48+(scatter(x/size,y/size)-.5)*.33);
      pixels[at+2] = encode(thatch(x/size,y/size));
    }
  }
  for (let i=0;i<4600;i++) {
    const x=random()*size, y=random()*size, angle=random()*TAU;
    const dx=Math.cos(angle), dy=Math.sin(angle), bend=(random()-.5)*3.1;
    const length=3+Math.floor(random()*11), glint=.55+random()*.36;
    for (let j=0;j<length;j++) {
      const t=j/length, shift=bend*t*t;
      const u=Math.round(x+dx*j-dy*shift), v=Math.round(y+dy*j+dx*shift);
      const at=addr(u,v), edge=addr(u+Math.round(dy),v-Math.round(dx));
      const amount=Math.sin(Math.PI*(j+.5)/length);
      pixels[at]=Math.max(pixels[at],encode(.47+(glint-.47)*amount));
      if (edge!==at) pixels[edge]=Math.min(pixels[edge],encode(.48-amount*.22));
    }
  }
}

function repeatingTexture(gl,size,pixels) {
  const texture = gl.createTexture();
  if (!texture) return null;
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

function buildEnvironmentCube(sky,ground,sun,sunlight) {
  return bakeEnvironmentCube(direction => {
    const height = clamp((direction[1]+.40)/1.12,0,1);
    const upper = height*height*(3-2*height);
    const glow = Math.max(0,dot(sun,direction))**36*2.7;
    return sky.map((value,i) => lerp(ground[i],value,upper)+sunlight[i]*glow);
  });
}

function bakeEnvironmentCube(radiance,rangeLog = 0) {
  const size = ENVIRONMENT_CUBE_SIZE;
  const faces = [
    (s,t) => [1,-t,-s], (s,t) => [-1,-t,s],
    (s,t) => [s,1,t], (s,t) => [s,-1,-t],
    (s,t) => [s,-t,1], (s,t) => [-s,-t,-1]
  ];
  const offsets = Array.from({length:8},(_,i) => [Math.cos(i*TAU/8)*.72,Math.sin(i*TAU/8)*.72]);
  const write = (target,index,color,weight) => {
    for (let channel=0;channel<3;channel++) {
      const value = color[channel]*weight;
      const encoded = rangeLog ? Math.log2(1+value)/rangeLog : value/ENVIRONMENT_RADIANCE_RANGE;
      target[index+channel] = Math.round(clamp(encoded,0,1)*255);
    }
    target[index+3] = 255;
  };
  const sharp = [], rough = [];
  for (const project of faces) {
    const detail = new Uint8Array(size*size*4), filtered = new Uint8Array(detail.length);
    for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
      const direction = normalized(project((x+.5)*2/size-1,(y+.5)*2/size-1));
      const basis = Math.abs(direction[1])<.95 ? [0,1,0] : [1,0,0];
      const tangent = normalized(cross(basis,direction)), bitangent = cross(direction,tangent);
      const color = radiance(direction);
      const average = color.slice();
      for (const [s,t] of offsets) {
        const sample = radiance(normalized(direction.map((value,i) => value+s*tangent[i]+t*bitangent[i])));
        for (let i=0;i<3;i++) average[i] += sample[i];
      }
      const index = (y*size+x)*4;
      write(detail,index,color,1);
      write(filtered,index,average,1/(offsets.length+1));
    }
    sharp.push(detail);
    rough.push(filtered);
  }
  return {sharp,rough,rangeLog};
}

function uploadEnvironmentCube(gl,texture,faces) {
  gl.bindTexture(gl.TEXTURE_CUBE_MAP,texture);
  faces.forEach((face,i) => gl.texImage2D(gl.TEXTURE_CUBE_MAP_POSITIVE_X+i,0,gl.RGBA,
    ENVIRONMENT_CUBE_SIZE,ENVIRONMENT_CUBE_SIZE,0,gl.RGBA,gl.UNSIGNED_BYTE,face));
  gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_CUBE_MAP,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
}

const CAMERA_UNIFORMS = ["eye", "right", "up", "front", "zoom", "sampleShift"];
const LIGHT_UNIFORMS = ["sun", "lightRight", "lightUp", "lightCenter", "lightDepthCenter", "shadowReach"];

function addReflectionReceivers(vertices,receivers) {
  const {pavement,water,cityWater} = MATERIAL;
  let roads, liquid;
  for (let i=0;i<vertices.length;i+=3*VERTEX_SIZE) {
    const material = vertices[i+9];
    let bounds;
    if (material===pavement) bounds = roads ??= {min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    else if (material===water || material===cityWater) {
      bounds = liquid ??= {min:[Infinity,Infinity,Infinity],max:[-Infinity,-Infinity,-Infinity]};
    } else continue;
    for (let vertex=i;vertex<i+3*VERTEX_SIZE;vertex+=VERTEX_SIZE) {
      for (let axis=0;axis<3;axis++) {
        bounds.min[axis] = Math.min(bounds.min[axis],vertices[vertex+axis]);
        bounds.max[axis] = Math.max(bounds.max[axis],vertices[vertex+axis]);
      }
    }
  }
  if (roads) receivers.pavement.push(roads);
  if (liquid) receivers.water.push(liquid);
}

class GrassVertexBuffer {
  constructor(field,buffer) {
    this.field = field;
    this.buffer = buffer;
    this.capacity = 0;
    this.ranges = new Map();
  }

  upload(gl,first,vertices,sample) {
    gl.bufferSubData(gl.ARRAY_BUFFER,first*PACKED_TERRAIN_VERTEX_BYTES,vertices);
    if (sample) globalThis.ironPerformance.upload(sample,"grass",vertices.byteLength);
  }

  repack(gl,tiles,sample) {
    const stride = PACKED_TERRAIN_VERTEX_BYTES;
    // Reserve room for incoming tiles with different vertex counts to reduce repacks.
    this.capacity = Math.max(this.capacity,Math.ceil(this.field.count*1.24));
    const vertices = new Uint8Array(this.field.count*stride);
    const ranges = new Map();
    let first = 0;
    for (const tile of tiles) {
      vertices.set(tile.vertices,first*stride);
      ranges.set(tile,{...tile.bounds,first,count:tile.count});
      first += tile.count;
    }
    // Replace storage so any queued draws can still use their original offsets.
    gl.bufferData(gl.ARRAY_BUFFER,this.capacity*stride,gl.DYNAMIC_DRAW);
    this.upload(gl,0,vertices,sample);
    this.ranges = ranges;
    if (sample) sample.counts.grassRepacks = (sample.counts.grassRepacks ?? 0)+1;
  }

  update(gl,x,z,sample) {
    if (!this.field.update(x,z,sample?.counts)) return;
    if (sample) sample.counts.grassUpdates++;
    const tiles = [...this.field.tiles.values()].filter(tile => tile.count);
    const ranges = new Map(), pending = [];
    for (const tile of tiles) {
      const range = this.ranges.get(tile);
      if (range) ranges.set(tile,range);
      else pending.push(tile);
    }
    if (!pending.length) {
      this.ranges = ranges;
      return;
    }

    gl.bindBuffer(gl.ARRAY_BUFFER,this.buffer);
    if (!ranges.size || this.field.count>this.capacity) {
      this.repack(gl,tiles,sample);
      return;
    }
    const gaps = [];
    let end = 0;
    for (const range of [...ranges.values()].sort((a,b) => a.first-b.first)) {
      if (range.first>end) gaps.push({first:end,count:range.first-end});
      end = range.first+range.count;
    }
    gaps.push({first:end,count:this.capacity-end});
    // Plan every allocation before uploading. A fragmented buffer needs only one repack.
    pending.sort((a,b) => b.count-a.count);
    for (const tile of pending) {
      let fit = null;
      for (const gap of gaps) {
        if (gap.count>=tile.count && (!fit || gap.count<fit.count)) fit = gap;
      }
      if (!fit) {
        this.repack(gl,tiles,sample);
        return;
      }
      ranges.set(tile,{...tile.bounds,first:fit.first,count:tile.count});
      fit.first += tile.count;
      fit.count -= tile.count;
    }
    for (const tile of pending) this.upload(gl,ranges.get(tile).first,tile.vertices,sample);
    this.ranges = ranges;
  }

  visibleRanges(planes,center) {
    const distance = this.field.lod.fadeEnd+.5;
    const visible = [];
    // Draw in world tile order, independent of where the tile's bytes reside.
    for (const tile of this.field.tiles.values()) {
      const range = this.ranges.get(tile);
      if (range && terrainDistanceSquared(range,center)<distance**2 && boundsInPlanes(range,planes)) visible.push(range);
    }
    return visible;
  }
}

class GrassPrefetch {
  constructor(layers) {
    this.layers = layers;
    this.nextLayer = 0;
    this.pending = null;
    this.x = null;
    this.z = null;
    this.built = 0;
    this.slices = 0;
    this.cpuMs = 0;
  }

  cancel(discard = true) {
    if (this.pending) globalThis.cancelIdleCallback(this.pending.id);
    this.pending = null;
    if (discard) for (const {field} of this.layers) field.cancelPrefetch();
  }

  follow(x,z,sample) {
    if (sample) {
      sample.counts.grassIdleTiles = this.built;
      sample.counts.grassIdleSlices = this.slices;
      sample.cpu.grassIdle = this.cpuMs;
    }
    this.built = this.slices = this.cpuMs = 0;
    const distance = this.x===null ? 0 : Math.hypot(x-this.x,z-this.z);
    if (distance<.05 || distance>4) {
      this.x = x;
      this.z = z;
      this.cancel(distance>4);
      return;
    }
    // Look ahead by less than the smallest grass cell. Large jumps use normal loading.
    this.targetX = x+(x-this.x)*6/distance;
    this.targetZ = z+(z-this.z)*6/distance;
    this.x = x;
    this.z = z;
    if (this.pending) return;
    const pending = {};
    this.pending = pending;
    pending.id = globalThis.requestIdleCallback(deadline => {
      if (this.pending!==pending) return;
      this.pending = null;
      if (globalThis.document?.hidden) {
        this.cancel();
        return;
      }
      if (deadline.timeRemaining()<.75) return;
      const start = performance.now();
      for (let i=0;i<this.layers.length;i++) {
        const {field} = this.layers[this.nextLayer];
        this.nextLayer = (this.nextLayer+1)%this.layers.length;
        const progress = field.prefetch(this.targetX,this.targetZ,deadline);
        if (!progress) continue;
        if (progress==="ready") this.built++;
        else this.slices++;
        break;
      }
      this.cpuMs += performance.now()-start;
    });
  }
}

function indexStaticTerrain(parts, count) {
  const indices = new Uint32Array(count);
  const chunks = [];
  let indexOffset = 0, vertexOffset = 0, peakScratchBytes = 0, partBytes = 0;
  let slots = new Uint32Array(2), offsets = new Uint32Array();
  for (const part of parts) {
    const words = new Uint32Array(part.buffer,part.byteOffset,part.length);
    const vertexCount = words.length/VERTEX_SIZE;
    let slotCount = 2;
    while (slotCount<vertexCount*2) slotCount *= 2;
    if (slots.length<slotCount) slots = new Uint32Array(slotCount);
    else slots.fill(0,0,slotCount);
    const mask = slotCount-1;
    if (offsets.length<vertexCount) offsets = new Uint32Array(vertexCount);
    let unique = 0;
    for (let first=0;first<words.length;first+=VERTEX_SIZE) {
      // Include the normal and material in the hash so vertices on seams disperse.
      const x = words[first], y = words[first+1], z = words[first+2];
      const appearance = words[first+6]^(words[first+7]>>>7)^(words[first+8]>>>13)^words[first+9];
      const hash = Math.imul(x^(x>>>16),0x9e3779b1)^Math.imul(y^(y>>>16),0x85ebca77)^
        Math.imul(z^(z>>>16),0xc2b2ae3d)^Math.imul(appearance^(appearance>>>16),0x27d4eb2d);
      let slot = hash&mask;
      while (slots[slot]) {
        const previous = offsets[slots[slot]-1];
        // Preserve every attribute bit, including texture coordinates and signed zero.
        if (words[previous]===x && words[previous+1]===y && words[previous+2]===z &&
            words[first+9]===words[previous+9] &&
            words[first+3]===words[previous+3] && words[first+4]===words[previous+4] &&
            words[first+5]===words[previous+5] && words[first+6]===words[previous+6] &&
            words[first+7]===words[previous+7] && words[first+8]===words[previous+8] &&
            words[first+10]===words[previous+10] && words[first+11]===words[previous+11] &&
            words[first+12]===words[previous+12]) break;
        slot = (slot+1)&mask;
      }
      if (!slots[slot]) {
        offsets[unique++] = first;
        slots[slot] = unique;
      }
      indices[indexOffset++] = vertexOffset+slots[slot]-1;
    }
    const usedOffsets = offsets.slice(0,unique);
    peakScratchBytes = Math.max(peakScratchBytes,slots.byteLength+offsets.byteLength+
      usedOffsets.byteLength+partBytes);
    chunks.push({words,offsets:usedOffsets});
    partBytes += usedOffsets.byteLength;
    vertexOffset += unique;
  }
  const vertices = new Uint32Array(vertexOffset*VERTEX_SIZE);
  let length = 0;
  for (const {words,offsets} of chunks) {
    for (const first of offsets) {
      for (let field=0;field<VERTEX_SIZE;field++) vertices[length++] = words[first+field];
    }
  }
  peakScratchBytes = Math.max(peakScratchBytes,slots.byteLength+offsets.byteLength+partBytes+vertices.byteLength)+indices.byteLength;
  return {vertices,indices,peakScratchBytes};
}

const COLOR_GRADES = Object.freeze({off:0,field:1,recon:2});
const BLOOM_STRENGTHS = [0,.5,1,1.35];
const AMBIENT_OCCLUSION_QUALITY = Object.freeze({off:0,low:1,high:2});
const RENDER_QUALITY_PRESETS = Object.freeze({
  low:Object.freeze({resolutionScale:.7,shadowScale:0,reflectionScale:0,postProcessing:false,
    antiAliasing:false,textureFilter:"bilinear",forestScale:.55,grassDensity:.5,viewDistanceScale:.7,lodScale:.7,
    shadowReach:.65,localLights:1,particleDensity:.4,floodHaze:false,textureSize:128,terrainDetail:false,waterDetail:false,environmentLighting:false,hdrScene:false,environmentMap:false}),
  medium:Object.freeze({resolutionScale:.85,shadowScale:.5,reflectionScale:.25,postProcessing:true,
    antiAliasing:false,textureFilter:"trilinear",forestScale:.8,grassDensity:.75,viewDistanceScale:.85,lodScale:.85,
    shadowReach:.8,localLights:2,particleDensity:.7,floodHaze:false,textureSize:256,terrainDetail:true,waterDetail:false,environmentLighting:false,hdrScene:false,environmentMap:false}),
  high:Object.freeze({resolutionScale:1,shadowScale:1,reflectionScale:.43,postProcessing:true,
    antiAliasing:false,textureFilter:"trilinear",forestScale:1,grassDensity:1,viewDistanceScale:1,lodScale:1,
    shadowReach:1,localLights:4,particleDensity:1,floodHaze:true,textureSize:256,terrainDetail:true,waterDetail:true,environmentLighting:false,hdrScene:true,environmentMap:false}),
  ultra:Object.freeze({resolutionScale:1,shadowScale:2,reflectionScale:.60,postProcessing:true,
    antiAliasing:false,textureFilter:"anisotropic",forestScale:1.15,grassDensity:1,viewDistanceScale:1,lodScale:1.15,
    shadowReach:1.15,localLights:4,particleDensity:1,floodHaze:true,textureSize:256,terrainDetail:true,waterDetail:true,environmentLighting:false,hdrScene:true,environmentMap:false})
});

// Retain the combined shadow, reflection and camera working set between frames.
// This is an eviction threshold, not a preallocation. Low retains its old budget.
function forestBufferBudget({forestScale}) {
  const mib = forestScale>1 ? 80 : forestScale===1 ? 64 : forestScale>=.8 ? 48 : 24;
  return mib*1024*1024;
}

function isRenderQualityPreset(preset) {
  return typeof preset==="string" && (preset==="custom" || Object.hasOwn(RENDER_QUALITY_PRESETS,preset));
}

function resolveRenderQuality(settings) {
  const preset = isRenderQualityPreset(settings?.preset) ? settings.preset : "high";
  const defaults = RENDER_QUALITY_PRESETS[preset==="custom" ? "high" : preset];
  if (preset!=="custom") return Object.freeze({preset,authoredBaseColor:false,toneMapping:defaults.hdrScene ? "aces" : "shoulder",
    volumetricLight:preset==="high" || preset==="ultra",
    ambientOcclusion:preset==="high" || preset==="ultra" ? "high" : "off",
    bloomStrength:defaults.postProcessing ? 1 : 0,colorGrade:defaults.postProcessing ? "field" : "off",...defaults});
  const {resolutionScale,shadowScale,reflectionScale,postProcessing,antiAliasing,textureFilter,forestScale,grassDensity,
    viewDistanceScale,lodScale,shadowReach,localLights,particleDensity,floodHaze,textureSize,terrainDetail,waterDetail,environmentLighting,hdrScene,environmentMap,authoredBaseColor} = settings;
  const legacyPost = typeof postProcessing==="boolean" ? postProcessing : defaults.postProcessing;
  const bloomStrength = BLOOM_STRENGTHS.includes(settings.bloomStrength) ? settings.bloomStrength : Number(legacyPost);
  const colorGrade = typeof settings.colorGrade==="string" && Object.hasOwn(COLOR_GRADES,settings.colorGrade) ?
    settings.colorGrade : legacyPost ? "field" : "off";
  return Object.freeze({
    preset,
    resolutionScale:[.7,.85,1].includes(resolutionScale) ? resolutionScale : defaults.resolutionScale,
    shadowScale:[0,.5,1,2].includes(shadowScale) ? shadowScale : defaults.shadowScale,
    reflectionScale:[0,.25,.43,.60].includes(reflectionScale) ? reflectionScale : defaults.reflectionScale,
    postProcessing:bloomStrength>0 || colorGrade!=="off",
    bloomStrength,colorGrade,toneMapping:settings.toneMapping==="aces" ? "aces" : "shoulder",
    volumetricLight:settings.volumetricLight===true,
    ambientOcclusion:typeof settings.ambientOcclusion==="string" && Object.hasOwn(AMBIENT_OCCLUSION_QUALITY,settings.ambientOcclusion) ?
      settings.ambientOcclusion : "off",
    antiAliasing:antiAliasing===true,
    textureFilter:["bilinear","trilinear","anisotropic"].includes(textureFilter) ? textureFilter : defaults.textureFilter,
    forestScale:[.55,.8,1,1.15].includes(forestScale) ? forestScale : defaults.forestScale,
    grassDensity:[.5,.75,1].includes(grassDensity) ? grassDensity : defaults.grassDensity,
    viewDistanceScale:[.7,.85,1].includes(viewDistanceScale) ? viewDistanceScale : defaults.viewDistanceScale,
    lodScale:[.7,.85,1,1.15].includes(lodScale) ? lodScale : defaults.lodScale,
    shadowReach:[.65,.8,1,1.15].includes(shadowReach) ? shadowReach : defaults.shadowReach,
    localLights:[0,1,2,4].includes(localLights) ? localLights : defaults.localLights,
    particleDensity:[.4,.7,1].includes(particleDensity) ? particleDensity : defaults.particleDensity,
    floodHaze:typeof floodHaze==="boolean" ? floodHaze : defaults.floodHaze,
    textureSize:[128,256].includes(textureSize) ? textureSize : defaults.textureSize,
    terrainDetail:typeof terrainDetail==="boolean" ? terrainDetail : defaults.terrainDetail,
    waterDetail:typeof waterDetail==="boolean" ? waterDetail : defaults.waterDetail,
    authoredBaseColor:authoredBaseColor===true,
    environmentLighting:environmentLighting===true,
    hdrScene:hdrScene===true,
    environmentMap:environmentMap===true
  });
}

const RENDER_QUALITY_STORAGE_KEY = "iron-surge-render-quality";
let playerRenderQuality;

function getPlayerRenderQuality() {
  if (playerRenderQuality) return playerRenderQuality;
  try { playerRenderQuality = resolveRenderQuality(JSON.parse(globalThis.localStorage?.getItem(RENDER_QUALITY_STORAGE_KEY))); }
  catch { playerRenderQuality = resolveRenderQuality(); }
  return playerRenderQuality;
}

function savePlayerRenderQuality(settings) {
  playerRenderQuality = resolveRenderQuality(settings);
  try { globalThis.localStorage?.setItem(RENDER_QUALITY_STORAGE_KEY,JSON.stringify(playerRenderQuality)); }
  catch { /* Settings still apply for this session. */ }
  return playerRenderQuality;
}

// Grass recovers as the existing tread decals fade.
function collectGrassContacts(particles,player,marks,pose) {
  const x = player?.x ?? 0, z = player?.z ?? 0;
  const direction = player?.angle ?? 0;
  pose.set([x,z,Math.sin(direction),Math.cos(direction)]);
  let count = 0;
  for (let i=particles.length-1;i>=0 && count<GRASS_CONTACTS;i--) {
    const p = particles[i];
    if (p.type!=="tread" || p.age>=p.life || (p.x-x)**2+(p.z-z)**2>24**2) continue;
    const at = count++*4;
    marks[at] = p.x;
    marks[at+1] = p.z;
    marks[at+2] = Math.max(.12,p.size*p.size*1.4);
    marks[at+3] = 1-smoothMotion(p.age/p.life);
  }
  return count;
}

async function loadGroundMaps(gl) {
  const images = await Promise.all(["forest-soil.webp","forest-relief.webp"].map(name => {
    const image = new Image();
    image.src = name;
    return image.decode().then(() => image);
  }));
  const textures = [];
  const active = gl.getParameter(gl.ACTIVE_TEXTURE);
  gl.activeTexture(gl.TEXTURE0);
  const old = gl.getParameter(gl.TEXTURE_BINDING_2D);
  const conversion = gl.getParameter(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL);
  try {
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,gl.NONE);
    for (const image of images) {
      const texture = gl.createTexture();
      if (!texture) throw new Error("Missing terrain texture");
      textures.push(texture);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    return textures;
  } catch (error) {
    textures.forEach(texture => gl.deleteTexture(texture));
    throw error;
  } finally {
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL,conversion);
    gl.bindTexture(gl.TEXTURE_2D,old);
    gl.activeTexture(active);
  }
}

// Keep a fixed uniform budget even when many vehicles detonate together.
function combatFrame(camera,particles,player,time) {
  const {eye,front,right,up,zoom,reduceMotion} = camera;
  const lights = new Float32Array(8), colors = new Float32Array(6), burns = new Float32Array(12);
  const heat = new Float32Array(16), impulse = [0,0,time,0];
  const empty = [0,0,0,0];
  let wave = empty, streak = empty, score = 0, flareScore = 0, heatScore = 0;
  const flashes = [], sites = [];
  const project = (x,y,z,r,amount) => {
    const delta = [x-eye[0],y-eye[1],z-eye[2]], depth = dot(delta,front);
    if (depth<.55 || depth>100) return empty;
    return [.5+.5*zoom[0]*dot(delta,right)/depth,.5+.5*zoom[1]*dot(delta,up)/depth,
      Math.min(.68,r*.5*zoom[1]/depth),amount];
  };
  for (const p of particles) {
    const {x,y,z,type,age,life,size} = p;
    if (type==="scorch") sites.push(p);
    if (type==="shell" || type==="afterglow") {
      const strength = particleOpacity(p)*size;
      const distance = Math.hypot(x-eye[0],y-eye[1],z-eye[2]);
      const weight = strength/(4+distance);
      flashes.push({p,strength,weight});
      if (type==="shell" && !reduceMotion && weight>score) {
        const projected = project(x,y,z,particleSize(p)*.82,particleOpacity(p)*CINEMA.distortion);
        if (projected!==empty) {
          wave = projected;
          score = weight;
        }
      }
      if (!reduceMotion && age<.45) {
        const kick = .007*strength/(3+distance)*Math.exp(-age*7)*CINEMA.shake;
        const side = dot([x-eye[0],y-eye[1],z-eye[2]],right)/Math.max(1,distance);
        impulse[0] += kick*(.38+side*2)*Math.cos(age*77);
        impulse[1] += kick*1.9*Math.sin(age*56);
      }
    }
    if (p.style.light || type==="afterglow" || type==="shell") {
      const power = particleOpacity(p)*size;
      if (power>flareScore) {
        const center = project(x,y,z,Math.max(size,1),Math.min(1.4,power*.3)*CINEMA.flare);
        if (center!==empty && Math.abs(center[0]-.5)<.51 && Math.abs(center[1]-.5)<.51) {
          streak = center;
          flareScore = power;
        }
      }
    }
    if (!reduceMotion && CINEMA.heat) {
      if (type==="fire" || type==="blast" || type==="afterglow") {
        const zone = project(x,y+size*.87,z,size*1.55,CINEMA.heat*(1-age/life));
        if (zone[2]*zone[3]>heatScore) {
          heat.set(zone);
          heatScore = zone[2]*zone[3];
        }
      } else if (type==="cannonFlash" || type==="pulseFlash" || type==="muzzle") {
        heat.set(project(x,y+.28,z,.94,CINEMA.heat*(1-age/life)),4);
      }
    }
  }
  if (player && !reduceMotion && CINEMA.heat) {
    const [dx,dz] = forward(player.angle ?? 0);
    const motor = camera.battlefield?.physics?.state(player);
    if (motor?.heat && Math.max(...motor.heat)>.05) {
      const side = motor.heat[0]>motor.heat[1] ? -1 : 1;
      const ray = gunDirection(player);
      const tip = is09GunBase(player,time,side).map((v,i)=>v+ray[i]*6.9);
      heat.set(project(tip[0],tip[1]+.23,tip[2],.70,CINEMA.heat*Math.max(...motor.heat)*.75),12);
    }
    const rear = motor && !player.hover ? 3.93 : 1.6;
    heat.set(project(player.x-rear*dx,tankRideHeight(player,time)+1.2,player.z-rear*dz,motor ? 1.4 : .81,
      CINEMA.heat*(.22+(motor?.load ?? Math.min(.78,Math.abs(player.lastSpeed ?? 0)*.09)))),8);
  }
  flashes.sort((a,b) => b.weight-a.weight).slice(0,2).forEach(({p,strength},i) => {
    lights.set([p.x,p.y+.74,p.z,strength*2.15*CINEMA.lighting],4*i);
    colors.set(p.color,3*i);
  });
  sites.sort((a,b) => a.age-b.age).slice(0,3).forEach((p,i) => {
    burns.set([p.x,p.z,p.size*2.1*CINEMA.ground,particleOpacity(p)*1.5],4*i);
  });
  return {lights,colors,burns,heat,impulse,wave,streak};
}

class Renderer extends Camera {
  constructor(canvas, gl, {indexedTerrain,drawingSize,prefetchGrass,quality} = {}) {
    super(canvas);
    this.gl = gl;
    this.drawingSize = drawingSize;
    const high = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision > 0;
    const precision = high ? "highp" : "mediump";
    this.reflectionCulling = high;
    this.fragmentPrecision = precision;
    this.treadMarks = new Float32Array(GRASS_CONTACTS*4);
    this.trackPose = new Float32Array(4);
    this.soilUnits = gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)>=10 ? 8 : 5;
    this.scene = this.createSceneProgram();
    this.sky = gpuProgram(gl, SCREEN_VERTEX, SKY_FRAGMENT, ["corner"],
      [...CAMERA_UNIFORMS,"sun","sunlight","zenith","fog","grain","time","flood[0]","floodHaze","mirrorSky","volumeEnabled","exposureScale","storm"],precision);
    this.particleProgram = gpuProgram(gl,PARTICLE_VERTEX,PARTICLE_FRAGMENT,["point","uv","shade","variation"],
      [...CAMERA_UNIFORMS,"clipNear","viewDistanceScale","grain","fog","mist","time","mirrorClip","exposureScale"],precision);
    this.shadowCapable = high;
    this.usesPlayerQuality = quality===undefined;
    const initialQuality = this.usesPlayerQuality ? getPlayerRenderQuality() : resolveRenderQuality(quality);
    // Keep the shared atlas resident across live quality switches.
    this.foliageSize = initialQuality.textureSize*2;
    this.leafMask = leafTexture(gl,this.foliageSize);
    this.textureFilter = "trilinear";
    this.terrain = gl.createBuffer();
    const search = globalThis.location?.search;
    const params = search ? new URLSearchParams(search) : null;
    const requested = indexedTerrain ?? (params?.get("indexedTerrain")==="1");
    this.prefetchGrass = (prefetchGrass ?? (params?.get("prefetchGrass")==="1")) &&
      typeof globalThis.requestIdleCallback==="function" && typeof globalThis.cancelIdleCallback==="function";
    this.terrainIndices = requested && gl.getExtension?.("OES_element_index_uint") ?
      gl.createBuffer() : null;
    this.dynamic = gl.createBuffer();
    this.effects = gl.createBuffer();
    this.grassLayers = [];
    this.forestBuffers = new Map();
    this.forestBytes = 0;
    this.particleUploadBytes = 0;
    this.screen = gl.createBuffer();
    this.particleBuffer = gl.createBuffer();
    this.particleData = new Float32Array(FX_LIMIT*6*11);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.screen);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    this.reflection = null;
    this.reflectionSize = "";
    this.postSize = "";
    this.post = null;
    this.applyRenderQuality(initialQuality);
  }

  createSceneProgram(environmentLighting = false,environmentMap = false) {
    const prefix = environmentMap ? "#define ENVIRONMENT_MAP 1\n" : "";
    const soil = !environmentMap || this.soilUnits===8;
    const fragment = (soil ? "#define FOREST_SOIL 1\n" : "")+prefix+(environmentLighting ? "#define HEMISPHERIC_LIGHTING 1\n" : "")+LIGHTING_FRAGMENT;
    const fillUniforms = environmentLighting ? ["skyFill","groundFill"] : [];
    if (environmentMap) fillUniforms.push("sharpEnvironment","roughEnvironment","environmentRangeLog","probeCenter","probeHalfSize");
    return gpuProgram(this.gl, SCENE_VERTEX, fragment, ["point", "color", "normal", "material","surfacePoint"],
      [...CAMERA_UNIFORMS, ...LIGHT_UNIFORMS, "clipNear", "viewDistanceScale", "grassCenter", "grassDensity", "fog", "mist", "sunlight", "ambient", "shadowMap", "grain", "surfaceDetail", "leafMask",
        "rainfall","wheelRuts[0]","rutCount","terrainDetail", "waterDetail", "parallaxStrength", "exposureScale", "hullFilm","weatherWetness", "lowFog", ...fillUniforms,
        "surfaceColor", "surfaceColorEnabled","treadMarks[0]","trackPose","trackWidth","markCount","shockFront","craters[0]","impacts[0]","charCenters[0]","charCount",
        ...(soil ? ["soilAlbedo","soilRelief","scannedSoil"] : []),
        "time", "windTime","windStrength", "shadowTexel", "shadowsEnabled", "flashPosition", "flashColor", "blastLight[0]", "blastTint[0]", "burnSite[0]", "chaseTarget",
        "reflectionPass", "reflectionsEnabled", "reflectionMap", "viewportSize", "mirrorHeight",
        "fixture[0]", "glowColor[0]", "fixtureLimit", "headlamp", "lampDir", "headlampStrength", "liquidBounds", "dryRects[0]",
        "flood[0]","floodHaze","cityMap","landscape"], this.fragmentPrecision);
  }

  applyRenderQuality(quality) {
    const previous = this.quality;
    if (previous===quality) return;
    this.quality = quality;
    if (quality.terrainDetail && quality.resolutionScale>=1 && typeof Image!=="undefined" &&
        this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE)>=2048 && !this.groundReady) {
      this.groundReady = loadGroundMaps(this.gl).then(maps => {this.groundMaps = maps;})
        .catch(error => console.warn("Using procedural soil",error));
    }
    if (quality.environmentLighting && this.environmentScene === undefined) {
      try {
        this.environmentScene = this.createSceneProgram(true);
      } catch (error) {
        this.environmentScene = null;
        console.warn("Hemispheric lighting is unavailable in this WebGL context.",error);
      }
    }
    this.updateEnvironmentMaps();
    const changedTextureSize = previous?.textureSize!==quality.textureSize;
    if (changedTextureSize) this.prepareSurfaceTextures(quality.textureSize);
    const changedSurfaceColor = previous?.authoredBaseColor!==quality.authoredBaseColor;
    if (changedSurfaceColor) {
      if (quality.authoredBaseColor) this.surfaceColor = surfaceColorTexture(this.gl);
      else if (this.surfaceColor) {
        this.gl.deleteTexture(this.surfaceColor);
        this.surfaceColor = null;
      }
    }
    if ((previous?.textureFilter ?? "trilinear")!==quality.textureFilter ||
        ((changedTextureSize || changedSurfaceColor) && quality.textureFilter!=="trilinear")) this.applyTextureFiltering(quality.textureFilter);
    if (previous?.shadowScale!==quality.shadowScale) {
      if (this.shadow) this.deleteRenderTarget(this.shadow);
      this.shadow = this.shadowCapable && quality.shadowScale ? this.createShadowMap(quality.shadowScale) : null;
      this.hasShadows = Boolean(this.shadow);
    }
    if (previous && previous.reflectionScale!==quality.reflectionScale) {
      if (this.reflection) this.deleteRenderTarget(this.reflection);
      this.reflection = null;
      this.reflectionSize = "";
      this.reflectionActive = false;
    }
    if (!quality.postProcessing && !quality.antiAliasing && !quality.hdrScene && quality.ambientOcclusion==="off" && !quality.volumetricLight) {
      if (this.post) Object.values(this.post).forEach(target => this.deleteRenderTarget(target));
      this.post = null;
      this.postSize = "";
    } else if (quality.bloomStrength && !this.post?.vertical &&
        (previous?.antiAliasing!==quality.antiAliasing || (previous?.colorGrade==="off")!==(quality.colorGrade==="off"))) {
      this.postSize = "";
    }
  }

  prepareSurfaceTextures(size) {
    const gl = this.gl;
    const grain = grainTexture(gl,size);
    const detail = grain ? materialTexture(gl,size) : null;
    if (!detail) {
      if (grain) gl.deleteTexture(grain);
      if (!this.grain) throw new Error("Could not create surface textures.");
      return;
    }
    if (this.grain) gl.deleteTexture(this.grain);
    if (this.surfaceDetail) gl.deleteTexture(this.surfaceDetail);
    this.grain = grain;
    this.surfaceDetail = detail;
    this.textureSize = size;
  }

  applyTextureFiltering(filter) {
    const gl = this.gl;
    const anisotropic = filter==="anisotropic";
    if (anisotropic && this.anisotropyExtension===undefined) {
      this.anisotropyExtension = gl.getExtension("EXT_texture_filter_anisotropic") ??
        gl.getExtension("WEBKIT_EXT_texture_filter_anisotropic") ??
        gl.getExtension("MOZ_EXT_texture_filter_anisotropic");
    }
    const extension = this.anisotropyExtension;
    this.textureFilter = anisotropic && !extension ? "trilinear" : filter;
    const minFilter = filter==="bilinear" ? gl.LINEAR_MIPMAP_NEAREST : gl.LINEAR_MIPMAP_LINEAR;
    const anisotropy = anisotropic && extension ? Math.min(4,gl.getParameter(extension.MAX_TEXTURE_MAX_ANISOTROPY_EXT)) : 1;
    gl.activeTexture(gl.TEXTURE0);
    for (const texture of [this.grain,this.surfaceDetail,this.leafMask,this.surfaceColor]) {
      if (!texture) continue;
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,minFilter);
      if (extension) gl.texParameterf(gl.TEXTURE_2D,extension.TEXTURE_MAX_ANISOTROPY_EXT,anisotropy);
    }
  }

  createShadowMap(scale) {
    const gl = this.gl;
    const wide = window.matchMedia("(pointer: coarse)").matches ? 1024 : 2048;
    const size = Math.min(wide*scale, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    this.shadowProgram ??= gpuProgram(gl,SHADOW_VERTEX,SHADOW_FRAGMENT,["point","surfacePoint","material"],
      [...LIGHT_UNIFORMS,"leafMask","windTime","windStrength","craters[0]"],"highp");
    const target = this.createRenderTarget(size,size,gl.NEAREST);
    return target ? {...target,...this.shadowProgram} : null;
  }

  createRenderTarget(width,height,filter,useDepth = true,halfFloatType = null) {
    const gl = this.gl;
    const texture = gl.createTexture();
    const sampledDepth = useDepth==="texture" ? gl.createTexture() : null;
    const depth = useDepth===true ? gl.createRenderbuffer() : null;
    const fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,halfFloatType ?? gl.UNSIGNED_BYTE,null);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,filter);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.bindFramebuffer(gl.FRAMEBUFFER,fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,texture,0);
    if (depth) {
      gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,width,height);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
    } else if (sampledDepth) {
      gl.bindTexture(gl.TEXTURE_2D,sampledDepth);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.DEPTH_COMPONENT,width,height,0,gl.DEPTH_COMPONENT,gl.UNSIGNED_SHORT,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,sampledDepth,0);
    }
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    const target = {texture,depth,sampledDepth,fb,width,height,hdr:Boolean(halfFloatType)};
    if (complete && (useDepth!=="texture" || sampledDepth)) return target;
    this.deleteRenderTarget(target);
    return null;
  }

  deleteRenderTarget({texture,depth,sampledDepth,fb}) {
    const gl = this.gl;
    gl.deleteTexture(texture);
    if (depth) gl.deleteRenderbuffer(depth);
    if (sampledDepth) gl.deleteTexture(sampledDepth);
    gl.deleteFramebuffer(fb);
  }

  releaseEnvironmentMaps() {
    this.gl.deleteTexture(this.environmentMaps.sharp);
    this.gl.deleteTexture(this.environmentMaps.rough);
    this.environmentMaps = undefined;
  }

  updateEnvironmentMaps() {
    const {quality,mission} = this;
    const authored = mission?.environmentPanorama && quality.preset!=="low" && quality.preset!=="custom";
    if (!quality.environmentMap && !authored) {
      if (this.environmentMaps) this.releaseEnvironmentMaps();
      return;
    }
    if (this.environmentMapScene === undefined) {
      try {
        this.environmentMapScene = this.createSceneProgram(true,true);
      } catch (error) {
        this.environmentMapScene = null;
        console.warn("HDR environment reflections are unavailable in this WebGL context.",error);
      }
    }
    if (mission) this.prepareEnvironmentMaps();
  }

  setEnvironmentSource(source) {
    if (this.environmentSource === source) return;
    if (this.environmentMaps) this.releaseEnvironmentMaps();
    this.environmentSource = source;
    this.updateEnvironmentMaps();
  }

  prepareEnvironmentMaps() {
    if (!this.environmentMapScene || this.environmentMaps) return;
    const gl = this.gl;
    const sharp = gl.createTexture(), rough = gl.createTexture();
    if (!sharp || !rough) {
      if (sharp) gl.deleteTexture(sharp);
      if (rough) gl.deleteTexture(rough);
      return;
    }
    const panorama = this.mission.environmentPanorama;
    const faces = this.environmentSource ?? (panorama ? unpackMapPanorama(panorama) :
      buildEnvironmentCube(this.skyFill,this.groundFill,this.sun,this.mission.sunlight));
    gl.activeTexture(gl.TEXTURE0+5);
    uploadEnvironmentCube(gl,sharp,faces.sharp);
    uploadEnvironmentCube(gl,rough,faces.rough);
    gl.bindTexture(gl.TEXTURE_CUBE_MAP,null);
    gl.activeTexture(gl.TEXTURE0);
    this.environmentMaps = {sharp,rough,rangeLog:faces.rangeLog};
  }

  setEnvironment(mission) {
    const previous = this.mission;
    this.mission = mission;
    this.exposureScale = 2 ** (mission.exposure ?? 0);
    const probe = mission.reflectionProbe;
    this.probeBounds = probe && this.surface ? {
      id:probe.id,center:[probe.x,this.surface.heightAt(probe.x,probe.z)+probe.height*.5,probe.z],
      halfSize:[probe.width*.5,probe.height*.5,probe.depth*.5]
    } : null;
    this.sun = normalized(mission.sun);
    this.lightRight = normalized(cross(this.sun,[0,1,0]));
    this.lightUp = cross(this.lightRight,this.sun);
    const skyColor = mission.sky[0].slice(1).match(/../g);
    this.zenith = skyColor.map(channel => parseInt(channel,16)/255);
    this.skyFill = mission.ambient.map((value,i) => value*.90+lerp(this.zenith[i],mission.fog[i],.45)*.24);
    this.groundFill = mission.ambient.map((value,i) => value*(.43+.75*mission.ground[i]));
    if (!this.environmentSource && this.environmentMaps) {
      const changed = mission.environmentPanorama !== previous?.environmentPanorama ||
        (!mission.environmentPanorama && ["sky","fog","ambient","ground","sun","sunlight"].some(key => mission[key] !== previous?.[key]));
      if (changed) this.releaseEnvironmentMaps();
    }
    this.updateEnvironmentMaps();
  }

  prepare(mission, index, terrain = makeTerrain(mission,index)) {
    if (this.usesPlayerQuality) this.applyRenderQuality(getPlayerRenderQuality());
    const gl = this.gl;
    this.grassPrefetch?.cancel();
    for (const layer of this.grassLayers) gl.deleteBuffer(layer.buffer);
    this.grassLayers = [terrain.grassField,terrain.grassBlades].filter(Boolean)
      .map(field => new GrassVertexBuffer(field,gl.createBuffer()));
    this.grassPrefetch = this.prefetchGrass ? new GrassPrefetch(this.grassLayers) : null;
    for (const {buffer} of this.forestBuffers.values()) gl.deleteBuffer(buffer);
    this.forestBuffers.clear();
    this.forestBytes = 0;
    this.forestField = terrain.forestField;
    this.liquidBounds = [missionRadius(mission),...(mission.hazard ?? [0,0]),mission.hazard ? (mission.lava ? 2 : 1) : 0];
    this.dryRects = new Float32Array(16);
    [...(mission.crossings ?? []),...(mission.islands ?? [])].forEach(([x,z,w,d],i) => {
      this.dryRects.set([x,z,w*.5,d*.5],i*4);
    });
    this.setTerrain(terrain);
    this.setEnvironment(mission);
    this.terrainFixtures = terrain.lights;
    this.setPointLights(mission.pointLights);
    this.floods = terrain.floods;
    this.floodData = new Float32Array(12);
    const parts = [];
    this.reflectionReceivers = {pavement:[],water:[]};
    let size = 0;
    const packed = new Map();
    const pack = (vertices,trackReceivers = true) => {
      if (!vertices.length) return null;
      if (packed.has(vertices)) return packed.get(vertices);
      const range = {first:size/VERTEX_SIZE,count:vertices.length/VERTEX_SIZE};
      if (trackReceivers && this.reflectionCulling) addReflectionReceivers(vertices,this.reflectionReceivers);
      parts.push(vertices);
      packed.set(vertices,range);
      size += vertices.length;
      return range;
    };
    this.staticTree = new TerrainQuadtree(terrain.chunks.map(({min,max,center,ground,props,details,vegetation,editorId}) => ({
      min,max,center,editorId,ground:ground.map(vertices => pack(vertices)),props:pack(props),details:pack(details),
      vegetation:vegetation?.map(vertices => pack(vertices,false))
    })));
    this.staticChunks = terrain.chunks.length;
    this.staticCount = size/VERTEX_SIZE;
    const indexed = this.terrainIndices ? indexStaticTerrain(parts,this.staticCount) : null;
    const vertices = indexed?.vertices ?? new Float32Array(size);
    if (!indexed) {
      let offset = 0;
      for (const part of parts) {
        vertices.set(part,offset);
        offset += part.length;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,this.terrain);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    if (indexed) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.terrainIndices);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,indexed.indices,gl.STATIC_DRAW);
    }
    this.terrainBytes = vertices.byteLength+(indexed?.indices.byteLength ?? 0);
    this.terrainStagingBytes = indexed?.peakScratchBytes ?? vertices.byteLength;
    const telemetry = globalThis.ironPerformance;
    if (telemetry?.frame) {
      telemetry.upload(telemetry.frame,"terrain",vertices.byteLength);
      if (indexed) telemetry.upload(telemetry.frame,"terrainIndex",indexed.indices.byteLength);
    }
    if (telemetry?.profilingRenderer ?? telemetry?.recording) {
      telemetry.event("webgl.terrain",null,{bytes:this.terrainBytes,chunks:this.staticChunks});
    }
  }

  upload(buffer, mesh, usage, resource) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    const vertices = mesh.vertices;
    gl.bufferData(gl.ARRAY_BUFFER,vertices,usage);
    if (this.profileFrame) globalThis.ironPerformance.upload(this.profileFrame,resource,vertices.byteLength);
    return vertices.length / VERTEX_SIZE;
  }

  draw(buffer, count, attributes, ranges, packed = false) {
    if (!count || ranges?.length === 0) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    const positions = packed ? {
      point:[3,0],color:[3,12,gl.UNSIGNED_BYTE,true],normal:[3,16,gl.BYTE,true],
      material:[1,15,gl.UNSIGNED_BYTE,false],surfacePoint:[3,20,gl.UNSIGNED_BYTE,true]
    } : {point:[3,0],color:[3,12],normal:[3,24],material:[1,36],surfacePoint:[3,40]};
    const stride = packed ? PACKED_TERRAIN_VERTEX_BYTES : VERTEX_SIZE*4;
    for (const [name, index] of Object.entries(attributes)) {
      const [size,offset,type=gl.FLOAT,normalized=false] = positions[name];
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,size,type,normalized,stride,offset);
    }
    if (buffer===this.terrain && this.terrainIndices) {
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,this.terrainIndices);
      if (!ranges) gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,0);
      else for (const {first,count} of ranges) {
        gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_INT,first*Uint32Array.BYTES_PER_ELEMENT);
      }
    } else if (!ranges) gl.drawArrays(gl.TRIANGLES,0,count);
    else for (const {first,count} of ranges) gl.drawArrays(gl.TRIANGLES,first,count);
    const sample = this.profilePass?.sample;
    if (sample) {
      sample.drawCalls += ranges?.length ?? 1;
      sample.submittedTriangles += (ranges ? ranges.reduce((sum,range) => sum+range.count,0) : count)/3;
    }
    for (const index of Object.values(attributes)) gl.disableVertexAttribArray(index);
  }

  staticRanges(planes, eye, distances, detailsDistance, plantMinimum = 0) {
    const ranges = [];
    const lodScale = this.quality.lodScale**2;
    const [near,medium] = distances.map(distance => distance**2);
    const details = detailsDistance**2;
    const sample = this.profilePass?.sample;
    let visible = 0, hidden = 0;
    const append = range => {
      if (!range) return;
      const previous = ranges.at(-1);
      if (previous && previous.first+previous.count === range.first) previous.count += range.count;
      else ranges.push({...range});
    };
    this.staticTree.visit(node => boundsInPlanes(node,planes), chunk => {
      if (this.editorMoves?.has(chunk.editorId)) {
        if (sample) hidden++;
        return;
      }
      const distance = terrainDistanceSquared(chunk,eye)/lodScale;
      const level = distance < near ? 0 : distance < medium ? 1 : 2;
      if (sample) {
        visible++;
        if (chunk.ground[level]) {
          const label = "ground"+level;
          sample.lod[label] = (sample.lod[label] ?? 0)+1;
        }
      }
      append(chunk.ground[level]);
      append(chunk.props);
      if (distance < details) append(chunk.details);
      append(chunk.vegetation?.[vegetationLod(distance,plantMinimum)]);
    });
    if (sample) {
      sample.visibility.staticVisible = visible;
      sample.visibility.staticEditorHidden = hidden;
      sample.visibility.staticFrustumRejected = this.staticChunks-visible-hidden;
    }
    return ranges;
  }

  drawForest(planes,eye,center,range,attributes,minimumLod = 0) {
    if (!this.forestField) return;
    const {gl,forestBuffers} = this;
    const lodScale = this.quality.lodScale**2;
    const sample = this.profilePass?.sample;
    let staging;
    let hits = 0, misses = 0;
    for (const tile of this.forestField.visibleTiles(planes,center,range,sample?.visibility)) {
      const distance = terrainDistanceSquared(tile,eye)/lodScale;
      const lod = vegetationLod(distance,minimumLod);
      if (sample) {
        const label = "forest"+lod;
        sample.lod[label] = (sample.lod[label] ?? 0)+tile.plants.length;
      }
      const key = tile.key+":"+lod;
      let entry = forestBuffers.get(key);
      if (entry) {
        forestBuffers.delete(key);
        if (sample) hits++;
      }
      else {
        staging ??= new Mesh(512);
        const vertices = packTerrainVertices(this.forestField.mesh(tile,lod,true,staging)), buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
        if (sample) {
          misses++;
          globalThis.ironPerformance.upload(this.profileFrame,"forest",vertices.byteLength);
        }
        entry = {buffer,count:vertices.length/PACKED_TERRAIN_VERTEX_BYTES,bytes:vertices.byteLength};
        this.forestBytes += entry.bytes;
      }
      forestBuffers.set(key,entry);
      this.draw(entry.buffer,entry.count,attributes,null,true);
    }
    if (sample) Object.assign(sample.visibility,{forestTiles:hits+misses,forestBufferHits:hits,forestBufferMisses:misses});
  }

  lightUniforms(uniforms) {
    const gl = this.gl;
    for (const name of ["sun","lightRight","lightUp"]) gl.uniform3fv(uniforms[name],this[name]);
    gl.uniform2fv(uniforms.lightCenter,this.lightCenter);
    gl.uniform1f(uniforms.lightDepthCenter,this.lightDepthCenter);
    gl.uniform1f(uniforms.shadowReach,this.quality.shadowReach);
  }

  depthNear() {
    if (!this.mission.city) return .16;
    const [x,y,z] = this.eye;
    return clamp((y-this.surface.rawHeightAt(x,z))*.04,.16,9);
  }

  shadowProjection() {
    const reach = this.quality.shadowReach, half = 58*reach;
    const focus = this.eye.map((v,i) => v+this.front[i]*(25*reach));
    const step = 2*half/this.shadow.width;
    const center = [this.lightRight,this.lightUp].map(axis => Math.round(dot(focus,axis)/step)*step);
    const depth = dot(focus,this.sun);
    const [x,y] = center;
    const planes = [[...this.lightRight,half-x],[...this.lightRight.map(v => -v),half+x],
      [...this.lightUp,half-y],[...this.lightUp.map(v => -v),half+y],
      [...this.sun,124-depth],[...this.sun.map(v => -v),124+depth]];
    return {center,depth,planes};
  }

  reflectionPlaneHeight(player) {
    return this.mission.hazard && !this.mission.lava ? -.10 : player?.groundY ?? 0;
  }

  hasVisibleReflectionReceivers(height) {
    const {water,pavement} = this.reflectionReceivers;
    if (!water.length && !pavement.length) return false;
    const planes = this.terrainViewPlanes(this);
    if (water.some(bounds => boundsInPlanes(bounds,planes))) return true;
    // The pavement shader fades planar reflection to zero at .56 m from this plane.
    const tolerance = .57;
    return pavement.some(bounds => bounds.min[1]<=height+tolerance && bounds.max[1]>=height-tolerance &&
      boundsInPlanes(bounds,planes));
  }

  terrainViewPlanes(camera) {
    return cameraPlanes(camera,332*this.quality.viewDistanceScale);
  }

  reflectedCamera(height) {
    const mirror = v => [v[0],-v[1],v[2]];
    const eye = mirror(this.eye);
    eye[1] += height*2;
    return {eye,right:mirror(this.right),up:mirror(this.up),front:mirror(this.front),zoom:this.zoom};
  }

  modelVisibility(player) {
    if (this.usesPlayerQuality) this.applyRenderQuality(getPlayerRenderQuality());
    // Cover the shader's depth range, including geometry outside the terrain frustum.
    const far = 534*this.quality.viewDistanceScale;
    const views = [cameraPlanes(this,far)];
    if (this.quality.reflectionScale) {
      const height = this.reflectionPlaneHeight(player);
      const reflection = cameraPlanes(this.reflectedCamera(height),far);
      reflection.push([0,1,0,-height]);
      views.push(reflection);
    }
    if (this.shadow) views.push(this.shadowProjection().planes);
    return views;
  }

  drawParticles(particles,time,camera = this,mirrored = false) {
    if (!particles.length) return;
    const {gl,particleProgram:program,particleData:data} = this;
    const {eye,right,up,front} = camera;
    const length = this.collectParticles(particles,camera,mirrored);
    const sample = this.profilePass?.sample;
    if (sample) Object.assign(sample.visibility,{particlesSubmitted:length.total/6,particlesFiltered:particles.length-length.total/6});
    if (!length.total) return;
    gl.useProgram(program.program);
    gl.uniform3fv(program.uniforms.eye,eye);
    gl.uniform3fv(program.uniforms.right,right);
    gl.uniform3fv(program.uniforms.up,up);
    gl.uniform3fv(program.uniforms.front,front);
    gl.uniform2fv(program.uniforms.zoom,this.zoom);
    gl.uniform2fv(program.uniforms.sampleShift,mirrored ? [0,0] : this.graphics?.shift ?? [0,0]);
    gl.uniform1f(program.uniforms.clipNear,this.depthNear());
    gl.uniform1f(program.uniforms.viewDistanceScale,this.quality.viewDistanceScale);
    gl.uniform1f(program.uniforms.exposureScale,mirrored ? 1 : this.exposureScale);
    gl.uniform3fv(program.uniforms.fog,this.mission.fog);
    gl.uniform3fv(program.uniforms.mist,this.mission.mist);
    gl.uniform1f(program.uniforms.time,time);
    gl.uniform1f(program.uniforms.mirrorClip,mirrored ? this.mirrorHeight+.015 : -1000);
    gl.uniform1i(program.uniforms.grain,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.particleBuffer);
    const vertices = data.subarray(0,length.total*11);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.DYNAMIC_DRAW);
    this.particleUploadBytes = vertices.byteLength;
    if (sample) {
      globalThis.ironPerformance.upload(this.profileFrame,"particles",vertices.byteLength);
      sample.drawCalls += Number(length.alpha>0)+Number(length.total>length.alpha);
      sample.submittedTriangles += length.total/3;
    }
    const sizes = {point:[3,0],uv:[2,3],shade:[4,5],variation:[2,9]};
    for (const [name,index] of Object.entries(program.attributes)) {
      const [size,offset] = sizes[name];
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,size,gl.FLOAT,false,44,4*offset);
    }
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    // The scene is opaque. Particle opacity affects its color, not the canvas alpha channel.
    if (length.alpha) {
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ZERO,gl.ONE);
      gl.drawArrays(gl.TRIANGLES,0,length.alpha);
    }
    if (length.total > length.alpha) {
      gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE,gl.ZERO,gl.ONE);
      gl.drawArrays(gl.TRIANGLES,length.alpha,length.total-length.alpha);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    for (const index of Object.values(program.attributes)) gl.disableVertexAttribArray(index);
  }

  collectParticles(particles,camera,mirrored) {
    const {eye,right,up,front} = camera;
    const {particleData:data} = this;
    const ambientSeedLimit = this.quality.particleDensity*64;
    const alpha = [], glow = [];
    for (const p of particles) {
      if (mirrored && !p.style.glow) continue;
      if (p.style.ambient && p.seed>=ambientSeedLimit) continue;
      const delta = [p.x-eye[0],p.y-eye[1],p.z-eye[2]];
      const fade = p.style.decalLimit ? particleDecalFade(delta) : 1;
      if (!fade) continue;
      const depth = dot(delta,front);
      const margin = particleSize(p)*1.9 + 1;
      if (depth < .12 || depth > 145 || Math.abs(dot(delta,right))*this.zoom[0] > depth+margin ||
        Math.abs(dot(delta,up))*this.zoom[1] > depth+margin) continue;
      if (p.style.glow) glow.push(p);
      else alpha.push({p,depth,fade});
    }
    alpha.sort((a,b) => b.depth-a.depth);
    const corners = [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]];
    let offset = 0;
    const append = (p,fade = 1) => {
      let {x,y,z} = p;
      const size = particleSize(p);
      let width = size, height = size, u = right, v = up;
      let cs = 1, sn = 0;
      if (!p.style.decalLimit) {
        if (p.style.surface) {
          u = Math.abs(p.normal[1]) > .9 ? [1,0,0] : normalized(cross(p.normal,[0,1,0]));
          v = cross(p.normal,u);
        }
        cs = Math.cos(p.angle);
        sn = Math.sin(p.angle);
      }
      if (p.type==="flame" || p.type==="plume") {
        cs = 1;
        sn = 0;
        if (p.type==="flame") height *= 1.52;
      } else if (p.type==="glint") {
        cs = 1;
        sn = 0;
        height *= .46;
      } else if (p.style.advected) {
        u = normalized([p.vx,0,p.vz]);
        v = cross([0,1,0],u);
        width *= 1.57;
        height *= .65;
        cs = 1;
        sn = 0;
      } else if (p.style.streak || p.style.oriented) {
        const move = [p.vx,p.vy,p.vz];
        const a = dot(move,right), b = dot(move,up);
        const speed = Math.hypot(a,b);
        if (speed > .04) {
          cs = a/speed;
          sn = b/speed;
        }
        if (p.style.streak) {
          width += p.type==="comet" ? Math.min(1.8,speed*.072) : Math.min(.78,speed*.032);
          height = Math.max(size,depthWidth(p,eye));
        } else {
          width *= 1 + Math.min(1.4,speed*.86);
          height *= .74;
        }
      }
      const [axisA,axisB] = p.style.decalLimit ? particleDecalAxes(p,size) : [
        u.map((component,i) => width*(component*cs+v[i]*sn)),
        v.map((component,i) => height*(component*cs-u[i]*sn))
      ];
      if (p.style.streak) {
        x -= axisA[0]*.52;
        y -= axisA[1]*.52;
        z -= axisA[2]*.52;
      }
      const opacity = particleOpacity(p)*fade;
      for (const [a,b] of corners) {
        data[offset++] = x + axisA[0]*a + axisB[0]*b;
        data[offset++] = y + axisA[1]*a + axisB[1]*b;
        data[offset++] = z + axisA[2]*a + axisB[2]*b;
        data[offset++] = a;
        data[offset++] = b;
        data[offset++] = p.color[0];
        data[offset++] = p.color[1];
        data[offset++] = p.color[2];
        data[offset++] = opacity;
        data[offset++] = p.seed;
        data[offset++] = p.style.shape;
      }
    };
    const depthWidth = (p,eye) => clamp(Math.hypot(p.x-eye[0],p.z-eye[2])*.00083,.018,.078);
    for (const {p,fade} of alpha) append(p,fade);
    const alphaCount = offset/11;
    for (const p of glow) append(p);
    return {alpha:alphaCount,total:offset/11};
  }

  getHdrSceneType() {
    if (this.hdrSceneType !== undefined) return this.hdrSceneType;
    const gl = this.gl;
    this.hdrSceneType = null;
    if (this.fragmentPrecision !== "highp") return null;
    const halfFloat = gl.getExtension("OES_texture_half_float");
    if (!halfFloat || !gl.getExtension("EXT_color_buffer_half_float") ||
        !gl.getExtension("OES_texture_half_float_linear")) return null;
    try {
      this.hdrComposite = this.createComposite(true);
      this.hdrSceneType = halfFloat.HALF_FLOAT_OES;
    } catch (error) {
      console.warn("The HDR buffer is unavailable in this WebGL context.",error);
    }
    return this.hdrSceneType;
  }

  createComposite(hdr = false) {
    const fragment = hdr ? "#define HDR_SCENE 1\n"+COMPOSITE_FRAGMENT : COMPOSITE_FRAGMENT;
    return gpuProgram(this.gl,SCREEN_VERTEX,fragment,["corner"],
      ["source","glow","scenePixel","antiAliasing","bloomStrength","colorGrade","toneOperator","cameraMotion","frontWave","hotAir[0]","impulse","streak",
        "occlusion","sceneDepth","projectionScale","aoEnabled","aoNear","aoClipLimit","shaftColor","aoPixel"],this.fragmentPrecision);
  }

  preparePost(width,height) {
    const gl = this.gl;
    const {bloomStrength,colorGrade,postProcessing,antiAliasing,hdrScene,ambientOcclusion} = this.quality;
    const bloomOn = bloomStrength>0;
    // AO and solar scattering share one depth reconstruction and one RGBA target.
    const aoQuality = Math.max(AMBIENT_OCCLUSION_QUALITY[ambientOcclusion],
      this.graphics?.enabled && this.graphics.level!=="medium" ? 1 : 0,
      this.quality.volumetricLight && this.shadow ? 2 : 0);
    if (aoQuality && this.canSampleSceneDepth===undefined) {
      this.canSampleSceneDepth = this.fragmentPrecision==="highp" && Boolean(gl.getExtension("WEBGL_depth_texture"));
    }
    const sampleDepth = aoQuality>0 && this.canSampleSceneDepth;
    const size = width + "x" + height + ":" + Number(bloomOn) + ":" + Number(hdrScene) + ":" + aoQuality;
    if (this.postSize === size) return;
    this.postSize = size;
    const hdrType = hdrScene ? this.getHdrSceneType() : null;
    const priorScene = this.post?.scene;
    const reuse = (hdrType || postProcessing || antiAliasing || sampleDepth) &&
      priorScene?.width===width && priorScene?.height===height &&
      Boolean(priorScene.hdr)===Boolean(hdrType) && Boolean(priorScene.sampledDepth)===sampleDepth ? priorScene : null;
    const downX = Math.ceil(width/4), downY = Math.ceil(height/4);
    const aoWidth = aoQuality===1 ? downX : Math.ceil(width/2);
    const aoHeight = aoQuality===1 ? downY : Math.ceil(height/2);
    const {ao:previousAO,horizontal:previousHorizontal,vertical:previousVertical} = this.post ?? {};
    const reuseAO = sampleDepth && previousAO?.width===aoWidth && previousAO?.height===aoHeight ? previousAO : null;
    const reuseBloom = bloomOn && previousHorizontal?.width===downX && previousHorizontal?.height===downY;
    if (this.post) for (const [key,target] of Object.entries(this.post)) {
      if (target!==reuse && target!==reuseAO && !(reuseBloom && (key==="horizontal" || key==="vertical"))) this.deleteRenderTarget(target);
    }
    this.post = null;
    gl.activeTexture(gl.TEXTURE0);
    let scene = reuse;
    if (!scene && hdrType) {
      scene = this.createRenderTarget(width,height,gl.LINEAR,sampleDepth ? "texture" : true,hdrType);
      if (!scene && sampleDepth) scene = this.createRenderTarget(width,height,gl.LINEAR,true,hdrType);
    }
    if (!scene && sampleDepth) scene = this.createRenderTarget(width,height,gl.LINEAR,"texture");
    if (!scene && (postProcessing || antiAliasing || this.graphics?.enabled)) scene = this.createRenderTarget(width,height,gl.LINEAR);
    if (reuseAO && !scene?.sampledDepth) this.deleteRenderTarget(reuseAO);
    if (!scene) {
      if (reuseBloom) {
        this.deleteRenderTarget(previousHorizontal);
        this.deleteRenderTarget(previousVertical);
      }
      return;
    }
    if (!scene.hdr) this.composite ??= this.createComposite();
    this.post = {scene};
    if (scene.sampledDepth) {
      const ao = reuseAO ?? this.createRenderTarget(aoWidth,aoHeight,gl.LINEAR,false);
      if (ao) {
        this.ambientProgram ??= gpuProgram(gl,SCREEN_VERTEX,AMBIENT_OCCLUSION_FRAGMENT,["corner"],
          ["depthSource","sunDepth","scenePixel",...CAMERA_UNIFORMS,...LIGHT_UNIFORMS,"clipNear","clipLimit","quality","shafts"],"highp");
        this.post.ao = ao;
      } else if (!postProcessing && !antiAliasing && !scene.hdr) {
        this.deleteRenderTarget(scene);
        this.post = null;
      }
    }
    if (!bloomOn) return;

    this.bloom ??= gpuProgram(gl,SCREEN_VERTEX,BLOOM_FRAGMENT,["corner"],["source","stepUV","extract"],this.fragmentPrecision);
    const horizontal = reuseBloom ? previousHorizontal : this.createRenderTarget(downX,downY,gl.LINEAR,false);
    const vertical = reuseBloom ? previousVertical : this.createRenderTarget(downX,downY,gl.LINEAR,false);
    if (horizontal && vertical) Object.assign(this.post,{horizontal,vertical});
    else {
      if (horizontal) this.deleteRenderTarget(horizontal);
      if (vertical) this.deleteRenderTarget(vertical);
      if (!this.graphics?.enabled && !antiAliasing && colorGrade==="off" && !scene.hdr && !this.post.ao) {
        this.deleteRenderTarget(scene);
        this.post = null;
      }
    }
  }

  drawScreen({attributes}) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.screen);
    gl.enableVertexAttribArray(attributes.corner);
    gl.vertexAttribPointer(attributes.corner,2,gl.FLOAT,false,0,0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    if (this.profilePass) {
      this.profilePass.sample.drawCalls++;
      this.profilePass.sample.submittedTriangles++;
    }
    gl.disableVertexAttribArray(attributes.corner);
  }

  sceneColorFormat() {
    return this.post?.scene.hdr ? "rgba16f" : this.post ? "rgba8" : "canvas";
  }

  drawAmbientOcclusion() {
    const {gl,post:{ao,scene},ambientProgram:{program,uniforms}} = this;
    gl.bindFramebuffer(gl.FRAMEBUFFER,ao.fb);
    gl.viewport(0,0,ao.width,ao.height);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,scene.sampledDepth);
    gl.uniform1i(uniforms.depthSource,0);
    const shafts = this.quality.volumetricLight && Boolean(this.shadow);
    gl.uniform1f(uniforms.shafts,Number(shafts));
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,this.shadow?.texture ?? this.grain);
    gl.uniform1i(uniforms.sunDepth,1);
    if (shafts || this.quality.ambientOcclusion==="high") {
      this.lightUniforms(uniforms);
      for (const name of ["eye","right","up","front"]) gl.uniform3fv(uniforms[name],this[name]);
    }
    gl.uniform2f(uniforms.scenePixel,1/scene.width,1/scene.height);
    gl.uniform2fv(uniforms.zoom,this.zoom);
    const clipNear = this.depthNear();
    gl.uniform1f(uniforms.clipNear,clipNear);
    gl.uniform1f(uniforms.clipLimit,1+clipNear*.001875/this.quality.viewDistanceScale);
    gl.uniform1f(uniforms.quality,AMBIENT_OCCLUSION_QUALITY[this.quality.ambientOcclusion]);
    this.drawScreen(this.ambientProgram);
  }

  finishPost() {
    const {gl,bloom,post} = this;
    const {scene,horizontal,vertical,ao} = post;
    const composite = scene.hdr ? this.hdrComposite : this.composite;
    gl.disable(gl.DEPTH_TEST);
    if (vertical) {
      gl.useProgram(bloom.program);
      gl.uniform1i(bloom.uniforms.source,0);
      const blur = (target,source,dx,dy,extract) => {
        gl.bindFramebuffer(gl.FRAMEBUFFER,target.fb);
        gl.viewport(0,0,target.width,target.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D,source.texture);
        gl.uniform2f(bloom.uniforms.stepUV,dx,dy);
        gl.uniform1f(bloom.uniforms.extract,extract);
        this.drawScreen(bloom);
      };
      blur(horizontal,scene,1/horizontal.width,0,1);
      blur(vertical,horizontal,0,1/vertical.height,0);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.graphics?.active ? this.graphics.targets[0].fb : null);
    gl.viewport(0,0,scene.width,scene.height);
    gl.useProgram(composite.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,scene.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,vertical?.texture ?? scene.texture);
    gl.uniform1i(composite.uniforms.source,0);
    gl.uniform1i(composite.uniforms.glow,1);
    if (ao) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D,ao.texture);
      gl.activeTexture(gl.TEXTURE0+3);
      gl.bindTexture(gl.TEXTURE_2D,scene.sampledDepth);
    }
    gl.uniform1i(composite.uniforms.occlusion,ao ? 2 : 0);
    gl.uniform1i(composite.uniforms.sceneDepth,ao ? 3 : 0);
    const bounce = this.quality.ambientOcclusion==="high";
    gl.uniform1f(composite.uniforms.aoEnabled,ao ? (bounce ? 2 : 1) : 0);
    if (ao) gl.uniform2fv(composite.uniforms.projectionScale,this.zoom);
    if (ao) {
      const clipNear = this.depthNear();
      gl.uniform2f(composite.uniforms.aoPixel,1/ao.width,1/ao.height);
      gl.uniform3fv(composite.uniforms.shaftColor,this.mission.sunlight.map(v => v*this.exposureScale));
      gl.uniform1f(composite.uniforms.aoNear,clipNear);
      gl.uniform1f(composite.uniforms.aoClipLimit,1+clipNear*.001875/this.quality.viewDistanceScale);
    }
    gl.uniform2f(composite.uniforms.scenePixel,1/scene.width,1/scene.height);
    gl.uniform1f(composite.uniforms.antiAliasing,Number(this.quality.antiAliasing));
    gl.uniform1f(composite.uniforms.bloomStrength,vertical ? this.quality.bloomStrength : 0);
    gl.uniform3fv(composite.uniforms.cameraMotion,this.cameraMotion);
    gl.uniform4fv(composite.uniforms.frontWave,this.cinema.wave);
    gl.uniform4fv(composite.uniforms["hotAir[0]"],this.cinema.heat);
    gl.uniform4fv(composite.uniforms.impulse,this.cinema.impulse);
    gl.uniform4fv(composite.uniforms.streak,this.cinema.streak);
    gl.uniform1i(composite.uniforms.colorGrade,COLOR_GRADES[this.quality.colorGrade]);
    if (scene.hdr) gl.uniform1i(composite.uniforms.toneOperator,Number(this.quality.toneMapping==="aces"));
    this.drawScreen(composite);
    if (this.graphics?.active) this.graphics.finish(scene);
  }

  setPointLights(lights = []) {
    const authored = lights.map(({id,x,z,height,color}) =>
      ({point:[x,this.surface.heightAt(x,z)+height,z],color,editorId:id}));
    this.fixtures = authored.length ? this.terrainFixtures.concat(authored) : this.terrainFixtures;
  }

  focusLights(player,time = 0) {
    const limit = this.quality.localLights;
    const vehicle = player ?? {x:this.eye[0],z:this.eye[2]+8,angle:0};
    const movedLight = light => {
      const offset = this.editorMoves?.get(light.editorId);
      return offset ? {...light,point:light.point.map((value,i) => value+offset[i])} : light;
    };
    const lights = limit ? this.fixtures.filter(light => !light.prop || light.prop.hp > 0).map(movedLight)
      .map(light => ({...light,distance:Math.hypot(vehicle.x-light.point[0],vehicle.z-light.point[2])}))
      .sort((a,b) => a.distance-b.distance).slice(0,limit) : [];
    this.lightPoints = lights.flatMap(light => light.point);
    this.lightColors = lights.flatMap(light => colorScale(light.color,1-clamp((light.distance-21)/23,0,1)));
    while (this.lightPoints.length < 12) {
      this.lightPoints.push(0,0,0);
      this.lightColors.push(0,0,0);
    }
    const floods = limit ? this.floods.map(movedLight).map(light => ({...light,range:Math.hypot(light.point[0]-this.eye[0],light.point[2]-this.eye[2])}))
      .filter(light => light.range < 97).sort((a,b) => a.range-b.range).slice(0,Math.min(3,limit)) : [];
    this.floodData.fill(0);
    floods.forEach((light,i) => this.floodData.set([...light.point,light.strength*(1-clamp((light.range-61)/36,0,1))],i*4));
    if (this.profileFrame) Object.assign(this.profileFrame.counts,{fixtureLights:lights.length,floodLights:floods.length});
    const damage = vehicleDamageState(vehicle);
    if (player === null || damage === 4) {
      this.headlamp = [0,-1,0];
      this.lampDir = [0,-1,0];
      this.headlampStrength = 0;
      return;
    }
    const [dx,dz] = forward(vehicle.angle);
    const nose = 1.751*IS09_HULL_SCALE[2];
    this.headlamp = [vehicle.x+dx*nose,tankRideHeight(vehicle,0)+.906*IS09_HULL_SCALE[1],vehicle.z+dz*nose];
    this.lampDir = normalized([dx,-.11,dz]);
    this.headlampStrength = damage === 3 ? vehicleDamagePulse(damage,time) : 1;
  }

  startProfilePass(name) {
    this.profilePass = globalThis.ironPerformance.pass(this.profileFrame,this.gl,name);
  }

  endProfilePass() {
    if (!this.profilePass) return;
    globalThis.ironPerformance.endPass(this.profilePass);
    this.profilePass = null;
  }

  render(mesh, effects, time, particles, player, dynamicReflectors = true) {
    const sample = globalThis.ironPerformance?.frame;
    if (!sample) return this.renderFrame(mesh,effects,time,particles,player,dynamicReflectors);
    this.profileFrame = sample;
    try {
      return this.renderFrame(mesh,effects,time,particles,player,dynamicReflectors);
    } finally {
      this.endProfilePass();
      this.profileFrame = null;
    }
  }

  updateCameraMotion(time,player) {
    const previous = this.motionHistory;
    this.motionHistory = {eye:[...this.eye],front:[...this.front],time,mission:this.mission};
    this.cameraMotion = [0,0,0];
    const dt = time-previous?.time;
    if (!player || this.reduceMotion || this.quality.colorGrade !== "field" ||
        !(dt>0 && dt<.15) || previous.mission !== this.mission) return;
    const movement = sub(this.eye,previous.eye), turn = sub(this.front,previous.front);
    if (Math.hypot(...movement) > 4 || Math.hypot(...turn) > .28) return;
    const pan = axis => clamp((dot(turn,axis)*2.1+dot(movement,axis)*.28)/dt,-10,10);
    this.cameraMotion = [pan(this.right),pan(this.up),clamp(dot(movement,this.front)*.38/dt,-10,10)];
  }

  renderFrame(mesh, effects, time, particles, player, dynamicReflectors) {
    if (this.usesPlayerQuality) this.applyRenderQuality(getPlayerRenderQuality());
    this.updateCameraMotion(time,player);
    this.hullFilm = player ? this.battlefield?.physics?.state(player)?.film ?? 0 : 0;
    this.cinema = combatFrame(this,particles,player,time);
    const {gl,canvas,shadow,quality} = this;
    const sample = this.profileFrame;
    const dpr = Math.min(window.devicePixelRatio || 1,1.5)*(this.operationScale ?? 1);
    const width = this.drawingSize?.width ?? Math.round(canvas.clientWidth*dpr*quality.resolutionScale);
    const height = this.drawingSize?.height ?? Math.round(canvas.clientHeight*dpr*quality.resolutionScale);
    if (!width || !height) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (quality.postProcessing || quality.antiAliasing || quality.hdrScene || quality.ambientOcclusion!=="off" || quality.volumetricLight || this.graphics?.enabled) this.preparePost(width,height);
    this.graphics?.begin(this.post?.scene,time);
    this.markCount = collectGrassContacts(particles,player,this.treadMarks,this.trackPose);
    this.trackWidth = player && !player.hover && player.hp>0 && player.jump?.stage!=="air"
      ? 1.10*(player.vehicle?.scale?.[0] ?? 1) : 0;
    this.focusLights(player,time);
    const movingCount = this.upload(this.dynamic,mesh,gl.DYNAMIC_DRAW,"dynamic");
    const effectsCount = this.upload(this.effects,effects,gl.DYNAMIC_DRAW,"effects");
    const [grassX,grassZ] = this.grassFocus ?? [this.eye[0],this.eye[2]];
    const grassStarted = sample ? performance.now() : 0;
    if (sample) sample.counts.grassUpdates = 0;
    for (const layer of this.grassLayers) layer.update(gl,grassX,grassZ,sample);
    if (sample) sample.cpu.grass = performance.now()-grassStarted;
    this.grassPrefetch?.follow(grassX,grassZ,sample);

    gl.enable(gl.DEPTH_TEST);
    if (shadow) {
      if (sample) this.startProfilePass("shadow");
      // Snap the moving light projection to texels so parked shadows stay stable.
      const projection = this.shadowProjection();
      this.lightDepthCenter = projection.depth;
      this.lightCenter = projection.center;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,shadow.fb);
      gl.viewport(0,0,shadow.width,shadow.height);
      gl.clearColor(1,1,1,1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shadow.program);
      this.lightUniforms(shadow.uniforms);
      gl.uniform4fv(shadow.uniforms["craters[0]"],this.battlefield?.holes ?? EMPTY_HOLES);
      gl.uniform1f(shadow.uniforms.windStrength,this.battlefield?.world ? Math.min(2.4,Math.abs(this.battlefield.wind)) : 1);
      gl.uniform1f(shadow.uniforms.windTime,this.battlefield?.world?.windTime ?? time*(this.mission.weather?.wind ?? 1));
      gl.activeTexture(gl.TEXTURE0+4);
      gl.bindTexture(gl.TEXTURE_2D,this.leafMask);
      gl.uniform1i(shadow.uniforms.leafMask,4);
      gl.disable(gl.DITHER);
      const shadowPlanes = projection.planes;
      const ranges = this.staticRanges(shadowPlanes,this.eye,[40,95],32,1);
      this.draw(this.terrain,this.staticCount,shadow.attributes,ranges);
      this.drawForest(shadowPlanes,this.eye,this.eye,85*quality.forestScale*quality.shadowReach,shadow.attributes,quality.volumetricLight && this.post?.ao ? 1 : 2);
      this.draw(this.dynamic,movingCount,shadow.attributes);
      gl.enable(gl.DITHER);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      if (sample) this.endProfilePass();
    } else {
      this.lightCenter = [0,0];
      this.lightDepthCenter = 0;
    }

    this.mirrorHeight = this.reflectionPlaneHeight(player);
    // Keep the full reflection path when mediump rounding can move receiver boundaries.
    const reflectionScale = quality.reflectionScale;
    const reflectionNeeded = reflectionScale>0 && (dynamicReflectors || !this.reflectionCulling ||
      this.hasVisibleReflectionReceivers(this.mirrorHeight));
    if (reflectionNeeded) {
      const limit = Math.round(864*reflectionScale/RENDER_QUALITY_PRESETS.high.reflectionScale);
      const targetWidth = Math.min(limit,Math.max(1,Math.round(width*reflectionScale)));
      const targetHeight = Math.min(limit,Math.max(1,Math.round(height*reflectionScale)));
      const targetSize = targetWidth + "x" + targetHeight;
      if (this.reflectionSize !== targetSize) {
        if (this.reflection) this.deleteRenderTarget(this.reflection);
        gl.activeTexture(gl.TEXTURE2);
        this.reflection = this.createRenderTarget(targetWidth,targetHeight,gl.LINEAR);
        this.reflectionSize = targetSize;
      }
    }
    this.reflectionActive = reflectionNeeded && Boolean(this.reflection);
    if (sample) sample.reflection = !reflectionScale ? "disabled" : !reflectionNeeded ? "no-visible-surface" :
      this.reflectionActive ? "rendered" : "target-unavailable";

    let flash = null, intensity = 0;
    for (const p of particles) {
      if (!p.style.light) continue;
      const score = p.size*particleOpacity(p)/(3+Math.hypot(p.x-this.eye[0],p.z-this.eye[2]));
      if (score > intensity) {
        flash = p;
        intensity = score;
      }
    }
    if (this.reflectionActive) {
      if (sample) this.startProfilePass("reflection");
      const camera = this.reflectedCamera(this.mirrorHeight);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.reflection.fb);
      this.drawView(this.reflection.width,this.reflection.height,camera,time,movingCount,0,flash,true);
      this.drawParticles(particles,time,camera,true);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      if (sample) this.endProfilePass();
    }
    if (sample) this.startProfilePass("scene");
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.post?.scene.fb ?? null);
    this.drawView(width,height,this,time,movingCount,effectsCount,flash,false,this.chaseTarget(player,time));
    this.drawParticles(particles,time);
    if (sample) this.endProfilePass();
    if (this.post?.ao) {
      if (sample) this.startProfilePass("ao");
      this.drawAmbientOcclusion();
      if (sample) this.endProfilePass();
    }
    if (this.post) {
      if (sample) this.startProfilePass("post");
      this.finishPost();
      if (sample) this.endProfilePass();
    }
    const forestBudget = forestBufferBudget(quality);
    while (this.forestBytes>forestBudget) {
      const [key,{buffer,bytes}] = this.forestBuffers.entries().next().value;
      gl.deleteBuffer(buffer);
      this.forestBuffers.delete(key);
      this.forestBytes -= bytes;
      if (sample) sample.counts.forestBufferEvictions = (sample.counts.forestBufferEvictions ?? 0)+1;
    }
    if (sample) {
      sample.backend = "webgl1";
      sample.quality = quality;
      sample.textureFilter = this.textureFilter;
      sample.textureSize = this.textureSize;
      sample.authoredBaseColorActive = Boolean(this.surfaceColor);
      sample.ambientOcclusionActive = Boolean(this.post?.ao && quality.ambientOcclusion!=="off");
      sample.volumetricLightActive = Boolean(this.post?.ao && this.shadow && quality.volumetricLight);
      sample.sceneColorFormat = this.sceneColorFormat();
      sample.environmentMapActive = Boolean(this.environmentMaps);
      sample.reflectionProbeActive = Boolean(this.environmentMaps?.rangeLog && this.probeBounds);
      sample.terrainFormat = this.terrainIndices ? "uint32-indexed" : "triangles";
      sample.viewport = {width,height,dpr};
      sample.camera = {eye:[...this.eye],front:[...this.front],zoom:[...this.zoom]};
      const targets = [shadow,this.reflection,...Object.values(this.post ?? {})].filter(Boolean);
      sample.resources = {
        terrainBytes:this.terrainBytes,forestBytes:this.forestBytes,
        grassBytes:this.grassLayers.reduce((sum,layer) => sum+layer.capacity*PACKED_TERRAIN_VERTEX_BYTES,0),
        grassRetainedBytes:this.grassLayers.reduce((sum,layer) => sum+layer.field.retainedBytes,0),
        grassDraftBytes:this.grassLayers.reduce((sum,{field}) => sum+(field.prefetchWork?.mesh.words.byteLength ?? 0),0),
        grassActiveBytes:this.grassLayers.reduce((sum,layer) => sum+layer.field.count*PACKED_TERRAIN_VERTEX_BYTES,0),
        dynamicBytes:(movingCount+effectsCount)*VERTEX_SIZE*4,particleBytes:this.particleUploadBytes,
        particleScratchBytes:this.particleData.byteLength,
        estimatedTextureBytes:(2*(this.textureSize**2*4-1)+(this.foliageSize**2*4-1))*4/3+
          targets.reduce((sum,target) => sum+target.width*target.height*(target.hdr ? 8 : 4),0)+
          (this.groundMaps ? (2048**2*4-1)*8/3 : 0)+
          (this.environmentMaps ? ENVIRONMENT_CUBE_BYTES : 0)+(this.surfaceColor ? SURFACE_COLOR_BYTES : 0),
        estimatedDepthBytes:targets.reduce((sum,target) => sum+(target.depth || target.sampledDepth ? target.width*target.height*2 : 0),0)
      };
      sample.counts.forestDescriptors = this.forestField?.tiles.size ?? 0;
    }
  }

  drawView(width,height,camera,time,movingCount,effectsCount,flash,mirrored,chaseTarget) {
    const {gl,sky,shadow,mission} = this;
    const environmentMaps = this.environmentMaps;
    const environmentScene = environmentMaps ? this.environmentMapScene : this.quality.environmentLighting && this.environmentScene;
    const scene = environmentScene || this.scene;
    // The main scene applies exposure after sampling the reflection.
    const exposure = mirrored ? 1 : this.exposureScale;
    gl.viewport(0,0,width,height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.grain);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky.program);
    for (const name of ["eye","right","up","front"]) gl.uniform3fv(sky.uniforms[name],camera[name]);
    gl.uniform4fv(sky.uniforms["flood[0]"],this.floodData);
    gl.uniform1f(sky.uniforms.floodHaze,Number(this.quality.floodHaze));
    gl.uniform1f(sky.uniforms.volumeEnabled,Number(this.quality.resolutionScale >= 1));
    gl.uniform1f(sky.uniforms.mirrorSky,Number(mirrored));
    gl.uniform1f(sky.uniforms.exposureScale,exposure);
    for (const name of ["sun","zenith"]) gl.uniform3fv(sky.uniforms[name],this[name]);
    const rain = this.battlefield?.rain ?? 0, lightning = this.battlefield?.flash ?? 0;
    gl.uniform2f(sky.uniforms.storm,rain,lightning);
    gl.uniform3fv(sky.uniforms.sunlight,mission.sunlight);
    gl.uniform3fv(sky.uniforms.fog,mission.fog);
    gl.uniform2fv(sky.uniforms.zoom,this.zoom);
    gl.uniform2fv(sky.uniforms.sampleShift,mirrored ? [0,0] : this.graphics?.shift ?? [0,0]);
    gl.uniform1f(sky.uniforms.time,time);
    gl.uniform1i(sky.uniforms.grain,0);
    this.drawScreen(sky);

    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(scene.program);
    const {uniforms} = scene;
    gl.uniform4fv(uniforms.chaseTarget,chaseTarget ? [...chaseTarget,1] : [0,0,0,0]);
    for (const name of ["eye","right","up","front"]) gl.uniform3fv(uniforms[name],camera[name]);
    gl.uniform2fv(uniforms.zoom,this.zoom);
    gl.uniform2fv(uniforms.sampleShift,mirrored ? [0,0] : this.graphics?.shift ?? [0,0]);
    gl.uniform1f(uniforms.clipNear,this.depthNear());
    gl.uniform1f(uniforms.viewDistanceScale,this.quality.viewDistanceScale);
    const [grassX,grassZ] = this.grassFocus ?? [camera.eye[0],camera.eye[2]];
    gl.uniform2f(uniforms.grassCenter,grassX,grassZ);
    gl.uniform1f(uniforms.grassDensity,this.quality.grassDensity);
    gl.uniform4fv(uniforms.trackPose,this.trackPose);
    gl.uniform1f(uniforms.trackWidth,this.trackWidth);
    gl.uniform1i(uniforms.markCount,this.markCount);
    if (this.markCount) gl.uniform4fv(uniforms["treadMarks[0]"],this.treadMarks);
    if (uniforms.scannedSoil!=null) {
      const enabled = Boolean(this.groundMaps && this.quality.terrainDetail && this.quality.resolutionScale>=1);
      gl.uniform1i(uniforms.scannedSoil,Number(enabled));
      if (enabled) {
        for (let i=0;i<2;i++) {
          gl.activeTexture(gl.TEXTURE0+this.soilUnits+i);
          gl.bindTexture(gl.TEXTURE_2D,this.groundMaps[i]);
        }
      }
      gl.uniform1i(uniforms.soilAlbedo,enabled ? this.soilUnits : 0);
      gl.uniform1i(uniforms.soilRelief,enabled ? this.soilUnits+1 : 0);
    }
    gl.uniform1f(uniforms.exposureScale,exposure);
    if (environmentScene) {
      gl.uniform3fv(uniforms.skyFill,this.skyFill);
      gl.uniform3fv(uniforms.groundFill,this.groundFill);
    }
    gl.uniform1f(uniforms.parallaxStrength,this.graphics?.active && !mirrored ? this.graphics.settings.parallax : 0);
    gl.uniform1f(uniforms.terrainDetail,Number(this.quality.terrainDetail));
    gl.uniform1f(uniforms.waterDetail,Number(this.quality.waterDetail));
    for (const name of ["fog","mist","sunlight","ambient"]) {
      const strength = name==="sunlight" ? 1-rain*.81+lightning*1.4 : name==="ambient" ? 1-rain*.35+lightning*.57 : 1;
      gl.uniform3fv(uniforms[name],strength===1 ? mission[name] : colorScale(mission[name],strength));
    }
    const charCount = Math.min(16,this.battlefield?.scars.length ?? 0);
    gl.uniform1i(uniforms.charCount,charCount);
    if (charCount) gl.uniform4fv(uniforms["charCenters[0]"],this.battlefield.char);
    gl.uniform4fv(uniforms.shockFront,this.battlefield?.pressure ?? [0,0,0,0]);
    gl.uniform4fv(uniforms["craters[0]"],this.battlefield?.holes ?? EMPTY_HOLES);
    gl.uniform4fv(uniforms["impacts[0]"],this.battlefield?.ripples ?? EMPTY_RIPPLES);
    this.lightUniforms(uniforms);
    gl.uniform1f(uniforms.time,time);
    gl.uniform1f(uniforms.windStrength,this.battlefield?.world ? Math.min(2.4,Math.abs(this.battlefield.wind)) : 1);
    gl.uniform1f(uniforms.windTime,this.battlefield?.world?.windTime ?? time*(mission.weather?.wind ?? 1));
    gl.uniform1f(uniforms.hullFilm,this.hullFilm ?? 0);
    gl.uniform1f(uniforms.weatherWetness,this.battlefield?.wet ?? mission.weather?.wetness ?? 0);
    const density = .013+.048*(mission.weather?.fog ?? 0)+.017*(1-clamp(this.sun[1]*1.8,0,1));
    gl.uniform1f(uniforms.lowFog,this.quality.volumetricLight && !mission.lava ? density : 0);
    gl.uniform1f(uniforms.shadowTexel,shadow ? 1/shadow.width : 0);
    gl.uniform1f(uniforms.shadowsEnabled,Number(this.hasShadows));
    gl.uniform1i(uniforms.grain,0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,shadow?.texture ?? this.grain);
    gl.uniform1i(uniforms.shadowMap,1);
    gl.activeTexture(gl.TEXTURE2);
    const reflection = !mirrored && this.reflectionActive;
    gl.bindTexture(gl.TEXTURE_2D,reflection ? this.reflection.texture : this.grain);
    gl.uniform1i(uniforms.reflectionMap,2);
    gl.activeTexture(gl.TEXTURE0+3);
    gl.bindTexture(gl.TEXTURE_2D,this.surfaceDetail);
    gl.uniform1i(uniforms.surfaceDetail,3);
    gl.activeTexture(gl.TEXTURE0+4);
    gl.bindTexture(gl.TEXTURE_2D,this.leafMask);
    gl.uniform1i(uniforms.leafMask,4);
    const surfaceColor = this.surfaceColor;
    if (surfaceColor) {
      gl.activeTexture(gl.TEXTURE0+SURFACE_COLOR_UNIT);
      gl.bindTexture(gl.TEXTURE_2D,surfaceColor);
    }
    gl.uniform1i(uniforms.surfaceColor,surfaceColor ? SURFACE_COLOR_UNIT : 0);
    gl.uniform1i(uniforms.surfaceColorEnabled,Number(Boolean(surfaceColor)));
    if (environmentMaps) {
      gl.activeTexture(gl.TEXTURE0+5);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP,environmentMaps.sharp);
      gl.uniform1i(uniforms.sharpEnvironment,5);
      gl.activeTexture(gl.TEXTURE0+6);
      gl.bindTexture(gl.TEXTURE_CUBE_MAP,environmentMaps.rough);
      gl.uniform1i(uniforms.roughEnvironment,6);
      gl.uniform1f(uniforms.environmentRangeLog,environmentMaps.rangeLog);
      const bounds = environmentMaps.rangeLog ? this.probeBounds : null;
      if (bounds) {
        const offset = this.editorMoves?.get(bounds.id);
        gl.uniform3fv(uniforms.probeCenter,offset ? bounds.center.map((value,i) => value+offset[i]) : bounds.center);
        gl.uniform3fv(uniforms.probeHalfSize,bounds.halfSize);
      } else {
        gl.uniform3fv(uniforms.probeHalfSize,DISABLED_PROBE_HALF_SIZE);
      }
    }
    gl.uniform1f(uniforms.reflectionPass,Number(mirrored));
    gl.uniform1f(uniforms.reflectionsEnabled,Number(reflection));
    gl.uniform2f(uniforms.viewportSize,width,height);
    gl.uniform1f(uniforms.mirrorHeight,this.mirrorHeight);
    gl.uniform4fv(uniforms.liquidBounds,this.liquidBounds);
    const living = this.battlefield?.world;
    gl.uniform1f(uniforms.rainfall,this.battlefield?.rain ?? 0);
    gl.uniform1i(uniforms.rutCount,living?.count ?? 0);
    if (living?.count) gl.uniform4fv(uniforms["wheelRuts[0]"],living.prints);
    gl.uniform1f(uniforms.landscape,["taiga","canyon","amber","delta","cinder"].indexOf(this.mission.biome)+1);
    gl.uniform1f(uniforms.cityMap,Number(Boolean(this.mission.city)));
    gl.uniform4fv(uniforms["dryRects[0]"],this.dryRects);
    gl.uniform4fv(uniforms["flood[0]"],this.floodData);
    gl.uniform1f(uniforms.floodHaze,Number(this.quality.floodHaze));
    gl.uniform3fv(uniforms["fixture[0]"],this.lightPoints);
    gl.uniform3fv(uniforms["glowColor[0]"],this.lightColors);
    gl.uniform1i(uniforms.fixtureLimit,this.quality.localLights);
    gl.uniform3fv(uniforms.headlamp,this.headlamp);
    gl.uniform3fv(uniforms.lampDir,this.lampDir);
    gl.uniform1f(uniforms.headlampStrength,this.headlampStrength);
    gl.uniform4fv(uniforms["blastLight[0]"],this.cinema.lights);
    gl.uniform3fv(uniforms["blastTint[0]"],this.cinema.colors);
    gl.uniform4fv(uniforms["burnSite[0]"],this.cinema.burns);
    gl.uniform4fv(uniforms.flashPosition,flash ? [flash.x,flash.y,flash.z,flash.size*4*particleOpacity(flash)] : [0,0,0,0]);
    gl.uniform4fv(uniforms.flashColor,flash ? [...flash.color,1] : [0,0,0,0]);
    const planes = this.terrainViewPlanes(camera);
    const ranges = this.staticRanges(planes,camera.eye,
      mirrored ? [30,94] : [54,126],mirrored ? 28 : 54,Number(mirrored));
    this.draw(this.terrain,this.staticCount,scene.attributes,ranges);
    this.drawForest(planes,camera.eye,[grassX,0,grassZ],(mirrored ? 110 : 180)*this.quality.forestScale,
      scene.attributes,mirrored ? 2 : 0);
    this.draw(this.dynamic,movingCount,scene.attributes);
    if (!mirrored) for (const layer of this.grassLayers) {
      this.draw(layer.buffer,layer.field.count,scene.attributes,layer.visibleRanges(planes,[grassX,0,grassZ]),true);
    }
    this.draw(this.effects,effectsCount,scene.attributes);
  }
}
