// Precomputes the gallery's shapes: reads the SVGs listed in components/path-gallery/config.ts
// and writes their lines, ready to use, to public/gallery/shapes.json. The browser then skips
// reading and measuring SVGs entirely (that took ~1.8s on every visit).
// Runs on its own before `dev` and `build`; run `npm run gallery:shapes` after changing an SVG.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LAYOUT, SHAPES } from "../components/path-gallery/config.ts";
import { readShape, toScreenPaths } from "../components/path-gallery/geometry.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const OUT = join(ROOT, "public/gallery/shapes.json");
const round = (n) => Math.round(n * 10) / 10;

const started = performance.now();
const shapes = SHAPES.map(({ file, scale }) => {
  const raw = readShape(readFileSync(join(ROOT, "public", file), "utf8"), file);
  const zoom = scale * LAYOUT.zoom;
  return {
    file,
    height: round(raw.height * zoom),
    paths: toScreenPaths(raw, zoom).map((path) => ({
      closed: path.closed,
      length: round(path.length),
      // Flat [x, y, x, y, …] in reference px, centred on the shape.
      points: path.points.flatMap((p) => [round(p.x), round(p.y)]),
    })),
  };
});

// What the file was built with, so the page can tell if it is out of date.
const json = { zoom: LAYOUT.zoom, scales: SHAPES.map((s) => s.scale), shapes };
writeFileSync(OUT, JSON.stringify(json));
const counts = shapes.map((s) => `${s.paths.length} lines`).join(", ");
console.log(`Wrote ${OUT.replace(ROOT, "")} (${counts}) in ${Math.round(performance.now() - started)}ms`);
