# Iron Surge asset standard

Use these authoring targets for new or revised assets. Keep existing runtime IDs, map references and simulation dimensions unless the implementation explicitly migrates them. Treat dimensions, texture density and geometry budgets as authoring defaults to validate in the reference scene. [Architecture](../rendering/RENDERING_ARCHITECTURE.md)

## Coordinates and dimensions

| Item | Standard |
|---|---|
| Units | One world unit equals one metre. Runtime positions use `[x,y,z]`, with Y up and X/Z as the ground plane. A vehicle facing yaw zero points along +Z. Positive yaw turns it toward +X. |
| Static prop origin | Use the center of the footprint at the contact plane, Y = 0. Record an explicit offset for suspended or embedded parts. |
| Vehicle origin | Align the body origin to the existing vehicle rig. Record ground clearance and locate turret ring, recoil axis and track/wheel attachment points in the same model coordinates. Preserve reference collision extents for existing vehicles. |
| Snapping | Use a 1 m placement grid for structural bays and common endpoints. Allow 0.25 m alignment for doors, equipment and trim, with 15° rotation steps where snapping is offered. Free placement remains useful for rubble and vegetation. |
| Scale references | Begin with 4 m industrial bays, a 1 m guardrail and an ~8 m clear opening for a vehicle door. Verify door, bridge and path clearance with the current tracked vehicle, hover vehicle, and the collision preview before finalizing. |

World axes and metre scale follow the existing game. Grid steps and modular dimensions are proposed authoring defaults for the reference kit. [Vehicle axes](../../dist/world.js) · [Map scale](../../dist/maps.js)

## Names and metadata

Use stable lowercase kebab-case names for new authored assets and preserve existing procedural identifiers in code. Use `family-purpose-variant`, such as `industrial-floodgate-control-a`. Suffix exported meshes with `-lod0`, `-lod1`, `-lod2` and collision with `-collision` as applicable. Texture suffixes are `-base`, `-normal`, `-orm` and `-emissive`. Use the material families defined in the material standard.

Record the asset ID, dimensions in metres, origin and attachment points, material keys, texture dimensions, per-LOD vertex and triangle counts, collision dimensions, procedural seed or source reference, and attribution for externally sourced data. Include version or migration information when an asset is referenced by saved maps. Keep authoring references in `art/` and runtime resources in `dist/`. [Material standard](MATERIAL_STANDARD.md) · [Map schema](../../dist/map-definition.js)

## Geometry, collision and LOD

| Level | Required detail |
|---|---|
| LOD0 | Preserve silhouette, meaningful bevels, panel separation, recognisable lights and terrain contact. Use texture detail for scratches, small fixtures and shallow surface damage. |
| LOD1 | Combine small plates and fixtures where the silhouette holds. Keep vehicle mode, structure openings, tree crowns and main material boundaries legible. |
| LOD2 | Preserve the dominant silhouette, footprints and openings. Use simplified material regions and shadow geometry suited to distance. |

Use the renderer's existing thresholds as the first review points. Forest changes should be checked immediately before and after the current 62 m and 128 m thresholds. Keep the bounding volume conservative across LODs, animation and foliage movement. Review at gameplay height and editor zoom.

Use the existing box, prism or polygon authoring appropriate to the gameplay shape. Keep collision independent of render LOD, shadow detail and cosmetic quality. Align collision with traversable doors, bridge decks, barriers and terrain edges. Check shots, movement and the editor overlay using the same map data. [LOD selection](../../dist/spatial.js) · [Collision preview](../../dist/map-preview.js)

## Texture and UV targets

| Asset tier | Initial texel density | Typical source sizes per set |
|---|---:|---|
| Vehicle exterior and featured props | 256 px/m, up to 512 px/m for a small close-up detail | 512²–2048² |
| Structural modules and routine props | 128–256 px/m | 512²–1024² or shared trim sheet |
| Ground and large surfaces | 128 px/m close detail with a separate low-frequency variation pattern | 512²–1024² repeating tile |
| Small vegetation and decals | Allocate atlas space from the intended silhouette and game camera footprint | 256²–1024² shared atlas |

Match density across adjacent panels. Place seams at physical joins, and use UV overlap only for intentional reuse. Use an initial 8 px gutter in a 1024 px atlas, scaled with resolution, and verify mip bleeding and alpha coverage. Use consistent texel orientation on directional trim. Preserve special packed attributes already used by procedural terrain, leaves and water. [Packed attributes](../rendering/RENDERING_ARCHITECTURE.md#frame-flow-and-ownership)

Keep lighting out of base color and author tangent-space normals with positive Y. Tag normal and packed mask maps as linear data. Name and pack masks using the material standard. Retain the source needed to repack for the chosen runtime. Check actual bytes, banding, seams and silhouette before adding a larger texture or material variant. [Material standard](MATERIAL_STANDARD.md)
