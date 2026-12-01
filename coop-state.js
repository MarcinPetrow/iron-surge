"use strict";

const COOP_MISSION = 1;
const COOP_PROTOCOL = 3;
const COOP_TIMEOUT = 10000;
const COOP_LOAD_TIMEOUT = 30000;
const COOP_CODE = /^[0-9A-F]{8}$/;

function coopUnit({vehicle,vehicleMeshes,profile,...state}) {
  return state;
}

function packCoopState(match,effects,acknowledged) {
  const {tick,time,result,kills,hint,hintExpires,players,enemies,targets,supplies,shots,beams,terrain} = match;
  return {tick,time,result,kills,hint,hintExpires,players:players.map(coopUnit),enemies:enemies.map(coopUnit),
    targets:targets.map(target => target.hp),supplies,shots,beams,props:terrain.destructibles.map(prop => prop.hp),effects,acknowledged};
}

function applyCoopState(match,snapshot) {
  if (snapshot.tick <= match.tick) return false;
  const {tick,time,result,kills,hint,hintExpires,players,enemies,targets,supplies,shots,beams,props} = snapshot;
  Object.assign(match,{tick,time,result,kills,hint,hintExpires,supplies,shots,beams});
  players.forEach((unit,i) => Object.assign(match.players[i],unit));
  enemies.forEach((unit,i) => Object.assign(match.enemies[i],unit));
  targets.forEach((hp,i) => { match.targets[i].hp = hp; });
  props.forEach((hp,i) => { match.terrain.destructibles[i].hp = hp; });
  return true;
}

function acceptCoopInput(match,slot,input,now) {
  const previous = match.inputs[slot];
  if (!input || !Number.isSafeInteger(input.sequence) || input.sequence <= (previous?.sequence ?? 0)) return;
  match.inputs[slot] = {
    ...input,
    jump: input.jump === true || previous?.jump === true,
    toggleHover: (input.toggleHover === true) !== (previous?.toggleHover === true),
    weapon: input.weapon ?? previous?.weapon,
    firePressed: input.firePressed === true || previous?.firePressed === true,
    received: now
  };
}

function stepCoopAuthority(match,simulation,now,publish) {
  if (simulation.result) return;
  const period = COOP_STEP*1000;
  match.lastTick = Math.max(match.lastTick,now-200);
  while (match.lastTick+period <= now && !simulation.result) {
    match.lastTick += period;
    const inputs = match.inputs.map(input => input && now-input.received < 500 ?
      {...input, fire:input.fire === true || input.firePressed === true} : undefined);
    match.inputs.forEach((input,slot) => {
      if (!input) return;
      match.acknowledged[slot] = input.sequence;
      Object.assign(input,{jump:false,toggleHover:false,weapon:undefined,firePressed:false});
    });
    simulation.stepCoop(inputs);
    if (simulation.tick % 2 === 0 || simulation.result) {
      publish(packCoopState(simulation,match.effects,match.acknowledged));
      match.effects = [];
    }
  }
}

function collectCoopEffect(simulation,effects,type,...args) {
  if (type === "wake") return;
  if (type === "trackThrust") args[0] = args[0].id;
  else if (type === "wreck") args[0] = simulation.enemies.indexOf(args[0]);
  else if (type === "sceneryWreck") args[0] = simulation.terrain.destructibles.indexOf(args[0]);
  if (type !== "sound" || args[0] !== "damage") effects.push([type,...args]);
}
