# Repository Guidelines

## Project Structure & Module Organization

Iron Surge is a browser-based 3D tank game. Edit the playable source directly in `dist/`. The directory contains the HTML entry point, CSS, JavaScript, and WebP assets served by the game. Keep script dependencies in the order listed in `dist/index.html`.

- `world.js` defines meshes and vehicle geometry. `maps.js` generates terrain and scenery, `spatial.js` handles spatial queries, and `render.js` handles WebGL rendering.
- `game.js` runs the mission loop and HUD. `combat.js`, `particles.js`, and `wrecks.js` handle weapons, effects, and debris.
- `vehicle-model.js` builds seeded vehicles shared by gameplay and the previews in `gallery.js` and `generator.js`.
- `docs/art/` holds visual and asset standards. Use `dist/` for runtime assets. The root HTML files forward older entry URLs to `dist/`.

## Build, Test, and Development Commands

The game uses plain JavaScript with no build step or npm setup. To serve it locally, run this from the repository root and open `http://127.0.0.1:8000/`.

```bash
python3 -m http.server 8000 --bind 127.0.0.1 --directory dist
```

Run the JavaScript syntax check in a separate terminal.

```bash
for file in dist/*.js
do
  node --check "$file" || exit 1
done
```

When changing a versioned script or stylesheet, update its `?v=` value to the first 12 characters of its SHA-256 hash in each runtime page that references it.

## Coding Style & Naming Conventions

Use two-space indentation, double quotes in JavaScript, and descriptive camelCase names. Use uppercase names for shared constants such as `MATERIAL`. Keep procedural generation deterministic for the same seed. Follow the surrounding style for GLSL inside `render.js`.

## Testing Guidelines

Run `node --test tests/*.cjs` and the syntax check. Exercise the changed feature in the browser. For rendering changes, compare the affected scenes at multiple distances and camera angles. For terrain or vehicle changes, check the relevant mission, both vehicle modes, and the model preview where applicable.

## Commit & Pull Request Guidelines

Use short, imperative subjects as in the repository history, such as “Version browser assets to refresh the gallery layout”. Describe the change and how you tested it, link relevant issues, and attach before-and-after screenshots for visual changes. Keep testing local until the maintainer explicitly authorizes publication.
