# Iron Surge

Iron Surge is a browser-based 3D tank action game. Command the experimental IS-09, destroy the rogue machine network's objectives, then reach extraction. Switch between tracks and hover to cross terrain and hazards, use cover, and pick the right weapon for each engagement.

[![Iron Surge cover with the IS-09 in the Mixed Arsenal firefight](docs/media/readme-cover.jpg)](https://marcin.petrow.pl/iron-surge/)

**[▶ Play Iron Surge](https://marcin.petrow.pl/iron-surge/)** · **[Open the Mixed Arsenal benchmark](https://marcin.petrow.pl/iron-surge/benchmark.html?case=VIS-REF&camera=arsenal)** · [Engine and algorithms](#engine-and-algorithms)

## Wing Command and Field Operations · Phases 19–20

Open [Operations Lab](dist/operations.html) to run the same 30 Hz test range across three phases. The [campaign comparison](demos/operations.html) shows four matching camera angles in Broken Signal. The lab records orders and re-simulates them when you rewind. The campaign replay uses a short buffer of actual vehicle poses.

| Solo control | Action |
| --- | --- |
| Z / X / V | Follow in formation, hold current positions, attack a marked hostile |
| B | Arc discharge, up to four visible links with a slow effect and an eight-second cooldown |
| N | Five rockets at the locked position with a thirteen-second cooldown |
| G | Cycle field, copper and silver looks in the WebGL film pass |
| J | Toggle adaptive internal resolution, between 70% and 100% of the selected scale |
| R | Enter or leave the last ten seconds of the current mission |
| C / T / Space in replay | Cycle chase, orbit and side cameras, change speed or pause |

Aim at a hostile to prioritize it. Without a marked hostile the command layer selects a visible enemy near the aim direction. Two hover escorts seek safe positions, provide covering fire and take damage from nearby hostiles. These orders and weapons are exclusive to solo campaign missions.

An elite and a three-stage Warden are selected from the nearest mobile opponents. Destroy the elite to receive a timed regroup or area-control task, then defeat the Warden. Red rings warn of an incoming strike. Optional objectives grant repair and ammunition bonuses and never gate the original extraction. The lab uses an invulnerable scripted target and simplified rendering. Campaign replays pause simulation, interpolate recorded vehicles and replay projectiles and selected effects against current terrain and weather. They do not reconstruct earlier states of buildings or record audio.

## Tactical AI · Phase 18

Open [Tactical AI Lab](dist/tactical.html) or the [six paired snapshots](demos/tactical.html). Click a tank to inspect its role, order, morale and last contact. The map shows actual tracks, dashed planned routes and approximate sensor coverage. Use the chase camera for a simplified WebGL view with the game’s vehicles. The lab supports pause, rewind, one-second increments, playback speed, weather, hour, detection difficulty, team size and paired PNG export.

Solo campaign enemies now share timestamped contacts in squads of up to five. Scouts flank, heavy vehicles advance, support and sniper units maintain distance, and a leader coordinates each squad. A lost contact triggers a search, then expires after 13 seconds. Individual visibility still gates shots. Morale depends on damage, casualties and commander loss. Buildings provide hard cover. Trees and wreck positions provide concealment or rally points without new projectile colliders. Bounded A* routes react to fires, craters, water and bridge gaps. The director alternates pressure and regrouping and allows at most two pairs of reinforcements per mission. Co-op and editor test runs keep the previous planner.

Each comparison runs two MissionSimulation instances at 30 Hz. The phase 17 instance has no planner attached. They share inputs, starting vehicles, geometry and timed events on a flat test range. A scripted target records incoming damage without dying. Difficulty adjusts phase 18 perception only. Gate and Counterattack sample the same engagement at 8 and 14 seconds. Other trials introduce smoke and a direction change, leader loss, a broken crossing or a night storm. These are controlled scenarios, not measurements of campaign win rates.

## Living World · Phase 17

Open [Living World Lab](dist/living.html) in a WebGL browser or inspect the [six matched comparisons](demos/living.html). Select a shot to restore its camera and clock. Drag to look around. Start or step by one second, change the weather, adjust the cycle speed, wind, ground moisture and fire intensity. Enable sound with the audio button. The drive action starts a fresh pass in the selected biome.

In solo WebGL missions the sun and shadows move over a roughly nine-minute day. Weather changes smoothly between clear skies, mist, rain and thunderstorms. Lava maps stay dry. Wind moves foliage and carries fire through dry vegetation. The five habitat recordings mix with rain, thunder and branch breaks. Explosions scatter a flock. Insects and fireflies appear in the autumn forest and delta.

The tracked player crushes brush and small trees. Snow, sand and wet earth change contact height along the tracks. The mission retains cleared plants and burn locations until restart. The renderer shows the nearest 16 burn centres and the simulation retains the last 1,800 paired track samples. Editor previews and co-op retain the previous simulation.

The comparisons use the same Southern Floodgates map, biome, camera, inputs and fixed simulation ticks at 60 Hz. Both renders use High at 960 × 540 with camera shake, TAA and depth of field off. Phase 16 uses the original biome lighting and weather. Phase 17 uses the hour and weather specified in the six presets in `dist/living-stage.js`.

## Landscapes

Use **Landscape** in the solo launcher to override the sector or select **Original terrain**. The browser remembers the choice. Co-op keeps its shared map. Map Editor saves the same landscape IDs under **Biome**. Explicit lighting and weather take precedence over landscape defaults. Choosing a landscape leaves the mission layout, water and lava hazards in place.

| Landscape | ID | Solo default | Features |
| --- | --- | --- | --- |
| Red Mesa | `canyon` | Sector 1 | Cacti, sand ripples, dusty ridges |
| Monsoon Reach | `delta` | Sector 2 | Palms, wet grass, mist, lower relief |
| Cinder Rift | `cinder` | Sector 3 | Burnt trees, embers, dark volcanic ground |
| Frostline | `taiga` | Sector 4 | Snow, conifers, cold light and higher ridges |
| Copperwood | `amber` | Any sector via override | Mixed autumn canopies, falling leaves, warm sunlight |

Fly through [Biome Lab](dist/biomes.html) with WASD, Q/E and pointer drag. Toggle animation, weather, light and resolution. [Landscape atlas](demos/biomes.html) compares two fixed camera poses on the Southern Floodgates benchmark, using the same map layout at 960 × 540 on High. The original view uses the unmodified map profile.

### Understory

Open [the five comparisons](demos/understory.html) or toggle **Krzewy i paprocie** in [Biome Lab](dist/biomes.html). The **Podszycie** camera sits on the forest verge. The original, unthemed map retains its previous vegetation.

The five landscapes and the five vegetation profiles in the editor have their own mid-height plants. Junipers and bracken grow in the taiga, agave and sage in the desert, hazel and ferns in the autumn forest, broad leaves and waterside reeds in the delta, and thorn scrub in volcanic terrain. Plants use a separate seeded stream, share the forest tile cache, simplify at medium range and disappear at the far detail level. They do not block vehicles. Blasts remove plants within their radius for the rest of the mission.

## Adaptive audio

Open [Audio Lab](demos/audio.html) for a 44-second sequence, directional effects and a vehicle speed control. Both the game and the lab read the same embedded MP3 banks in `dist/audio-bank.js`. Audio starts after user interaction. The loops and one-shot samples are generated original material. Playback, spatialization and mixing use Web Audio.

Choose **Adaptive** in the launcher or pause menu. Contact introduces distant drums over strings. Nearby fire brings in the battle ensemble and renews a four-second combat hold. Heavy fire and damage at or below 25 HP increase the percussion layer. During extraction the strings rise. **Dark strings** and **War ensemble** lock the mix to one style. Music can be muted independently.

The two combat loops run at 96 BPM and start on the same clock. Offsets and lengths in the bank are in seconds. Engine idle, revs and tracks are independent loops. Effects use slightly varied playback rates and distance filtering. Loud transients briefly reduce music gain.

## Visual demos

Open [Destruction Lab](dist/destruction.html) for eight 60 Hz trials. Select a scene, replay it from zero or step with the arrow keys. Click a component to fire, adjust weapon energy and wind, and show structural stress. Drag to turn, fly with WASD and Q/E, or use the on-screen controls. The phase switch replays the same inputs using whole-object or sectional damage.

The [phase 12 / 13 comparison](demos/phase-13.html) uses the phase 12 engine from `187d477` and the phase 13 engine with identical test fixtures, camera poses, weather and ticks. Both use High at 1280 × 720 with TAA, depth of field and camera shake disabled. The fixtures are shared test assets, not original phase 12 levels.

Solo missions use sectional damage on eligible hangars, barricades and water crossings, with material-dependent debris and local AI detours. The support model uses load-bearing sections. It does not simulate continuous structural stress. Network play keeps the previous collision model. Imported city geometry and lava crossings do not gain modular bridges.

Open [Physics & Combat Lab](dist/physics.html) for six deterministic 60 Hz trials. Select a shot, use the replay button to start from zero, or step in either direction. Drag to look around and use WASD and Q/E to fly. The projectile camera follows the scripted flight. The lab synchronizes the primary shot to hit at 0.90 s for each weapon, while the campaign uses weapon-specific ballistics. The live phase switch resets and replays the trial with the phase 12 rig disabled or enabled.

The [phase 11 / 12 comparison](demos/phase-12.html) contains twelve WebGL captures. Phase 11 uses the game files from `eeb7131` with the same test stage as phase 12. Both runs use High at 1280 × 720, with camera shake, TAA and depth of field disabled. The shot definitions in `dist/physics-stage.js` specify the camera, simulation tick, weapon and hit zone. Initial particle and debris seeds are shared. Extra events can change subsequent particles.

Solo missions use spring suspension and individual tread articulation on the IS-09. Vehicle motion, exhaust, mud, projected damage, debris and the chase camera are presentation effects. The normal chassis and aiming geometry remain authoritative for hit detection. Glancing cannon hits can inflict reduced damage and produce one deflected round. Secondary explosions affect presentation and loose debris. They do not apply repeated combat damage. Networked missions retain the existing synchronization and damage rules.

Open [Graphics Lab](dist/graphics.html) from the local server. Drag the divider to compare a frozen moment with and without the ten phase 11 effects. Drag the image to look around, use WASD to move, Q/E to change height or use the on-screen controls. Select a shot to restore its camera and weather. Each effect has a switch and strength control. Low bypasses the entire extension. Both sides use the same High base quality. The frame counter includes the reference redraw when the camera moves.

The [phase 10 / 11 comparison](demos/phase-11.html) contains five 1280 × 720 pairs. Phase 10 uses commit `42baa0a`. Phase 11 uses Cinematic with two temporal samples. Both renders use the same simulation tick, random seeds, weather and camera from `graphics-stage.js`, with camera shake disabled. The live lab keeps accumulating temporal history.

In the game, **Graphics → Graphics FX** follows the quality preset by default. Custom quality requires an explicit FX selection. Reduced motion disables temporal jitter, lens blur and chromatic aberration. The shader requires fragment high precision. Without a readable depth texture, the renderer retains parallax, metering, chromatic aberration and the film LUT. Screen-space reflections, indirect light and contact shadows cannot see surfaces outside the camera view. Temporal reprojection uses the camera transform and depth rejection, so fast moving objects can leave trails.

Open [Living Battlefield](dist/battlefield.html) on a local server for seven 12-second scenarios. Click the ground or water to add impacts, change rain and wind, scrub the timeline or replay from the beginning. The [phase 9 vs 10 comparison](demos/phase-10.html) uses the same event coordinates, seed, fixed simulation ticks and camera poses on both builds. The storm clock runs faster in the demo. Capture poses are defined in `dist/battlefield-range.js`.

In WebGL missions, blasts on unobstructed soil can excavate the ground. Solo vehicle contacts follow the new height. Networked sessions preserve the original shared height field. Fire spreads between nearby patches and can ignite hangars. It is an environmental effect and does not change player health. Hangars show partial collapse below 55% health and lose their collision volume when destroyed. Mission-local budgets keep six craters, 20 fallen tree meshes, 112 wreck fragments, 24 active fire sites and 16 recent scorch centres. Fallen forest trunks stay excluded from regenerated tiles until the mission resets. Smoke integrates eight density samples through each moving local volume.

Open the [phase 9 effects lab](dist/vfx.html) from a local server. Choose a vehicle detonation, a ballistic flight or one of four weapon impacts. Each of the ten cinematic additions has a toggle and a 0–150% slider. These controls affect the lab only. Use the same scene, playback speed and resolution when comparing frame rates. Playback starts paused with motion effects disabled if the browser requests reduced motion.

The [phase 8 to 9 comparison](demos/phase-9.html) freezes five pairs at matching camera poses and simulation times, with camera kick suppressed. The flight and plasma shots use controlled inputs. The [earlier VFX comparison](demos/vfx.html) covers phase 7 to 8. In missions, nearby enemy destruction can briefly slow solo play, with a four-second cooldown. Multiplayer timing stays unchanged. Screen distortion and heat shimmer use the WebGL composite pass. The horizontal flare requires bloom.

Open [the comparison gallery](demos/index.html) from a local checkout, or serve the repository root with `python3 -m http.server 8000 --bind 127.0.0.1` and visit [the local gallery](http://127.0.0.1:8000/demos/). The gallery includes all ten development phases. Phases 6 and 7 let you compare three versions of each shot. Keep the shared `demos/images/` folder next to the HTML files. The playable game in `dist/` does not load the gallery assets.

## The game

- **Four campaign missions** take you through the refinery of Broken Signal, the dams of Flood Zone, the caldera of Machine Core, and the large Industrial Belt.
- **Six weapons** have distinct roles and visual cues. Use the Cannon, Pulse, Grenade Launcher, Rail Beam, Plasma, and Cryo. The Cannon has unlimited rounds, and the other weapons consume charges.
- **Private co-op for 2–4 players** supports same-browser rooms and direct WebRTC connections. The host runs Flood Zone, and the team shares objectives and extraction. [Multiplayer guide](docs/multiplayer.md)
- **Map Editor** creates, previews, validates, and playtests missions. Export portable `.ironmap.json` files or generate a map from geographic data. The **3D Models** gallery and **Vehicle Generator** let you inspect the same seeded vehicle geometry used in the game. [Editor guide](docs/edytor-map.md)

### Gameplay gallery

| Mixed Arsenal | IS-09 in hover mode | Flood Zone map editor |
| :---: | :---: | :---: |
| [<img src="docs/media/mixed-arsenal.webp" width="248" alt="IS-09 beside three overlapping vehicle explosions">](docs/media/mixed-arsenal.webp) | [<img src="docs/media/hover-mode.webp" width="248" alt="IS-09 hovering over a road at sunset">](docs/media/hover-mode.webp) | [<img src="docs/media/map-editor.jpg" width="248" alt="Flood Zone preview with map markers and editor settings">](docs/media/map-editor.jpg) |
| Shockwaves and weapon fire | Cyan hover thrusters at sunset | Terrain, objects and map settings |

The gallery uses captures from the running game and editor. [Compare the original and updated explosion](docs/rendering/captures/phase-13-comparison.jpg)

### Controls

| Input | Action |
| --- | --- |
| W, A, S, D or arrow keys | Drive and turn |
| Mouse | Look and aim |
| Left click or F | Fire |
| Space | Jump in track mode |
| 1–6 | Select a weapon |
| Q | Switch between tracks and hover |
| C | Switch camera |
| M | Toggle the sector map |
| Esc | Pause |

Choose **Graphics** in the launcher or during gameplay to use the Low, Medium, High, Ultra, or Custom preset. The game saves local graphics preferences.

High and Ultra enable **Volumetric sunlight** and **Ambient occlusion**. In Custom, select these independently. Both require high-precision fragment shaders and WebGL depth textures. Sunlight shafts also require shadows. If the device lacks depth support, the game keeps its regular lighting and fog. High and Ultra request a half-float scene with an ACES filmic fit. Unsupported devices keep the standard color buffer. High ambient occlusion adds short screen-space contact shadows up to 32 m. The Field grade lifts shadow detail and reduces foliage saturation.

## Engine and algorithms

Iron Surge uses plain JavaScript, a custom forward WebGL 1 renderer, and a simplified Canvas 2D fallback. The game and benchmark are static HTML entry points with ordered browser scripts. Python can serve the files directly.

![Frame pipeline from player input and mission simulation through visibility, WebGL passes and presentation](docs/media/frame-pipeline.svg)

| System | Implementation |
| --- | --- |
| **Simulation and hits** | `MissionSimulation` owns movement, AI, ammunition, damage, and objectives. Each projectile sweeps its travel segment to find the nearest contact. A static spatial grid narrows the candidate list to cells intersected by the segment. Conservative sphere tests reject distant actor hits before ray–box tests against posed vehicles. Terrain hits use stepped height tests followed by bisection. [Simulation](dist/simulation.js) · [Terrain and solid queries](dist/maps.js) |
| **Terrain and generation** | A typed heightfield uses binary search along each grid axis and interpolation within the selected triangle. Mesh generation and collision use the same terrain model. Seeded pseudorandom generation makes vehicles and vegetation reproducible. Height-error simplification reduces distant terrain geometry while preserving its shared edges. [Terrain](dist/maps.js) · [Vehicle generator](dist/vehicle-model.js) |
| **Visibility and rendering** | A terrain quadtree groups chunk bounds for frustum and distance rejection. Visible chunks choose a level of detail and adjacent draw ranges can be merged. Dynamic entities are tested against the scene, reflection and shadow views before mesh assembly. A frame draws the enabled shadow and reflection passes, the forward scene and particles, then optional bloom and compositing. [Spatial tests](dist/spatial.js) · [Renderer](dist/render.js) |
| **Lighting and surface shading** | Material IDs select procedural surface detail and roughness-dependent lighting. Directional shadows use a texel-stabilized map. Water combines Fresnel reflections, animated normals, shoreline foam and depth-based color. Compatible WebGL contexts can use an optional half-float scene buffer. Saved HDR panoramas bake into sharp and rough cubemaps for plated surfaces, with support for a box-projected local reflection probe. [Shaders and quality settings](dist/render.js) · [HDR importer](dist/hdr-environment.js) |
| **City maps and editor** | Geographic vectors are projected into local meters, clipped and simplified for a bounded map. Earcut triangulates polygon rings, including holes. Terrarium elevation samples and simplified footprints feed rendering, collision and route checks. A breadth-first search over terrain and collision cells compares track and hover reachability. Drafts are stored in IndexedDB and city exports carry the data needed to reopen them offline. [City geometry](dist/city-map.js) · [Route analysis](dist/map-analysis.js) · [Map schema](dist/map-definition.js) |
| **Co-op synchronization** | The host advances the existing mission simulation at 30 Hz and normally publishes snapshots at 15 Hz. Guests predict their own vehicle, reconcile acknowledged inputs and interpolate remote poses. The transport drops snapshots when the WebRTC send queue grows. Protocol, generator and map fingerprints are checked before a match. [Authority](dist/coop-state.js) · [Presentation](dist/coop.js) · [Transport](dist/coop-peer.js) |

### Performance optimizations

- **Draw less geometry.** Terrain, vehicles, forest and grass use distance-based detail and view-specific culling. Planar reflections can be skipped when no eligible receiver is visible on the supported path. An opt-in indexed terrain mode deduplicates vertex records within each draw range and uses 32-bit indices when the WebGL extension is available. [Renderer](dist/render.js)
- **Reuse vegetation storage.** Grass and foliage use packed 24-byte vertices. Grass tiles retain buffer ranges as the camera moves, upload entering ranges with `bufferSubData`, and cache recently exited tiles. Forest descriptors and GPU buffers are bounded, with a 24 MiB logical budget for forest buffers. Idle grass prefetch is an opt-in benchmark and renderer path. [Tile generation and caching](dist/maps.js) · [GPU uploads](dist/render.js)
- **Bound effects and light work.** A reusable pool caps live particles at 760. The renderer culls particles before upload, sorts transparent particles back to front, and batches transparent and additive particles separately. A dominant flash supplies transient lighting alongside a preset-limited set of nearby fixtures. Wrecks stop contact updates when settled. [Particles](dist/particles.js) · [Wrecks](dist/wrecks.js)
- **Scale render targets and post-processing.** Presets control resolution, shadow reach, reflections, vegetation, and effect detail. Framebuffers are reused while their size and format are compatible. Bloom extracts bright pixels and blurs them at reduced resolution. [Graphics presets and measurements](docs/rendering/PERFORMANCE_BASELINE.md#rendering-quality-presets)

### Measured rendering cost

These measurements predate volumetric sunlight and the new vegetation. On the Radeon 8060S at 1280 × 720, a native OpenGL ES replay of Mixed Arsenal measured 72 frames after warm-up.

| Preset | GPU P50 | GPU P95 |
| --- | ---: | ---: |
| Low | 0.41 ms | 1.12 ms |
| High | 1.31 ms | 2.76 ms |

These are sums of the measured GPU passes. The report lists browser frame intervals separately, along with per-pass timings and a full Broken Signal comparison. [Combat VFX report](docs/rendering/PHASE_13_REPORT.md#performance)

## Run, test, and benchmark

From the repository root, serve the playable files with Python 3 and open [http://127.0.0.1:8000/](http://127.0.0.1:8000/).

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

The campaign, vehicle previews, and local editor work from the bundled files. Importing new city data and setting up online co-op require network access. The project has no build step or npm setup. Use Node.js to run the test suite and syntax checks.

```bash
node --test tests/*.cjs

for file in dist/*.js
do
  node --check "$file" || exit 1
done
```

The [browser benchmark](dist/benchmark.html) exports frame intervals, CPU spans, draw calls, uploads, resource estimates, and asynchronous GPU timings where the browser exposes timer queries. VIS-REF has reproducible cameras and PNG capture. With the local server running, open the [Mixed Arsenal benchmark](http://127.0.0.1:8000/benchmark.html?case=VIS-REF&camera=arsenal&size=1280x720) to see all six weapons in one scene.

```bash
IRON_NATIVE_CONTEXT=1 IRON_CAPTURE=1 IRON_REFERENCE_CAMERA=arsenal \
  node benchmarks/engine-baseline.cjs VIS-REF 180 1280x720
```

The Node recorder measures CPU work and rendering submissions through a mock WebGL context. Use the browser or a hardware replay for rasterization and presentation measurements. [Benchmarks and baseline](docs/rendering/PERFORMANCE_BASELINE.md) · [Combat VFX report](docs/rendering/PHASE_13_REPORT.md)

## Repository layout

| Path | Contents |
| --- | --- |
| [`dist/`](dist/) | Playable source and runtime assets. Edit the game here. |
| [`tests/`](tests/) | Node tests for simulation, co-op, maps, rendering and benchmark capture. |
| [`benchmarks/`](benchmarks/) | Local profiling tools, deterministic workloads and capture comparison. |
| [`docs/`](docs/) | Game tools, art direction, architecture and performance records. |
| [`docs/media/`](docs/media/) | README artwork, game captures, the engine diagram and the social preview. |
| [`VISUAL_REWORK_PLAN.md`](VISUAL_REWORK_PLAN.md) | Visual roadmap and implementation status. |

The repository-root HTML pages preserve the game and benchmark entry URLs for static hosting. They forward the query string and fragment to the corresponding page under `dist/`. A deployment that serves `dist/` directly can use its HTML pages as the entry points.

When changing a versioned script or stylesheet, update its `?v=` value to the first 12 characters of its SHA-256 hash in each runtime page that references it. Keep the existing script order. [Repository guidelines](AGENTS.md)

### Close-range lighting and vehicles

High ambient occlusion also gathers one bounce of diffuse color from ten nearby screen samples. This effect needs a depth texture and cannot receive light from hidden surfaces. Volumetric sunlight enables eight density samples through the moving low fog layer in non-lava missions. Their contribution is modulated by sunlight visibility and the weather. Switch to Custom to control the two effects independently through Ambient occlusion and Volumetric sunlight.

Armor, cast steel and tracks use local coordinates for paint damage, oxidation and mud. Wetness changes the roughness and reflection of the top layer. The surface details stay attached to the vehicle during motion.

### Forest terrain

The broadleaf atlas combines procedural branchlets with four small luminance and silhouette samples derived from the leaf diffuse and alpha maps of [Island Tree 03](https://polyhaven.com/a/island_tree_03) from Poly Haven ([CC0](https://polyhaven.com/license)). They are embedded in `dist/render.js` so they work offline. Needles remain procedural. A shared gust field drives canopy and grass movement while the shadow pass follows the trees. Fallen branches and moss are decorative and keep the original driving and projectile collision surfaces.

Near trunks are reconstructed from 12 cross sections of [Pine Tree 01](https://polyhaven.com/a/pine_tree_01) by Rob Tuytel and Rico Cilliers. The sample table in `dist/maps.js` stores radial measurements and bark tone. Each section follows the existing tree axis so procedural branches and crowns keep their original anchors. [Tree Stump 01](https://polyhaven.com/a/tree_stump_01) by Rob Tuytel was reduced to 154 triangles with baked vertex colors. Both Poly Haven assets are [CC0](https://polyhaven.com/license). Medium and distant trees keep simpler silhouettes. Vegetation uses approximate diffuse sky and ground lighting, with mission-specific fill colors when environment lighting is active.

High and Ultra load two local 2048 × 2048 WebP textures when the GPU supports them. Serve the game over HTTP so that WebGL can read the images. If loading fails, the procedural terrain remains available. The same fallback applies when environment mapping uses the remaining texture units on limited hardware. Ground parallax fades out by 14 m. Grass bends beneath the tracks and recovers as nearby tread marks expire.

The ground uses [Forest Ground 04](https://polyhaven.com/a/forest_ground_04) by Rob Tuytel and Rico Cilliers, distributed under [CC0](https://polyhaven.com/license). The diffuse map is in `dist/forest-soil.webp`. The red and green channels of `dist/forest-relief.webp` hold OpenGL normal XY, blue holds roughness and alpha holds displacement. The source tile spans 3.2 m.
