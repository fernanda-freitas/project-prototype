import { StitchInView } from "./StitchInView";
import { StitchSvg, type StitchProps } from "./StitchSvg";

export type { StitchProps } from "./StitchSvg";
export { orders, effects, triggers, type Order, type Effect, type Trigger, type StitchName } from "./core";

/**
 * Embroidery pattern. Static by default; pass `effect` to animate.
 * Only `trigger="in-view"` ships client JS (an IntersectionObserver); everything else is CSS.
 */
export function Stitch(props: StitchProps) {
  if (props.effect && props.trigger === "in-view") return <StitchInView {...props} />;
  return <StitchSvg {...props} />;
}
