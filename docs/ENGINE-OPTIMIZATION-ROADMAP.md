# Iron Surge engine optimization roadmap

Start with browser instrumentation. The [baseline](ENGINE-PERFORMANCE-BASELINE.md) indicates that static map preparation, grass refreshes and CPU mesh assembly deserve the first experiments. The measured submission counts and target sizes justify profiling shadows and reflections on a real GPU. The [audit](ENGINE-OPTIMIZATION-AUDIT.md) records the current coverage and prerequisites for all 441 entries.

Phases are decision gates. Each candidate gets a separate change and a reproducible A/B run. Phase 2 can start as soon as its specific measurements are available. Later phases advance when workload evidence justifies them. Renderer experiments can use an opt-in flag and keep the existing WebGL 1 and Canvas 2D paths as references.

## Checkpoint · 2026-12-03

**Status:** Paused at the maintainer's request. Two of eight phases have local verification (3 and 7), with live browser combat validation still open for Phase 7. The current renderer and benchmark fixtures provide the working reference for the Visual Quality Rework audit.

- The latest runtime fingerprint is `56ce204c4a8559b2d78b531f5a8c73bb2d73fafd5d153c1eea3dfe9ef467edb7`. All 13 test files passed. The forest mesh buffer change preserved uploaded geometry and six software render views. Wet-route forest P99 moved from 22.19 to 18.61 ms, and measured temporary float mesh allocation volume fell from 345.88 to 101.01 MiB. Whole-sample CPU P95 rose from 6.94 to 7.25 ms in the campaign sweep. Keep that case in the hardware follow-up. [Forest staging results](ENGINE-PERFORMANCE-BASELINE.md#reuse-temporary-forest-mesh-storage-within-a-render-pass)
- Start the resume check with paired hardware-browser captures for instrumentation overhead, shadows, reflections, buffer uploads, and the optional indexed terrain and grass prefetch paths. Collect the campaign and wet streaming controls before deciding whether either experimental path should become a default. Run live combat after the scripted controls. [Browser A/B procedure](ENGINE-PERFORMANCE-BASELINE.md#repeatable-browser-ab)
- Streaming work still needs a bounded strategy for unseen tiles after a camera jump. Evaluate the CPU and visible coverage before changing synchronous generation. Phase 8 remains deferred until the WebGL hardware baseline identifies a suitable workload. [Streaming](#6-world-streaming) · [GPU-driven architecture](#8-advanced-gpu-driven-architecture)

## Acceptance status

| Phase | Local evidence | Open acceptance work |
|---|---|---|
| 1. Instrumentation | Counter reconciliation and timer-query lifecycle tests pass. The fixed-size browser benchmark has a timing-only control for measuring renderer instrumentation overhead. | Verify real driver queries, browser interval capture and the armed overhead threshold with paired hardware runs. |
| 2. Low-risk changes | Grass packing, resident uploads, mesh visibility and conditional reflections have paired command or CPU measurements and matching software-rendered references. | Measure buffer stalls and pass costs on the target GPUs. |
| 3. Spatial queries | Segment traversal and the actor broad phase have paired measurements and contact parity. The campaign and four-player replays also agree. | A dynamic index needs a workload where the filtered actor scan remains a measured bottleneck. |
| 4. Rendering | Reusing adjacent vehicle normal lengths saved about 10–11% at P95. The opt-in indexed terrain path preserved draw counts and software reference images. | Measure draw submission, GPU frame time, shadows, overdraw and LOD options on target hardware. |
| 5. Assets | The opt-in full-attribute index reduced static payloads by 29–44%. The updated hash reduced indexed preparation by 7–11% with matching payloads. | Measure browser load latency, driver allocations and the GPU benefit before choosing a default. |
| 6. Streaming | A bounded cache and row-based opt-in prefetch reduced grass stalls. Reusing the shared corners in foliage quads reduced forest CPU P95 by 23–24%. Reusing forest mesh storage cut cumulative float mesh allocations while preserving geometry uploads. | Verify idle availability and tile costs in the browser. Large jumps still generate uncovered tiles synchronously. |
| 7. Simulation | Campaign and co-op state parity hold over the 108,000-tick authority replay. BEN-015 separates burst, wreck physics and assembly costs, and the assembly optimization lowered CPU P95 by 46% with matching uploads. | Validate under live browser combat before adopting perception scheduling or additional pools. |
| 8. GPU-driven work | Deferred pending a measured workload and a real-GPU WebGL control. | Compare an isolated candidate on two relevant hardware tiers after the WebGL bottleneck is established. |

The current environment provides a Node command recorder and a software OpenGL ES replay. The browser launch and local HTTP bind failed, and the sandbox did not expose a GPU device. The hardware acceptance gate remains open. See the [performance baseline](ENGINE-PERFORMANCE-BASELINE.md) for reproduction commands and metric limits.

## Shared acceptance gates

- Pin the source fingerprint, fixture seed, input replay, viewport, rendering pixel size, DPR, browser, renderer, GPU/driver and capability flags. Record median, P95/P99, maximum, logical bytes and cold-load latency. Run comparable variants at least five times after warm-up. Increase the sample size for noisy or long-tail metrics.
- For an optimization, aim for a repeatable improvement of at least **10% in its primary metric**, larger than measured run-to-run variation. Treat a repeatable **5% regression** in an unrelated core metric as a review gate. These are comparison criteria, with exceptions documented against a concrete visual gain or supported hardware need.
- Use the existing correctness tests and replay identical inputs in campaign and co-op. Compare collisions, projectile hits, terrain passability, outcomes and snapshots. Cover tracked and hover movement, imported bridges and water, and destructibles. Visibility and quality settings must remain independent of authoritative gameplay.
- Capture visual references at fixed camera poses and times and run a continuous camera replay. Changes described as appearance-preserving must retain the current full forest crowns, density, terrain boundaries, road joins, shoreline shape, water/bridge placement and editor drag feedback. Where quality may change, document the targeted error tolerance and affected shots before implementation.
- Compare a single candidate against the current path. Baseline fixed resolutions are 1920 × 1080, 2560 × 1440, 3440 × 1440, and 3840 × 2160. Record frame budgets as targets, not pass claims. Track 33.33, 16.67, 11.11, 8.33, and 6.94 ms for 30, 60, 90, 120, and 144 FPS respectively.
- Protect file-based launch and the existing host. Optional extensions fail back to the current path. A Worker or alternative backend needs explicit cancellation, disposal and stale-result handling before use in the editor.

## 1. Performance instrumentation

| Field | Plan |
|---|---|
| Scope | Add opt-in per-frame counters for draw submissions, triangles, upload bytes, estimated CPU/GPU resource bytes, active entities, cull reasons, LODs, tile cache hits and misses. Separate campaign simulation, AI, mesh build, renderer submission, editor update and presentation. Add asynchronous GPU pass timings when supported and JSON export for deterministic replays. |
| IDs | PRF-001–024, PRF-032–033, WEB-019, BEN-010, BEN-013–014, BEN-016, BEN-018 |
| Dependencies | Node harness, existing FPS HUD and tests, a working target browser on real GPU hardware. Use asynchronous disjoint timer queries where available. |
| Acceptance | Browser export records raw rAF intervals and separate CPU spans. GPU samples report capability and disjoint/invalid samples. Counts reconcile with a sampled frame trace. Disabled instrumentation adds no new rendering or synchronous GPU wait. Armed overhead target is below 3% on BEN-016. |
| Required benchmarks | Existing Node fixtures plus browser BEN-010, BEN-013, BEN-014, BEN-016 and BEN-018 at 1080p first, then the resolution matrix. |
| Expected benefit | Distinguish dynamic geometry generation, vegetation stalls, submission, fragment work, and residency. Provides evidence for regression gates. |
| Risks and rollback | Observer effects and unsupported extensions. Default to counters off. Keep timings unavailable when unsupported. Revert the affected instrumentation independently. |

## 2. Low-risk performance improvements

| Field | Plan |
|---|---|
| Scope | First profile grass tile rebuilds and reuse. Test skipping empty or already-resident uploads and tightening packed buffer updates. Measure entity visibility before procedural mesh generation with separate main, shadow and reflection eligibility. Profile conditional planar reflection on surfaces with and without reflection contribution. |
| IDs | VIS-001–003, VIS-008, REN-004, REN-012, REN-014, WLD-012–013, CPU-006, CPU-020, WEB-012, LGT-015, PRF-024 |
| Dependencies | Phase 1 counters for uploads, cache churn, build time and pass GPU time. Existing city, campaign and editor visual fixtures. |
| Acceptance | Each candidate independently clears the shared A/B gate. Grass work drops on BEN-014 without holes at tile or camera boundaries. An off-camera caster and reflection sentinel remain visible. Inspect GPU buffer bytes and warm repeat uploads to catch stalling reuse strategies. |
| Required benchmarks | BEN-010, BEN-013, BEN-014, BEN-016, BEN-018, plus screenshots with water, night pavement, and crossing vegetation tile boundaries. |
| Expected benefit | Lower P95/P99 on grass-window changes, smaller commands and fewer avoidable CPU mesh builds. Conditional pass savings depend on GPU traces. |
| Risks and rollback | Culling objects consistently across camera passes and unsafe GPU buffer reuse. Keep flags per change and revert individual paths. |

## 3. Spatial architecture

| Field | Plan |
|---|---|
| Scope | Audit grid occupancy and long-ray bounding-rectangle overfetch. Compare a grid supercover traversal against the existing static grid path with a slow oracle. For many moving units compare a dynamic grid against a dynamic AABB tree and sweep-and-prune on identical workloads. Keep the rendering quadtree unless evidence supports changing it. |
| IDs | SPA-001–011, PHY-004–005, PHY-011, PHY-013, PHY-030, AI-003, DST-008–009, VIS-005 |
| Dependencies | Phase 1 candidate/interval counters, slow reference queries, seeded rotated footprints, bridge/water and destruction fixtures. BEN-005–007 need stress-only actor workloads. |
| Acceptance | Exact nearest-hit, overlap and blocking parity for randomized and boundary fixtures, including diagonal and vertical rays, dead props and rotated footprints. Candidate reduction must yield a repeatable end-to-end win after including rebuild/update cost. |
| Required benchmarks | BEN-005–007, BEN-013, BEN-015–016 plus static and dynamic spatial microbenchmarks. |
| Expected benefit | Less broad-phase work in dense city traces and large actor lists. |
| Risks and rollback | Removed candidates, bucket churn and stale membership. Preserve the existing query path as an oracle and fallback until proven. Select at most one new dynamic index. |

## 4. Rendering optimization

| Field | Plan |
|---|---|
| Scope | Compare indexed geometry and optional forest instancing using shared variants, then compare opaque front-to-back ordering with current merging. Prototype screen-error LOD and deadband only after LOD telemetry. Investigate shadow refresh and pass costs. Trial depth prepass or occlusion only if GPU traces show significant hidden fragment work. |
| IDs | REN-001–013, REN-015–016, VIS-006–010, LOD-002–004, LOD-007, LOD-010–011, TER-015, VFX-007, LGT-004–010, ADP-003–006, ADP-012 |
| Dependencies | Phase 1 GPU timing, Phase 2 render baseline, Phase 3 only if scene queries are an obstacle. Check WebGL extensions and vertex-format limits. |
| Acceptance | Instancing preserves tree placement, silhouettes, leaf masks and shadows. Indexing preserves seams and full vertex attributes. Count triangles, draws, bytes and GPU ms per pass. Check transition sweeps at 62/128 m, editor zoom and cockpit/third-person cameras. Validate Canvas 2D and the existing non-instanced path. |
| Required benchmarks | BEN-001, BEN-003–004, BEN-008, BEN-013–016 and full resolution matrix. Use repeated view rotations and cases with large overdraw. |
| Expected benefit | Lower submission, generation and transfer cost for large repeated geometry. Fragment savings depend on target scene and resolution. |
| Risks and rollback | New layout or driver issues, popping, overdraw and duplicated draw buffers. Retain the current path per feature and reject candidates without an end-to-end win. |

## 5. Asset optimization

| Field | Plan |
|---|---|
| Scope | Inventory static bytes by family. Test full-attribute deduplication, separate layouts and quantization for procedural terrain/buildings. Add per-map vertex/byte validation. Test a city building distance tier only once profiling identifies the cost. Defer file compression and glTF tooling until reusable external model/texture assets enter the workload. |
| IDs | AST-001–013, AST-015–022, TEX-001–005, TEX-009, TEX-012, CTY-001–002, CTY-004–012, TER-002–005, TER-009, TER-011–014 |
| Dependencies | Phase 4 buffer-format experiment, mesh bounds and resource counts from Phase 1, offline geographic fixtures. |
| Acceptance | Compare retained/transient bytes, generation time and GPU loads. Use 100% hit parity with existing gameplay collision. Run shoreline, roundabout, facade and roof comparisons. Keep road and shoreline source fidelity within a pre-agreed tolerance for each layer before admitting simplification. |
| Required benchmarks | BEN-001–002, BEN-010, BEN-013, BEN-016, BEN-018, and editor export/reimport. |
| Expected benefit | Smaller asset and terrain payloads and less initialization duplication at equal visual quality. |
| Risks and rollback | Cracked terrain or loss of source accuracy from welding/simplification. Keep original source geometry, and allow existing layouts and unsimplified fallback. |

## 6. World streaming

| Field | Plan |
|---|---|
| Scope | Start with persistent ownership and generation/upload quotas for grass and terrain. Compare time slicing with worker generation and transferables. Page static geometry by existing chunks while the authoritative terrain/solid query structure stays coherent. Test optional prefetch and hysteresis only after the simple queue is stable. |
| IDs | WLD-001–016, WLD-019–020, CPU-016–019, WEB-005–007, WEB-009, WEB-012, CTY-003, CTY-015, CTY-020, TER-001–006, PRF-020 |
| Dependencies | Phase 1 cold-load/streaming telemetry, asset bytes from Phase 5, serializable render-only boundaries, and compatible local/hosted fallback. Use import cache versions and stable tile keys. |
| Acceptance | BEN-014 reduces regeneration spikes and respects upload/memory quotas during a long straight run, turn, teleport and reversal. BEN-018 shows no monotonic same-map logical resource growth after warm-up. Render tiles may lag visibly only within agreed coverage rules. Gameplay collision and editor changes remain authoritative when render data is pending. |
| Required benchmarks | BEN-010, BEN-013–014, BEN-017–018, repeated edit/undo/import and water or bridge crossings. Run BEN-011/012 only with a harness capable of paged test worlds. |
| Expected benefit | Static display working set scales with local visibility and reduces large map load and upload spikes. |
| Risks and rollback | Cancellation races, visible holes and stale collision. Retain synchronous generation and current file launcher as fallback. Prefer one queue over a generalized job engine. |

## 7. Physics and simulation optimization

| Field | Plan |
|---|---|
| Scope | Start with measurements of ray candidates, AI perception and visual debris. Evaluate LOS caching with deterministic invalidation and staggered perception. Add visual debris and projectile pooling only when allocation or bursts dominate. Review campaign fixed-step parity independently. Compare existing direct steering against small grid A* only if navigation quality requires a path planner. |
| IDs | PHY-001–014, PHY-022–032, SPA-006–007, AI-001–007, AI-017–018, LOD-013–016, DST-001–009, VFX-001–005, ADP-009–010 |
| Dependencies | Phase 1 timings, validated spatial queries from Phase 3 if used, seeded input/collision replays and agreed AI reaction tolerances. |
| Acceptance | Identical authoritative collision and hit outcomes for fixed input replays where behavior is intentionally unchanged. Document any approved timing-policy changes and test maximum perception delay, fairness, co-op and destructive obstacle removal. Do not approve camera-dependent physics throttling. |
| Required benchmarks | BEN-005–009, BEN-015–017, plus campaign/co-op regression tests, tracked/hover and projectile sweeps. |
| Expected benefit | Lower dense-combat and repeated destruction spikes when they are demonstrated. |
| Risks and rollback | Trajectory, tick or co-op synchronization changes. Isolate visual effects from authority. Revert simulation experiments separately. |

## 8. Advanced GPU-driven architecture

| Field | Plan |
|---|---|
| Scope | Evaluate WebGPU in a separate prototype. Benchmark one business case first, such as large vegetation visibility, then compare CPU instanced WebGL and GPU compute/indirect submission. Add Hi-Z, HLOD or clipmaps only when the corresponding CPU or GPU limit remains. Keep backend-specific experimental techniques out of the default path until proven. |
| IDs | WEB-008, WEB-010–011, WEB-016–022, VIS-010–017, REN-017–030, LOD-018–022, TER-007–008, TER-017–024, LGT-017–023, ADP-013–016 |
| Dependencies | Shipped instrumentation, one established WebGL control workload, capability probing, hardware-browser matrix, and mature asset/streaming metrics. |
| Acceptance | Demonstrate a repeatable gain over the best measured existing backend on at least two relevant hardware tiers. Cover render/editor correctness, recovery, fallback, resource memory, GPU timings and implementation cost. Unsupported architectures retain WebGL 1 or Canvas as appropriate. |
| Required benchmarks | BEN-002–004, BEN-009, BEN-011–014, BEN-016–018 where supported and the full resolution matrix. |
| Expected benefit | Higher large-scale submission and visibility throughput where work is demonstrably constrained. |
| Risks and rollback | Feature coverage, duplicating rendering behavior and architecture lock-in. Stop after the prototype if metrics do not justify maintenance. WebGL remains the reference. |

## Decisions to defer until evidence exists

| Decision | Compare with an identical workload |
|---|---|
| Spatial partition | Existing grid and quadtree, then dynamic grid versus dynamic AABB tree versus sweep-and-prune for the affected query. |
| Terrain | Improve existing chunks first. Compare with CDLOD or clipmaps only for workloads the current approach cannot meet. |
| Lighting | Fixed-slot forward baseline before Forward+, clustered or deferred. A light-count bottleneck must justify a new pass/storage model. |
| Entities | Keep specialized arrays and buffers. Compare narrow layout changes against ECS only if iteration or lifecycle dominates. |
| Compression | Packed procedural data first. Meshopt and Draco are alternatives for an external asset transport problem. |
| Adaptive quality | Use paired frame data and one measured quality knob first. Add bounds and hysteresis before multiple independent controls. |
