import { Stitch, type StitchProps } from "@/components/stitch/Stitch";
import { friezes, type FriezeName } from "@/components/stitch/patterns";
import type { CSSProperties } from "react";

type Animation = Pick<StitchProps, "effect" | "order" | "trigger" | "duration" | "cellDuration">;

export const FOOTER_DEFAULTS: { pattern: FriezeName; animation: Required<Animation> } = {
  pattern: "diamonds",
  animation: { effect: "pop", order: "tile", trigger: "in-view", duration: 400, cellDuration: 225 },
};

type Props = {
  /** Which of the footer's three friezes to show. */
  pattern?: FriezeName;
  /** How the frieze animates (see components/stitch). */
  animation?: Animation;
};

// The tallest frieze's height for its width (as drawn: 5 units a cell, less the last gap).
// Every frieze gets that much room, centred in it, so switching one never moves what's below.
const friezeRoom = Math.max(
  ...Object.values(friezes).map(({ motif, repeat }) => (motif.length * 5 - 1) / (motif[0].length * repeat * 5 - 1)),
);

// Prototype: links lead nowhere, the form sends nothing.
const noop = "#";

/** Site footer (Figma "Footer v3"). Sizes are the design's at 1440px; the name and the frieze scale with the width. */
export function Footer({
  pattern = FOOTER_DEFAULTS.pattern,
  animation = FOOTER_DEFAULTS.animation,
}: Props) {
  return (
    <footer className="p-5 font-(family-name:--font-mona) font-medium text-black">
      <div className="@container flex flex-col rounded-[2px] bg-[#896a47] px-5 pt-7.5 pb-6.5">
        <p className="[text-box:trim-both_cap_alphabetic] text-[34px] leading-none tracking-[-0.02em]">
          Palestinian
          <br />
          Community
          <br />
          Archive
        </p>

        <p className="[text-box:trim-both_cap_alphabetic] mt-9.5 text-[17.6cqw] leading-none whitespace-nowrap uppercase">Khazaaen</p>

        <div className="mt-10 flex items-center" style={{ aspectRatio: 1 / friezeRoom } as CSSProperties}>
          <Stitch pattern={pattern} title={`${pattern} pattern`} className="w-full" {...animation} />
        </div>

        <div className="mt-8.5 grid gap-5 md:grid-cols-2">
          <label className="flex h-16 items-center justify-between gap-4 rounded-[2px] border border-[#bbb] bg-white pr-1.5 pl-2.5">
            <span className="sr-only">E-mail</span>
            <input
              type="email"
              placeholder="Insert your e-mail and get the latest news"
              className="min-w-0 flex-1 bg-transparent text-base leading-[1.2] font-semibold uppercase outline-none placeholder:text-black"
            />
            <button type="button" aria-label="Subscribe" className="text-[44px] leading-none font-light">
              →
            </button>
          </label>

          <a
            href={noop}
            className="flex h-16 items-center justify-between gap-4 rounded-[2px] border border-black bg-black pr-1.5 pl-2.5 text-white"
          >
            <span className="text-base leading-[1.2] font-semibold uppercase">
              Donate $50, $100, $200 or any other amount
            </span>
            <span aria-hidden className="text-[44px] leading-none font-light">
              →
            </span>
          </a>
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-base leading-[1.2]">
          <p className="[text-box:trim-both_cap_alphabetic]">© 2026 Khazaaen. All copyrights reserved.</p>
          <nav className="flex gap-5.25">
            <a href={noop} className="[text-box:trim-both_cap_alphabetic]">
              Privacy Policy
            </a>
            <a href={noop} className="[text-box:trim-both_cap_alphabetic]">
              Terms of Use
            </a>
          </nav>
        </div>
      </div>
    </footer>
  );
}
