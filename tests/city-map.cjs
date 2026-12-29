const assert = require("node:assert/strict");
const {createHash,webcrypto} = require("node:crypto");
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");

const gameDirectory = join(__dirname,"..","dist");
const hashVertices = vertices => createHash("sha256").update(vertices).digest("hex");
const context = vm.createContext({assert,console,crypto:webcrypto,performance,URL,AbortController,hashVertices});
for (const name of ["world","spatial","maps","combat","vehicle-model","city-earcut","city-map","map-definition","simulation",
  "map-analysis","city-source","city-editor"]) {
  vm.runInContext(readFileSync(join(gameDirectory,name+".js"),"utf8"),context,{filename:name+".js"});
}

vm.runInContext(`
  const equal = (actual,expected) => assert.equal(JSON.stringify(actual),JSON.stringify(expected));
  const transform = cityCoordinates([179.99,51.25]);
  const coords = transform.project(transform.unproject([4990,-4980]));
  assert.ok(Math.hypot(coords[0]-4990,coords[1]+4980)<.00001);
  const wrappedTiles = cityTiles(transform,5000,14);
  assert.ok(wrappedTiles.some(tile => tile.x!==tile.wrapped));
  assert.ok(wrappedTiles.some(tile => tile.x===tile.wrapped));
  equal(cityLocationFromText("https://www.openstreetmap.org/#map=14/51.1002/17.0284"),[17.0284,51.1002]);
  equal(cityLocationFromText("51.1002, 17.0284"),[17.0284,51.1002]);
  assert.throws(() => cityLocationFromText("90, 0"));
  equal(cityClipEdge([-15,-2],[15,2],[-10,-10,10,10]).map(point => point.map(Math.round)),[[-10,-1],[10,1]]);
  assert.equal(cityClipEdge([-15,-12],[15,-12],[-10,-10,10,10]),null);
  const sections = cityRoadSections([[0,0],[100,0]],{road_flags:JSON.stringify([
    {between:[.2,.6],values:["is_bridge"]},{between:[.8,1],values:["is_tunnel"]}
  ])});
  equal(sections.map(([a,b,kind]) => [a[0],b[0],kind]),[[0,20,"roads"],[20,60,"bridges"],[60,80,"roads"]]);
  const angled = {min:[0,0,0],max:[30,12,30],footprint:[[0,0],[30,0],[0,30]]};
  assert.equal(cityHullIntersects(angled.footprint,24,24,1,0,2,2),false);
  assert.equal(cityHullIntersects(angled.footprint,16,16,1,0,2,2),true);
  assert.equal(raySolid([24,15,24],[0,-1,0],angled,20),Infinity);
  assert.equal(raySolid([8,15,8],[0,-1,0],angled,20),3);
  assert.equal(raySolid([24,5,30],[0,0,-1],angled,40),24);
  assert.equal(cityRayPrism([24,5,30],[0,0,-1],angled,40).normal[2]>0,true);
  const rectangle = [[-6,-10],[-6,10],[6,10],[6,-10]];
  const gable = cityGable(rectangle,0,12,12,.8);
  const house = {min:[-6,0,-10],max:[6,12,10],footprint:rectangle,roof:gable};
  assert.ok(gable.eaves<12 && gable.planes.every(({normal}) => normal[1]>0));
  assert.ok(gable.faces.flat().every(([x,y,z]) => Math.abs(cityRoofHeight(house,x,z)-y)<.00001));
  const slopedHeight = cityRoofHeight(house,5,0);
  assert.ok(slopedHeight<11 && slopedHeight>gable.eaves);
  const slopedHit = cityRayPrism([5,20,0],[0,-1,0],house,25);
  assert.ok(Math.abs(slopedHit.distance-(20-slopedHeight))<.00001);
  assert.ok(slopedHit.normal[0]>.25 && slopedHit.normal[1]>.8);
  assert.ok(!cityPointInRing(citySolidSection(house,11),5,0));
  assert.ok(cityPointInRing(citySolidSection(house,11),0,0));
  const junction = cityRoadJunctions([[0,0,0,25,11],[0,0,25,0,10],[0,0,-25,0,10]]);
  assert.equal(junction.patches.length,1);
  assert.equal(junction.crossings.size,3);
  assert.equal(cityRoadJunctions([[0,0,0,25,11],[0,0,0,-25,11]]).patches.length,0);
  const approach = [-20,0,0,0,9], departure = [0,0,20,10,9];
  const bend = cityRoadJunctions([approach,departure]);
  assert.equal(bend.patches.length,0);
  const normal = ({dx,dz}) => [dx,dz];
  equal(normal(bend.joins.get(approach)[1]),normal(bend.joins.get(departure)[0]));
  const mildApproach = [-26,-3,0,0,9], mildDeparture = [0,0,32,1,7];
  const mildBend = cityRoadJunctions([mildApproach,mildDeparture]);
  assert.equal(mildBend.patches.length,0);
  equal(normal(mildBend.joins.get(mildApproach)[1]),normal(mildBend.joins.get(mildDeparture)[0]));
  const roundNodes = Array.from({length:8},(_,i) => [21*Math.cos(i*TAU/8),21*Math.sin(i*TAU/8)]);
  const ringRoads = roundNodes.map((node,i) => [...node,...roundNodes[(i+1)%roundNodes.length],9]);
  const feeders = [[...roundNodes[0],95,0,10],[...roundNodes[2],0,87,10],[...roundNodes[4],-91,0,10]];
  const loops = cityRoundabouts([...ringRoads,...feeders]);
  assert.equal(loops.roundabouts.length,1);
  assert.equal(loops.selected.size,ringRoads.length);
  assert.ok(feeders.every(road => !loops.selected.has(road)));
  const curve = cityRoundaboutSamples(loops.roundabouts[0].points,loops.roundabouts[0].widths);
  const firstCurve = curve[0], lastCurve = curve[curve.length-1];
  equal([firstCurve.x,firstCurve.z,firstCurve.dx,firstCurve.dz],[lastCurve.x,lastCurve.z,lastCurve.dx,lastCurve.dz]);
  assert.ok(curve.length>90 && curve.every(({x,z}) => Math.abs(Math.hypot(x,z)-21)<.5));
  assert.equal(cityRoundabouts([
    [-10,-10,0,-10,7],[0,-10,10,-10,7],[10,-10,10,10,7],
    [10,10,0,10,7],[0,10,-10,10,7],[-10,10,-10,-10,7],[-10,-10,-30,-10,7],[10,10,30,10,7]
  ]).roundabouts.length,0);
  const sidewalk = cityFeatureSpans(18,t => t<.24 || t>.59);
  assert.equal(sidewalk.length,2);
  assert.ok(Math.abs(sidewalk[0][1]-.24)<.008 && Math.abs(sidewalk[1][0]-.59)<.008);
  equal(cityFeatureSpans(18,() => true),[[0,1]]);

  {
    const large = {id:"large",bounds:[-20*CITY_CELL,-20*CITY_CELL,20*CITY_CELL,20*CITY_CELL]};
    const west = {id:"west",bounds:[-2*CITY_CELL,-2*CITY_CELL,-CITY_CELL,-CITY_CELL]};
    const east = {id:"east",bounds:[-CITY_CELL,-2*CITY_CELL,0,0]};
    const search = cityFeatureIndex([large,west,east],feature => feature.bounds);
    const seen = [];
    assert.equal(search(-CITY_CELL,-CITY_CELL,feature => {
      seen.push(feature.id);
      return feature===east;
    }),true);
    equal(seen,["west","east"]);
    assert.equal(search(2*CITY_CELL,CITY_CELL,feature => feature===large),true);
    assert.equal(search(21*CITY_CELL,0,() => true),false);
    assert.equal(cityFeatureIndex([],feature => feature.bounds)(0,0,() => true),false);
  }

  const city = {release:CITY_RELEASE,orientation:CITY_NORTH_UP,center:[17,51],roads:[[-450,-60,-8,120,7]],
    streams:[[260,-500,260,500,12]], bridges:[[0,-35,0,35,12]],
    water:[[0,[[-500,-16],[500,-16],[500,16],[-500,16]]]],
    buildings:[[13,[[20,-60],[40,-65],[48,-44],[21,-41]]]],
    elevation:{size:2,samples:[18,30,18,30]}};
  const map = cityMapDefinition(city,500,"Wrocław");
  assert.deepEqual(validateMapDefinition(map),[]);
  assert.deepEqual(mapTestIssues(map),[]);
  equal(map.objects,cityMapDefinition(city,500,"Wrocław").objects);
  assert.ok(map.objects.some(object => object.kind==="target"));
  assert.ok(map.city.attribution.some(credit => credit.includes("OpenStreetMap")));
  const reopened = readMapDefinition(JSON.stringify(map));
  equal(reopened,map);
  const {orientation,...legacyCity} = city;
  const legacy = {...map,city:{...legacyCity,elevation:{size:2,samples:[105,130,5,30]}},
    objects:[{id:"north-start",kind:"start",x:17,z:-45},{id:"south-target",kind:"target",x:35,z:75,model:0,core:true}]};
  const northUp = readMapDefinition(JSON.stringify(legacy));
  assert.equal(northUp.city.orientation,orientation);
  equal(northUp.objects.map(({x,z}) => [x,z]),[[17,45],[35,-75]]);
  equal(northUp.city.roads[0],[-450,60,-8,-120,7]);
  equal(missionFromMapDefinition(legacy).start,[17,45]);
  assert.equal(cityElevation(northUp.city,500,-500,500),105);
  assert.equal(cityElevation(northUp.city,500,-500,-500),5);
  equal(readMapDefinition(JSON.stringify(northUp)),northUp);
  const projectedNorth = cityCoordinates(city.center).project([city.center[0],city.center[1]+.001]);
  assert.ok(projectedNorth[1]<0);
  const generated = cityMapDefinition(legacyCity,500,"Orientacja geograficzna");
  assert.ok(generated.city.roads[0][1]>0);
  equal(cityNorthUp(generated.city),generated.city);
  assert.throws(() => readMapDefinition(JSON.stringify({...map,radius:5001})));
  assert.throws(() => readMapDefinition(JSON.stringify({...map,city:{...city,roads:[[501,0,0,0,8]]}})));

  const mission = missionFromMapDefinition(reopened);
  assert.equal(mission.exposure,0);
  equal(mission.sky,["#263945","#81959d"]);
  const nightCity = readMapDefinition(JSON.stringify({...legacy,lighting:{profile:"night",exposure:1}}));
  equal(nightCity.objects,northUp.objects);
  equal(nightCity.lighting,{profile:"night",exposure:1});
  equal(missionFromMapDefinition(nightCity).sky,MAP_LIGHTING_PRESETS.night.sky);
  const terrain = makeTerrain(mission,map.profile,null,{});
  const meadow = terrain.grassBlades.makeTile(5,5,10);
  const carpet = terrain.grassField.makeTile(3,3,terrain.grassField.lod.tile);
  // Height variation changes the bent/straight triangle count. Keep the
  // phase 5 root locations as a separate invariant, ignoring shared vertices.
  function rootDigest(bytes) {
    const roots = new Set();
    for (let i=0;i<bytes.length;i+=PACKED_TERRAIN_VERTEX_BYTES) {
      if (bytes[i+21]===0) roots.add(hashVertices(bytes.subarray(i,i+12)));
    }
    return hashVertices([...roots].sort().join(""));
  }
  assert.equal(rootDigest(meadow.vertices),"c96ba7ceabf90002abf604393855fe2d1710909f06b68b909c908ef6fe810356");
  assert.equal(rootDigest(carpet.vertices),"fb6d7bb8c2609870129407d1460c97c3ac9eacc7259684224f39365577dd9aea");
  // Packed phase 6 grass geometry and pigments for both detail levels.
  assert.equal(hashVertices(meadow.vertices),"f50cdd5e4ace0e34fe9fcabae0d8c9c5e3dd7989126bb85354eda536feb1e53c");
  assert.equal(hashVertices(carpet.vertices),"42aba0ea6de7cbba1e07b646c8815d22fe9de5d30443392cc7245f5ba20e2d00");
  assert.ok(meadow.count>0);
  assert.equal(terrain.grassBlades.makeTile(7,0,10).count,0);
  {
    const geography = mission.cityGeography;
    assert.equal(geography.mayHaveWater(10,16,20,20),true);
    assert.equal(geography.mayHaveWater(10,16.5,20,20),false);
    assert.equal(geography.mayHaveWater(255,32,260,36),true);
    assert.equal(geography.mayHaveRoads(50,50,60,60),false);
    assert.equal(geography.mayHaveRoads(-18,112,-8,122),true);
    const largeWater = cityRuntime({...city,streams:[],water:[
      [0,[[-1200,-1200],[1200,-1200],[1200,1200],[-1200,1200]]]
    ]},1400);
    assert.equal(largeWater.mayHaveWater(1180,1180,1210,1210),true);
    assert.equal(largeWater.mayHaveWater(1201,1180,1210,1210),false);
    const field = terrain.grassBlades;
    const reference = new GrassCoverField({...mission,cityGeography:{...geography,
      mayHaveWater:() => true,mayHaveRoads:() => true}},
      field.index,field.surface,field.solids,true);
    for (const [ix,iz,span,dry,checkRoads] of [
      [5,5,10,true,false],[2,3,5.5,false,false],[7,0,10,false,false],[26,5,10,false,false],[-2,11,10,true,true]
    ]) {
      const work = field.startTile(ix,iz,span);
      assert.equal(work.dryCity,dry);
      assert.equal(work.checkRoads,checkRoads);
      assert.deepEqual(field.makeTile(ix,iz,span),reference.makeTile(ix,iz,span));
    }
  }
  const grass = new DataView(meadow.vertices.buffer,meadow.vertices.byteOffset,meadow.vertices.byteLength);
  assert.ok(Array.from({length:meadow.count},(_,i) => i*PACKED_TERRAIN_VERTEX_BYTES).every(offset =>
    grass.getUint8(offset+15) === MATERIAL.grassBlade &&
    !mission.cityGeography.road(grass.getFloat32(offset,true),grass.getFloat32(offset+8,true))));
  assert.ok(terrain.chunks.some(({vegetation}) => vegetation?.some(vertices => vertices.length>0)));
  const decorate = () => {
    const plants = [], furniture = [];
    scatterCityDecoration(mission,terrain.surface,[mission.start,mission.exit,...mission.targets],terrain.ballisticSolids,
      plant => plants.push(plant),prop => furniture.push(prop));
    return {plants,furniture};
  };
  const decoration = decorate();
  equal(decoration,decorate());
  assert.ok(decoration.plants.some(({kind}) => kind==="tree" || kind==="birch"));
  const forest = terrain.forestField;
  for (const [species,u,v,h] of [["tree",0,0,.5],["birch",0,.5,.5],["pine",.5,0,1]]) {
    const [a,b,c,d] = [[2,3,7],[5,4,8],[6,9,10],[4,2,11]];
    const tint = [.13,.37,.59], normal = normalized([1,.43,-1]);
    const packed = new Mesh(VERTEX_SIZE*4), reference = new Mesh(VERTEX_SIZE*4);
    for (const mesh of [packed,reference]) mesh.triangle(a,b,c,tint,MATERIAL.bark);
    const start = reference.length;
    reference.quad(a,b,c,d,tint,MATERIAL.leaves,[normal,normal,normal,normal]);
    const left = u+1/128, right = u+.5-1/128, bottom = v+1/128, top = v+h-1/128;
    const uv = [[left,bottom],[right,bottom],[right,top],[left,bottom],[right,top],[left,top]];
    for (const [i,point] of uv.entries()) reference.data.set([...point,0],start+i*VERTEX_SIZE+10);
    leafSpray(packed,a,b,c,d,tint,normal,species);
    assert.deepEqual(packed.vertices,reference.vertices);
  }
  assert.equal(forest.tiles.size,0);
  const eye = [0,30,65], front = normalized([0,-.16,1]), right = [1,0,0];
  const planes = cameraPlanes({eye,front,right,up:cross(front,right),zoom:[1.32,1.93]},85);
  const grove = forest.visibleTiles(planes,eye,85);
  const inFrame = grove.flatMap(tile => tile.plants).filter(({x,y,z,size}) =>
    boundsInPlanes({min:[x,y+size*.7,z],max:[x,y+size*.7,z]},planes));
  assert.ok(inFrame.length>=40,inFrame.length);
  const forestDetail = [0,1,2].map(lod => {
    const vertices = forest.mesh(grove[0],lod);
    assert.ok(vertices.some((value,offset) => offset%VERTEX_SIZE===9 && value===MATERIAL.leaves));
    // Only the closest deciduous trees have individually folded leaves.
    const folded = vertices.filter((value,offset) => offset%VERTEX_SIZE===9 && value===MATERIAL.foliage);
    const deciduous = grove[0].plants.filter(({kind}) => kind==="tree" || kind==="birch");
    const forks = deciduous.reduce((sum,t) => sum+(t.kind==="tree" && t.seed%3===2 ? 4 : 3),0);
    assert.equal(folded.length,lod===0 ? forks*2*4*3 : 0);
    return vertices.length/(VERTEX_SIZE*3);
  });
  assert.ok(forestDetail[0]>forestDetail[1] && forestDetail[1]>forestDetail[2]);
  // Six trunk triangles plus two crossed sets of three double-triangle cards.
  assert.equal(forestDetail[2],grove[0].plants.length*(6+2*3*2));
  const forestStaging = new Mesh(512);
  const firstForest = forest.mesh(grove[0],0,true,forestStaging);
  assert.deepEqual(firstForest,forest.mesh(grove[0],0));
  const smallerForest = forest.mesh(grove[0],2,true,forestStaging);
  assert.equal(smallerForest.buffer,firstForest.buffer);
  assert.deepEqual(smallerForest,forest.mesh(grove[0],2));
  assert.equal(forest.mesh({plants:[]},2,true,forestStaging).length,0);
  const nearbyTrees = forest.visibleTiles([],[0,0,0],120).flatMap(tile => tile.plants);
  assert.ok([...decoration.plants,...decoration.furniture,...nearbyTrees].every(({x,z}) =>
    !mission.cityGeography.road(x,z) && !mission.cityGeography.wet(x,z) && !mission.cityGeography.blocked(x,z) &&
    !mission.cityGeography.bridge(x,z)));
  const flat = {samples:[0],maxHeight:0,heightAt:() => 0,normalAt:() => [0,1,0]};
  const largeForest = new ForestField({...mission,worldRadius:5000},flat,() => true);
  const originalGrove = largeForest.visibleTiles([],[3700,0,3700],75);
  assert.ok(originalGrove.flatMap(tile => tile.plants).length>300);
  for (let x=-4000;x<=4000;x+=400) largeForest.visibleTiles([],[x,0,-2000],95);
  assert.ok(largeForest.tiles.size<=256);
  equal(largeForest.visibleTiles([],[3700,0,3700],75),originalGrove);
  assert.ok(terrain.chunks.every(({ground}) => ground[0]===ground[1] && ground[1]===ground[2]));
  const hillside = {...city,elevation:{size:13,samples:Array.from({length:169},(_,i) =>
    8+Math.sin(i*.62)*2.5+Math.cos(i*.93)*4.1)}};
  const hillMap = {...reopened,radius:100,city:hillside};
  const hill = new GroundGrid(missionFromMapDefinition(hillMap),hillMap.profile);
  const paving = new Mesh();
  const road = [[-70,0,-40],[54,0,31],[59,0,22],[-65,0,-48]];
  cityPavementProjection(hill).patch(paving,road,.065,[.2,.2,.2],MATERIAL.asphalt);
  assert.ok(paving.length>VERTEX_SIZE*12);
  let asphaltArea = 0;
  for (let i=0;i<paving.length;i+=VERTEX_SIZE*3) {
    const triangle = [0,1,2].map(j => Array.from(paving.vertices.subarray(i+j*VERTEX_SIZE,i+j*VERTEX_SIZE+3)));
    const [x,y,z] = triangle.reduce((sum,p) => sum.map((value,k) => value+p[k]/3),[0,0,0]);
    assert.ok(Math.abs(y-hill.rawHeightAt(x,z)-.065)<.00001);
    asphaltArea += Math.abs(cityRingArea(triangle.map(([x,,z]) => [x,z])));
  }
  assert.ok(Math.abs(asphaltArea-Math.abs(cityRingArea(road.map(([x,,z]) => [x,z]))))<.001);
  const simulation = new MissionSimulation(map.profile,{mission});
  simulation.setTerrain(terrain);
  assert.equal(missionRadius(mission),500);
  assert.equal(hazardAt(mission,0,0),false);
  assert.equal(hazardAt(mission,70,0),true);
  assert.equal(hazardAt(mission,260,220),true);
  const river = terrain.surface;
  const bank = river.waterDepthAt(70,-15.9), shallow = river.waterDepthAt(70,-13);
  const middle = river.waterDepthAt(70,0);
  assert.ok(bank>0 && bank<.06 && shallow>bank && middle>3.16 && middle<7.4);
  assert.equal(river.waterDepthAt(70,-16.1),0);
  assert.equal(river.waterDepthAt(0,0),0);
  assert.ok(Math.abs(river.heightAt(70,0)-river.bedHeightAt(70,0)-middle)<.00001);
  {
    const crossing = [60,0,8,8], island = [80,0,8,8];
    const edited = {...mission,crossings:[crossing,[0,0,8,8]],islands:[island]};
    const surface = new GroundGrid(edited,map.profile);
    const {cityGeography} = edited;
    for (const [x,z] of [[0,0],[6,0],[56,0],[60,0],[64,0],[80,0],[70,-16],[70,16],[70,17],[260,220]]) {
      const wet = hazardAt(edited,x,z);
      const expected = surface.rawHeightAt(x,z)+(wet ? .09 : cityGeography.deckLift(x,z));
      assert.equal(surface.heightAt(x,z),expected,x+","+z);
    }
    assert.ok(surface.heightAt(0,0)>surface.rawHeightAt(0,0));
    assert.equal(surface.heightAt(60,0),surface.rawHeightAt(60,0));
    assert.equal(surface.heightAt(80,0),surface.rawHeightAt(80,0));
    const flooded = new GroundGrid({...edited,hazard:[-16,16]},map.profile);
    assert.equal(flooded.heightAt(70,0),-.10);
    assert.equal(flooded.heightAt(60,0),flooded.rawHeightAt(60,0));
    assert.equal(flooded.heightAt(0,0),flooded.rawHeightAt(0,0)+cityGeography.deckLift(0,0));
  }
  const split = cityRuntime({...city,bridges:[],streams:[],water:[
    [0,[[-70,-16],[0,-16],[0,16],[-70,16]]],
    [0,[[0,-16],[70,-16],[70,16],[0,16]]]
  ]});
  assert.equal(split.shoreDistance(0,0),16);
  assert.equal(split.shoreDistance(-.1,0),16);
  assert.equal(split.shoreDistance(.1,0),16);
  const clipped = cityRuntime({...city,bridges:[],streams:[],water:[
    [0,[[-70,-16],[70,-16],[70,16],[-70,16]]]
  ]},70);
  assert.equal(clipped.shoreDistance(69.95,0),16);
  const detailed = Array.from({length:960},(_,i) => {
    const r = 51+2.6*Math.sin(i*.27), a = i*TAU/960;
    return [r*Math.cos(a),r*Math.sin(a)];
  });
  assert.equal(cityWaterRing(detailed,90).length,960);
  const island = [[-18,-9],[-18,9],[18,9],[18,-9]];
  const polygons = cityWaterPolygons([detailed,island],[-90,-90,90,90],90);
  assert.equal(polygons.length,1);
  assert.equal(polygons[0][1].length,960);
  assert.equal(polygons[0][2].length,1);
  const lake = {...city,water:polygons,streams:[],bridges:[]};
  assert.ok(validCityLayer(lake,500));
  const lakeRuntime = cityRuntime(lake,500);
  assert.equal(lakeRuntime.wet(0,0),false);
  assert.equal(lakeRuntime.wet(21,0),true);
  assert.equal(lakeRuntime.shoreDistance(21,0),3);
  assert.equal(cityUnmappedStreams([[-40,0,40,0,4]],polygons).length,0);
  const legacyLake = {...northUp,city:{...legacyCity,water:polygons}};
  const migratedLake = readMapDefinition(JSON.stringify(legacyLake));
  equal(migratedLake.city.water[0][2][0][0],[-18,9]);
  const waterMesh = new Mesh();
  const [,shoreline,holes] = polygons[0];
  cityDrawWater(waterMesh,[shoreline,...holes],(x,z) => [x,0,z],lakeRuntime);
  let meshWaterArea = 0;
  for (let i=0;i<waterMesh.length;i+=VERTEX_SIZE*3) {
    const triangle = [0,1,2].map(j => [waterMesh.data[i+j*VERTEX_SIZE],waterMesh.data[i+j*VERTEX_SIZE+2]]);
    meshWaterArea += Math.abs(cityRingArea(triangle));
    const midpoint = triangle.reduce(([x,z],[a,b]) => [x+a/3,z+b/3],[0,0]);
    assert.ok(!cityPointInRing(holes[0],...midpoint));
  }
  assert.ok(Math.abs(meshWaterArea-(Math.abs(cityRingArea(shoreline))-Math.abs(cityRingArea(holes[0]))))<.04);
  const acrossTiles = [...cityWaterPolygons([detailed,island],[-90,-90,0,90],90),
    ...cityWaterPolygons([detailed,island],[0,-90,90,90],90)];
  assert.equal(acrossTiles.length,2);
  const joined = cityRuntime({...lake,water:acrossTiles},500);
  assert.ok(!joined.wet(-.05,0) && !joined.wet(.05,0));
  assert.ok(joined.wet(-.05,20) && joined.wet(.05,20));
  const tileMesh = new Mesh();
  for (const [,outer,holes] of acrossTiles) cityDrawWater(tileMesh,[outer,...holes],(x,z) => [x,0,z],joined);
  let tiledArea = 0;
  for (let i=0;i<tileMesh.length;i+=VERTEX_SIZE*3) {
    const triangle = [0,1,2].map(j => [tileMesh.data[i+j*VERTEX_SIZE],tileMesh.data[i+j*VERTEX_SIZE+2]]);
    tiledArea += Math.abs(cityRingArea(triangle));
  }
  assert.ok(Math.abs(meshWaterArea-tiledArea)<.55);
  assert.ok(cityWaterDepth(2)<CITY_WADING_DEPTH);
  const vehicle = simulation.player, initial = {...vehicle};
  Object.assign(vehicle,{x:70,z:-13,hover:false,sinkDepth:0});
  for (let i=0;i<140;i++) simulation.updateSinking(vehicle,.05,true);
  assert.ok(!vehicle.drowned && Math.abs(vehicle.sinkDepth-shallow)<.00001);
  assert.ok(Math.abs(river.heightAt(vehicle.x,vehicle.z)-vehicle.sinkDepth-river.bedHeightAt(vehicle.x,vehicle.z))<.00001);
  vehicle.z = -15.9;
  simulation.updateSinking(vehicle,.05,true);
  assert.ok(vehicle.sinkDepth<=bank);
  vehicle.z = 0;
  for (let i=0;i<140 && !vehicle.drowned;i++) simulation.updateSinking(vehicle,.05,true);
  assert.ok(vehicle.drowned);
  Object.assign(vehicle,initial,{drowned:false});
  assert.ok(terrain.surface.heightAt(0,0)>terrain.surface.rawHeightAt(0,0));
  assert.ok(terrain.surface.heightAt(100,30)>terrain.surface.heightAt(-100,30));
  const ground = terrain.surface.heightAt(30,-49);
  assert.ok(simulation.playerHullBlocked(30,ground+.08,-49,0));
  const start = map.objects.find(object => object.kind==="start");
  assert.ok(!simulation.playerHullBlocked(start.x,terrain.surface.heightAt(start.x,start.z)+.08,start.z,0));
  const urbanMaterials = new Set(), depths = new Set();
  for (const {props} of terrain.chunks) {
    for (let i=0;i<props.length;i+=VERTEX_SIZE) {
      const material = props[i+9];
      urbanMaterials.add(material);
      if (material === MATERIAL.cityWater) depths.add(props[i+12]);
      if (material === MATERIAL.cityWall) {
        assert.ok(props[i+10]>=-.0001 && props[i+11]>=-.0001 && props[i+12]<3);
      }
    }
  }
  for (const material of [MATERIAL.cityWall,MATERIAL.cityRoof,MATERIAL.asphalt,MATERIAL.sidewalk,MATERIAL.cityWater]) {
    assert.ok(urbanMaterials.has(material),material);
  }
  assert.equal(terrain.ballisticSolids.length,city.buildings.length);
  assert.ok(depths.has(0) && Math.max(...depths)>2);
  const passage = analyzeMapPassage(map,simulation);
  let result;
  do result = passage.next(); while (!result.done);
  assert.deepEqual(result.value.issues,[]);
  assert.equal(result.value.modes[0].targets,result.value.modes[0].total);
  assert.equal(result.value.modes[0].exit,true);

  const maximum = cityMapDefinition({...city,elevation:null},5000,"10 × 10 km");
  assert.deepEqual(validateMapDefinition(maximum),[]);
  const wide = missionFromMapDefinition(maximum), surface = new GroundGrid(wide,maximum.profile);
  assert.equal(missionRadius(wide),5000);
  assert.equal(surface.heightAt(4900,4900),0);
  assert.ok(surface.x.length<220);
`,context);

vm.runInContext(`
  (async () => {
    const controller = new AbortController(), events = [];
    const report = (done,total) => events.push([done,total]);
    const loaded = await cityPool([4,7,9],2,async value => value*2,controller.signal,report);
    equal(loaded,[8,14,18]);
    equal(events,[[0,3],[1,3],[2,3],[3,3]]);
    controller.abort();
    await assert.rejects(cityPool([5],1,() => assert.fail("Cancelled tile request ran."),controller.signal),{name:"AbortError"});
  })()
`,context).then(() => {
  console.log("City geometry, load progress, cancellation, offline round trip, river crossings and mission routes passed.");
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
