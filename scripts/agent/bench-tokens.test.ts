import { expect, test } from "bun:test";
import { tokensUsed } from "@/lib/registry/bench-tokens";

const utilities = (source: string) => tokensUsed([source]).utilities;

test("a theme class counts, with or without a variant in front", () => {
	expect(utilities('className="border-hairline text-ink hover:bg-accent/15"')).toEqual(["hairline", "ink", "accent"]);
});

test("a theme color that is read directly counts", () => {
	expect(utilities("linear-gradient(var(--color-accent), transparent)")).toEqual(["accent"]);
});

test("a component's own variable does not count", () => {
	expect(utilities('{ "--ink": dark, "--kanban-accent": violet } bg-(--ink) var(--kb-danger)')).toEqual([]);
});
