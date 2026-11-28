# 0001. No code comments

- **Status:** Accepted
- **Date:** 2026-11-28
- **Applies to:** `eslint.config.mjs`, `lint/no-comments.mjs`, `eslint-suppressions.json`, `.github/workflows/ci.yml`, all JS and TS files

## Context

The repo had about 17,300 comments in its JS and TS files. Many repeated the code, some described code that has since changed, and the useful ones (why a number was picked, which browser quirk a line works around) were spread over hundreds of files where nobody reviews them when the code moves. Customers never saw them anyway: `lib/registry/strip-comments.ts` already removes comments from every file the catalog serves.

## Decision

- Comments are banned in every JS and TS file. The local ESLint rule `local/no-comments` (`lint/no-comments.mjs`) reports each one.
- The reason for a non-obvious choice goes in an ADR in this folder. Each ADR lists the files it covers under **Applies to**, so `git grep -n "<path>" -- docs/adr` finds the reasons for a file.
- A known hack or bug goes in a GitHub issue with the `tech-debt` label, not in a comment.
- Tool directives are not comments and stay: `eslint-disable … -- reason`, `eslint-enable`, block `eslint rule: …`, `global`, `exported`, `@ts-expect-error`, `@ts-ignore`, `@ts-nocheck`, `@ts-check`, `#__PURE__`, `@__PURE__`, `webpack*` and `turbopack*` magic comments, `/// <reference>`, and shebangs. An `eslint-disable` must carry a `-- reason`.
- Exempt folders: `components/ui/**` (vendored shadcn source; its comments belong upstream) and the vendored agent runtime under `public/agent/runtime/**`, which is outside lint entirely.

### The ratchet

- `eslint-suppressions.json` holds every comment that existed when the rule landed, file by file. ESLint 9 reads it and lets those through, and fails on any new one.
- The same file also holds the 196 lint errors that already existed in tracked code on 2026-11-28 (mostly the React Compiler rules `react-hooks/set-state-in-effect`, `react-hooks/refs` and `react-hooks/immutability`). They were seeded together with `eslint --suppress-all` so CI could start running lint at all. Fixing them is separate work.
- The counts only go down. When an area loses its comments, plain `bun run lint` fails with "suppressions left that do not occur anymore" until `bun run lint:prune` shrinks the file. Never edit the file by hand and never raise a count.
- CI runs `bun run lint` and `bun run test:lint` (the rule's own tests).

### How comments leave

One folder per pull request. Each comment is sorted into one of four kinds: a tautology (the code already says it), stale (it describes code that changed; this needs evidence), an excuse (it lets a hack slide; it becomes an issue), or a decision record (it becomes an ADR). Then it is deleted with a codemod that checks the token stream did not change.

## Consequences

- `lib/registry/strip-comments.ts` and `bun run check:strip` stay. The catalog under `components/registry/` still holds most of the old comments until its areas are done, and the stripper must keep serving bare source.
- A reader who wants the "why" of a file looks in `docs/adr/`, not above the line.
- Build output that is gitignored (`brag-output*/`, `.netlify/`, `.vercel/`, `.impeccable/`) is in `globalIgnores`, so local lint sees the same files as CI and the suppressions file never names a file CI does not have.
