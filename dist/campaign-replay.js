"use strict";

const CAMPAIGN_REPLAY_MAX_BYTES = 8*1024*1024;
const CAMPAIGN_REPLAY_MAX_TICKS = 45000;
const CAMPAIGN_REPLAY_SCRIPTS = ["world","spatial","maps","combat","vehicle-model","simulation"];

function campaignReplayBuild(sources) {
  const versions = new Map();
  for (const source of sources) {
    if (typeof source !== "string") continue;
    const script = /^(?:[^?#]*\/)?([^/?#]+)\.js([?#].*)?$/.exec(source);
    if (!script || !CAMPAIGN_REPLAY_SCRIPTS.includes(script[1])) continue;
    const [,name,query] = script;
    const version = /^\?v=([a-fA-F0-9]{12})&?$/.exec(query ?? "");
    if (!version) throw new Error(`Campaign replay requires a versioned ${name}.js.`);
    if (versions.has(name)) throw new Error(`Duplicate campaign replay script: ${name}.js.`);
    versions.set(name,version[1].toLowerCase());
  }
  return CAMPAIGN_REPLAY_SCRIPTS.map(name => {
    if (!versions.has(name)) throw new Error(`Campaign replay requires a versioned ${name}.js.`);
    return `${name}=${versions.get(name)}`;
  }).join(",");
}

function campaignReplayFits(text) {
  let bytes = text.length;
  if (bytes>CAMPAIGN_REPLAY_MAX_BYTES) return false;
  if (bytes*3<=CAMPAIGN_REPLAY_MAX_BYTES) return true;
  // Count UTF-8 bytes without allocating a second copy of the input.
  for (let i=0;i<text.length;i++) {
    const code = text.charCodeAt(i);
    if (code<0x80) continue;
    bytes += code<0x800 ? 1 : 2;
    if (bytes>CAMPAIGN_REPLAY_MAX_BYTES) return false;
    if (code>=0xd800 && code<=0xdbff) {
      const next = text.charCodeAt(i+1);
      if (next>=0xdc00 && next<=0xdfff) i++;
    }
  }
  return true;
}

function readCampaignReplay(text,build) {
  if (typeof text !== "string") throw new TypeError("Campaign replay must be JSON text.");
  if (!campaignReplayFits(text)) throw new RangeError("Campaign replay exceeds 8 MiB.");
  let tape;
  try {
    tape = JSON.parse(text);
  } catch {
    throw new SyntaxError("Campaign replay is not valid JSON.");
  }
  const record = (value,fields) => value !== null && typeof value === "object" &&
    !Array.isArray(value) && Object.keys(value).length===fields;
  if (!record(tape,5) || tape.version!==1) throw new Error("Invalid campaign replay v1 header.");
  if (typeof build !== "string" || !build || tape.build!==build) throw new Error("Campaign replay build does not match.");
  const integer = (value,min,max) => Number.isInteger(value) && value>=min && value<=max;
  if (!integer(tape.mission,0,missions.length-1)) throw new Error("Invalid campaign replay mission.");
  const {inputs,expected} = tape;
  if (!Array.isArray(inputs) || inputs.length===0 || inputs.length>CAMPAIGN_REPLAY_MAX_TICKS) {
    throw new RangeError(`Campaign replay requires 1–${CAMPAIGN_REPLAY_MAX_TICKS} input ticks.`);
  }
  const finite = (value,min,max) => Number.isFinite(value) && value>=min && value<=max;
  const angle = value => value === null || finite(value,-2*Math.PI,2*Math.PI);
  for (let i=0;i<inputs.length;i++) {
    const row = inputs[i];
    if (!Array.isArray(row) || row.length!==6 || !finite(row[0],-1,1) || !finite(row[1],-1,1) ||
        !angle(row[2]) || !angle(row[3]) || (row[4] !== null && !integer(row[4],0,WEAPONS.length-1)) ||
        !integer(row[5],0,7)) throw new Error(`Invalid campaign replay input at tick ${i+1}.`);
  }
  const mission = missions[tape.mission], edge = missionRadius(mission);
  if (!record(expected,7) || ![null,"success","failure"].includes(expected.result) ||
      !finite(expected.hp,0,100) || !integer(expected.kills,0,mission.enemies.length) ||
      !integer(expected.remaining,0,mission.targets.length) || typeof expected.hover !== "boolean" ||
      !finite(expected.x,-edge,edge) || !finite(expected.z,-edge,edge)) throw new Error("Invalid campaign replay expected state.");
  return tape;
}

function applyCampaignReplayInput(row,reusedInput) {
  reusedInput.drive = row[0];
  reusedInput.turn = row[1];
  reusedInput.aim = row[2] ?? undefined;
  reusedInput.elevation = row[3] ?? undefined;
  reusedInput.weapon = row[4] ?? undefined;
  const flags = row[5];
  reusedInput.fire = (flags & 1)!==0;
  reusedInput.toggleHover = (flags & 2)!==0;
  reusedInput.jump = (flags & 4)!==0;
  return reusedInput;
}

function campaignReplayState(sim) {
  const {hp,hover,x,z} = sim.player;
  let remaining = 0;
  for (const target of sim.targets) {
    if (target.hp>0) remaining++;
  }
  return {result:sim.result,hp,kills:sim.kills,remaining,hover,x,z};
}

function campaignReplayMatches(actual,expected) {
  return actual.result===expected.result && actual.kills===expected.kills &&
    actual.remaining===expected.remaining && actual.hover===expected.hover &&
    Math.abs(actual.hp-expected.hp)<=.001 && Math.abs(actual.x-expected.x)<=.01 && Math.abs(actual.z-expected.z)<=.01;
}
