import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registry } from "../../lib/registry/index";
import { COLLECTIONS } from "../../lib/collections";
import { CARD_LIVE } from "../../lib/card-live";
import { CARD_SHAPE } from "../../lib/card-shape";
import { TALLER_STAGE, WIDE_ENOUGH } from "../../components/shell/workspace-layout";
import { sizeOfPicture } from "../posters/webp";
import type { CheckContext, EntryImports, PreviewReads } from "./check";
import { parsePreviewRegistrations, parseValueReads } from "./read-keys";
import { parseSourceDefaults, type SourceDefault } from "./source-defaults";
import { countAwakeLoops, parseLoopUsage, type LoopUsage } from "./loop-usage";
import { opensWebGL as fileOpensWebGL } from "./webgl-use";
import { youngClasses as fileYoungClasses, type YoungClass } from "./class-age";
import { edgeFaults as fileEdgeFaults } from "./edge-order";
import { parseFilterRegions, type FilterRegions } from "./filter-region";
import { parseImports, type Specifier } from "./imports";
import { CUSTOM_UTILITIES } from "../../lib/registry/bench-tokens";
import { stripComments } from "../../lib/registry/strip-comments";
import { stripCssComments } from "../../lib/registry/strip-css-comments";
import {
  findLocalAssets,
  findUnscopedSelectors,
  type TemplateAudit,
} from "./template-audit";
import {
  findDeadUtilities,
  findDeclaredVars,
  findReferencedVars,
  isAmbientVar,
} from "./token-audit";

// The one place the check touches disk. Everything the rules need arrives here so
// the rules themselves stay pure. lib/registry/index.ts and categories/*.ts are
// pure data with relative imports and no framework edges, which is what makes
// this runnable under plain `bun` — the same seam scripts/gen-readme.ts uses.

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

export function buildContext(): CheckContext {
  const registryDir = path.join(ROOT, "components", "registry");

  const dirs = new Set(
    readdirSync(registryDir, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name),
  );

  const pkg = JSON.parse(
    readFileSync(path.join(ROOT, "package.json"), "utf8"),
  ) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };

  const packageDeps = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);

  // previews.ts can't be imported — it is "use client" and calls next/dynamic —
  // so the registrations are read statically. The specifier doubles as the path
  // to the preview module, which is where the `values.*` reads live.
  const registrations = parsePreviewRegistrations(
    readFileSync(path.join(registryDir, "previews.ts"), "utf8"),
  );

  const readsCache = new Map<string, PreviewReads>();

  function previewReads(slug: string): PreviewReads {
    const cached = readsCache.get(slug);
    if (cached) return cached;

    const empty = {
      keys: new Set<string>(),
      dynamicAccess: false,
      usesPaused: false,
    };
    const specifier = registrations.get(slug);
    let result: PreviewReads;

    if (specifier === undefined) {
      result = { registered: false, found: false, ...empty };
    } else {
      const file = resolvePreview(registryDir, specifier);
      result =
        file === null
          ? { registered: true, found: false, ...empty }
          : {
              registered: true,
              found: true,
              ...parseValueReads(file, readFileSync(file, "utf8")),
            };
    }

    readsCache.set(slug, result);
    return result;
  }

  const defaultsCache = new Map<string, Map<string, SourceDefault> | null>();

  function sourceDefaults(slug: string): Map<string, SourceDefault> | null {
    if (defaultsCache.has(slug)) return defaultsCache.get(slug) ?? null;

    const entry = registry.find((e) => e.slug === slug);
    const file = entry?.variants[0]?.file;
    let result: Map<string, SourceDefault> | null = null;

    if (file) {
      const abs = path.join(ROOT, ...file.split(/[\\/]/));
      if (existsSync(abs)) {
        result = parseSourceDefaults(abs, readFileSync(abs, "utf8"));
      }
    }

    defaultsCache.set(slug, result);
    return result;
  }

  const usageCache = new Map<string, LoopUsage | null>();

  function loopUsage(slug: string): LoopUsage | null {
    if (usageCache.has(slug)) return usageCache.get(slug) ?? null;

    const entry = registry.find((e) => e.slug === slug);
    // Only the component itself — the peer hook variant is the host, and it
    // legitimately owns both primitives.
    const variant = entry?.variants.find((v) => (v.role ?? "component") === "component");
    let result: LoopUsage | null = null;

    if (variant) {
      const abs = path.join(ROOT, ...variant.file.split(/[\\/]/));
      if (existsSync(abs)) {
        result = parseLoopUsage(abs, readFileSync(abs, "utf8"));
      }
    }

    usageCache.set(slug, result);
    return result;
  }

  function awakeLoops(slug: string): number {
    let count = 0;
    for (const variant of registry.find((e) => e.slug === slug)?.variants ?? []) {
      if (variant.lang === "css" || variant.role === "hook") continue;
      const file = abs(toRelative(variant.file));
      if (existsSync(file)) count += countAwakeLoops(file, readFileSync(file, "utf8"));
    }
    return count;
  }

  function fingerLocks(slug: string): number {
    let count = 0;
    for (const variant of registry.find((e) => e.slug === slug)?.variants ?? []) {
      if (variant.lang === "css" || variant.role === "hook") continue;
      const file = abs(toRelative(variant.file));
      if (existsSync(file)) count += stripComments(readFileSync(file, "utf8")).match(FINGER_LOCK)?.length ?? 0;
    }
    return count;
  }

  function headings(slug: string): number {
    const shipped = (registry.find((e) => e.slug === slug)?.variants ?? [])
      .filter(({ role }) => role !== "hook")
      .map(({ file }) => toRelative(file));
    return [...shipped, `components/registry/${slug}/${slug}-preview.tsx`]
      .map(abs)
      .filter((file) => file.endsWith(".tsx") && existsSync(file))
      .reduce((sum, file) => sum + (stripComments(readFileSync(file, "utf8")).match(HEADING)?.length ?? 0), 0);
  }

  function opensWebGL(slug: string): boolean {
    const entry = registry.find((e) => e.slug === slug);
    return (entry?.variants ?? []).some((variant) => {
      if (variant.lang === "css") return false;
      const file = abs(toRelative(variant.file));
      return existsSync(file) && fileOpensWebGL(file, readFileSync(file, "utf8"));
    });
  }

  function youngClasses(slug: string): YoungClass[] {
    const entry = registry.find((e) => e.slug === slug);
    return (entry?.variants ?? []).flatMap((variant) => {
      const file = abs(toRelative(variant.file));
      return existsSync(file) ? fileYoungClasses(file, readFileSync(file, "utf8"), Object.keys(CUSTOM_UTILITIES)) : [];
    });
  }

  function edgeFaults(slug: string) {
    const entry = registry.find((e) => e.slug === slug);
    return (entry?.variants ?? []).flatMap((variant) => {
      const file = abs(toRelative(variant.file));
      if (!existsSync(file)) return [];
      return fileEdgeFaults(readFileSync(file, "utf8")).map((fault) => ({ ...fault, file: path.basename(file) }));
    });
  }

  const filterCache = new Map<string, FilterRegions | null>();

  function filterRegions(slug: string): FilterRegions | null {
    if (filterCache.has(slug)) return filterCache.get(slug) ?? null;

    const entry = registry.find((e) => e.slug === slug);
    // The component only. A peer or util file does not render a filter, and the
    // shared runtime host certainly does not.
    const variant = entry?.variants.find((v) => (v.role ?? "component") === "component");
    let result: FilterRegions | null = null;

    if (variant) {
      const abs = path.join(ROOT, ...variant.file.split(/[\\/]/));
      if (existsSync(abs)) {
        result = parseFilterRegions(abs, readFileSync(abs, "utf8"));
      }
    }

    filterCache.set(slug, result);
    return result;
  }

  const templateCache = new Map<string, TemplateAudit | null>();

  function templateAudit(slug: string): TemplateAudit | null {
    if (templateCache.has(slug)) return templateCache.get(slug) ?? null;

    const entry = registry.find((e) => e.slug === slug);
    let result: TemplateAudit | null = null;

    if (entry?.kind === "template") {
      // Every variant, not just the component: a stray `/hero.webp` is far more
      // likely in section twelve than in page.tsx.
      const localAssets: TemplateAudit["localAssets"] = [];
      const unscopedSelectors: TemplateAudit["unscopedSelectors"] = [];
      const deadTokens: TemplateAudit["deadTokens"] = [];

      // Read once, use twice. Variable resolution is a whole-template question —
      // `template.css` declares what `page.tsx` reads and vice versa — so it needs
      // every file in hand before it can answer anything.
      const files: Array<{ file: string; text: string; isCss: boolean }> = [];
      for (const variant of entry.variants) {
        const file = variant.file;
        const absolute = path.join(ROOT, ...file.split(/[\\/]/));
        if (!existsSync(absolute)) continue;
        const raw = readFileSync(absolute, "utf8");
        const isCss = variant.lang === "css";
        // Token scanning runs on the STRIPPED bytes, for the reason imports.ts
        // spells out: a mention inside a comment is not a reference. These files
        // document their own token contract in prose — "read as `hsl(var(--x))`" —
        // and a scanner that counts that flags the documentation as the defect.
        //
        // Stripping is also what the customer actually receives, so this asks the
        // question of the same bytes the browser will.
        const text = isCss ? stripCssComments(raw) : stripComments(raw);
        files.push({ file, text, isCss });

        if (isCss) {
          for (const selector of findUnscopedSelectors(text, slug)) {
            unscopedSelectors.push({ file, selector });
          }
          continue;
        }

        for (const value of findLocalAssets(absolute, text)) {
          localAssets.push({ file, value });
        }
        for (const token of findDeadUtilities(text)) {
          deadTokens.push({ file, token, kind: "utility" });
        }
      }

      const declared = new Set<string>();
      for (const { text, isCss } of files) {
        for (const name of findDeclaredVars(text, isCss)) declared.add(name);
      }

      for (const { file, text } of files) {
        const seen = new Set<string>();
        for (const name of findReferencedVars(text)) {
          if (declared.has(name) || isAmbientVar(name) || seen.has(name)) continue;
          seen.add(name);
          deadTokens.push({ file, token: `var(${name})`, kind: "var" });
        }
      }

      result = { localAssets, unscopedSelectors, deadTokens };
    }

    templateCache.set(slug, result);
    return result;
  }

  // Parsed once per FILE, not once per entry that reaches it: lib/utils.ts is in
  // 37 closures and the animation host in 24, so without this the same two files
  // are re-parsed sixty-odd times per run.
  const fileImportsCache = new Map<string, Specifier[]>();

  function fileImports(abs: string): Specifier[] {
    const cached = fileImportsCache.get(abs);
    if (cached) return cached;
    const parsed = parseImports(abs, readFileSync(abs, "utf8"));
    fileImportsCache.set(abs, parsed);
    return parsed;
  }

  const importsCache = new Map<string, EntryImports | null>();

  function entryImports(slug: string): EntryImports | null {
    if (importsCache.has(slug)) return importsCache.get(slug) ?? null;

    const entry = registry.find((e) => e.slug === slug);
    const seeds = (entry?.variants ?? [])
      .map((v) => toRelative(v.file))
      .filter((rel) => existsSync(abs(rel)));

    let result: EntryImports | null = null;

    if (seeds.length > 0) {
      const packages = new Set<string>();
      const files = new Set<string>();
      const via = new Map<string, string>();
      const unresolved: EntryImports["unresolved"] = [];

      // BFS from every variant, not just variants[0] — a peer file is shipped
      // too, so whatever it imports is equally the customer's problem.
      const seen = new Set(seeds);
      const queue = [...seeds];

      while (queue.length > 0) {
        const current = queue.shift()!;
        for (const spec of fileImports(abs(current))) {
          if (spec.kind === "package") {
            packages.add(spec.name);
            continue;
          }

          const target = resolveImport(current, spec);
          if (target === null) {
            unresolved.push({ raw: spec.raw, from: current });
            continue;
          }
          if (seen.has(target)) continue;

          seen.add(target);
          via.set(target, current);
          // Seeds are the declared variants; everything else is a file the entry
          // reaches but has not necessarily declared.
          files.add(target);
          queue.push(target);
        }
      }

      result = { packages, files, via, unresolved };
    }

    importsCache.set(slug, result);
    return result;
  }

  // Optional directory — a repo with no overlays authored yet is perfectly valid.
  const promptsDir = path.join(ROOT, "prompts");
  const promptOverlays = new Set(
    existsSync(promptsDir)
      ? readdirSync(promptsDir)
          .filter((name) => name.endsWith(".md"))
          .map((name) => name.slice(0, -".md".length))
      : [],
  );

  const stillsDir = path.join(ROOT, "public", "posters");
  const cardStills = new Map(
    (existsSync(stillsDir) ? readdirSync(stillsDir) : []).map((name) => [
      path.parse(name).name,
      sizeOfPicture(readFileSync(path.join(stillsDir, name))),
    ]),
  );

  return {
    registry,
    collections: COLLECTIONS,
    dirs,
    // Registry paths are always forward-slashed; split so this works on Windows.
    fileExists: (relative) =>
      existsSync(path.join(ROOT, ...relative.split(/[\\/]/))),
    packageDeps,
    previewKeys: new Set(registrations.keys()),
    previewReads,
    sourceDefaults,
    loopUsage,
    awakeLoops,
    fingerLocks,
    headings,
    opensWebGL,
    youngClasses,
    edgeFaults,
    filterRegions,
    entryImports,
    templateAudit,
    promptOverlays,
    cardStills,
    cardShapes: CARD_SHAPE,
    stageRows: [...Object.keys(TALLER_STAGE), ...Object.keys(WIDE_ENOUGH)],
    cardLive: CARD_LIVE,
  };
}

const FINGER_LOCK = /\btouch-(?:none|pan-x)\b|touch-action:\s*(?:none|pan-x)|touchAction\s*[:=]\s*["'](?:none|pan-x)/g;

const HEADING = /<(?:\w+\.)?h[12]\b/g;

/** Registry paths are forward-slashed; disk paths are not, on Windows. */
function abs(relative: string): string {
  return path.join(ROOT, ...relative.split("/"));
}

/** Whatever a registry entry wrote → the canonical forward-slashed repo-relative form. */
function toRelative(file: string): string {
  return file.split(/[\\/]/).join("/");
}

/**
 * The extension ladder Next and tsconfig's `"@/*": ["./*"]` resolve through.
 * Order matters — a directory holding both `index.tsx` and a sibling `index.ts`
 * would otherwise resolve differently here than in the real build.
 */
const EXTENSIONS = ["", ".tsx", ".ts", "/index.tsx", "/index.ts"];

/**
 * Resolve one specifier against the file that imported it, returning a
 * repo-relative path or `null` if nothing on disk matches. `@/x` maps to `x`
 * from the repo root, which is what the tsconfig alias does.
 */
function resolveImport(from: string, spec: Specifier): string | null {
  const base =
    spec.kind === "alias"
      ? spec.raw.slice(2)
      : path.posix.join(path.posix.dirname(from), spec.raw);

  for (const ext of EXTENSIONS) {
    const candidate = base + ext;
    const target = abs(candidate);
    // `existsSync` is true for directories too — a bare `./store` must not
    // resolve to the directory itself, only to its index file.
    if (existsSync(target) && statSync(target).isFile()) return candidate;
  }
  return null;
}

/** `./waves/WavesPreview` → the .tsx (or .ts) file it resolves to. */
function resolvePreview(registryDir: string, specifier: string): string | null {
  const base = path.join(registryDir, ...specifier.replace(/^\.\//, "").split("/"));
  for (const ext of [".tsx", ".ts"]) {
    if (existsSync(base + ext)) return base + ext;
  }
  return null;
}
