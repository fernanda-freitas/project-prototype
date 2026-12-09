"use client";

import { useState, type CSSProperties } from "react";
import { Choice, Range, ReplayButton, UnitInput } from "./controls";
import { Stitch, effects, orders, triggers, type Effect, type Order, type Trigger } from "./Stitch";
import { patterns, type PatternName } from "./patterns";

const names = Object.keys(patterns) as PatternName[];

/** Dev tool: combine order × effect × trigger × timing and compare across all patterns. */
export function StitchPlayground() {
  const [effect, setEffect] = useState<Effect>("pop");
  const [order, setOrder] = useState<Order>("radial");
  const [trigger, setTrigger] = useState<Trigger>("load");
  const [duration, setDuration] = useState(500);
  const [cellDuration, setCellDuration] = useState(400);
  const [cell, setCell] = useState(8);
  const [run, setRun] = useState(0);

  const replay = () => setRun((n) => n + 1);
  // Any change restarts the animation so the result is visible immediately.
  const set =
    <T,>(fn: (v: T) => void) =>
      (v: T) => {
        fn(v);
        replay();
      };

  const code = `<Stitch pattern="…" effect="${effect}" order="${order}" trigger="${trigger}" duration={${duration}} cellDuration={${cellDuration}} />`;

  return (
    <div className="flex w-full flex-col gap-10 font-mono text-xs">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-4 border-b border-black/15 pb-6">
        <Choice label="effect" value={effect} options={effects} onChange={set(setEffect)} />
        <Choice label="order" value={order} options={orders} onChange={set(setOrder)} />
        <Choice label="trigger" value={trigger} options={triggers} onChange={set(setTrigger)} />
        <Range label="duration" unit="ms" value={duration} min={0} max={4000} step={50} onChange={set(setDuration)} />
        <Range label="cell duration" unit="ms" value={cellDuration} min={50} max={1500} step={25} onChange={set(setCellDuration)} />
        <UnitInput label="cell size" unit="px" value={cell} onChange={setCell} />
        <ReplayButton onClick={replay} />
      </div>

      <section
        className="flex flex-wrap items-center justify-center gap-12"
        style={{ "--stitch-cell": `${cell}px` } as CSSProperties}
      >
        {names.map((name) => (
          <figure key={name} className="flex flex-col items-center gap-y-3">
            <Stitch
              key={run}
              pattern={name}
              title={name}
              effect={effect}
              order={order}
              trigger={trigger}
              duration={duration}
              cellDuration={cellDuration}
            />
            <figcaption>{name}</figcaption>
          </figure>
        ))}
      </section>

      <code className="block overflow-x-auto bg-black/5 p-4">{code}</code>
    </div>
  );
}
