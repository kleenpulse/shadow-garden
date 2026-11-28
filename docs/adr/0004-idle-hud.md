# 0004. Fullscreen chrome hides when idle

- **Status:** Accepted
- **Date:** 2026-11-28
- **Applies to:** `hooks/use-idle-hud.ts`, `components/shell/FullscreenStage.tsx`

## Context

The fullscreen view shows a component edge to edge. Its controls act like a video player's: they show on any input and fade after a quiet spell. Hiding them at the wrong moment is worse than never hiding them: under a hovering pointer, or while someone tabs through them with the keyboard.

## Decision

- Idle time is `IDLE_FINE_MS = 2600` for a mouse and `IDLE_COARSE_MS = 4000` for touch (`(pointer: coarse)`). Touch gets longer because there is no hover to keep the chrome alive, and every reveal costs a tap that also lands on the preview.
- The chrome never hides while `pinned` (the controls panel is open), while the pointer rests on one of the `regions`, or while keyboard focus sits inside one. When the timer fires and one of those holds, it waits another full window instead of hiding.
- **Focus pins only under the keyboard.** A mouse click leaves focus on the button it hit, and Chrome turns `:focus-visible` back on at the next key press (Escape included), so neither signal alone says whether the user is still tabbing. A ref records which input last drove the page: a key press sets it, any other input except `focusin` clears it. It is a ref, not a local in the effect, because the effect re-runs when `pinned` flips and must remember which input closed the panel.
- Listeners use the capture phase, so a preview that stops propagation still counts as activity.
- Hidden is visual only (opacity and `pointer-events`). The caller keeps the nodes in the tree and focusable, so a `focusin` can bring them back.

## Consequences

- A caller that unmounts the chrome while hidden breaks keyboard access; keep it mounted.
