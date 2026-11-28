# 0006. Small decisions in hooks

- **Status:** Accepted
- **Date:** 2026-11-28
- **Applies to:** `hooks/use-hero-variant.ts`, `hooks/use-media-query.ts`, `hooks/use-pause-state.ts`, `hooks/use-interaction-sound.ts`, `hooks/use-scramble.ts`, `hooks/use-theme-transition.ts`

Each section is one small choice that is easy to "fix" back into a bug.

## Hero variant: the URL is the store

`useHeroVariant` reads the landing hero variant from the URL through `useSyncExternalStore`. The server and hydration render `HERO_VARIANT_DEFAULT`; the real value arrives in the re-render right after hydration. That is safe because the viewport-gated backdrops only mount once `useMediaQuery` turns true, which is later, so nothing mounts under the wrong variant. An inline script in `app/page.tsx` (`heroVariantInitScript`) stamps the variant on `<html>` before paint on a full load. Inline scripts do not run again on a soft navigation, so the hook's effect stamps it again with `stampHeroVariant`.

## Media queries start false

`useMediaQuery` returns `false` on the server and on the first client render, then syncs on mount and follows changes. The server cannot know the viewport. Callers depend on the false start: the hero variant timing above, and `LandingHero`, which uses two opposite queries (`min-width: 768px` and `max-width: 767.98px`) so that neither layout renders until the browser has answered.

## Pause survives fullscreen, not navigation

`usePauseState` keeps the slug the current pause belongs to in a module-level variable, shared by `LiveWorkspace` and `FullscreenStage`. Moving between a component's workspace and its fullscreen view keeps the pause (same slug). Opening a different component clears it, so every component opens playing.

## Interaction sound is opt-in

`useInteractionSound` hands components `play` and small handler factories that they attach to their own events. Nothing is patched globally. Typing ticks are throttled to one per 45 ms and hover sounds to one per 55 ms, so key repeat, paste bursts and fast pointer sweeps do not fire the sampler in a stream. `hoverProps` binds `onPointerEnter` only.

## Scramble keeps a constant total time

`useScramble` decodes a label from random glyphs, settling characters left to right. The per-character step is derived from `duration` (default 800 ms, with a 200 ms lead-in `base` and a 50 ms re-roll `tick`), so "POWER-USER SYSTEMS" settles in about the same time as "TOP". The first frame is fully scrambled so the popup never flashes the real word. Spaces stay spaces, so a multi-word label keeps its shape. When inactive or under reduced motion it returns the target as is. It shares its motion with the `Wordmark` decode burst, which it was lifted from.

## Theme switch sets the class synchronously

`useThemeTransition` wraps next-themes' `useTheme` with the View Transition reveal (`runThemeTransition`). next-themes sets the `dark` class in an effect, which can run after the View Transition takes its snapshot, so the hook toggles the class on `<html>` itself, synchronously, inside `applyTheme`. When nothing visibly changes or the user prefers reduced motion, it switches without animating and still toggles the class at once, so the swap is not a tick behind. Persistence is next-themes' own `localStorage` only.
