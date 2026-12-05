# Iron Surge material standard

Use the shared families below to author the reference assets. The runtime currently uses numeric material IDs and procedural forward shading. The values for the future material library are starting points for review under the same lighting, camera and exposure settings. Retain the current shader behavior until a family is explicitly migrated. [Material IDs](../../dist/world.js) · [Current shading](../../dist/render.js)

## Families

| Family key | Appearance and wear | Current starting point |
|---|---|---|
| `armor-painted` | Low-saturation graphite paint over armor. Broad, broken highlights and localized wear at seams, corners and access points. | `armor`, `castArmor`, `paint` |
| `steel-exposed` | Moderately reflective steel with direction where it has been machined. Brightest wear belongs on track contacts, rubbing edges and stressed hardware. | `metal`, `platedSteel`, `trackSteel`, `checkerPlate` |
| `steel-weathered` | Oxidation in exposed joints, plus desaturated rust streaks below open seams. Changes in roughness should read at gameplay distance. | Steel IDs with existing procedural surface variation |
| `concrete-industrial` | Diffuse aggregate, runoff stains and seams. Use damage variations to reveal larger chips, aggregate or reinforcement. | `concrete`, `stone` |
| `rubber` | Dark, matte surface with broad, weak highlights. Keep distinct from asphalt and painted armor. | `rubber` |
| `armor-ceramic` | Dense matte plates with subtle color variation and sharp chips along stressed edges. | Provisional matte armor treatment |
| `glass-optics` | Restrained glints and readable optical surfaces. Review opaque tinted optics first. Add transparent variants when their rendering and gameplay use is understood. | `optics` |
| `plastic-industrial` | Desaturated coverings, connectors and protective housings. Use a smooth highlight distinct from bare metal. | Provisional non-metal color treatment |
| `soil`, `gravel`, `asphalt` | Natural color, coarse changes in ground composition, and fine detail near the camera. Preserve readable boundaries at road edges. | `earth`, `stone`, `pavement` |
| `surface-wet` | A variation of the underlying material. Reduce diffuse brightness and roughness locally where moisture gathers. | Existing procedural wet pavement |
| `vegetation` | Muted greens and earthy bark. Allow backlighting to show leaf layers while preserving the crown silhouette and alpha coverage. | `foliage`, `bark`, `leaves`, grass IDs |
| `water` | Depth-dependent color, controlled reflection, readable bank and foam. Use the existing water path with environment controls. | `water`, `cityWater` |

## Authoring channels

| Channel | Standard |
|---|---|
| Base color | sRGB source data. Keep exposure, cast shadows and strong specular highlights out of the texture. Make the material recognizable through color and shape at Low quality. |
| Metallic | Linear mask. Use metal response for exposed metal. Paint, oxidation, rubber, ceramic, soil and concrete use dielectric response. Use intermediate texels at transitions and in filtered detail. |
| Roughness | Linear mask. Smooth optics and polished edges should be visibly distinct from painted armor, matte rubber and concrete under the reference light. Use wear and wetness as inputs to roughness. |
| Normal | Linear tangent-space input, positive Y. Check the tangent orientation on mirrored UVs and confirm neutral normal maps leave shading consistent. Keep macro shape and major damage in geometry. |
| AO | Linear and limited to local occlusion. Preserve texture readability in ambient lighting and review against a scene AO pass before combining the two. |
| ORM packing | Linear channels with **R = occlusion, G = roughness, B = metallic**. Omit unused maps where scalar defaults preserve the family. Preserve independent editable source maps. |
| Emissive and opacity | Use a separate controllable emissive mask for functional emitters. Author alpha separately where needed, selecting alpha clipping for vegetation and testing silhouettes at mip levels. |

Detail normals, height and clear coat are optional extensions to a family. Review their visual contribution and texture or shader cost at the reference distance before including them. Prefer shared material instances, trim sheets, atlases and authored detail over duplicating materials per object. [Asset standard](ASSET_STANDARD.md) · [Material backlog](../rendering/VISUAL_REWORK_BACKLOG.md)

## Review

Compare painted armor, rubber, concrete and wet pavement at a fixed exposure in clear daylight, overcast conditions and night. In the gameplay camera, verify that metal and dielectric surfaces still separate at Low. In close-up, check material seams, surface variation, alpha edges and attachment points. Compare total texture bytes, draw submissions and shader variations before accepting a new runtime channel.
