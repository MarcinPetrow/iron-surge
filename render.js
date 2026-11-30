"use strict";

const LIGHT_PROJECTION = `
  uniform vec3 sun, lightRight, lightUp;
  uniform vec2 lightCenter;
  uniform float lightDepthCenter;
  vec3 lightPosition(vec3 p) {
    vec2 xy = vec2(dot(lightRight,p), dot(lightUp,p));
    return vec3((xy-lightCenter)/58.0, (lightDepthCenter-dot(p,sun))/124.0);
  }
`;

const SHADOW_VERTEX = `
  attribute vec3 point;
  ${LIGHT_PROJECTION}
  void main() {
    gl_Position = vec4(lightPosition(point), 1.0);
  }
`;

const SHADOW_FRAGMENT = `
  precision highp float;
  void main() {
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
  varying vec3 worldPoint, tint, surfaceNormal, texturePoint;
  varying float kind, depth;
  void main() {
    vec3 delta = point - eye;
    depth = dot(delta, front);
    gl_Position = vec4(dot(delta,right)*zoom.x, dot(delta,up)*zoom.y, depth*1.0006-0.32, depth);
    worldPoint = point;
    texturePoint = surfacePoint;
    surfaceNormal = normal;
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
  vec3 floodFog(vec3 origin, vec3 ray, float limit) {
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
  uniform vec2 zoom;
  uniform vec4 flashPosition, flashColor;
  uniform vec3 fixture[4], glowColor[4];
  uniform vec3 headlamp, lampDir;
  uniform sampler2D shadowMap, grain, reflectionMap;
  uniform float time, shadowTexel, shadowsEnabled, reflectionPass, reflectionsEnabled;
  uniform vec2 viewportSize;
  uniform float mirrorHeight;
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
    float depth = ls.z-mix(.00067,.00027,facing);
    vec2 slope = vec2(dot(n,lightRight),dot(n,lightUp))*(116.0/248.0)/max(.25,facing);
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

  vec3 waterColor(vec3 p, vec3 view, float shore, float range) {
    vec2 flow = p.xz;
    float fineFade = 1.0-smoothstep(8.0,36.0,range);
    vec2 wind = vec2(-time*.027,time*.012);
    vec2 warp = vec2(noiseAt(flow*.117+wind),noiseAt(flow*.148-wind+vec2(.29,.41)))-.5;
    vec2 ripples = flow+warp*2.8;
    vec3 waves = wave(ripples,vec2(.93,.37),1.37,.046,1.78)
      + wave(ripples,vec2(-.46,.89),2.62,.023,2.39)
      + wave(ripples,vec2(.56,-.83),4.3,.010,2.92);
    waves += fineFade*(wave(ripples,vec2(.81,.58),10.2,.0044,5.18)
      + wave(ripples,vec2(-.91,.41),16.4,.0021,7.22));
    vec3 normal = normalize(vec3(-waves.x,1.0,-waves.y));
    float incidence = clamp(dot(normal,view),0.0,1.0);
    float fresnel = .024+.976*pow(1.0-incidence,5.0);
    float sediment = noiseAt(flow*.082+vec2(-time*.008,time*.003));
    float column = mix(.20,4.3,smoothstep(0.0,10.5,shore));
    vec3 transmission = exp(-column*vec3(1.17,.54,.43)/max(.48,incidence));
    vec3 bed = mix(vec3(.13,.18,.16),vec3(.33,.35,.252),sediment);
    float pattern = noiseAt(ripples*.64+waves.xy*.51);
    float caustic = 1.0-smoothstep(.018,.096,abs(pattern-.61));
    bed += vec3(.106,.126,.091)*caustic*fineFade*(1.0-smoothstep(.44,1.67,column))*incidence;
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
    float foam = clamp(shoreBand*broken*.79+crests*.27,0.0,.75);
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
    bool fracture = kind > 16.5;
    bool plated = (kind > 13.5 && kind < 14.5) || checkerPlate || fracture;
    bool facade = kind > 14.5 && kind < 15.5;
    if (reflectionPass > 0.5 && (p.y < mirrorHeight + .012 || (kind > 3.5 && kind < 5.5))) discard;
    if (kind < 3.5 || pavement || armor || solar || paint || crate || plated || facade) {
      vec3 weights = abs(n);
      weights *= weights;
      weights *= weights;
      weights /= dot(weights,vec3(1.0));
      vec3 t = texturePoint;
      float coarse = noiseAt(t.xz * 0.053);
      float fine = noiseAt(t.xz * 0.51 + vec2(0.2));
      float roughness = 0.58;
      float wetMask = 0.0;
      float micro = 1.0-smoothstep(23.0,104.0,depth);
      if (plated) {
        vec2 uv = abs(n.y)>.63 ? t.xz : vec2(t.x+t.z,t.y);
        vec3 grainSteel = texture2D(grain,uv*vec2(1.31,.68)).rgb;
        vec3 striations = texture2D(grain,uv*vec2(.45,4.6)+.21).rgb;
        float pitting = smoothstep(.58,.82,grainSteel.g)*smoothstep(.32,.57,1.0-grainSteel.r);
        vec2 score = texture2D(grain,vec2(uv.x+uv.y*.24,uv.y)*vec2(.84,7.3)).gb;
        float scrape = smoothstep(.62,.83,score.g)*smoothstep(.41,.68,grainSteel.r);
        float grime = smoothstep(.52,.76,noiseAt(uv*vec2(.24,1.08)+.47));
        color *= 1.0-grime*.19*micro;
        color += vec3(.067,.070,.071)*scrape*micro;
        float chips = smoothstep(.62,.81,striations.b*.53+grainSteel.r*.56);
        float chippedPaint = max(chips*.44,scrape*.37)*micro;
        color *= .77+grainSteel.r*.45-pitting*.29*micro;
        color = mix(color,vec3(.48,.49,.50),chippedPaint);
        roughness = .20+grainSteel.b*.35+striations.g*.16+grime*.14;
        n = normalize(n+vec3(striations.g-.5,0.0,grainSteel.g-.5)*.095*micro);
        if (fracture) {
          float torn = smoothstep(.36,.79,striations.g);
          float scale = smoothstep(.40,.76,grainSteel.r);
          color *= .75 + .32*scale + .22*torn*micro;
          color += vec3(.076,.058,.045)*pitting*micro;
          roughness = mix(.54,.84,grime);
        } else if (checkerPlate) {
          vec2 weave = fract(vec2(uv.x+uv.y,uv.x-uv.y)*29.0);
          vec2 ridge = 1.0-smoothstep(vec2(.07),vec2(.31),abs(weave-.5));
          float diamond = ridge.x*ridge.y;
          float fade = 1.0-smoothstep(12.0,25.0,depth);
          color *= mix(1.0,.78+diamond*.66,fade);
          roughness = mix(roughness,.55,fade*.64);
        }
      } else if (facade) {
        vec2 face = abs(n.x) > abs(n.z) ? t.zy : t.xy;
        float plate = smoothstep(.42,.493,abs(fract(face.x*.24+.37)-.5));
        float rib = .5+.5*cos(face.x*13.3);
        vec3 runoff = texture2D(grain,face*vec2(1.7,.063)).rgb;
        float damp = smoothstep(.44,.70,runoff.r*.76+coarse*.24);
        float texture = (.76+fine*.29)*mix(.86,1.04,rib*micro)+(runoff.g-.5)*.14*micro;
        color *= texture*(1.0-.37*plate-.23*damp);
        color = mix(color,color*vec3(1.18,.84,.66),smoothstep(.63,.88,runoff.b)*.47);
        roughness = .49+damp*.24;
      } else if (crate) {
        vec2 board = abs(n.y) > .70 ? t.xz : vec2(t.x+t.z,t.y);
        vec3 fibers = texture2D(grain,board*vec2(.52,3.7)).rgb;
        float bend = noiseAt(board*vec2(.77,1.39));
        float grainLine = sin(board.y*119.0+bend*5.1+fibers.b*1.6);
        float darkLine = smoothstep(.12,.80,grainLine);
        float joint = 1.0-smoothstep(.018,.074,abs(fract(board.y/.18+.1)-.5));
        float dirt = smoothstep(.58,.82,fibers.b*.78+fibers.g*.33);
        color *= .88+fibers.r*.30-micro*(darkLine*.17+joint*.27+dirt*.24);
        roughness = .77+fibers.g*.13;
      } else if (paint) {
        vec3 wear = texture2D(grain,t.xz*vec2(.57,1.06)).rgb;
        float chip = smoothstep(.53,.82,wear.g*.54+wear.b*.55)*micro;
        color *= .74+wear.r*.38-chip*.47;
        roughness = .73;
      } else if (pavement) {
        vec2 panel = abs(fract(p.xz / vec2(3,6) + .5) - .5);
        float seam = smoothstep(.475,.498,max(panel.x,panel.y));
        vec4 aggregate = texture2D(grain,p.xz*.53);
        float chip = smoothstep(.74,.94,aggregate.g)*micro;
        float grime = smoothstep(.50,.76,coarse*.74+aggregate.b*.36);
        vec2 scuff = texture2D(grain,p.xz*vec2(.59,.072)).gb;
        float rubberMark = smoothstep(.52,.68,scuff.g+scuff.r*.14)*micro;
        float hairline = (1.0-smoothstep(.016,.072,abs(aggregate.b-.45+aggregate.r*.22)))*micro;
        color *= (.74+fine*.30+(aggregate.g-.5)*.19*micro-grime*.15)
          * (1.0-seam*.33+chip*.17-rubberMark*.105-hairline*.085);
        n = normalize(n + vec3(coarse-.51,0.0,aggregate.g-.5)*.082*micro);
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
        float exposed = smoothstep(.63,.86,paint.g*.68+paint.r*.48);
        float dust = smoothstep(.60,.81,coarse+paint.r*.11);
        color *= .90+paint.r*.22*micro;
        color = mix(color,vec3(.46,.48,.51),exposed*.45*micro);
        color = mix(color,vec3(.29,.243,.207),dust*.18);
        roughness = .31 + dust*.35 - exposed*.08;
      } else if (solar) {
        vec2 panel = abs(fract(p.xz*vec2(.92,.82))-.5);
        float frame = smoothstep(.455,.494,max(panel.x,panel.y));
        float bus = 1.0-smoothstep(.014,.036,abs(panel.x-.26));
        color *= .71+fine*.44;
        color = mix(color,vec3(.33,.42,.48),max(frame*.49,bus*.22)*micro);
        roughness = .19;
      } else if (kind < 0.5) {
        vec3 rock = texture2D(grain,t.zy*.24).rgb*weights.x
          +texture2D(grain,t.xz*.24).rgb*weights.y+texture2D(grain,t.xy*.24).rgb*weights.z;
        float stratum = sin(p.y*2.25+rock.r*4.1+coarse*2.1);
        float flecks = smoothstep(.69,.91,rock.g) * micro;
        color *= (.76+rock.r*.44+flecks*.20) * (.90+.11*stratum);
        roughness = .65+rock.b*.21;
      } else if (kind < 1.5) {
        vec3 grit = texture2D(grain,p.xz*.31).rgb;
        float vein = sin(dot(p.xz,vec2(.19,.77))+coarse*3.2);
        vec2 sand = texture2D(grain,p.xz*.91+vec2(.13,.31)).gb;
        float pebbles = smoothstep(.67,.87,grit.g*.72+sand.r*.28)*micro;
        float compacted = smoothstep(.51,.70,grit.b*.72+fine*.28);
        color *= .71+coarse*.43+vein*.053+fine*.16+pebbles*.42+(sand.r-.5)*.18*micro-compacted*.10;
        color = mix(color,color*vec3(.79,.84,.91),smoothstep(.54,.75,grit.b)*.64);
        n = normalize(n+vec3(grit.g-.5,0.0,grit.r-.5)*.12*micro);
        roughness = .78+grit.b*.16;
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
      float sheen = plated ? .40 : wetMask*.62;
      for (int i=0;i<4;i++) {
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
      color *= ambient*(skyExposure*shadow.y) + sunlight*(1.04*facing*shadow.x) + localLight;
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
        float scatter = .28 + upperSky*.72;
        color += vec3(.064,.084,.112)*scatter*(.62+rim*.65);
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
    } else if (kind < 4.5) {
      color = waterColor(p,view,max(0.0,-liquidDistance(p.xz)),depth);
    } else if (kind < 5.5) {
      color = lavaColor(p,max(0.0,-liquidDistance(p.xz)),depth);
    } else if (kind < 6.5 || beacon) {
      color *= 1.23;
    }
    vec2 wind = vec2(time*.013,-time*.007);
    vec2 mistUV = mix(eye.xz,p.xz,.59)*vec2(.008,.015)+wind;
    float pockets = mix(.76,1.30,noiseAt(mistUV));
    float range = length(p-eye);
    float haze = fogAmount(range,eye.y,p.y,pockets);
    vec3 hazeLight = reflectionPass < .5 ? floodFog(eye,-view,range)*pockets : vec3(0.0);
    gl_FragColor = vec4(mix(color,fog,haze*(beacon ? .78 : 1.0))+hazeLight,1.0);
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
    gl_FragColor = vec4(color,1.0);
  }
`;

const PARTICLE_VERTEX = `
  attribute vec3 point;
  attribute vec2 uv;
  attribute vec4 shade;
  attribute vec2 variation;
  uniform vec3 eye, right, up, front;
  uniform vec2 zoom;
  varying vec2 coord, detail;
  varying vec4 diffuse;
  varying float depth, altitude, viewerDistance;
  void main() {
    vec3 delta = point-eye;
    depth = dot(delta,front);
    altitude = point.y;
    viewerDistance = length(delta);
    gl_Position = vec4(dot(delta,right)*zoom.x,dot(delta,up)*zoom.y,depth*1.0006-0.32,depth);
    coord = uv;
    diffuse = shade;
    detail = variation;
  }
`;

const PARTICLE_FRAGMENT = `
  precision highp float;
  uniform sampler2D grain;
  uniform vec3 eye, fog;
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
    gl_FragColor = vec4(color,alpha*diffuse.a*(1.0-haze*.87));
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
  void main() {
    vec2 uv=screen*.5+.5;
    vec3 rgb=texture2D(source,uv).rgb;
    vec3 light=texture2D(glow,uv).rgb;
    float luminance = dot(rgb,vec3(.2126,.7152,.0722));
    float grade = mix(.84,1.07,smoothstep(.045,.64,luminance));
    vec3 color = rgb*grade+sqrt(light)*.16+light*.16;
    float vignette=1.0 - .19*smoothstep(.22,1.9,dot(screen,screen));
    float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
    gl_FragColor=vec4(color*vignette + (grain-.5)*.009,1.0);
  }
`;

function gpuProgram(gl, vertex, fragment, attributes, uniforms, precision) {
  const shader = (type, source) => {
    const id = gl.createShader(type);
    gl.shaderSource(id, source);
    gl.compileShader(id);
    if (!gl.getShaderParameter(id, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(id));
    return id;
  };
  const vs = shader(gl.VERTEX_SHADER, "precision " + precision + " float;\n" + vertex);
  const fs = shader(gl.FRAGMENT_SHADER, fragment.replace("precision highp", "precision " + precision));
  const program = gl.createProgram();
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  return {
    program,
    attributes: Object.fromEntries(attributes.map(name => [name, gl.getAttribLocation(program, name)])),
    uniforms: Object.fromEntries(uniforms.map(name => [name, gl.getUniformLocation(program, name)]))
  };
}

function grainTexture(gl) {
  const size = 256;
  const random = randomFrom(38517);
  const noise = [7, 15, 33, 73, 149].map(n => ({
    n, field: Float32Array.from({length: n*n}, random)
  }));
  const sample = ({n, field}, u, v) => {
    const x = u*n, y = v*n, i = Math.floor(x), j = Math.floor(y);
    const f = x-i, g = y-j, s = f*f*(3-2*f), t = g*g*(3-2*g);
    const ix = (i+1)%n, jy = (j+1)%n;
    return lerp(lerp(field[j*n+i], field[j*n+ix], s), lerp(field[jy*n+i], field[jy*n+ix], s), t);
  };
  const pixels = new Uint8Array(size*size*4);
  const weight = [.48, .258, .134, .079, .049];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const k = (y*size+x)*4;
      const value = noise.reduce((sum, band, i) => sum + sample(band,x/size,y/size)*weight[i], 0);
      pixels[k] = Math.round(clamp((value-.5)*1.49+.5,0,1)*255);
      const grit = random();
      const fleck = sample(noise[3],x/size,y/size);
      pixels[k+1] = Math.round((grit*.48+fleck*.52)*255);
      const patches = sample(noise[1],x/size,y/size)*.63+sample(noise[2],x/size,y/size)*.37;
      pixels[k+2] = Math.round(patches*255);
      pixels[k+3] = 255;
    }
  }
  const texture = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
  gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

const CAMERA_UNIFORMS = ["eye", "right", "up", "front", "zoom"];
const LIGHT_UNIFORMS = ["sun", "lightRight", "lightUp", "lightCenter", "lightDepthCenter"];

class Renderer extends Camera {
  constructor(canvas, gl) {
    super(canvas);
    this.gl = gl;
    const high = gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision > 0;
    const precision = high ? "highp" : "mediump";
    this.scene = gpuProgram(gl, SCENE_VERTEX, LIGHTING_FRAGMENT, ["point", "color", "normal", "material","surfacePoint"],
      [...CAMERA_UNIFORMS, ...LIGHT_UNIFORMS, "fog", "mist", "sunlight", "ambient", "shadowMap", "grain",
        "time", "shadowTexel", "shadowsEnabled", "flashPosition", "flashColor",
        "reflectionPass", "reflectionsEnabled", "reflectionMap", "viewportSize", "mirrorHeight",
        "fixture[0]", "glowColor[0]", "headlamp", "lampDir", "liquidBounds", "dryRects[0]", "flood[0]"], precision);
    this.sky = gpuProgram(gl, SCREEN_VERTEX, SKY_FRAGMENT, ["corner"],
      [...CAMERA_UNIFORMS,"sun","sunlight","zenith","fog","grain","time","flood[0]","mirrorSky"],precision);
    this.particleProgram = gpuProgram(gl,PARTICLE_VERTEX,PARTICLE_FRAGMENT,["point","uv","shade","variation"],
      [...CAMERA_UNIFORMS,"grain","fog","mist","time","mirrorClip"],precision);
    this.bloom = gpuProgram(gl,SCREEN_VERTEX,BLOOM_FRAGMENT,["corner"],["source","stepUV","extract"],precision);
    this.composite = gpuProgram(gl,SCREEN_VERTEX,COMPOSITE_FRAGMENT,["corner"],["source","glow"],precision);
    this.grain = grainTexture(gl);
    this.terrain = gl.createBuffer();
    this.dynamic = gl.createBuffer();
    this.effects = gl.createBuffer();
    this.screen = gl.createBuffer();
    this.particleBuffer = gl.createBuffer();
    this.particleData = new Float32Array(FX_LIMIT*6*11);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.screen);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,3,-1,-1,3]),gl.STATIC_DRAW);
    this.shadow = high ? this.createShadowMap() : null;
    this.hasShadows = Boolean(this.shadow);
    this.reflection = null;
    this.reflectionSize = "";
    this.postSize = "";
    this.post = null;
  }

  createShadowMap() {
    const gl = this.gl;
    const wide = window.matchMedia("(pointer: coarse)").matches ? 1024 : 2048;
    const size = Math.min(wide, gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const target = this.createRenderTarget(size,size,gl.NEAREST);
    if (!target) return null;
    return {...target, ...gpuProgram(gl,SHADOW_VERTEX,SHADOW_FRAGMENT,["point"],LIGHT_UNIFORMS,"highp")};
  }

  createRenderTarget(width,height,filter,useDepth = true) {
    const gl = this.gl;
    const texture = gl.createTexture();
    const depth = useDepth ? gl.createRenderbuffer() : null;
    const fb = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D,texture);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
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
    const target = {texture,depth,fb,width,height};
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

  prepare(mission, index, terrain = makeTerrain(mission,index)) {
    const gl = this.gl;
    this.mission = mission;
    this.liquidBounds = [missionRadius(mission),...(mission.hazard ?? [0,0]),mission.hazard ? (mission.lava ? 2 : 1) : 0];
    this.dryRects = new Float32Array(16);
    [...(mission.crossings ?? []),...(mission.islands ?? [])].forEach(([x,z,w,d],i) => {
      this.dryRects.set([x,z,w*.5,d*.5],i*4);
    });
    this.sun = normalized(mission.sun);
    this.lightRight = normalized(cross(this.sun,[0,1,0]));
    this.lightUp = cross(this.lightRight,this.sun);
    const skyColor = mission.sky[0].slice(1).match(/../g);
    this.zenith = skyColor.map(channel => parseInt(channel,16)/255);
    this.setTerrain(terrain);
    this.fixtures = terrain.lights;
    this.floods = terrain.floods;
    this.floodData = new Float32Array(12);
    const parts = [];
    let size = 0;
    const packed = new Map();
    const pack = vertices => {
      if (!vertices.length) return null;
      if (packed.has(vertices)) return packed.get(vertices);
      const range = {first:size/VERTEX_SIZE,count:vertices.length/VERTEX_SIZE};
      parts.push(vertices);
      packed.set(vertices,range);
      size += vertices.length;
      return range;
    };
    this.staticTree = new TerrainQuadtree(terrain.chunks.map(({min,max,center,ground,props,details}) => ({
      min,max,center,ground:ground.map(pack),props:pack(props),details:pack(details)
    })));
    const vertices = new Float32Array(size);
    let offset = 0;
    for (const part of parts) {
      vertices.set(part,offset);
      offset += part.length;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER,this.terrain);
    gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
    this.staticCount = size/VERTEX_SIZE;
  }

  upload(buffer, mesh, usage) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    const vertices = mesh.vertices;
    gl.bufferData(gl.ARRAY_BUFFER,vertices,usage);
    return vertices.length / VERTEX_SIZE;
  }

  draw(buffer, count, attributes, ranges) {
    if (!count || ranges?.length === 0) return;
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    const positions = {point: [3,0], color: [3,3], normal: [3,6], material: [1,9], surfacePoint:[3,10]};
    for (const [name, index] of Object.entries(attributes)) {
      const [size, offset] = positions[name];
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,size,gl.FLOAT,false,VERTEX_SIZE*4,offset*4);
    }
    if (!ranges) gl.drawArrays(gl.TRIANGLES,0,count);
    else for (const {first,count} of ranges) gl.drawArrays(gl.TRIANGLES,first,count);
    for (const index of Object.values(attributes)) gl.disableVertexAttribArray(index);
  }

  staticRanges(planes, eye, distances, detailsDistance) {
    const ranges = [];
    const [near,medium] = distances.map(distance => distance**2);
    const details = detailsDistance**2;
    const append = range => {
      if (!range) return;
      const previous = ranges.at(-1);
      if (previous && previous.first+previous.count === range.first) previous.count += range.count;
      else ranges.push({...range});
    };
    this.staticTree.visit(node => boundsInPlanes(node,planes), chunk => {
      const distance = terrainDistanceSquared(chunk,eye);
      const level = distance < near ? 0 : distance < medium ? 1 : 2;
      append(chunk.ground[level]);
      append(chunk.props);
      if (distance < details) append(chunk.details);
    });
    return ranges;
  }

  lightUniforms(uniforms) {
    const gl = this.gl;
    for (const name of ["sun","lightRight","lightUp"]) gl.uniform3fv(uniforms[name],this[name]);
    gl.uniform2fv(uniforms.lightCenter,this.lightCenter);
    gl.uniform1f(uniforms.lightDepthCenter,this.lightDepthCenter);
  }

  drawParticles(particles,time,camera = this,mirrored = false) {
    if (!particles.length) return;
    const {gl,particleProgram:program,particleData:data} = this;
    const {eye,right,up,front} = camera;
    const length = this.collectParticles(particles,camera,mirrored);
    if (!length.total) return;
    gl.useProgram(program.program);
    gl.uniform3fv(program.uniforms.eye,eye);
    gl.uniform3fv(program.uniforms.right,right);
    gl.uniform3fv(program.uniforms.up,up);
    gl.uniform3fv(program.uniforms.front,front);
    gl.uniform2fv(program.uniforms.zoom,this.zoom);
    gl.uniform3fv(program.uniforms.fog,this.mission.fog);
    gl.uniform3fv(program.uniforms.mist,this.mission.mist);
    gl.uniform1f(program.uniforms.time,time);
    gl.uniform1f(program.uniforms.mirrorClip,mirrored ? this.mirrorHeight+.015 : -1000);
    gl.uniform1i(program.uniforms.grain,0);
    gl.bindBuffer(gl.ARRAY_BUFFER,this.particleBuffer);
    gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,length.total*11),gl.DYNAMIC_DRAW);
    const sizes = {point:[3,0],uv:[2,3],shade:[4,5],variation:[2,9]};
    for (const [name,index] of Object.entries(program.attributes)) {
      const [size,offset] = sizes[name];
      gl.enableVertexAttribArray(index);
      gl.vertexAttribPointer(index,size,gl.FLOAT,false,44,4*offset);
    }
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    if (length.alpha) {
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES,0,length.alpha);
    }
    if (length.total > length.alpha) {
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
      gl.drawArrays(gl.TRIANGLES,length.alpha,length.total-length.alpha);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    for (const index of Object.values(program.attributes)) gl.disableVertexAttribArray(index);
  }

  collectParticles(particles,camera,mirrored) {
    const {eye,right,up,front} = camera;
    const {particleData:data} = this;
    const alpha = [], glow = [];
    for (const p of particles) {
      if (mirrored && !p.style.glow) continue;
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

  preparePost(width,height) {
    const gl = this.gl;
    const size = width + "x" + height;
    if (this.postSize === size) return;
    this.postSize = size;
    if (this.post) Object.values(this.post).forEach(target => this.deleteRenderTarget(target));
    const downX = Math.max(1,Math.ceil(width/4)), downY = Math.max(1,Math.ceil(height/4));
    gl.activeTexture(gl.TEXTURE0);
    const scene = this.createRenderTarget(width,height,gl.LINEAR);
    const horizontal = this.createRenderTarget(downX,downY,gl.LINEAR,false);
    const vertical = this.createRenderTarget(downX,downY,gl.LINEAR,false);
    if (scene && horizontal && vertical) this.post = {scene,horizontal,vertical};
    else {
      [scene,horizontal,vertical].filter(Boolean).forEach(target => this.deleteRenderTarget(target));
      this.post = null;
    }
  }

  drawScreen({attributes}) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER,this.screen);
    gl.enableVertexAttribArray(attributes.corner);
    gl.vertexAttribPointer(attributes.corner,2,gl.FLOAT,false,0,0);
    gl.drawArrays(gl.TRIANGLES,0,3);
    gl.disableVertexAttribArray(attributes.corner);
  }

  finishPost() {
    const {gl,bloom,composite,post} = this;
    const {scene,horizontal,vertical} = post;
    gl.disable(gl.DEPTH_TEST);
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
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.viewport(0,0,scene.width,scene.height);
    gl.useProgram(composite.program);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,scene.texture);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,vertical.texture);
    gl.uniform1i(composite.uniforms.source,0);
    gl.uniform1i(composite.uniforms.glow,1);
    this.drawScreen(composite);
  }

  focusLights(player) {
    const vehicle = player ?? {x:this.eye[0],z:this.eye[2]+8,angle:0};
    const lights = this.fixtures.filter(light => !light.prop || light.prop.hp > 0).map(light => ({...light, distance: Math.hypot(vehicle.x-light.point[0],vehicle.z-light.point[2])}))
      .sort((a,b) => a.distance-b.distance).slice(0,4);
    this.lightPoints = lights.flatMap(light => light.point);
    this.lightColors = lights.flatMap(light => colorScale(light.color,1-clamp((light.distance-21)/23,0,1)));
    while (this.lightPoints.length < 12) {
      this.lightPoints.push(0,0,0);
      this.lightColors.push(0,0,0);
    }
    const floods = this.floods.map(light => ({...light,range:Math.hypot(light.point[0]-this.eye[0],light.point[2]-this.eye[2])}))
      .filter(light => light.range < 97).sort((a,b) => a.range-b.range).slice(0,3);
    this.floodData.fill(0);
    floods.forEach((light,i) => this.floodData.set([...light.point,light.strength*(1-clamp((light.range-61)/36,0,1))],i*4));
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

  render(mesh, effects, time, particles, player) {
    const {gl,canvas,shadow,mission} = this;
    const dpr = Math.min(window.devicePixelRatio || 1,1.5);
    const width = Math.round(canvas.clientWidth*dpr), height = Math.round(canvas.clientHeight*dpr);
    if (!width || !height) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    this.preparePost(width,height);
    this.focusLights(player);
    const movingCount = this.upload(this.dynamic,mesh,gl.DYNAMIC_DRAW);
    const effectsCount = this.upload(this.effects,effects,gl.DYNAMIC_DRAW);

    gl.enable(gl.DEPTH_TEST);
    if (shadow) {
      // Snap the moving light projection to texels so parked shadows stay stable.
      const focus = this.eye.map((v,i) => v + this.front[i]*25);
      const step = 116/shadow.width;
      this.lightDepthCenter = dot(focus,this.sun);
      this.lightCenter = [this.lightRight,this.lightUp].map(axis => Math.round(dot(focus,axis)/step)*step);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,shadow.fb);
      gl.viewport(0,0,shadow.width,shadow.height);
      gl.clearColor(1,1,1,1);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      gl.useProgram(shadow.program);
      this.lightUniforms(shadow.uniforms);
      gl.disable(gl.DITHER);
      const [x,y] = this.lightCenter;
      const shadowPlanes = [[...this.lightRight,58-x],[...this.lightRight.map(v => -v),58+x],
        [...this.lightUp,58-y],[...this.lightUp.map(v => -v),58+y],
        [...this.sun,124-this.lightDepthCenter],[...this.sun.map(v => -v),124+this.lightDepthCenter]];
      const ranges = this.staticRanges(shadowPlanes,this.eye,[40,95],32);
      this.draw(this.terrain,this.staticCount,shadow.attributes,ranges);
      this.draw(this.dynamic,movingCount,shadow.attributes);
      gl.enable(gl.DITHER);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    } else {
      this.lightCenter = [0,0];
      this.lightDepthCenter = 0;
    }

    this.mirrorHeight = mission.hazard && !mission.lava ? -.10 : player?.groundY ?? 0;
    const targetWidth = Math.min(864,Math.max(1,Math.round(width*.43)));
    const targetHeight = Math.min(864,Math.max(1,Math.round(height*.43)));
    const targetSize = targetWidth + "x" + targetHeight;
    if (this.reflectionSize !== targetSize) {
      if (this.reflection) this.deleteRenderTarget(this.reflection);
      gl.activeTexture(gl.TEXTURE2);
      this.reflection = this.createRenderTarget(targetWidth,targetHeight,gl.LINEAR);
      this.reflectionSize = targetSize;
    }

    let flash = null, intensity = 0;
    for (const p of particles) {
      if (!p.style.light) continue;
      const score = p.size*particleOpacity(p)/(3+Math.hypot(p.x-this.eye[0],p.z-this.eye[2]));
      if (score > intensity) {
        flash = p;
        intensity = score;
      }
    }
    if (this.reflection) {
      const mirror = v => [v[0],-v[1],v[2]];
      const eye = mirror(this.eye);
      eye[1] += this.mirrorHeight*2;
      const camera = {eye,right:mirror(this.right),up:mirror(this.up),front:mirror(this.front),zoom:this.zoom};
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D,null);
      gl.bindFramebuffer(gl.FRAMEBUFFER,this.reflection.fb);
      this.drawView(this.reflection.width,this.reflection.height,camera,time,movingCount,0,flash,true);
      this.drawParticles(particles,time,camera,true);
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER,this.post?.scene.fb ?? null);
    this.drawView(width,height,this,time,movingCount,effectsCount,flash,false);
    this.drawParticles(particles,time);
    if (this.post) this.finishPost();
  }

  drawView(width,height,camera,time,movingCount,effectsCount,flash,mirrored) {
    const {gl,sky,scene,shadow,mission} = this;
    gl.viewport(0,0,width,height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.grain);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(sky.program);
    for (const name of ["eye","right","up","front"]) gl.uniform3fv(sky.uniforms[name],camera[name]);
    gl.uniform4fv(sky.uniforms["flood[0]"],this.floodData);
    gl.uniform1f(sky.uniforms.mirrorSky,Number(mirrored));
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
    for (const name of ["eye","right","up","front"]) gl.uniform3fv(uniforms[name],camera[name]);
    gl.uniform2fv(uniforms.zoom,this.zoom);
    for (const name of ["fog","mist","sunlight","ambient"]) gl.uniform3fv(uniforms[name],mission[name]);
    this.lightUniforms(uniforms);
    gl.uniform1f(uniforms.time,time);
    gl.uniform1f(uniforms.shadowTexel,shadow ? 1/shadow.width : 0);
    gl.uniform1f(uniforms.shadowsEnabled,Number(this.hasShadows));
    gl.uniform1i(uniforms.grain,0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D,shadow?.texture ?? this.grain);
    gl.uniform1i(uniforms.shadowMap,1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D,mirrored ? this.grain : this.reflection?.texture ?? this.grain);
    gl.uniform1i(uniforms.reflectionMap,2);
    gl.uniform1f(uniforms.reflectionPass,Number(mirrored));
    gl.uniform1f(uniforms.reflectionsEnabled,Number(!mirrored && Boolean(this.reflection)));
    gl.uniform2f(uniforms.viewportSize,width,height);
    gl.uniform1f(uniforms.mirrorHeight,this.mirrorHeight);
    gl.uniform4fv(uniforms.liquidBounds,this.liquidBounds);
    gl.uniform4fv(uniforms["dryRects[0]"],this.dryRects);
    gl.uniform4fv(uniforms["flood[0]"],this.floodData);
    gl.uniform3fv(uniforms["fixture[0]"],this.lightPoints);
    gl.uniform3fv(uniforms["glowColor[0]"],this.lightColors);
    gl.uniform3fv(uniforms.headlamp,this.headlamp);
    gl.uniform3fv(uniforms.lampDir,this.lampDir);
    gl.uniform4fv(uniforms.flashPosition,flash ? [flash.x,flash.y,flash.z,flash.size*4*particleOpacity(flash)] : [0,0,0,0]);
    gl.uniform4fv(uniforms.flashColor,flash ? [...flash.color,1] : [0,0,0,0]);
    const ranges = this.staticRanges(cameraPlanes(camera),camera.eye,
      mirrored ? [30,94] : [54,126],mirrored ? 28 : 54);
    this.draw(this.terrain,this.staticCount,scene.attributes,ranges);
    this.draw(this.dynamic,movingCount,scene.attributes);
    this.draw(this.effects,effectsCount,scene.attributes);
  }
}
