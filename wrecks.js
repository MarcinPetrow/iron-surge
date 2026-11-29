"use strict";

const WRECK_SMOKE = [.22,.20,.205];
const WRECK_TRIANGLE = VERTEX_SIZE*3;

function wreckAxes([pitch,yaw,roll]) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  return [
    [cy*cr+sy*sp*sr, -cy*sr+sy*sp*cr, sy*cp],
    [cp*sr, cp*cr, -sp],
    [-sy*cr+cy*sp*sr, sy*sr+cy*sp*cr, cy*cp]
  ];
}

function poseWreck(part, verticalOffset) {
  const {vertices,pose,axes} = part;
  for (let i=0;i<vertices.length;i+=VERTEX_SIZE) {
    const x = vertices[i], y = vertices[i+1], z = vertices[i+2];
    const nx = vertices[i+6], ny = vertices[i+7], nz = vertices[i+8];
    for (let j=0;j<3;j++) {
      const [a,b,c] = axes[j];
      pose[i+j] = a*x+b*y+c*z;
      pose[i+6+j] = a*nx+b*ny+c*nz;
    }
    pose[i] += part.x;
    pose[i+1] += verticalOffset;
    pose[i+2] += part.z;
  }
}

function clipWreck(mesh,vertices,surface,scratch) {
  const distances = new Float32Array(3);
  for (let i=0;i<vertices.length;i+=WRECK_TRIANGLE) {
    let count = 0;
    for (let j=0;j<3;j++) {
      const k = i+j*VERTEX_SIZE;
      distances[j] = vertices[k+1]-surface.heightAt(vertices[k],vertices[k+2])-.012;
      if (distances[j] >= 0) count++;
    }
    if (count === 0) continue;
    if (count === 3) {
      mesh.append(vertices.subarray(i,i+WRECK_TRIANGLE));
      continue;
    }
    let size = 0;
    for (let j=0;j<3;j++) {
      const next = (j+1)%3;
      const a = i+j*VERTEX_SIZE, b = i+next*VERTEX_SIZE;
      if (distances[j] >= 0) {
        scratch.set(vertices.subarray(a,a+VERTEX_SIZE),size);
        size += VERTEX_SIZE;
      }
      if ((distances[j] >= 0) !== (distances[next] >= 0)) {
        const t = distances[j]/(distances[j]-distances[next]);
        for (let k=0;k<VERTEX_SIZE;k++) scratch[size+k] = lerp(vertices[a+k],vertices[b+k],t);
        size += VERTEX_SIZE;
      }
    }
    mesh.append(scratch.subarray(0,WRECK_TRIANGLE));
    if (size === VERTEX_SIZE*4) {
      mesh.append(scratch.subarray(0,VERTEX_SIZE));
      mesh.append(scratch.subarray(2*VERTEX_SIZE,size));
    }
  }
}

// Each cut crosses one convex piece of armor. Close both openings with the fracture surface.
function fractureArmor(vertices,center,normal) {
  const halves = [new Mesh(),new Mesh()], seam = [];
  const position = vertex => vertex.subarray(0,3);
  for (let i=0;i<vertices.length;i+=WRECK_TRIANGLE) {
    const points = [0,1,2].map(j => vertices.subarray(i+j*VERTEX_SIZE,i+(j+1)*VERTEX_SIZE));
    const distances = points.map(point => dot(sub(position(point),center),normal));
    const sides = [[],[]];
    for (let j=0;j<3;j++) {
      const next = (j+1)%3;
      if (distances[j] >= 0) sides[1].push(points[j]);
      if (distances[j] <= 0) sides[0].push(points[j]);
      if (distances[j]*distances[next] >= 0) continue;
      const t = distances[j]/(distances[j]-distances[next]);
      const point = points[j].map((value,k) => lerp(value,points[next][k],t));
      sides[0].push(point);
      sides[1].push(point);
      seam.push(position(point));
    }
    sides.forEach((points,side) => {
      for (let j=1;j<points.length-1;j++) {
        for (const vertex of [points[0],points[j],points[j+1]]) halves[side].append(vertex);
      }
    });
  }
  const ring = [];
  for (const point of seam) {
    if (!ring.some(other => Math.hypot(...sub(point,other)) < .0002)) ring.push(point);
  }
  if (ring.length < 3) return [vertices];
  const middle = [0,1,2].map(i => ring.reduce((sum,point) => sum+point[i],0)/ring.length);
  const u = normalized(cross(normal,[0,1,0])), v = cross(normal,u);
  const bearing = point => {
    const offset = sub(point,middle);
    return Math.atan2(dot(offset,v),dot(offset,u));
  };
  ring.sort((a,b) => bearing(a)-bearing(b));
  const exposed = [.43,.32,.27];
  for (let i=0;i<ring.length;i++) {
    const a = ring[i], b = ring[(i+1)%ring.length];
    halves[0].triangle(middle,a,b,exposed,MATERIAL.metal);
    halves[1].triangle(middle,b,a,exposed,MATERIAL.metal);
  }
  return halves.map(mesh => mesh.vertices);
}

class Wreckage {
  constructor(random = Math.random) {
    this.parts = [];
    this.random = random;
    this.scratch = new Float32Array(4*VERTEX_SIZE);
  }

  range(min,max) {
    return lerp(min,max,this.random());
  }

  burst(unit,time) {
    const tank = new Mesh();
    const sections = {ranges:[],random:this.random};
    drawTank(tank,unit,time,false,1,sections);
    const blast = [unit.x+this.range(-.92,.92),unit.z+this.range(-.99,.99)];
    const bias = this.range(0,TAU);
    const strength = this.range(.79,1.24);
    const drift = (unit.lastSpeed ?? 0)*.26;
    const driftX = Math.sin(unit.angle)*drift, driftZ = Math.cos(unit.angle)*drift;
    const scatter = vertices => this.launch(vertices,blast,bias,strength,driftX,driftZ);
    for (const {start,end,fracture} of sections.ranges) {
      const vertices = tank.vertices.slice(start,end);
      if (fracture) {
        const halves = this.splitArmor(vertices);
        if (halves.length === 2 && this.random() < .72) {
          const side = Math.floor(this.random()*2);
          for (const piece of this.splitArmor(halves[side])) scatter(piece);
          scatter(halves[1-side]);
        } else {
          for (const piece of halves) scatter(piece);
        }
      } else {
        scatter(vertices);
      }
    }
    const count = 4+Math.floor(this.random()*6);
    const height = tankRideHeight(unit,time);
    for (let i=0;i<count;i++) scatter(this.armorShard(unit,height));
  }

  burstScenery(prop) {
    const pieces = prop.parts.map(({start,end,closed}) => {
      const vertices = prop.vertices.subarray(start,end);
      const {min,max} = chunkBounds([vertices]);
      const size = Math.hypot(...sub(max,min));
      return {vertices,size,closed,rank:size*this.range(.57,1.27)};
    }).sort((a,b) => b.rank-a.rank);
    const blast = [prop.x+this.range(-.9,.9),prop.z+this.range(-.9,.9)];
    const bias = this.range(0,TAU);
    for (const [i,piece] of pieces.slice(0,12).entries()) {
      const vertices = piece.vertices.slice();
      const chunks = i < 3 && piece.closed && piece.size > 1.6 ? this.splitArmor(vertices) : [vertices];
      for (const chunk of chunks) this.launch(chunk,blast,bias,.81,0,0);
    }
  }

  splitArmor(vertices) {
    const {center} = chunkBounds([vertices]);
    const angle = this.range(0,TAU);
    const normal = normalized([Math.sin(angle),this.range(-.34,.34),Math.cos(angle)]);
    const offset = this.range(-.16,.16);
    return fractureArmor(vertices,center.map((v,i) => v+normal[i]*offset),normal);
  }

  armorShard(unit,height) {
    const mesh = new Mesh();
    const x = unit.x+this.range(-1.08,1.08);
    const y = height+this.range(.43,1.63);
    const z = unit.z+this.range(-1.42,1.42);
    const width = this.range(.18,.57), length = width*this.range(.72,1.52);
    const angle = this.range(0,TAU);
    const cos = Math.cos(angle), sin = Math.sin(angle);
    const point = (u,v,w) => [x+cos*u+sin*w,y+v,z-sin*u+cos*w];
    const a = point(-width*.65,0,-length*.4);
    const b = point(width*.48,this.range(-.08,.12),-length*.53);
    const c = point(width*this.range(-.30,.6),this.range(.06,.19),length*.52);
    const d = point(0,-this.range(.06,.15),length*.07);
    const color = colorScale(unit.profile?.paint ?? [.37,.29,.30],this.range(.83,1.37));
    mesh.triangle(a,c,b,color,MATERIAL.armor);
    for (const [from,to] of [[a,b],[b,c],[c,a]]) {
      mesh.triangle(from,to,d,colorScale(color,this.range(.62,.92)),MATERIAL.metal);
    }
    return mesh.vertices;
  }

  launch(vertices,blast,bias,strength,driftX,driftZ) {
    const {center,max} = chunkBounds([vertices]);
    const radius = Math.hypot(...sub(max,center));
    const char = this.range(.54,.78);
    for (let i=0;i<vertices.length;i+=VERTEX_SIZE) {
      for (let k=0;k<3;k++) vertices[i+k] -= center[k];
      const glow = vertices[i+9] === MATERIAL.glow;
      if (glow) vertices[i+9] = MATERIAL.metal;
      const shade = glow ? .33 : char+.13*clamp(vertices[i+1]/radius+.5,0,1);
      for (let k=3;k<6;k++) vertices[i+k] *= shade;
    }
    const dx = center[0]-blast[0], dz = center[2]-blast[1];
    const lightness = clamp(1-radius*.52,.20,1);
    const heading = Math.atan2(dx,dz)+this.range(-1.13,1.13);
    const power = this.range(3.1,11.6)*strength*(.72+.45*lightness);
    const sideForce = this.range(.5,3.3)*strength;
    const speed = 3.1+lightness*7.7;
    this.parts.push({
      x:center[0],y:center[1],z:center[2],vertices,radius,pose:vertices.slice(),
      vx:Math.sin(heading)*power+Math.sin(bias)*sideForce+driftX,
      vy:this.range(3.1,8.8)*(.75+lightness*.32)*strength,
      vz:Math.cos(heading)*power+Math.cos(bias)*sideForce+driftZ,
      rotation:[0,0,0],axes:wreckAxes([0,0,0]),
      spin:[this.range(-speed,speed),this.range(-speed,speed),this.range(-speed,speed)],
      bounces:0,maxBounces:lightness > .7 && this.random() < .45 ? 3 : 2,
      rebound:this.range(.22,.42),rest:0,hold:this.range(3.9,6.6),sinkTime:this.range(1.45,2.6),sink:0,
      smokeIn:this.range(0,.28),smokeRate:this.range(.74,1.25)*(1+lightness*.72),settled:false
    });
  }

  // Find the lowest point of the rotated fragment against the local terrain slope.
  groundRest(part,surface,floor) {
    const normal = surface.normalAt(part.x,part.z);
    const vertices = part.vertices, axes = part.axes;
    const plane = axes[0].map((_,i) => normal[0]*axes[0][i]+normal[1]*axes[1][i]+normal[2]*axes[2][i]);
    let low = Infinity;
    for (let i=0;i<vertices.length;i+=VERTEX_SIZE) {
      const projection = vertices[i]*plane[0]+vertices[i+1]*plane[1]+vertices[i+2]*plane[2];
      low = Math.min(low,projection);
    }
    return floor-low/Math.max(.35,normal[1]);
  }

  update(dt,surface,particles) {
    let count = 0;
    for (const part of this.parts) {
      if (part.settled) {
        if (part.landing) {
          const {rotation,turn} = part.landing;
          const elapsed = part.landing.elapsed = Math.min(.34,part.landing.elapsed+dt);
          const eased = 1-(1-elapsed/.34)**2;
          part.axes = wreckAxes(rotation.map((angle,i) => angle+turn[i]*eased));
          this.fitGround(part,surface);
          if (elapsed === .34) part.landing = null;
        } else {
          part.rest += dt;
        }
        part.sink = clamp((part.rest-part.hold)/part.sinkTime,0,1);
        if (part.sink === 1) continue;
        const progress = part.sink;
        part.y = part.restY-part.sinkDepth*progress*(.55+.45*progress);
      } else {
        this.movePart(part,dt,surface,particles);
      }
      part.smokeIn -= dt;
      if (part.smokeIn <= 0 && part.sink < .83) {
        this.smoke(part,particles,surface);
        part.smokeIn = part.smokeRate*(part.settled ? this.range(.24,.51) : this.range(.16,.31));
      }
      this.parts[count++] = part;
    }
    this.parts.length = count;
  }

  movePart(part,dt,surface,particles) {
    const drag = Math.exp(-dt*.34);
    part.vx *= drag;
    part.vz *= drag;
    part.vy -= 18.4*dt;
    part.x += part.vx*dt;
    part.y += part.vy*dt;
    part.z += part.vz*dt;
    for (let i=0;i<3;i++) part.rotation[i] += part.spin[i]*dt;
    part.axes = wreckAxes(part.rotation);
    const floor = surface.heightAt(part.x,part.z);
    if (part.y-floor > part.radius*2.2 || part.vy > 0) return;
    const ground = this.groundRest(part,surface,floor);
    if (part.y > ground) return;

    part.y = ground;
    const material = particles.surface(part.x,part.z);
    const contact = [part.x,floor+.055,part.z];
    if (part.bounces === 0 && part.radius > .37) {
      if (material === "water") particles.splash(contact,[0,1,0],9,.73);
      else if (material === "lava") particles.spray("ember",contact,[0,1,0],8,7,FX_HEAT);
      else particles.add("dust",contact,[part.vx*.07,.74,part.vz*.07],.43,.9,
        colorScale(particles.mission.ground,1.34),.68);
    }
    if (material !== "water" && material !== "lava" && part.bounces < part.maxBounces && part.vy < -2.5) {
      part.vy *= -part.rebound;
      part.vx *= .51;
      part.vz *= .51;
      part.spin = part.spin.map(v => v*.55);
      part.bounces++;
    } else {
      this.settle(part,surface);
    }
  }

  settle(part,surface) {
    part.settled = true;
    const [pitch,,roll] = part.rotation;
    const upsideDown = part.axes[1][1] < -.43;
    part.landing = {elapsed:0,rotation:part.rotation,turn:[angleDelta(0,pitch),0,angleDelta(upsideDown ? Math.PI : 0,roll)]};
    this.fitGround(part,surface);
  }

  fitGround(part,surface) {
    poseWreck(part,0);
    const {pose} = part;
    let lowest = Infinity, highest = -Infinity;
    for (let i=0;i<pose.length;i+=VERTEX_SIZE) {
      const clearance = surface.heightAt(pose[i],pose[i+2])-pose[i+1];
      lowest = Math.min(lowest,clearance);
      highest = Math.max(highest,clearance);
    }
    part.y = part.restY = highest;
    part.sinkDepth = highest-lowest+.24;
  }

  smoke(part,particles,surface) {
    const floor = surface.heightAt(part.x,part.z);
    const heat = 1-part.sink;
    const y = Math.max(floor+.09,part.y+part.radius*.22);
    const lift = part.settled ? .96 : .57;
    const vx = .27+(part.settled ? 0 : part.vx*.13);
    const vz = -.14+(part.settled ? 0 : part.vz*.13);
    const size = Math.min(1,part.radius);
    particles.add("smoke",[part.x,y,part.z],[vx,lift,vz],.16+size*.29,
      this.range(.63,1.25)+size*.24,WRECK_SMOKE,(.34+size*.36)*heat);
  }

  draw(mesh,surface,player) {
    for (const part of this.parts) {
      if (!near(part,player,145)) continue;
      if (part.settled) {
        if (part.sink === 0 && part.restingMesh) {
          mesh.append(part.restingMesh);
          continue;
        }
        const {pose} = part;
        for (let i=1;i<pose.length;i+=VERTEX_SIZE) pose[i] += part.y;
        if (part.sink === 0 && !part.landing) {
          const resting = new Mesh();
          clipWreck(resting,pose,surface,this.scratch);
          part.restingMesh = resting.vertices.slice();
          mesh.append(part.restingMesh);
        } else {
          clipWreck(mesh,pose,surface,this.scratch);
        }
        for (let i=1;i<pose.length;i+=VERTEX_SIZE) pose[i] -= part.y;
      } else {
        poseWreck(part,part.y);
        mesh.append(part.pose);
      }
    }
  }
}
