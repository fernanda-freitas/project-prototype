"use client";

import { useState } from "react";
import { Choice, Range, ReplayButton, UnitInput } from "@/components/stitch/controls";
import { effects, orders, triggers } from "@/components/stitch/Stitch";
import { AboutHero, ABOUT_HERO_DEFAULTS } from "./AboutHero";

/**
 * Temporary: the About hero with controls to try the map's animation and the minimum cell
 * size. Once chosen, use <AboutHero /> in app/about/page.tsx with those values (see the code below).
 */
export function AboutHeroPlayground() {
  const [minCell, setMinCell] = useState(ABOUT_HERO_DEFAULTS.minCell);
  const [animation, setAnimation] = useState(ABOUT_HERO_DEFAULTS.animation);
  const [run, setRun] = useState(0);

  const replay = () => setRun((n) => n + 1);
  // Any change restarts the animation so the result is visible immediately.
  const change =
    <K extends keyof typeof animation>(key: K) =>
    (value: (typeof animation)[K]) => {
      setAnimation((a) => ({ ...a, [key]: value }));
      replay();
    };

  const { effect, order, trigger, duration, cellDuration } = animation;
  const code = `<AboutHero minCell={${minCell}} animation={{ effect: "${effect}", order: "${order}", trigger: "${trigger}", duration: ${duration}, cellDuration: ${cellDuration} }} />`;

  return (
    <div>
      <AboutHero key={run} minCell={minCell} animation={animation} />
      <div className="mx-5 mt-6 flex flex-col gap-4 font-mono text-xs">
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <Choice label="effect" value={effect} options={effects} onChange={change("effect")} />
          <Choice label="order" value={order} options={orders} onChange={change("order")} />
          <Choice label="trigger" value={trigger} options={triggers} onChange={change("trigger")} />
          <Range label="duration" unit="ms" value={duration} min={0} max={6000} step={100} onChange={change("duration")} />
          <Range label="cell duration" unit="ms" value={cellDuration} min={50} max={1500} step={25} onChange={change("cellDuration")} />
          <UnitInput label="min cell" unit="px" value={minCell} onChange={setMinCell} />
          <ReplayButton onClick={replay} />
        </div>
        <code className="block overflow-x-auto bg-black/5 p-4">{code}</code>
      </div>
    </div>
  );
}
