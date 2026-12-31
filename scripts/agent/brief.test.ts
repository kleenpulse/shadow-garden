import { expect, mock, test } from "bun:test";
import { readFileSync } from "node:fs";
import { getEntry, registry } from "@/lib/registry";
import type { ComponentEntry } from "@/lib/registry/types";

mock.module("server-only", () => ({}));

const { getPrompt } = await import("@/lib/registry/prompt");

const SLOW_DISK = 60_000;

const heightInSource = (entry: ComponentEntry) =>
	entry.variants.map(({ file }) => /contain-intrinsic-height:([\d.]+rem)/.exec(readFileSync(file, "utf8"))?.[1]).find(Boolean);

async function heightInBrief(entry: ComponentEntry) {
	const brief = await getPrompt(entry);
	if (brief.status !== "ok") throw new Error(`no brief for ${entry.slug}`);
	return /In a parent without one it is ([\d.]+rem) high/.exec(brief.text)?.[1];
}

const withHeight = registry.filter(heightInSource);

test("some entries bring a height of their own, one of them outside its first file", () => {
	expect(withHeight.map(({ slug }) => slug)).toContain("tidal");
	expect(withHeight.map(({ slug }) => slug)).toContain("depth-stage");
});

test.each(withHeight.map((entry) => [entry.slug, entry] as const))(
	"the brief of %s names the height the component has in a parent without one",
	async (_slug, entry) => {
		expect(await heightInBrief(entry)).toBe(heightInSource(entry));
	},
	SLOW_DISK,
);

test(
	"the brief of an entry without such a height names none",
	async () => {
		expect(await heightInBrief(getEntry("magnetic-button")!)).toBeUndefined();
	},
	SLOW_DISK,
);
