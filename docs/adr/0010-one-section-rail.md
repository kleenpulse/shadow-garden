# 0010. One section rail for the landing page and the catalog

- **Status:** Accepted
- **Date:** 2026-12-23
- **Applies to:** `components/shell/SectionRail.tsx`, `components/landing/LandingRail.tsx`, `app/(shell)/components/_components/catalog-client.tsx`, `lib/scroll-to-anchor.ts`, `components/shell/CookbookBrowser.tsx`, `app/globals.css`

## Context

The landing page has a rail of small ticks at the edge of the window, one for each section. It is a row of dots at rest. The dots grow into lines while the page scrolls, and a click takes you to a section. `/components` needed the same rail.

The old rail lived on Lenis, the smooth scroll library of the landing page. The catalog has no Lenis, and it must not get one. Lenis moves the page with JavaScript in every frame, so one busy frame is a visible stop. The browser's own scrolling keeps moving when the page is busy, and `/components` had a problem with lag before ([ADR 0008](0008-catalog-cards-wake-on-hover.md)).

The two pages also have different room. The catalog is about 27,000 px tall, and its cards are links that end 32 px before the edge of the window.

## Decision

### One rail, two pages

`SectionRail` holds everything both pages share. A page passes the sections with their translated names, a place (`className`) and the length of a line (`--rail-line`). The landing page also passes `glide`, its Lenis scroll.

- The rail listens to normal scroll events. Lenis causes them too, so the rail does not need to know about it.
- `useScrollSpy` finds the current section ([ADR 0003](0003-scroll-spy-reads-positions.md)). The reading line is 120 px. It has to stay below the deepest point where a jump comes to rest: 40 px on the landing page, 56 px in the catalog.
- The rail shows only with a mouse and from `lg`. Its media query says `64rem`, as Tailwind does, and not `1024px`. With a larger font in the browser settings the two differ, and the rail would then lie on the cards. It appears after the first render, so the server HTML has no rail and nothing can mismatch.
- The sides are logical (`end-0`, `inline-start`). In Arabic the sidebar moves to the right and the rail to the left.

### Dots at rest, lines when it matters

- The ticks grow while the page scrolls, while the pointer is anywhere in the strip, and while the keyboard focus is inside. They fold 600 ms after the last of the three ends.
- Only keyboard focus counts. A click on a tick focuses the link too, and the old rail then stayed open until you clicked somewhere else.
- Only the width of a tick changes. When the height changed as well, every tick went flat on its way out.
- The growth takes 550 ms on a soft curve, and it spreads from the current tick in steps of 25 ms. The sharper curve of the rest of the site looks like a jump on a change this small.

### The jump

- On the landing page Lenis glides for 1.4 s, and the lit tick travels with the page.
- In the catalog `scrollToAnchor` closes a long distance at once and stops 0.55 screens before the target. Only the rest is animated. Everything up to 1.4 screens is animated in full.
- Do not animate the whole way. On the cookbook, 7,400 px in the 1.1 s that browsers give a smooth scroll is about 300 px per frame. Nobody can read that, and one slow frame becomes a leap of 1,900 px. The numbers were the same with all other animation on the page switched off, so the distance is the problem.
- The new address goes into the history before the page moves. The browser saves the scroll position of the page you leave at that moment, so the other way round the Back button would return to the wrong place.
- The jump moves the keyboard focus to the section, as a normal link to an anchor does. The next Tab then goes on from there. Without that it went back to the first section.
- The first leap stops on the near side of the target, so the animated part still runs in the direction of travel.
- The browser does the last part itself, so `scroll-margin-top` decides where a section comes to rest. In the catalog it is the same as the `top` of the sticky heading (40 px, and 56 px from `lg`).
- The rail pins the target tick during this jump. Without that, the section before it lights up for half a second.
- The cookbook uses the same function. It settles the reveal of the target card first (`settleMasonryReveal`), because a card that is still rising is measured too low.

### Room in the catalog

- The rail stays inside the 32 px between the cards and the edge. The strip is exactly that wide, so it never takes a hover from a card.
- A line is 18 px there and 28 px on the landing page. That leaves 6 px to the cards.
- It starts below the top bar and sits under it (`z-10`). Otherwise the strip would cover the last button of the bar.
- The assistant's drawer pushes the page aside on wide windows. The rail is fixed to the window, so `globals.css` gives it the same margin.

## Consequences

- Another page can have the rail: give its sections an `id` and a `scroll-mt-*`, and pass them in.
- A change to the page padding or to the height of the top bar needs a look at the rail too.
- The links work without the rail as well. `/components#text-animations` opens the page at that section.
