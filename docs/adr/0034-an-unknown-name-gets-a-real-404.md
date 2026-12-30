# 0034. An unknown name gets a real 404

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** `app/(shell)/components/[slug]/page.tsx`, `app/(fullscreen)/components/[slug]/full/page.tsx`, `app/(shell)/collections/[slug]/page.tsx`, `app/templates/[slug]/page.tsx`, `scripts/check-static-pages.ts`

## Context

An address with a name that does not exist, such as `/components/no-such-thing`, answered 500 on Netlify. `/no-such-page` answered 404, and so did the dev server, so nobody saw it.

Every name that exists is built ahead of time. For any other name Next.js starts with a shell that does not know the name yet and fills it in afterwards. It does so because partial prefetching is on. On these pages everything depends on the name, so the shell is an empty file.

- **On Netlify** the shell is missing. The runtime there stores it only when `fallback` in `.next/prerender-manifest.json` is a path, and ours is `null`. So the server renders the shell on request. `instant = true` in `app/layout.tsx` forbids an empty shell, the render stops with `NEXT_STATIC_GEN_BAILOUT`, and the answer is 500.
- **Under `next start`** the shell is there. The first request for a name gets it with a status of 200, and the page calls `notFound()` when the status has left. Later requests for the same name get a 404. So a local test hides the fault. To see what Netlify does, delete the `[slug].*` files and `full.*` under `[slug]` in `.next/server/app` before the first `next start`.

## Decision

**The server looks the name up before it answers.** The four pages export `unstable_paramMatching = { slug: "blocking" }`. An unknown name gets no shell, the page runs to its end, and `notFound()` sets the status in time. `generateMetadata` calls `notFound()` too, so the tab says "Not Found".

**`check:static` keeps it so.** It runs after the build in CI. It takes every page with a name in its address from `.next/app-path-routes-manifest.json` and fails when the build record does not mark it with `isExplicitlyBlocking`. The setting is unstable, so a later Next.js may rename it. An unknown export is ignored in silence, and without the check the 500 would come back unseen.

## Considered

`"not-found"` in place of `"blocking"`: the router turns an unknown name away and sends the prebuilt 404 page. We built it and measured it. The browser can then no longer work out the route of a link from the links it knows, so it asks the server about every link that comes into view. `/components` made 26 such requests after it had loaded, in place of 11, and 45 after a scroll, in place of 13. Every visitor would pay for the few who come to a wrong address.

## Consequences

- Nothing changes for a name that exists: the same files, the same requests.
- The 404 page of an unknown name is drawn in the browser. Its HTML holds no words, as with every `notFound()` that runs on request. The status and `noindex` are in the first answer.
- The answer is stored for each name, so a second request for the same wrong address does not render again.
- `next start` stores these answers as files, and the disk of Windows and macOS does not tell `Tidal` from `tidal`. There a request for `/components/Tidal` puts its 404 in the place of the page for `tidal`, until the next build. The two were mixed up before this change as well. Netlify tells them apart.
- A new page with a name in its address needs the export as well, and `check:static` asks for it. The files for agents under `/api/agent/` and `/r/` are route handlers. They answer 404 without it.
