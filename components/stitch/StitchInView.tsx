"use client";

import { useEffect, useRef, useState } from "react";
import { StitchSvg, type StitchProps } from "./StitchSvg";

/** Holds the animation paused until the pattern scrolls into view (plays once). */
export function StitchInView(props: StitchProps) {
  const ref = useRef<SVGSVGElement>(null);
  const [inView, setInView] = useState(false);

  useEffect(() => {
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
  }, []);

  return <StitchSvg {...props} ref={ref} data-inview={inView || undefined} />;
}
