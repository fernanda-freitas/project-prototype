import type { CSSProperties, Ref, SVGProps } from "react";
import { getStitch, type Effect, type Order, type StitchName, type Trigger } from "./core";

/*
 * Grid geometry in viewBox units: cell = 4, gap = 1 (gap is 25% of the cell).
 * Rendered size is driven by the `--stitch-cell` CSS variable (see globals.css).
 */
const CELL = 4;
const PITCH = 5;

export type StitchProps = Omit<SVGProps<SVGSVGElement>, "children" | "ref"> & {
  /** A pattern, or a frieze (repeated side by side; give it `className="w-full"` to span its container). */
  pattern: StitchName;
  /** Accessible label. Omit for purely decorative use (hidden from assistive tech). */
  title?: string;
  /** Enables animation. Without it the pattern is static. */
  effect?: Effect;
  order?: Order;
  trigger?: Trigger;
  /** Total stagger in ms: time between the first and the last stitch starting. */
  duration?: number;
  /** Animation length of each stitch, in ms. */
  cellDuration?: number;
};

/** Pure renderer, usable from server and client components. */
export function StitchSvg({
  pattern,
  title,
  effect,
  order = "radial",
  trigger = "load",
  duration = 1200,
  cellDuration = 400,
  className,
  style,
  ref,
  ...rest
}: StitchProps & { ref?: Ref<SVGSVGElement> }) {
  const { cols, rows, cells } = getStitch(pattern, order);
  const animated = effect !== undefined;

  return (
    <svg
      ref={ref}
      viewBox={`0 0 ${cols * PITCH - 1} ${rows * PITCH - 1}`}
      fill="currentColor"
      className={className ? `stitch ${className}` : "stitch"}
      style={
        {
          "--stitch-cols": cols,
          "--stitch-rows": rows,
          "--stitch-count": cells.length,
          ...(animated && {
            "--stitch-duration": `${duration}ms`,
            "--stitch-cell-duration": `${cellDuration}ms`,
          }),
          ...style,
        } as CSSProperties
      }
      data-pattern={pattern}
      data-effect={effect}
      data-trigger={animated ? trigger : undefined}
      {...(title ? { role: "img", "aria-label": title } : { "aria-hidden": true })}
      {...rest}
    >
      {cells.map(({ r, c, i, d, o }) => (
        <rect
          key={i}
          x={c * PITCH}
          y={r * PITCH}
          width={CELL}
          height={CELL}
          style={{ "--r": r, "--c": c, "--i": i, "--d": d, "--o": o } as CSSProperties}
        />
      ))}
    </svg>
  );
}
