# Iron Surge art direction

Industrial military science fiction. Vehicles, terrain and infrastructure should read as parts of the same working environment. Convey weight through broad armor plates, exposed load-bearing supports, low vehicle stances and firm ground contact. Reserve small mechanical details for places where their function and scale are visible.

The Goliath artwork sets the reference for armor layering, running gear and maintenance wear. The playable IS-09 sets the reference for the scale and silhouettes that players already recognize. Use the existing mission lighting and vehicle placement as starting points for the new comparisons. [Vehicle generator](../../dist/vehicle-model.js) · [Playable vehicle](../../dist/world.js)

## Vehicles and structures

| Area | Production rule |
|---|---|
| Vehicle silhouette | Separate hull, turret, running gear and hover equipment into legible masses. Show a clear contact or clearance line under the vehicle in each movement mode. Keep optic glass and mechanical articulation legible against the armor. |
| Vehicle surfaces | Use painted graphite armor, exposed steel on worn edges and tracks, dark rubber and restrained glass highlights. Put scratches at access panels and contact points. Use mud near tracks, splashes low on the hull and heat stains close to exhaust and damaged parts. |
| Industrial structure | Communicate the building's job through an identifiable entrance, service path and connections to adjacent systems. Give large walls readable bays and supports. Use secondary detail around vents, joints, power feeds and maintenance access. |
| Emissives | Assign each lit surface a function such as a headlight, sensor, guide, warning or status indicator. Keep the fixture and its immediate surroundings readable when bloom is disabled. Preserve the darkest areas around active lights so their direction is visible. |
| Damage | Concentrate fractures, chipping and debris where impacts and mechanical wear make sense. A damaged prop should still suggest its original purpose. Keep playable routes and collision boundaries readable in damaged sectors. |

## Mission character

| Existing mission | Dominant materials and light | Landmark and navigation cue |
|---|---|---|
| **Broken Signal** | Dusty stone, service pavement, painted refinery steel and warm haze. | A pipe rack and a lit loading entrance mark the route through the refinery and freight terminal. |
| **Flood Zone** | Cool, damp concrete, dull galvanized steel and muted green banks. Light changes near wet edges and control stations. | Use the Southern Floodgates as the first industrial reference. Show the barrier, channel, gate controls, water-level markings and a maintenance route together. The crossing should be readable from the gameplay camera. |
| **Machine Core** | Ash, basalt, heat-marked steel and localized warm lava light. | Use the core fortification silhouette and marked working routes to separate cover from the hazard. |
| **Industrial Belt** | A common architectural kit spans the sectors. Local ground cover and weathering distinguish the refinery, mine, dam, port and terminal. | Use each sector's infrastructure and silhouette as a landmark. Repeat functional modules while varying bay layout, damage and access routes. |

The current campaign defines the mission names and sector layout. These rules describe how future visual changes should communicate the sites' functions. [Campaign maps](../../dist/maps.js)

## Natural terrain and atmosphere

Use the existing seeded vegetation as the reference for coverage. Shape new placements around landforms, banks and clearance from infrastructure. Keep foliage saturation and brightness close to the surrounding terrain. Break up long runs of identical trees through gaps, species or scale, and preserve clear routes where the player is expected to drive. Shoreline color and marks should show changes in depth, including where a vehicle can approach a crossing.

Use exposure and local light to retain silhouette separation at dusk and night. Let fog establish distance while keeping the nearest route, target and ground contact visible. At Low quality, keep the same material palette, silhouettes, landmarks and gameplay signals. Reduce the cost of reflections, shadows, surface detail and background density as settings permit. [Materials](MATERIAL_STANDARD.md) · [Color](COLOR_LANGUAGE.md)

## Reference review

- Inspect the IS-09 from the gameplay camera, in close-up, and in tracked and hover modes. Recognize each mode by silhouette and ground clearance.
- Inspect the Southern Floodgates from the approach and above in the editor. Identify the gate, route, control point and water hazard from the scene.
- Inspect a forest edge and shoreline in daylight and night. Check navigation, cover, terrain transitions and foliage silhouette at the same camera poses.
- Confirm friendly, hostile, objective and hazard cues in grayscale and with bloom disabled. Compare close, gameplay and wide views before increasing surface detail.

Phase 02 will turn these checks into a repeatable reference scene and capture set. [Visual plan](../../VISUAL_REWORK_PLAN.md#5-phase-02--visual-quality-benchmark-scene)
