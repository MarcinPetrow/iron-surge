"use strict";

const assert = require("node:assert/strict");
const {readFileSync,existsSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = join(__dirname,"..");
const runtime = existsSync(join(root,"index.html")) ? root : join(root,"dist");
const context = vm.createContext({assert});
for (const name of ["world","spatial","maps","city-map","simulation"]) {
  vm.runInContext(readFileSync(join(runtime,name+".js"),"utf8"),context,{filename:name+".js"});
}

test("ray candidates include all exact hits in both directions and on grid boundaries", () => {
  vm.runInContext(`
    const random = randomFrom(0x519f203);
    const solids = Array.from({length:220},(_,i) => {
      const x=Math.floor((random()-.5)*410), z=Math.floor((random()-.5)*410);
      const w=2+random()*55, d=2+random()*55, h=2+random()*14;
      const solid={min:[x,-2,z],max:[x+w,h,z+d]};
      if (i%2===0) {
        solid.footprint=[[x,z],[x+w,z+.3],[x+w-.5,z+d],[x,z+d]];
        if (i%4===0) solid.roof=cityGable(solid.footprint,-2,h,h+2,.65);
      } else if (i%9===0) solid.prop={hp:0};
      return solid;
    });
    solids.push({min:[26,-7,26],max:[27,5,27]}, {min:[-52,-3,-26],max:[-51,3,-25]});
    const cells = indexSolids(solids);
    const start = [-26,1,-26], end = [130,1,130];
    const makeRay = (a,b) => [a,normalized(sub(b,a)),Math.hypot(...sub(b,a))];
    const cases = [makeRay(start,end),makeRay(end,start),makeRay([26,10,26],[26,-4,26]),
      makeRay([26,2,20],[26,2,70]),makeRay([26,2,70],[26,2,20]),makeRay([-52,0,-40],[-52,0,32]),
      [[26,1,26],[0,1,0],0],[[26,1,30],[1e-8,0,1],90]];
    for (let i=0;i<850;i++) {
      const a=[(random()-.5)*600,(random()-.2)*21,(random()-.5)*600];
      const b=[(random()-.5)*600,(random()-.2)*21,(random()-.5)*600];
      cases.push(makeRay(a,b));
      if (i%6===0) cases.push(makeRay(b,a));
    }
    for (const [origin,ray,range] of cases) {
      const candidates = solidsAlongRay(cells,origin,ray,range);
      for (const solid of solids) {
        if (solid.prop?.hp===0) assert.ok(!candidates.has(solid));
        else if (raySolid(origin,ray,solid,range)<=range) assert.ok(candidates.has(solid));
      }
    }
  `, context);
});

test("simultaneous scenery hits preserve rectangle ordering and hull queries keep their area", () => {
  vm.runInContext(`
    {
      const long = {min:[0,0,83],max:[100,4,95],prop:{id:"long",hp:100}};
      const short = {min:[55,0,83],max:[95,4,95],prop:{id:"short",hp:100}};
      const near = {min:[15,0,15],max:[24,4,24],prop:{id:"near",hp:100}};
      const origin=[0,2,0], ray=normalized([1,0,1]), range=170;
      const cells = indexSolids([short,long]);
      assert.deepEqual([...solidsInRectangle(cells,0,0,ray[0]*range,ray[2]*range)],[long,short]);
      assert.deepEqual([...solidsAlongRay(cells,origin,ray,range)],[short,long]);
      const sim = Object.assign(Object.create(MissionSimulation.prototype),{
        terrain:{solidIndex:cells,surface:{hit:() => null}},targets:[],players:[],enemies:[]
      });
      assert.equal(sim.traceShot(origin,ray,range).prop,short.prop);
      short.prop.hp = 0;
      assert.equal(sim.traceShot(origin,ray,range).prop,long.prop);
      short.prop.hp = 100;
      sim.terrain.solidIndex = indexSolids([short,long,near]);
      assert.equal(sim.traceShot(origin,ray,range).prop,near.prop);
      const corner = {min:[-1.77,0,3.8],max:[-1.6,4,4]};
      sim.terrain.solidIndex = indexSolids([corner]);
      assert.equal(sim.playerHullBlocked(0,1,0,0),true);
      assert.equal(sim.playerHullBlocked(1,1,0,0),false);
    }
  `, context);
});

test("dynamic hit filtering preserves contacts, ties and immediately observes motion", () => {
  vm.runInContext(`
    {
      const first = {id:1,x:0,z:16,groundY:0,angle:0,aim:0,hp:100};
      const second = {...first,id:2};
      const sim = Object.assign(Object.create(MissionSimulation.prototype),{
        mission:missions[0],time:0,terrain:{solidIndex:new Map(),surface:{hit:() => null}},
        targets:[],players:[],enemies:[first,second]
      });
      const direction = [0,0,1];
      const origin = [1.61,.3,0];
      const ray = excluded => sim.traceShot(origin,direction,25,false,excluded);
      const tie = ray();
      assert.equal(tie.unit,second);
      assert.ok(Math.abs(tie.point[2]-(16-1.83))<1e-10);
      assert.deepEqual(tie.normal,[0,0,-1]);
      assert.equal(ray(new Set([second])).unit,first);
      second.z = 8;
      assert.equal(ray().unit,second);
      second.x = 50;
      assert.equal(ray().unit,first);
      assert.equal(sim.traceShot([0,.3,16],[0,0,0],0).unit,first);
      first.hp = 0;
      assert.equal(ray(),null);

      const target = {id:3,x:0,z:16,groundY:0,type:1,core:true,hp:100};
      sim.targets = [target];
      const upper = [1.61,5.04,0];
      const hit = sim.traceShot(upper,direction,25);
      assert.equal(hit.unit,target);
      assert.equal(hit.structure,true);
      assert.ok(Math.abs(hit.point[2]-(16-1.62))<1e-10);
      sim.terrain.surface = {hit:() => 5,normalAt:() => [0,1,0]};
      assert.equal(sim.traceShot(upper,direction,25).unit,null);
    }
  `,context);
});

test("a grazing hit on a tilted and rotated player turret reaches the exact box", () => {
  vm.runInContext(`
    {
      const player = {id:0,x:12,z:-18,groundY:2,angle:.7,aim:2.2,hp:100,hover:false,
        groundPitch:.41,groundRoll:-.38,jump:{stage:"air",height:1.75}};
      const time = .3;
      const sim = Object.assign(Object.create(MissionSimulation.prototype),{
        time,terrain:{solidIndex:new Map(),surface:{hit:() => null}},targets:[],players:[player],enemies:[]
      });
      const basis = tankBasis(player), pivot = [player.x,tankRideHeight(player,time)+.55,player.z];
      const yaw = player.aim-player.angle, cos = Math.cos(yaw), sin = Math.sin(yaw);
      const world = (x,y,z) => pivot.map((value,i) =>
        value+basis[0][i]*(x*cos+z*sin)+basis[1][i]*(y-.55)+basis[2][i]*(z*cos-x*sin+IS09_TURRET_OFFSET));
      const [w,h,l] = IS09_TURRET_SCALE;
      const x = 1.28*w-.001, y = IS09_GUN_HEIGHT+(1.68-IS09_TURRET_CENTER_HEIGHT)*h-.001;
      const expected = world(x,y,1.02*l);
      const origin = world(x,y,1.02*l+2);
      const bearing = normalized(sub(expected,origin));
      const hit = sim.traceShot(origin,bearing,4,true);
      assert.equal(hit.unit,player);
      assert.ok(Math.hypot(...sub(hit.point,expected))<1e-10);
    }
  `,context);
});
