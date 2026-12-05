# Visual rework performance baseline

## Checkpoint

The local reference was captured on 2026-12-03 with Node v20.20.2 and the ordinary JavaScript execution mode. It uses the Performance Rework runtime `56ce204c4a8559b2d78b531f5a8c73bb2d73fafd5d153c1eea3dfe9ef467edb7` and workload `9ff13e45fccc9fbb42aa22b03bf9e1d86607cb68dd3fb84c8b9eae7f77d67a73`. Indexed terrain and grass idle prefetch were disabled. The viewport was 1920 × 1080 at DPR 1 in the command recorder. Each row is a single reference run. Use five alternating pairs for change acceptance. [Performance checkpoint](../ENGINE-OPTIMIZATION-ROADMAP.md#checkpoint--2026-12-03)

The Node recorder runs production generation, CPU work and submission through synthetic WebGL calls. Timings describe that CPU workload, and the draw, triangle, upload and allocation counters describe the recorded commands. Browser presentation, GPU timings and actual driver allocations remain open. [Recorder](../../benchmarks/engine-baseline.cjs)

## Current results

| Fixture | Frames | CPU P50 / P95 / P99 (ms) | CPU max (ms) | Draws P50 | Submitted triangles P50 | Upload P95 (MiB) | Logical buffers max (MiB) |
|---|---:|---:|---:|---:|---:|---:|---:|
| BEN-010 · open city and vegetation | 120 | 3.90 / 4.41 / 4.68 | 5.25 | 179 | 279,835 | 3.69 | 132.76 |
| BEN-013 · dense generated city | 120 | 3.92 / 4.47 / 4.83 | 5.39 | 224 | 127,822 | 3.69 | 118.26 |
| BEN-014 · wet streaming and camera jumps | 160 | 4.83 / 16.80 / 164.17 | 191.77 | 228 | 250,070 | 6.31 | 151.85 |
| BEN-015 · destruction and debris | 180 | 7.45 / 10.54 / 15.70 | 18.16 | 620 | 630,092 | 12.02 | 114.20 |
| BEN-016 · campaign camera sweep | 120 | 5.84 / 7.25 / 11.29 | 21.65 | 348 | 453,284 | 10.71 | 101.65 |
| BEN-018 · alternating maps, one cold frame per load | 6 | 194.70 / 226.33 / 226.33 | 226.33 | 605 | 536,434 | 53.12 | 113.73 |

The first five rows exclude six warm-up frames. BEN-018 reports cold render frames and separately measures terrain build and renderer preparation. Its logical buffer totals alternated between 88.06 and 113.73 MiB on the same renderer. Max logical color and texture storage ranged from 25.90 to 27.36 MiB, and depth storage ranged from 11.96 to 12.69 MiB. BEN-015 reached 74 live wreck parts. The largest BEN-014 spikes still include unseen vegetation after camera jumps. Historical paired comparisons and software visual checks remain in the engine baseline. [Engine baseline](../ENGINE-PERFORMANCE-BASELINE.md)

## Scenario coverage to carry into Phase 02

| Planned scenario | Current coverage | Reference scene work |
|---|---|---|
| Empty terrain | BEN-010 is a light open-area proxy with streamed vegetation. | Add a camera and fixture variant with bare ground. |
| Dense forest | BEN-010 and BEN-014 exercise grass and streamed trees. | Add a fixed dense grove view and a reproducible LOD transition route. |
| Dense industrial site | BEN-013 stresses many buildings and roads. | Add authored industrial structures, layers of occlusion, fixtures and props. |
| Multiple visible vehicles | BEN-016 samples a campaign view with multiple vehicles. | Add fixed close and gameplay views with both vehicle modes. |
| Active combat | BEN-015 schedules destruction and BEN-016 advances campaign simulation. | Add a repeatable fixture sequence for shots, impacts, allegiance cues and target acquisition. |
| Heavy particle effects | BEN-015 covers pooled effects and debris bursts. | Add an effect-heavy view with sustained smoke and transparency overlap. |
| Large open environment | BEN-010 and BEN-014 cover a synthetic 4 km × 4 km city layer. | Reuse the open-area and wet streaming replays as companion fixtures to the smaller reference scene. |
| Night environment | Mission lighting and plan-defined night intent are available, with no isolated benchmark preset. | Capture the same camera and geometry under the night preset and include target and terrain readability checks. |
| Maximum representative complexity | BEN-013, BEN-015 and BEN-016 cover different stresses. | Add a combined frame only once representative asset, vehicle, light and VFX budgets are specified. |

## Reproduce the local reference

Run from the workspace root with the original fixture and the default experimental flags.

```bash
export IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1
node benchmarks/engine-baseline.cjs BEN-010 120 1920x1080
node benchmarks/engine-baseline.cjs BEN-013 120 1920x1080
IRON_STREAMING_SWEEP=1 IRON_STREAMING_WATER=1 node benchmarks/engine-baseline.cjs BEN-014 160 1920x1080
node benchmarks/engine-baseline.cjs BEN-015 180 1920x1080
IRON_CAMERA_SWEEP=1 node benchmarks/engine-baseline.cjs BEN-016 120 1920x1080
node benchmarks/engine-baseline.cjs BEN-018 6 1920x1080
```

## Hardware and capture gates

- Start with `benchmark.html` served from the local game directory. Use `?case=BEN-016&size=1920x1080&sweep=1` for the campaign control and `?case=BEN-014&size=1920x1080&sweep=1&water=1` for streaming. Preserve the seed, camera path, warm-up, sampling configuration, resolution, scenario, revision or hashes, hardware, driver, browser and active capabilities. Save JSON once GPU queries settle. Repeat with representative hardware and the applicable resolution matrix. [Browser benchmark](../../dist/benchmark.html) · [A/B procedure](../ENGINE-PERFORMANCE-BASELINE.md#repeatable-browser-ab)
- Use the raw positive browser frame intervals for average FPS and frame-time P50/P95/P99. Compute 1% and 0.1% low FPS as 1000 divided by the average interval of the slowest corresponding fraction. Retain the interval count and use sufficiently long captures for the tails. Report per-pass CPU and GPU separately. Mark unsupported or disjoint GPU timings as unavailable. [Telemetry](../../dist/performance.js)
- Reuse submitted triangles, draws, uploads, logical buffers and textures, terrain prepare timings and tile cache counters. Track visible objects by family where counters exist. Active material counts, shader switches, unique visible triangles, asset streaming latency beyond the existing CPU preparation and upload counters, and real driver memory need separate instrumentation or a trace. Record cold and warm runs separately. [Renderer counters](../../dist/render.js)
- Build screenshot capture into Phase 02 so a fixed camera, environment, seed, resolution, flag set and simulation tick produce repeatable references. Previous software OpenGL ES comparisons cover street, bridge, return and editor views. Keep gameplay camera and HUD sets alongside offline geometry comparisons. [Capture backlog](VISUAL_REWORK_BACKLOG.md)

Performance thresholds and default-quality budgets stay provisional until browser measurements establish representative variance. The latest forest scratch change deserves a campaign comparison because it reduced transient allocation volume while the measured campaign CPU P95 moved from 6.94 to 7.25 ms. [Forest results](../ENGINE-PERFORMANCE-BASELINE.md#reuse-temporary-forest-mesh-storage-within-a-render-pass)

## Visual reference scene

The Phase 02 scene is a Southern Floodgates study with an authored area of roughly 100 × 100 m. The outer map uses the standard campaign extent so the background ridge sits beyond the reference views. The scene uses a fixed seed, the existing tracked or hover player and enemy, a water channel, a crossing with road access from both sides, a hangar, a floodgate on a service platform, and seeded vegetation. The combat camera stages a seeded muzzle and impact effect. The animation clock stays at tick 60 while capture and performance sampling run. [Fixture source](../../dist/benchmark-workload.js)

Open the **Reference scene** link on the benchmark page or use `benchmark.html?case=VIS-REF&camera=vehicle&environment=rain&vehicle=hover&size=1920x1080`. Choose a camera, environment and vehicle mode, start the run, then download PNG and telemetry JSON. The PNG filename identifies the camera, environment and vehicle mode. JSON also includes the animation tick, resolution, flags, device and timings. **Download editor map** exports the underlying map for the existing import flow. Camera, player mode, capture effects and lighting overrides live in the benchmark. [Benchmark page](../../dist/benchmark.html) · [Editor guide](../edytor-map.md)

| Camera ID | View |
|---|---|
| `wide` | Overview of the gate, service road, water and vegetation |
| `gameplay` | Approach from behind the player vehicle |
| `vehicle` | Close three-quarter vehicle view |
| `forest` | Ground-level forest and bank |
| `industrial` | Gate, workshop and related infrastructure |
| `night` | Industrial approach, using night light by default |
| `combat` | Player, enemy and the staged muzzle and impact effects |
| `blast` | Vehicle destruction from combat distance |
| `blast-close` | Close view of the same vehicle destruction and shockwave |
| `firefight` | Three overlapping vehicle blasts and sustained ballistic and pulse fire |
| `firefight-side` | Close side angle on the same firefight timeline |
| `arsenal` | Combined six-weapon fire against overlapping vehicle detonations |

The six environment IDs are `clear`, `overcast`, `sunset`, `night`, `fog` and `rain`. Switch `vehicle` between `tracked` and `hover` to compare the same camera and pose. Rain uses a fixed, seeded distribution of streaks in the view and a cooler, clouded lighting profile. Animated weather and game-wide wetness are Phase 12 work. Scene measurements use a fixed view, with live gameplay and streaming covered by the preceding fixtures.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 IRON_REFERENCE_CAMERA=vehicle \
  IRON_REFERENCE_ENVIRONMENT=rain IRON_REFERENCE_VEHICLE=hover \
  node benchmarks/engine-baseline.cjs VIS-REF 20 1920x1080
```

The initial reference ran all seven cameras. For the environment comparison, the local recorder used the same vehicle camera at 1920 × 1080 across all six presets. Clear, overcast, sunset, night and fog produced the same geometry upload digest. The rain variant staged 160 particles for that camera. Two rain/hover replays matched geometry uploads and recorded draw, triangle and particle counts. The same rain/hover view rendered twice in software OpenGL ES at 1000 × 625 matched pixel for pixel. The browser test checks capture metadata, the PNG callback and validation of the exported map definition. All 13 test files passed. The historical rows above continue to describe the paused Performance Rework fixture fingerprint. Real GPU and browser capture validation remains open.

## Vehicle explosion reference

The **Vehicle explosion** and **Vehicle explosion close-up** cameras show the same seeded enemy destruction 13 simulation steps after the hit. Both use the gameplay damage event, particle pool and wreckage. Open `benchmark.html?case=VIS-REF&camera=blast&environment=clear&quality=high` and change `camera=blast-close` for the close-up. The frame holds the same pose for every sample so a later revision can be compared at the same angle and setting.

The new vehicle effect adds a hot core with its own halo, a textured expanding shockwave on dry terrain, larger fire and smoke lobes, and outward-moving ground dust. The flash uses the existing transient light slot. Low retains the flash and shockwave with post-processing disabled. The extra dust uses the existing ambient particle limit. Water continues to use the splash. Static structures retain their existing explosion profile.

Software OpenGL ES rendered both daylight views. The gameplay-distance RGB digest changed from `b7110fcaf836` to `6dda021e3087`, and the close-up digest changed from `07bdf3b3e22b` to `cbd9260969ae`. The close-up shows the bright core behind debris and the shockwave spreading separately across the road. Software replay also rendered the night close-up with the hover player, Low quality and post-processing disabled.

A paired 180-frame High BEN-015 command-recorder run at 1920 × 1080 produced the following results. This fixture staggers vehicle and scenery destruction.

| Metric | Baseline P50 / P95 / P99 | Reworked P50 / P95 / P99 |
|---|---:|---:|
| Draw calls | 620 / 620 / 620 | 620 / 620 / 620 |
| Live particles | 289 / 515 / 536 | 299 / 547 / 575 |
| Submitted particles | 205 / 367 / 383 | 214 / 397 / 422 |
| Particle upload (bytes) | 78,144 / 134,376 / 145,992 | 81,312 / 145,200 / 159,984 |
| CPU workload (ms) | 9.31 / 11.32 / 23.01 | 7.67 / 10.71 / 17.85 |

All 14 Node test files passed. The focused checks cover the frozen explosion pose and preservation of the core and shockwave on Low when the particle pool is full. CPU timings are a local sample. The sustained firefight comparison appears below. Live mission gameplay and hardware GPU timing remain open.

## Sustained firefight reference

Select **Sustained firefight** in the reference benchmark. The scene runs a 180-tick loop with scripted aim and stock gameplay projectiles and impact effects. Three vehicles are destroyed on ticks 12, 16 and 19. Surviving vehicles continue firing. The next cycle restores the same actors and effect seeds. A Firefox run across the loop boundary recorded ticks 178, 179, 0, 1 and 2, with the destroyed-vehicle count resetting on tick 0. The PNG filename and per-frame JSON identify the captured tick. The JSON reports destroyed vehicles, live projectiles and live particles for each sampled frame.

Open `benchmark.html?case=VIS-REF&camera=firefight&size=960x540&warmup=6&frames=21&quality=high` to capture tick 26, then rerun with `quality=low` or `environment=night`. Firefox with llvmpipe rendered those three views. At tick 26, all three blasts overlapped while three projectiles and 371 particles were live. The daylight Low and High views retain the main blast rings and visible projectiles. In the High night view the flash silhouettes nearby wrecks while terrain and unlit targets are harder to see.

The Low browser capture exposed colored fringes where additive effects overlapped smoke on the canvas. The particle passes now preserve destination alpha alongside their existing RGB blend. The same Low capture went from alpha values of 136–255 to 255 throughout, and the colored fringes disappeared.

A 180-frame local command-recorder comparison at 1280 × 720 measured the following submission counts.

| Metric | Low P50 / P95 / P99 | High P50 / P95 / P99 |
|---|---:|---:|
| Draw calls | 188 / 188 / 188 | 496 / 496 / 496 |
| Live particles | 418 / 487 / 499 | 418 / 487 / 499 |
| Submitted scene particles | 402 / 456 / 468 | 418 / 487 / 499 |
| Particle upload (bytes) | 106,128 / 120,384 / 123,552 | 135,168 / 166,584 / 170,016 |

The scripted workload keeps particles and wrecks comparable while presets vary scene detail and rendering passes. Particle upload includes the reflection pass where enabled. These counts establish a comparison for weapon VFX. A representative GPU frame-time budget and a live mission check remain open.

## Cannon and Pulse effects

The Cannon has an oriented muzzle flash, an elongated tracer and a tighter impact spark fan. Hostile Cannon tracers have a gap between two segments and use a red-orange tint. Pulse has a muzzle ring, a tapered bolt wake and two expanding rings at surface contact. Friendly Pulse bolts use cyan with two trailing fins. Hostile bolts use violet with a single wake. Trail length is limited by the distance the projectile has traveled from the muzzle.

Use `benchmark.html?case=VIS-REF&camera=firefight-side&size=960x540&warmup=0&frames=25&quality=high` for the simultaneous Pulse launch at tick 24. Use `frames=7` for the first Cannon hit and `frames=44` for the later contact comparison. Firefox with llvmpipe rendered those views. The browser test recorded both Pulse impacts in the last sequence, one on armor and one on metal. The primary signals were visible on Low without bloom and on High at night. A separate campaign smoke check started Broken Signal, fired both weapons through the normal controls, and verified consumption of one Pulse charge.

The 180-frame 1280 × 720 command-recorder run kept draw calls at 188 on Low and 496 on High. P95 particle upload stayed at 120,384 bytes on Low and moved from 166,584 to 166,848 bytes on High. The added shapes use the existing effects batch. These counts describe the fixture. The mixed-weapon comparison appears below. Representative hardware GPU timing stays open.

## Mixed arsenal reference

The Grenade Launcher uses a heavy muzzle flash, a smoke trail along the projectile arc and a fireball with a surface shockwave. Rail Beam uses a bright core and twisting ribbons, with one strand on hostile beams and two on friendly beams. Plasma has a broad glowing wake and a hot expanding impact with embers. Cryo has angular shards, a thin vapor trail and a lingering cold impact cloud. The new signals share the existing effect batch and particle pool. Each shot keeps the existing damage, velocity, reload and collision behavior.

Select **Mixed arsenal** or open `benchmark.html?case=VIS-REF&camera=arsenal&size=960x540&warmup=0&frames=27&quality=high`. This captures tick 26 with three overlapping detonations and a live rail beam. Set `frames=19` for the airborne grenade, `frames=38` for the Plasma wake, and `frames=51&environment=night` for Cryo in flight. The JSON reports the selected weapon, projectiles and beams. Use `frames=83` for the later mixed impacts.

Firefox with llvmpipe rendered those views. At tick 26 it reported four projectiles, one beam and 429 live particles. The rail beam remained visible on Low without bloom. Impact inspection confirmed grenade in water, Rail Beam on metal, and Plasma and Cryo on armor. A campaign input smoke test fired all four weapons in Broken Signal and consumed four charges.

The 180-frame local command-recorder run at 1280 × 720 measured the following submission counts. This reference has a different camera and firing schedule from the original firefight.

| Metric | Low P50 / P95 / P99 | High P50 / P95 / P99 |
|---|---:|---:|
| Draw calls | 153 / 153 / 153 | 433 / 433 / 433 |
| Live particles | 436 / 476 / 499 | 436 / 476 / 499 |
| Submitted scene particles | 412 / 458 / 486 | 434 / 475 / 499 |
| Particle upload (bytes) | 108,768 / 120,912 / 128,304 | 142,560 / 186,120 / 192,456 |

The local run peaked at 507 live particles against the existing pool of 760. The rail mesh uses up to 220 triangles per friendly beam, down from a maximum of 684 in the previous version. The screenshot comparison uses software rendering.

Headless Firefox also ran the same fixture on the Radeon 8060S host, with 60 warm-up frames and 180 measured frames per preset. Firefox reported AMD with a generic Radeon name. End-to-end frame intervals (P50 / P95 / P99) were **17.06 / 33.14 / 34.12 ms on Low** and **17.06 / 33.16 / 34.12 ms on High**. The tab missed some 60 Hz frame intervals on both presets. WebGL timer queries were unavailable, so these numbers measure the whole frame cadence. Native per-pass measurements on this Radeon appear in the phase report. A broader hardware sample remains open. [Phase 13 completion report](PHASE_13_REPORT.md)

An additional Broken Signal run drove about 29 m on tracks and 16 m in hover before returning to tracks. The player fired the Cannon and Plasma while enemies returned fire and finished the check at 90 HP. The later full Broken Signal replay reached extraction with the same outcome on Low and High. All 60 Node tests passed. [Phase 13 completion report](PHASE_13_REPORT.md)

## Rendering quality presets

The **Graphics** panel in the launcher and the in-game menu shares one set of preset and custom controls. In a mission, open **Pause → Graphics**. In co-op, open **Match → Graphics**. Each WebGL change redraws the current scene and saves the selection without reloading the mission or advancing the local simulation for that redraw. Game, gallery, generator and editor WebGL views use the same resolved values. Canvas 2D keeps its fallback renderer. The settings are separate from map schema and simulation. The renderer reuses unchanged resources and disposes displaced targets when switching settings. Shadow and post shader programs are retained within the context. [Launcher](../../dist/index.html) · [Renderer](../../dist/render.js)

| Preset | Scene scale | Shadow target relative to High | Reflection scale | Bloom and composite | Texture filtering | Forest range | Grass density |
|---|---:|---:|---:|---|---|---:|---:|
| Low | 70% | Off | Off | Off | Bilinear | 55% | 50% |
| Medium | 85% | 50% | 25% | On | Trilinear | 80% | 75% |
| High | 100% | 100% | 43% | On | Trilinear | 100% | 100% |
| Ultra | 100% | 200% | 60% | On | Anisotropic where supported | 115% | 100% |
| Custom | User selection | User selection | User selection | User selection | User selection | User selection | User selection |

High is the previous rendering reference. Hardware limits and framebuffer support still apply. The benchmark defaults to High independently of stored settings. Use `?case=VIS-REF&camera=vehicle&quality=low` or `quality=custom&shadowScale=0&reflectionScale=0.25&postProcessing=1`. The requested benchmark `size` fixes the actual drawing buffer, so preset scene scale does not multiply it. Use a smaller explicit `size` when comparing render resolutions.

Before the vegetation and texture-filtering controls were added, one 20-frame Node run per preset at 1920 × 1080 recorded the following for the fixed vehicle camera and clear lighting:

| Profile | Draws P50 | Submitted triangles P50 | Logical color targets and textures (MiB max) | Logical depth (MiB max) |
|---|---:|---:|---:|---:|
| Low | 207 | 296,292 | 1.00 | 0.00 |
| Medium | 440 | 512,054 | 14.39 | 6.20 |
| High | 440 | 512,054 | 27.36 | 12.69 |
| Ultra | 440 | 512,054 | 76.75 | 37.38 |
| Custom with defaults | 440 | 512,054 | 27.36 | 12.69 |

Low omits the optional passes. The command recorder does not include color or depth allocated for the default framebuffer. High and default Custom matched the prior baseline's geometry upload digest, draw submissions and upload bytes. All four named presets rendered in software OpenGL ES at 1000 × 625. High matched the prior default image pixel for pixel. All 14 test files passed, including custom setting persistence, target retirement and recreation, and the fixed-size Low browser workload. Actual GPU timings, hardware acceptance and thresholds remain open.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 \
  IRON_RENDER_QUALITY=low IRON_REFERENCE_CAMERA=vehicle \
  node benchmarks/engine-baseline.cjs VIS-REF 20 1920x1080
```

### Vegetation and texture filtering

The forest range scales existing tile bounds checks in the main, reflection and shadow passes. Grass density uses a stable per-blade rank in the shader. Tree placement and grass mesh generation and uploads use their existing paths. Texture settings adjust the mip filter of the existing world texture objects in place. Anisotropy is capped at 4× and falls back to trilinear filtering where the extension is unavailable. An effective filter value is included in browser capture metadata.

Use the Custom profile to control these separately, for example `?case=VIS-REF&camera=forest&quality=custom&forestScale=0.55&grassDensity=0.5&textureFilter=bilinear`.

In the fixed wide view at 1920 × 1080, the local command recorder compared one 20-frame run of the earlier preset implementation with one run of the current implementation per row. Counts are medians, and the forest tile column counts resident generated descriptors. GPU timings and FPS require a hardware run.

| Preset | Forest descriptors, before → after | Draws P50, before → after | Submitted triangles P50, before → after |
|---|---:|---:|---:|
| Low | 57 → 24 | 239 → 205 | 373,289 → 331,873 |
| Medium | 72 → 51 | 498 → 465 | 601,866 → 569,718 |
| High | 72 → 72 | 498 → 498 | 601,866 → 601,866 |
| Ultra | 72 → 88 | 498 → 516 | 601,866 → 617,850 |

High produced the same upload digest and submission counts. The High vehicle view matched pixel for pixel in software OpenGL ES, and the Low forest view changed as expected. All 14 test files passed. The texture filter test covers in-place parameter updates, clamped anisotropy, resetting it when switching filters, and fallback without the extension. The fixture fingerprint is `4f85a1b5537bbb2d65b626487a1ca39ba75b7e9dca46aa12ecc2750696423796`, the runtime fingerprint was `46a279676ef939b012969c3588ccb4512d2decd7f054908a9b297cac95c80206` before and `6e571abe5684e92d9359dee76e3bfe5b1e2e443e68a523840120116b0631c0be` after.

### Post-process edge smoothing

The Custom profile can toggle **Anti-aliasing** independently of bloom. A spatial shader estimates local contrast and samples along the edge in the existing scene composite. It applies to the rendered scene before grading and grain, and leaves the DOM HUD outside the filtered image. The named profiles keep it off while Phase 06 collects a visual and hardware comparison. Browser context antialiasing keeps its existing behavior.

Use `?case=VIS-REF&camera=vehicle&quality=custom&antiAliasing=1` for the combined mode. Add `&postProcessing=0` for AA alone. With bloom, smoothing adds texture samples in the existing composite and uses the same render targets. AA alone uses one scene color-and-depth target and one composite draw. Switching modes at the same size can retain the scene target and release the two bloom targets. Switching both off returns directly to the default framebuffer.

One 20-frame Node reference run per configuration used the fixed wide view at 1920 × 1080 with High shadow and reflection settings. Draw counts summarize all passes. Memory values are logical color targets and textures and exclude the default framebuffer.

| Configuration | Draw calls P50 | Logical color and textures (MiB max) |
|---|---:|---:|
| Bloom, AA off | 498 | 27.36 |
| Bloom and AA | 498 | 27.36 |
| AA only | 496 | 26.37 |
| Both off | 495 | 18.46 |

Paired geometry upload digests matched with AA on and off. Software OpenGL ES rendered both AA modes, and High with AA off matched the previous vehicle image pixel for pixel. All 14 test files passed. The focused tests cover scene target reuse, bloom allocation failure and the standalone composite. GPU cost and moving-camera readability still require the Phase 06 hardware comparison.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 \
  IRON_RENDER_QUALITY=custom IRON_RENDER_AA=1 IRON_RENDER_POST=0 \
  node benchmarks/engine-baseline.cjs VIS-REF 20 1920x1080
```

### View distance and geometry detail

The view distance setting scales the existing 332 m terrain frustum and the roughly 534 m shader and dynamic-model limit. It also scales reflection receiver and camera culling. Models outside the main view can still enter the shadow pass through the existing shadow frustum. The shortest setting keeps the culling range beyond the gameplay targeting distances. Simulation, hit detection, objectives and radar use their existing data and ranges.

Geometry detail scales the existing ground and forest LOD thresholds and the distance at which detailed chunk geometry enters the draw list. Asset placement, collision and the independent forest range remain in their existing systems. Low uses 70% view distance and 70% LOD thresholds, Medium uses 85% for both, High uses 100% and Ultra uses the High view distance with 115% LOD thresholds. Set the two controls independently in Custom.

One 20-frame Node run per row used the fixed wide view and 1920 × 1080 drawing size. The two Custom rows each change one setting from High. Counts include sampled shadow and reflection passes.

| Profile or override | Draws P50 | Submitted triangles P50 |
|---|---:|---:|
| High | 498 | 601,866 |
| Custom view distance 70% | 458 | 599,952 |
| Custom geometry detail 70% | 495 | 562,734 |
| Low | 183 | 312,531 |

High preserved the prior upload digest and submission counts and matched the previous High vehicle image pixel for pixel in software OpenGL ES. The Low wide view rendered successfully. All 14 test files passed. Tests verify reflection receiver and model culling, a nearby target, shadow view independence, and the terrain and vegetation LOD transition while props keep their ranges. The runtime fingerprint was `97ac65bbad8fb31e65c0353523f339445870081a808ebfaf68e977c893849071`, using fixture `4f85a1b5537bbb2d65b626487a1ca39ba75b7e9dca46aa12ecc2750696423796`.

Use `?case=VIS-REF&camera=wide&quality=custom&viewDistanceScale=0.7&lodScale=0.7` in the browser or run the fixed-size command recorder:

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 \
  IRON_RENDER_QUALITY=custom IRON_VIEW_DISTANCE=0.7 IRON_LOD_SCALE=0.7 IRON_REFERENCE_CAMERA=wide \
  node benchmarks/engine-baseline.cjs VIS-REF 20 1920x1080
```

### Shadow reach and local light budget

The shadow reach control changes the planar footprint of the existing directional shadow map and the corresponding caster bounds. It scales the focus offset, texel snapping and shadow texture slope correction with the footprint. The light-space depth span and shadow map resolution remain independently defined. Forest casters use a corresponding range. The High footprint is 116 m across in light space. The 65% setting reduces that to 75.4 m.

The local light control limits the nearest surviving fixture lights and their floodlight counterparts. Player headlights, the directional light, emissive materials and the dominant combat flash keep their existing controls. The High and Ultra budgets allow four fixtures and three floodlights. Medium allows two of each. Low allows one of each. Custom also offers zero. The controls work on the existing map and support live preview moves.

One 20-frame Node run per row used fixed reference views at 1920 × 1080. The Custom changes were applied separately.

| View and setting | Shadow draws P50 | Shadow triangles P50 | Selected fixtures P50 | Total draws P50 |
|---|---:|---:|---:|---:|
| Wide, High | 95 | 115,683 | 4 | 498 |
| Wide, 65% shadow reach | 54 | 92,471 | 4 | 457 |
| Night, High | 121 | 121,072 | 4 | 494 |
| Night, one local light | 121 | 121,072 | 1 | 494 |

The night runs selected no floodlights. The focused test covers flood slot selection and clearing and preserves the player headlamp. The two night runs matched geometry upload digests. The High wide upload digest matched the previous High reference, and the High vehicle image matched pixel for pixel in software OpenGL ES. Both night comparison views rendered successfully in software. All 14 test files passed. GPU timing and night readability in motion require hardware capture.

Use the Custom profile, for example `?case=VIS-REF&camera=night&quality=custom&shadowReach=0.65&localLights=1`. Record the resolution and both quality settings when comparing screenshots.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 \
  IRON_RENDER_QUALITY=custom IRON_SHADOW_REACH=0.65 IRON_REFERENCE_CAMERA=wide \
  node benchmarks/engine-baseline.cjs VIS-REF 20 1920x1080
```

### Ambient particles and floodlight haze

The particle density control filters the rendered subset of dust, vapor, droplets, ripples and wakes from their existing seeds. Low uses 40%, Medium uses 70%, and High and Ultra use 100%. The visual subset is stable over the particle's lifetime and switching settings leaves the simulation pool intact. Muzzle flashes, sparks, fire, smoke, scorch marks and other active combat cues retain their existing render path.

Floodlight haze can be switched independently of local lights. The flag skips the analytic light scatter in the sky and scene shader. It preserves distance and height fog, directional light and lighting on surfaces from the floodlights. Low and Medium switch the haze off. High and Ultra keep it on. Both controls are available in Custom.

At 1920 × 1080 with the fixed vehicle camera in rain, two 20-frame Node runs recorded:

| Ambient density | Particles in pool P50 | Scene particles submitted P50 | Particle upload bytes per frame P50 |
|---|---:|---:|---:|
| 100% | 160 | 160 | 42,240 |
| 40% | 160 | 61 | 16,104 |

Two 40-frame BEN-016 campaign checks used the existing gantry floodlights. Both selected two floodlights at P50 and submitted the same geometry, draws and upload bytes. Software OpenGL ES rendered the reduced rain and a gantry haze comparison. The High control matched the previous vehicle image pixel for pixel. All 14 test files passed. GPU timing requires a browser hardware capture. The runtime fingerprint was `04f08cc34dee561d54d815a92483f04a1b5875393f72d8e482632ed0e72b6d77` using fixture `4f85a1b5537bbb2d65b626487a1ca39ba75b7e9dca46aa12ecc2750696423796`.

Use the Custom profile with `particleDensity=0.4&floodHaze=0` or run the fixed-size command recorder:

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 \
  IRON_RENDER_QUALITY=custom IRON_PARTICLE_DENSITY=0.4 IRON_REFERENCE_CAMERA=vehicle \
  IRON_REFERENCE_ENVIRONMENT=rain node benchmarks/engine-baseline.cjs VIS-REF 20 1920x1080
```

### Material texture resolution, terrain and water detail

The texture resolution control changes the generated grain and surface-detail textures together. Each uses 128 × 128 on Low or 256 × 256 on Medium, High and Ultra. The 256 × 256 foliage atlas retains its leaf coverage. The renderer replaces only the two material textures when their size changes, keeps the previous pair if the replacement textures cannot be created, and reapplies filtering. The benchmark JSON records the requested and effective size.

The terrain detail control selects a simpler rock and soil material path on Low. It retains the map's soil weights, color variation, slope shading and grass coverage. The water detail control uses the existing broad waves, shoreline foam, depth color and applicable reflection setting. Its reduced path omits fine wave layers, coordinate warp and the caustic sample. Low and Medium use reduced water detail. The Custom profile separates these controls from texture resolution and reflection quality.

One 20-frame Node run per row used the fixed wide view at 1920 × 1080. The Custom rows change individual settings from High. Memory values include all tracked color targets and textures at the fixed drawing size.

| Profile or override | Color and textures (MiB max) | Draws P50 | Submitted triangles P50 |
|---|---:|---:|---:|
| High | 27.36 | 498 | 601,866 |
| Custom 128 × 128 material textures | 26.86 | 498 | 601,866 |
| Custom reduced terrain and water detail | 27.36 | 498 | 601,866 |
| Low | 0.50 | 183 | 312,531 |

Both Custom overrides matched the High geometry uploads. In software OpenGL ES, High matched the previous vehicle image pixel for pixel, and both Low and Custom reduced-detail views rendered successfully. All 14 test files passed. The focused texture test covers replacement, reuse and keeping the old pair after a failed allocation. GPU timing for the changed shader paths remains open. The runtime fingerprint was `51c60464ad82bb3dc8ccad1931ac71b84b6ad27c03430371fb4e3c22a5fb4d4f`, using fixture `4f85a1b5537bbb2d65b626487a1ca39ba75b7e9dca46aa12ecc2750696423796`.

Use the Custom profile with `textureSize=128&terrainDetail=0&waterDetail=0` or run the fixed-size command recorder:

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 \
  IRON_RENDER_QUALITY=custom IRON_TEXTURE_SIZE=128 IRON_TERRAIN_DETAIL=0 IRON_WATER_DETAIL=0 \
  IRON_REFERENCE_CAMERA=wide node benchmarks/engine-baseline.cjs VIS-REF 20 1920x1080
```

## Map lighting and exposure

VIS-REF accepts the `exposure` query parameter and reports it as `referenceExposure` in the capture metadata. For example, open `benchmark.html?case=VIS-REF&camera=night&exposure=0.75`. PNG export identifies a nonzero exposure in the filename. The exported map preserves exposure and the selected daylight, overcast, sunset or night profile. The fog and rain environment overrides remain benchmark fixtures.

```bash
IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 IRON_REFERENCE_CAMERA=night IRON_REFERENCE_EXPOSURE=0.75 \
  node benchmarks/engine-baseline.cjs VIS-REF 40 1920x1080
```

Two runs used High quality, a fixed night camera and 40 measured frames at 1920 × 1080. The command recorder reported the same geometry digest and submissions.

| Median per frame | 0 EV | +0.75 EV | Change |
|---|---:|---:|---:|
| Draw calls | 494 | 494 | 0 |
| Submitted triangles | 534,448 | 534,448 | 0 |
| Shadow draws | 121 | 121 | 0 |
| Planar reflection passes | 1 | 1 | 0 |
| Upload bytes | 9,879,168 | 9,879,168 | 0 |
| Estimated texture bytes | 28,690,050 | 28,690,050 | 0 |

Exposure scales the LDR scene, sky and particle colors before compositing. Reflections receive the scale when the main scene samples them. This adds a shader uniform and RGB multiplication to each affected program. Software OpenGL ES at 1000 × 625 reproduced the previous High daylight vehicle capture pixel for pixel. The night image mean luma at −0.75, 0 and +0.75 EV was 14.91, 26.59 and 48.32 on an 8-bit scale. Sunset with post-processing disabled and the overcast combat view also rendered in software. The command recorder measures submission structure. Browser, driver and GPU timings require a hardware run.

The runtime fingerprint was `919e178f21d0e9fedbd0cf5912c548b0ad566235a06dea31847d862728745c7c` with fixture `83ac919bd4555b5b84779089111d98de6717761563234086c95fcd02a6723eae`.

## Directional shadow comparison

In VIS-REF, enable **Shadow motion test** or add `sweep=1`. The camera moves sideways by up to 2.4 m with a 120-frame period. Camera height, orientation, terrain seed, vehicle pose and lighting stay fixed. The PNG captures the final frame. Match the warm-up and sample count when comparing images. Use the sunset vehicle view for grazing angles near the vehicle and the industrial view for longer shadows. The campaign BEN-016 sweep remains the control for changing caster visibility throughout a full orbit.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_RENDER_QUALITY=custom IRON_SHADOW_SCALE=0.5 \
  IRON_REFERENCE_SHADOW_SWEEP=1 IRON_REFERENCE_CAMERA=vehicle IRON_REFERENCE_ENVIRONMENT=sunset \
  node benchmarks/engine-baseline.cjs VIS-REF 120 1920x1080
```

| Shadow map | Shadow draws P50 / P95 | Shadow triangles P50 / P95 | Shadow target storage |
|---|---:|---:|---:|
| Off | 0 / 0 | 0 / 0 | 0 MiB |
| 1024 × 1024 | 119 / 119 | 119,348 / 119,714 | 6 MiB |
| 2048 × 2048 | 119 / 119 | 119,348 / 119,714 | 24 MiB |
| 4096 × 4096 | 119 / 119 | 119,348 / 119,714 | 96 MiB |

All four runs used the sunset vehicle view at 1920 × 1080 with a fixed shadow reach. The three enabled sizes matched the geometry upload digest. The storage estimate combines RGBA8 and a 16-bit depth buffer before driver overhead. A 120-frame High BEN-016 campaign sweep submitted 82 / 89 shadow draws and 102,952 / 115,424 shadow triangles at P50 / P95. Software OpenGL ES rendered each option at the same sunset pose, the sunset view at maximum camera displacement, and the night industrial shot with a hover vehicle. The real cost of filtering and rasterizing the larger targets still needs GPU timing. The existing shadow map remains the default.

The runtime fingerprint was `919e178f21d0e9fedbd0cf5912c548b0ad566235a06dea31847d862728745c7c` with fixture `f1d029c26cf8876f8a577ed2d7a6656462ef87e2c15f7445f3c10e40a7ae19c3`.

## Map-authored point lights

VIS-REF can add a warm point light alongside the player vehicle. Use `?case=VIS-REF&camera=vehicle&environment=night&light=1` and compare against the same view at `light=0`. The chosen value appears in the capture metadata as `referencePointLight`. If enabled, the exported map includes the light object.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 IRON_REFERENCE_CAMERA=vehicle \
  IRON_REFERENCE_ENVIRONMENT=night IRON_REFERENCE_POINT_LIGHT=1 \
  node benchmarks/engine-baseline.cjs VIS-REF 40 1920x1080
```

Two 40-frame High runs at 1920 × 1080 matched geometry upload digests and submitted 464 draws, 515,984 triangles, 9,879,168 upload bytes and one planar reflection pass per measured frame. Both selected four fixtures because the authored point light shares the existing nearest-lamp budget. In software OpenGL ES at 1000 × 625, mean luma increased from 20.91 to 26.52 in the night vehicle view. The daytime control with the lamp disabled matched its previous RGB digest. The implementation uses the same attenuation, shader and resources as the scenery lamps. The existing per-preset light limit governs selection. Hardware GPU timing remains open.

The runtime fingerprint was `cd4bc69ce452a5d4156361024b5756eafcc5c6ceb35f6d22dd1d88f659e8d57b` with fixture `6f41eccfcef47d1359a5b21f88a439bd7d8bec3ce8796abf20269a4e77845fa6`.

## Hemispheric environment lighting

Open **Graphics → Custom → Hemispheric lighting** in the launcher or in the pause menu. The setting persists and also applies to the editor and model preview. A browser comparison can use the same scene twice with `?case=VIS-REF&camera=vehicle&environment=night&quality=custom&environmentLighting=0` and `environmentLighting=1`. The report records both the requested quality flag and whether the shader linked successfully.

The shader derives sky and ground fill from the active sky, fog, ambient and terrain palette. Surface orientation controls the diffuse contribution. On plated materials the reflected direction and material roughness govern the environmental highlight. Direct, fixture, headlamp and planar reflection lighting use their existing paths. WebGL compiles the optional program on first use and reuses it on subsequent toggles. If it cannot link or compile the variant, it uses the standard scene program. The named presets use the standard shader.

| Environment method | Phase 04 decision |
|---|---|
| Analytic hemispheric fill and armor highlight | Offer as an opt-in comparison in Custom. The implementation uses two extra RGB uniforms, the existing targets and the existing draw passes. |
| HDR cubemaps and prefiltered image-based lighting | Custom includes a procedural two-level cubemap trial for armor. Evaluate imported HDR assets and calibrated material response after defining linear color conventions. |
| Local reflection probes | One authored box probe reuses the map panorama. Evaluate multiple probes after measuring GPU cost. |

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 IRON_RENDER_QUALITY=custom \
  IRON_ENVIRONMENT_LIGHTING=1 IRON_REFERENCE_CAMERA=vehicle IRON_REFERENCE_ENVIRONMENT=night \
  node benchmarks/engine-baseline.cjs VIS-REF 40 1920x1080
```

Two 40-frame night vehicle runs at 1920 × 1080 matched geometry upload digests, with 464 draws, 515,984 triangles, 9,879,168 uploaded bytes and one planar reflection pass per measured frame. The baseline daylight vehicle image matched the previous reference pixel for pixel in software OpenGL ES at 1000 × 625. Enabling the prototype changed the daylight and night vehicle views and the industrial sunset view. Mean luma moved from 62.77 to 63.28, from 20.91 to 20.54 and from 59.28 to 59.52 respectively. GPU shader cost and performance across devices remain unmeasured.

The runtime fingerprint was `1653ba936860b25561e190938a121d60982567ff8e82d9f206f058126036bb43` with fixture `6f41eccfcef47d1359a5b21f88a439bd7d8bec3ce8796abf20269a4e77845fa6`.

## HDR scene buffer

Use **Graphics → Custom → HDR buffer and tone mapping** in the launcher or during a mission. VIS-REF accepts `quality=custom&hdrScene=1` and records the actual target as `sceneColorFormat` in the capture. In WebGL 1 this path uses a filterable, renderable `RGBA16F` scene texture and verifies framebuffer completeness. A context without the required support uses the existing RGBA8 scene or renders directly to the canvas when bloom and AA are disabled. Once a target format and size have been selected, they are reused until the settings or resolution change. [Khronos half-float render targets](https://registry.khronos.org/webgl/extensions/EXT_color_buffer_half_float/) · [Khronos half-float texture filtering](https://registry.khronos.org/webgl/extensions/OES_texture_half_float_linear/)

The final composite compresses highlights above a peak channel value of 0.75 while preserving channel ratios. The scene buffer retains the result of map exposure before that composite. With bloom active, the existing post-processing pass performs tone mapping. With bloom and AA disabled, HDR uses one composite draw. Reflections, bloom intermediates and the final canvas retain their RGBA8 path. This trial extends the scene buffer's range. Linear-light material conventions and HDR environment assets are separate work.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 IRON_RENDER_QUALITY=custom \
  IRON_HDR_SCENE=1 IRON_REFERENCE_CAMERA=combat IRON_REFERENCE_ENVIRONMENT=night IRON_REFERENCE_EXPOSURE=1.5 \
  node benchmarks/engine-baseline.cjs VIS-REF 40 1920x1080
```

The two 40-frame command-recording runs at 1920 × 1080 used the same night combat scene with bloom active. RGBA8 and RGBA16F matched the geometry upload digest, with 463 draws, 498,197 triangles and 9,893,424 uploaded geometry bytes per frame. Color texture storage rose from 28,690,050 to 36,984,450 bytes, an increase of 8,294,400 bytes or 7.91 MiB. Estimated depth storage stayed at 13,302,336 bytes. These counts describe the submission workload and allocation sizes. Representative GPU timings remain open.

Software OpenGL ES at 1000 × 625 reproduced the previous daylight control pixel for pixel. In the night combat scene at +1.5 EV, the RGBA16F readback recorded a peak RGB channel of 12.39 before the final composite, with bloom both on and off. The industrial sunset view reached 3.23 at the same exposure. Tests cover HDR target reuse, allocation failure and standalone tone mapping.

The runtime fingerprint was `10e06fe37186674622d380e58c6b7e37c5211824af24150fd8044d2d0a27869c` with fixture `6f41eccfcef47d1359a5b21f88a439bd7d8bec3ce8796abf20269a4e77845fa6`.

## HDR environment maps for armor

Open **Graphics → Custom → HDR environment reflections on armor**. In the benchmark use `?case=VIS-REF&camera=vehicle&environment=sunset&quality=custom&environmentLighting=1&environmentMap=1`. Toggle `environmentMap` to compare with the analytical highlight at the same camera pose and diffuse lighting. The capture records `environmentMapActive`. The HDR scene buffer is a separate setting.

Two procedural cubemaps of 32 × 32 texels per face represent the active environment. They encode RGB values from 0 to 4 in RGBA8 textures. The sharp map uses the palette and the sun direction. The rough map averages samples around each texel's direction. The plated armor shader blends the maps according to surface roughness. The maps are regenerated when the palette changes and disposed when the option is disabled. Local lights, diffuse hemispheric shading and planar reflections use the existing paths.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 IRON_RENDER_QUALITY=custom \
  IRON_ENVIRONMENT_LIGHTING=1 IRON_ENVIRONMENT_MAP=1 IRON_REFERENCE_CAMERA=vehicle IRON_REFERENCE_ENVIRONMENT=sunset \
  node benchmarks/engine-baseline.cjs VIS-REF 40 1920x1080
```

The paired 40-frame runs at 1920 × 1080 matched geometry upload digests, with 461 draws, 515,744 triangles and 9,879,168 geometry upload bytes per frame. The two cubemaps added 49,152 color texture bytes and no render pass. This case measures submission and storage. The fragment cost of two cubemap samples on plated surfaces remains unmeasured on hardware. Software OpenGL ES at 1000 × 625 reproduced the default daylight image pixel for pixel. Activating the map changed the sunset vehicle image with the default scene buffer and the night vehicle image with the HDR scene buffer. Average luma moved from 39.89 to 40.06 at sunset and from 20.51 to 20.56 at night.

The runtime fingerprint was `8f179df56f13e7b89405602181051605247b2ef324610aa81d819735908c2460` with fixture `6f41eccfcef47d1359a5b21f88a439bd7d8bec3ce8796abf20269a4e77845fa6`.

## Radiance HDR panorama import

In `benchmark.html?case=VIS-REF&camera=vehicle&environment=sunset`, choose a local **HDR panorama (.hdr)** before starting the capture. **Panorama exposure (EV)** changes the reflected source intensity from −8 to +8 EV independently of map exposure. A selected file enables the environment map in the capture. The JSON includes its name, dimensions, gain and SHA-256 when Web Crypto is available. The source file stays local. A map exported after the capture includes the baked cubemaps.

The decoder accepts Radiance RGBE panoramas with a 2:1 aspect ratio, standard `-Y +X` scan order, dimensions up to 4096 × 2048 and a 40 MiB file limit. It supports component RLE, flat pixels and legacy repeated pixels. The importer reprojects into the same sharp and rough cubemaps used by the procedural source. It stores their radiance on a logarithmic scale up to 4095 and reduces the source to 32 × 32 texels per face. The imported asset drives plated armor reflections. The visible sky and direct lights still use the chosen map palette. [Radiance format](https://radsite.lbl.gov/radiance/refer/Notes/picture_format.html)

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 IRON_REFERENCE_CAMERA=vehicle \
  IRON_REFERENCE_ENVIRONMENT=sunset IRON_REFERENCE_HDR=/path/to/panorama.hdr IRON_REFERENCE_HDR_EXPOSURE=0 \
  node benchmarks/engine-baseline.cjs VIS-REF 40 1920x1080
```

A synthetic 64 × 32 RGBE panorama and the map palette were compared in the same 40-frame sunset vehicle case at 1920 × 1080. Both sources matched the geometry upload digest. Their command streams recorded 461 draws, 515,744 triangles, 9,879,168 geometry upload bytes and 28,739,202 total texture bytes per measured frame. In software OpenGL ES at 1000 × 625, the imported panorama changed the sunset vehicle image. Mean luma moved from 40.06 with the procedural map to 41.34 with the imported panorama. The daylight view with environment mapping disabled matched the previous reference pixel for pixel. Hardware timing remains open.

The test panorama hash was `f09b025609a938516caa25a8224de2de66eab46494b8e72ecee265361b274ee8`. The runtime fingerprint was `08b84310f7aa85d17ce7b5a031ed79d54ac15ebb8696978d1f0a388c58728ef0` for the procedural capture and `ccb3384f25deeb2be23397265d2e8f1de5cb596cb22b54bc1e23c918c9c25bad` with the importer loaded. Both used fixture `6f41eccfcef47d1359a5b21f88a439bd7d8bec3ce8796abf20269a4e77845fa6`.


### Map and gameplay integration

Maps can embed a versioned pair of generated cubemaps in `lighting.panorama`. Their 48 KiB texture payload becomes a 64 KiB base64 value in JSON. The editor preview and gameplay consume the same baked data. An exposure or palette change reuses the imported cubes. Removing the panorama restores the active graphics preset's environment path. The default High preset renders an authored panorama on WebGL maps. Medium and Ultra also support it, while Low skips it and Custom uses its environment map setting. The default campaign and maps without an authored panorama retain their existing graphics preset behavior.

Software OpenGL ES at 1000 × 625 reproduced the procedural and imported sunset vehicle captures after serializing and reopening the map. The Low check rendered with the authored panorama present in the map data and with its GPU cubemaps disabled.


## Local reflection probes

To compare global and local reflections, open `benchmark.html?case=VIS-REF&camera=vehicle&environment=sunset&probe=1` and select an HDR panorama. The same view with `probe=0` uses global panorama reflections. The report records both the requested flag and whether the renderer applied a probe. A map downloaded after the capture includes the probe and baked panorama when both were selected.

A map supports one rectangular probe. The shader intersects the reflected ray with the box and samples the panorama in the direction from the box center to the hit point. It blends the result into hemispheric lighting near the edges. Outside the box it uses the palette-based reflection. The box is anchored at the terrain height under the editor marker. Edits and movement reuse the same terrain and baked textures.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_GEOMETRY_DIGEST=1 IRON_REFERENCE_CAMERA=vehicle \
  IRON_REFERENCE_ENVIRONMENT=sunset IRON_REFERENCE_HDR=/path/to/panorama.hdr IRON_REFERENCE_PROBE=1 \
  node benchmarks/engine-baseline.cjs VIS-REF 40 1920x1080
```

The two 40-frame runs at 1920 × 1080 matched geometry upload digests, with 461 draws, 515,744 triangles, 9,879,168 geometry upload bytes, 28,739,202 total texture bytes, and one planar reflection pass per measured frame. The probe adds shader work but uses the same cubemaps and passes. Hardware GPU cost remains open.

Software OpenGL ES at 1000 × 625 reproduced the default daylight image and the global sunset panorama control pixel for pixel. Moving the probe outside the visible scene produced the same image as hemispheric lighting alone. The local sunset probe produced a distinct image inside the box. All 14 test files passed.

Runtime fingerprint `932fb0e556bcd85bc2bd72fdb0f819bb316c15cd1a73d0e00a4aae6ee6227e2d`. Fixture fingerprint `cc79cef8250530c1056446fee5ecf72caf5520c8b56f1c3dada87ea51343c12c`.
