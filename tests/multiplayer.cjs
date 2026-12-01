const assert = require("node:assert/strict");
const {existsSync,readFileSync} = require("node:fs");
const vm = require("node:vm");
const {join} = require("node:path");
const projectRoot = join(__dirname,"..");
const gameDirectory = existsSync(join(projectRoot,"index.html")) ? projectRoot : join(projectRoot,"dist");
const context = vm.createContext({assert,console});
for (const name of ["world","spatial","maps","combat","vehicle-model","simulation"]) {
  vm.runInContext(readFileSync(join(gameDirectory,name+".js"),"utf8"),context,{filename:name});
}
vm.runInContext(`
  const create = (index,count,props = [],onEffect = null) => {
    const sim = new MissionSimulation(index,{playerCount:count,onEffect});
    const surface = new GroundGrid(sim.mission,index);
    surface.maxHeight = 0;
    surface.samples.fill(0);
    sim.setTerrain({surface,ballisticSolids:props,destructibles:props.map(solid => solid.prop)});
    sim.enemies = [];
    return sim;
  };
  assert.throws(() => create(1,5),/one to four/);
  const local = create(1,1);
  const host = create(1,2);
  const copy = create(1,2);
  const [pilot,ally] = host.players;
  assert.notDeepEqual([pilot.x,pilot.z],[ally.x,ally.z]);
  for (const match of [local,host,copy]) {
    const {player} = match;
    Object.assign(player,{x:0,z:-110});
    match.targets = [{x:2,z:-80,hp:88,maxHp:88,groundY:0,type:1}];
    match.supplies = [];
    if (match.players.length > 1) Object.assign(match.players[1],{x:-25,z:-110});
  }
  for (let i=0;i<38;i++) {
    const input = {drive:.6,aim:Math.atan2(2,30),elevation:0,weapon:1,fire:i===0};
    const extra = {drive:.3,turn:.5,jump:i===2,aim:0,elevation:0};
    local.step(COOP_STEP,[input]);
    host.stepCoop([input,extra]);
    copy.stepCoop([input,extra]);
    assert.deepEqual(host.player,local.player);
    assert.deepEqual(host.targets,local.targets);
    assert.deepEqual(host.players,copy.players);
    assert.deepEqual(host.targets,copy.targets);
    assert.deepEqual(host.shots,copy.shots);
  }
  assert.equal(host.tick,38);
  assert.ok(Math.abs(host.time-38/30)<1e-8);
  assert.equal(host.targets[0].hp,0);
  assert.equal(pilot.ammo,7);
  assert.equal(ally.ammo,8);
  assert.notEqual(ally.z,-110);

  const wet = create(1,2);
  Object.assign(wet.players[0],{x:0,z:6});
  Object.assign(wet.players[1],{x:11,z:6});
  for (let i=0;i<100;i++) wet.stepCoop([{}, {toggleHover:i===0}]);
  assert.equal(wet.players[0].drowned,true);
  assert.equal(wet.players[1].hp,100);
  assert.equal(wet.players[1].sinkDepth,0);
  assert.equal(wet.result,null);
  wet.players[0].cooldown=0;
  wet.stepCoop([{fire:true},{}]);
  assert.equal(wet.shots.length,0);
  for (let i=0;i<100 && !wet.result;i++) wet.stepCoop([{}, {toggleHover:i===0}]);
  assert.equal(wet.result,"failure");
  const finalTick = wet.tick;
  assert.equal(wet.stepCoop([]),"failure");
  assert.equal(wet.tick,finalTick);

  const extraction = create(1,4);
  extraction.targets.forEach(target => target.hp=0);
  extraction.supplies = [];
  const {x,z} = extraction.exit;
  for (const [i,player] of extraction.players.entries()) {
    Object.assign(player,{x:x+(i%2 ? 2 : -2),z:z+(i<2 ? 2 : -2)});
  }
  const survivor = extraction.players[3];
  survivor.x += 30;
  assert.equal(extraction.stepCoop([]),null);
  survivor.hp=0;
  assert.equal(extraction.stepCoop([]),"success");

  const prop = {x:0,z:-80,height:4,groundY:0,hp:38,min:[-2,0,-81],max:[2,4,-79]};
  const effects = [];
  const scenery = create(1,2,[{min:prop.min,max:prop.max,prop}], (...args) => effects.push(args));
  Object.assign(scenery.players[0],{x:-20,z:-100});
  Object.assign(scenery.players[1],{x:0,z:-100});
  scenery.stepCoop([{}, {aim:0,elevation:0,weapon:3,fire:true}]);
  assert.equal(prop.hp,0);
  assert.equal(effects.filter(([kind]) => kind==="sceneryWreck").length,1);
  assert.equal(scenery.players[1].ammo,7);

  const enemyFire = create(1,2);
  Object.assign(enemyFire.players[0],{x:20,z:-100});
  Object.assign(enemyFire.players[1],{x:0,z:-90});
  const hit = enemyFire.traceShot([0,.5,-100],[0,0,1],30,true);
  assert.equal(hit.unit,enemyFire.players[1]);
  enemyFire.impact({enemy:true,power:25,weapon:WEAPONS[0]},hit);
  assert.equal(enemyFire.players[1].hp,75);
  assert.equal(enemyFire.players[0].hp,100);

  for (const [index,mission] of missions.entries()) {
    const full = new MissionSimulation(index,{playerCount:4});
    full.setTerrain(makeTerrain(mission,index));
    assert.equal(new Set(full.players.map(player => [player.x,player.z].join(","))).size,4);
    assert.ok(full.players.every(player => Number.isFinite(player.groundY)));
    full.stepCoop([{}, {}, {}, {}]);
  }
  console.log("Deterministic 30 Hz, campaign parity, shots and breakables, separate drowning, enemy damage, extraction, and four spawn points passed.");
`,context);
