"use client";

import { useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import type { PreviewProps } from "@/lib/registry/types";
import PrismSweep from "./prism-sweep";

const PAGE_SIZE = 5;
const REST_MS = 900;

const DISPATCHES = [
  { code: "A-07", from: "Alpha", line: "Cult cell traced to the old cathedral crypt", tag: "Review" },
  { code: "B-12", from: "Beta", line: "Chronicle of the Midgar raid filed for the archive", tag: "Filed" },
  { code: "G-03", from: "Gamma", line: "Mitsugoshi ledger closed three days early", tag: "Clear" },
  { code: "D-21", from: "Delta", line: "Forest perimeter swept, no survivors to report", tag: "Clear" },
  { code: "E-09", from: "Epsilon", line: "Recital venue fitted with listening slime", tag: "Review" },
  { code: "Z-14", from: "Zeta", line: "Knight Order rotation copied before dawn", tag: "Review" },
  { code: "H-02", from: "Eta", line: "Artifact resonance measured at the third seal", tag: "Hold" },
  { code: "A-08", from: "Alpha", line: "Round Table seat confirmed in the capital", tag: "Clear" },
  { code: "B-13", from: "Beta", line: "Second volume of the legend drafted", tag: "Filed" },
  { code: "G-04", from: "Gamma", line: "New chocolate line outsold the fair", tag: "Clear" },
  { code: "D-22", from: "Delta", line: "Hunt grounds widened past the northern ridge", tag: "Hold" },
  { code: "E-10", from: "Epsilon", line: "Slime suit tuned for the gala entrance", tag: "Review" },
  { code: "Z-15", from: "Zeta", line: "Sanctuary gate pattern mapped end to end", tag: "Review" },
  { code: "H-03", from: "Eta", line: "Seal fragment stabilised under glass", tag: "Hold" },
  { code: "A-09", from: "Alpha", line: "Eminence sighting rumours left uncorrected", tag: "Clear" },
];

const PAGES = Math.ceil(DISPATCHES.length / PAGE_SIZE);

export default function PrismSweepPreview({ values, reducedMotion, paused }: PreviewProps) {
  const [page, setPage] = useState(0);
  const [trigger, setTrigger] = useState(0);

  const turn = () => {
    setPage((p) => (p + 1) % PAGES);
    setTrigger((t) => t + 1);
  };

  const duration = values.duration as number;

  useEffect(() => {
    if (paused || reducedMotion) return;
    const id = setInterval(() => {
      setPage((p) => (p + 1) % PAGES);
      setTrigger((t) => t + 1);
    }, duration + REST_MS);
    return () => clearInterval(id);
  }, [paused, reducedMotion, duration]);

  const rows = DISPATCHES.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE);

  return (
    <div className="@container relative flex h-full min-h-80 w-full items-center justify-center p-8 on-card:p-3">
      <section className="w-full max-w-2xl rounded-2xl bg-panel p-5 @xl:w-2/3">
        <header className="mb-4 flex items-center justify-between gap-3">
          <div>
            <p data-page-only className="font-display text-[10px] tracking-[0.32em] text-accent uppercase">
              Shadow Garden
            </p>
            <h3 className="mt-1 font-title text-lg font-medium text-ink">Dispatches</h3>
          </div>
          <button
            type="button"
            onClick={turn}
            className="inline-flex items-center gap-1.5 rounded-full bg-raised/40 px-3 py-1.5 font-display text-[10px] tracking-[0.2em] text-ink-dim uppercase transition-colors hover:text-ink"
          >
            <RefreshCw className="size-3" aria-hidden />
            Refresh
          </button>
        </header>
        <PrismSweep
          trigger={trigger}
          duration={duration}
          intensity={values.intensity as number}
          tilt={values.tilt as number}
          frost={values.frost as number}
          warpFilter={values.warpFilter as boolean}
          warpStrength={values.warpStrength as number}
          warpRipple={values.warpRipple as number}
          paused={paused}
          reducedMotion={reducedMotion}
          className="relative"
        >
          <ul className="space-y-2">
            {rows.map((row) => (
              <li key={row.code} className="flex items-center gap-3 rounded-xl bg-raised/30 px-3 py-2.5">
                <span className="font-display text-[10px] tracking-[0.18em] text-ink-mute uppercase">
                  {row.code}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm text-ink">{row.line}</p>
                  <p className="font-display text-[10px] tracking-[0.18em] text-ink-dim uppercase">
                    {row.from}
                  </p>
                </div>
                <span className="rounded-full bg-accent/15 px-2 py-0.5 font-display text-[10px] tracking-[0.16em] text-accent uppercase">
                  {row.tag}
                </span>
              </li>
            ))}
          </ul>
        </PrismSweep>
        <p data-page-only className="mt-3 font-display text-[10px] tracking-[0.2em] text-ink-mute uppercase">
          Page {page + 1} of {PAGES}
        </p>
      </section>
    </div>
  );
}
