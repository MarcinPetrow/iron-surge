"use strict";

const GRAPHICS_KEYS = ["ssr","taa","ssgi","dof","chroma","exposure","contact","volume","parallax","grade"];
const GRAPHICS_LEVELS = {
  low:[0,0,0,0,0,0,0,0,0,0],
  medium:[0,0,0,0,.2,.55,0,0,.4,.5],
  high:[.55,.72,.48,.18,.32,.78,.62,.62,.8,.72],
  ultra:[.86,.87,.82,.26,.45,.91,.85,.85,1,.92],
  cinematic:[1,1,1,.42,.72,1,1,1.12,1.18,1]
};

function graphicsSettings(level) {
  const values = GRAPHICS_LEVELS[level] ?? GRAPHICS_LEVELS.high;
  return Object.fromEntries(GRAPHICS_KEYS.map((key,i) => [key,values[i]]));
}

function filmTable() {
  const bytes = new Uint8Array(16*16*16*4);
  for (let b=0;b<16;b++) for (let g=0;g<16;g++) for (let r=0;r<16;r++) {
    const rgb = [r/15,g/15,b/15], luma = dot(rgb,[.2126,.7152,.0722]);
    const split = smoothMotion(luma);
    const index = 4*(g*256+b*16+r);
    for (let j=0;j<3;j++) {
      const c = clamp(luma+1.18*(rgb[j]-luma),0,1);
      const curve = .47*c+.53*smoothMotion(c);
      const tint = lerp([-.019,.009,.045][j],[.065,.017,-.032][j],split);
      bytes[index+j] = Math.round(255*clamp(.015+.975*curve+tint*(1-c*c),0,1));
    }
    bytes[index+3] = 255;
  }
  return bytes;
}

const METER_FRAGMENT = `
  precision highp float;
  uniform sampler2D hdr, previous;
  uniform float rate;
  void main() {
    float sum=0.0;
    for(int i=0;i<8;i++) for(int j=0;j<6;j++) {
      vec3 rgb=texture2D(hdr,(vec2(float(i),float(j))+.5)/vec2(8.,6.)).rgb;
      sum+=log2(.005+dot(rgb,vec3(.2126,.7152,.0722)));
    }
    float target=clamp(.5+(log2(.20)-sum/48.)*.32,.14,.95);
    gl_FragColor=vec4(vec3(mix(texture2D(previous,vec2(.5)).r,target,rate)),1.);
  }
`;

const LIGHT_RESOLVE_FRAGMENT = `
  precision highp float;
  varying vec2 screen;
  uniform sampler2D frame, zBuffer, history;
  uniform vec2 pixel, zoom, clip, jitter, oldJitter, oldZoom;
  uniform vec3 eyeDelta, oldRight, oldUp, oldFront, sunDir, vertical;
  uniform vec4 feature;
  uniform vec2 temporal;
  uniform vec3 sources[4], tints[4], lampAxis;
  uniform vec4 dustCloud[8];
  uniform vec3 dustLight;
  uniform int cloudCount;
  // Integrate an inhomogeneous extinction field, truncated at scene depth.
  vec3 demolitionDust(vec3 p,vec3 color) {
    vec3 ray=normalize(p);
    for (int i=0;i<8;i++) {
      if (i>=cloudCount) break;
      vec3 center=dustCloud[i].xyz;
      float radius=dustCloud[i].w;
      float along=dot(ray,center);
      float discriminant=radius*radius-dot(center,center)+along*along;
      if (discriminant<=0.0) continue;
      float chord=sqrt(discriminant);
      float start=max(.0,along-chord), finish=min(length(p),along+chord);
      if (finish<=start) continue;
      float density=.0;
      for (int j=0;j<6;j++) {
        vec3 q=(ray*mix(start,finish,(float(j)+.5)/6.)-center)/radius;
        float noise=.68+.32*sin(q.y*8.+q.x*5.)*cos(q.z*9.-q.x*4.);
        density+=max(.0,1.-dot(q,q))*noise;
      }
      color=mix(color,dustLight,1.-exp(-density*(finish-start)*.036));
    }
    return color;
  }
  float depthAt(vec2 uv) {
    return clip.x/max(.00001,clip.y-texture2D(zBuffer,uv).r);
  }
  vec3 pointAt(vec2 uv) {
    return vec3((uv*2.0-1.0-jitter)/zoom,1.0)*depthAt(uv);
  }
  vec2 projectView(vec3 p) {
    return .5+.5*(p.xy*zoom/max(.0001,p.z)+jitter);
  }
  bool outside(vec2 q) { return any(greaterThan(abs(q-.5),vec2(.5))); }
  vec3 normalAt(vec2 uv,vec3 p) {
    vec2 h=vec2(pixel.x,0.0), v=vec2(0.0,pixel.y);
    vec3 a=p-pointAt(uv-h), b=pointAt(uv+h)-p;
    vec3 c=p-pointAt(uv-v), d=pointAt(uv+v)-p;
    vec3 n=cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d);
    return (dot(n,p)>0.0 ? -n : n)*inversesqrt(max(dot(n,n),1.e-12));
  }
  vec3 reflection(vec3 p,vec3 n,vec3 base) {
    vec3 ray=reflect(normalize(p),n);
    float mask=smoothstep(.62,.95,dot(n,vertical))*temporal.y;
    if (mask<.015 || dot(ray,vertical)<.02) return base;
    float last=.08;
    for (int i=1;i<=18;i++) {
      float t=.08+.054*float(i*i);
      vec3 q=p+ray*t;
      vec2 at=projectView(q);
      if (q.z<.1 || outside(at)) break;
      float hit=q.z-depthAt(at);
      if (hit>0.0 && hit<.22+.12*t) {
        for (int j=0;j<5;j++) {
          float mid=(last+t)*.5;
          vec3 testPoint=p+ray*mid;
          if (testPoint.z>depthAt(projectView(testPoint))) t=mid;
          else last=mid;
        }
        at=projectView(p+ray*t);
        vec2 edge=min(at,1.0-at);
        float fade=smoothstep(.0,.08,min(edge.x,edge.y))*(1.0-smoothstep(10.0,18.0,t));
        float fresnel=pow(1.0-clamp(dot(-normalize(p),n),0.0,1.0),2.0);
        return mix(base,texture2D(frame,at).rgb,clamp(feature.x*mask*fade*(.24+.56*fresnel),0.0,.83));
      }
      last=t;
    }
    return base;
  }
  vec3 bounce(vec3 p,vec3 n,vec3 base) {
    vec2 dir=vec2(.866,.5);
    vec3 result=vec3(0.0);
    for(int i=0;i<9;i++) {
      float radius=.24+.36*float(i);
      vec2 uv=projectView(p+vec3(dir*radius,0.0));
      dir=mat2(-.737,.675,-.675,-.737)*dir;
      if (outside(uv)) continue;
      vec3 q=pointAt(uv), delta=q-p;
      float d2=dot(delta,delta);
      if (d2>18.0 || d2<.001) continue;
      float facing=max(0.0,dot(n,delta)*inversesqrt(d2)-.04);
      float visibility=smoothstep(-.32,.08,depthAt(projectView((p+q)*.5))-(p.z+q.z)*.5);
      vec3 light=texture2D(frame,uv).rgb;
      result+=light*light*facing*visibility/(1.0+.32*d2);
    }
    return result*(.24+base)*.39;
  }
  float contact(vec3 p,vec3 n) {
    if (dot(n,sunDir)<.05) return 1.0;
    for(int i=1;i<=8;i++) {
      float t=.021*float(i*i);
      vec3 q=p+n*.026+sunDir*t;
      vec2 at=projectView(q);
      if (outside(at)) break;
      float dz=q.z-depthAt(at);
      if (dz>.012 && dz<.18+.26*t) return 1.0-feature.z*.46*(1.0-smoothstep(.08,1.35,t));
    }
    return 1.0;
  }
  vec3 scattering(vec3 p) {
    vec3 result=vec3(.0), ray=normalize(p);
    for (int i=0;i<4;i++) {
      if (dot(tints[i],tints[i])<.00001) continue;
      float center=dot(ray,sources[i]);
      float start=max(.0,center-8.0), end=min(length(p),center+(i==3?24.0:8.0));
      if (end<=start) continue;
      float stepSize=(end-start)/8.0;
      for(int j=0;j<8;j++) {
        float t=start+(float(j)+.5)*stepSize;
        vec3 delta=ray*t-sources[i];
        float d2=dot(delta,delta);
        float cone=i==3?smoothstep(.85,.984,dot(delta,lampAxis)*inversesqrt(d2+.0001)):1.0;
        result+=tints[i]*cone*stepSize*exp(-.025*t)/(.8+.24*d2);
      }
    }
    return result*.035;
  }
  void main() {
    vec2 uv=screen*.5+.5;
    vec3 p=pointAt(uv);
    vec3 color=texture2D(frame,uv).rgb;
    if (p.z<60.0 && feature.x+feature.y+feature.z>0.0) {
      vec3 n=normalAt(uv,p);
      if (feature.z>.0 && p.z<32.0) color*=contact(p,n);
      if (feature.y>.0) color+=feature.y*bounce(p,n,color);
      if (feature.x>.0) color=reflection(p,n,color);
    }
    if (feature.w>.0) color+=feature.w*scattering(p);
    if (cloudCount>0) color=demolitionDust(p,color);
    if (temporal.x>.0 && p.z<180.0) {
      vec3 prev=vec3(dot(oldRight,p),dot(oldUp,p),dot(oldFront,p))+eyeDelta;
      vec2 at=.5+.5*(prev.xy*oldZoom/max(.001,prev.z)+oldJitter);
      if (prev.z>.1 && !outside(at)) {
        vec4 old=texture2D(history,at);
        float oldZ=exp2(old.a*8.0)-1.0;
        float valid=1.0-smoothstep(.025,.075,abs(oldZ-prev.z)/max(1.0,prev.z));
        vec3 low=color, high=color;
        for(int i=0;i<4;i++) {
          vec2 offset=(i<2?vec2(pixel.x,.0):vec2(.0,pixel.y))*(mod(float(i),2.0)*2.0-1.0);
          vec3 c=texture2D(frame,uv+offset).rgb;
          low=min(low,c); high=max(high,c);
        }
        vec3 past=clamp(old.rgb,low-.012,high+.012);
        float reactive=1.0-smoothstep(.12,.48,length(old.rgb-color));
        color=mix(color,past,valid*reactive*min(.87,temporal.x*.81));
      }
    }
    gl_FragColor=vec4(color,clamp(log2(1.0+p.z)/8.0,0.0,1.0));
  }
`;

const FILM_FRAGMENT = `
  precision highp float;
  varying vec2 screen;
  uniform sampler2D image, film, meter;
  uniform vec4 lens;
  uniform vec2 pixel;
  uniform float focal, stock;
  vec3 grade(vec3 rgb) {
    vec3 xyz=clamp(rgb,0.0,1.0)*15.0;
    vec2 uv=(xyz.xy+.5+vec2(floor(xyz.z)*16.0,.0))/vec2(256.0,16.0);
    return mix(texture2D(film,uv).rgb,texture2D(film,uv+vec2(.0625,0.0)).rgb,fract(xyz.z));
  }
  void main() {
    vec2 uv=screen*.5+.5;
    vec4 center=texture2D(image,uv);
    vec3 rgb=center.rgb;
    if (lens.x>.0) {
      float z=exp2(center.a*8.0)-1.0;
      float coc=lens.x*min(8.0,abs(1.0-focal/max(z,.1))*6.0);
      if (coc>.45) {
        float sum=1.0;
        vec2 dir=vec2(.94,.342);
        for(int i=0;i<12;i++) {
          vec4 tap=texture2D(image,uv+dir*pixel*coc*sqrt((float(i)+1.0)/12.0));
          float weight=smoothstep(center.a-.065,center.a-.012,tap.a);
          rgb+=tap.rgb*weight;
          sum+=weight;
          dir=mat2(-.737,.675,-.675,-.737)*dir;
        }
        rgb/=sum;
      }
    }
    if (lens.y>.0) {
      vec2 off=screen*pixel*dot(screen,screen)*lens.y*1.35;
      rgb.rb+=.52*vec2(texture2D(image,uv+off).r-center.r,texture2D(image,uv-off).b-center.b);
    }
    float exposure=exp2((texture2D(meter,vec2(.5)).r-.5)*lens.z*1.6);
    rgb=rgb*exposure/(1.0+max(.0,exposure-1.0)*rgb);
    if (lens.w>.0) rgb=mix(rgb,grade(rgb),lens.w);
    if (stock>.5) {
      float luminance=dot(rgb,vec3(.2126,.7152,.0722));
      vec3 silver=vec3(luminance)*vec3(.92,.99,1.06);
      vec3 copper=mix(vec3(.016,.052,.086),vec3(1.,.79,.49),luminance);
      rgb=stock>1.5 ? silver : mix(rgb,copper,.38);
      rgb=clamp((rgb-.44)*1.13+.44,0.,1.)*(1.-.085*dot(screen,screen));
    }
    gl_FragColor=vec4(rgb,1.0);
  }
`;

function cameraJitter(index,width,height) {
  function radical(value,base) {
    let fraction=0, scale=1;
    while (value>0) {
      scale/=base;
      fraction+=scale*(value%base);
      value=Math.floor(value/base);
    }
    return fraction;
  }
  const i=index%8+1;
  return [(2*radical(i,2)-1)/width,(2*radical(i,3)-1)/height];
}

class GraphicsPipeline {
  constructor(renderer) {
    this.r=renderer;
    this.gl=renderer.gl;
    this.status="off";
    this.configure("low");
  }

  configure(level,overrides,focus=12) {
    const settings=graphicsSettings(level);
    for (const key of GRAPHICS_KEYS) {
      const value=overrides?.[key];
      if (Number.isFinite(value)) settings[key]=clamp(value,0,1.5);
    }
    if (this.level!==level || GRAPHICS_KEYS.some(key=>settings[key]!==this.settings?.[key])) this.reset();
    this.level=level;
    this.settings=settings;
    this.focus=clamp(focus,1,100);
    this.enabled=Object.values(settings).some(value=>value>0);
    if (!this.enabled && this.targets) this.release();
  }

  reset() {
    this.previous=null;
    this.index=0;
    this.shift=[0,0];
  }

  release() {
    if (this.targets) for (const target of this.targets) this.r.deleteRenderTarget(target);
    this.targets=null;
    this.reset();
  }

  initialize() {
    const gl=this.gl;
    const compile=(fragment,names)=>gpuProgram(gl,SCREEN_VERTEX,fragment,["corner"],names,"highp");
    this.meter=compile(METER_FRAGMENT,["hdr","previous","rate"]);
    this.resolve=compile(LIGHT_RESOLVE_FRAGMENT,["frame","zBuffer","history","pixel","zoom","clip","jitter",
      "oldJitter","oldZoom","eyeDelta","oldRight","oldUp","oldFront","sunDir","vertical","feature","temporal",
      "sources[0]","tints[0]","lampAxis","dustCloud[0]","dustLight","cloudCount"]);
    this.film=compile(FILM_FRAGMENT,["image","film","meter","pixel","lens","focal","stock"]);
    this.table=gl.createTexture();
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D,this.table);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,256,16,0,gl.RGBA,gl.UNSIGNED_BYTE,filmTable());
    for (const option of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,option,gl.LINEAR);
    for (const option of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,option,gl.CLAMP_TO_EDGE);
  }

  begin(scene,time) {
    this.active=false;
    this.shift=[0,0];
    if (!this.enabled || !scene || this.failed) return;
    const r=this.r, gl=this.gl;
    if (r.fragmentPrecision!=="highp") {
      this.status="unsupported";
      return;
    }
    try {
      if (!this.table) this.initialize();
      if (this.targets?.[0].width!==scene.width || this.targets?.[0].height!==scene.height) {
        this.release();
        this.targets=[];
        for (let i=0;i<5;i++) {
          const target=r.createRenderTarget(i<3?scene.width:1,i<3?scene.height:1,gl.LINEAR,false);
          if (!target) throw new Error("Graphics buffer allocation failed");
          this.targets.push(target);
        }
      }
      const old=this.previous;
      if (old && (old.mission!==r.mission || time<old.time || time-old.time>.25 ||
          dot(old.front,r.front)<.93 || Math.hypot(...sub(old.eye,r.eye))>3)) this.reset();
      this.depth=Boolean(scene.sampledDepth);
      if (this.settings.taa && this.depth) this.shift=cameraJitter(this.index,scene.width,scene.height);
      this.time=time;
      this.active=true;
      this.status=this.depth?"ready":"color-only";
    } catch (error) {
      this.release();
      this.failed=true;
      this.status="unsupported";
      console.warn("Graphics pipeline unavailable",error);
    } finally {
      gl.bindFramebuffer(gl.FRAMEBUFFER,null);
      gl.activeTexture(gl.TEXTURE0);
    }
  }

  finish(scene) {
    const r=this.r, gl=this.gl, s=this.settings, old=this.previous;
    const [frame,a,b,ma,mb]=this.targets;
    const odd=this.index%2, target=odd?a:b, meter=odd?ma:mb;
    const view=v=>[dot(v,r.right),dot(v,r.up),dot(v,r.front)];
    const point=v=>view(sub(v,r.eye));
    const pass=(program,output,textures)=>{
      gl.bindFramebuffer(gl.FRAMEBUFFER,output?.fb ?? null);
      gl.viewport(0,0,output?.width ?? scene.width,output?.height ?? scene.height);
      gl.useProgram(program.program);
      const u=program.uniforms;
      let i=0;
      for (const [name,texture] of Object.entries(textures)) {
        gl.activeTexture(gl.TEXTURE0+i);
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.uniform1i(u[name],i++);
      }
      if (u.pixel) gl.uniform2f(u.pixel,1/scene.width,1/scene.height);
      return u;
    };
    const now=performance.now();
    const meterUniforms=pass(this.meter,meter,{hdr:scene.texture,previous:(odd?mb:ma).texture});
    gl.uniform1f(meterUniforms.rate,old?1-Math.exp(-Math.min(.15,(now-old.now)/1000)*3):1);
    r.drawScreen(this.meter);
    const u=pass(this.resolve,target,{frame:frame.texture,zBuffer:scene.sampledDepth ?? scene.texture,history:(odd?b:a).texture});
    gl.uniform2fv(u.zoom,r.zoom);
    const near=r.depthNear();
    gl.uniform2f(u.clip,near,1+near*.001875/r.quality.viewDistanceScale);
    gl.uniform2fv(u.jitter,this.shift);
    gl.uniform2fv(u.oldJitter,old?.shift ?? this.shift);
    gl.uniform2fv(u.oldZoom,old?.zoom ?? r.zoom);
    const prior=old ?? r;
    const delta=sub(r.eye,prior.eye);
    const axes=[prior.right,prior.up,prior.front];
    gl.uniform3fv(u.eyeDelta,axes.map(axis=>dot(axis,delta)));
    gl.uniform3fv(u.oldRight,view(prior.right));
    gl.uniform3fv(u.oldUp,view(prior.up));
    gl.uniform3fv(u.oldFront,view(prior.front));
    gl.uniform3fv(u.sunDir,view(r.sun));
    gl.uniform3fv(u.vertical,view([0,1,0]));
    gl.uniform4fv(u.feature,this.depth?[s.ssr,s.ssgi,s.contact,s.volume]:[0,0,0,0]);
    const wet=r.battlefield?.wet ?? r.mission.weather?.wetness ?? 0;
    gl.uniform2f(u.temporal,old && this.depth?s.taa:0,wet);
    const sources=[], tints=[];
    for (let i=0;i<3;i++) {
      const flash=i<2 && r.cinema.lights[4*i+3]>0;
      const pos=flash?r.cinema.lights.slice(4*i,4*i+3):r.lightPoints.slice(3*i,3*i+3);
      sources.push(...point(pos));
      const tint=flash?r.cinema.colors.slice(3*i,3*i+3):r.lightColors.slice(3*i,3*i+3);
      tints.push(...colorScale(tint,flash?r.cinema.lights[4*i+3]*.26:.78));
    }
    gl.uniform3fv(u["sources[0]"],sources.concat(point(r.headlamp)));
    gl.uniform3fv(u["tints[0]"],tints.concat(colorScale([2.4,2.1,1.64],r.headlampStrength)));
    gl.uniform3fv(u.lampAxis,view(r.lampDir));
    const clouds = r.battlefield?.destruction?.clouds;
    gl.uniform1i(u.cloudCount,this.depth && clouds ? clouds.length : 0);
    if (clouds?.length && this.depth) {
      gl.uniform4fv(u["dustCloud[0]"],clouds.flatMap(c=>[...point(c.pos),
        c.size*(.49+Math.sqrt(c.age)*1.32)*Math.min(1,(6-c.age)/3)]));
      const flash = Math.min(1,r.cinema.lights[3]*.053);
      gl.uniform3fv(u.dustLight,[.68,.56,.45].map((v,i)=>v*(.25+.64*r.mission.sunlight[i])+flash*[.41,.2,.04][i]));
    }
    r.drawScreen(this.resolve);
    const film=pass(this.film,null,{image:target.texture,film:this.table,meter:meter.texture});
    gl.uniform4fv(film.lens,[this.depth?s.dof:0,s.chroma,s.exposure,s.grade]);
    gl.uniform1f(film.focal,this.focus);
    gl.uniform1f(film.stock,r.filmStock ?? 0);
    r.drawScreen(this.film);
    gl.activeTexture(gl.TEXTURE0);
    this.previous={now,time:this.time,mission:r.mission,eye:[...r.eye],right:[...r.right],up:[...r.up],
      front:[...r.front],zoom:[...r.zoom],shift:this.shift};
    this.index++;
  }
}
