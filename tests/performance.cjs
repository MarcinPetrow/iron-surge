"use strict";

const assert = require("node:assert/strict");
const {readFileSync,existsSync} = require("node:fs");
const {join} = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = join(__dirname,"..");
const runtime = existsSync(join(root,"index.html")) ? root : join(root,"dist");
const source = readFileSync(join(runtime,"performance.js"),"utf8");

function environment() {
  let time = 0, id = 0;
  const scheduled = new Map(), deleted = [];
  const context = vm.createContext({performance:{now:() => ++time},
    requestAnimationFrame(callback) { scheduled.set(++id,callback); return id; },
    cancelAnimationFrame(key) { scheduled.delete(key); }});
  vm.runInContext(source,context);
  let ready = false, disjoint = false, active = null;
  const ext = {
    TIME_ELAPSED_EXT:1,GPU_DISJOINT_EXT:2,QUERY_RESULT_AVAILABLE_EXT:3,QUERY_RESULT_EXT:4,
    createQueryEXT:() => ({}),
    beginQueryEXT(_,query) { assert.equal(active,null); active = query; },
    endQueryEXT() { assert.ok(active); active = null; },
    deleteQueryEXT(query) { deleted.push(query); },
    getQueryObjectEXT(_,kind) {
      if (kind===this.QUERY_RESULT_AVAILABLE_EXT) return ready;
      assert.ok(ready && !disjoint);
      return 2500000;
    }
  };
  return {
    api:context.ironPerformance,deleted,
    gl:{getExtension:() => ext,getParameter:() => disjoint},
    ready() { ready = true; },
    disjoint() { disjoint = true; },
    flush() {
      const callbacks = [...scheduled.values()];
      scheduled.clear();
      callbacks.forEach(callback => callback());
    }
  };
}

test("capture is opt-in and reports actual game intervals without joining across pauses", () => {
  const {api} = environment();
  assert.equal(api.begin("game",0,"fixture"),null);
  api.start({frames:4});
  for (const now of [10,20,40]) {
    const frame = api.begin("game",now,"fixture");
    api.upload(frame,"dynamic",48);
    api.finish(frame);
  }
  api.gap("game");
  api.finish(api.begin("game",5000,"fixture"));
  const report = api.report();
  assert.equal(report.recording,false);
  assert.deepEqual([...report.frames.map(frame => frame.intervalMs)],[null,10,20,null]);
  assert.equal(report.summary.game.fps,2000/30);
  assert.equal(report.summary.game.p99Ms,20);
  assert.equal(report.frames[2].uploads.byResource.dynamic,48);
  assert.equal(api.begin("game",6000,"fixture"),null);
});

test("GPU timer results are polled asynchronously and unsupported hardware is explicit", () => {
  const env = environment(), {api} = env;
  api.start({frames:2});
  const first = api.begin("game",0,"fixture");
  api.endPass(api.pass(first,env.gl,"scene"));
  api.finish(first);
  assert.equal(api.report().frames[0].passes.scene.gpuStatus,"pending");
  env.ready();
  const next = api.begin("editor",20,"fixture");
  api.endPass(api.pass(next,{getExtension:() => null},"scene"));
  api.finish(next);
  env.flush();
  const report = api.report();
  assert.equal(report.frames[0].passes.scene.gpuMs,2.5);
  assert.equal(report.frames[1].passes.scene.gpuStatus,"unsupported");
  assert.equal(report.summary.editor.fps,null);
  assert.equal(env.deleted.length,1);
});

test("disjoint and expired GPU results are discarded and queries released", () => {
  for (const cause of ["disjoint-or-lost","expired"]) {
    const env = environment(), {api} = env;
    api.start({frames:1});
    const frame = api.begin("game",0,"fixture");
    api.endPass(api.pass(frame,env.gl,"shadow"));
    api.finish(frame);
    if (cause==="disjoint-or-lost") env.disjoint();
    for (let i=0;i<30;i++) env.flush();
    const result = api.report().frames[0].passes.shadow;
    assert.equal(result.gpuMs,null);
    assert.equal(result.gpuStatus,cause);
    assert.equal(env.deleted.length,1);
  }
});

test("the local launcher exposes controls only when requested", () => {
  for (const search of ["?room=ABCDEF12","?perf=1"]) {
    const node = () => ({style:{},children:[],append(...children) { this.children.push(...children); },
      addEventListener(_,callback) { this.click = callback; }});
    const document = {body:node(),createElement:node,scripts:[]};
    const location = new URL("file:///game/index.html"+search);
    const context = vm.createContext({document,location,URL,performance:{now:() => 0}});
    vm.runInContext(source,context);
    if (search!=="?perf=1") {
      assert.equal(document.body.children.length,0);
      continue;
    }
    const [toggle,save] = document.body.children[0].children;
    assert.equal(save.disabled,true);
    toggle.click();
    assert.equal(context.ironPerformance.recording,true);
    toggle.click();
    assert.equal(context.ironPerformance.recording,false);
    assert.equal(save.disabled,false);
  }
});
