# Phase 13 completion report

**Decision:** PASS WITH LIMITATIONS for the initial combat VFX package.

## Implementation

Vehicle destruction now has a flash and halo, ground shockwave, layered fire and smoke, and secondary debris. All six existing weapons have distinct launch, flight and contact cues. The firefight and mixed arsenal references run the normal simulation and share the projectile and effect renderer with gameplay. Particle pooling, the transient light slot and the graphics presets are reused. The rail beam's cylindrical strands were replaced by crossed ribbons. The Low preset particle pass now preserves canvas alpha.

## Visual comparison

The first pair shows the same reference vehicle destruction before and after the rework. The other pairs compare the first and final vehicle destruction in the Broken Signal campaign at matching simulation ticks.

[Before and after captures and Low–High mission comparison](captures/phase-13-comparison.jpg)

Both presets retain the broad flash and ground ring. High adds a wider bloom around bright cores and more ambient detail. At close range the brightest core briefly hides part of the destroyed hull. Distant targets remain harder to pick out in dark scenes, especially through lingering smoke.

## Performance

The paired BEN-015 command-recorder result at 1920 × 1080 isolates the initial vehicle destruction changes. Draw calls and submits are shown separately in the baseline. [BEN-015 comparison](PERFORMANCE_BASELINE.md#vehicle-explosion-reference)

| BEN-015 metric | Before | After | Change |
|---|---:|---:|---:|
| Draw calls P95 | 620 | 620 | 0 |
| Live particles P95 | 515 | 547 | +32 (+6.2%) |
| Particle upload P95 | 134,376 B | 145,200 B | +10,824 B (+8.1%) |

The mixed arsenal was timed by replaying the recorded renderer commands on Radeon 8060S Graphics with Mesa 26.0.8 via EGL and OpenGL ES. Both presets used 1280 × 720, 24 warm-up frames and 72 measured frames. Queries use the renderer's existing pass boundaries. The GPU sum is calculated per frame before taking percentiles.

| Preset and pass | P50 | P95 | P99 |
|---|---:|---:|---:|
| Low scene and total | 0.409 ms | 1.122 ms | 1.688 ms |
| High shadow | 0.460 ms | 1.587 ms | 1.819 ms |
| High reflection | 0.124 ms | 0.574 ms | 1.043 ms |
| High scene | 0.620 ms | 1.334 ms | 2.241 ms |
| High post-processing | 0.027 ms | 0.114 ms | 0.138 ms |
| High GPU sum | 1.309 ms | 2.755 ms | 3.106 ms |

Two additional High runs with particles enabled put the total GPU P95 at 2.475 and 2.763 ms. A control run that bypassed particle drawing while preserving the blast lights and scene geometry measured 2.355 ms. The runs establish the overall cost range on this GPU. Replay variance makes the small particle-only difference unsuitable as a regression threshold. High's shadow and scene passes are the main measured contributors.

Headless Firefox measured an end-to-end P95 interval of about 33.2 ms on both presets. That capture includes browser scheduling and game work. The native GPU timings cover the named rendering passes. The software captures and AMD browser report are described in the mixed arsenal baseline. [Mixed arsenal metrics](PERFORMANCE_BASELINE.md#mixed-arsenal-reference)

## Technical validation

- All 60 Node tests passed on the completed runtime, and the renderer replay completed without graphics errors.
- Firefox replayed the full stock Broken Signal mission with identical recorded player inputs on Low and High. Both runs destroyed four relays, defeated five enemies and reached extraction on tick 3577 with 77 HP. The scripted replay uses the regular damage, movement, particles, wreckage, renderer and HUD. Ten matched checkpoints were inspected or retained. The campaign victory dialog appeared on both presets.
- Mixed Arsenal reached the same three overlapping detonations and active rail beam on Low, Medium, High, Ultra and Custom. The Custom smoke check used bloom off and 70% ambient particle density.
- The 180-frame browser capture retained the same logical terrain, forest, grass, render target and particle scratch sizes from first sample to last on both presets. The particle pool peak in Mixed Arsenal was 507 of 760. Long-session GPU memory profiling remains open.

The initial package is ready to fold into the broader visual work. A representative cross-device performance budget, long-session profiling and readability checks across the remaining missions are outstanding. Shadow stability and material calibration return to the Phase 04 queue.
