# 0031. Shipped source builds in a new Vite project

- **Status:** Accepted
- **Date:** 2026-12-30
- **Applies to:** every file that a registry entry ships, except landing page templates; `scripts/registry/check-customer.ts`

## Context

A visitor copies a component into a project of their own and runs its build. In a new Vite project that build starts with `tsc`, and its settings are stricter than ours. It has no types of Node. It stops at a name that nobody reads. It knows only the functions of the JavaScript year that it is set to. It wants `import type` for a type, and it refuses TypeScript syntax that is more than types. Next.js brings softer settings and the types of Node, so our own check never saw any of this.

Measured on 2026-12-29 over all 270 shipped files, 23 places in 21 components stopped such a build: nine asked `process.env.NODE_ENV`, eleven were names that nobody reads, two declared a property in a constructor, and one imported a type as a value. Stitch used `toReversed` and `toSorted` and had 25 errors. That was found and repaired before it was merged.

## Decision

**`tsc` plays the customer.** `check:customer` builds every shipped file with settings like those of a new Vite project. `bun run check` runs it, and CI has a step of its own for it. Six probes are built with it, one for each kind of fault. The check fails when a probe is no longer found. Without them, a package that brings the types of Node along would make the check blind, and nobody would notice.

**The settings are a little older than today's template, on purpose.** The script asks for ES2022 and runs with the TypeScript of this repo (5.9). The template of create-vite 9.4.2 has ES2023 and TypeScript 7.1. With the older year, a project that somebody made a while ago is covered too. On 2026-12-30 the same files were also built with TypeScript 7.1.2 and the settings of that template, without an error.

**A wrong color is reported in every environment.** Eight heroes asked `process.env.NODE_ENV` to warn about a color they cannot read only while somebody develops. Now one line in the console names the component, the value and the color that is used instead, on a live site too. It is printed each time the colors are read: at the mount, and again when a value that is read together with them changes. A site that animates such a value with a wrong color prints it often. That is accepted, because the color is wrong there and the line says how to repair it.

**Border Glow plays its sweep once per session, also while somebody develops,** when `sessionKey` is set. Before, development ignored the key. Leave the key out to see the sweep on every load.

**Landing page templates are left out.** They are whole pages for a Next.js project, and three of their files use `NodeJS.Timeout`.

## What was tried first

A rule in `check:registry` with a list of the names that only Node knows. It took a file of its own, it knew only the names on its list, and it would have found nine of the 23 places.

## Consequences

- ES2022 is the newest a shipped file may use: `[...list].reverse()` and `[...list].sort()`, not `toReversed` and `toSorted`.
- A component that really has to know the environment takes it as a prop.
- A timer has the type `ReturnType<typeof setTimeout>`.
- The settings are written out in the script. A new version of Vite with other settings changes nothing here until somebody changes the script.
