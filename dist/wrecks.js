"use strict";

const WRECK_SMOKE = [.22,.20,.205];
const WRECK_TRIANGLE = VERTEX_SIZE*3;

const WRECK_STEP = 1/120;
const CONTACT_MARGIN = .028;

function bodyAxes([x,y,z,w]) {
  return [
    [1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],
    [2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],
    [2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]
  ];
}

function spinBody(body,dt) {
  const [x,y,z,w] = body.orientation;
  const [a,b,c] = body.spin;
  const half = dt*.5;
  const q = [x+half*(a*w+b*z-c*y),y+half*(b*w+c*x-a*z),z+half*(c*w+a*y-b*x),
    w-half*(a*x+b*y+c*z)];
  const magnitude = Math.hypot(...q);
  body.orientation = q.map(value => value/magnitude);
  body.axes = bodyAxes(body.orientation);
}

function addScaled(vector,other,factor) {
  for (let i=0;i<3;i++) vector[i] += other[i]*factor;
}

function supportHull(vertices) {
  const points = [];
  for (let x=-1;x<=1;x++) for (let y=-1;y<=1;y++) for (let z=-1;z<=1;z++) {
    if (!x && !y && !z) continue;
    let best = -Infinity, nearest;
    for (let i=0;i<vertices.length;i+=VERTEX_SIZE) {
      const distance = x*vertices[i]+y*vertices[i+1]+z*vertices[i+2];
      if (distance > best) {
        nearest = i;
        best = distance;
      }
    }
    const point = Array.from(vertices.subarray(nearest,nearest+3));
    if (!points.some(other => Math.hypot(...sub(other,point)) < .012)) points.push(point);
  }
  return points;
}

function inverseMoment(body,vector) {
  const {axes,inertia} = body;
  const local = inertia.map((weight,i) => weight*(axes[0][i]*vector[0]+axes[1][i]*vector[1]+axes[2][i]*vector[2]));
  return axes.map(axis => dot(axis,local));
}

function applyWreckImpulse(body,offset,impulse) {
  addScaled(body.velocity,impulse,body.inverseMass);
  addScaled(body.spin,inverseMoment(body,cross(offset,impulse)),1);
}

function contactVelocity(body,offset) {
  return cross(body.spin,offset).map((v,i) => v+body.velocity[i]);
}

function contactMass(body,offset,axis) {
  const angular = inverseMoment(body,cross(offset,axis));
  return body.inverseMass+dot(cross(angular,offset),axis);
}

function solveWreckContact(body,{offset,normal},restitution,friction) {
  let velocity = contactVelocity(body,offset);
  const approach = dot(velocity,normal);
  if (approach >= 0) return;
  const bounce = approach < -2.2 ? restitution : 0;
  const impact = -(1+bounce)*approach/contactMass(body,offset,normal);
  applyWreckImpulse(body,offset,colorScale(normal,impact));
  velocity = contactVelocity(body,offset);
  addScaled(velocity,normal,-dot(velocity,normal));
  const speed = Math.hypot(...velocity);
  if (speed < .001) return;
  const tangent = colorScale(velocity,1/speed);
  const drag = Math.min(impact*friction,speed/contactMass(body,offset,tangent));
  applyWreckImpulse(body,offset,colorScale(tangent,-drag));
}

function sceneryContact(point,offset,solids) {
  let found = null;
  for (const {min,max,prop} of solids) {
    if (prop && prop.hp <= 0 || point.some((value,i) => value <= min[i] || value >= max[i])) continue;
    let depth = Infinity, axis = 0, side = -1;
    for (let i=0;i<3;i++) {
      const lower = point[i]-min[i], upper = max[i]-point[i];
      if (Math.min(lower,upper) < depth) {
        depth = Math.min(lower,upper);
        axis = i;
        side = lower < upper ? -1 : 1;
      }
    }
    if (found && found.depth >= depth) continue;
    const normal = [0,0,0];
    normal[axis] = side;
    found = {offset,normal,depth,point};
  }
  return found;
}

function wreckContacts(body,surface,solids) {
  const contacts = [];
  for (const vertex of body.support) {
    const offset = body.axes.map(axis => dot(axis,vertex));
    const point = [body.x+offset[0],body.y+offset[1],body.z+offset[2]];
    const [x,y,z] = point;
    const height = surface.heightAt(x,z);
    const depth = height-y;
    if (depth >= -CONTACT_MARGIN) {
      const slope = surface.normalAt(x,z,.22);
      const normal = slope[1] > .28 ? slope : [0,1,0];
      contacts.push({offset,normal,depth:depth*normal[1],point:[x,height,z]});
    }
    if (solids) {
      const obstacle = sceneryContact(point,offset,nearbySolids(solids,x,z));
      if (obstacle) contacts.push(obstacle);
    }
  }
  contacts.sort((a,b) => b.depth-a.depth);
  const separate = Math.min(.30,body.radius*.34);
  const manifold = [];
  for (const contact of contacts) {
    if (!manifold.some(other => dot(contact.normal,other.normal)>.92 &&
      Math.hypot(...sub(contact.offset,other.offset)) < separate)) manifold.push(contact);
    if (manifold.length === 4) break;
  }
  return manifold;
}

function poseWreck(part, verticalOffset) {
  const {x:worldX,z:worldZ,vertices,pose,axes} = part;
  const [[ax,ay,az],[bx,by,bz],[cx,cy,cz]] = axes;
  const scorching = clamp((part.age-.07)/.37,0,1);
  for (let i=0;i<vertices.length;i+=VERTEX_SIZE) {
    const x = vertices[i], y = vertices[i+1], z = vertices[i+2];
    const nx = vertices[i+6], ny = vertices[i+7], nz = vertices[i+8];
    // Round the rotated position before applying translation, as in the stored pose.
    pose[i] = Math.fround(ax*x+ay*y+az*z)+worldX;
    pose[i+1] = Math.fround(bx*x+by*y+bz*z)+verticalOffset;
    pose[i+2] = Math.fround(cx*x+cy*y+cz*z)+worldZ;
    pose[i+6] = ax*nx+ay*ny+az*nz;
    pose[i+7] = bx*nx+by*ny+bz*nz;
    pose[i+8] = cx*nx+cy*ny+cz*nz;
    const emissive = vertices[i+9] === MATERIAL.glow;
    const exposed = vertices[i+9] === MATERIAL.fracture;
    const shade = 1-scorching*(emissive ? .81 : exposed ? .32 : .25);
    for (let c=3;c<6;c++) pose[i+c] = vertices[i+c]*shade;
    pose[i+9] = emissive && scorching >= .9 ? MATERIAL.metal : vertices[i+9];
  }
}

function clipWreck(mesh,vertices,surface,scratch) {
  const distances = new Float32Array(3);
  let firstVisible = 0;
  for (let i=0;i<vertices.length;i+=WRECK_TRIANGLE) {
    let count = 0;
    for (let j=0;j<3;j++) {
      const k = i+j*VERTEX_SIZE;
      distances[j] = vertices[k+1]-surface.heightAt(vertices[k],vertices[k+2])-.012;
      if (distances[j] >= 0) count++;
    }
    if (count === 3) continue;
    if (firstVisible<i) mesh.append(vertices.subarray(firstVisible,i));
    firstVisible = i+WRECK_TRIANGLE;
    if (count === 0) continue;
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
  if (firstVisible<vertices.length) mesh.append(vertices.subarray(firstVisible));
}

// Each cut crosses one convex piece of armor. Close both openings with the fracture surface.
function fractureArmor(vertices,center,normal) {
  const halves = [new Mesh(),new Mesh()], seam = [];
  let above = false, below = false;
  const position = vertex => vertex.subarray(0,3);
  for (let i=0;i<vertices.length;i+=WRECK_TRIANGLE) {
    const points = [0,1,2].map(j => vertices.subarray(i+j*VERTEX_SIZE,i+(j+1)*VERTEX_SIZE));
    const distances = points.map(point => dot(sub(position(point),center),normal));
    if (!above) above = distances.some(value => value>1e-8);
    if (!below) below = distances.some(value => value< -1e-8);
    const sides = [[],[]];
    for (let j=0;j<3;j++) {
      const next = (j+1)%3;
      if (distances[j] >= 0) sides[1].push(points[j]);
      if (distances[j] <= 0) sides[0].push(points[j]);
      if (Math.abs(distances[j]) < 1e-8) seam.push(position(points[j]));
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
  if (!above || !below) return [vertices];
  const ring = [];
  for (const point of seam) {
    if (!ring.some(other => Math.hypot(...sub(point,other)) < .0002)) ring.push(point);
  }
  if (ring.length < 3) return [vertices];
  const middle = [0,1,2].map(i => ring.reduce((sum,point) => sum+point[i],0)/ring.length);
  const u = normalized(cross(normal,Math.abs(normal[1])>.92 ? [1,0,0] : [0,1,0])), v = cross(normal,u);
  const bearing = point => {
    const offset = sub(point,middle);
    return Math.atan2(dot(offset,v),dot(offset,u));
  };
  ring.sort((a,b) => bearing(a)-bearing(b));
  const exposed = [.28,.25,.236], edge = [.47,.446,.413];
  const inset = ring.map(p => p.map((value,i) => lerp(value,middle[i],.083)));
  for (let i=0;i<ring.length;i++) {
    const j = (i+1)%ring.length;
    halves[0].triangle(middle,inset[i],inset[j],exposed,MATERIAL.fracture);
    halves[1].triangle(middle,inset[j],inset[i],exposed,MATERIAL.fracture);
    halves[0].quad(inset[i],ring[i],ring[j],inset[j],edge,MATERIAL.fracture);
    halves[1].quad(inset[j],ring[j],ring[i],inset[i],edge,MATERIAL.fracture);
  }
  return halves.map(mesh => mesh.vertices);
}

class Wreckage {
  constructor(random = Math.random) {
    this.parts = [];
    this.random = random;
    this.accumulator = 0;
    this.scratch = new Float32Array(4*VERTEX_SIZE);
  }

  range(min,max) {
    return lerp(min,max,this.random());
  }

  burst(unit,time,lod = 1,impact,surface) {
    const tank = new Mesh();
    const sections = {ranges:[],random:this.random,destroyed:true};
    drawTank(tank,unit,time,false,lod,sections,surface);
    const center = [unit.x,tankRideHeight(unit,time)+.73,unit.z];
    const blast = impact ? center.map((v,i) => v+clamp(impact[i]-v,-1.4,1.4)*.29) : center;
    const [fx,fz] = forward(unit.angle);
    const drift = unit.lastSpeed ?? 0;
    for (const {start,end,fracture,kind} of sections.ranges) {
      const release = vertices => {
        const turret = kind==="turret" || kind==="weapon";
        const kick = CINEMA.destruction;
        const body = this.launch(vertices,blast,1+kick*(fracture ? .34 : .10),[fx*drift,0,fz*drift]);
        if (!body || !kick) return;
        // Eject the upper assembly vertically. Plate fragments fan out sideways.
        if (turret) {
          body.velocity[1] += (4.7+3.4*(this.field?.physics?.force ?? 0))*kick;
          body.spin[1] += 4.2*kick;
          body.spin[0] += 1.8*kick;
        } else if (fracture) {
          body.velocity[0] += (body.x-center[0])*2.4*kick;
          body.velocity[2] += (body.z-center[2])*2.4*kick;
          body.spin[2] += Math.sign(body.x-center[0])*3*kick;
        }
      };
      const vertices = tank.vertices.slice(start,end);
      if (fracture) {
        const halves = this.splitArmor(vertices);
        if (halves.length === 2 && this.random() < .72) {
          const side = Math.floor(this.random()*2);
          for (const piece of this.splitArmor(halves[side])) release(piece);
          release(halves[1-side]);
        } else {
          for (const piece of halves) release(piece);
        }
      } else {
        release(vertices);
      }
    }
  }

  burstScenery(prop) {
    const pieces = prop.parts.map(({start,end,closed}) => {
      const vertices = prop.vertices.subarray(start,end);
      const {min,max} = chunkBounds([vertices]);
      return {vertices,size:Math.hypot(...sub(max,min)),closed,aboveGround:max[1] > prop.groundY+.19};
    }).filter(piece => piece.aboveGround).sort((a,b) => b.size-a.size);
    const blast = [prop.x,prop.groundY+Math.min(2,prop.height*.36),prop.z];
    for (const [i,piece] of pieces.entries()) {
      const vertices = piece.vertices.slice();
      const chunks = i < 3 && piece.closed && piece.size > 1.6 ? this.splitArmor(vertices) : [vertices];
      for (const chunk of chunks) this.launch(chunk,blast,.80,[0,0,0]);
    }
  }

  splitArmor(vertices) {
    const {center} = chunkBounds([vertices]);
    const angle = this.range(0,TAU);
    const normal = normalized([Math.sin(angle),this.range(-.34,.34),Math.cos(angle)]);
    const offset = this.range(-.16,.16);
    return fractureArmor(vertices,center.map((v,i) => v+normal[i]*offset),normal);
  }

  launch(vertices,blast,strength,momentum) {
    const {center,min,max} = chunkBounds([vertices]);
    const size = sub(max,min);
    const radius = Math.hypot(...size)*.5;
    const dimensions = size.map(v => Math.max(.10,v));
    const mass = Math.max(.10,dimensions.reduce((product,v) => product*v,1)*2.1);
    for (let i=0;i<vertices.length;i+=VERTEX_SIZE) {
      for (let j=0;j<3;j++) vertices[i+j] -= center[j];
    }
    const inertia = dimensions.map((_,i) => 12/(mass*(dimensions[(i+1)%3]**2+dimensions[(i+2)%3]**2)));
    const body = {
      x:center[0],y:center[1],z:center[2],vertices,radius,pose:vertices.slice(),
      support:supportHull(vertices),inverseMass:1/mass,inertia,velocity:[...momentum],spin:[0,0,0],
      orientation:[0,0,0,1],axes:bodyAxes([0,0,0,1]),age:0,quiet:0,rest:0,
      delay:this.range(0,.036),hold:this.range(4.2,6.4),sinkTime:this.range(1.7,2.4),sink:0,
      smokeIn:this.range(.17,.45),smokeRate:this.range(.83,1.15),touched:false,settled:false
    };
    const outward = sub(center,blast);
    outward[1] = Math.max(.17,outward[1]*.39+.58);
    const heft = 1/(1+Math.sqrt(mass)*.30);
    const speed = (4.8+this.range(0,1.7))*strength*heft;
    const direction = normalized(outward);
    addScaled(body.velocity,direction,speed);
    body.velocity[1] += (2.8+heft*1.85)*strength;
    const offset = body.support.reduce((closest,point) =>
      dot(point,direction) < dot(closest,direction) ? point : closest,body.support[0]);
    const force = colorScale(cross(offset,direction),mass*speed*.25);
    body.spin = inverseMoment(body,force);
    const angular = Math.hypot(...body.spin);
    if (angular > 5.4) body.spin = colorScale(body.spin,5.4/angular);
    if (this.field && this.parts.length>=112) {
      const oldest = this.parts.findIndex(p => p.settled);
      this.parts.splice(Math.max(0,oldest),1);
    }
    this.parts.push(body);
    return body;
  }

  update(dt,surface,particles,solids) {
    if (!this.parts.length) {
      this.accumulator = 0;
      return;
    }
    this.accumulator += Math.min(dt,.05);
    while (this.accumulator+1e-9 >= WRECK_STEP) {
      for (const part of this.parts) {
        if (!part.settled) this.movePart(part,WRECK_STEP,surface,particles,solids);
      }
      this.accumulator -= WRECK_STEP;
    }
    let count = 0;
    for (const part of this.parts) {
      if (part.settled) {
        part.rest += dt;
        part.sink = this.field ? 0 : clamp((part.rest-part.hold)/part.sinkTime,0,1);
        if (part.sink === 1) continue;
        const amount = part.sink;
        part.y = part.restY-part.sinkDepth*amount*(.55+.45*amount);
      }
      part.smokeIn -= dt;
      if (part.smokeIn <= 0 && part.sink < .78 && part.rest<9) {
        this.smoke(part,particles,surface);
        part.smokeIn = part.smokeRate*(part.settled ? this.range(.46,.71) : this.range(.29,.46));
      }
      this.parts[count++] = part;
    }
    this.parts.length = count;
  }

  movePart(part,dt,surface,particles,solids) {
    part.age += dt;
    if (part.age < part.delay) return;
    const {velocity,spin} = part;
    const drag = Math.exp(-dt*.22), angularDrag = Math.exp(-dt*.45);
    for (let i=0;i<3;i++) {
      velocity[i] *= drag;
      spin[i] *= angularDrag;
    }
    velocity[1] -= 18.4*dt;
    part.x += velocity[0]*dt;
    part.y += velocity[1]*dt;
    part.z += velocity[2]*dt;
    spinBody(part,dt);
    const contacts = wreckContacts(part,surface,solids);
    if (!contacts.length) {
      part.quiet = 0;
      return;
    }
    const liquid = particles.surface(part.x,part.z);
    const wet = liquid === "water" || liquid === "lava";
    if (!part.touched && part.radius > .31) {
      const hit = contacts[0].point;
      if (liquid === "water") particles.splash(hit,[0,1,0],9,.64);
      else if (liquid === "lava") particles.spray("ember",hit,[0,1,0],8,6,FX_HEAT);
      else if (Math.hypot(...velocity) > 1.4) particles.add("dust",hit,[velocity[0]*.09,.63,velocity[2]*.09],
        .25+part.radius*.19,.9,colorScale(particles.mission.ground,1.34),.66);
      part.touched = true;
    }
    const restitution = wet ? .025 : .19;
    const friction = wet ? .88 : .74;
    for (let i=0;i<4;i++) {
      for (const contact of contacts) solveWreckContact(part,contact,i===0 ? restitution : 0,friction);
    }
    const deepest = contacts[0];
    const correction = clamp((deepest.depth-.017)*.68,0,.085);
    part.x += deepest.normal[0]*correction;
    part.y += deepest.normal[1]*correction;
    part.z += deepest.normal[2]*correction;

    if (!contacts.some(contact => contact.normal[1] > .35)) {
      part.quiet = 0;
      return;
    }
    const linearDamping = Math.exp(-dt*(wet ? 12 : 3.2));
    const spinDamping = Math.exp(-dt*(wet ? 13 : 5.2));
    for (let i=0;i<3;i++) {
      velocity[i] *= linearDamping;
      spin[i] *= spinDamping;
    }
    const atRest = Math.hypot(...velocity)<.31 && Math.hypot(...spin)*part.radius<.41;
    part.quiet = atRest ? part.quiet+dt : 0;
    if (part.quiet > .26) this.settle(part,surface);
  }

  settle(part,surface) {
    part.settled = true;
    part.restY = part.y;
    part.velocity.fill(0);
    part.spin.fill(0);
    poseWreck(part,0);
    const {pose} = part;
    let top = 0;
    for (let i=0;i<pose.length;i+=VERTEX_SIZE) {
      const clearance = part.y+pose[i+1]-surface.heightAt(pose[i],pose[i+2]);
      top = Math.max(top,clearance);
    }
    part.sinkDepth = top+.23;
  }

  smoke(part,particles,surface) {
    const floor = surface.heightAt(part.x,part.z);
    const heat = 1-part.sink;
    const y = Math.max(floor+.09,part.y+part.radius*.22);
    const lift = part.settled ? .96 : .57;
    const vx = .27+(part.settled ? 0 : part.velocity[0]*.13);
    const vz = -.14+(part.settled ? 0 : part.velocity[2]*.13);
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
        if (part.sink === 0) {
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
