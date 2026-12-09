// Precomputes the donate page's glyphs: reads the black shapes in public/donate/glyphs.svg and
// writes, for each, its path and the convex outline it collides as, to public/donate/glyphs.json.
// Runs on its own before `dev` and `build`; run `npm run donate:glyphs` after changing the SVG.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathPoints } from "../components/path-gallery/geometry.ts";

const ROOT = new URL("..", import.meta.url).pathname;
const SOURCE = join(ROOT, "public/donate/glyphs.svg");
const OUT = join(ROOT, "public/donate/glyphs.json");
const round = (n) => Math.round(n * 100) / 100;

// Andrew's monotone chain: the convex outline around the points, counter-clockwise.
function convexHull(points) {
  const pts = [...points].sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (o, a, b) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const half = (list) => {
    const out = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out.at(-2), out.at(-1), p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

// Removes the corners that matter least (smallest triangle with their neighbours) down to
// `max`, so collisions stay cheap. A convex outline stays convex.
const MAX_CORNERS = 20;
function simplify(points, max = MAX_CORNERS) {
  const out = [...points];
  const weight = (i) => {
    const a = out[(i - 1 + out.length) % out.length], b = out[i], c = out[(i + 1) % out.length];
    return Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
  };
  while (out.length > max) {
    let least = 0;
    for (let i = 1; i < out.length; i++) if (weight(i) < weight(least)) least = i;
    out.splice(least, 1);
  }
  return out;
}

// Area and centroid of a polygon.
function polygon(points) {
  let area = 0, cx = 0, cy = 0;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const f = a.x * b.y - b.x * a.y;
    area += f;
    cx += (a.x + b.x) * f;
    cy += (a.y + b.y) * f;
  });
  area /= 2;
  return { area: Math.abs(area), centre: { x: cx / (6 * area), y: cy / (6 * area) } };
}

const svg = readFileSync(SOURCE, "utf8");
const glyphs = [...svg.matchAll(/<path\b[^>]*\bd="([^"]+)"[^>]*>/g)]
  .filter(([tag]) => !/fill="none"/.test(tag))
  .map(([, d]) => {
    const hull = simplify(convexHull(pathPoints(d)));
    const { area, centre } = polygon(hull);
    const outline = hull.map((p) => ({ x: p.x - centre.x, y: p.y - centre.y }));
    return {
      d,
      // Where the drawing's origin sits from the outline's centre, in design px.
      centre: { x: round(centre.x), y: round(centre.y) },
      // Flat [x, y, x, y, …] around the centre, in design px (a 1440px wide screen).
      outline: outline.flatMap((p) => [round(p.x), round(p.y)]),
      area: Math.round(area),
      radius: round(Math.max(...outline.map((p) => Math.hypot(p.x, p.y)))),
    };
  })
  .filter((g) => g.area > 100);

writeFileSync(OUT, JSON.stringify(glyphs));
console.log(`Wrote ${OUT.replace(ROOT, "")} (${glyphs.length} glyphs)`);
