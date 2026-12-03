"use strict";

const assert = require("node:assert/strict");
const {createHash} = require("node:crypto");
const {existsSync,readFileSync} = require("node:fs");
const {join,resolve} = require("node:path");
const {performance} = require("node:perf_hooks");
const vm = require("node:vm");

const [mode="coop",secondsArg="60"] = process.argv.slice(2);
const seconds = Number(secondsArg);
assert.ok(["campaign","coop"].includes(mode) && Number.isInteger(seconds) && seconds>0 && seconds<=3600,
  "Usage: node benchmarks/simulation-replay.cjs campaign|coop [seconds up to 3600]");
const root = join(__dirname,"..");
const runtime = resolve(process.env.IRON_RUNTIME ?? (existsSync(join(root,"index.html")) ? root : join(root,"dist")));
const source = createHash("sha256"), state = createHash("sha256");
const context = vm.createContext({mode,seconds,performance,record(snapshot) {
  state.update(JSON.stringify(snapshot)).update("\n");
}});
for (const name of ["world","spatial","maps","combat","vehicle-model","city-map","simulation","coop-state"]) {
  const script = readFileSync(join(runtime,name+".js"),"utf8");
  source.update(name).update("\0").update(script).update("\0");
  vm.runInContext(script,context,{filename:name+".js"});
}

const result = vm.runInContext(`
  const coop = mode==="coop", dt = coop ? COOP_STEP : 1/60;
  const rate = Math.round(1/dt), sampleCount = seconds*rate, missionIndex = 1;
  const terrain = makeTerrain(missions[missionIndex],missionIndex);
  const propHealth = terrain.destructibles.map(prop => prop.hp);
  terrain.solidIndex = indexSolids(terrain.ballisticSolids);
  const playerCount = coop ? 4 : 1;
  let sim, match, sessions = 0, destroyedProps = 0, kills = 0;
  const outcomes = {}, cpu = [];

  function reset() {
    terrain.destructibles.forEach((prop,i) => { prop.hp = propHealth[i]; });
    sim = new MissionSimulation(missionIndex,{playerCount,onEffect(type,...args) {
      if (type==="sceneryWreck") destroyedProps++;
      if (type==="wreck") kills++;
      if (coop) collectCoopEffect(sim,match.effects,type,...args);
    }});
    sim.setTerrain(terrain);
    match = {lastTick:0,inputs:[],effects:[],acknowledged:Array(playerCount).fill(0)};
    sessions++;
  }

  function inputFor(player) {
    const time = sim.tick/rate, phase = time%16;
    const enemy = sim.enemies.find(unit => unit.hp>0 && near(unit,player,130));
    const aim = enemy ? Math.atan2(enemy.x-player.x,enemy.z-player.z) : .15;
    return {
      sequence:sim.tick+1, aim, elevation:.03, fire:phase<12,
      drive:phase<9 ? 1 : phase<11 ? -.55 : .4,
      turn:phase<5 ? 0 : phase<10 ? .42 : -.52,
      jump:sim.tick%(rate*16) === rate,
      toggleHover:sim.tick%(rate*8) === 3*rate,
      weapon:sim.tick%rate===0 ? (Math.floor(time)+player.id)%WEAPONS.length : undefined
    };
  }

  reset();
  for (let tick=0;tick<sampleCount;tick++) {
    const inputs = sim.players.map(inputFor);
    const previousTick = sim.tick;
    let snapshot;
    const start = performance.now();
    if (coop) {
      const now = (sim.tick+1.5)*dt*1000;
      inputs.forEach((input,slot) => acceptCoopInput(match,slot,input,now));
      stepCoopAuthority(match,sim,now,value => { snapshot = value; });
    } else {
      sim.step(dt,inputs);
    }
    if (tick>=rate*2) cpu.push(performance.now()-start);
    if (sim.tick!==previousTick+1) throw new Error("Replay advanced by a different number of ticks than expected.");
    if (snapshot) record(snapshot);
    if (!coop && (tick%4===0 || sim.result)) record(packCoopState(sim,[],[]));
    if (sim.result) {
      outcomes[sim.result] = (outcomes[sim.result] ?? 0)+1;
      if (tick+1<sampleCount) reset();
    }
  }
  record(packCoopState(sim,match.effects,match.acknowledged));
  cpu.sort((a,b) => a-b);
  const percentile = rank => cpu[Math.ceil(cpu.length*rank)-1] ?? null;
  ({mission:sim.mission.name,ticks:sampleCount,sessions,outcomes,destroyedProps,kills,
    cpuMs:{p50:percentile(.5),p95:percentile(.95),p99:percentile(.99),max:cpu.at(-1) ?? null}})
`,context,{filename:"simulation-replay"});
console.log(JSON.stringify({mode,seconds,node:process.version,runtimeSHA256:source.digest("hex"),
  stateSHA256:state.digest("hex"),...result},null,2));
