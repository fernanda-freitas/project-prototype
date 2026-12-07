/*
 * Preloader: the first shape's smallest circle, enlarged, turning while the page loads. Its
 * images are the very ones that sit on that circle, in the same order, so at the end the
 * ring spins faster and shrinks straight onto their places. Pure.
 */
import type { Path } from "./geometry";
import type { Layout } from "./layout";

export type Ring = {
  /** Pool indices of the images on the smallest circle. */
  indices: number[];
  /** The circle's centre, in reference px. */
  cx: number;
  cy: number;
  /** Each image's angle and distance from the centre in the first shape (before any glide). */
  angle: Map<number, number>;
  distance: Map<number, number>;
  /** Radius of the smallest circle, in reference px. */
  radius: number;
  /** 1 if gliding along that circle turns clockwise on screen, -1 if counter-clockwise. */
  direction: 1 | -1;
};

/** The images on the first shape's smallest closed line, which the preloader turns as a ring. */
export function findRing(paths: Path[], first: Layout): Ring | null {
  const closed = paths.filter((p) => p.closed);
  if (!closed.length) return null;
  const inner = closed.reduce((a, b) => (b.length < a.length ? b : a));
  const indices = first.flatMap((rect, i) => (rect?.on?.path === inner ? [i] : []));
  if (!indices.length) return null;

  const cx = inner.points.reduce((sum, p) => sum + p.x, 0) / inner.points.length;
  const cy = inner.points.reduce((sum, p) => sum + p.y, 0) / inner.points.length;
  const [p0, p1] = inner.points;
  const cross = (p0.x - cx) * (p1.y - cy) - (p0.y - cy) * (p1.x - cx);
  return {
    indices,
    cx,
    cy,
    angle: new Map(indices.map((i) => [i, Math.atan2(first[i]!.y - cy, first[i]!.x - cx)])),
    distance: new Map(indices.map((i) => [i, Math.hypot(first[i]!.x - cx, first[i]!.y - cy)])),
    radius: inner.length / (2 * Math.PI),
    direction: cross >= 0 ? 1 : -1,
  };
}

/**
 * Cubic Hermite curve from 0 to `delta` over u ∈ [0, 1], starting at velocity `v0` and
 * ending at `v1` (both per unit of u). With a large delta it speeds up, then settles.
 */
export function hermite(u: number, delta: number, v0: number, v1: number) {
  const u2 = u * u,
    u3 = u2 * u;
  return (u3 - 2 * u2 + u) * v0 + (-2 * u3 + 3 * u2) * delta + (u3 - u2) * v1;
}
