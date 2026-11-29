import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { displayName } from "../lib/display-name";
import { groupByCategory, registry } from "../lib/registry/index";
import type { Category, ComponentEntry } from "../lib/registry/types";

const START = "<!-- catalog:start -->";
const END = "<!-- catalog:end -->";
const LIVE = "https://motion-garden.netlify.app";

const BLURB: Record<Category, string> = {
	Backgrounds: "WebGL and canvas ambience",
	"Text Animations": "type in motion",
	"Micro-interactions": "small mechanisms, felt more than seen",
	"Power-User Systems": "command surfaces for operators",
	"Hero Templates": "landing openers with dimension",
	"Landing Pages": "whole-page scroll machines",
};

const NOT_LIVE_YET: ReadonlySet<Category> = new Set<Category>([
	"Landing Pages",
]);

function firstSentence(text: string): string {
	const match = text.match(/^.*?[.!?](?=\s|$)/);
	return (match ? match[0] : text).replaceAll("|", "\\|");
}

function anchor(heading: string): string {
	return heading
		.toLowerCase()
		.replace(/[^a-z0-9 -]/g, "")
		.replaceAll(" ", "-");
}

function heading(category: Category, count: number): string {
	return `${category} (${count})`;
}

function liveRow(entry: ComponentEntry): string {
	const page = `${LIVE}/components/${entry.slug}`;
	return `| **${displayName(entry.name)}** | ${firstSentence(entry.description)} | [Preview](${page}) | [Brief](${page}.md) |`;
}

function localRow(entry: ComponentEntry): string {
	return `| **${displayName(entry.name)}** | ${firstSentence(entry.description)} |`;
}

function section(category: Category, entries: ComponentEntry[]): string {
	const title = `### ${heading(category, entries.length)}`;
	const blurb = BLURB[category];
	const lead = blurb.charAt(0).toUpperCase() + blurb.slice(1);

	if (NOT_LIVE_YET.has(category)) {
		return [
			title,
			"",
			`${lead}. These are not on the live site yet. Run the dev server to open them (see [Development](#development)).`,
			"",
			"| Component | What it is |",
			"|-----------|------------|",
			...entries.map(localRow),
		].join("\n");
	}

	return [
		title,
		"",
		`${lead}.`,
		"",
		"| Component | What it is | Preview | Agent brief |",
		"|-----------|------------|---------|-------------|",
		...entries.map(liveRow),
	].join("\n");
}

const groups = groupByCategory();
const total = registry.length;

const summary = groups
	.map(({ category, entries }) => {
		const title = heading(category, entries.length);
		return `- [**${category}**](#${anchor(title)}) (${entries.length}) - ${BLURB[category]}`;
	})
	.join("\n");

const sections = groups
	.map(({ category, entries }) => section(category, entries))
	.join("\n\n");

const block = `${START}
**${total} components** across ${groups.length} categories:

${summary}

${sections}
${END}`;

const readmePath = join(
	dirname(fileURLToPath(import.meta.url)),
	"..",
	"README.md",
);
const readme = readFileSync(readmePath, "utf8");

if (!readme.includes(START) || !readme.includes(END)) {
	console.error(`README.md missing catalog markers (${START} … ${END}).`);
	process.exit(1);
}

const next = readme.replace(
	new RegExp(`${START}[\\s\\S]*?${END}`),
	() => block,
);

const unixLines = (text: string) => text.replaceAll("\r\n", "\n");
const current = unixLines(next) === unixLines(readme);

if (process.argv.includes("--check")) {
	if (!current) {
		console.error(
			"README.md catalog is out of date with the registry. Run `bun run readme` and commit the result.",
		);
		process.exit(1);
	}
	console.log(`README catalog matches the registry: ${total} components.`);
} else if (current) {
	console.log("README catalog already up to date.");
} else {
	writeFileSync(readmePath, next);
	console.log(`README catalog regenerated: ${total} components.`);
}
