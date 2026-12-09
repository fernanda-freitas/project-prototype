/*
 * Geometry: SVG source → lines → evenly sampled screen paths.
 * Ported from khazaaen-sousa/index.html. Pure (no DOM), so it runs at build time in
 * scripts/gallery-shapes.mjs as well as in the browser.
 */

export type Point = { x: number; y: number };
type Line = { points: Point[]; closed: boolean };

/** A shape's lines in its own SVG units. */
export type RawShape = { width: number; height: number; originX: number; originY: number; lines: Line[] };

/** A line in screen px, centred on the shape, with points every ~SAMPLE_STEP px. */
export type Path = { points: Point[]; length: number; closed: boolean };

export const SAMPLE_STEP = 4;

const OUTLINE_MAX_WIDTH = 24; // outlined strokes thinner than this, in SVG units, count as lines
const OUTLINE_MIN_PIECE = 30; // smaller pieces are the joints an outline adds between segments
const OUTLINE_JOIN = 20; // pieces whose ends are this close belong to the same line

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Reads a shape's size and lines from SVG source. Lines can be plain strokes or outlined
 * strokes (Figma's "Outline stroke"); other filled areas, such as a background, are ignored.
 * Supports <path> elements without transforms, which is what Figma exports.
 */
export function readShape(svgText: string, name: string): RawShape {
  const root = svgText.match(/<svg\b[^>]*>/)?.[0];
  if (!root) throw new Error(`${name} could not be read`);
  const unsupported = svgText.match(/<(g|use|circle|rect|ellipse|line|polyline|polygon)\b|\btransform=/);
  if (unsupported) {
    throw new Error(`${name}: "${unsupported[0]}" is not supported. Export the lines as plain paths (e.g. flatten in Figma).`);
  }

  const attr = (tag: string, key: string) => tag.match(new RegExp(`\\s${key}="([^"]*)"`))?.[1];
  const viewBox = (attr(root, "viewBox") || "").trim().split(/[\s,]+/).map(Number);
  const hasViewBox = viewBox.length === 4 && viewBox.every(Number.isFinite);
  const shape: RawShape = {
    originX: hasViewBox ? viewBox[0] : 0,
    originY: hasViewBox ? viewBox[1] : 0,
    width: hasViewBox ? viewBox[2] : parseFloat(attr(root, "width") ?? "0"),
    height: hasViewBox ? viewBox[3] : parseFloat(attr(root, "height") ?? "0"),
    lines: [],
  };

  // Stroke and fill inherit from the root; SVG's default fill is black.
  const rootStroke = attr(root, "stroke") ?? "none";
  const rootFill = attr(root, "fill") ?? "black";
  for (const tag of svgText.match(/<path\b[^>]*>/g) ?? []) {
    const d = attr(tag, "d");
    if (!d) continue;
    if ((attr(tag, "stroke") ?? rootStroke) !== "none") {
      for (const sub of subpaths(d)) shape.lines.push({ points: sub.points, closed: sub.closed });
    } else if ((attr(tag, "fill") ?? rootFill) !== "none") {
      shape.lines.push(...traceOutline(d));
    }
  }
  if (!shape.lines.length) throw new Error(`${name} has no lines to follow`);
  return shape;
}

/** Centres the shape's lines, scales them to screen px and spaces their points evenly. */
export function toScreenPaths(shape: RawShape, scale: number): Path[] {
  return shape.lines.map((line) => toScreenPath(line, shape, scale)).filter((path) => path.length > 0);
}

export function pointAt(path: Path, t: number): Point {
  const last = path.points.length - 1;
  const position = Math.min(last, Math.max(0, (t / path.length) * last));
  const i = Math.min(last - 1, Math.floor(position));
  const a = path.points[i],
    b = path.points[i + 1];
  return { x: lerp(a.x, b.x, position - i), y: lerp(a.y, b.y, position - i) };
}

/* ---------- path data: parsing and measuring ---------- */

type Subpath = { points: Point[]; closed: boolean };

const TOKEN = /[MmLlHhVvCcSsQqTtZzAa]|[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/g;
const CURVE_STEP = 1; // curves are flattened into segments about this long, in SVG units

/** Every point of a path's outline, curves flattened (used for the donate glyphs' outlines). */
export function pathPoints(d: string): Point[] {
  return subpaths(d).flatMap((sub) => sub.points);
}

/** Path data as polylines, one per subpath, in absolute coordinates. */
function subpaths(d: string): Subpath[] {
  const tokens = d.match(TOKEN) ?? [];
  const out: Subpath[] = [];
  let i = 0;
  let cmd = "";
  let cur: Point = { x: 0, y: 0 };
  let start: Point = cur;
  let ctrl: Point | null = null; // last control point, for S and T
  let sub: Subpath | null = null;
  const num = () => Number(tokens[i++]);
  const isNum = () => i < tokens.length && !/^[A-Za-z]$/.test(tokens[i]);

  const lineTo = (p: Point) => {
    sub!.points.push(p);
    cur = p;
  };
  const curveTo = (pts: Point[]) => {
    const polygon = [cur, ...pts].reduce((sum, p, k, arr) => (k ? sum + Math.hypot(p.x - arr[k - 1].x, p.y - arr[k - 1].y) : 0), 0);
    const steps = Math.max(8, Math.ceil(polygon / CURVE_STEP));
    const p0 = cur;
    for (let k = 1; k <= steps; k++) {
      const t = k / steps,
        u = 1 - t;
      sub!.points.push(
        pts.length === 3
          ? {
              x: u * u * u * p0.x + 3 * u * u * t * pts[0].x + 3 * u * t * t * pts[1].x + t * t * t * pts[2].x,
              y: u * u * u * p0.y + 3 * u * u * t * pts[0].y + 3 * u * t * t * pts[1].y + t * t * t * pts[2].y,
            }
          : {
              x: u * u * p0.x + 2 * u * t * pts[0].x + t * t * pts[1].x,
              y: u * u * p0.y + 2 * u * t * pts[0].y + t * t * pts[1].y,
            },
      );
    }
    cur = pts[pts.length - 1];
  };

  while (i < tokens.length) {
    if (!isNum()) cmd = tokens[i++];
    const rel = cmd === cmd.toLowerCase();
    const P = (x: number, y: number): Point => (rel ? { x: cur.x + x, y: cur.y + y } : { x, y });
    const C = cmd.toUpperCase();
    if (C === "M") {
      const p = P(num(), num());
      sub = { points: [p], closed: false };
      out.push(sub);
      cur = start = p;
      cmd = rel ? "l" : "L"; // numbers after a moveto are linetos
      ctrl = null;
    } else if (C === "Z") {
      if (sub && (cur.x !== start.x || cur.y !== start.y)) lineTo(start);
      if (sub) sub.closed = true;
      cur = start;
      sub = null;
      ctrl = null;
    } else {
      if (!sub) {
        sub = { points: [cur], closed: false };
        out.push(sub);
      }
      if (C === "L") {
        lineTo(P(num(), num()));
        ctrl = null;
      } else if (C === "H") {
        const x = num();
        lineTo({ x: rel ? cur.x + x : x, y: cur.y });
        ctrl = null;
      } else if (C === "V") {
        const y = num();
        lineTo({ x: cur.x, y: rel ? cur.y + y : y });
        ctrl = null;
      } else if (C === "C") {
        const pts = [P(num(), num()), P(num(), num()), P(num(), num())];
        ctrl = pts[1];
        curveTo(pts);
      } else if (C === "S") {
        const first: Point = ctrl ? { x: 2 * cur.x - ctrl.x, y: 2 * cur.y - ctrl.y } : cur;
        const pts: Point[] = [first, P(num(), num()), P(num(), num())];
        ctrl = pts[1];
        curveTo(pts);
      } else if (C === "Q") {
        const pts = [P(num(), num()), P(num(), num())];
        ctrl = pts[0];
        curveTo(pts);
      } else if (C === "T") {
        const c: Point = ctrl ? { x: 2 * cur.x - ctrl.x, y: 2 * cur.y - ctrl.y } : cur;
        const pts = [c, P(num(), num())];
        ctrl = c;
        curveTo(pts);
      } else {
        throw new Error(`Path command "${cmd}" is not supported`);
      }
    }
  }
  return out.filter((s) => s.points.length > 1);
}

/** Length of a polyline and the point at any distance along it. */
function measure(points: Point[]) {
  const dist = [0];
  for (let k = 1; k < points.length; k++) {
    dist.push(dist[k - 1] + Math.hypot(points[k].x - points[k - 1].x, points[k].y - points[k - 1].y));
  }
  const length = dist.at(-1)!;
  const at = (s: number): Point => {
    s = Math.min(length, Math.max(0, s));
    let lo = 1,
      hi = dist.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (dist[mid] < s) lo = mid + 1;
      else hi = mid;
    }
    const span = dist[lo] - dist[lo - 1] || 1;
    const f = (s - dist[lo - 1]) / span;
    return { x: lerp(points[lo - 1].x, points[lo].x, f), y: lerp(points[lo - 1].y, points[lo].y, f) };
  };
  return { length, at };
}

/* ---------- outlines ---------- */

// Recovers the lines from an outlined stroke. An outline is either a thin ribbon per
// segment (Figma) or an outer and inner contour (most other tools); a filled area that
// is neither, like a background, gives nothing.
function traceOutline(d: string): Line[] {
  const ribbons: Point[][] = [];
  const contours: Point[][] = [];

  for (const sub of subpaths(d)) {
    const { length, at } = measure(sub.points);
    if (length < OUTLINE_MIN_PIECE) continue;

    // A ribbon goes out along one side and back along the other: its line runs between them.
    const half = length / 2;
    const steps = Math.max(2, Math.ceil(half / 2));
    let width = 0;
    const middle: Point[] = [];
    for (let i = 0; i <= steps; i++) {
      const s = 4 + ((half - 8) * i) / steps; // the very ends are the caps, slightly off the line
      const a = at(s),
        b = at(length - s);
      width = Math.max(width, Math.hypot(a.x - b.x, a.y - b.y));
      middle.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
    }
    if (width <= OUTLINE_MAX_WIDTH) {
      ribbons.push(middle);
    } else {
      const count = Math.ceil(length / 4);
      contours.push(Array.from({ length: count + 1 }, (_, i) => at((length * i) / count)));
    }
  }

  // Of two contours running side by side, the outer (longer) one stands in for the line.
  const lineContours = contours.filter((contour) =>
    contours.some((other) => {
      if (other === contour || other.length > contour.length) return false;
      return contour.every(
        (p, i) => i % 10 || other.some((q) => Math.hypot(p.x - q.x, p.y - q.y) <= OUTLINE_MAX_WIDTH),
      );
    }),
  );

  return [...chainPieces(ribbons), ...lineContours.map((points) => ({ points, closed: true }))];
}

// Joins ribbon centre lines end to end, so each original line becomes one path again.
function chainPieces(pieces: Point[][]): Line[] {
  const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < OUTLINE_JOIN;
  const left = pieces.slice();
  const lines: Line[] = [];
  while (left.length) {
    let chain = left.shift()!;
    for (let grew = true; grew; ) {
      grew = false;
      for (let i = 0; i < left.length; i++) {
        const piece = left[i];
        if (near(chain.at(-1)!, piece[0])) chain = chain.concat(piece);
        else if (near(chain.at(-1)!, piece.at(-1)!)) chain = chain.concat(piece.slice().reverse());
        else if (near(chain[0], piece.at(-1)!)) chain = piece.concat(chain);
        else if (near(chain[0], piece[0])) chain = piece.slice().reverse().concat(chain);
        else continue;
        left.splice(i, 1);
        grew = true;
        break;
      }
    }
    const closed = chain.length > 2 && near(chain[0], chain.at(-1)!);
    if (closed) chain.push({ ...chain[0] });
    lines.push({ points: chain, closed });
  }
  return lines;
}

/* ---------- screen paths ---------- */

function toScreenPath({ points, closed }: Line, shape: RawShape, scale: number): Path {
  const screen = points.map((p) => ({
    x: (p.x - shape.originX - shape.width / 2) * scale,
    y: (p.y - shape.originY - shape.height / 2) * scale,
  }));
  const distances = [0];
  for (let i = 1; i < screen.length; i++) {
    distances.push(distances[i - 1] + Math.hypot(screen[i].x - screen[i - 1].x, screen[i].y - screen[i - 1].y));
  }
  const length = distances.at(-1)!;
  const count = Math.max(2, Math.ceil(length / SAMPLE_STEP));
  const even: Point[] = [];
  for (let i = 0, j = 1; i <= count; i++) {
    const target = (length * i) / count;
    while (j < screen.length - 1 && distances[j] < target) j++;
    const span = distances[j] - distances[j - 1] || 1;
    const f = Math.min(1, Math.max(0, (target - distances[j - 1]) / span));
    even.push({ x: lerp(screen[j - 1].x, screen[j].x, f), y: lerp(screen[j - 1].y, screen[j].y, f) });
  }
  return { points: even, length, closed };
}
