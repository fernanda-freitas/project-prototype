"use client";

/* Controls shared by the playgrounds (components/stitch, components/footer). Dev tools only. */
import { useState, type ReactNode } from "react";

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="uppercase tracking-wider opacity-60">{label}</span>
      {children}
    </label>
  );
}

export function Choice<T extends string>({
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
export function UnitInput({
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

export function Range({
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

export function ReplayButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="h-8 border border-current px-4 uppercase tracking-wider hover:bg-black hover:text-white"
    >
      Replay
    </button>
  );
}
