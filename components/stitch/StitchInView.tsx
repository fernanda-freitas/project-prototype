"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { StitchSvg, type StitchProps } from "./StitchSvg";

/** Holds the animation paused until the pattern scrolls into view (plays once). */
export function StitchInView(props: StitchProps) {
  const ref = useRef<SVGSVGElement>(null);
  const inView = useInView(ref);
  return <StitchSvg {...props} ref={ref} data-inview={inView || undefined} />;
}

/** True once 30% of the element has been on screen (it stays true). */
export function useInView(ref: RefObject<Element | null>, enabled = true) {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setInView(true);
          io.disconnect();
        }
      },
      { threshold: 0.3 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ref, enabled]);

  return inView;
}
