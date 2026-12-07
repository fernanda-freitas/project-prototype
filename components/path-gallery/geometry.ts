/*
 * Geometry: SVG file → lines → evenly sampled screen paths.
 * Ported from khazaaen-sousa/index.html. `parseShape` needs the DOM (it measures elements
 * in the page); everything else is pure.
 */

export type Point = { x: number; y: number };
type Line = { points: Point[]; closed: boolean };

/** A shape's lines in its own SVG units. */
export type RawShape = { width: number; height: number; originX: number; originY: number; lines: Line[] };

/** A line in screen px, centred on the shape, with points every ~SAMPLE_STEP px. */
export type Path = { points: Point[]; length: number; closed: boolean };

export const SAMPLE_STEP = 4;

const SVG_NS = "http://www.w3.org/2000/svg";
const LINE_ELEMENTS = "path, line, polyline, polygon, rect, circle, ellipse";
const NOT_DRAWN = "defs, clipPath, mask, symbol, pattern";

const OUTLINE_MAX_WIDTH = 24; // outlined strokes thinner than this, in SVG units, count as lines
const OUTLINE_MIN_PIECE = 30; // smaller pieces are the joints an outline adds between segments
const OUTLINE_JOIN = 20; // pieces whose ends are this close belong to the same line

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Reads a shape's size and lines from SVG source. Lines can be plain strokes or outlined
 * strokes (Figma's "Outline stroke"); other filled areas, such as a background, are ignored.
 */
export function parseShape(svgText: string, name: string): RawShape {
  const source = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  if (source.nodeName !== "svg") throw new Error(`${name} could not be read`);

  const viewBox = (source.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
  const hasViewBox = viewBox.length === 4 && viewBox.every(Number.isFinite);
  const shape: RawShape = {
    originX: hasViewBox ? viewBox[0] : 0,
    originY: hasViewBox ? viewBox[1] : 0,
    width: hasViewBox ? viewBox[2] : parseFloat(source.getAttribute("width") ?? "0"),
    height: hasViewBox ? viewBox[3] : parseFloat(source.getAttribute("height") ?? "0"),
    lines: [],
  };

  // Lengths, styles and transforms can only be measured on elements that are in the page.
  const holder = document.createElementNS(SVG_NS, "svg");
  holder.setAttribute("aria-hidden", "true");
  holder.style.cssText = "position:fixed;width:1px;height:1px;visibility:hidden";
  const stroke = source.getAttribute("stroke");
  if (stroke) holder.setAttribute("stroke", stroke);
  holder.append(...[...source.childNodes].map((node) => document.importNode(node, true)));
  document.body.append(holder);

  try {
    for (const el of holder.querySelectorAll<SVGGeometryElement>(LINE_ELEMENTS)) {
      if (el.closest(NOT_DRAWN)) continue;
      const style = getComputedStyle(el);
      if (style.stroke !== "none") shape.lines.push({ points: elementPoints(el), closed: isClosed(el) });
      else if (style.fill !== "none") shape.lines.push(...traceOutline(el));
    }
  } finally {
    holder.remove();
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

/* ---------- internals ---------- */

function svgPoint(matrix: DOMMatrix, p: Point): Point {
  return { x: matrix.a * p.x + matrix.c * p.y + matrix.e, y: matrix.b * p.x + matrix.d * p.y + matrix.f };
}

function isClosed(el: Element) {
  return ["rect", "circle", "ellipse", "polygon"].includes(el.localName) || /z\s*$/i.test(el.getAttribute("d") || "");
}

// Points along a stroked element, in the SVG's own coordinates.
function elementPoints(el: SVGGeometryElement): Point[] {
  const length = el.getTotalLength();
  const matrix = el.getCTM()!;
  const count = Math.max(2, Math.ceil(length / 2));
  return Array.from({ length: count + 1 }, (_, i) => svgPoint(matrix, el.getPointAtLength((length * i) / count)));
}

// Splits path data into subpaths, each starting with an absolute moveto.
const RELATIVE_MOVE =
  /^\s*m[\s,]*([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)[\s,]*([-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?)/;
function subpaths(d: string): string[] {
  const parts = d.split(/(?=[Mm])/).filter((part) => part.trim());
  const probe = document.createElementNS(SVG_NS, "path");
  return parts.map((part, i) => {
    const move = i > 0 && part.match(RELATIVE_MOVE);
    if (!move) return part;
    probe.setAttribute("d", parts.slice(0, i).join(""));
    const from = probe.getPointAtLength(probe.getTotalLength());
    const rest = part.slice(move[0].length);
    // Numbers straight after a relative moveto are relative linetos.
    const lineto = /^[\s,]*[-+.\d]/.test(rest) ? " l" : "";
    return `M${from.x + Number(move[1])} ${from.y + Number(move[2])}${lineto}${rest}`;
  });
}

// Recovers the lines from an outlined stroke. An outline is either a thin ribbon per
// segment (Figma) or an outer and inner contour (most other tools); a filled area that
// is neither, like a background, gives nothing.
function traceOutline(el: SVGGeometryElement): Line[] {
  const d = el.getAttribute("d");
  if (!d) return [];
  const matrix = el.getCTM()!;
  const probe = document.createElementNS(SVG_NS, "path");
  const ribbons: Point[][] = [];
  const contours: Point[][] = [];

  for (const part of subpaths(d)) {
    probe.setAttribute("d", part);
    const length = probe.getTotalLength();
    if (length < OUTLINE_MIN_PIECE) continue;
    const at = (s: number) => probe.getPointAtLength(s);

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
      middle.push(svgPoint(matrix, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }));
    }
    if (width <= OUTLINE_MAX_WIDTH) {
      ribbons.push(middle);
    } else {
      const count = Math.ceil(length / 4);
      contours.push(Array.from({ length: count + 1 }, (_, i) => svgPoint(matrix, at((length * i) / count))));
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
