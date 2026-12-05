# Iron Surge functional color language

Use the palette to communicate action and state across gameplay, radar, world markers and the map editor. The sRGB swatches are starting values for UI and signage. World-space colors should be checked after lighting, fog and post-processing. [Current HUD](../../dist/style.css) · [Current radar and targeting](../../dist/game.js)

| Role | Swatch | Required companion signal |
|---|---|---|
| Friendly and technology | Cyan `#71DDF2` | Friendly chevron or explicit ally label. A device indicator may use cyan without marking an actor as allied. |
| Hostile and critical vehicle state | Red `#FF716B` | Hostile bracket or target label. Critical damage uses a dedicated warning icon and numeric or written status. |
| Environmental hazard and warning | Orange `#FFA65C` | Triangle, striped boundary or explicit hazard name. Use silhouette and location for hazard edges at night. |
| Health, repair and supplies | Green `#81D69B` | Medical cross for repair, crate silhouette for supplies and a value or meter label for health. |
| Objective and industrial marking | Yellow `#FFD174` | Mission diamond with an objective label or distance. In-world industrial markings use physical signage or banding rather than the mission marker. |
| Neutral information | White `#EAF1F8` | Use text, icon or heading. Keep neutral reticles and guidance distinct from targets and hazards. |
| Military surfaces | Graphite `#303A43` | The physical silhouette and finish distinguish equipment and armor. Use brighter or darker material variations to preserve separation. |
| Natural terrain | Muted green `#617550` | Preserve variation in soil, vegetation and slope. Ground cover remains identifiable by texture and silhouette. |

An active evacuation point is an objective. Use its own extract icon or `EWAKUACJA` label alongside the objective system. The current radar uses green for exit, cyan diamonds for allies and yellow diamonds for objectives. When those displays migrate, test distinct symbols at the smallest radar size. Keep green repair and supply symbols separate from extraction. [Current radar implementation](../../dist/game.js)

## Readability checks

- Check friendly, hostile, objective, extraction, supply and hazard marks in grayscale and with reduced saturation. Confirm that each role still has a distinct glyph, pattern or label.
- Use a dark backing or contrasting outline when indicators cross sky, water, foliage, fire or concrete. Target at least 4.5:1 for ordinary HUD text against its rendered backing, and 3:1 for critical non-text glyphs. Verify legibility on the actual composited scene.
- Check the minimum radar size, keyboard and touch views, night and fog, and Low presentation with bloom disabled. Preserve numeric values, text and symbols when reduced effects suppress pulses and flashes.
- Keep target acquisition and damage warning visually separate from environmental lighting. Cyan reflections and red warning lamps are world lighting cues. Explicit UI symbols carry player and threat identity.

The palette is a specification for the visual rework. Integrate tokens and migrated symbols during the HUD and environment phases, using the same cue in the reference scene and gameplay. [Art direction](ART_DIRECTION.md) · [Reference scene](../../VISUAL_REWORK_PLAN.md#5-phase-02--visual-quality-benchmark-scene)
