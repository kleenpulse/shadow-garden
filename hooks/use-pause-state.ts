"use client";

import { useEffect } from "react";
import { useUIStore } from "@/lib/store";

let lastPauseSlug: string | null = null;

export function usePauseState(slug: string): boolean {
  const paused = useUIStore((s) => s.paused);
  const setPaused = useUIStore((s) => s.setPaused);
  useEffect(() => {
    if (lastPauseSlug !== slug) {
      lastPauseSlug = slug;
      setPaused(false);
    }
  }, [slug, setPaused]);
  return paused;
}
