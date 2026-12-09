"use client";

import { useId, useMemo, useRef, type CSSProperties } from "react";
import { getStitchGrid, type Effect, type Order, type Trigger } from "@/components/stitch/core";
import { useInView } from "@/components/stitch/StitchInView";
import { HERO_MAP } from "./map";

/*
 * Grid geometry in viewBox units, as in components/stitch: cell 4, gap 1 (25% of the cell).
 * The viewBox crops the grid exactly where the Figma frame (1440 × 850) does.
 */
const PITCH = 5;
const VIEW = { x: 1.99, y: -2.98, width: 957.32, height: 565.09 };

const COLORS = { background: "#896a47", sea: "#826543", land: "#755a3c" };

export type AboutHeroAnimation = {
  effect?: Effect;
  order?: Order;
  trigger?: Trigger;
  /** Time between the first and the last cell starting, in ms. */
  duration?: number;
  /** Animation length of each cell, in ms. */
  cellDuration?: number;
};

type Props = {
  /** Cells never get smaller than this, in px: below it the hero stops shrinking and its sides are cut, the map staying centred. */
  minCell?: number;
  animation?: AboutHeroAnimation;
};

export const ABOUT_HERO_DEFAULTS: { minCell: number; animation: Required<AboutHeroAnimation> } = {
  minCell: 5,
  animation: { effect: "pop", order: "random", trigger: "load", duration: 4200, cellDuration: 1325 },
};

// On screens wider than the map's proportion, the grid goes on past the Figma frame: each row's
// first and last runs carry on this many cells to the sides (plenty for ultrawide screens).
const BEYOND = 400;

// Sea and land don't animate: each is one path of row runs, filled with a pattern of cells,
// instead of ~20,000 squares. Land includes the cells under the map.
function runsPath(match: (cell: string) => boolean) {
  let d = "";
  HERO_MAP.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (!match(row[c])) continue;
      const first = c;
      while (c + 1 < row.length && match(row[c + 1])) c++;
      const start = first === 0 ? -BEYOND : first;
      const end = c === row.length - 1 ? c + BEYOND : c;
      const width = (end - start + 1) * PITCH - 1;
      d += `M${start * PITCH} ${r * PITCH}h${width}v4h${-width}z`;
    }
  });
  return d;
}
const SEA = runsPath((cell) => cell === ".");
const LAND = runsPath((cell) => cell !== ".");

/** About page hero: a map of Palestine, cell by cell, on the region's sea and land. */
export function AboutHero({ minCell = ABOUT_HERO_DEFAULTS.minCell, animation = ABOUT_HERO_DEFAULTS.animation }: Props) {
  const { effect, order = "rows", trigger = "load", duration = 2000, cellDuration = 400 } = animation;
  const id = useId();
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref, trigger === "in-view");
  const { cells } = useMemo(() => getStitchGrid("about-map", HERO_MAP, order), [order]);

  return (
    <section className="flex justify-center overflow-clip" style={{ background: COLORS.background }}>
      <svg
        ref={ref}
        viewBox={`${VIEW.x} ${VIEW.y} ${VIEW.width} ${VIEW.height}`}
        // Width: the screen's, but never so narrow that a cell (4 of VIEW.width units) is under
        // minCell; past the screen, the sides are cut. Height: the Figma proportion, at most one
        // screen. When that caps it, the whole frame shrinks to fit the height (the SVG default,
        // "meet"), so the map is never cut, and the grid carries on at the sides (see BEYOND).
        className="block aspect-[957.32/565.09] max-h-svh w-[max(100%,calc(var(--hero-min-cell)*var(--hero-cells-across)))] shrink-0"
        style={{ "--hero-min-cell": `${minCell}px`, "--hero-cells-across": VIEW.width / 4 } as CSSProperties}
        role="img"
        aria-label="Map of Palestine"
      >
        <defs>
          {(["sea", "land"] as const).map((tone) => (
            <pattern key={tone} id={`${id}-${tone}`} width={PITCH} height={PITCH} patternUnits="userSpaceOnUse">
              <rect width={4} height={4} fill={COLORS[tone]} />
            </pattern>
          ))}
        </defs>
        <path d={SEA} fill={`url(#${id}-sea)`} />
        <path d={LAND} fill={`url(#${id}-land)`} />

        {/* The map animates like a Stitch pattern (same effects, orders and triggers; see globals.css). */}
        <g
          className="stitch"
          data-effect={effect}
          data-trigger={effect ? trigger : undefined}
          data-inview={inView || undefined}
          style={{ "--stitch-duration": `${duration}ms`, "--stitch-cell-duration": `${cellDuration}ms` } as CSSProperties}
        >
          {cells.map(({ r, c, i, o }) => (
            <rect
              key={i}
              x={c * PITCH}
              y={r * PITCH}
              width={4}
              height={4}
              style={{ "--o": o } as CSSProperties}
            />
          ))}
        </g>
      </svg>
    </section>
  );
}
