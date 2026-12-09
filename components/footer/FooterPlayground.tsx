"use client";

import { usePathname } from "next/navigation";
import { useState } from "react";
import { Choice, Range, ReplayButton } from "@/components/stitch/controls";
import { effects, orders, triggers } from "@/components/stitch/Stitch";
import { friezes, type FriezeName } from "@/components/stitch/patterns";
import { Footer, FOOTER_DEFAULTS } from "./Footer";

const friezeNames = Object.keys(friezes) as FriezeName[];

/**
 * Temporary: the real footer with controls to try its friezes and their animation. Once one is
 * chosen, put <Footer /> back in app/layout.tsx with those values (the code below gives them).
 */
export function FooterPlayground() {
  const [pattern, setPattern] = useState(FOOTER_DEFAULTS.pattern);
  const [animation, setAnimation] = useState(FOOTER_DEFAULTS.animation);
  const [run, setRun] = useState(0);
  // The footer lives in the layout, which stays put when the page changes: keyed by the page,
  // it starts over on each one, so an in-view animation plays again (the controls stay).
  const pathname = usePathname();

  const replay = () => setRun((n) => n + 1);
  // Any change restarts the animation so the result is visible immediately.
  const change = <K extends keyof typeof animation>(key: K) => (value: (typeof animation)[K]) => {
    setAnimation((a) => ({ ...a, [key]: value }));
    replay();
  };

  const { effect, order, trigger, duration, cellDuration } = animation;
  const code = `<Footer pattern="${pattern}" animation={{ effect: "${effect}", order: "${order}", trigger: "${trigger}", duration: ${duration}, cellDuration: ${cellDuration} }} />`;

  return (
    <div>
      <div className="mx-5 mt-10 flex flex-col gap-4 border-t border-black/15 pt-6 font-mono text-xs">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <Choice
            label="footer pattern"
            value={pattern}
            options={friezeNames}
            onChange={(p) => {
              setPattern(p);
              replay();
            }}
          />
          <Choice label="effect" value={effect} options={effects} onChange={change("effect")} />
          <Choice label="order" value={order} options={orders} onChange={change("order")} />
          <Choice label="trigger" value={trigger} options={triggers} onChange={change("trigger")} />
          <Range label="duration" unit="ms" value={duration} min={0} max={4000} step={50} onChange={change("duration")} />
          <Range label="cell duration" unit="ms" value={cellDuration} min={50} max={1500} step={25} onChange={change("cellDuration")} />
          <ReplayButton onClick={replay} />
        </div>
        <code className="block overflow-x-auto bg-black/5 p-4">{code}</code>
      </div>
      <Footer key={`${pathname}:${run}`} pattern={pattern} animation={animation} />
    </div>
  );
}
