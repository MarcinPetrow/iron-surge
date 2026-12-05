# IRON SURGE — VISUAL QUALITY REWORK

**Document:** VISUAL_REWORK_PLAN.md
**Version:** 1.2
**Status:** Phase 13 initial combat VFX package closed with limitations · Phase 04 lighting and material calibration next
**Reference:** Performance Rework checkpoint of 2026-12-03
**Target:** Production-quality visual experience

---

## 1. Mission

Transform Iron Surge from a visually functional 3D game into a cohesive, professionally presented military science-fiction game.

The objective is not maximum graphical fidelity at any cost.

The objective is to achieve:

- Consistent art direction.
- Professional rendering quality.
- Visually believable environments.
- Strong visual identity.
- Readable combat situations.
- Convincing vehicle presentation.
- Atmospheric world design.
- Predictable rendering performance.
- Scalable graphical quality.
- Maintainable rendering architecture.

Visual quality improvements must not invalidate optimizations introduced during the Performance Rework.

---

## 2. Core Engineering Principles

### 2.1 Performance First

Every graphical feature must have a measurable performance cost.

The implementation must:

- Preserve existing rendering optimizations.
- Reuse existing rendering infrastructure.
- Avoid unnecessary draw calls.
- Avoid unnecessary render passes.
- Avoid uncontrolled shader complexity.
- Minimize GPU memory allocations.
- Minimize CPU-to-GPU synchronization.
- Support instancing wherever applicable.
- Support existing LOD mechanisms.
- Support existing visibility and culling mechanisms.
- Avoid introducing per-frame allocations.
- Avoid unnecessary material duplication.
- Avoid expensive calculations for invisible objects.

Do not replace optimized systems solely to introduce new visual effects.

### 2.2 Scalability

Every expensive rendering feature must support configurable quality levels.

Required presets:

- Low
- Medium
- High
- Ultra
- Custom

The game must remain visually coherent on Low settings.

Quality presets should reduce rendering complexity, not destroy the established art direction.

### 2.3 Architecture Before Effects

Do not implement isolated graphical effects without considering their integration into the rendering pipeline.

Prefer:

- Centralized rendering configuration.
- Shared shader libraries.
- Reusable material definitions.
- Configurable rendering passes.
- Data-driven environmental configuration.
- Centralized resource management.
- Feature flags.
- Explicit resource lifecycle management.

### 2.4 Gameplay Readability

Visual effects must not compromise:

- Enemy visibility.
- Target acquisition.
- Terrain readability.
- Navigation.
- Projectile visibility.
- Damage feedback.
- Mission objective recognition.

Cinematic presentation is secondary to gameplay readability.

---

## 3. Phase 00 — Rendering Architecture Audit

**Priority:** P0
**Audit input:** Current WebGL 1 and Canvas 2D runtime at the paused Performance Rework checkpoint.
**Open validation:** Browser and GPU measurements on representative hardware.

The maintainer paused Performance Rework and moved the visual audit forward. Phase 00 uses the current runtime as its working reference. Its CPU and submission baseline is reproducible. Browser frame budgets and GPU comparisons remain provisional until measured on representative hardware. [Performance Rework checkpoint](docs/ENGINE-OPTIMIZATION-ROADMAP.md#checkpoint--2026-12-03)

### 3.1 Identify Current Architecture

Document:

- Rendering engine and version.
- Rendering API.
- Forward or deferred rendering architecture.
- Scene management.
- Entity management.
- Material system.
- Shader system.
- Texture management.
- Lighting implementation.
- Shadow implementation.
- Post-processing pipeline.
- Terrain rendering.
- Vegetation rendering.
- Particle systems.
- Asset loading.
- GPU resource management.
- Editor integration.
- Existing graphical settings.
- Existing performance instrumentation.

### 3.2 Identify Existing Capabilities

For every proposed feature in this document, determine whether it is:

- Already implemented.
- Partially implemented.
- Supported natively by the engine.
- Available through an existing dependency.
- Missing.
- Incompatible with the current architecture.

Do not duplicate existing functionality.

### 3.3 Establish Performance Baseline

Capture a representative CPU and submission baseline from the paused runtime. Complete the browser and GPU measurements before approving GPU-heavy defaults or enforcing performance regression gates.

Measure:

- Average FPS.
- 1% low FPS.
- 0.1% low FPS.
- CPU frame time.
- GPU frame time.
- P50, P95 and P99 frame time.
- Draw calls.
- Visible triangle count.
- Visible object count.
- Active material count.
- Shader switches.
- Texture memory usage.
- GPU memory usage.
- Shadow rendering cost.
- Post-processing cost.
- Asset streaming latency.
- Frame-time spikes.

Benchmark scenarios:

1. Empty terrain.
2. Dense forest.
3. Dense industrial environment.
4. Multiple visible vehicles.
5. Active combat.
6. Heavy particle effects.
7. Large open environment.
8. Night environment.
9. Maximum representative scene complexity.

### Deliverables

- [Rendering architecture](docs/rendering/RENDERING_ARCHITECTURE.md)
- [Visual capability matrix](docs/rendering/VISUAL_CAPABILITY_MATRIX.md)
- [Performance baseline](docs/rendering/PERFORMANCE_BASELINE.md)
- [Implementation backlog and audit decision](docs/rendering/VISUAL_REWORK_BACKLOG.md)

### Acceptance Criteria

- Existing architecture is understood.
- Existing optimizations are documented.
- Performance baseline is reproducible.
- Unsupported rendering features are identified.
- Implementation order is adjusted to actual dependencies.

---

## 4. Phase 01 — Art Direction and Visual Standards

**Priority:** P0

### 4.1 Visual Identity

Adopt the following proposed visual direction:

**Industrial Military Science Fiction**

The world should appear:

- Heavy.
- Functional.
- Industrial.
- Technologically advanced.
- Mechanically believable.
- Weathered.
- Partially damaged.
- Atmospheric.
- Designed for military and industrial purposes.

Avoid:

- Excessive neon lighting.
- Cartoon-like materials.
- Random futuristic decorations.
- Sterile science-fiction environments.
- Inconsistent asset styles.
- Excessively saturated colors.
- Excessive visual noise.
- Unmotivated emissive surfaces.

### 4.2 Material Palette

Primary materials:

| Material | Visual characteristics |
|---|---|
| Armored steel | Dark, heavy, weathered |
| Structural steel | Industrial, moderately reflective |
| Concrete | Rough, aged, stained |
| Rubber | Dark, non-reflective |
| Ceramic armor | Matte, dense |
| Glass | Controlled reflections |
| Industrial plastic | Functional, desaturated |
| Soil | Natural, varied |
| Vegetation | Muted, organic |
| Water | Environment-dependent |

### 4.3 Functional Color Language

| Color | Meaning |
|---|---|
| Cyan | Technology and friendly infrastructure |
| Red | Hostile units and critical damage |
| Orange | Environmental hazards and warnings |
| Green | Health, repair and supplies |
| Yellow | Mission objectives and industrial markings |
| White | Neutral information |
| Graphite | Military equipment |
| Muted green | Natural environment |

Color must not be the only mechanism communicating gameplay-critical information.

### 4.4 Asset Standards

Define standards for:

- World scale.
- Model dimensions.
- Coordinate systems.
- Model origins.
- Naming conventions.
- Material naming.
- Texture resolution.
- Texel density.
- LOD levels.
- Collision geometry.
- UV mapping.
- Normal maps.
- Texture channel packing.
- Emissive materials.
- Asset metadata.

### Deliverables

- [Art direction](docs/art/ART_DIRECTION.md)
- [Asset standard](docs/art/ASSET_STANDARD.md)
- [Material standard](docs/art/MATERIAL_STANDARD.md)
- [Functional color language](docs/art/COLOR_LANGUAGE.md)

---

## 5. Phase 02 — Visual Quality Benchmark Scene

**Priority:** P0

Create a dedicated reference environment.

This environment will serve as the visual quality benchmark for all subsequent work.

The reference scene is available in [the renderer benchmark](dist/benchmark.html?case=VIS-REF). It uses the existing map schema and assets, seven fixed cameras, a fixed animation tick, six environment presets and both player vehicle modes. The benchmark exports the current view as PNG, the run as JSON and the map definition for editor import. Hardware validation remains open. [Usage and validation](docs/rendering/PERFORMANCE_BASELINE.md#visual-reference-scene)

### 5.1 Reference Environment

Recommended dimensions: approximately 100 × 100 meters.

Include:

- Player vehicle.
- Enemy vehicle.
- Industrial building.
- Concrete road.
- Natural terrain.
- Forest section.
- Grass.
- Rocks.
- Water.
- Supply containers.
- Industrial infrastructure.
- Emissive surfaces.
- Dynamic lights.
- Static lights.
- Environmental decals.
- Particle effects.

### 5.2 Reference Cameras

Create reproducible camera positions:

- Vehicle close-up.
- Standard gameplay camera.
- Wide environment view.
- Forest view.
- Industrial environment view.
- Night lighting view.
- Combat view.

### 5.3 Environmental Presets

Support:

- Clear daylight.
- Overcast daylight.
- Sunset.
- Night.
- Fog.
- Rain.

### 5.4 Benchmark Automation

Implement a repeatable benchmark procedure.

Capture:

- Screenshots.
- Frame-time metrics.
- Rendering statistics.
- Active quality preset.
- Hardware configuration.
- Rendering resolution.
- Active feature flags.

Use fixed camera positions, deterministic scene configuration and controlled animation state.

### Acceptance Criteria

- Benchmark scene is reproducible.
- Camera positions are deterministic.
- Visual changes can be compared before and after implementation.
- Performance impact can be measured independently.
- Benchmark scene is accessible from the development environment.

---

## 6. Phase 03 — Rendering Configuration System

**Priority:** P0

Introduce or extend a centralized rendering configuration system.

Preset controls are available under **Grafika** in the launcher. They cover scene resolution scale, directional shadow resolution and reach, the local fixture limit, planar reflections, bloom/composite, texture filtering and resolution, surface detail for terrain and water, forest range, grass density, view distance, geometry detail, ambient particle density and floodlight haze. Custom also offers independent post-process edge smoothing. High preserves the previous renderer defaults. The benchmark can pin a profile independently of the launcher setting. [Implemented settings and validation](docs/rendering/PERFORMANCE_BASELINE.md#rendering-quality-presets)

### Required Configuration Categories

- Resolution scale.
- Anti-aliasing.
- Texture quality.
- Texture filtering.
- Shadow quality.
- Shadow distance.
- Lighting quality.
- Ambient occlusion.
- Reflection quality.
- Vegetation density.
- Vegetation distance.
- Terrain quality.
- Particle quality.
- Fog quality.
- Water quality.
- Post-processing quality.
- Decal quality.
- LOD bias.
- Render distance.

### Requirements

- Support runtime configuration where technically feasible.
- Persist user settings.
- Support individual feature toggles.
- Support developer overrides.
- Support predefined quality profiles.
- Avoid unnecessary renderer reconstruction.
- Dispose replaced GPU resources correctly.

### Acceptance Criteria

- Every expensive rendering feature is configurable.
- Quality settings have predictable behavior.
- Disabled effects do not consume unnecessary rendering resources.
- Changing settings does not cause resource leaks.

---

## 7. Phase 04 — Lighting Pipeline Rework

Map-authored lighting presets, exposure and point lights are available in the editor, mission playback and VIS-REF. Hardware shadow and environment-lighting comparisons remain open. [Implementation status](docs/rendering/VISUAL_REWORK_BACKLOG.md#phase-04-progress)

**Priority:** P0
**Expected visual impact:** Very high

### 7.1 Global Lighting

Implement or improve:

- Directional lighting.
- Hemisphere or environment lighting.
- Physically consistent light intensity.
- Environment-dependent lighting.
- Light color temperature.
- Configurable exposure.
- Day and night lighting profiles.

Avoid excessive uniform ambient lighting.

### 7.2 Environment Lighting

Evaluate:

- HDR environment maps.
- Image-Based Lighting.
- Diffuse irradiance.
- Specular environment reflections.
- Prefiltered environment maps.
- Reflection probes.

Use engine-native implementations where available.

### 7.3 Shadow System

Implement or improve:

- Cascaded Shadow Maps.
- Cascade stabilization.
- Configurable shadow distance.
- Shadow map resolution scaling.
- PCF filtering.
- Contact shadows.
- Shadow bias configuration.
- Normal bias configuration.
- Shadow caster culling.
- Distance-based shadow LOD.

Evaluate PCSS or alternative soft-shadow techniques only after benchmarking.

### 7.4 Local Lighting

Support:

- Point lights.
- Spotlights.
- Vehicle headlights.
- Industrial lighting.
- Emergency lighting.
- Explosion lighting.
- Weapon discharge lighting.

Limit active shadow-casting lights.

Evaluate clustered or tiled lighting if the existing renderer requires support for many dynamic lights.

### Acceptance Criteria

- Vehicles are visually separated from the environment.
- Ground contact is convincing.
- Metallic materials respond correctly to lighting.
- Night environments remain readable.
- Shadows do not exhibit unacceptable flickering or aliasing.
- Lighting cost remains within the approved frame budget.

---

## 8. Phase 05 — PBR Material System

**Priority:** P0

Standardize Physically Based Rendering across all major asset categories.

### 8.1 Material Properties

Support where appropriate:

- Base color.
- Metallic.
- Roughness.
- Normal.
- Ambient occlusion.
- Emissive.
- Opacity.
- Detail normal.
- Height.
- Clear coat.

Not every material requires every property.

### 8.2 Material Library

Create reusable material families:

- Painted armored steel.
- Exposed steel.
- Rusted steel.
- Industrial concrete.
- Damaged concrete.
- Rubber.
- Glass.
- Ceramic armor.
- Industrial plastic.
- Soil.
- Gravel.
- Asphalt.
- Wet surfaces.
- Vegetation.
- Water.

### 8.3 Material Optimization

Implement or evaluate:

- Shared material instances.
- Texture atlases.
- Texture arrays.
- ORM channel packing.
- GPU-compatible texture compression.
- Mipmap generation.
- Anisotropic filtering.
- Shader variant management.
- Material batching.
- Distance-based material simplification.

### 8.4 Surface Detail

Introduce controlled:

- Edge wear.
- Dirt accumulation.
- Scratches.
- Rust.
- Water stains.
- Oil stains.
- Dust.
- Mud.
- Surface damage.

Prefer baked or texture-driven effects over expensive runtime procedural effects.

### Acceptance Criteria

- Materials behave consistently under different lighting conditions.
- Assets no longer appear to originate from unrelated games.
- Material count remains controlled.
- Texture memory consumption is measurable.
- No unnecessary shader variants are generated.

---

## 9. Phase 06 — Post-Processing Pipeline

**Priority:** P1

### 9.1 Mandatory Effects

Implement or improve:

- Tone mapping.
- Exposure control.
- Color grading.
- Anti-aliasing.
- Ambient occlusion.
- Selective bloom.

### 9.2 Tone Mapping

Evaluate supported operators:

- ACES Filmic.
- AgX.
- Engine-native filmic tone mapping.

Select one default operator based on visual consistency and rendering compatibility.

### 9.3 Anti-Aliasing

Evaluate:

- FXAA.
- SMAA.
- MSAA.
- TAA.
- Temporal upscaling.

Select solutions based on the rendering architecture.

Pay particular attention to:

- Vegetation aliasing.
- Thin geometry.
- Specular aliasing.
- Moving vehicles.
- Ghosting.
- Camera movement.

### 9.4 Ambient Occlusion

Evaluate:

- SSAO.
- HBAO.
- GTAO.

Use resolution scaling and configurable sampling quality.

### 9.5 Optional Effects

Implement only when justified:

- Screen Space Reflections.
- Screen Space Global Illumination.
- Depth of Field.
- Motion Blur.
- Lens flare.
- Vignette.
- Sharpening.
- Contact shadow enhancement.

Depth of Field and cinematic Motion Blur should not be enabled by default during normal gameplay.

### Acceptance Criteria

- Post-processing improves the image without obscuring gameplay.
- Emissive surfaces have controlled bloom.
- Dark areas retain meaningful detail.
- Colors remain consistent across environments.
- No unnecessary full-screen render passes are executed.

---

## 10. Phase 07 — Terrain Rendering Rework

**Priority:** P1

### 10.1 Terrain Materials

Implement or improve:

- Multi-layer terrain materials.
- Texture splatting.
- Height-based blending.
- Slope-based blending.
- Triplanar mapping.
- Detail normal mapping.
- Macro texture variation.
- Distance-based texture blending.

### 10.2 Terrain Transitions

Improve transitions between:

- Grass and soil.
- Soil and rock.
- Concrete and grass.
- Roads and natural terrain.
- Water and shoreline.
- Building foundations and terrain.

Avoid perfectly sharp artificial boundaries.

### 10.3 Surface Variation

Introduce:

- Cracks.
- Gravel.
- Puddles.
- Mud.
- Oil stains.
- Road markings.
- Erosion.
- Moss.
- Debris.
- Tire and track marks.

### 10.4 Terrain Optimization

Integrate with existing:

- Terrain chunking.
- Frustum culling.
- Occlusion culling.
- Terrain LOD.
- Texture streaming.
- Distance-based detail reduction.

Evaluate terrain clipmaps or virtual texturing only if justified by world scale and existing architecture.

### Acceptance Criteria

- Terrain texture repetition is not immediately visible.
- Terrain transitions appear natural.
- Close-up surfaces contain sufficient detail.
- Distant terrain does not consume unnecessary resources.

---

## 11. Phase 08 — Modular Industrial Architecture

**Priority:** P1
**Expected visual impact:** Very high

Replace placeholder-like architecture with a reusable modular environment kit.

### 11.1 Structural Modules

Create:

- Wall panels.
- Roof panels.
- Foundation modules.
- Structural beams.
- Support columns.
- Concrete barriers.
- Industrial doors.
- Windows.
- Technical entrances.
- Walkways.
- Platforms.
- Staircases.
- Ladders.
- Railings.
- Bridges.
- Ventilation systems.

### 11.2 Infrastructure Modules

Create:

- Transformers.
- Generators.
- Cooling units.
- Pipelines.
- Pumps.
- Industrial tanks.
- Electrical cabinets.
- Communication antennas.
- Floodgates.
- Water channels.
- Control stations.
- Power distribution infrastructure.

### 11.3 Architectural Variation

Buildings should support:

- Different heights.
- Different footprints.
- Different facade configurations.
- Structural extensions.
- Different damage states.
- Different material variants.
- Functional markings.
- Lighting variants.

### 11.4 Optimization

Use:

- Modular geometry reuse.
- Shared materials.
- Trim sheets.
- Texture atlases.
- GPU instancing.
- Mesh merging where appropriate.
- Simplified collision meshes.
- LOD.
- HLOD.
- Occlusion-friendly geometry.

Do not merge geometry in a way that invalidates efficient visibility culling.

### 11.5 Editor Integration

Expose architectural modules in the existing map editor.

Support:

- Grid snapping.
- Rotation snapping.
- Module categories.
- Prefabs.
- Material variants.
- Building presets.
- Deterministic procedural composition.

### Acceptance Criteria

- Buildings no longer resemble primitive placeholders.
- Industrial structures have recognizable functions.
- Architecture follows the established visual language.
- Complex environments can be assembled without excessive draw calls.

---

## 12. Phase 09 — Vegetation System Rework

**Priority:** P1

### 12.1 Vegetation Library

Create multiple variants of:

- Coniferous trees.
- Deciduous trees.
- Bushes.
- Grass.
- Ground vegetation.
- Dead trees.
- Fallen branches.
- Rocks.
- Forest debris.

### 12.2 Natural Distribution

Implement:

- Seeded procedural placement.
- Cluster-based distribution.
- Noise-based density.
- Height restrictions.
- Slope restrictions.
- Biome-dependent distribution.
- Minimum spacing.
- Random scale.
- Random rotation.
- Controlled color variation.

Avoid uniform random placement across the entire map.

### 12.3 Vegetation Shaders

Evaluate:

- Vertex-based wind animation.
- Height-dependent wind.
- Distance-dependent animation.
- Alpha clipping.
- Alpha-to-coverage.
- Subsurface scattering approximation.
- Backlighting.
- Per-instance color variation.

### 12.4 Vegetation LOD

Support:

- High-detail near vegetation.
- Simplified medium-distance vegetation.
- Low-detail distant vegetation.
- Billboard or impostor representation.
- Distance-based grass density.
- Shadow LOD.
- Dithered LOD transitions.

### 12.5 Optimization

Use:

- GPU instancing.
- Spatial partitioning.
- Batch culling.
- Shared materials.
- Texture atlases.
- Controlled alpha overdraw.
- Distance-based wind calculations.

### Acceptance Criteria

- Forests appear natural rather than mechanically generated.
- Vegetation does not dominate GPU frame time.
- Trees and grass do not exhibit excessive visual flickering.
- Vegetation density is scalable.

---

## 13. Phase 10 — Vehicle Visual Quality

**Priority:** P1

Vehicles are the primary visual identity of Iron Surge.

Preserve existing vehicle designs where possible.

### 13.1 Vehicle Materials

Improve:

- Armor panel roughness.
- Metallic surface variation.
- Edge wear.
- Scratches.
- Dirt accumulation.
- Mud accumulation.
- Track wear.
- Heat discoloration.
- Damage marks.
- Emissive indicators.

### 13.2 Mechanical Animation

Implement or improve:

- Track movement.
- Wheel rotation.
- Suspension response.
- Independent wheel displacement.
- Turret rotation.
- Weapon recoil.
- Vehicle body inclination.
- Acceleration feedback.
- Braking feedback.
- Terrain interaction.

### 13.3 Environmental Interaction

Support:

- Dust generation.
- Mud particles.
- Water splashes.
- Track marks.
- Exhaust effects.
- Heat distortion.
- Surface-dependent movement effects.

### 13.4 Damage Presentation

Support visual states:

- Undamaged.
- Lightly damaged.
- Moderately damaged.
- Critically damaged.
- Destroyed.

Use configurable:

- Smoke.
- Sparks.
- Fire.
- Damaged materials.
- Disabled lights.
- Mechanical malfunction animations.

### Acceptance Criteria

- Vehicles visually communicate mass and inertia.
- Movement does not resemble lightweight sliding objects.
- Vehicle surfaces remain readable in dark environments.
- Visual damage states are recognizable without relying exclusively on HUD indicators.

---

## 14. Phase 11 — Environmental Props and Decals

**Priority:** P1

### 14.1 Prop Library

Create stylistically consistent:

- Military supply containers.
- Repair stations.
- Ammunition containers.
- Energy cells.
- Industrial barrels.
- Technical cabinets.
- Concrete barriers.
- Road signs.
- Warning signs.
- Damaged machinery.
- Abandoned vehicles.
- Construction equipment.
- Electrical infrastructure.
- Rubble.
- Industrial debris.

Replace generic fantasy or survival-style assets that conflict with the military science-fiction identity.

### 14.2 Decal System

Support:

- Bullet impacts.
- Explosion marks.
- Scorch marks.
- Cracks.
- Dirt.
- Rust.
- Oil stains.
- Water stains.
- Road markings.
- Industrial markings.
- Building identification.
- Track marks.

Evaluate projected decals, mesh decals or deferred decals according to the renderer.

### 14.3 Decal Optimization

Implement:

- Maximum active decal count.
- Distance-based culling.
- Lifetime management.
- Object pooling.
- Material sharing.
- Spatial partitioning.
- Static decal batching where appropriate.

### Acceptance Criteria

- Props contribute to environmental credibility.
- Decals do not accumulate indefinitely.
- Environmental detail does not cause uncontrolled draw-call growth.

---

## 15. Phase 12 — Atmospheric Rendering

**Priority:** P2

### 15.1 Fog

Support:

- Distance fog.
- Height fog.
- Exponential fog.
- Environment-dependent fog density.
- Local fog volumes where justified.

Evaluate volumetric fog as an optional quality feature.

### 15.2 Sky

Support:

- Environment-dependent sky.
- Sun and moon positioning.
- Atmospheric color variation.
- Cloud layers.
- Overcast conditions.
- Day and night transitions.

Evaluate physically based atmospheric scattering only if compatible with performance targets.

### 15.3 Weather

Support configurable:

- Rain.
- Wind.
- Ground wetness.
- Puddles.
- Environmental haze.
- Dust.
- Mist.

Weather must affect the visual environment consistently.

### 15.4 Water

Implement or improve:

- Fresnel reflections.
- Surface normal animation.
- Depth-dependent color.
- Shoreline blending.
- Foam.
- Water interaction particles.
- Configurable reflection quality.

Evaluate planar reflections and screen-space reflections separately.

### Acceptance Criteria

- Atmospheric effects improve scene depth.
- Distant geometry blends naturally with the environment.
- Fog does not unnecessarily obscure gameplay.
- Weather effects are scalable.

---

## 16. Phase 13 — Combat Visual Effects

**Priority:** P0 for the initial combat VFX package

### Required Effect Categories

- Weapon discharge.
- Projectile trails.
- Energy beams.
- Plasma effects.
- Impact effects.
- Explosions.
- Shockwaves.
- Sparks.
- Smoke.
- Fire.
- Electrical discharge.
- Shield impacts.
- Destruction effects.

### Requirements

- Each weapon category has a recognizable visual identity.
- Effects communicate direction, impact and damage.
- Friendly and hostile effects are distinguishable.
- Effects remain readable in complex environments.
- Dynamic lights have controlled lifetimes.

### Optimization

Implement:

- Particle pooling.
- GPU particles where supported.
- Instanced particles.
- Particle budgets.
- Distance-based particle LOD.
- Visibility culling.
- Effect lifetime management.
- Controlled transparency overdraw.
- Maximum concurrent dynamic lights.

### Acceptance Criteria

- Combat effects provide clear gameplay feedback.
- Effects do not produce uncontrolled frame-time spikes.
- Heavy combat remains within the approved performance budget.

---

## 17. Phase 14 — HUD and User Interface Rework

**Priority:** P1

### 17.1 Design Direction

Adopt a functional military command interface.

The HUD should feel integrated with the vehicle's combat systems.

Avoid:

- Generic HTML-style controls.
- Excessive borders.
- Excessive text.
- Unnecessary animations.
- Decorative elements without gameplay value.

### 17.2 HUD Components

Redesign:

- Health indicator.
- Armor indicator.
- Track condition.
- Vehicle speed.
- Weapon selector.
- Ammunition indicator.
- Crosshair.
- Target indicators.
- Damage direction indicator.
- Mission objectives.
- Minimap.
- Interaction prompts.
- Warning messages.

### 17.3 Visual Hierarchy

Prioritize:

1. Immediate threats.
2. Target acquisition.
3. Vehicle condition.
4. Active weapon.
5. Mission objectives.
6. Navigation.
7. Secondary information.

### 17.4 Accessibility

Support:

- HUD scaling.
- Configurable opacity.
- Readable typography.
- Color-independent status indicators.
- High-contrast mode.
- Reduced motion.
- Configurable screen effects.

### 17.5 Performance

Avoid:

- Unnecessary DOM updates where applicable.
- Per-frame layout recalculation.
- Repeated text rendering.
- Excessive transparent layers.
- Unnecessary minimap updates.

### Acceptance Criteria

- HUD is readable at supported resolutions.
- Critical information is immediately recognizable.
- HUD follows the established visual identity.
- UI updates do not introduce measurable frame-time spikes.

---

## 18. Phase 15 — Environmental Storytelling

**Priority:** P2

Every environment must communicate its purpose through visual design.

### Example: Southern Floodgates

The environment should include:

- Flood barriers.
- Water channels.
- Pumping stations.
- Power generators.
- Electrical infrastructure.
- Water-level indicators.
- Maintenance platforms.
- Industrial control rooms.
- Emergency lighting.
- Damaged infrastructure.
- Abandoned equipment.
- Sector identification.
- Environmental hazards.

The player should recognize the function of the environment without reading the mission title.

### World Design Requirements

- Establish recognizable landmarks.
- Create visually distinct sectors.
- Avoid repetitive asset placement.
- Use environmental details to communicate previous events.
- Use lighting to guide navigation.
- Establish meaningful differences between mission environments.

---

## 19. Phase 16 — Map Editor Integration

**Priority:** P1
**Execution:** Continuous throughout the rework

All reusable visual systems must be integrated with the existing Iron Surge map editor where appropriate.

### Required Editor Capabilities

- Environment presets.
- Lighting configuration.
- Fog configuration.
- Weather configuration.
- Terrain material painting.
- Terrain blending configuration.
- Vegetation painting.
- Biome configuration.
- Modular architecture placement.
- Prefab placement.
- Decal placement.
- Light placement.
- Material selection.
- Asset variants.
- LOD preview.
- Collision preview.
- Performance statistics.
- Camera presets.
- Visual benchmark mode.

### Data Requirements

- Serializable scene configuration.
- Versioned map schema.
- Backward compatibility where feasible.
- Deterministic procedural generation.
- Asset reference validation.
- Default values for newly introduced properties.
- Migration strategy for existing maps.

Do not require existing maps to be recreated manually.

---

## 20. Phase 17 — Advanced Rendering Evaluation

**Priority:** P3

Evaluate these technologies only after foundational visual systems are complete.

| Technology | Purpose |
|---|---|
| GTAO | Higher-quality ambient occlusion |
| SSR | Dynamic surface reflections |
| SSGI | Approximate indirect illumination |
| Volumetric lighting | Atmospheric light scattering |
| Clustered lighting | Efficient dynamic light management |
| Temporal upscaling | Resolution and performance scaling |
| GPU-driven rendering | Reduced CPU submission overhead |
| GPU occlusion culling | Visibility optimization |
| Virtual texturing | Large texture datasets |
| HLOD | Large environment optimization |
| Impostors | Efficient distant geometry |
| Dynamic resolution | Frame-time stabilization |

These technologies are candidates, not mandatory requirements.

For every candidate:

1. Identify the problem being solved.
2. Verify architectural compatibility.
3. Implement an isolated prototype.
4. Measure visual improvement.
5. Measure performance impact.
6. Compare against simpler alternatives.
7. Accept, defer or reject.

Do not introduce advanced technologies solely because they are available.

---

## 21. Performance Regression Policy

### 21.1 Frame-Time Targets

| Target FPS | Total frame budget |
|---:|---:|
| 30 | 33.33 ms |
| 60 | 16.67 ms |
| 90 | 11.11 ms |
| 120 | 8.33 ms |
| 144 | 6.94 ms |
| 165 | 6.06 ms |

The actual target must be established using representative hardware and the Performance Rework baseline.

### 21.2 Proposed Regression Thresholds

For equivalent scenes and graphical settings:

| Metric | Proposed threshold |
|---|---:|
| Median frame time | Maximum 3% regression |
| P95 frame time | Maximum 5% regression |
| P99 frame time | Maximum 10% regression |
| Persistent memory growth | Not allowed |
| GPU resource leaks | Not allowed |
| New rendering errors | Not allowed |

Thresholds must be validated against benchmark variance before becoming automated release gates.

### 21.3 New Feature Budgets

New graphical features may introduce an intentional performance cost.

Such costs must be:

- Measured.
- Documented.
- Assigned to a quality preset.
- Evaluated against visual improvement.
- Approved before becoming default.

Do not silently redefine performance baselines to hide regressions.

### 21.4 Regression Handling

If a feature exceeds its approved budget:

1. Profile the implementation.
2. Identify the bottleneck.
3. Optimize the feature.
4. Reduce its default quality.
5. Move it to a higher quality preset.
6. Disable or defer it if necessary.

---

## 22. Proposed Quality Presets

These presets are initial proposals and must be adjusted after profiling.

| Feature | Low | Medium | High | Ultra |
|---|---|---|---|---|
| PBR materials | Simplified | Standard | Full | Full |
| Texture quality | Low | Medium | High | Highest |
| Shadows | Basic | Medium | High | Maximum |
| Ambient occlusion | Off | Low | Medium | High |
| Bloom | Low | Low | Medium | High |
| Vegetation density | Low | Medium | High | Maximum |
| Vegetation distance | Short | Medium | Long | Maximum |
| Reflections | Environment | Environment | Enhanced | Advanced |
| Fog | Basic | Height | Enhanced | Volumetric if supported |
| Water | Basic | Standard | Enhanced | Advanced |
| Particles | Reduced | Standard | High | Maximum |
| Decals | Reduced | Standard | High | Maximum |
| Terrain detail | Low | Medium | High | Maximum |
| Contact shadows | Off | Optional | On | High |
| Color grading | On | On | On | On |
| Tone mapping | On | On | On | On |

Core visual identity must remain consistent across all presets.

---

## 23. Implementation Priority

| Phase | Scope | Priority |
|---|---|---|
| 00 | Architecture audit | P0 |
| 01 | Art direction | P0 |
| 02 | Benchmark scene | P0 |
| 03 | Rendering configuration | P0 |
| 04 | Lighting | P0 |
| 05 | PBR materials | P0 |
| 06 | Post-processing | P1 |
| 07 | Terrain | P1 |
| 08 | Industrial architecture | P1 |
| 09 | Vegetation | P1 |
| 10 | Vehicles | P1 |
| 11 | Props and decals | P1 |
| 12 | Atmosphere | P2 |
| 13 | Combat VFX | P0 for the initial package |
| 14 | HUD | P1 |
| 15 | Environmental storytelling | P2 |
| 16 | Editor integration | Continuous |
| 17 | Advanced rendering | P3 |

Dependencies take precedence over numerical phase order.

### Next implementation sequence

Phase 13 uses the existing particle system, local lighting, selective bloom and quality controls. Phase 04 remains open for material calibration and GPU validation. Broader material and environment work resumes after the initial combat VFX package.

1. **Vehicle destruction · implemented.** The reference blast sequences a core flash with a halo, an expanding ground-level shockwave, layered fire and debris, and smoke. The flash uses the existing transient light slot. VIS-REF offers a combat-distance view and a close-up. [Reference captures and validation](docs/rendering/PERFORMANCE_BASELINE.md#vehicle-explosion-reference)
2. **Overlapping effects · reference implemented.** The combat reference loops three staggered vehicle detonations during sustained ballistic and pulse fire. Compare a fixed frame on Low and High, and use BEN-015 for destruction load. Browser software rendering verifies the overlap and the main flash and shockwave on Low. Hardware timing and a live mission readability check remain open. [Sustained firefight results](docs/rendering/PERFORMANCE_BASELINE.md#sustained-firefight-reference)
3. **Cannon and Pulse · implemented.** The Cannon uses a directional flash, a tapered tracer and a narrow impact spark fan. Pulse uses a launch ring, an energy wake and a ring on contact. Friendly and hostile shots have distinct colors and trail shapes. Both route through the normal campaign and co-op presentation. [Weapon effect comparison](docs/rendering/PERFORMANCE_BASELINE.md#cannon-and-pulse-effects)
4. **Grenade Launcher, Rail Beam, Plasma and Cryo · implemented.** The mixed arsenal view exercises all six weapon profiles during overlapping vehicle detonations. Firefox software rendering verified the weapon cues and impact routes. The stock Broken Signal replay succeeded on Low and High, and native GPU timings cover the mixed arsenal passes. [Phase 13 completion report](docs/rendering/PHASE_13_REPORT.md)

The initial combat VFX package is **PASS WITH LIMITATIONS**. Resume the remaining Phase 04 material and shadow work. Follow the [implementation backlog](docs/rendering/VISUAL_REWORK_BACKLOG.md#implementation-order) for dependencies and acceptance evidence.

---

## 24. Execution Protocol for Codex

### Before Each Phase

1. Inspect relevant existing code.
2. Identify reusable systems.
3. Review architectural dependencies.
4. Identify performance risks.
5. Define measurable acceptance criteria.
6. Capture baseline screenshots.
7. Capture baseline performance metrics.
8. Prepare an implementation plan.

### During Implementation

1. Implement changes incrementally.
2. Preserve existing behavior.
3. Reuse shared abstractions.
4. Introduce feature flags where appropriate.
5. Add automated tests.
6. Maintain editor compatibility.
7. Validate GPU resource lifecycle.
8. Avoid unrelated refactoring.
9. Document architectural decisions.

### After Each Phase

1. Run automated tests.
2. Run rendering benchmarks.
3. Compare performance metrics.
4. Capture reference screenshots.
5. Validate all supported quality presets.
6. Validate existing maps.
7. Validate gameplay behavior.
8. Check for memory leaks.
9. Document remaining limitations.
10. Update implementation status.

Do not automatically proceed to dependent phases when acceptance criteria are not satisfied.

---

## 25. Required Phase Completion Report

Every completed phase must produce a report containing:

### Implementation Summary

- Implemented features.
- Modified systems.
- New architectural components.
- Reused components.
- Removed obsolete components.

### Visual Results

- Before screenshots.
- After screenshots.
- Visual improvements.
- Remaining visual limitations.

### Performance Results

- Baseline metrics.
- Updated metrics.
- Absolute difference.
- Percentage difference.
- Identified bottlenecks.
- Quality preset impact.

### Technical Validation

- Automated test results.
- Rendering errors.
- Memory usage.
- Compatibility status.
- Known issues.

### Decision

One of:

- PASS
- PASS WITH LIMITATIONS
- REQUIRES OPTIMIZATION
- BLOCKED
- REJECTED

---

## 26. Definition of Done

The Visual Quality Rework is complete when:

- The game has a consistent visual identity.
- Rendering architecture is documented.
- Materials follow a common standard.
- Lighting is visually convincing.
- Vehicles communicate weight and mechanical complexity.
- Industrial environments no longer resemble placeholders.
- Vegetation appears natural.
- Terrain contains convincing surface variation.
- Environmental assets follow a common visual language.
- Combat effects provide clear feedback.
- HUD has a professional visual presentation.
- Existing maps remain supported or have a documented migration path.
- Quality presets are functional.
- Expensive features are configurable.
- Performance regressions are measured and controlled.
- Reference screenshots are reproducible.
- Rendering resources are managed correctly.
- Automated tests pass.
- The map editor supports the new visual systems.

---

## 27. Final Instruction

Do not interpret this document as a request to implement every listed rendering technology.

Interpret it as a structured program for improving the visual quality of Iron Surge.

Prioritize:

1. Visual consistency.
2. Lighting.
3. Material quality.
4. Environment credibility.
5. Gameplay readability.
6. Performance stability.
7. Maintainability.
8. Advanced rendering techniques.

A simpler implementation that produces a convincing visual result and stable frame times is preferable to a technically advanced implementation with inconsistent results.

Phase 00 established the architecture audit and backlog. Continue with the [next implementation sequence](#next-implementation-sequence).
