# 0005. Live visitor count over one presence channel

- **Status:** Accepted
- **Date:** 2026-11-28
- **Applies to:** `hooks/use-online-count.ts`, `components/providers/presence-beacon.tsx`, `admin_shadow-garden/hooks/use-presence.ts`

## Context

The admin console shows how many people are on the site right now. That needs a live count with no database writes per visitor.

## Decision

- Every visitor joins one Supabase Realtime presence room, `presence:lobby`, from the root layout (`PresenceBeacon`). Presence lives in memory on the Realtime servers and is cleaned up on disconnect, so no table sits behind it.
- Members are keyed by a per-browser id kept in `localStorage` under `sg_anon_id`. The server's `sg_vid` cookie cannot be used: it is `httpOnly` (set in `app/api/feedback/route.ts`), so JS cannot read it. Because the id is shared across tabs, several tabs of one visitor count once.
- Each member tracks the payload `{ kind }`. The admin console (`admin_shadow-garden`, `hooks/use-presence.ts`) watches the same channel and reads `kind` from each member's first meta. Changing the payload shape breaks the admin count.
- `ready` is false until the first presence sync, because before that the number is unknown, not zero. When Supabase is not configured the hook reports `ready: true` with nothing to wait for.
- Presence sends the full channel state to every subscriber on each change, so every join or leave costs one message per visitor. That is fine at a showcase's tens of visitors at once. Throttle or sample only if it ever reaches thousands.

## Consequences

- Since the sign-in stack was removed on 2026-11-14 nothing in the app can sign in, so `kind` is always `"anon"` in practice. The `"auth"` kind, the `onAuthStateChange` listener in `PresenceBeacon` and the re-track effect in `useOnlineCount` are kept only because the admin console still splits members from guests.
- `components/landing/PresenceDeck.tsx` still calls the hook but is mounted nowhere.
