"use strict";

function chunkBounds(parts) {
  const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
  for (const vertices of parts) {
    for (let i=0;i<vertices.length;i+=VERTEX_SIZE) {
      for (let axis=0;axis<3;axis++) {
        min[axis] = Math.min(min[axis],vertices[i+axis]);
        max[axis] = Math.max(max[axis],vertices[i+axis]);
      }
    }
  }
  return {min,max,center:min.map((v,i) => (v+max[i])*.5)};
}

class TerrainQuadtree {
  constructor(chunks) {
    this.root = this.build(chunks);
  }

  build(chunks) {
    const min = [Infinity,Infinity,Infinity], max = [-Infinity,-Infinity,-Infinity];
    for (const {min: lower,max: upper} of chunks) {
      for (let i=0;i<3;i++) {
        min[i] = Math.min(min[i],lower[i]);
        max[i] = Math.max(max[i],upper[i]);
      }
    }
    if (chunks.length <= 4) return {min,max,chunks};
    const x = (min[0]+max[0])*.5, z = (min[2]+max[2])*.5;
    const groups = [[],[],[],[]];
    for (const chunk of chunks) groups[Number(chunk.center[0] >= x)+2*Number(chunk.center[2] >= z)].push(chunk);
    if (groups.some(group => group.length === chunks.length)) return {min,max,chunks};
    return {min,max,children:groups.filter(group => group.length).map(group => this.build(group))};
  }

  visit(visible, draw, node = this.root) {
    if (!visible(node)) return;
    if (node.children) {
      for (const child of node.children) this.visit(visible,draw,child);
    } else {
      for (const chunk of node.chunks) if (visible(chunk)) draw(chunk);
    }
  }
}

function boundsInPlanes({min,max}, planes) {
  return planes.every(([x,y,z,d]) =>
    x*(x >= 0 ? max[0] : min[0])+y*(y >= 0 ? max[1] : min[1])+z*(z >= 0 ? max[2] : min[2])+d >= 0);
}

function sphereInPlanes(x,y,z,radius,planes) {
  const radiusSquared = radius*radius;
  for (const [nx,ny,nz,offset] of planes) {
    const distance = nx*x+ny*y+nz*z+offset;
    if (distance<0 && distance*distance>radiusSquared*(nx*nx+ny*ny+nz*nz)) return false;
  }
  return true;
}

function cameraPlanes({eye,right,up,front,zoom}, far = 332) {
  const plane = (normal,offset) => [...normal,offset-dot(normal,eye)];
  const side = (axis,scale) => plane(front.map((v,i) => v+axis[i]*scale),0);
  return [plane(front,-.12),plane(front.map(v => -v),far),
    side(right,zoom[0]),side(right,-zoom[0]),side(up,zoom[1]),side(up,-zoom[1])];
}

function terrainDistanceSquared(chunk, eye) {
  const dx = Math.max(chunk.min[0]-eye[0],0,eye[0]-chunk.max[0]);
  const dz = Math.max(chunk.min[2]-eye[2],0,eye[2]-chunk.max[2]);
  return dx*dx+dz*dz;
}

function vegetationLod(distanceSquared,minimum = 0) {
  const level = distanceSquared < 62**2 ? 0 : distanceSquared < 128**2 ? 1 : 2;
  return Math.max(minimum,level);
}
