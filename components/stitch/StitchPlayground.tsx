"use client";

import { useState, type CSSProperties, type ReactNode } from "react";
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
        <button
          type="button"
          onClick={replay}
          className="h-8 border border-current px-4 uppercase tracking-wider hover:bg-black hover:text-white"
        >
          Replay
        </button>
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="uppercase tracking-wider opacity-60">{label}</span>
      {children}
    </label>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
}) {
  return (
    <Field label={label}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="h-8 border border-current bg-transparent px-2"
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </Field>
  );
}

/** Free text input with a fixed unit suffix; only valid positive numbers are applied. */
function UnitInput({
  label,
  unit,
  value,
  onChange,
}: {
  label: string;
  unit: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));

  return (
    <Field label={label}>
      <span className="flex h-8 w-24 items-center border border-current px-2">
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            const n = Number(e.target.value.replace(",", "."));
            if (e.target.value.trim() !== "" && Number.isFinite(n) && n > 0) onChange(n);
          }}
          onBlur={() => setText(String(value))}
          className="w-full min-w-0 bg-transparent outline-none"
        />
        <span className="opacity-60">{unit}</span>
      </span>
    </Field>
  );
}

function Range({
  label,
  unit,
  value,
  onChange,
  ...input
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}) {
  return (
    <Field label={`${label} · ${value}${unit}`}>
      <input
        type="range"
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-8 w-36 accent-black"
        {...input}
      />
    </Field>
  );
}
