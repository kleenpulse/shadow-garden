# 0063. A piece that brings words is a hero

- **Status:** Accepted
- **Date:** 2027-01-01
- **Applies to:** `lib/registry/categories/backgrounds.ts`, `lib/registry/categories/hero-templates.ts`, `scripts/registry/rules.ts`, `scripts/registry/context.ts`, every entry in Backgrounds and Hero Templates

## Context

Every category was to get new pieces. So the plan gave each one two places before anything was designed, and the designs of Dapple and Intaglio said "Backgrounds" in their first lines. Both became something else on the way. They keep one side free for words, and their demos showed a headline, a line of text and something to press. They were built, judged and reviewed as backgrounds, and nobody asked again at the end whether that was still true.

The owner saw it in the sidebar. A count over the catalog said the same: of 40 backgrounds, only these two had a heading in their demo.

## Decision

**The finished piece decides its category, not the plan.** A background runs behind anything and has no place of its own for words, so its demo shows it alone. A hero is the opening of a page. It keeps a place for a headline, and its demo shows one.

**Dapple and Intaglio are heroes.**

**A rule watches the first half.** `background-stands-alone` in `check:registry` stops when the source or the demo of a background has an `h1` or `h2`.

## Consequences

- The rule reads the tags of the files that belong to the entry. It does not see a heading that another component brings in, a `role="heading"`, or a headline made of a `p`. And it says nothing about the other categories. Whoever reviews a new piece still has to ask whether its category fits.
- There is no list of exceptions. A background can always be shown alone.
- The two came with their words in the demo only. Now they take `title`, `subtitle`, `ctaLabel`, `ctaHref` and `onCtaClick` like the other heroes, and what the button does belongs to the scene.
- The addresses stay, because `/components/<slug>` does not name the category.
- No card changes its shape. Each of the two takes 6 cells, so both sections still end on a multiple of 12 ([ADR 0009](0009-catalog-cards-come-in-four-shapes.md)).
