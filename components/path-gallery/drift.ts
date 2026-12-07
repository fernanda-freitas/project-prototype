/*
 * Drift: while a shape rests, its images glide slowly along their lines. Pure.
 */
import { pointAt } from "./geometry";
import type { Rect } from "./layout";

export type Pose = Rect & { alpha?: number };

/** Distance glided after `ms` of rest: starts at rest and eases up to `speed` (px/s) over ~`ease` s. */
export function driftDistance(ms: number, speed: number, ease: number) {
  const s = ms / 1000;
  return speed * (s - ease * (1 - Math.exp(-s / ease)));
}

/**
 * An image moved `d` px along its line. On a closed line it loops; on an open one it fades
 * out over `fade` px at the end and back in at the start, like a conveyor belt.
 */
export function drifted(rect: Rect | null, d: number, fade: number): Pose | null {
  if (!rect?.on || d <= 0) return rect;
  const { path, t } = rect.on;
  const length = path.length;
  const lap = Math.floor((t + d) / length);
  const along = t + d - lap * length;
  let alpha = 1;
  if (!path.closed) {
    // On its first lap an image only fades over what is left of the line, so it never jumps.
    const fadeOut = (length - along) / Math.max(1e-6, lap ? fade : Math.min(fade, length - t));
    const fadeIn = lap ? along / fade : 1;
    alpha = Math.max(0, Math.min(1, fadeOut, fadeIn));
  }
  return { ...rect, ...pointAt(path, along), alpha };
}
