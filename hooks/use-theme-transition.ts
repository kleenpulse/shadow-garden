"use client";

import { useCallback } from "react";
import { useTheme } from "next-themes";

import { runThemeTransition, type TransitionVariant } from "@/lib/theme-transition";

interface UseThemeTransitionOptions {
  variant?: TransitionVariant;
  duration?: number;
}

export function useThemeTransition({
  variant = "circle",
  duration = 400,
}: UseThemeTransitionOptions = {}) {
  const { theme, setTheme, resolvedTheme } = useTheme();

  const pickTheme = useCallback(
    (themeOption: string, triggerEl?: HTMLElement | null) => {
      const effectiveTarget =
        themeOption === "system"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
            ? "dark"
            : "light"
          : themeOption;

      const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      if (prefersReduced || resolvedTheme === effectiveTarget) {
        setTheme(themeOption);
        document.documentElement.classList.toggle("dark", effectiveTarget === "dark");
        return;
      }

      runThemeTransition({
        triggerEl,
        variant,
        duration,
        applyTheme: () => {
          setTheme(themeOption);
          document.documentElement.classList.toggle("dark", effectiveTarget === "dark");
        },
      });
    },
    [setTheme, resolvedTheme, variant, duration],
  );

  return { theme, resolvedTheme, pickTheme };
}
