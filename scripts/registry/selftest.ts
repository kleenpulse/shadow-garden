/**
 * Proves the rules detect. `bun run check:registry` passing tells you the repo is
 * clean; it does not tell you the rules can fail. This feeds checkRegistry a
 * synthetic context with one deliberate breakage per rule and asserts each one
 * fires — and that a clean context stays silent.
 *
 *   bun run check:registry:selftest
 *
 * No test runner needed: exit code is the assertion. This is what the injected
 * CheckContext buys — the rules never touch disk, so a fake registry is enough.
 */
import type { ComponentEntry } from "../../lib/registry/types";
import type { Collection } from "../../lib/collections";
import type { Shape } from "../../lib/card-shape";
import { checkRegistry, type CheckContext } from "./check";
import { RULES } from "./rules";
import { opensWebGL } from "./webgl-use";
import { youngClasses } from "./class-age";
import { edgeFaults } from "./edge-order";
import { TEMPLATE_TOKENS } from "../../lib/registry/template-tokens";
import { cardSize, DENSITY } from "../posters/frame";

function entry(over: Partial<ComponentEntry> = {}): ComponentEntry {
  return {
    slug: "ok-entry",
    name: "OkEntry",
    category: "Backgrounds",
    description: "fine",
    props: [],
    variants: [
      {
        lang: "ts",
        style: "tailwind",
        file: "components/registry/ok-entry/ok-entry.tsx",
      },
    ],
    ...over,
  };
}

/**
 * A landing-page template that passes every rule. The template rules are all
 * about the ways an entry stops being one file with one effect, so the baseline
 * has to be a real one: page.tsx first, the shared tokens verbatim, and the
 * Landing Pages category.
 */
function template(over: Partial<ComponentEntry> = {}): ComponentEntry {
  return entry({
    slug: "ok-template",
    name: "OkTemplate",
    category: "Landing Pages",
    kind: "template",
    pausable: true,
    props: TEMPLATE_TOKENS,
    variants: [
      {
        lang: "ts",
        style: "tailwind",
        file: "components/registry/ok-template/page.tsx",
      },
    ],
    ...over,
  });
}

/**
 * A collection that passes every collection rule against the entries below.
 * The intro is padded to clear the 40-word floor — the rules count words, not
 * meaning, so filler is the honest way to say "this axis is not what's broken".
 */
const PADDING = Array.from({ length: 45 }, (_, i) => `word${i}`).join(" ");

function collection(over: Partial<Collection> = {}): Collection {
  return {
    slug: "ok-collection",
    title: "Ok Collection",
    intro: PADDING,
    filter: { kind: "category", category: "Backgrounds" },
    ...over,
  };
}

/** Enough distinct entries for a collection to clear COLLECTION_FLOOR. */
function fiveEntries(over: Partial<ComponentEntry> = {}): ComponentEntry[] {
  return Array.from({ length: 5 }, (_, i) =>
    entry({ slug: `ok-entry-${i}`, ...over }),
  );
}

/** A preview that reads exactly the props the entry declares. */
function readsAll(registry: ComponentEntry[]) {
  return (slug: string) => ({
    registered: true,
    found: true,
    keys: new Set(
      registry.find((e) => e.slug === slug)?.props.map((p) => p.name) ?? [],
    ),
    dynamicAccess: false,
    usesPaused: registry.find((e) => e.slug === slug)?.pausable === true,
  });
}

const squareStill = {
  width: cardSize("square").width * DENSITY,
  height: cardSize("square").height * DENSITY,
};

function context(registry: ComponentEntry[], over: Partial<CheckContext> = {}): CheckContext {
  return {
    registry,
    // Empty by default: the real manifest resolved against a one-entry synthetic
    // registry would fail every floor check, so each collection case supplies its
    // own. An empty manifest is trivially clean, which is what the clean-entry
    // assertion at the bottom needs.
    collections: [],
    dirs: new Set(registry.map((e) => e.slug)),
    fileExists: () => true,
    packageDeps: new Set(["ogl"]),
    previewKeys: new Set(registry.map((e) => e.slug)),
    previewReads: readsAll(registry),
    sourceDefaults: () => new Map(),
    loopUsage: () => ({ rafCalls: 0, resizeObservers: 0, usesHost: false, nullishHalts: 0 }),
    awakeLoops: () => 0,
    fingerLocks: () => 0,
    headings: () => 0,
    opensWebGL: () => false,
    youngClasses: () => [],
    edgeFaults: () => [],
    filterRegions: () => ({ displacementFilters: 0, unpinned: [] }),
    // null = not a template. Every template case below supplies its own.
    templateAudit: () => null,
    // Seeded with the framework packages on purpose: the clean-entry assertion
    // below then doubles as the proof that FRAMEWORK_PROVIDED still exempts
    // them. If someone ever makes the rule demand `react` in dependencies, this
    // fires as a false positive rather than passing quietly.
    entryImports: () => ({
      packages: new Set(["react", "react-dom"]),
      files: new Set<string>(),
      via: new Map<string, string>(),
      unresolved: [],
    }),
    promptOverlays: new Set<string>(),
    cardStills: new Map(
      registry
        .filter((e) => e.kind !== "template")
        .map((e) => [e.slug, squareStill]),
    ),
    cardShapes: {},
    stageRows: [],
    cardLive: {},
    ...over,
  };
}

const cases: Array<{ rule: string; ctx: CheckContext }> = [
  {
    rule: "slug-unique",
    ctx: context([entry(), entry()]),
  },
  {
    rule: "slug-matches-dir",
    ctx: context([entry()], { dirs: new Set<string>() }),
  },
  {
    rule: "variant-file-exists",
    ctx: context([entry()], { fileExists: () => false }),
  },
  {
    rule: "variant-file-root",
    ctx: context([
      entry({
        variants: [
          { lang: "ts", style: "tailwind", file: "lib/elsewhere/Thing.tsx" },
        ],
      }),
    ]),
  },
  {
    rule: "variant-file-kebab",
    ctx: context([
      entry({
        variants: [
          { lang: "ts", style: "tailwind", file: "components/registry/thing/Thing.tsx" },
        ],
      }),
    ]),
  },
  {
    rule: "prop-names-unique",
    ctx: context([
      entry({
        props: [
          { name: "dup", kind: "boolean", default: true, description: "a" },
          { name: "dup", kind: "boolean", default: false, description: "b" },
        ],
      }),
    ]),
  },
  {
    // One rule, one table — but it must still catch each kind's own domain.
    rule: "default-in-domain",
    ctx: context([
      entry({
        props: [
          {
            name: "count",
            kind: "number",
            default: 99,
            min: 0,
            max: 10,
            description: "out of range",
          },
        ],
      }),
    ]),
  },
  {
    rule: "default-in-domain",
    ctx: context([
      entry({
        props: [
          {
            name: "mode",
            kind: "enum",
            default: "ghost",
            options: ["solid", "dashed"],
            description: "not an option",
          },
        ],
      }),
    ]),
  },
  {
    rule: "default-in-domain",
    ctx: context([
      entry({
        props: [
          {
            name: "tint",
            kind: "color",
            default: "rebeccapurple",
            description: "not a hex colour — the picker cannot render it",
          },
        ],
      }),
    ]),
  },
  {
    rule: "disabled-when-target",
    ctx: context([
      entry({
        props: [
          {
            name: "speed",
            kind: "number",
            default: 1,
            min: 0,
            max: 2,
            description: "gated on a prop that does not exist",
            disabledWhen: { prop: "nosuch", equals: true },
          },
        ],
      }),
    ]),
  },
  {
    rule: "sets-target",
    ctx: context([
      entry({
        props: [
          {
            name: "mode",
            kind: "enum",
            default: "a",
            options: ["a", "b"],
            description: "writes to a prop that does not exist",
            sets: { prop: "nosuch", value: false },
          },
        ],
      }),
    ]),
  },
  {
    rule: "added-at-format",
    ctx: context([entry({ addedAt: "25-07-2026" })]),
  },
  {
    rule: "cookbook-term-exists",
    ctx: context([entry({ cookbook: ["Not A Real Term"] })]),
  },
  {
    rule: "prompt-overlay-slug",
    ctx: context([entry()], { promptOverlays: new Set(["not-a-slug"]) }),
  },
  {
    rule: "dependencies-declared",
    ctx: context([entry({ dependencies: ["not-a-real-package"] })]),
  },
  {
    // The direction dependencies-declared cannot see: the package exists, the
    // source imports it, the entry never says so.
    rule: "imported-package-declared",
    ctx: context([entry()], {
      entryImports: () => ({
        packages: new Set(["ogl"]),
        files: new Set<string>(),
        via: new Map<string, string>(),
        unresolved: [],
      }),
    }),
  },
  {
    // Reached transitively, which is the case a one-file import scan misses.
    rule: "imported-file-ships",
    ctx: context([entry()], {
      entryImports: () => ({
        packages: new Set<string>(),
        files: new Set(["lib/utils.ts"]),
        via: new Map([["lib/utils.ts", "components/registry/ok-entry/sibling.tsx"]]),
        unresolved: [],
      }),
    }),
  },
  {
    rule: "imported-file-resolves",
    ctx: context([entry()], {
      entryImports: () => ({
        packages: new Set<string>(),
        files: new Set<string>(),
        via: new Map<string, string>(),
        unresolved: [
          { raw: "./Gone", from: "components/registry/ok-entry/ok-entry.tsx" },
        ],
      }),
    }),
  },
  {
    // Over-declaration: billed to the customer, never loaded. The default
    // entryImports ships no packages, so declaring one is enough to trip it.
    rule: "declared-package-imported",
    ctx: context([entry({ dependencies: ["ogl"] })]),
  },
  {
    rule: "preview-registered",
    ctx: context([entry()], {
      previewKeys: new Set<string>(),
      previewReads: () => ({
        registered: false,
        found: false,
        keys: new Set(),
        dynamicAccess: false,
        usesPaused: false,
      }),
    }),
  },
  {
    rule: "preview-reads-every-prop",
    ctx: context(
      [
        entry({
          props: [
            { name: "unread", kind: "boolean", default: true, description: "dead control" },
          ],
        }),
      ],
      {
        previewReads: () => ({
          registered: true,
          found: true,
          keys: new Set<string>(),
          dynamicAccess: false,
          usesPaused: false,
        }),
      },
    ),
  },
  {
    rule: "preview-reads-only-declared-props",
    ctx: context([entry()], {
      previewReads: () => ({
        registered: true,
        found: true,
        keys: new Set(["ghost"]),
        dynamicAccess: false,
        usesPaused: false,
      }),
    }),
  },
  {
    rule: "documented-default-matches-source",
    ctx: context(
      [
        entry({
          props: [
            {
              name: "count",
              kind: "number",
              default: 13,
              min: 0,
              max: 20,
              description: "documented 13, shipped 3",
            },
          ],
        }),
      ],
      {
        sourceDefaults: () =>
          new Map([["count", { kind: "literal", value: 3 }]]),
      },
    ),
  },
  {
    rule: "pausable-matches-preview",
    ctx: context([entry({ pausable: true })], {
      previewReads: () => ({
        registered: true,
        found: true,
        keys: new Set<string>(),
        dynamicAccess: false,
        usesPaused: false,
      }),
    }),
  },
  {
    rule: "no-hand-rolled-loop",
    ctx: context([entry()], {
      loopUsage: () => ({ rafCalls: 3, resizeObservers: 1, usesHost: false, nullishHalts: 0 }),
    }),
  },
  {
    rule: "loop-rests-off-screen",
    ctx: context([entry()], { awakeLoops: () => 1 }),
  },
  {
    rule: "loop-rests-off-screen",
    ctx: context([entry({ slug: "live-activity" })], {
      dirs: new Set(["live-activity"]),
      previewKeys: new Set(["live-activity"]),
    }),
  },
  {
    rule: "finger-can-scroll-past",
    ctx: context([entry({ category: "Backgrounds" })], { fingerLocks: () => 1 }),
  },
  {
    rule: "background-stands-alone",
    ctx: context([entry({ category: "Backgrounds" })], { headings: () => 1 }),
  },
  {
    rule: "raw-webgl-declared",
    ctx: context([entry()], { opensWebGL: () => true }),
  },
  {
    rule: "raw-webgl-declared",
    ctx: context([entry({ rawWebGL: true })]),
  },
  {
    rule: "smoothstep-edges-in-order",
    ctx: context([entry()], { edgeFaults: () => [{ file: "ok-entry.tsx", line: 1, call: "smoothstep(1.0, 0.5, …)", advice: "turn it" }] }),
  },
  {
    rule: "class-in-every-v4",
    ctx: context([entry()], { youngClasses: () => [{ word: "@container-size", since: "4.3" }] }),
  },
  {
    rule: "loop-host-ships-the-hook",
    // Uses the host but declares only the component variant.
    ctx: context([entry()], {
      loopUsage: () => ({ rafCalls: 0, resizeObservers: 0, usesHost: true, nullishHalts: 0 }),
    }),
  },
  {
    // The ghost frame of §B18/§B20: a displacing filter left on the default
    // 120% region, so the skirt reads transparent black as maximum push.
    rule: "displacement-filter-region-pinned",
    ctx: context([entry()], {
      filterRegions: () => ({
        displacementFilters: 1,
        unpinned: ["x, y, width, height"],
      }),
    }),
  },
  {
    // The freeze of §B.B7: an onFrame that coalesces its void draw to `false`.
    rule: "no-nullish-halt",
    ctx: context([entry()], {
      loopUsage: () => ({
        rafCalls: 0,
        resizeObservers: 0,
        usesHost: true,
        nullishHalts: 1,
      }),
    }),
  },
  {
    // The allowlist rule can only fire on a slug one of the two maps actually
    // names, so this borrows a real one. It used to borrow physics-engine out
    // of PENDING_MIGRATION; that map is empty now that the migration landed,
    // which left the rule uncovered — so this exercises the other branch
    // instead: a NOT_A_LOOP resident that has stopped using either primitive
    // and should therefore be taken off the list.
    rule: "loop-allowlist-current",
    ctx: context([entry({ slug: "marquee-text" })], {
      dirs: new Set(["marquee-text"]),
      previewKeys: new Set(["marquee-text"]),
      loopUsage: () => ({ rafCalls: 0, resizeObservers: 0, usesHost: false, nullishHalts: 0 }),
    }),
  },
  {
    rule: "collection-slug",
    ctx: context(fiveEntries(), {
      collections: [collection({ slug: "Not Kebab Case" })],
    }),
  },
  {
    // Filter is fine, registry is just too small to justify the page.
    rule: "collection-floor",
    ctx: context([entry()], { collections: [collection()] }),
  },
  {
    rule: "collection-terms",
    ctx: context(fiveEntries({ cookbook: ["Loop"] }), {
      collections: [
        collection({ filter: { kind: "terms", terms: ["Not A Real Term"] } }),
      ],
    }),
  },
  {
    rule: "collection-deps",
    ctx: context(fiveEntries({ dependencies: ["ogl"] }), {
      collections: [
        collection({ filter: { kind: "deps", packages: ["never-installed"] } }),
      ],
    }),
  },
  {
    rule: "collection-intro",
    ctx: context(fiveEntries(), {
      collections: [collection({ intro: "Too short." })],
    }),
  },
  {
    // Prose claiming a membership the filter does not resolve. Padded past the
    // 40-word floor so collection-intro is not what fires here.
    rule: "collection-intro-count",
    ctx: context(fiveEntries(), {
      collections: [collection({ intro: `Ten components ${PADDING}` })],
    }),
  },
  {
    // Two filters, one membership — the near-duplicate this rule exists to catch.
    rule: "collection-overlap",
    ctx: context(fiveEntries({ dependencies: ["ogl"] }), {
      collections: [
        collection({ slug: "by-category" }),
        collection({
          slug: "by-deps",
          filter: { kind: "deps", packages: ["ogl"] },
        }),
      ],
    }),
  },
];

cases.push(
  {
    rule: "template-kind-category",
    ctx: context([template({ category: "Backgrounds" })]),
  },
  {
    rule: "template-entry-is-page",
    ctx: context([
      template({
        variants: [
          {
            lang: "ts",
            style: "tailwind",
            file: "components/registry/ok-template/hero.tsx",
          },
        ],
      }),
    ]),
  },
  {
    rule: "template-declares-tokens",
    ctx: context([template({ props: [] })]),
  },
  {
    rule: "template-no-local-assets",
    ctx: context([template()], {
      templateAudit: () => ({
        localAssets: [
          {
            file: "components/registry/ok-template/sections/hero.tsx",
            value: "/hero.webp",
          },
        ],
        unscopedSelectors: [],
        deadTokens: [],
      }),
    }),
  },
  {
    rule: "template-token-resolves",
    ctx: context([template()], {
      templateAudit: () => ({
        localAssets: [],
        unscopedSelectors: [],
        deadTokens: [
          {
            file: "components/registry/ok-template/sections/hero.tsx",
            token: "bg-background",
            kind: "utility" as const,
          },
        ],
      }),
    }),
  },
  {
    rule: "template-token-resolves",
    ctx: context([template()], {
      templateAudit: () => ({
        localAssets: [],
        unscopedSelectors: [],
        deadTokens: [
          {
            file: "components/registry/ok-template/page.tsx",
            token: "var(--font-grotesk)",
            kind: "var" as const,
          },
        ],
      }),
    }),
  },
  {
    rule: "template-css-scoped",
    ctx: context([template()], {
      templateAudit: () => ({
        localAssets: [],
        deadTokens: [],
        unscopedSelectors: [
          {
            file: "components/registry/ok-template/template.css",
            selector: "body",
          },
        ],
      }),
    }),
  },
);

const numberEntry = entry({
  props: [
    {
      kind: "number",
      name: "speed",
      description: "fine",
      default: 1,
      min: 0,
      max: 2,
    },
  ],
});

cases.push(
  {
    rule: "card-still-exists",
    ctx: context([entry()], { cardStills: new Map() }),
  },
  {
    rule: "card-still-exists",
    ctx: context([entry()], {
      cardStills: new Map([
        ["ok-entry", squareStill],
        ["gone", squareStill],
      ]),
    }),
  },
  {
    rule: "card-still-fits-card",
    ctx: context([entry()], { cardShapes: { "ok-entry": "tall" } }),
  },
  {
    rule: "card-still-fits-card",
    ctx: context([entry()], { cardStills: new Map([["ok-entry", null]]) }),
  },
  {
    rule: "card-shape-row",
    ctx: context([entry()], { cardShapes: { gone: "wide" } }),
  },
  {
    rule: "stage-row",
    ctx: context([entry()], { stageRows: ["ok-entry", "gone"] }),
  },
  {
    rule: "cards-leave-no-hole",
    ctx: context([entry(), entry({ slug: "second" }), entry({ slug: "third" })], {
      cardShapes: { "ok-entry": "wide", second: "wide", third: "wide" },
    }),
  },
  {
    rule: "section-ends-even",
    ctx: context(fiveEntries()),
  },
  {
    rule: "card-live-row",
    ctx: context([entry()], { cardLive: { gone: { still: true } } }),
  },
  {
    rule: "card-live-row",
    ctx: context([entry()], { cardLive: { "ok-entry": { values: { gone: 1 } } } }),
  },
  {
    rule: "card-live-row",
    ctx: context([numberEntry], {
      cardLive: { "ok-entry": { values: { speed: 9 } } },
    }),
  },
  {
    rule: "card-live-row",
    ctx: context([numberEntry], {
      cardLive: { "ok-entry": { values: { speed: "fast" } } },
    }),
  },
  {
    rule: "card-live-row",
    ctx: context([numberEntry], {
      cardLive: { "ok-entry": { demo: { loop: [{ set: { speed: 9 } }] } } },
    }),
  },
);

const goodRow = checkRegistry(
  context([numberEntry], {
    cardLive: {
      "ok-entry": {
        values: { speed: 2 },
        demo: { loop: [{ wait: 10 }, { set: { speed: 1 } }] },
      },
    },
  }),
  RULES,
);

let failed = 0;

if (goodRow.length > 0) {
  console.log("FALSE POSITIVE  card-live-row fired on a valid override");
  failed++;
} else {
  console.log("detects    nothing on a valid card-live override");
}

// Every rule must have a case, or a rule could rot undetected.
const covered = new Set(cases.map((c) => c.rule));
for (const rule of RULES) {
  if (!covered.has(rule.id)) {
    console.log(`UNCOVERED  ${rule.id} — no selftest case`);
    failed++;
  }
}

for (const { rule, ctx } of cases) {
  const fired = checkRegistry(ctx, RULES).map((v) => v.rule);
  if (!fired.includes(rule)) {
    console.log(`MISS       ${rule} — did not fire on its broken context`);
    failed++;
  } else {
    console.log(`detects    ${rule}`);
  }
}

// The trap collection-intro-count is shaped around, and the one direction the
// case list above cannot prove: a sub-count reads exactly like a membership
// claim. `react-webgl-backgrounds` ships this sentence for real, so a rule that
// fires on it would be worse than no rule at all.
const subCount = checkRegistry(
  context(fiveEntries(), {
    collections: [
      collection({
        intro: `Five components that render on the GPU. Three components use Three.js. ${PADDING}`,
      }),
    ],
  }),
  RULES,
).map((v) => v.rule);

if (subCount.includes("collection-intro-count")) {
  console.log(
    "FALSE POSITIVE  collection-intro-count — fired on a correct claim beside a sub-count",
  );
  failed++;
} else {
  console.log("detects    nothing on a sub-count beside a correct claim");
}

function sectionOf(shapes: Shape[]) {
  const slugs = shapes.map((_, i) => `card-${i}`);
  return context(
    slugs.map((slug) => entry({ slug })),
    { cardShapes: Object.fromEntries(slugs.map((slug, i) => [slug, shapes[i]])) },
  );
}

const quietCases: { rule: string; name: string; ctx: CheckContext }[] = [
  {
    rule: "cards-leave-no-hole",
    name: "a section that only a longer search packs without a hole",
    ctx: sectionOf(["large", "square", "square", "tall", "wide"]),
  },
  {
    rule: "cards-leave-no-hole",
    name: "a section of 25 cards with 14 that are not square",
    ctx: sectionOf(
      Array.from({ length: 25 }, (_, i) => (i < 14 ? "tall" : "square")),
    ),
  },
  {
    rule: "card-still-fits-card",
    name: "a wide still that belongs to no card",
    ctx: context([entry()], {
      cardStills: new Map([
        ["ok-entry", { width: 640, height: 640 }],
        ["gone", { width: 1304, height: 640 }],
      ]),
    }),
  },
];

for (const { rule, name, ctx } of quietCases) {
  if (checkRegistry(ctx, RULES).some((violation) => violation.rule === rule)) {
    console.log(`FALSE POSITIVE on ${name}: ${rule}`);
    failed++;
  } else {
    console.log(`detects    nothing on ${name}`);
  }
}

const webglSources: { name: string; source: string; opens: boolean }[] = [
  { name: "a name written out", source: `canvas.getContext("webgl2")`, opens: true },
  { name: "the old name", source: `canvas.getContext("experimental-webgl")`, opens: true },
  {
    name: "a loop over names",
    source: `for (const kind of ["webgl2", "webgl"]) canvas.getContext(kind)`,
    opens: true,
  },
  { name: "a choice", source: `canvas.getContext(old ? "webgl" : "webgl2")`, opens: true },
  {
    name: "a 2D canvas that names a WebGL event",
    source: `canvas.getContext("2d"); canvas.addEventListener("webglcontextlost", stop)`,
    opens: false,
  },
  { name: "a 2D canvas opened through a variable", source: `canvas.getContext(kind)`, opens: false },
];

for (const { name, source, opens } of webglSources) {
  if (opensWebGL("probe.ts", source) === opens) {
    console.log(`webgl-use  ${opens ? "finds" : "ignores"} ${name}`);
  } else {
    console.log(`WRONG      webgl-use on ${name}`);
    failed++;
  }
}

const edgeSources: { name: string; source: string; found: number }[] = [
  { name: "edges the wrong way round", source: "float a = smoothstep(1.0, 0.5, x);", found: 1 },
  { name: "numbers without a zero", source: "float a = smoothstep(.5, .2, x);", found: 1 },
  { name: "a negative edge", source: "float a = smoothstep(0.1, -0.5, at.x);", found: 1 },
  { name: "two equal edges", source: "float a = smoothstep(0.5, 0.5, x);", found: 1 },
  { name: "a call over two lines", source: "float a = smoothstep(\n  3.0,\n  1.0,\n  x);", found: 1 },
  { name: "edges in order", source: "float a = 1.0 - smoothstep(-0.5, 0.1, at.x);", found: 0 },
  { name: "edges that are not plain numbers", source: "float a = smoothstep(r, r * 0.55, d);", found: 0 },
  { name: "a macro that passes the edges on", source: "#define S(a,b,t) smoothstep(a,b,t)\nfloat a = S(high, low, x);", found: 1 },
  { name: "another name for smoothstep", source: "#define S smoothstep\nfloat a = S(1.0, 0.5, x);", found: 1 },
  { name: "a macro with its own edges the wrong way round", source: "#define FADE(x) smoothstep(1.0, 0.0, x)", found: 1 },
  { name: "a macro with its own edges in order", source: "#define FADE(x) smoothstep(0.0, 1.0, x)", found: 0 },
];

for (const { name, source, found } of edgeSources) {
  if (edgeFaults(source).length === found) {
    console.log(`edge-order ${found ? "finds" : "ignores"} ${name}`);
  } else {
    console.log(`WRONG      edge-order on ${name}`);
    failed++;
  }
}

const classSources: { name: string; source: string; words: string[]; own?: string[]; file?: string }[] = [
  {
    name: "a class behind a variant",
    source: `<div className="flex max-md:scrollbar-none" />`,
    words: ["max-md:scrollbar-none"],
  },
  {
    name: "a variant that came later",
    source: `<div className="pointer-coarse:p-4" />`,
    words: ["pointer-coarse:p-4"],
  },
  {
    name: "classes in a constant and in cn()",
    source: `const ROOT = "relative @container-size"; cn(ROOT, open && "wrap-anywhere");`,
    words: ["@container-size", "wrap-anywhere"],
  },
  {
    name: "classes in a template",
    source: "const root = `@container-size ${more} wrap-anywhere`;",
    words: ["@container-size", "wrap-anywhere"],
  },
  {
    name: "classes set in code",
    source: `canvas.className = "absolute mask-b-from-50%";`,
    words: ["mask-b-from-50%"],
  },
  {
    name: "a shadow with a modifier",
    source: `<div className="shadow-lg/50" />`,
    words: ["shadow-lg/50"],
  },
  {
    name: "classes that a stylesheet applies",
    file: "probe.css",
    source: `/* @apply col-1; */ .note { @apply flex wrap-anywhere; } .last { @apply mask-t-from-50% }`,
    words: ["wrap-anywhere", "mask-t-from-50%"],
  },
  {
    name: "the properties of a stylesheet",
    file: "probe.css",
    source: `.note { @apply flex; mask-image: none; content: "wrap-anywhere"; }`,
    words: [],
  },
  {
    name: "a utility that the brief ships",
    source: `<div className="max-md:scrollbar-none" />`,
    own: ["scrollbar-none"],
    words: [],
  },
  {
    name: "the property written out",
    source: `<div className="[container-type:size] col-[1] bg-[length:100%_100%]" />`,
    words: [],
  },
  {
    name: "a class in a comment and in the text of the page",
    source: `// wrap-anywhere came with 4.1\n<p>Write wrap-anywhere here</p>`,
    words: [],
  },
  {
    name: "a plain sentence",
    source: `const note = "Hide the scrollbar, then tab to the text shadow";`,
    words: [],
  },
  {
    name: "the name of a CSS property",
    source: `node.style.setProperty("mask-image", picture);`,
    words: [],
  },
  {
    name: "classes of 4.0 that look alike",
    source: `<div className="inline-block col-span-2 inset-x-0 scroll-mt-4 drop-shadow-lg shadow-black/50" />`,
    words: [],
  },
];

for (const { name, source, words, own, file } of classSources) {
  const found = youngClasses(file ?? "probe.tsx", source, own).map(({ word }) => word);
  if (found.join(" ") === words.join(" ")) {
    console.log(`class-age  ${words.length > 0 ? "finds" : "ignores"} ${name}`);
  } else {
    console.log(`WRONG      class-age on ${name}: ${found.join(" ") || "nothing"}`);
    failed++;
  }
}

const cleanViolations = checkRegistry(context([entry()]), RULES);
if (cleanViolations.length > 0) {
  console.log(
    `FALSE POSITIVE on a clean entry: ${cleanViolations
      .map((v) => v.rule)
      .join(", ")}`,
  );
  failed++;
} else {
  console.log("detects    nothing on a clean entry");
}

// The template rules are six new ways to be wrong about an entry that is
// otherwise correct, so a correct template has to be proven silent — not just
// a correct component.
const cleanTemplate = checkRegistry(context([template()]), RULES);
if (cleanTemplate.length > 0) {
  console.log(
    `FALSE POSITIVE on a clean template: ${cleanTemplate
      .map((v) => v.rule)
      .join(", ")}`,
  );
  failed++;
} else {
  console.log("detects    nothing on a clean template");
}

if (failed > 0) {
  console.log(`\n${failed} selftest failure(s).\n`);
  process.exit(1);
}

console.log(`\n${RULES.length} rules, all proven to detect.\n`);
