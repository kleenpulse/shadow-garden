"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { SpotlightShell } from "@/components/registry/spotlight-shell/spotlight-shell";
import DirectionalText from "@/components/shell/DirectionalText";
import PreviewBoundary from "@/components/shell/PreviewBoundary";
import type { LandingEntry } from "@/components/landing/data";

// γ — Micro-interactions. One SpotlightShell card per specimen; the cards ARE
// the demo — tilt, glow, and shimmer respond to the cursor (self-gated under
// reduced motion by the component itself).
export default function GammaExhibit({
  items,
  accentColor,
}: {
  items: LandingEntry[];
  accentColor: string;
}) {
  const t = useTranslations("pages.landing");
  return (
    // `exhibit-cards`: globals.css thins the cards' panel in the scroll hero
    // variants so the traveling cube reads through them.
    <div className="exhibit-cards grid gap-4 sm:grid-cols-2">
      {items.map((item) => (
        <PreviewBoundary
          key={item.slug}
          slug={item.slug}
          label={item.name}
          variant="inline"
        >
          <SpotlightShell accentColor={accentColor}>
            <Link
              href={`/components/${item.slug}`}
              className="flex h-full flex-col gap-3 p-6 focus-visible:outline-none"
            >
              <span className="font-display text-sm uppercase tracking-[0.18em] text-ink">
                {item.name}
              </span>
              <DirectionalText className="font-sans text-xs leading-relaxed text-ink-dim rtl:text-right">
                {item.description}
              </DirectionalText>
              <span
                aria-hidden
                className="mt-auto font-display text-[10px] uppercase tracking-[0.22em] text-accent"
              >
                {t("inspect")}
              </span>
            </Link>
          </SpotlightShell>
        </PreviewBoundary>
      ))}
    </div>
  );
}
