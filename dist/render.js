"use strict";

const ENVIRONMENT_CUBE_SIZE = 32;
const ENVIRONMENT_RADIANCE_RANGE = 4;
const ENVIRONMENT_CUBE_BYTES = 2*6*ENVIRONMENT_CUBE_SIZE**2*4;
const DISABLED_PROBE_HALF_SIZE = [0,0,0];

const LIGHT_PROJECTION = `
  uniform vec3 sun, lightRight, lightUp;
  uniform vec2 lightCenter;
  uniform float lightDepthCenter, shadowReach;
  vec3 lightPosition(vec3 p) {
    vec2 xy = vec2(dot(lightRight,p), dot(lightUp,p));
    return vec3((xy-lightCenter)/(58.0*shadowReach), (lightDepthCenter-dot(p,sun))/124.0);
  }
`;

const SHADOW_VERTEX = `
  attribute vec3 point, surfacePoint;
  attribute float material;
  varying vec3 leaf;
  ${LIGHT_PROJECTION}
  void main() {
    gl_Position = vec4(lightPosition(point), 1.0);
    leaf = vec3(surfacePoint.xy,material);
  }
`;

const SHADOW_FRAGMENT = `
  precision highp float;
  uniform sampler2D leafMask;
  varying vec3 leaf;
  void main() {
    if (leaf.z > 24.5 && leaf.z < 25.5 && texture2D(leafMask,leaf.xy).a < .41) discard;
    float d = gl_FragCoord.z;
    float detail = fract(d * 255.0);
    gl_FragColor = vec4(d - detail / 255.0, detail, 0.0, 1.0);
  }
`;

const SCENE_VERTEX = `
  attribute vec3 point, color, normal, surfacePoint;
  attribute float material;
  uniform vec3 eye, right, up, front;
  uniform vec2 zoom;
  uniform float windTime;
  uniform float clipNear, viewDistanceScale;
  varying vec3 worldPoint, tint, surfaceNormal, texturePoint;
  varying float kind, depth;
  void main() {
    vec3 position = point;
    vec3 shadeNormal = normal;
    if ((material > 21.5 && material < 22.5) || (material > 25.5 && material < 27.5)) {
      float gust = sin(dot(point.xz,vec2(.23,.18))+windTime*1.67);
      float flutter = sin(dot(point.xz,vec2(.51,-.39))+windTime*3.19);
      float flex = material > 25.5 ? surfacePoint.z : surfacePoint.y;
      if (material > 26.5) {
        float flow = sin(dot(point.xz,vec2(.34,.19))-windTime*2.54);
        flex *= mix(.52,1.34,surfacePoint.y);
        gust = gust*.41+flow*.59;
        shadeNormal.xz -= vec2(gust,flutter)*surfacePoint.y*.26;
      }
      position.xz += vec2(.095+gust*.127, .024+flutter*.069)*flex;
    }
    vec3 delta = position - eye;
    depth = dot(delta, front);
    gl_Position = vec4(dot(delta,right)*zoom.x, dot(delta,up)*zoom.y,
      depth*(1.0+clipNear*(.00375/viewDistanceScale))-2.0*clipNear, depth);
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

const LIGHTING_FRAGMENT = `
  precision highp float;
  ${LIGHT_PROJECTION}
  ${ATMOSPHERIC_FOG}
  ${INDUSTRIAL_LIGHT}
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
  uniform vec4 flashPosition, flashColor;
  uniform vec4 chaseTarget;
  uniform vec3 fixture[4], glowColor[4];
  uniform int fixtureLimit;
  uniform vec3 headlamp, lampDir;
  uniform sampler2D shadowMap, grain, reflectionMap, surfaceDetail, leafMask;
  uniform float time, shadowTexel, shadowsEnabled, reflectionPass, reflectionsEnabled;
  uniform vec2 viewportSize;
  uniform vec2 grassCenter;
  uniform float grassDensity;
  uniform float terrainDetail, waterDetail;
  uniform float mirrorHeight;
  uniform float cityMap;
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
    float penumbra = mix(.83,2.75,smoothstep(.12,5.0,separation));
    vec2 a = vec2(.92,.37)*shadowTexel*penumbra;
    vec2 b = vec2(-a.y,a.x);
    float light = step(depth,center)*4.0;
    light += 2.0*(shadowTap(ls.xy,a,depth,slope)+shadowTap(ls.xy,-a,depth,slope)
      +shadowTap(ls.xy,b,depth,slope)+shadowTap(ls.xy,-b,depth,slope));
    light += shadowTap(ls.xy,a+b,depth,slope)+shadowTap(ls.xy,-a-b,depth,slope)
      +shadowTap(ls.xy,a-b,depth,slope)+shadowTap(ls.xy,-a+b,depth,slope);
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

  void main() {
    vec3 p = worldPoint;
    vec3 geometryNormal = normalize(surfaceNormal);
    vec3 n = geometryNormal;
    vec3 view = normalize(eye - p);
    vec3 color = tint;
    bool pavement = kind > 7.5 && kind < 8.5;
    bool armor = kind > 8.5 && kind < 9.5;
    bool solar = kind > 9.5 && kind < 10.5;
    bool beacon = kind > 10.5 && kind < 11.5;
    bool paint = kind > 11.5 && kind < 12.5;
    bool crate = kind > 12.5 && kind < 13.5;
    bool checkerPlate = kind > 15.5 && kind < 16.5;
    bool fracture = kind > 16.5 && kind < 17.5;
    bool concrete = kind > 17.5 && kind < 18.5;
    bool castArmor = kind > 18.5 && kind < 19.5;
    bool trackSteel = kind > 19.5 && kind < 20.5;
    bool optics = kind > 20.5 && kind < 21.5;
    bool grassCarpet = kind > 25.5 && kind < 26.5;
    bool grassBlade = kind > 26.5 && kind < 27.5;
    bool cityWall = kind > 27.5 && kind < 28.5;
    bool cityRoof = kind > 28.5 && kind < 29.5;
    bool asphalt = kind > 29.5 && kind < 30.5;
    bool sidewalk = kind > 30.5 && kind < 31.5;
    bool cityWater = kind > 31.5;
    bool grass = kind > 21.5 && kind < 22.5;
    bool foliage = kind > 22.5 && kind < 23.5;
    bool bark = kind > 23.5 && kind < 24.5;
    bool leaves = kind > 24.5 && kind < 25.5;
    bool plated = (kind > 13.5 && kind < 14.5) || checkerPlate || fracture || castArmor || trackSteel;
    bool facade = kind > 14.5 && kind < 15.5;
    if (reflectionPass > 0.5 && (p.y < mirrorHeight + .012 || (kind > 3.5 && kind < 5.5) || cityWater)) discard;
    if (kind < 3.5 || pavement || armor || solar || paint || crate || plated || facade || concrete ||
        cityWall || cityRoof || asphalt || sidewalk) {
      vec3 weights = abs(n);
      weights *= weights;
      weights *= weights;
      weights /= dot(weights,vec3(1.0));
      vec3 t = texturePoint;
      vec2 surfaceUV = (kind > .5 && kind < 1.5) || cityWall ? p.xz : t.xz;
      float coarse = noiseAt(surfaceUV * 0.053);
      float fine = noiseAt(surfaceUV * 0.51 + vec2(0.2));
      float roughness = 0.58;
      float wetMask = 0.0;
      float soilSheen = 0.0;
      float micro = 1.0-smoothstep(23.0,104.0,depth);
      float wornMetal = 0.0;
      if (cityWall) {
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
        vec3 grit = texture2D(grain,p.xz*(sidewalk ? 1.6 : 1.12)).rgb;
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
        roughness = .71+grit.g*.19;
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
        vec4 mineral = texture2D(surfaceDetail,face*vec2(.29,.38));
        float formwork = 1.0-smoothstep(.012,.048,abs(fract(face.y*.62+.18)-.5));
        float seepage = texture2D(surfaceDetail,face*vec2(.71,.081)).a;
        float deposits = smoothstep(.51,.77,seepage);
        float pores = 1.0-smoothstep(.13,.43,mineral.g);
        color *= .81+mineral.g*.31+(fine-.5)*.17-(formwork*.23+pores*.24)*micro;
        color = mix(color,color*vec3(1.29,1.22,1.05)+vec3(.031,.024,.015),deposits*.58);
        color *= 1.0-smoothstep(.48,.70,coarse)*.19;
        roughness = .72+pores*.19;
      } else if (facade) {
        vec2 face = abs(n.x) > abs(n.z) ? t.zy : t.xy;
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
        roughness = mix(.49+grime*.18,.13,wetMask*.91);
      } else if (armor) {
        vec2 face = vec2(t.x+t.z,t.y);
        vec2 plate = texture2D(grain,t.xz*vec2(.30,1.20)).gb;
        vec2 sides = texture2D(grain,face*vec2(.35,1.10)).gb;
        vec2 paint = mix(sides,plate,smoothstep(.25,.76,abs(n.y)));
        float scrape = smoothstep(.61,.88,texture2D(surfaceDetail,face*vec2(.55,.84)).r)*micro;
        float exposed = max(scrape*.77,smoothstep(.65,.87,paint.g*.68+paint.r*.48)*micro);
        float dust = smoothstep(.60,.81,coarse+paint.r*.11);
        color *= .90+paint.r*.22*micro;
        color = mix(color,vec3(.43,.46,.49),exposed*.58);
        color = mix(color,vec3(.29,.243,.207),dust*.18);
        roughness = .31 + dust*.35 - exposed*.08;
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
        float seep = smoothstep(.23,.89,t.y)*(1.0-slope*.85);
        float ash = smoothstep(.19,.85,t.z);
        if (kind < .5) {
          color *= .85+coarse*.25+fine*.15;
          roughness = .73;
        } else {
          vec3 soil = color*mix(vec3(1.13,1.01,.87),vec3(.65,.76,.70),seep*.68);
          soil = mix(soil,soil*vec3(.74,.76,.80),ash*.68);
          vec3 turf = mix(vec3(.31,.296,.144),vec3(.19,.31,.14),smoothstep(.44,.81,t.x));
          color = mix(soil,turf,grassCover*.90)*(.75+coarse*.40+fine*.16);
          color = mix(color,color*vec3(.77,.84,.91),slope*.34);
          roughness = mix(mix(.88,.57,seep),.91,grassCover);
          soilSheen = seep*.24*(1.0-grassCover*.83);
        }
      } else if (kind < 0.5) {
        vec3 rock = texture2D(grain,t.zy*.24).rgb*weights.x
          +texture2D(grain,t.xz*.24).rgb*weights.y+texture2D(grain,t.xy*.24).rgb*weights.z;
        float mineral = texture2D(surfaceDetail,t.zy*.29).g*weights.x
          +texture2D(surfaceDetail,t.xz*.29).g*weights.y+texture2D(surfaceDetail,t.xy*.29).g*weights.z;
        float stratum = sin(t.y*3.85+rock.r*5.7+t.x*.31+t.z*.24);
        float fissure = (1.0-smoothstep(.14,.40,mineral))*micro;
        float flecks = smoothstep(.63,.87,mineral)*micro;
        color *= (.79+rock.r*.39+flecks*.28-fissure*.30)*(.87+.15*stratum);
        roughness = .65+rock.b*.21;
      } else if (kind < 1.5) {
        vec3 grit = texture2D(grain,p.xz*.21).rgb;
        vec4 spread = texture2D(surfaceDetail,p.xz*.076+vec2(.19,.36));
        vec2 warped = p.xz+vec2(grit.r-.5,grit.b-.5)*1.30;
        float mineral = texture2D(surfaceDetail,warped*.291).g;
        float aggregate = texture2D(surfaceDetail,p.xz*.91+vec2(.13,.31)).g;
        float grainFade = 1.0-smoothstep(17.0,76.0,depth);
        float slope = smoothstep(.025,.145,1.0-n.y+(spread.a-.5)*.11);
        float sod = smoothstep(.24,.75,t.x+(spread.a-.5)*.41-slope*.37);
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
        turf *= .78+coarse*.42+(spread.g-.5)*.19;
        color = mix(color,turf,sod*(.96-gaps*.35*grainFade));
        n = normalize(n+vec3(grit.g-.5,0.0,mineral-.5)*(.10+scree*.12+sod*.12)*grainFade);
        soilSheen = seep*.24*(1.0-sod*.83);
        roughness = mix(mix(.86+scree*.08,.57,seep),.91,sod);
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
      float facing = max(0.0, dot(n,sun));
      vec2 shadow = shadowLight(p,geometryNormal);
      vec3 halfway = normalize(sun + view);
      float shine = pow(max(0.0,dot(n,halfway)), mix(52.0,9.0,roughness));
      float skyExposure = mix(.64,1.12,smoothstep(-.44,.84,n.y));
      vec3 towardFlash = flashPosition.xyz - p;
      float flashRange = max(dot(towardFlash,towardFlash),.20);
      float flash = max(0.0,dot(n,towardFlash*inversesqrt(flashRange))) / (1.0+flashRange*.31);
      vec3 localLight = flashColor.rgb*flash*flashPosition.w;
      vec3 localReflection = vec3(0.0);
      float sheen = plated ? .30+wornMetal*.49 : wetMask*.62+soilSheen;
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
      vec3 axle = normalize(vec3(lampDir.z,0.0,-lampDir.x));
      for (int lamp=0;lamp<2;lamp++) {
        vec3 source = headlamp+axle*(float(lamp)*2.0-1.0)*1.03;
        vec3 fromLamp = p-source;
        float lampRange = max(dot(fromLamp,fromLamp),.1);
        vec3 beam = fromLamp*inversesqrt(lampRange);
        float cone = smoothstep(.91,.988,dot(beam,lampDir));
        float facingLamp = max(.03,dot(n,-beam));
        vec3 value = vec3(.53,.76,1.0)*cone*1.57/(1.0+lampRange*.016);
        localLight += value*facingLamp;
        if (pavement) localReflection += value*specularLobe(n,view,-beam,.19)*wetMask*.45;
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
      color += localReflection+sunlight*shine*shadow.x*facing*(.26-roughness*.15);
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
        color += environment*(.12+rim*.16)*(1.0-roughness*.55);
#else
        float scatter = .28 + upperSky*.72;
        color += vec3(.064,.084,.112)*scatter*(.62+rim*.65);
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
      float shade = mix(.54,1.03,exposure);
      float incidence = abs(dot(bladeNormal,sun));
      float transmission = pow(max(0.0,dot(sun,-view)),3.0)*(.27+.73*exposure);
      vec3 halfway = normalize(sun+view);
      float highlight = pow(max(0.0,dot(bladeNormal,halfway)),21.0)*exposure;
      color = leafColor*shade*
        (ambient*(.85+.27*light)+sunlight*(.17+light*(.35+incidence*.32)));
      color += light*(leafColor*vec3(.31,.48,.115)*transmission+sunlight*highlight*(grassBlade ? .106 : .043))*(1.0-fade*.68);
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
      if (leaves) {
        vec4 canopy = texture2D(leafMask,texturePoint.xy);
        float visibility = smoothstep(.36,1.70,length(eye-p));
        float cutoff = mix(.41,.30,smoothstep(65.0,170.0,depth));
        if (canopy.a < cutoff || visibility < fract(dot(floor(gl_FragCoord.xy),vec2(.7548,.5698)))) discard;
        color *= .55+canopy.r*.81;
      }
      vec2 plantUV = bark ? vec2(p.x+p.z,p.y)*vec2(2.9,.15) : p.xz*.43+p.y*.18;
      vec3 fibers = texture2D(grain,plantUV).rgb;
      float relief = texture2D(surfaceDetail,plantUV*vec2(1.25,1.71)).g;
      vec2 light = shadowLight(p,geometryNormal);
      if (bark) {
        float grooves = smoothstep(.44,.71,fibers.b*.63+relief*.47);
        color *= .72+fibers.r*.46-grooves*.28;
        if (tint.r > .36) {
          float scars = noiseAt(vec2(p.x+p.z,p.y)*vec2(.69,3.8));
          color = mix(color,vec3(.059,.063,.059),smoothstep(.58,.73,scars)*.86);
        }
        color *= ambient*mix(.69,1.13,light.y)+sunlight*max(0.0,dot(n,sun))*.83*light.x;
        color += vec3(.021,.018,.013)*(.4+fibers.r*.92);
      } else {
        if (grass) {
          float fade = smoothstep(39.0,61.0,length(eye-p));
          if (fade > fract(dot(floor(gl_FragCoord.xy),vec2(.7548,.5698)))) discard;
        }
        float scatter = (leaves ? .39 : .24)+.58*abs(dot(n,sun));
        float veins = smoothstep(.51,.77,relief*.65+fibers.g*.43);
        color *= .78+fibers.r*.45+veins*.23;
        color *= ambient*mix(.72,1.17,clamp(n.y+.25,0.0,1.0))*light.y
          + sunlight*scatter*mix(.42,1.0,light.x);
        color += tint*vec3(.22,.29,.105)*pow(max(0.0,dot(-view,sun)),3.0)*light.x;
      }
    } else if (optics) {
      float fresnel = pow(1.0-clamp(dot(n,view),0.0,1.0),3.5);
      vec3 reflected = reflect(-view,n);
      float sky = smoothstep(-.23,.68,reflected.y);
      float sparkle = pow(max(0.0,dot(reflected,sun)),56.0);
      vec3 coating = mix(tint*.59,vec3(.13,.35,.46)+tint*.29,sky);
      color = tint*.54+coating*(.30+fresnel*.67)+sunlight*sparkle*.52;
    } else if (kind < 6.5 || beacon) {
      color *= 1.23;
    }
    vec2 wind = vec2(time*.013,-time*.007);
    vec2 mistUV = mix(eye.xz,p.xz,.59)*vec2(.008,.015)+wind;
    float pockets = mix(.76,1.30,noiseAt(mistUV));
    float range = length(p-eye);
    float haze = fogAmount(range,eye.y,p.y,pockets);
    vec3 hazeLight = reflectionPass < .5 ? floodFog(eye,-view,range)*pockets : vec3(0.0);
    gl_FragColor = vec4((mix(color,fog,haze*(beacon ? .78 : 1.0))+hazeLight)*exposureScale,1.0);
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
  uniform sampler2D grain;
  uniform float time;
  varying vec2 screen;
  void main() {
    vec3 ray = normalize(front + right*screen.x/zoom.x + up*screen.y/zoom.y);
    float rise = clamp(ray.y, 0.0, 1.0);
    float facing = max(dot(ray,sun),0.0);
    vec3 color = mix(fog,zenith,smoothstep(0.015,0.58,ray.y));
    color += sunlight * pow(facing,8.0) * (.047 + .055*(1.0-rise));
    vec2 p = ray.xz / (0.17 + rise) * 0.128 + vec2(time*.00073,-time*.00041);
    float layer = texture2D(grain,p).r * .63 + texture2D(grain,p*2.24+.15).r*.25
      + texture2D(grain,p*6.3).r*.09;
    float clouds = smoothstep(.43,.64,layer)*smoothstep(.015,.115,ray.y);
    vec3 cloud = mix(fog*.62, sunlight*.42, pow(facing,3.0)*.38 + layer*.17);
    color = mix(color, cloud + vec3(.20)*(layer-.45), clouds*.73);
    float sunDisk = smoothstep(.99963,.99984,facing);
    color += sunlight * (pow(facing,105.0)*.10 + sunDisk*(.51-clouds*.18));
    float horizon = 1.0-smoothstep(.018,.23,abs(ray.y));
    vec3 veil = fog * (1.0 + (layer-.44)*.12*smoothstep(.01,.105,ray.y));
    color = mix(color,veil,horizon);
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
      float rough = texture2D(grain,coord*.29+drift).r;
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

const COMPOSITE_FRAGMENT = `
  precision highp float;
  varying vec2 screen;
  uniform sampler2D source, glow;
  uniform vec2 scenePixel;
  uniform float antiAliasing, colorGrade;
#ifdef HDR_SCENE
  vec3 toneMap(vec3 color) {
    color = max(color,vec3(0.0));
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
    vec2 uv=screen*.5+.5;
    vec3 rgb=texture2D(source,uv).rgb;
    if (antiAliasing > .5) rgb = smoothEdge(uv,rgb);
    if (colorGrade < .5) {
#ifdef HDR_SCENE
      rgb = toneMap(rgb);
#endif
      gl_FragColor=vec4(rgb,1.0);
      return;
    }
    vec3 light=texture2D(glow,uv).rgb;
    float luminance = dot(rgb,vec3(.2126,.7152,.0722));
    float grade = mix(.84,1.07,smoothstep(.045,.64,luminance));
    vec3 color = rgb*grade+sqrt(light)*.16+light*.16;
    float vignette=1.0 - .19*smoothstep(.22,1.9,dot(screen,screen));
    float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
#ifdef HDR_SCENE
    color = toneMap(color);
#endif
    gl_FragColor=vec4(color*vignette + (grain-.5)*.009,1.0);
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
      pixels[k+3] = 255;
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

const FOLIAGE_TEXTURE_SIZE = 256;

function leafTexture(gl) {
  const size = FOLIAGE_TEXTURE_SIZE, pixels = new Uint8Array(size*size*4), random = randomFrom(381695);
  const buildSprig = conifer => {
    const leaves = [];
    const twigCount = conifer ? 4 : 5;
    for (let twig=0;twig<twigCount;twig++) {
      const spread = (twig-(twigCount-1)*.5)/(twigCount-1);
      const length = lerp(.59,.86,random());
      const rows = conifer ? 12 : 7;
      for (let row=0;row<rows;row++) {
        const advance = (row+.67)/rows;
        const y = .088+advance*length, center = .50+spread*advance*.86;
        for (const side of [-1,1]) {
          const span = lerp(conifer ? .145 : .128,conifer ? .031 : .048,advance)*lerp(.69,1.10,random());
          const angle = Math.PI*.5-side*lerp(.73,1.20,random());
          leaves.push({x:center+side*span*.64,y:y+(random()-.5)*.048,span,
            width:span*lerp(conifer ? .19 : .37,conifer ? .34 : .59,random()),
            cos:Math.cos(angle),sin:Math.sin(angle),tone:lerp(.40,.91,random())});
        }
      }
    }
    return leaves;
  };
  const atlases = [buildSprig(false),buildSprig(true)];
  const half = size/2;
  for (let y=0;y<size;y++) {
    for (let x=0;x<size;x++) {
      const index = Number(x>=half);
      const u = (x%half+.5)/half, v = (y+.5)/size;
      let coverage = 0, luminance = .55;
      for (const leaf of atlases[index]) {
        const dx = u-leaf.x, dy = v-leaf.y;
        const span = leaf.span;
        if (Math.abs(dx)>span || Math.abs(dy)>span) continue;
        const length = (dx*leaf.cos+dy*leaf.sin)/span;
        const across = (dy*leaf.cos-dx*leaf.sin)/leaf.width;
        const shape = Math.abs(length)**1.24+across*across;
        const alpha = clamp((1.06-shape)*9,0,1);
        if (alpha<=coverage) continue;
        coverage=alpha;
        luminance=leaf.tone+(1-Math.min(1,Math.abs(across)*4))*.12-across*.077;
      }
      const at = (y*size+x)*4;
      pixels[at]=Math.round(clamp(luminance,0,1)*255);
      pixels[at+3]=Math.round(coverage*255);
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

const CAMERA_UNIFORMS = ["eye", "right", "up", "front", "zoom"];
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

const RENDER_QUALITY_PRESETS = Object.freeze({
  low:Object.freeze({resolutionScale:.7,shadowScale:0,reflectionScale:0,postProcessing:false,
    antiAliasing:false,textureFilter:"bilinear",forestScale:.55,grassDensity:.5,viewDistanceScale:.7,lodScale:.7,
    shadowReach:.65,localLights:1,particleDensity:.4,floodHaze:false,textureSize:128,terrainDetail:false,waterDetail:false,environmentLighting:false,hdrScene:false,environmentMap:false}),
  medium:Object.freeze({resolutionScale:.85,shadowScale:.5,reflectionScale:.25,postProcessing:true,
    antiAliasing:false,textureFilter:"trilinear",forestScale:.8,grassDensity:.75,viewDistanceScale:.85,lodScale:.85,
    shadowReach:.8,localLights:2,particleDensity:.7,floodHaze:false,textureSize:256,terrainDetail:true,waterDetail:false,environmentLighting:false,hdrScene:false,environmentMap:false}),
  high:Object.freeze({resolutionScale:1,shadowScale:1,reflectionScale:.43,postProcessing:true,
    antiAliasing:false,textureFilter:"trilinear",forestScale:1,grassDensity:1,viewDistanceScale:1,lodScale:1,
    shadowReach:1,localLights:4,particleDensity:1,floodHaze:true,textureSize:256,terrainDetail:true,waterDetail:true,environmentLighting:false,hdrScene:false,environmentMap:false}),
  ultra:Object.freeze({resolutionScale:1,shadowScale:2,reflectionScale:.60,postProcessing:true,
    antiAliasing:false,textureFilter:"anisotropic",forestScale:1.15,grassDensity:1,viewDistanceScale:1,lodScale:1.15,
    shadowReach:1.15,localLights:4,particleDensity:1,floodHaze:true,textureSize:256,terrainDetail:true,waterDetail:true,environmentLighting:false,hdrScene:false,environmentMap:false})
});

function isRenderQualityPreset(preset) {
  return typeof preset==="string" && (preset==="custom" || Object.hasOwn(RENDER_QUALITY_PRESETS,preset));
}

function resolveRenderQuality(settings) {
  const preset = isRenderQualityPreset(settings?.preset) ? settings.preset : "high";
  if (preset!=="custom") return Object.freeze({preset,...RENDER_QUALITY_PRESETS[preset]});
  const {resolutionScale,shadowScale,reflectionScale,postProcessing,antiAliasing,textureFilter,forestScale,grassDensity,
    viewDistanceScale,lodScale,shadowReach,localLights,particleDensity,floodHaze,textureSize,terrainDetail,waterDetail,environmentLighting,hdrScene,environmentMap} = settings;
  const defaults = RENDER_QUALITY_PRESETS.high;
  return Object.freeze({
    preset,
    resolutionScale:[.7,.85,1].includes(resolutionScale) ? resolutionScale : defaults.resolutionScale,
    shadowScale:[0,.5,1,2].includes(shadowScale) ? shadowScale : defaults.shadowScale,
    reflectionScale:[0,.25,.43,.60].includes(reflectionScale) ? reflectionScale : defaults.reflectionScale,
    postProcessing:typeof postProcessing==="boolean" ? postProcessing : defaults.postProcessing,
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

class Renderer extends Camera {
  constructor(canvas, gl, {indexedTerrain,drawingSize,prefetchGrass,quality} = {}) {
    super(canvas);
    this.gl = gl;
    this.drawingSize = drawingSize;
    const high = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision > 0;
    const precision = high ? "highp" : "mediump";
    this.reflectionCulling = high;
    this.fragmentPrecision = precision;
    this.scene = this.createSceneProgram();
    this.sky = gpuProgram(gl, SCREEN_VERTEX, SKY_FRAGMENT, ["corner"],
      [...CAMERA_UNIFORMS,"sun","sunlight","zenith","fog","grain","time","flood[0]","floodHaze","mirrorSky","exposureScale"],precision);
    this.particleProgram = gpuProgram(gl,PARTICLE_VERTEX,PARTICLE_FRAGMENT,["point","uv","shade","variation"],
      [...CAMERA_UNIFORMS,"clipNear","viewDistanceScale","grain","fog","mist","time","mirrorClip","exposureScale"],precision);
    this.shadowCapable = high;
    this.leafMask = leafTexture(gl);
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
    this.usesPlayerQuality = quality===undefined;
    this.applyRenderQuality(this.usesPlayerQuality ? getPlayerRenderQuality() : resolveRenderQuality(quality));
  }

  createSceneProgram(environmentLighting = false,environmentMap = false) {
    const prefix = environmentMap ? "#define ENVIRONMENT_MAP 1\n" : "";
    const fragment = prefix+(environmentLighting ? "#define HEMISPHERIC_LIGHTING 1\n" : "")+LIGHTING_FRAGMENT;
    const fillUniforms = environmentLighting ? ["skyFill","groundFill"] : [];
    if (environmentMap) fillUniforms.push("sharpEnvironment","roughEnvironment","environmentRangeLog","probeCenter","probeHalfSize");
    return gpuProgram(this.gl, SCENE_VERTEX, fragment, ["point", "color", "normal", "material","surfacePoint"],
      [...CAMERA_UNIFORMS, ...LIGHT_UNIFORMS, "clipNear", "viewDistanceScale", "grassCenter", "grassDensity", "fog", "mist", "sunlight", "ambient", "shadowMap", "grain", "surfaceDetail", "leafMask",
        "terrainDetail", "waterDetail", "exposureScale", ...fillUniforms,
        "time", "windTime", "shadowTexel", "shadowsEnabled", "flashPosition", "flashColor", "chaseTarget",
        "reflectionPass", "reflectionsEnabled", "reflectionMap", "viewportSize", "mirrorHeight",
        "fixture[0]", "glowColor[0]", "fixtureLimit", "headlamp", "lampDir", "liquidBounds", "dryRects[0]", "flood[0]","floodHaze","cityMap"], this.fragmentPrecision);
  }

  applyRenderQuality(quality) {
    const previous = this.quality;
    if (previous===quality) return;
    this.quality = quality;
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
    if ((previous?.textureFilter ?? "trilinear")!==quality.textureFilter ||
        (changedTextureSize && quality.textureFilter!=="trilinear")) this.applyTextureFiltering(quality.textureFilter);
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
    if (!quality.postProcessing && !quality.antiAliasing && !quality.hdrScene &&
        (previous?.postProcessing || previous?.antiAliasing || previous?.hdrScene)) {
      if (this.post) Object.values(this.post).forEach(target => this.deleteRenderTarget(target));
      this.post = null;
      this.postSize = "";
    } else if (quality.postProcessing && previous?.antiAliasing!==quality.antiAliasing && !this.post?.vertical) {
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
    for (const texture of [this.grain,this.surfaceDetail,this.leafMask]) {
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
      [...LIGHT_UNIFORMS,"leafMask"],"highp");
    const target = this.createRenderTarget(size,size,gl.NEAREST);
    return target ? {...target,...this.shadowProgram} : null;
  }

  createRenderTarget(width,height,filter,useDepth = true,halfFloatType = null) {
    const gl = this.gl;
    const texture = gl.createTexture();
    const depth = useDepth ? gl.createRenderbuffer() : null;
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
    }
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    const target = {texture,depth,fb,width,height,hdr:Boolean(halfFloatType)};
    if (complete) return target;
    this.deleteRenderTarget(target);
    return null;
  }

  deleteRenderTarget({texture,depth,fb}) {
    const gl = this.gl;
    gl.deleteTexture(texture);
    if (depth) gl.deleteRenderbuffer(depth);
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
      const depth = dot(delta,front);
      const margin = particleSize(p)*1.9 + 1;
      if (depth < .12 || depth > 145 || Math.abs(dot(delta,right))*this.zoom[0] > depth+margin ||
        Math.abs(dot(delta,up))*this.zoom[1] > depth+margin) continue;
      if (p.style.glow) glow.push(p);
      else alpha.push({p,depth});
    }
    alpha.sort((a,b) => b.depth-a.depth);
    const corners = [[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]];
    let offset = 0;
    const append = p => {
      let {x,y,z} = p;
      const size = particleSize(p);
      let width = size, height = size, u = right, v = up;
      if (p.style.surface) {
        u = Math.abs(p.normal[1]) > .9 ? [1,0,0] : normalized(cross(p.normal,[0,1,0]));
        v = cross(p.normal,u);
      }
      let cs = Math.cos(p.angle), sn = Math.sin(p.angle);
      if (p.style.advected) {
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
          width += Math.min(.78,speed*.032);
          height = Math.max(size,depthWidth(p,eye));
        } else {
          width *= 1 + Math.min(1.4,speed*.86);
          height *= .74;
        }
      }
      const axisA = u.map((component,i) => width*(component*cs+v[i]*sn));
      const axisB = v.map((component,i) => height*(component*cs-u[i]*sn));
      if (p.style.streak) {
        x -= axisA[0]*.52;
        y -= axisA[1]*.52;
        z -= axisA[2]*.52;
      }
      for (const [a,b] of corners) {
        data[offset++] = x + axisA[0]*a + axisB[0]*b;
        data[offset++] = y + axisA[1]*a + axisB[1]*b;
        data[offset++] = z + axisA[2]*a + axisB[2]*b;
        data[offset++] = a;
        data[offset++] = b;
        data[offset++] = p.color[0];
        data[offset++] = p.color[1];
        data[offset++] = p.color[2];
        data[offset++] = particleOpacity(p);
        data[offset++] = p.seed;
        data[offset++] = p.style.shape;
      }
    };
    const depthWidth = (p,eye) => clamp(Math.hypot(p.x-eye[0],p.z-eye[2])*.00083,.018,.078);
    for (const {p} of alpha) append(p);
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
      ["source","glow","scenePixel","antiAliasing","colorGrade"],this.fragmentPrecision);
  }

  preparePost(width,height) {
    const gl = this.gl;
    const {postProcessing,antiAliasing,hdrScene} = this.quality;
    const size = width + "x" + height + ":" + Number(postProcessing) + ":" + Number(Boolean(hdrScene));
    if (this.postSize === size) return;
    this.postSize = size;
    const hdrType = hdrScene ? this.getHdrSceneType() : null;
    const priorScene = this.post?.scene;
    const reuse = (hdrType || postProcessing || antiAliasing) &&
      priorScene?.width===width && priorScene?.height===height &&
      Boolean(priorScene.hdr)===Boolean(hdrType) ? priorScene : null;
    if (this.post) for (const target of Object.values(this.post)) if (target!==reuse) this.deleteRenderTarget(target);
    this.post = null;
    gl.activeTexture(gl.TEXTURE0);
    let scene = reuse;
    if (!scene && hdrType) scene = this.createRenderTarget(width,height,gl.LINEAR,true,hdrType);
    if (!scene && (postProcessing || antiAliasing)) scene = this.createRenderTarget(width,height,gl.LINEAR);
    if (!scene) return;
    if (!scene.hdr) this.composite ??= this.createComposite();
    this.post = {scene};
    if (!postProcessing) return;

    this.bloom ??= gpuProgram(gl,SCREEN_VERTEX,BLOOM_FRAGMENT,["corner"],["source","stepUV","extract"],this.fragmentPrecision);
    const downX = Math.max(1,Math.ceil(width/4)), downY = Math.max(1,Math.ceil(height/4));
    const horizontal = this.createRenderTarget(downX,downY,gl.LINEAR,false);
    const vertical = this.createRenderTarget(downX,downY,gl.LINEAR,false);
    if (horizontal && vertical) this.post = {scene,horizontal,vertical};
    else {
      if (horizontal) this.deleteRenderTarget(horizontal);
      if (vertical) this.deleteRenderTarget(vertical);
      if (!antiAliasing && !scene.hdr) {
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

  finishPost() {
    const {gl,bloom,post} = this;
    const {scene,horizontal,vertical} = post;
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
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,scene.width,scene.height);
    gl.useProgram(composite.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,scene.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,vertical?.texture ?? scene.texture);
    gl.uniform1i(composite.uniforms.source,0);
    gl.uniform1i(composite.uniforms.glow,1);
    gl.uniform2f(composite.uniforms.scenePixel,1/scene.width,1/scene.height);
    gl.uniform1f(composite.uniforms.antiAliasing,Number(this.quality.antiAliasing));
    gl.uniform1f(composite.uniforms.colorGrade,Number(Boolean(vertical)));
    this.drawScreen(composite);
  }

  setPointLights(lights = []) {
    const authored = lights.map(({id,x,z,height,color}) =>
      ({point:[x,this.surface.heightAt(x,z)+height,z],color,editorId:id}));
    this.fixtures = authored.length ? this.terrainFixtures.concat(authored) : this.terrainFixtures;
  }

  focusLights(player) {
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
    if (player === null) {
      this.headlamp = [0,-1,0];
      this.lampDir = [0,-1,0];
      return;
    }
    const [dx,dz] = forward(vehicle.angle);
    const nose = 1.751*IS09_HULL_SCALE[2];
    this.headlamp = [vehicle.x+dx*nose,tankRideHeight(vehicle,0)+.906*IS09_HULL_SCALE[1],vehicle.z+dz*nose];
    this.lampDir = normalized([dx,-.11,dz]);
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

  renderFrame(mesh, effects, time, particles, player, dynamicReflectors) {
    if (this.usesPlayerQuality) this.applyRenderQuality(getPlayerRenderQuality());
    const {gl,canvas,shadow,quality} = this;
    const sample = this.profileFrame;
    const dpr = Math.min(window.devicePixelRatio || 1,1.5);
    const width = this.drawingSize?.width ?? Math.round(canvas.clientWidth*dpr*quality.resolutionScale);
    const height = this.drawingSize?.height ?? Math.round(canvas.clientHeight*dpr*quality.resolutionScale);
    if (!width || !height) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    if (quality.postProcessing || quality.antiAliasing || quality.hdrScene) this.preparePost(width,height);
    this.focusLights(player);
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
      gl.activeTexture(gl.TEXTURE0+4);
      gl.bindTexture(gl.TEXTURE_2D,this.leafMask);
      gl.uniform1i(shadow.uniforms.leafMask,4);
      gl.disable(gl.DITHER);
      const shadowPlanes = projection.planes;
      const ranges = this.staticRanges(shadowPlanes,this.eye,[40,95],32,1);
      this.draw(this.terrain,this.staticCount,shadow.attributes,ranges);
      this.drawForest(shadowPlanes,this.eye,this.eye,85*quality.forestScale*quality.shadowReach,shadow.attributes,2);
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
    if (this.post) {
      if (sample) this.startProfilePass("post");
      this.finishPost();
      if (sample) this.endProfilePass();
    }
    while (this.forestBytes>24*1024*1024) {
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
        estimatedTextureBytes:(2*(this.textureSize**2*4-1)+(FOLIAGE_TEXTURE_SIZE**2*4-1))*4/3+
          targets.reduce((sum,target) => sum+target.width*target.height*(target.hdr ? 8 : 4),0)+
          (this.environmentMaps ? ENVIRONMENT_CUBE_BYTES : 0),
        estimatedDepthBytes:targets.reduce((sum,target) => sum+(target.depth ? target.width*target.height*2 : 0),0)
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
    gl.uniform1f(sky.uniforms.mirrorSky,Number(mirrored));
    gl.uniform1f(sky.uniforms.exposureScale,exposure);
    for (const name of ["sun","zenith"]) gl.uniform3fv(sky.uniforms[name],this[name]);
    gl.uniform3fv(sky.uniforms.sunlight,mission.sunlight);
    gl.uniform3fv(sky.uniforms.fog,mission.fog);
    gl.uniform2fv(sky.uniforms.zoom,this.zoom);
    gl.uniform1f(sky.uniforms.time,time);
    gl.uniform1i(sky.uniforms.grain,0);
    this.drawScreen(sky);

    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(scene.program);
    const {uniforms} = scene;
    gl.uniform4fv(uniforms.chaseTarget,chaseTarget ? [...chaseTarget,1] : [0,0,0,0]);
    for (const name of ["eye","right","up","front"]) gl.uniform3fv(uniforms[name],camera[name]);
    gl.uniform2fv(uniforms.zoom,this.zoom);
    gl.uniform1f(uniforms.clipNear,this.depthNear());
    gl.uniform1f(uniforms.viewDistanceScale,this.quality.viewDistanceScale);
    const [grassX,grassZ] = this.grassFocus ?? [camera.eye[0],camera.eye[2]];
    gl.uniform2f(uniforms.grassCenter,grassX,grassZ);
    gl.uniform1f(uniforms.grassDensity,this.quality.grassDensity);
    gl.uniform1f(uniforms.exposureScale,exposure);
    if (environmentScene) {
      gl.uniform3fv(uniforms.skyFill,this.skyFill);
      gl.uniform3fv(uniforms.groundFill,this.groundFill);
    }
    gl.uniform1f(uniforms.terrainDetail,Number(this.quality.terrainDetail));
    gl.uniform1f(uniforms.waterDetail,Number(this.quality.waterDetail));
    for (const name of ["fog","mist","sunlight","ambient"]) gl.uniform3fv(uniforms[name],mission[name]);
    this.lightUniforms(uniforms);
    gl.uniform1f(uniforms.time,time);
    gl.uniform1f(uniforms.windTime,time);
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
    gl.uniform1f(uniforms.cityMap,Number(Boolean(this.mission.city)));
    gl.uniform4fv(uniforms["dryRects[0]"],this.dryRects);
    gl.uniform4fv(uniforms["flood[0]"],this.floodData);
    gl.uniform1f(uniforms.floodHaze,Number(this.quality.floodHaze));
    gl.uniform3fv(uniforms["fixture[0]"],this.lightPoints);
    gl.uniform3fv(uniforms["glowColor[0]"],this.lightColors);
    gl.uniform1i(uniforms.fixtureLimit,this.quality.localLights);
    gl.uniform3fv(uniforms.headlamp,this.headlamp);
    gl.uniform3fv(uniforms.lampDir,this.lampDir);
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
