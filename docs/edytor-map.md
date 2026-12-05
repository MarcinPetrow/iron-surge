# Iron Surge Map Editor

## Initial scope

Use the **Map Editor** tab to start from a campaign template or a blank map, configure terrain and objectives, and launch a test mission. You can save the map locally and share it as a file. The same definition drives the preview and test mission and is intended for future custom-map multiplayer.

The first version includes elevation features, rectangular roads, a single water or lava band with bridges and islands, catalog scenery, spawn points, enemies, supply crates, targets, and extraction. The map profile sets vegetation, default lighting, and fog. A terrain sculpting brush and arbitrary water outlines are future work.

## Editor workflow

Open a campaign template or a blank map under **Map Editor**. Click a marker in the 3D scene or choose an object from the list. **Place in scene** adds an object at the point you select. Drag objects or enter their coordinates to reposition them. **Export** downloads an `.ironmap.json` copy, **Import** opens one as a draft, and **Test map** launches a mission from the current definition. Test results are separate from campaign progress.

The first map format stores the radius of the square map in meters, a visual profile, a seed, a hazard band, and objects with IDs. Campaign rail tracks and fixed caldera features come from their templates.

Selection layers control which objects can be selected in the view and list. Use Shift-click, box selection, or the multiple-selection list to select a group. Dragging one selected object moves the group. One undo restores every object in the group. **Rotate 90°** changes the orientation of rectangular roads, islands, elevation features, and containers.

The **3D map editor** displays the terrain and models from the current map. Orbit, pan, zoom, or focus the camera on a selected object. Overlays show elevations in meters, collision shapes, and areas covered by water or lava. Objects follow the pointer during dragging. Roads, crossings, islands, and elevation features show a temporary preview where they will be placed. The editor rebuilds the exact terrain geometry after release. Returning from a test keeps the camera and selection.

**Check routes** reports how many targets can be reached from a firing position, and whether extraction is reachable, in both track and hover modes. Click a warning to focus the relevant spot. Editing the map clears the previous results.

**Lighting** offers daylight, overcast, sunset, and night. **Use map profile** restores the lighting and fog of the terrain profile. **Exposure (EV)** adjusts image brightness from −1.5 to +1.5. The preview applies both settings without rebuilding the terrain. The draft and exported map store those values in the optional `lighting` field. Older maps use their map profile and an exposure of 0 EV.

To light an area, choose **Point Light** and select **Place in scene**. Set its height above ground (0.5–30 m), color (neutral, cool, or warm), and intensity (0.25–4). Its marker is part of the **Scenery** layer. In WebGL, lights count toward the **Local lights** graphics limit. Canvas 2D supports editing their positions and properties. WebGL displays their lighting effect.

**HDR panorama (.hdr)** imports a 2:1 Radiance RGBE panorama up to 4096 × 2048 pixels and 40 MiB. **HDR import exposure (EV)** sets reflection brightness during import. The editor stores the baked armor reflection textures in the draft and the map file. A shared map contains the textures it needs. **Remove HDR panorama** restores the environment lighting determined by the graphics settings and the map profile.

Saved panoramas render in WebGL at **Medium**, **High**, and **Ultra** quality. In **Custom**, enable **HDR environment reflections on armor**. The **Low** preset skips those textures.

To use a panorama inside a specific room or bay, add a **Reflection Probe** in the **Scenery** layer. Place its marker over the center of the area and adjust its width, depth, and height to match the room. When selected, the outline marks its footprint. The probe box starts at the terrain height under the marker. It uses the map's attached HDR panorama, with reflections fading into the map lighting near the box edges. Maps support one probe and can save its placement before a panorama is attached.

## Working in the editor

| View | Actions |
| --- | --- |
| 3D scene | Place, select, and move objects or groups with optional 5 m snapping. Use the independent camera, game lighting, and the elevation, collision, and hazard overlays. |
| Properties | Choose a catalog model, dimensions, a variant or seed, a target type, or an enemy profile. Use the coordinate fields for precise placement. |
| Test map | Launch the draft as a game session. Returning keeps the camera, selection, and undo history. |

Dragging a group creates one undo step. The scene shows models and their outlines at the new positions during the drag. The editor commits the move and updates the terrain on release. Click a validation error to locate it on the map and see which issues block a test.

## Map format and game integration

The exported `.ironmap.json` file contains `schemaVersion`, `generatorVersion`, `mapId`, `title`, `seed`, map size, the visual profile, and world data. The `x` and `z` coordinates are in meters. Objects have stable IDs so references survive repositioning and reordering. Scenery and vehicle types refer to the game catalogs. The importer validates types, limits, coordinates, and references before replacing the draft.

- The map adapter supplies `maps.js` with the structure that `GroundGrid` and `makeTerrain` use. The four campaign maps are compatibility cases. Custom maps choose a terrain and vegetation profile explicitly. The mission index supports campaign compatibility.
- `game.js` can start a mission from a map definition. Editor tests run in a separate session with independent progress.
- Terrain geometry, collision, roads, water, and LOD share the same data. The large-map design aims to limit rebuilds to changed chunks and adjacent edges. Global changes to the sampling grid or profile can trigger a full rebuild after editing. In gameplay, `GroundGrid` supplies elevation data.

The editor saves the draft to IndexedDB after each completed change. It shows the save status and lets you download a copy. The editor is part of the static game. [IndexedDB specification](https://www.w3.org/TR/IndexedDB/)

## Validation

A missing spawn point, required target, or extraction point blocks testing. Invalid references, duplicate IDs, and spawn points inside obstacles or liquid also block testing. Warnings cover unreachable targets, narrow passages, steep slopes, and overlapping structures. Route analysis samples a grid with hull collision checks. Tracks avoid liquid, while hover mode can cross it. The analysis approximates traversal and omits jumps, combat, and full turn maneuvers. Verify route warnings in gameplay, particularly on maps that require jumps.

## Deployment and acceptance

1. Define the schema, the adapter for all four missions, and compatibility tests for terrain, collision, and mission points.
2. Add scene editing, undo, save, import, and export. Reopen a draft after restarting the browser and verify its objects and validation results.
3. Add diagnostic overlays and map tests. Check a bridge crossing in track mode, a crossing in hover mode, and a return from testing with edits intact.
4. Measure editor responsiveness on a map the size of Industrial Belt and check chunk boundaries at LOD transitions.

Shared multiplayer maps require the same file and generator version. The [multiplayer design](multiplayer.md) explains how versions are checked.

## Generating a city map

In the editor, choose **Generate from a city map**, search for a place, or paste a map link with coordinates in its address. You can also enter latitude and longitude directly in that order. Move the selection center and choose a side length between 200 m and 10 km. Search results show region and country to distinguish places with the same name.

1. **Area selection.** OpenFreeMap supplies the basemap. Submitting the search form queries the public Photon endpoint and caches results for the session. Coordinates and map links work when search is unavailable. Requests originate in the browser. The game is hosted on GitHub Pages. [OpenFreeMap](https://openfreemap.org/quick_start/) · [Photon](https://github.com/komoot/photon#demo-server)
2. **City layer.** Fetch streets, building footprints, water, and marked bridge segments for the selected area. Convert them to local meters and clip them at the boundary. Report unavailable layers and split the geometry into chunks for rendering and collision queries. Buildings use simplified shapes. Bridge decks stay traversable over water. [Overture tiles](https://docs.overturemaps.org/examples/overture-tiles/) · [Overture attribution and licenses](https://docs.overturemaps.org/attribution/)
3. **Terrain.** Build a shared height grid from elevation samples for the 3D scene, physics, and route analysis. Fit streets to the terrain and bridge decks to their approaches. If elevation is unavailable, show a message and offer a flat map. [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
4. **Mission layout.** Choose a spawn point, fictional game targets, and an extraction point based on traversability and collision. Report when the area cannot support a complete mission. Move any point in the editor and rerun route analysis.
5. **Format, testing, and publishing.** Use a versioned city layer while accepting previous map files. Export geometry, elevations, and attribution for reopening and testing offline. Check file size, multiplayer compatibility, and representative dense, river, mountainous, and maximum-size selections before publishing.

The editor shows progress for each layer. Canceling keeps the selection. If only elevation fails, **Use flat terrain** reuses the downloaded streets, buildings, and water. **Fit selection** fits the basemap to the selected area.

The city layer uses format version 2 and a 1:1 local scale. Large selections can simplify geometry to meet the budget. Vehicle and projectile collisions use simplified building footprints. Bridge decks come from marked road segments. After generation, move mission points directly in the 3D scene. The city export includes offline data and has a 16 MB limit. Test city maps from the editor. Current multiplayer rooms use the campaign map.

City water depth is estimated from the distance to the shoreline. It starts at zero and increases into the channel. The **Elevations** overlay shows estimated water depth and bed elevation. Route analysis accounts for shallow fords, and vehicles travel on bridge decks.

**North up** aligns the 3D preview with the basemap. Opening an older project migrates its orientation, objects, and elevation data.

City imports preserve islands and allow up to 8,192 points per water boundary. The source Overture tiles and the geometry budget also affect detail. Reimport an area to recover detail missing from an older map. [Overture water data](https://docs.overturemaps.org/schema/reference/base/water/)

The generator adds trees, shrubs, flowers, and grass clumps in open areas, plus streetlights and benches on some streets. The preview and game also render individual grass blades in nearby open terrain. Placement is deterministic for the same map and seed. Vegetation and street furniture are generated scenery.
