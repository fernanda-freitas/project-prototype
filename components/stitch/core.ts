import { friezes, patterns, type FriezeName, type PatternName } from "./patterns";

/** A pattern, or a frieze (a motif repeated side by side). */
export type StitchName = PatternName | FriezeName;

/** Order in which stitches appear. */
export const orders = ["radial", "rows", "columns", "stitch", "diagonal", "random", "mirror", "tile"] as const;
export type Order = (typeof orders)[number];

/** What each stitch does when it animates. */
export const effects = ["fade", "pop", "spin", "steps"] as const;
export type Effect = (typeof effects)[number];

/** When the animation runs. */
export const triggers = ["load", "in-view", "hover", "loop"] as const;
export type Trigger = (typeof triggers)[number];

type BaseCell = { r: number; c: number; i: number; d: number };
export type Cell = BaseCell & { o: number };
/** `tileCols`: width of the repeated motif (a frieze), or of the whole pattern. */
type Parsed = { name: string; cols: number; rows: number; tileCols: number; cells: BaseCell[] };

function parse(name: string, rows: readonly string[], tileCols = rows[0]?.length ?? 0): Parsed {
  const cols = rows[0]?.length ?? 0;
  const cr = (rows.length - 1) / 2;
  const cc = (cols - 1) / 2;
  const cells: BaseCell[] = [];

  rows.forEach((row, r) => {
    if (row.length !== cols) {
      throw new Error(`Stitch pattern "${name}": row ${r} has ${row.length} columns, expected ${cols}`);
    }
    for (let c = 0; c < cols; c++) {
      if (row[c] === "#") {
        // d: Manhattan distance from the centre.
        cells.push({ r, c, i: cells.length, d: Math.abs(r - cr) + Math.abs(c - cc) });
      }
    }
  });

  return { name, cols, rows: rows.length, tileCols, cells };
}

// Parsed once, at module load. A frieze is parsed with its motif already repeated.
const parsed = Object.fromEntries([
  ...Object.entries(patterns).map(([name, rows]) => [name, parse(name, rows)]),
  ...Object.entries(friezes).map(([name, { motif, repeat }]) => [
    name,
    parse(name, motif.map((row) => row.repeat(repeat)), motif[0].length),
  ]),
]) as Record<StitchName, Parsed>;

/** Deterministic hash → [0, 1). Same result on server and client (no hydration mismatch). */
function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function seedOf(name: string): number {
  let s = 0;
  for (const ch of name) s = Math.imul(s ^ ch.charCodeAt(0), 16777619);
  return s;
}

/** Sort key per cell; cells sharing a key animate together. */
const keyOf: Record<Order, (cell: BaseCell, p: Parsed, seed: number) => number> = {
  radial: (cell) => cell.d,
  rows: (cell) => cell.r,
  // Left to right, like a band being embroidered along the cloth.
  columns: (cell) => cell.c,
  // Serpentine, like a needle going back and forth.
  stitch: (cell, p) => cell.r * p.cols + (cell.r % 2 ? p.cols - 1 - cell.c : cell.c),
  diagonal: (cell) => cell.r + cell.c,
  random: (cell, _p, seed) => hash(seed + cell.i),
  // Mirror-symmetric cells (up to 8) share a key; groups appear in random order.
  mirror: (cell, p, seed) => {
    const a = Math.abs(2 * cell.r - (p.rows - 1));
    const b = Math.abs(2 * cell.c - (p.cols - 1));
    return hash(seed + Math.min(a, b) * 1000 + Math.max(a, b));
  },
  // Every motif of a frieze opens from its own centre, all at once (radial, on a pattern).
  tile: (cell, p) => Math.abs(cell.r - (p.rows - 1) / 2) + Math.abs((cell.c % p.tileCols) - (p.tileCols - 1) / 2),
};

/**
 * Cells of a pattern, each with `o`: its normalised position (0…1) in the given order.
 * Normalising by rank keeps total duration independent of pattern size and spreads steps evenly.
 */
export function getStitch(pattern: StitchName, order: Order = "radial") {
  return ordered(parsed[pattern], order);
}

const custom = new Map<string, Parsed>();

/**
 * Like getStitch, for a grid that isn't in patterns.ts (the About hero's map): `#` are the
 * cells, anything else is empty. Parsed once per name.
 */
export function getStitchGrid(name: string, rows: readonly string[], order: Order = "radial") {
  if (!custom.has(name)) custom.set(name, parse(name, rows));
  return ordered(custom.get(name)!, order);
}

function ordered(p: Parsed, order: Order) {
  const seed = seedOf(p.name);
  const keys = p.cells.map((cell) => keyOf[order](cell, p, seed));
  const ranks = new Map([...new Set(keys)].sort((x, y) => x - y).map((k, idx) => [k, idx]));
  const steps = Math.max(ranks.size - 1, 1);

  const cells: Cell[] = p.cells.map((cell, idx) => ({ ...cell, o: ranks.get(keys[idx])! / steps }));
  return { cols: p.cols, rows: p.rows, cells };
}
