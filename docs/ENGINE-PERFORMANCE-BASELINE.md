# Iron Surge engine performance baseline

Measured **2026-12-03** from the working tree based on `b044f4f`, including the existing forest and LOD changes. The scripts loaded into the probe have SHA-256 `1ae17158d6929e1da89aca60b57f54ebe3323b1c269f67366e3d3b95686abb5d`. The probe hashes each loaded script name and content, separated by NUL, in runtime load order. This baseline describes the local source, including pending runtime changes from earlier work.

## Architecture and dependencies

| Layer | Current implementation |
|---|---|
| Runtime | Static HTML, CSS, JS and WebP assets. Scripts run without build tooling. Campaign and co-op render through `requestAnimationFrame`. The editor also schedules frames on demand and keeps a live drag overlay. [Entry point](../dist/index.html), [game loop](../dist/game.js), [editor preview](../dist/map-preview.js). |
| Rendering | Custom forward WebGL 1 renderer, GLSL shader programs and a Canvas 2D fallback. The usual frame includes directional shadows, planar reflection, main scene and post-processing. Shadow target availability depends on fragment precision and framebuffer support. The main and auxiliary passes draw subsets of the same terrain and dynamic geometries. [WebGL renderer](../dist/render.js), [camera and Canvas renderer](../dist/world.js). |
| Physics | Custom JavaScript kinematic simulation. Terrain height/slope probes, static grid candidates, box/prism/polygon tests and projectile sweeps serve vehicles and combat. Campaign uses a variable dt clamped at 35 ms, co-op authority steps at 30 Hz with catch-up, and visual wreck contacts use 120 Hz substeps. Guest presentation interpolates co-op poses. [Simulation](../dist/simulation.js), [co-op authority](../dist/coop-state.js), [co-op presentation](../dist/coop.js), [wrecks](../dist/wrecks.js). |
| World generation | Typed heightfield and procedural static terrain/props. City data clips and quantizes geographical vectors, generates roads, bridges, walls, roofs and water, and uses rectangular local coordinates with a 5 km maximum radius. Static chunks are constructed when preparing a map. Grass and forest are generated near the camera on demand. [Terrain and vegetation](../dist/maps.js), [city geometry](../dist/city-map.js), [spatial queries](../dist/spatial.js). |
| Import dependencies | Lazy CDN imports pinned in source to PMTiles 4.3.0, Mapbox Vector Tile 2.0.4 and Pbf 4.0.1. Import reads tiled Overture vector data and optional Terrarium elevation. Earcut 3.2.4 is vendored for polygon triangulation. The baseline builds fixtures offline so API latency and live dataset revisions cannot affect these runs. [Import](../dist/city-source.js), [vendored Earcut](../dist/city-earcut.js). |
| Asset and buffer ownership | Each WebGL renderer owns its programs, procedural textures, terrain and dynamic buffers and framebuffer targets. Terrain draws are packed into a shared static vertex buffer and assigned ranges. Dynamic/effects buffers are reused and re-specified. Forest tile buffers are evicted above a 24 MiB logical budget after drawing, and the descriptor cache is limited to 256 tiles. Grass retains a moving tile window and packed buffer per LOD. Framebuffer targets are reused by size and replaced on resize. [Renderer resources](../dist/render.js), [streamed vegetation](../dist/maps.js). |

## Existing optimizations and verification

- Static render ranges use an AABB hierarchy, pass-specific frustum and distance checks, and adjacent range merging. The benchmark includes hundreds of draws per frame across passes. Counters per pass and reject reasons would show where further culling pays off. [Spatial hierarchy](../dist/spatial.js), [submission paths](../dist/render.js).
- Terrain has discrete height-error simplification for campaign ground and uses shared vertices between representations where generated ranges are identical. Imported city ground shares one geometry across the selected levels. Vehicle and foliage detail have distance thresholds. Recent tree LODs preserve layered branches and the renderer packs their normals/UVs and colors. [Terrain/LOD](../dist/maps.js), [LOD selection](../dist/spatial.js), [game rendering](../dist/game.js).
- Collision queries use static spatial grids and the ground grid. The projectile path query visits the rectangle of covered grid cells and deduplicates candidate solids before exact testing. Long diagonal paths can therefore visit more cells than a line traversal. Existing tests cover rotated buildings, water and bridges, city import, campaign terrain/collisions and multiplayer. [Collision queries](../dist/maps.js), [projectile collision](../dist/simulation.js), [tests](../tests/).
- The particle system reuses a fixed capacity pool of 760, reserves room for important effects and culls in camera space before sorting alpha particles. Wrecks stop contact updates when settled, then sink and expire. [Particles](../dist/particles.js), [particle rendering](../dist/render.js), [wrecks](../dist/wrecks.js).
- The repository already has correctness fixtures. The new benchmark measures an offline subset under Node, supplements those fixtures and does not change runtime JS. It is an initial baseline for controlled comparisons. [Benchmark runner](../benchmarks/engine-baseline.cjs).

## Reproduce the baseline

Run from the Git checkout root. The runner automatically selects the checked-out runtime layout. Set `IRON_RUNTIME` to an alternate runtime directory for comparisons.

```bash
node benchmarks/engine-baseline.cjs BEN-010 40 1920x1080
node benchmarks/engine-baseline.cjs BEN-013 40 1920x1080
node benchmarks/engine-baseline.cjs BEN-014 40 1920x1080
node benchmarks/engine-baseline.cjs BEN-016 40 1920x1080
node benchmarks/engine-baseline.cjs BEN-018 6 1920x1080
for size in 2560x1440 3440x1440 3840x2160; do
  node benchmarks/engine-baseline.cjs BEN-016 40 "$size"
done
node --test tests/*.cjs
```

The measured host exposed an AMD Ryzen AI Max+ 395 on x86-64 Linux 7.0.0-43-generic. Node was v20.20.2. The probe fixes DPR to 1, shader precision to supported highp, and maximum target dimensions to 4096. Tests ran with foreground load and thermals uncontrolled. Run A/B cases serially under comparable machine conditions. The reported snapshot is one timed pass per row, with the first 6 frames excluded from the steady frame distribution and separately captured first-frame data. Lifecycle samples are 6 cold map preparations, each followed by one frame, alternating campaigns in a single renderer. Nearest-rank P99 equals max at sample sizes of 40 and 6.

The Node VM executes the actual generator, selected simulation paths, geometry builders and renderer submission. The WebGL interface counts calls and logical bytes while returning synthetic capability responses. It performs no shader validation, rasterization, VSync or presentation. The harness executes a reduced mission frame rather than the browser DOM/HUD/RAF loop. Duration columns are elapsed wall time on the host while executing each CPU path. Percentiles summarize distinct spans and should not be added together.

Set `IRON_NATIVE_CONTEXT=1` to run the same scripts in Node's ordinary JavaScript context using the same command recorder. The isolated VM inflated some hot global lookups. A grass-packing trial based on aliases improved the isolated timings and produced no repeatable gain in the ordinary context, so it was discarded. Use the ordinary context for new CPU comparisons and keep the isolated mode for reproducing historical measurements. Both modes omit hardware draws and presentation.

| Fixture | Workload and scope |
|---|---|
| BEN-010 | Flat 4 × 4 km synthetic imported area, fixed camera. Includes terrain and streamed vegetation. |
| BEN-013 | Same map extent, 10,000 seeded rectangular building footprints and 101 straight roads. Camera at street level. A uniform grid provides repeatability. Real intersections, waterways and mixed roofs need another stored fixture. |
| BEN-014 | Same open terrain, camera/player advances 1.25 m per sample along a fixed path. A short streaming probe. Inputs, steering and simulation are outside this fixture. |
| BEN-016 | Campaign mission “Broken Signal”, explicit 1/60 s simulation steps, geometry for the player and four range-relevant vehicles in the sampled view, seeded smoke. Inspection-only baseline for a small combined workload. |
| BEN-018 | Alternates “Broken Signal” and “Flood Zone”. One renderer retains shared assets across maps and loads cold vegetation each time. Covers logical buffer lifetime, with renderer creation/disposal and long soak to follow. |

## Measured results

All first tables use a **1920 × 1080** logical drawing size. MiB uses 1,048,576 bytes; counts include main, shadow, reflection and post-processing submissions. Static triangles are stored across LOD ranges and are a different quantity from submitted triangles.

| Fixture | Adapter (ms) | Terrain build (ms) | Renderer prepare (ms) | Static chunks | Stored triangles | Static upload (MiB) | First frame CPU (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BEN-010 | 136.78 | 1678.99 | 52.34 | 3623 | 618662 | 92.04 | 5356.02 |
| BEN-013 | 253.60 | 2559.46 | 74.72 | 4371 | 694653 | 103.35 | 1883.79 |
| BEN-014 | 129.58 | 1697.61 | 49.06 | 3623 | 618662 | 92.04 | 5341.08 |
| BEN-016 | 0.00 | 1137.11 | 14.52 | 518 | 330955 | 49.24 | 3573.21 |
| BEN-018 | 0.00 | 1140.16 | 13.98 | 518 | 330955 | 49.24 | 3594.72 |

### Timed CPU paths

Browser presentation and GPU timing are **unavailable**. BEN-018 is cold-frame data, shown separately in the lifecycle results.

| Fixture | CPU P50 (ms) | CPU P95 (ms) | CPU P99 (ms) | CPU max (ms) | Simulation P50 (ms) | Scene assembly P50 (ms) | Render submission P50 (ms) | Grass P95 (ms) | Forest P95 (ms) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| BEN-010 | 17.15 | 18.09 | 20.81 | 20.81 | — | 16.40 | 0.67 | 0.004 | 0.603 |
| BEN-013 | 17.12 | 17.56 | 17.73 | 17.73 | — | 16.42 | 0.69 | 0.003 | 0.415 |
| BEN-014 | 26.83 | 414.44 | 586.19 | 586.19 | — | 16.53 | 10.06 | 365.428 | 32.124 |
| BEN-016 | 22.77 | 23.61 | 24.13 | 24.13 | 0.128 | 21.53 | 1.13 | 0.004 | 0.403 |

In BEN-014 the grass span reached **562.63 ms** in the slowest grass refresh. The BEN-010 first frame spent 4242.28 ms in grass work and 1080.95 ms in forest work. This highlights cold initialization and traversal costs in the proxy.

| Fixture | Draw calls P50/P95 | Submitted triangles P50/P95 | Upload MiB P50/P95/max | Logical buffers MiB max | Color textures MiB max | Depth buffers MiB max | Final Node RSS MiB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| BEN-010 | 237/237 | 331456/331456 | 3.69/3.69/3.69 | 127.94 | 27.36 | 12.69 | 259.01 |
| BEN-013 | 327/327 | 168909/168909 | 3.69/3.69/3.69 | 116.55 | 27.36 | 12.69 | 295.17 |
| BEN-014 | 243/249 | 343019/351786 | 3.77/20.40/28.06 | 135.18 | 27.36 | 12.69 | 273.88 |
| BEN-016 | 605/605 | 536438/536442 | 10.50/10.50/10.50 | 83.61 | 27.36 | 12.69 | 221.19 |

### Resource lifecycle and resolution sweep

BEN-018 logical buffers after each of six load/render cycles measured **83.61, 105.03, 83.61, 105.03, 83.61, 105.03 MiB** respectively. Color and depth remained at 27.36 and 12.69 MiB. Cold render CPU work ranged across alternating workloads, with P50 **3594.72 ms** and max **6443.66 ms**. Endpoint Node RSS was 407.88 MiB. This is a replacement check within one renderer and cannot demonstrate absence of leaks across contexts or long sessions.

BEN-016 was exercised at all four requested target sizes in the proxy. The numbers below measure the effect on logical render targets and CPU submission only.

| Viewport | CPU P50 (ms) | CPU P95 (ms) | Draw calls P50 | Color targets and textures (MiB) | Depth (MiB) |
| --- | --- | --- | --- | --- | --- |
| 1920 × 1080 | 22.77 | 23.61 | 605 | 27.36 | 12.69 |
| 2560 × 1440 | 22.89 | 23.84 | 605 | 34.86 | 16.05 |
| 3440 × 1440 | 23.00 | 24.32 | 655 | 40.30 | 18.47 |
| 3840 × 2160 | 23.03 | 24.23 | 605 | 55.44 | 25.24 |

## Findings

1. **Moving-camera CPU stalls are concentrated in grass renewal.** BEN-014 attributed hundreds of milliseconds in the Node proxy to `GrassCoverField.update` on tile changes. The same fixture has nearly zero warm grass cost on unchanged camera cells. Its upload spikes are much larger than the forest static-upload counters. The code creates and packs missed grass tiles, then rewrites the combined window from all retained tile payloads. Tile generation and full-layer copies/uploads are separate optimization candidates. [Grass field](../dist/maps.js), [render uploads](../dist/render.js).
2. **Static load scales with the whole map.** Synthetic 4 km terrain and the 10,000-building city allocate large static uploads up front, regardless of the initial view. Terrain chunk construction, city extrusion and copying arrays into the combined GPU layout are separate costs. Measure retained CPU data and peak temporary arrays in a browser before picking page ownership or a new format. [Terrain construction](../dist/maps.js), [static upload](../dist/render.js).
3. **Dynamic geometry assembly is the warm CPU proxy hotspot.** BEN-016 assembly consumed most of its measured warm CPU frame cost and uploaded about 10.5 MiB per sample. The fixture regenerates vehicle transforms/geometry. Production also builds effects, terrain-clipped wrecks and HUD/radar work, which need independent instrumentation. The estimates are informative for ranking candidate work; actual browser time and driver costs require direct measurement. [Game render path](../dist/game.js), [vehicle geometry](../dist/world.js).
4. **GPU pass suspects need measurement.** The renderer redraws a directional shadow map and, with a reflection target, generates a reflected scene. Alpha foliage, smoke, the broad forward shader and full-resolution scene/post-processing can be fill-rate or bandwidth costs. Submission counts and target sizes establish the workload. GPU severity and CPU/GPU classification remain unavailable. Try per-pass GPU timestamps and controlled resolution A/B before proposing occlusion, a depth prepass or new backend. [Render passes](../dist/render.js).
5. **Current memory evidence is logical and bounded in scope.** The lifecycle run repeated the same per-map logical bytes across three pairs. This checks replacement in a reused renderer. Actual allocations, context lifetime, import/decode memory, long-run RSS growth and fragmentation require a dedicated soak. The forest cache budget applies to one renderer and is enforced after rendering. [Renderer lifecycle](../dist/render.js).

## Measurement limits and missing data

| Metric or workload | Availability |
|---|---|
| Presented average FPS and actual browser frame P50/P95/P99/max | **Unavailable**. Browser execution was blocked in the shell environment, and the command-counting runner has no presentation. CPU path percentiles above are a separate quantity. |
| GPU frame time, per-pass time, GPU residency and overdraw | **Unavailable**. Request asynchronous hardware samples in a real browser. Logical bytes omit driver padding, implicit browser framebuffer storage and MSAA. |
| Draw calls and submitted triangles | Measured for the fixture passes through WebGL API counters. GPU-visible, lit, shaded or rasterized triangle counts are unavailable. |
| Memory consumption | Node final process RSS and current logical GPU buffer/texture/renderbuffer estimates measured. Browser peak memory, sustained growth and leak verdict unavailable. |
| Resource loading latency | Offline adapter, terrain generation, renderer preparation and first-frame CPU measured. CDN/network/decode pipeline, shader compilation, GPU transfers and complete browser time-to-interactive unavailable. |
| Physics and AI individually | **Unavailable**. A combined JS simulation step is measured only in BEN-016/018. Synthetic BEN-010/013/014 skips authoritative physics. |
| Streaming stalls | CPU proxy for a short path, with grass and forest spans and uploads. Browser long tasks, real frames and sustained streaming behavior unavailable. |
| Benchmarks not run | BEN-001–009, BEN-011–012, BEN-015 and BEN-017. Some exceed production constraints. See their fixture specifications/gates in the [audit](ENGINE-OPTIMIZATION-AUDIT.md). |
| Performance regressions | Automated pass/fail thresholds are **unavailable** pending repeatability data from real target hardware. The test runner checks engine correctness. |

First browser capture should use the current WebGL path at the four requested sizes, on at least two representative hardware tiers. Collect raw animation-frame intervals and opt-in CPU spans, retain counters by pass and make GPU timing optional. Poll valid query results asynchronously and record capabilities and disjoint samples in the export. [Khronos timing extension](https://registry.khronos.org/webgl/extensions/EXT_disjoint_timer_query/), [implementation roadmap](ENGINE-OPTIMIZATION-ROADMAP.md).

## Phase 1 browser capture

Open the game with `?perf=1` appended to the launcher URL. This also works with a local `file:` launcher. Select **Start recording**, play the same route or repeat the same editor operation, then select **Stop recording** and **Export recording as JSON**. The capture stops automatically after 600 recorded frames. GPU query results can arrive after capture stops. The export control enables when pending queries finish or reach their timeout. Game frame intervals use the animation frame timestamps, with gaps dropped across scene switches, pauses and hidden tabs. Editor frames are demand-driven. Editor intervals describe time between redraws and the export leaves editor FPS empty.

Use the console for a custom capture length or repeatable label.

```js
ironPerformance.start({frames: 900, label: "BEN-014 — straight route"});
ironPerformance.stop();
ironPerformance.report();
ironPerformance.download();
```

| JSON field | Meaning |
|---|---|
| `buildScripts`, `userAgent` | Versioned script paths and browser identifier. Add GPU/driver and operating conditions to the benchmark notes when collecting hardware samples. |
| `frames[].source`, `mode`, `seed`, `camera`, `viewport` | Distinguish the editor, campaign, map test and co-op, and record the drawing size and sampled camera. The capture records poses for comparison. An input replay must be supplied separately for deterministic browser runs. |
| `summary.game`, `intervalMs` | Sample count, mean FPS and nearest-rank P50/P95/P99/max for game frame intervals. CPU spans are independent of presentation. |
| `cpu`, `events` | Game update, AI, player/projectile phase, mesh assembly, render submission, HUD, grass update and editor overlay timings where applicable. AI time includes enemy movement/collision. The player/projectile span can include the campaign aim/camera callback. Guests without a local authoritative step leave AI and physics timings empty. Cold terrain builds, program setup and static uploads are separate events when capture is armed early. |
| `passes` | Shadow, reflection, scene and post draw calls, submitted triangles, LODs, visibility and CPU/GPU spans. Culled counts have family/pass scope. Static rejection counts use the quadtree population. Forest rejection and cache counts use the candidate tile window. |
| `uploads`, `resources`, `counts` | Logical vertex buffer upload calls/bytes, geometry payload sizes, estimated color/depth storage, selected CPU scratch sizes, vegetation cache activity, live entities and Canvas faces. No driver allocation, MSAA storage, complete heap or GC attribution is included. |
| `gpuCapability`, `gpuStatus` | Optional WebGL 1 timer-query path. Null durations indicate unsupported, pending, expired, unavailable or disjoint/context-lost samples. Canvas 2D reports CPU spans and faces. |

The opt-in path keeps at most 2,400 frame records, 120 preparation events and 96 outstanding GPU queries per context. The default launcher has no capture controls, active recording or timer queries. Activate the console API only for a deliberate measurement. [Capture implementation](../dist/performance.js), [render counters](../dist/render.js), [fixture and accounting check](../benchmarks/engine-baseline.cjs).

Use this A/B command to reconcile every reported WebGL draw, submitted triangle and buffer upload in the Node fixture against an independent command recorder.

```bash
node benchmarks/engine-baseline.cjs BEN-016 40
IRON_CAPTURE=1 node benchmarks/engine-baseline.cjs BEN-016 40
```

A 40-frame Node A/B smoke run recorded median **605 draws, 536,438 submitted triangles and 11,007,840 uploaded bytes** in both configurations. Approximate CPU medians of **23.00 ms off** and **23.32 ms on** came from a single pair of runs. The pair verifies command accounting. The browser overhead gate, GPU timer validation against a real driver, and the complete deterministic browser benchmark matrix remain open. Firefox could not start in the audit environment. [Phase 1 acceptance criteria](ENGINE-OPTIMIZATION-ROADMAP.md#1-performance-instrumentation).

## Phase 2 A/B — direct packed grass generation

The first optimization targets CPU work on a missed grass tile. `GrassTileMesh` writes the existing 24-byte vertex layout directly and reuses the packed corners shared by the blade's triangles. Previously the grass generator built an intermediate floating-point mesh, computed bounds separately and then repacked it for upload. The current generator keeps the same seed, density, LOD, culling bounds and shader inputs. [Grass builder](../dist/maps.js).

BEN-014, 1920 × 1080, 40 sampled frames per run, five runs per variant on the same host. The values below are medians of the per-run statistics. The pre-change snapshot includes Phase 1 browser instrumentation with capture disabled. Use `IRON_RUNTIME=<previous-runtime> node benchmarks/engine-baseline.cjs BEN-014 40` for the previous snapshot and `node benchmarks/engine-baseline.cjs BEN-014 40` for the updated checkout.

| Runtime | Script SHA-256 |
|---|---|
| Before | `bb0ff09cbc5601f54091d700537fa8f67d357f48ff23e00817217b82d0608bfa` |
| After | `9b2449ce3e8cb4ad699b11d2242cb3e8975a33aa72af076cc70dbfdb01a0dd57` |

| Metric | Before | After | Change |
|---|---:|---:|---:|
| Whole sample CPU P50 | 26.93 ms | 26.96 ms | +0.1% |
| Whole sample CPU P95 | 412.76 ms | 320.72 ms | -22.3% |
| Whole sample CPU P99 | 592.15 ms | 477.30 ms | -19.4% |
| Grass CPU P95 | 363.55 ms | 271.39 ms | -25.3% |
| Grass CPU maximum | 566.83 ms | 453.00 ms | -20.1% |
| First-frame grass CPU | 4213.02 ms | 3424.69 ms | -18.7% |

At P95 both builds submitted 249 draws and 351,786 triangles, with 21,388,176 uploaded bytes. The data-movement cost of rebuilding the combined grass window remains a separate candidate. Moving-camera P95 improved in the Node CPU proxy. Browser FPS and real GPU timings remain unmeasured.

Parity checks compared packed bytes, vertex counts and bounds across 100 tiles covering four campaigns and a synthetic city, including near/far grass, wet areas and map edges. Four paired surfaceless OpenGL ES captures matched pixel for pixel in the generated image outputs, including campaign tracked/hover and city gameplay/editor camera fixtures. Automated tests retain golden buffers for both city grass LODs. A telemetry-armed BEN-014 run also reconciled reported draw, triangle and upload counts with the independent recorder. [Grass tests](../tests/city-map.cjs), [benchmark runner](../benchmarks/engine-baseline.cjs).

## Phase 2 A/B — resident grass buffer ranges

Each grass LOD keeps a shared WebGL vertex buffer. Camera movement retains resident ranges and uploads entering tiles with `bufferSubData`. The allocator places new ranges in gaps. A buffer rebuild handles growth or fragmentation. Growth targets 24% reserve above the active vertex count, rounded up to whole vertices. The existing capacity is retained during camera movement. The renderer releases both buffers on map preparation. The CPU keeps the tile payloads and no longer retains a second copy of the complete packed window. Draw ranges still follow the original tile sequence. [Grass tile window](../dist/maps.js), [buffer implementation](../dist/render.js).

Measured with five serial before/after pairs of BEN-014 at 1920 × 1080 and 40 sampled frames. Values are medians of the per-run statistics. Allocation of empty buffer storage is tracked separately from bytes supplied by JavaScript. Repeat the comparison with `IRON_RUNTIME=<previous-runtime> node benchmarks/engine-baseline.cjs BEN-014 40` and `node benchmarks/engine-baseline.cjs BEN-014 40`.

| Runtime | Script SHA-256 |
|---|---|
| Before | `9b2449ce3e8cb4ad699b11d2242cb3e8975a33aa72af076cc70dbfdb01a0dd57` |
| After | `b1efc90fe3bf74d075dbf4a12bd906c0d706db0654de6564e935a2b27ce2fd28` |

| Metric | Whole-window upload | Resident ranges | Change |
|---|---:|---:|---:|
| Grass bytes over 40 sampled frames | 104.94 MiB | 13.40 MiB | -87.2% |
| All vertex uploads per frame P95 | 20.40 MiB | 6.11 MiB | -70.1% |
| All vertex uploads per frame maximum | 28.06 MiB | 6.83 MiB | -75.7% |
| Vertex buffer upload calls per frame P95 | 5.00 calls | 14.00 calls | +180.0% |
| Logical vertex buffers at peak | 135.18 MiB | 137.78 MiB | +1.9% |
| CPU frame P95 | 320.34 ms | 318.82 ms | -0.5% |

Submitted draws and triangles matched at P95. The steady run used subrange writes without a buffer rebuild after warm-up. Uploads became smaller and more frequent, and the renderer used extra logical GPU buffer capacity. BEN-014 measures submitted bytes through a command recorder. Driver synchronization, real GPU time and browser FPS remain unavailable.

The allocator tests cover reused ranges, reverse motion, fragmented storage, empty windows, growth and byte-accurate draw offsets. Offscreen OpenGL ES renders matched in campaign tracked/hover and city street, editor and return views. A telemetry-armed BEN-014 run reconciled the aggregate counters and grass bytes with the independent recorder. An armed BEN-018 run repeated the same logical buffer totals over three pairs of alternating map loads. [Allocator tests](../tests/grass-streaming.cjs), [benchmark runner](../benchmarks/engine-baseline.cjs).

## Phase 2 A/B — cull model meshes before assembly

The game checks conservative bounds for remote vehicles, enemies, objectives and supply crates before assembling their meshes. An object qualifies if its bound intersects the main camera, the reflected camera, or the shadow-map volume. Bounds and projection tests run only in render selection. The engine submits the remaining geometry through the existing dynamic batch. Canvas 2D checks its main camera. The existing distance gates and LOD selection apply alongside the new geometric test. [Game selection](../dist/game.js), [model bounds](../dist/world.js), [pass volumes](../dist/render.js), [sphere-plane test](../dist/spatial.js).

This measurement uses the opt-in camera sweep in BEN-016. The campaign advances with the same deterministic inputs and the fixture rotates from a nearly fixed cockpit position. The sampled dynamic model set includes the player, enemies, objectives and supplies. Model payload excludes destructible props and effects; total uploads include those resources. The vehicle and target LODs in this fixture are fixed for the benchmark, while the actual game continues selecting LOD by distance. Each side ran five times at 1920 × 1080 with six warm-up frames and 40 measured frames. The table shows medians of the per-run statistics.

```bash
IRON_CAMERA_SWEEP=1 IRON_RUNTIME=<previous-runtime> node benchmarks/engine-baseline.cjs BEN-016 40
IRON_CAMERA_SWEEP=1 node benchmarks/engine-baseline.cjs BEN-016 40
IRON_CAMERA_SWEEP=1 IRON_CAPTURE=1 node benchmarks/engine-baseline.cjs BEN-016 40
```

| Runtime | Script SHA-256 |
|---|---|
| Before | `b1efc90fe3bf74d075dbf4a12bd906c0d706db0654de6564e935a2b27ce2fd28` |
| After | `13b1f9c2ff853aaa88530ac80d187f3961cec561c62a65da9eea4669740c562f` |

| Metric | Distance checks | Distance and view checks | Change |
|---|---:|---:|---:|
| Models assembled per frame | 9.00 models | 5.62 models | -37.5% |
| Model vertex payload per frame | 9.64 MiB | 7.96 MiB | -17.5% |
| Total vertex uploads per frame | 10.74 MiB | 9.06 MiB | -15.7% |
| Submitted triangles per frame P50 | 481,906.00 triangles | 453,280.00 triangles | -5.9% |
| CPU scene assembly P50 | 22.32 ms | 21.03 ms | -5.8% |
| CPU scene assembly P95 | 22.77 ms | 22.81 ms | +0.2% |
| Whole sample CPU P95 | 132.28 ms | 130.20 ms | -1.6% |

The gain is in geometry preparation and upload volume. Whole-frame Node CPU changes were small and this benchmark cannot infer browser FPS or GPU frame time. Tests cover a caster outside both camera frusta, an object visible only in the reflection, projected edge contacts, and bounds against generated models at multiple LODs and poses. Four paired surfaceless OpenGL ES renders used the actual game mesh assembly path and matched across tracked, hover, cockpit and water scenes. A telemetry-armed benchmark reconciled draw counts, triangles and uploads with the independent recorder. [Visibility tests](../tests/entity-visibility.cjs), [benchmark runner](../benchmarks/engine-baseline.cjs).

## Phase 2 A/B — conditional planar reflections

The main pass samples planar reflections for water and for the legacy pavement material near the reflection plane. Imported asphalt uses its own shading. During static terrain preparation, the renderer registers bounds from triangles that can sample the reflection. The frame checks those bounds against the main frustum and the pavement height band. Dynamic data with unknown receiver coverage, an editor drag, and mediump fragment precision use the conservative full pass. The reflection target is created on first demand, retained across skipped frames, and refreshed before the main view samples it after a camera turn or resize. [Renderer](../dist/render.js), [mission rendering](../dist/game.js), [editor rendering](../dist/map-preview.js).

BEN-010 uses an open dry city fixture. Its optional turn variant adds a synthetic pond and turns the camera toward and away from it every five frames. Geometry and draw-call statistics are medians of five runs per variant, at 1920 × 1080 with six warm-up frames and 40 measured frames. The dry baseline produced a reflection pass in every sampled frame, as did the turn baseline.

```bash
IRON_RUNTIME=/path/to/baseline-runtime node benchmarks/engine-baseline.cjs BEN-010 40
node benchmarks/engine-baseline.cjs BEN-010 40
IRON_RUNTIME=/path/to/baseline-runtime IRON_REFLECTION_TURN=1 node benchmarks/engine-baseline.cjs BEN-010 40
IRON_REFLECTION_TURN=1 node benchmarks/engine-baseline.cjs BEN-010 40
IRON_REFLECTION_TURN=1 IRON_CAPTURE=1 node benchmarks/engine-baseline.cjs BEN-010 40
```

| Runtime | Script SHA-256 |
|---|---|
| Before | `13b1f9c2ff853aaa88530ac80d187f3961cec561c62a65da9eea4669740c562f` |
| After | `36f043c51a5490f56efd12b42804271bf4901ba640fe163f31cc996d0fed5cb3` |

| Fixture | Variant | Reflection passes out of 40 | Mean total draw calls | Mean submitted triangles |
|---|---|---:|---:|---:|
| Dry | Before | 40 | 237.0 | 331,456.0 |
| Dry | After | 0 | 179.0 | 279,835.0 |
| Turn | Before | 40 | 229.5 | 306,427.5 |
| Turn | After | 20 | 199.0 | 279,951.0 |

The dry fixture used **2.19 MiB** less estimated color/depth target storage. The pond fixture reused the allocated target when turning away. These are command and logical storage counts. Real GPU frame time and browser FPS remain unmeasured.

Seven paired raw PNG renders from surfaceless OpenGL ES matched pixel for pixel. They covered pond visibility, facing away, returning to the pond, and four campaign views with tracked driving, hover, cockpit and water. Tests cover water, lava, asphalt, pavement far from the reflection plane, dynamic receivers, target reuse, resize and the mediump fallback. A telemetry-armed pond run reconciled the reflection pass and geometry counters. [Reflection tests](../tests/reflection-visibility.cjs), [benchmark runner](../benchmarks/engine-baseline.cjs).

## Phase 3 A/B — segment traversal for static collision queries

The previous broad phase visited every bucket in the rectangle between the start and end of a segment. The new query intersects the segment with each X column and visits the Z interval within that column. It includes both adjacent cells on interior grid boundaries. Short rectangles retain the simple scan. Hull overlap keeps an area query because a moving vehicle can contact a corner outside the segment joining opposite corners. Exact hit tests remain ray-box and city footprint/roof intersections. When two static objects have the same nearest distance, the mission checks that rectangle again to preserve the original contact order. Audio occlusion, blast occlusion and editor reachability use the same segment query. [Static grid](../dist/maps.js), [hit and hull tests](../dist/simulation.js), [audio](../dist/game.js), [editor route checks](../dist/map-analysis.js).

The offline Node fixture indexes 10,000 synthetic city obstacles. It mixes boxes, slanted building footprints and inactive scenery. Each variant ran 512 warm-up queries and measured 4,096 seeded segments, five runs per scenario. The short case uses 1.5 m segments. The diagonal case uses 144–186 m segments within the game's existing high range. The 800–1,020 m case probes scaling only. The table shows medians of aggregate CPU timings. The scenery trace includes real narrow-phase tests and contact selection, using a fixture with no units or terrain hits. This benchmark does not measure renderer cost or browser frame rate.

```bash
node benchmarks/spatial-ray.cjs diagonal
node benchmarks/spatial-ray.cjs short
node benchmarks/spatial-ray.cjs stress
IRON_RUNTIME=/path/to/baseline-runtime node benchmarks/spatial-ray.cjs diagonal
```

| Runtime | Script SHA-256 |
|---|---|
| Before | `965a11050e2189f14400fcc8400d8821045a182c522db12ae858144d09680800` |
| After | `f7ce498a72e779c747f1c7b0323567f1181b6bb89cf049b9d49b4cce7aa0221e` |

| Fixture | Traversal | Mean bucket lookups per query | Mean candidates per query | Broad phase, 4,096 queries (ms) | Scenery trace, 4,096 segments (ms) |
|---|---|---:|---:|---:|---:|
| Short | Rectangle | 1.09 | 2.69 | 10.41 | 22.43 |
| Short | Segment | 1.09 | 2.69 | 8.59 | 21.56 |
| Diagonal | Rectangle | 30.10 | 38.45 | 52.63 | 229.59 |
| Diagonal | Segment | 9.97 | 17.34 | 35.19 | 125.22 |
| Stress | Rectangle | 660.42 | 697.85 | 807.10 | 3541.88 |
| Stress | Segment | 50.40 | 82.59 | 138.55 | 498.76 |

Contact digests matched between variants for all three scenarios. The digest includes the hit point, surface normal and scenery ID. A separate exact-intersection oracle checked candidate coverage across 1,000 seeded and boundary cases, including negative coordinates, both directions, vertical and zero-length segments, sloped roofs and already-destroyed props. Regression tests also cover coincident static hits and a hull contacting the corner of its rectangular search area. [Spatial tests](../tests/spatial-ray.cjs), [benchmark runner](../benchmarks/spatial-ray.cjs).

## Phase 3 A/B — broad-phase filtering for moving actors

Dynamic hit queries screen each target and vehicle against a conservative sphere enclosing its collision boxes. The test uses the current pose, including hover, jumping and sinking, and the segment up to the nearest contact already found. A small allowance covers local direction components that the box test treats as parallel. Exact box intersections, team selection, the sequence of contact tests and excluded objects use the existing behavior. The scan remains linear in the actor count. It requires no new spatial index, pose cache or rebuild. [Simulation](../dist/simulation.js).

The seeded Node fixture cycles through eight pose snapshots and 768 queries per run. It includes rotated and tilted hulls, yawed turrets, tracked and hover variants, objectives, destroyed units, excluded targets, scenery and queries against the supported four-player team. The 100/500/1,000 actor workloads exercise the entity counts specified in BEN-005–007 for hit queries. The 10-actor control represents a smaller load. Rows show medians of five runs per variant after 128 warm-up queries. Timings cover hit queries, not full vehicle simulation or browser rendering. Transform and box counts come from a separate instrumentation pass.

```bash
node benchmarks/actor-ray.cjs 10
node benchmarks/actor-ray.cjs 100
node benchmarks/actor-ray.cjs 500
node benchmarks/actor-ray.cjs 1000
IRON_RUNTIME=/path/to/baseline-runtime node benchmarks/actor-ray.cjs 1000
```

| Runtime | Script SHA-256 |
|---|---|
| Before | `30a752cb1288d6e2897c0961d34725caa4a1f31b66b810750c529f6dbcecf99e` |
| After | `1306b4257e734fc7062a0f5f6a8669cc742e98765cc2af9ddae2a5c60537260a` |

| Enemies per snapshot | Before (ms) | After (ms) | Change | Vehicle basis builds | Box tests | Hits |
|---|---:|---:|---:|---:|---:|---:|
| 10 | 39.44 | 13.73 | -65.2% | 6,389 → 345 | 25,415 → 1,034 | 316 |
| 100 | 254.37 | 71.29 | -72.0% | 62,165 → 669 | 136,986 → 1,742 | 372 |
| 500 | 1,171.11 | 297.52 | -74.6% | 310,130 → 1,801 | 632,915 → 3,977 | 463 |
| 1,000 | 2,335.18 | 576.05 | -75.3% | 620,594 → 2,837 | 1,253,836 → 6,044 | 542 |

Contact digests matched on all four workloads. Each digest includes the hit point, normal, unit and prop IDs, surface and structure flag. Tests cover tied dynamic contacts, exclusion, movement between calls, a zero-length segment, nearer terrain, a grazing objective hit and a grazing hit on a tilted player turret. Any future dynamic index should be compared against this filtered linear scan, including updates from moving actors. [Spatial tests](../tests/spatial-ray.cjs), [actor query benchmark](../benchmarks/actor-ray.cjs).

The static-only control repeated the short and diagonal fixtures five times with the same before/after builds. Trace medians moved from 20.86 ms to 20.61 ms for short queries and from 119.33 ms to 121.07 ms for diagonal queries. Contact digests agreed in both controls. [Static query benchmark](../benchmarks/spatial-ray.cjs).

## Phase 4 A/B — reuse adjacent vehicle normal lengths

A CPU profile of the warm BEN-016 fixture attributed 1.76 seconds of 5.88 sampled seconds to `scaleTankSection`. The scaling pass now reuses the length when consecutive vertices have the same transformed normal. Each scale operation starts with a fresh cache. Position, normal arithmetic and vertex order are preserved. [Vehicle geometry](../dist/world.js), [normal regression test](../tests/entity-visibility.cjs).

Five serial A/B pairs per camera case used 1920 × 1080, six warm-up frames and 40 measured frames. The table shows medians of the per-run percentiles. The CPU timing is from the Node command recorder.

| Camera | Metric | Before | After | Change |
|---|---|---:|---:|---:|
| Fixed | Scene assembly P50 | 21.92 ms | 17.89 ms | −18.4% |
| Fixed | Scene assembly P95 | 22.48 ms | 18.38 ms | −18.2% |
| Fixed | Whole sample CPU P50 | 23.29 ms | 19.19 ms | −17.6% |
| Fixed | Whole sample CPU P95 | 24.14 ms | 20.06 ms | −16.9% |
| Sweep | Scene assembly P50 | 21.13 ms | 17.12 ms | −19.0% |
| Sweep | Scene assembly P95 | 22.33 ms | 18.49 ms | −17.2% |
| Sweep | Whole sample CPU P50 | 23.85 ms | 19.65 ms | −17.6% |
| Sweep | Whole sample CPU P95 | 130.92 ms | 126.05 ms | −3.7% |

The script fingerprints are `12f3364d72619fae5e8ab3ed56d28acc131d2ec13bcaaa5ad9b1c1fdfd720f18` before and `f6b1ed999fae3936c153aea73442ba3735dcfa61f2ce1baa43ea6b69e12ed780` after. Draw calls, submitted triangles and uploaded bytes matched. Four pairs of OpenGL ES renders matched pixel for pixel in tracked, hover, cockpit and water views. Shader compilation and submission were exercised through Mesa software rasterization. A separate generated-enemy append prototype improved assembly P50 by about 1% in an initial pair and was set aside before a full trial.

```bash
node benchmarks/engine-baseline.cjs BEN-016 40
IRON_CAMERA_SWEEP=1 node benchmarks/engine-baseline.cjs BEN-016 40
IRON_RUNTIME=/path/to/previous-runtime node benchmarks/engine-baseline.cjs BEN-016 40
IRON_CAMERA_SWEEP=1 IRON_GEOMETRY_DIGEST=1 node benchmarks/engine-baseline.cjs BEN-016 40
```

The two camera-sweep runs produced the same vertex-upload digest. The payloads generated through the gallery entry point also matched for the tracked and hover player models and the seeded enemy catalogue. Use the optional digest for parity runs, since hashing is included in execution time. [Benchmark runner](../benchmarks/engine-baseline.cjs).

Five repeat pairs in the ordinary Node context measured scene-assembly P50 at **6.27 → 5.68 ms (−9.3%)** with the fixed camera and **6.06 → 5.38 ms (−11.2%)** with the sweep. The corresponding P95 gains were **10.6%** and **11.0%**. The difference between the two Node contexts limits what the original timing predicts for the browser.

The refreshed BEN-016 resolution sweep used one 40-frame telemetry-armed run per size. The independent recorder reconciled every sample. These timings cover CPU work in the fixture. The storage columns report logical color and depth allocations.

| Drawing size | CPU P50 | CPU P95 | Draw calls P50 | Color | Depth |
|---|---:|---:|---:|---:|---:|
| 1920 × 1080 | 18.83 ms | 19.71 ms | 605 | 27.36 MiB | 12.69 MiB |
| 2560 × 1440 | 19.07 ms | 20.91 ms | 605 | 34.86 MiB | 16.05 MiB |
| 3440 × 1440 | 19.03 ms | 20.03 ms | 655 | 40.30 MiB | 18.47 MiB |
| 3840 × 2160 | 19.18 ms | 19.70 ms | 605 | 55.44 MiB | 25.24 MiB |

## Phase 5 — static vertex inventory

The opt-in inventory counts the renderer's static ranges once per fixture, respecting reused arrays across LODs. Within each range it counts unique vertices using all 13 attributes with bitwise identity. The projection uses a 16-bit index per stored vertex occurrence and counts ranges that need wider indices separately. Every measured range fits 16-bit local indices.

| Fixture | Static vertex data | Projected indexed data | Projected savings |
|---|---:|---:|---:|
| BEN-010 open city | 92.04 MiB | 47.78 MiB | 48.1% |
| BEN-013 dense city | 103.35 MiB | 54.35 MiB | 47.4% |
| BEN-016 campaign | 49.24 MiB | 32.87 MiB | 33.2% |

Dense-city ground alone projects from 13.12 MiB to 4.31 MiB. Dense-city vegetation projects from 55.70 MiB to 30.65 MiB. These estimates count steady payload bytes before driver allocation and exclude conversion work, transient storage and any submission cost from changing the current shared-buffer ranges. Use a prototype with measured load and submission costs before enabling indexed storage. [Benchmark runner](../benchmarks/engine-baseline.cjs).

```bash
for fixture in BEN-010 BEN-013 BEN-016; do
  IRON_STATIC_INVENTORY=1 node benchmarks/engine-baseline.cjs "$fixture" 8
done
```

### A/B — indexed static terrain

The experimental path uses the 13 original attributes and deduplicates within each existing range. A shared vertex buffer and one globally addressed 32-bit index buffer let the renderer merge adjacent draw ranges as before. The same geometry serves the main view, shadows and reflections. A capable WebGL 1 renderer can opt in with `?indexedTerrain=1`. The usual launcher and contexts without `OES_element_index_uint` use the existing array draws. [Renderer](../dist/render.js), [index tests](../tests/indexed-terrain.cjs).

Five matched pairs per fixture used 1920 × 1080 in the ordinary Node context, with six warm-up frames and 40 measured frames. The rows use medians of the per-run measurements. Both modes used runtime `e490b98999d4917b2574fd528d301627dde80e7cfff7ba48824bc155b4aff381`.

| Fixture | Static upload, before → indexed | Renderer preparation, before → indexed | Warm CPU P95, before → indexed | Draw calls P50 |
|---|---:|---:|---:|---:|
| BEN-010 open city | 92.04 → 51.32 MiB (−44.2%) | 34.97 → 97.52 ms | 4.86 → 4.77 ms | 179 |
| BEN-013 dense city | 103.35 → 58.33 MiB (−43.6%) | 44.74 → 119.48 ms | 5.04 → 4.87 ms | 224 |
| BEN-016 campaign | 49.24 → 34.76 MiB (−29.4%) | 16.71 → 56.53 ms | 7.01 → 7.05 ms | 605 |

Submitted triangle totals matched. Additional preparation took roughly 40–75 ms in the recorder. The estimated staging arrays, including unique vertices and index storage, peaked at 54.77, 62.24 and 37.47 MiB respectively. The estimate excludes source terrain arrays and garbage awaiting collection. CPU readings cover the command recorder and omit driver transfer and rasterization.

#### Indexed preparation follow-up

The full-attribute comparison now checks the attributes directly and spreads vertices at seams by including normals and material in the hash. It still compares all 13 raw words before reusing a vertex. Five alternating pairs in the ordinary Node context used the opt-in indexed path for both sides. The previous hash measured 94.04, 118.94 and 56.07 ms of median renderer preparation for the open city, dense city and campaign. The updated hash measured 87.64, 108.68 and 49.68 ms, respectively. Static upload and estimated staging bytes matched in each fixture.

The measurement isolates the index change on runtimes `b64d6278a25dfeef70d018c1de36bd236fc456aace369b2af390543c56d191de` and `9694a6eb25c78fa162c72f210d634c07b73ac7da334a99fa28792c1efa11b40a`. The updated renderer remains opt-in while browser loading and physical GPU performance are unmeasured.

Software OpenGL ES renders matched pixel for pixel in seven views covering an imported city, editor height, a bridge, tracked and hover gameplay, cockpit and water. Expanding the indexed uploads reproduced every source vertex bit in one imported and two campaign maps. The six-load resource fixture measured stable logical buffer totals of 73.59 MiB and 99.32 MiB for the two alternating maps, down from 88.06 MiB and 113.73 MiB. The same fixture with the extension disabled matched the control's upload digest, logical storage and submission counts.

```bash
IRON_NATIVE_CONTEXT=1 node benchmarks/engine-baseline.cjs BEN-016 40
IRON_NATIVE_CONTEXT=1 IRON_INDEXED_TERRAIN=1 node benchmarks/engine-baseline.cjs BEN-016 40
IRON_CAPTURE=1 IRON_INDEXED_TERRAIN=1 IRON_UINT_INDICES=0 node benchmarks/engine-baseline.cjs BEN-018 6
```

In the game, combine `?perf=1&indexedTerrain=1` for telemetry with the experiment enabled. Each WebGL sample records the active format in `terrainFormat`, including fallback. The probe still needs a browser A/B on physical hardware before a default change.

### Repeatable browser A/B

The [benchmark page](../dist/benchmark.html) and the [Node recorder](../benchmarks/engine-baseline.cjs) share the same [scene and camera workload](../dist/benchmark-workload.js). The browser page exercises the WebGL renderer directly. Its timings exclude the normal mission HUD, audio and input handling. The Node runner reports the shared fixture fingerprint separately from the runtime fingerprint.

Open the page locally or on the existing local server and start a fresh run for each capture. These variants run the same 1080p camera sweep.

```text
benchmark.html?case=BEN-016&size=1920x1080&sweep=1
benchmark.html?case=BEN-016&size=1920x1080&sweep=1&indexedTerrain=1
```

The page also accepts `BEN-010` for open city, `BEN-013` for dense city, `BEN-014` for streaming, `BEN-015` for destruction and `BEN-018` for alternating map loads. On BEN-010, `sweep=1` turns toward and away from a pond. On BEN-014 it turns, reverses and teleports, and `water=1` adds water and a bridge to that route. Regular runs default to 60 warm-up and 300 measured frames. Set `warmup` and `frames` to change those counts. BEN-018 defaults to 30 loads with zero warm-up and reports load timings without a presentation FPS value. Choose `2560x1440`, `3440x1440` or `3840x2160` for the other target drawing sizes. Keep the tab visible and alternate control and indexed runs for at least five pairs. The export becomes available after GPU queries settle.

```bash
node benchmarks/compare-browser.cjs control-*.json -- indexed-*.json
```

The comparator checks script versions, browser and renderer identifiers, drawing size, camera poses, and per-pass draw and triangle counts. It reports per-run medians across the captures for raw frame intervals, CPU time, preparation, terrain payload and available GPU pass timings. Passes with unsupported, expired or disjoint timing remain visible as status counts. The GPU sum includes only frames with timings for every recorded pass. The local tests exercise the page and export comparison through a WebGL command recorder. Physical GPU timings are still required.

### Renderer instrumentation overhead

Use the timing-only control for the Phase 1 overhead target. Both variants record the same external workload CPU span and raw animation-frame intervals. The timing-only variant leaves per-pass counters and GPU queries disabled. Keep geometry mode, camera route, browser settings and drawing size fixed across the runs.

```text
benchmark.html?case=BEN-016&size=1920x1080&sweep=1&profileRenderer=0
benchmark.html?case=BEN-016&size=1920x1080&sweep=1
```

```bash
node benchmarks/compare-browser.cjs --renderer-overhead timing-*.json -- profiled-*.json
```

The comparator reports the change in median workload CPU time against the 3% target and pairs that result with the P95/P99 animation-frame measurements. Its overhead mode checks the camera and geometry layout. The command recorder also verified that both variants submit identical draw and triangle counts and that the timing-only run does not request the GPU timer extension.

## Phase 6 — streaming under camera turns and discontinuities

The optional BEN-014 sweep repeats an 80-frame route with forward movement, a right-angle turn, reversal and teleports to and from a distant cell. The 160-frame telemetry run reconciled the renderer's draws, triangles and uploads with the command recorder. It measured 46 grass-window changes, 183.38 MiB of cumulative grass uploads, a 400.52 ms grass CPU P95 and a 4,825.33 ms whole-sample maximum. This stresses render streaming in the command recorder with scripted camera movement. Physics and live presentation are outside the route. Large jumps remain an outstanding cost. [Benchmark runner](../benchmarks/engine-baseline.cjs).

BEN-018 completed 30 alternating map preparations in one renderer. Logical vertex buffers were stable per map across all 15 visits at 88.06 MiB for “Broken Signal” and 113.73 MiB for “Flood Zone”. Color and depth allocations were 27.36 MiB and 12.69 MiB on every visit. The fixture checks current logical ownership after map replacement. Browser context lifecycle, driver allocations and editor/gallery soak still require a real browser run.

```bash
IRON_STREAMING_SWEEP=1 IRON_CAPTURE=1 node benchmarks/engine-baseline.cjs BEN-014 160
IRON_CAPTURE=1 node benchmarks/engine-baseline.cjs BEN-018 30
```

### A/B — city feature lookups during grass generation

Grass height and placement repeatedly query roads, waterways and bridges. The city index now addresses cells by numeric column and row and scans the local bucket before the large-feature list. An index with no features returns immediately. Coverage bounds and visit order are preserved. [City feature index](../dist/city-map.js), [query regression tests](../tests/city-map.cjs).

Five serial pairs per fixture used the ordinary Node context, 1920 × 1080, six warm-up frames and 160 measured frames. The water fixture adds a shore, stream, bridge and roads to the same turn, reverse and teleport route. Rows show medians of the per-run percentiles.

| Route | Metric | Before | After | Change |
|---|---|---:|---:|---:|
| Dry city | Grass CPU P95 | 28.37 ms | 19.49 ms | −31.3% |
| Dry city | Grass CPU P99 | 269.14 ms | 179.91 ms | −33.2% |
| Dry city | Whole sample CPU P95 | 34.96 ms | 25.44 ms | −27.2% |
| City with water | Grass CPU P95 | 22.12 ms | 17.93 ms | −19.0% |
| City with water | Grass CPU P99 | 277.72 ms | 205.93 ms | −25.8% |
| City with water | Whole sample CPU P95 | 28.20 ms | 23.60 ms | −16.3% |

The script fingerprints are `f6b1ed999fae3936c153aea73442ba3735dcfa61f2ce1baa43ea6b69e12ed780` before and `956d2f0e64f65ae333665007643d79a14a3f4fc60c24c06d9a84cd62f766966d` after. Draw counts and upload volumes match. The wet route produced an identical buffer payload digest across all 166 frames, including warm-up. Three pairs of OpenGL ES software renders matched pixel for pixel in the street, editor-height and bridge views. The remaining P99 spikes occur after large camera jumps, when the renderer needs a new vegetation window. A recently used tile-cache trial was set aside pending a measured memory budget and evidence from representative gameplay routes.

The dense-city BEN-013 control used five pairs of 40-frame runs in the ordinary Node context. Median cold grass work moved from 125.83 to 87.56 ms. The warm whole-sample P95 stayed at roughly 4.9 ms with matching draw counts and uploads.

```bash
IRON_NATIVE_CONTEXT=1 IRON_STREAMING_SWEEP=1 node benchmarks/engine-baseline.cjs BEN-014 160
IRON_NATIVE_CONTEXT=1 IRON_STREAMING_SWEEP=1 IRON_STREAMING_WATER=1 node benchmarks/engine-baseline.cjs BEN-014 160
```

### A/B — retain recently visited grass tiles

Each terrain's near and far grass fields now keep exited tiles in a separate CPU cache. Each field retains at most 4 MiB of packed vertex payload and 128 entries, including empty tiles. A returning tile reuses its packed vertices and enters the normal upload and draw window. The range allocator keeps its existing lifecycle. Preparing a new terrain creates fresh fields and caches. [Grass field](../dist/maps.js), [cache and range tests](../tests/grass-streaming.cjs).

Five alternating pairs per route used the ordinary Node context, 1920 × 1080, six warm-up frames and 160 measured frames. The table shows medians of the per-run measurements.

| Route | Grass CPU P95, before → after | Whole sample CPU P95, before → after | Restored tiles |
|---|---:|---:|---:|
| Dry city, turn and return | 19.81 → 13.92 ms (−29.7%) | 26.23 → 20.65 ms | 137 |
| City with water, turn and return | 18.13 → 14.89 ms (−17.9%) | 24.23 → 22.43 ms | 168 |
| Straight route | 13.19 → 13.20 ms | 18.74 → 18.90 ms | 12 |

The two caches held at most 7.98 MiB of packed payload in these runs. The dry-route grass P99 remained at about 182 ms, and the water-route P99 moved from 210.30 to 194.32 ms. Unseen tiles still generate in the foreground. An indexed wet-route run produced the same vertex and index upload digest and the same draw counts as the control, with the retention and index preparation changes enabled together. Five software OpenGL ES view pairs matched pixel for pixel, including a bridge crossing and the return to the original street view. BEN-018 verified empty retained caches after map replacement and stable logical storage across six loads.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_STREAMING_SWEEP=1 node benchmarks/engine-baseline.cjs BEN-014 160
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_STREAMING_SWEEP=1 IRON_STREAMING_WATER=1 node benchmarks/engine-baseline.cjs BEN-014 160
```

### A/B — city ground height over water

The city height query now checks water coverage once before classifying a bridge, an authored crossing or island, or open water. The bridge calculation uses the shore distance directly after confirming coverage. The water plane, authored dry regions and bridge deck lift use their existing heights. [Ground grid](../dist/maps.js), [city geometry](../dist/city-map.js).

Five alternating pairs per route used the ordinary Node context, 1920 × 1080 and 160 measured frames. On the route with water, grass CPU P95 moved from **15.33 to 13.67 ms** and P99 from **200.50 to 178.44 ms**. Whole-sample CPU P95 moved from **22.08 to 20.74 ms** and P99 from **234.89 to 212.88 ms**. Dry-route grass CPU P95 moved from **13.87 to 13.47 ms**. The baseline runtime is `66f5eb10aebddf113690c783f774588578978d9406e7b701737cabe2a7620ad9` and the water-query runtime is `6b9031a607a7e0c4297431445354e7e7df5082f799f363de4cc8d3c744702bdf`. A separate terrain-axis lookup trial gave little additional benefit on the wet route and was set aside.

The indexed wet-route vertex and index upload digests matched. Five OpenGL ES software render pairs matched across the street, editor, bridge crossing and return viewpoints. The 60-second campaign and four-player co-op replays produced matching state digests. The city fixture also checks the authored crossing and island rules and bridge height.

Reusing the most recent collision-grid bucket while generating a grass tile was also measured against the updated water-query path. Wet-route grass P95 moved from 13.98 to 13.91 ms and P99 from 184.10 to 180.00 ms. Dry-route P95 moved from 13.32 to 13.00 ms. The added cache logic was set aside at these gains.

### A/B — prepare approaching grass tiles during browser idle work

The experimental renderer follows camera movement and predicts a cell up to six metres ahead. A queued browser idle callback can prepare one missing tile for that cell when the reported idle allowance is at least 4 ms. Active tiles and WebGL buffer ranges still come from the normal update. The existing per-layer cache caps cover prefetched tiles. Large jumps cancel the prediction, and terrain replacement cancels outstanding work. Missing active tiles are generated synchronously as before. [Scheduler](../dist/render.js), [field cache](../dist/maps.js), [streaming tests](../tests/grass-streaming.cjs).

Five alternating pairs per route used the ordinary Node context at 1920 × 1080 with six warm-up frames. The straight and wet routes captured 160 frames and the 0.4 m/frame route captured 300. The harness delivers one simulated 5 ms idle allowance between frames and times the resulting CPU work separately. The table shows medians of the per-run measurements.

| Route | In-frame grass P95, before → after | In-frame grass P99, before → after | CPU P95, before → after | Prefetched tiles used | CPU time in idle work |
|---|---:|---:|---:|---:|---:|
| Straight, 1.25 m/frame | 12.55 → 7.11 ms | 19.71 → 15.70 ms | 18.14 → 12.65 ms | 121 | 138.75 ms |
| Straight, 0.4 m/frame | 8.13 → 0.04 ms | 13.28 → 0.78 ms | 12.50 → 5.37 ms | 171 | 206.71 ms |
| Wet route with turns and jumps | 13.86 → 12.35 ms | 181.51 → 180.72 ms | 21.14 → 19.63 ms | 86 | 87.93 ms |

On the slower straight route, in-frame grass work over the full run dropped from about 216 ms to 16 ms. Idle work added about 207 ms. The main gain is moving generation out of rendering frames. Large camera jumps still trigger cold generation. Browser idle availability and the duration of a single generated tile need hardware validation before enabling the experiment by default.

The wet and slower straight routes matched their vertex-upload digests, draw counts and triangle totals across both modes. The default route matched the preceding runtime. Six software OpenGL ES render pairs matched with a manually prefetched street window, including street, editor, bridge and return viewpoints. Tests cover insufficient idle allowance, stale callbacks, cache limits and reuse in the active window.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_STREAMING_PACE=.4 node benchmarks/engine-baseline.cjs BEN-014 300
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_STREAMING_PACE=.4 IRON_GRASS_PREFETCH=1 node benchmarks/engine-baseline.cjs BEN-014 300
```

In the browser, compare `benchmark.html?case=BEN-014&pace=.4&frames=300` with the same URL plus `&prefetchGrass=1`. The latter uses idle callbacks when the browser supports them. Run `node benchmarks/compare-browser.cjs --grass-prefetch control-*.json -- prefetch-*.json` on the exports to verify the same camera and submissions and compare in-frame and idle costs.

#### Resume grass generation across short idle windows

The opt-in scheduler now checks the idle deadline between rows. Each grass field retains at most one unfinished tile, including the seed state and packed vertex buffer. If the camera needs that tile, the render frame synchronously finishes its remaining rows before uploading it. If the prediction no longer covers the tile, its unfinished work is discarded. Map replacement, a camera jump and a hidden document also cancel pending work. The scheduler now accepts idle slots with at least 0.75 ms available.

Five alternating pairs compared the previous whole-tile prefetch with the row-based version at 1920 × 1080 in the ordinary Node context. The harness simulated decreasing idle allowances of 1.25 ms or 5 ms between frames. The straight route used 0.4 m/frame for 300 measured frames. The wet turn and jump route used 160 measured frames. All runs used six warm-up frames.

| Route and simulated idle allowance | In-frame grass P95, before → after | In-frame grass P99, before → after | Whole-sample CPU P95, before → after |
|---|---:|---:|---:|
| Straight, 1.25 ms | 8.14 → 3.45 ms | 13.27 → 8.61 ms | 12.44 → 7.73 ms |
| Straight, 5 ms | 0.04 → 0.04 ms | 0.77 → 0.78 ms | 5.37 → 5.38 ms |
| Wet, 1.25 ms | 13.81 → 13.35 ms | 184.52 → 182.89 ms | 21.10 → 20.29 ms |

With the short allowance on the straight route, a median run used 78 completed prefetched tiles and finished nine partially generated tiles on demand. Idle work took about 99 ms over 300 frames. Sampled draft buffers peaked at 320 KiB across both fields, in addition to the existing retained-tile budget. The browser reports draft capacity and resumed tiles in telemetry. Hardware validation still needs to confirm how often short idle windows occur during play.

With prefetch disabled, five control pairs held grass CPU P95 at about 8.04 ms in both versions. Slow and wet route vertex and index upload digests matched, including foreground completion of partial tiles. Six software OpenGL ES render pairs matched with a partially prepared street tile.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GRASS_PREFETCH=1 IRON_STREAMING_PACE=.4 \
  IRON_GRASS_IDLE_BUDGET=1.25 node benchmarks/engine-baseline.cjs BEN-014 300
```

#### Reduce normal packing cost on cold grass tiles

A CPU profile of the wet sweep showed that packing grass corners took more sampled time than any other function. Each blade combines a unit bearing with its perpendicular, so its root, shoulder and tip each have a fixed normal length. The packer now uses those lengths and falls back to the original `Math.hypot` and float32 rounding within 0.00001 of a half-byte boundary. That margin covers float32 rounding of a unit component scaled by 127. The default renderer and idle prefetch use the same packer.

Five alternating pairs at 1920 × 1080 ran with prefetch disabled in the ordinary Node context. The wet turn and jump route measured 160 frames and the straight route measured 300 frames at 0.4 m/frame. Each used six warm-up frames. Values in the table are medians across the paired runs.

| Route | In-frame grass P95, before → after | In-frame grass P99, before → after | Whole-sample CPU P95, before → after |
|---|---:|---:|---:|
| Wet turn and jump | 13.95 → 12.08 ms | 181.90 → 159.84 ms | 21.40 → 19.17 ms |
| Straight | 8.07 → 7.12 ms | 13.13 → 11.23 ms | 12.38 → 11.45 ms |

Both routes produced identical geometry upload digests, draw counts, triangle counts and upload sizes. A focused test compares root, shoulder and tip normal bytes with the original packing at quantization boundaries. Six software OpenGL ES image pairs matched pixel for pixel, including street views, editor, bridge and return. Cold jumps still generate uncovered tiles synchronously. Browser frame and GPU timings remain open.

The fixture fingerprint is `9ff13e45fccc9fbb42aa22b03bf9e1d86607cb68dd3fb84c8b9eae7f77d67a73`. Runtime fingerprints are `57e608b515e96ebfd35c4143b2ef7af94877a719a3d9dd1b73d810eb25ff7101` before and `4d5e46b746b1e4a52d62808847d64f93e702b80a8b78bf864e2d39b1c83bb6dd` after.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_STREAMING_SWEEP=1 IRON_STREAMING_WATER=1 \
  node benchmarks/engine-baseline.cjs BEN-014 160
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_STREAMING_PACE=.4 \
  node benchmarks/engine-baseline.cjs BEN-014 300
```

#### Skip water sampling for dry city grass tiles

The city water index checks the tile bounds and a 1.4 m margin once when generation starts. That margin covers slope samples and individual blade roots. If no indexed water feature can overlap the query, grass placement uses raw terrain heights for the entire tile. Feature bounds are conservative, so shorelines, holes in water polygons and bridge approaches can still use the full water-aware sampler. The result belongs to the existing tile job and survives pauses during prefetch. Gameplay height calls continue through the shared water-aware sampler.

Five alternating pairs at 1920 × 1080 used the ordinary Node context, prefetch disabled and six warm-up frames. The wet turn and jump route measured 160 frames and the straight route measured 300 frames at 0.4 m/frame. The table shows medians across the runs.

| Route | In-frame grass P95, before → after | In-frame grass P99, before → after | Whole-sample CPU P95, before → after |
|---|---:|---:|---:|
| Wet turn and jump | 11.67 → 11.46 ms | 156.31 → 143.94 ms | 18.93 → 17.92 ms |
| Straight | 7.06 → 6.59 ms | 11.01 → 10.54 ms | 11.28 → 10.85 ms |

Both routes matched geometry upload digests, draw counts, triangle counts and upload sizes. Tests cover local and large water-index entries, a tile whose slope margin reaches the water, and packed geometry parity on dry land and shoreline tiles. Six software OpenGL ES image pairs also matched pixel for pixel. The wet-route P99 gain was 7.9%, below the 10% comparison target. The shortcut is retained for its repeatable benefit and constant per-tile state. A separate prototype that used a lookup table to narrow the terrain axis search showed a smaller, variable gain and was removed.

The fixture fingerprint is `9ff13e45fccc9fbb42aa22b03bf9e1d86607cb68dd3fb84c8b9eae7f77d67a73`. Runtime fingerprints are `4d5e46b746b1e4a52d62808847d64f93e702b80a8b78bf864e2d39b1c83bb6dd` before and `955d281497b0f2182d99b0e13014ad58a9efeaf1049a9a902d69a3a58cc01afc` after. Reproduce with the commands in the previous comparison. Browser measurements and synchronous generation after jumps into unseen terrain remain open.

#### Narrow grass exclusion queries per tile

Grass tile setup filters manual paths by their padded bounds, reuses the city feature index to skip road queries outside indexed road bounds, and deduplicates nearby solids from the existing 26 m grid. Tufts still use the same path, road and solid exclusion distances in the same order. The solid candidates include destroyed props, matching the original visual field. A partial prefetch reuses its candidate arrays when it resumes.

Five alternating pairs per route ran at 1920 × 1080 in the ordinary Node context, with prefetch disabled and six warm-up frames. Both BEN-014 variants use the commands in the earlier comparisons. Medians of the per-run percentiles were:

| Route | In-frame grass P95, before → after | In-frame grass P99, before → after | Whole-sample CPU P95, before → after |
|---|---:|---:|---:|
| Wet turn and jump, 160 frames | 11.43 → 11.22 ms | 144.90 → 136.86 ms | 17.76 → 17.50 ms |
| Straight, 300 frames | 6.78 → 6.28 ms | 10.55 → 10.08 ms | 11.00 → 10.44 ms |
| Dense city BEN-013, 40 frames | No steady grass rebuilds | No steady grass rebuilds | 4.94 → 5.01 ms |

Median first-frame grass work for BEN-013 moved from 80.58 to 78.50 ms. The BEN-014 grass gains were below the 10% comparison target. The change removes repeated lookups and keeps candidate storage local to tile generation. All three scenarios and a 40-frame BEN-016 campaign check matched geometry upload digests, draw counts, triangle counts and upload sizes. Tests cover a solid that crosses grid cells, padded paths and solids just outside a tile, and road checks near the edge of indexed bounds. Six paired software OpenGL ES images matched.

The fixture fingerprint is `9ff13e45fccc9fbb42aa22b03bf9e1d86607cb68dd3fb84c8b9eae7f77d67a73`. Runtime fingerprints are `955d281497b0f2182d99b0e13014ad58a9efeaf1049a9a902d69a3a58cc01afc` before and `a79231b6c070616af858e81f6de47b632d277a33dc8138e6980e8ef32ed32d6c` after. Hardware browser timings remain open.

#### Write each leaf quad corner once

The shared leaf quad emitter writes position, color, normal and atlas coordinates for four corners. It copies the two shared vertices into the existing second triangle. The vertex order, texture coordinates, tree shapes and LODs are unchanged. This path is used by streamed forests and by authored procedural vegetation. It removes temporary normal and UV arrays from each quad.

Five alternating pairs at 1920 × 1080 used the ordinary Node context, prefetch disabled and six warm-up frames. Forest time includes visibility checks, buffer preparation and GL command recording. Values show medians of the per-run measurements.

| Route | First-frame forest CPU, before → after | Forest CPU P95, before → after | Forest CPU P99, before → after | Whole-sample CPU P95, before → after |
|---|---:|---:|---:|---:|
| Wet city turn and jump, 160 frames | 45.91 → 40.95 ms | 3.06 → 2.35 ms | 26.48 → 22.23 ms | 17.05 → 16.51 ms |
| Campaign camera sweep, 120 frames | 36.37 → 29.56 ms | 1.36 → 1.03 ms | 2.73 → 2.09 ms | 7.28 → 7.06 ms |

Both routes matched geometry upload digests, draw counts, triangle counts and upload sizes. A focused test matches all vertex attributes for the two leaf atlas regions after an existing triangle and a buffer resize. Six software OpenGL ES image pairs also matched. Browser frame and GPU timings remain open.

The fixture fingerprint is `9ff13e45fccc9fbb42aa22b03bf9e1d86607cb68dd3fb84c8b9eae7f77d67a73`. Runtime fingerprints are `a79231b6c070616af858e81f6de47b632d277a33dc8138e6980e8ef32ed32d6c` before and `b95c755c02afdfd59cc67dd042d45cf4448db9e420787c278f9811d0912d1255` after.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_STREAMING_SWEEP=1 IRON_STREAMING_WATER=1 \
  node benchmarks/engine-baseline.cjs BEN-014 160
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_CAMERA_SWEEP=1 \
  node benchmarks/engine-baseline.cjs BEN-016 120
```

#### Reuse temporary forest mesh storage within a render pass

The renderer creates a float mesh scratch buffer on the first forest tile cache miss in a pass. Subsequent misses reset the vertex count and reuse its capacity. Each tile is packed before the next build overwrites the scratch buffer. The buffer is scoped to the pass. Canvas 2D and other callers still receive an independent mesh by default, and GPU buffer ownership and accounting continue through the existing cache.

Five alternating pairs at 1920 × 1080 used the preceding wet city and campaign sweep commands, with prefetch disabled and six warm-up frames. Values show medians of the per-run measurements.

| Route | First-frame forest CPU, before → after | Forest CPU P95, before → after | Forest CPU P99, before → after | Whole-sample CPU P95, before → after |
|---|---:|---:|---:|---:|
| Wet city turn and jump, 160 frames | 41.01 → 38.72 ms | 2.41 → 2.48 ms | 22.19 → 18.61 ms | 16.64 → 16.91 ms |
| Campaign camera sweep, 120 frames | 30.52 → 27.69 ms | 1.04 → 1.02 ms | 2.20 → 2.04 ms | 6.94 → 7.25 ms |

A separate instrumented pass counted float mesh allocations in the constructor and growth path during `drawForest`, including warm-up. It counted cumulative allocation volume across the replay. The wet route moved from 4,222 allocations totaling 345.88 MiB to 1,039 totaling 101.01 MiB. The campaign sweep moved from 1,075 allocations totaling 68.87 MiB to 355 totaling 28.25 MiB. The largest single allocation remained 1 MiB in both workloads. The allocation probe excludes the separately packed upload buffers and driver memory.

The wet forest P99 improved by 16.1%. Whole-sample CPU P95 increased by 1.6% on the wet route and 4.5% in the campaign sweep. The change is retained for the lower transient allocation volume and lower wet forest P99. Geometry upload digests, draw counts, triangle counts and upload sizes matched in both workloads. Tests cover reusing a larger buffer for a smaller mesh and resetting it for an empty tile. Six software OpenGL ES image pairs also matched. Browser frame and GPU timings remain open.

The fixture fingerprint is `9ff13e45fccc9fbb42aa22b03bf9e1d86607cb68dd3fb84c8b9eae7f77d67a73`. Runtime fingerprints are `b95c755c02afdfd59cc67dd042d45cf4448db9e420787c278f9811d0912d1255` before and `56ce204c4a8559b2d78b531f5a8c73bb2d73fafd5d153c1eea3dfe9ef467edb7` after.

## Phase 7 — campaign and co-op replay

Fixed inputs on “Flood Zone” exercised driving, hover transitions, jumping, firing and scenery damage. The 60-second campaign and four-player authority replays produced identical state digests with the pre-spatial runtime and the current runtime. The campaign destroyed one prop and two enemies over 3,600 ticks. The co-op run destroyed two props and four enemies over 1,800 ticks. The digest includes player and enemy state, shots, objectives, scenery health and published co-op effects. The working-tree control starts after the Phase 2 reflection change.

Both accelerated co-op variants completed 108,000 ticks across 22 sessions, with 42 scenery destructions and 107 enemy wreck events. The digests matched across the full hour of simulated time. The fixture restarts at terminal outcomes and measures simulation and authority processing. Continuous browser operation and wreck rendering costs remain unmeasured. [Simulation replay](../benchmarks/simulation-replay.cjs).

```bash
node benchmarks/simulation-replay.cjs campaign 60
node benchmarks/simulation-replay.cjs coop 60
node benchmarks/simulation-replay.cjs coop 3600
IRON_RUNTIME=/path/to/pre-spatial-runtime node benchmarks/simulation-replay.cjs coop 3600
```

### BEN-015 A/B — wreck geometry assembly

The shared fixture triggers three scenery destructions and three vehicle destructions in “Flood Zone”. The first scheduled event is at frame 66, followed by one event every 12 frames. Production wreck physics, particles and geometry assembly run at a fixed 1/60 s simulation step with seeded visual effects. The browser fixture exports burst, physics and mesh assembly timings separately.

The optimization reads the part's transform once and preserves the existing float32 rounding step before translation. Wreck clipping now appends contiguous runs of fully visible triangles together, keeping partially clipped triangles in their original order. [Wreck assembly](../dist/wrecks.js), [regression tests](../tests/wrecks.cjs).

Five alternating pairs in the ordinary Node context used 1920 × 1080 with six warm-up frames and 180 measured frames. The table shows medians of the per-run percentiles.

| Metric | Before | After | Change |
|---|---:|---:|---:|
| Wreck geometry CPU P50 | 0.96 ms | 0.40 ms | −57.9% |
| Wreck geometry CPU P95 | 2.56 ms | 1.38 ms | −46.1% |
| Wreck geometry CPU P99 | 5.82 ms | 5.66 ms | −2.8% |
| Whole sample CPU P95 | 10.83 ms | 9.44 ms | −12.8% |
| Whole sample CPU P99 | 18.59 ms | 18.59 ms | <0.1% |
| Wreck physics CPU P95 | 1.18 ms | 1.18 ms | <0.1% |

Both variants reached 74 live wreck parts and produced identical uploaded vertex bytes, triangle counts and draw counts. Three software OpenGL ES render pairs matched pixel for pixel in close, wide and settled wreck views. The fixture fingerprint is `5da8052f522e0ec6d4990a73dee2e90e6a5ce248254bb0134e263ff1beb2569d`. Runtime fingerprints are `d8942bfd40a2e03d327efb1410db4ab668ad50bb449f7685a421925a466bc989` before and `b64d6278a25dfeef70d018c1de36bd236fc456aace369b2af390543c56d191de` after. The P99 samples still include the burst-generation cost.

A separate prototype reused the collision bucket for neighboring support points and precomputed damping coefficients for the fixed wreck step. It matched the geometry digest and moved wreck physics P95 from 1.029 to 0.988 ms across five pairs of 300-frame runs. Whole-sample CPU P95 stayed around 8.5 ms. The prototype was set aside.

```bash
IRON_NATIVE_CONTEXT=1 node benchmarks/engine-baseline.cjs BEN-015 180
IRON_NATIVE_CONTEXT=1 IRON_GEOMETRY_DIGEST=1 IRON_CAPTURE=1 node benchmarks/engine-baseline.cjs BEN-015 180
```
