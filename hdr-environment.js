"use strict";

const HDR_MAX_BYTES = 40*1024*1024;
const HDR_RANGE_LOG = 12;

function readRadianceHdr(bytes) {
  const sizeError = "The HDR panorama must use a 2:1 aspect ratio and be at most 4096 × 2048 pixels.";
  const dataError = "The HDR pixel data is incomplete or corrupt.";
  if (bytes.length > HDR_MAX_BYTES) throw new Error("The HDR file exceeds 40 MiB.");
  let offset = 0;
  const line = () => {
    const end = bytes.indexOf(10,offset);
    if (end < 0 || end > 16384) throw new Error("Invalid Radiance HDR header.");
    const value = String.fromCharCode(...bytes.subarray(offset,end)).trim();
    offset = end+1;
    return value;
  };
  if (!["#?RADIANCE","#?RGBE"].includes(line())) throw new Error("Choose a Radiance HDR panorama.");
  let format;
  for (let entry=line(); entry; entry=line()) {
    if (!entry.startsWith("FORMAT=")) continue;
    if (format !== undefined) throw new Error("The HDR file contains a duplicate FORMAT field.");
    format = entry.slice(7);
  }
  if (format !== "32-bit_rle_rgbe") throw new Error("Supported panoramas use the Radiance RGBE format.");
  const dimensions = /^-Y\s+(\d+)\s+\+X\s+(\d+)$/.exec(line());
  if (!dimensions) throw new Error("The HDR panorama must use -Y +X scan order.");
  const height = Number(dimensions[1]), width = Number(dimensions[2]);
  if (height < 1 || height > 2048 || width !== height*2) throw new Error(sizeError);

  const pixels = new Uint8Array(width*height*4);
  const byte = () => {
    if (offset >= bytes.length) throw new Error(dataError);
    return bytes[offset++];
  };
  for (let y=0;y<height;y++) {
    const row = y*width*4;
    const rle = width >= 8 && bytes[offset]===2 && bytes[offset+1]===2 && (bytes[offset+2]&128)===0;
    if (rle) {
      offset += 2;
      if (byte()*256+byte() !== width) throw new Error(dataError);
      for (let channel=0;channel<4;channel++) {
        let x = 0;
        while (x < width) {
          const code = byte(), repeated = code>128;
          const count = repeated ? code-128 : code;
          if (!count || x+count>width) throw new Error(dataError);
          const value = repeated ? byte() : 0;
          for (let i=0;i<count;i++) pixels[row+(x+i)*4+channel] = repeated ? value : byte();
          x += count;
        }
      }
    } else {
      let x = 0, shift = 0;
      while (x < width) {
        const r = byte(), g = byte(), b = byte(), e = byte();
        if (r===1 && g===1 && b===1) {
          const count = e*2**shift;
          if (!x || shift>24 || x+count>width) throw new Error(dataError);
          for (let i=0;i<count;i++,x++) pixels.copyWithin(row+x*4,row+(x-1)*4,row+x*4);
          shift += 8;
        } else {
          const at = row+x*4;
          pixels[at] = r;
          pixels[at+1] = g;
          pixels[at+2] = b;
          pixels[at+3] = e;
          x++;
          shift = 0;
        }
      }
    }
  }
  return {width,height,pixels};
}

function sampleRadiancePanorama({width,height,pixels},[x,y,z]) {
  const u = (.5+Math.atan2(x,z)/TAU)*width-.5;
  const v = clamp(Math.acos(clamp(y,-1,1))/Math.PI*height-.5,0,height-1);
  const left = Math.floor(u), top = Math.floor(v);
  const column = (left+width)%width, right = (column+1)%width;
  const bottom = Math.min(top+1,height-1);
  const addresses = [top*width+column,top*width+right,bottom*width+column,bottom*width+right].map(i => i*4);
  const scales = addresses.map(i => pixels[i+3] ? 2**(pixels[i+3]-136) : 0);
  return [0,1,2].map(channel => {
    const [a,b,c,d] = addresses.map((i,corner) => pixels[i+channel]*scales[corner]);
    return lerp(lerp(a,b,u-left),lerp(c,d,u-left),v-top);
  });
}

function importHdrEnvironment(bytes,exposure = 0) {
  if (!Number.isFinite(exposure) || exposure < -8 || exposure > 8) {
    throw new Error("HDR panorama exposure must be between −8 and +8 EV.");
  }
  const image = readRadianceHdr(bytes);
  const gain = 2**exposure;
  const faces = bakeEnvironmentCube(direction => sampleRadiancePanorama(image,direction).map(value => value*gain),
    HDR_RANGE_LOG);
  return {...faces,width:image.width,height:image.height,exposure};
}

function packMapPanorama(source,name) {
  const bytes = [...source.sharp,...source.rough].map(face => String.fromCharCode(...face)).join("");
  return {version:1,name:name.trim().slice(0,80) || "HDR Panorama",width:source.width,height:source.height,
    exposure:source.exposure,cubeData:btoa(bytes)};
}

function validMapPanorama(panorama) {
  if (!panorama || typeof panorama !== "object" || Array.isArray(panorama)) return false;
  const {version,name,width,height,exposure,cubeData} = panorama;
  return Object.keys(panorama).every(key => ["version","name","width","height","exposure","cubeData"].includes(key)) &&
    version===1 && typeof name==="string" && name.trim().length>0 && name.length<=80 &&
    Number.isInteger(height) && height>=1 && height<=2048 && width===2*height &&
    Number.isFinite(exposure) && Math.abs(exposure)<=8 &&
    typeof cubeData==="string" && cubeData.length===ENVIRONMENT_CUBE_BYTES*4/3 &&
    !/[^A-Za-z0-9+/]/.test(cubeData);
}

const MAP_PANORAMA_CUBES = new WeakMap();

function unpackMapPanorama(panorama) {
  let faces = MAP_PANORAMA_CUBES.get(panorama);
  if (!faces) {
    const bytes = Uint8Array.from(atob(panorama.cubeData),character => character.charCodeAt(0));
    const faceBytes = ENVIRONMENT_CUBE_SIZE**2*4;
    const slices = Array.from({length:12},(_,i) => bytes.subarray(i*faceBytes,(i+1)*faceBytes));
    faces = {sharp:slices.slice(0,6),rough:slices.slice(6),rangeLog:HDR_RANGE_LOG};
    MAP_PANORAMA_CUBES.set(panorama,faces);
  }
  return faces;
}
