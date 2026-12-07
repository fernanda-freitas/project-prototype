/*
 * Layout: where every image sits on every shape. Pure and deterministic.
 * Ported from khazaaen-sousa/index.html.
 */
import { pointAt, SAMPLE_STEP, type Path, type Point } from "./geometry";

export type GalleryFile = { file: string; aspect: number; isLandscape: boolean };
export type Rect = Point & {
  w: number;
  h: number;
  /** Where the image sits on its line: the path and the distance along it, in px. */
  on?: { path: Path; t: number };
};

/** A point on a line, remembering where along it. */
const at = (path: Path, t: number) => ({ ...pointAt(path, t), on: { path, t } });
/** Position of each image of the pool on one shape; null = not used on that shape. */
export type Layout = (Rect | null)[];

export type ShapeInput = {
  paths: Path[];
  /** Shape height on screen, in px. */
  height: number;
  /** The quote's text box, centred coordinates in px. Images keep clear of it. */
  quote: Rect;
};

export type LayoutOptions = {
  /** Side of the square every image's area equals, in px. */
  imageSize: number;
  /** Minimum empty space around every image, in px. */
  gap: number;
};

const QUOTE_MARGIN = 16; // minimum empty space between the quote and any image, in px
const FIRST_COPY_BONUS = 600; // how much further an image may travel to avoid a repeat
const FADE_COST = 900; // how much further an image may travel to avoid fading in
const NEVER_NEARBY = 1e6;

/**
 * Builds every shape. Each is chosen to stay close to its neighbours in the loop, so
 * images flow from one shape to the next instead of jumping.
 */
export function buildLayouts(
  shapes: ShapeInput[],
  pool: GalleryFile[],
  files: GalleryFile[],
  options: LayoutOptions,
): Layout[] {
  const build = (i: number, neighbours: Layout[]) => buildLayout(shapes[i], neighbours, pool, files, options);

  const layouts: Layout[] = [];
  shapes.forEach((_, i) => {
    layouts.push(build(i, i ? [layouts[i - 1]] : []));
  });
  // The first shape is rebuilt knowing its neighbours, so the loop closes as smoothly as it runs.
  if (shapes.length > 1) {
    layouts[0] = build(0, [layouts[1], layouts[layouts.length - 1]]);
  }
  return layouts;
}

/* ---------- spans: pins and runs ---------- */

type Run = { path: Path; start: number; end: number };

// Sharp turns in a path, as lengths along it.
function findCorners(path: Path): number[] {
  const { points, closed } = path;
  const count = points.length - 1;
  const reach = 3;
  const at = (i: number) => points[closed ? (i + count) % count : i];
  const isCorner: boolean[] = [];
  for (let i = 0; i < count; i++) {
    if (!closed && (i < reach || i > count - reach)) {
      isCorner.push(false);
      continue;
    }
    const a = at(i - reach),
      b = at(i),
      c = at(i + reach);
    const turn = Math.abs(
      Math.atan2(
        (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x),
        (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y),
      ),
    );
    isCorner.push(turn > 0.45);
  }
  const corners = runMiddles(isCorner).map((i) => (i / count) * path.length);
  // A closed path that starts on a corner reports it at both ends of the path.
  if (closed && corners.length > 1 && corners[0] < 20 && path.length - corners[corners.length - 1] < 20) {
    corners.pop();
    corners[0] = 0;
  }
  return corners;
}

// Where this path crosses any of the others, as lengths along it.
function findCrossings(path: Path, others: Path[]): number[] {
  const near = path.points.map((p) =>
    others.some((other) =>
      other.points.some((q) => Math.abs(p.x - q.x) < SAMPLE_STEP && Math.abs(p.y - q.y) < SAMPLE_STEP),
    ),
  );
  return runMiddles(near).map((i) => (i / (path.points.length - 1)) * path.length);
}

function runMiddles(flags: boolean[]): number[] {
  const middles: number[] = [];
  for (let i = 0; i < flags.length; i++) {
    if (!flags[i]) continue;
    const start = i;
    while (i + 1 < flags.length && flags[i + 1]) i++;
    middles.push((start + i) / 2);
  }
  return middles;
}

// A corner, or the first path through a crossing, pins one image exactly on that point,
// which keeps the geometry crisp. Images then flow along the runs between those points.
function buildSpans(paths: Path[]) {
  const pins: (Point & Pick<Rect, "on">)[] = [];
  const runs: Run[] = [];

  paths.forEach((path, index) => {
    const pinned = [...findCorners(path), ...findCrossings(path, paths.slice(index + 1))];
    const passed = findCrossings(path, paths.slice(0, index));
    pinned.forEach((t) => pins.push(at(path, t)));

    const breaks = [...pinned, ...passed].sort((a, b) => a - b);
    let start = 0;
    for (const t of breaks) {
      if (t > start) runs.push({ path, start, end: t });
      start = t;
    }
    if (start < path.length) runs.push({ path, start, end: path.length });
  });
  return { pins, runs };
}

/* ---------- placement ---------- */

// Every image gets the same area, so portrait and landscape carry equal visual weight.
function imageBox(file: GalleryFile, size: number) {
  const root = Math.sqrt(file.aspect);
  return { w: size * root, h: size / root };
}

// The empty space between two images, measured along whichever axis separates them.
function spaceBetween(a: Rect, b: Rect) {
  return Math.max(Math.abs(a.x - b.x) - (a.w + b.w) / 2, Math.abs(a.y - b.y) - (a.h + b.h) / 2);
}

// The first position from `t` onward where the image keeps `gap` from everything placed.
function nextClearSpot(
  path: Path,
  t: number,
  end: number,
  box: { w: number; h: number },
  gap: number,
  placed: Rect[][],
): number | null {
  const STEP = 4;
  const isClear = (at: number) => {
    const rect = { ...pointAt(path, at), ...box };
    return placed.every((list) => list.every((other) => spaceBetween(rect, other) >= gap));
  };
  if (isClear(t)) return t;
  for (let at = t + STEP; at <= end; at += STEP) {
    if (!isClear(at)) continue;
    let blocked = at - STEP,
      clear = at;
    for (let i = 0; i < 5; i++) {
      const middle = (blocked + clear) / 2;
      if (isClear(middle)) clear = middle;
      else blocked = middle;
    }
    return clear;
  }
  return null;
}

// Places these images along a run with the given gap; null if they don't all fit.
function walkRun(run: Run, boxes: { w: number; h: number }[], gap: number, placed: Rect[]): Rect[] | null {
  const rects: Rect[] = [];
  let t: number | null = run.start;
  for (const box of boxes) {
    t = nextClearSpot(run.path, t, run.end, box, gap, [placed, rects]);
    if (t === null) return null;
    rects.push({ ...at(run.path, t), ...box });
  }
  return rects;
}

function buildLayout(
  shape: ShapeInput,
  neighbours: Layout[],
  pool: GalleryFile[],
  files: GalleryFile[],
  { imageSize, gap }: LayoutOptions,
): Layout {
  const { pins, runs } = buildSpans(shape.paths);
  const layout: Layout = new Array(pool.length).fill(null);
  const extra = Math.max(0, QUOTE_MARGIN - gap);
  const placed: Rect[] = [{ ...shape.quote, w: shape.quote.w + extra * 2, h: shape.quote.h + extra * 2 }];
  const placedByFile = new Map<GalleryFile, Rect[]>(files.map((file) => [file, []]));
  const minRepeatDistance = shape.height * 0.6;
  const landscapeShare = files.filter((file) => file.isLandscape).length / files.length;
  let landscapeDebt = 0.5;

  const cost = (i: number, point: Point) => {
    const copies = placedByFile.get(pool[i])!;
    // A copy closer than the minimum is a last resort, and then the furthest one wins.
    const nearest = Math.min(Infinity, ...copies.map((c) => Math.hypot(c.x - point.x, c.y - point.y)));
    let total = copies.length * FIRST_COPY_BONUS;
    if (nearest < minRepeatDistance) total += NEVER_NEARBY - nearest * 100;
    for (const other of neighbours) {
      const there = other[i];
      total += there ? Math.hypot(there.x - point.x, there.y - point.y) : FADE_COST;
    }
    return total;
  };

  // Keeps landscape images evenly spread among the portrait ones. Narrower portrait
  // images go where space is tight: where lines meet and beside the quote.
  const pick = (point: Point, mustBePortrait: boolean) => {
    const besideQuote = Math.abs(point.x) < 300 && Math.abs(point.y) < 90;
    const wantLandscape = !mustBePortrait && !besideQuote && landscapeDebt + landscapeShare >= 1;
    let best = -1,
      bestCost = Infinity;
    pool.forEach((file, i) => {
      if (layout[i] || file.isLandscape !== wantLandscape) return;
      const c = cost(i, point);
      if (c < bestCost) {
        best = i;
        bestCost = c;
      }
    });
    return { index: best, wantLandscape };
  };

  const commit = (index: number, rect: Rect, wantLandscape: boolean) => {
    layout[index] = rect;
    placedByFile.get(pool[index])!.push(rect);
    landscapeDebt += landscapeShare - (wantLandscape ? 1 : 0);
  };

  for (const point of pins) {
    const { index, wantLandscape } = pick(point, true);
    if (index === -1) break;
    const rect = { ...point, ...imageBox(pool[index], imageSize) };
    if (!placed.every((other) => spaceBetween(rect, other) >= gap)) continue;
    commit(index, rect, wantLandscape);
    placed.push(rect);
  }

  for (const run of runs) {
    // Fill the run at the minimum gap until the next image no longer fits...
    const chosen: number[] = [];
    const rects: Rect[] = [];
    let t = run.start;
    while (true) {
      const ahead = pointAt(run.path, Math.min(run.end, t + imageSize));
      const { index, wantLandscape } = pick(ahead, false);
      if (index === -1) break;
      const box = imageBox(pool[index], imageSize);
      const spot = nextClearSpot(run.path, t, run.end, box, gap, [placed, rects]);
      if (spot === null) break;
      t = spot;
      const rect = { ...at(run.path, t), ...box };
      commit(index, rect, wantLandscape);
      rects.push(rect);
      chosen.push(index);
    }
    if (!chosen.length) continue;

    // ...then share the leftover length, so a run never ends on a visibly larger gap.
    const boxes = rects.map(({ w, h }) => ({ w, h }));
    let fitted = rects,
      low = gap,
      high = gap + (run.end - run.start);
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2;
      const attempt = walkRun(run, boxes, middle, placed);
      if (attempt) {
        fitted = attempt;
        low = middle;
      } else {
        high = middle;
      }
    }
    chosen.forEach((index, i) => {
      layout[index] = fitted[i];
    });
    placed.push(...fitted);
  }
  return layout;
}
