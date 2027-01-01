import type { Block, Mark, Word } from "./stream-words";

export interface Heat {
	coolMs: number;
	blur: number;
	isStill: boolean;
}

type Spot = [x: number, y: number];

interface Live {
	node: HTMLElement;
	glow: HTMLElement | null;
	spot: string;
	word: Word;
	age: number;
	shown: number;
	flight: Animation | null;
}

export interface Page {
	sheet: HTMLElement;
	nib: HTMLElement;
	blocks: HTMLElement[];
	live: Live[];
	run: { mark: Mark; block: number; text: Text } | null;
	lamp: { at: Spot; goal: Spot };
	slide: { from: number; flight: Animation } | null;
	wait: number;
}

const WARM_AT_MOST = 80;
const HOT_AT_MOST = 6;
const FINE = 1 / 32;
const STEP = 60;
const ARRIVE = 100;
const LANDED_INK = "color-mix(in oklab, var(--red-hot) 1%, var(--white-hot))";
const GLIDE = 0.06;
const FADE = 28;
const LONG = 28;
const GLOW = "pointer-events-none absolute top-0 left-0 -z-1 -translate-x-1/2 -translate-y-1/2 whitespace-pre [--lit:var(--glow)] text-(--lit) [-webkit-text-fill-color:transparent] [text-shadow:0_0_0.7em_currentcolor] supports-[-moz-appearance:none]:[text-shadow:0_0_0.7em_var(--lit)] before:content-[attr(data-word)] forced-colors:hidden print:hidden";
const STOPS: [end: number, color: string, glow: number][] = [
	[0.22, "--white-hot", 1],
	[0.5, "--red-hot", 0.6],
	[0.8, "--warm", 0],
	[1, "--ink", 0],
];
const SHAPE: Record<Block["kind"], string> = {
	text: "relative",
	item: "relative ps-[1.4em]",
	step: "relative ps-[2em]",
	title: "relative font-semibold text-[1.12em]",
	code: "relative rounded-[0.6em] bg-current/6 px-[0.9em] py-[0.7em] font-mono text-[0.85em] whitespace-pre-wrap [tab-size:4]",
};
const MARK: Record<Mark, [tag: string, font: string, look: string]> = {
	"": ["span", "", ""],
	strong: ["strong", "font-semibold", ""],
	code: ["code", "font-mono text-[0.88em]", "rounded-[4px] bg-current/8 px-[0.3em] py-[0.1em]"],
};

export const newPage = (sheet: HTMLElement, nib: HTMLElement): Page => ({ sheet, nib, blocks: [], live: [], run: null, lamp: { at: [0, 0], goal: [0, 0] }, slide: null, wait: 0 });

const flightsOf = ({ live, slide }: Page) => [...live, slide].flatMap((one) => one?.flight ?? []);

export function wipe(page: Page) {
	for (const flight of flightsOf(page)) flight.cancel();
	page.sheet.replaceChildren(page.nib);
	leave(page, 0);
	Object.assign(page, { blocks: [], live: [], run: null, slide: null });
}

export function leave({ sheet }: Page, part: number) {
	sheet.style.opacity = part > 0 ? (1 - Math.min(1, part)).toFixed(2) : "";
}

const signOf = ({ kind, sign }: Block) => sign && `${kind === "step" ? sign : "–"} `;

const lookOf = ({ kind, isApart }: Block, at: number) => `${SHAPE[kind]} ${isApart ? "mt-[0.9em]" : at > 0 ? "mt-[0.25em]" : ""}`.trim();

function blockAt(page: Page, blocks: Block[], at: number) {
	while (page.blocks.length <= at) {
		const block = blocks[page.blocks.length];
		const node = document.createElement("div");
		if (block.kind === "code") node.dir = "ltr";
		node.className = lookOf(block, page.blocks.length);
		if (block.sign) {
			const mark = document.createElement("span");
			mark.className = "absolute start-0 whitespace-pre opacity-70";
			mark.textContent = signOf(block);
			node.append(mark);
		}
		page.sheet.append(node);
		page.blocks.push(node);
	}
	return page.blocks[at];
}

function element({ mark, text }: Word) {
	const [tag, font, look] = MARK[mark];
	const node = document.createElement(tag);
	if (font) node.className = `${font} ${look} ${mark === "code" && text.length <= LONG ? "inline-block leading-tight" : ""}`.trim();
	node.textContent = text;
	return node;
}

const oneLine = (text: string) => text.replaceAll("\n", "");

function glowOf({ mark, text }: Word) {
	if (text.length > LONG) return null;
	const node = document.createElement("span");
	node.className = `${GLOW} ${MARK[mark][1]}`.trim();
	node.dataset.word = oneLine(text);
	return node;
}

function settle(page: Page, word: Word, before: HTMLElement) {
	if (page.run?.mark === word.mark && page.run.block === word.block) {
		page.run.text.appendData(word.text);
		return;
	}
	const run = element(word);
	before.before(run);
	page.run = { mark: word.mark, block: word.block, text: run.firstChild as Text };
}

function fold(page: Page) {
	const first = page.live.shift();
	if (!first) return;
	first.flight?.cancel();
	first.glow?.remove();
	settle(page, first.word, first.node);
	first.node.remove();
}

const arrive = (node: HTMLElement, { coolMs, blur }: Heat) => node.animate([{ filter: `blur(${blur}px)`, opacity: 0.4 }, { filter: "blur(0px)", opacity: 1 }], { duration: Math.min(ARRIVE, coolMs), easing: "steps(3, jump-none)", fill: "forwards" });

function tint(one: Live) {
	const { node, glow, age } = one;
	one.shown = age;
	const at = STOPS.findIndex(([end]) => age <= end);
	if (at < 1) return;
	const [[start, from, bright], [end, to, dim]] = [STOPS[at - 1], STOPS[at]];
	const part = (age - start) / (end - start);
	node.style.color = `color-mix(in oklab, var(${to}) ${(part * 100).toFixed(1)}%, var(${from}))`;
	glow?.style.setProperty("--lit", `color-mix(in oklab, var(--glow) ${((bright + (dim - bright) * part) * 100).toFixed(1)}%, transparent)`);
}

function land(page: Page) {
	for (const one of page.live) {
		if (one.flight?.playState !== "finished") continue;
		one.flight.cancel();
		one.flight = null;
		one.node.style.color = LANDED_INK;
		tint(one);
	}
}

export function put(page: Page, words: Word[], blocks: Block[], how: Heat) {
	land(page);
	const cold = how.isStill ? words.length : words.length - HOT_AT_MOST;
	if (how.isStill || cold > 0) while (page.live.length > 0) fold(page);
	for (const [i, word] of words.entries()) {
		const block = blockAt(page, blocks, word.block);
		if (page.nib.parentNode !== block) block.append(page.nib);
		if (i < cold) {
			settle(page, word, page.nib);
			continue;
		}
		const node = element(word);
		const glow = glowOf(word);
		node.style.color = "var(--white-hot)";
		page.nib.before(node);
		if (glow) block.append(glow);
		page.live.push({ node, glow, spot: "", word, age: 0, shown: 0, flight: arrive(node, how) });
	}
	while (page.live[0]?.age === 1) fold(page);
}

export function mend(page: Page, words: Word[], blocks: Block[]) {
	const at = page.blocks.length - 1;
	const node = page.blocks[at];
	if (!node) return false;
	const was = node.textContent ?? "";
	const isSame = blocks[at] && node.className === lookOf(blocks[at], at);
	const now = isSame ? signOf(blocks[at]) + words.filter(({ block }) => block === at).map(({ text }) => text).join("") : "";
	if (now === was) return false;
	if (!now.startsWith(was)) {
		wipe(page);
		put(page, words, blocks, { coolMs: 0, blur: 0, isStill: true });
		return true;
	}
	const rest = now.slice(was.length);
	const warm = page.live.at(-1);
	if (!warm) page.run?.text.appendData(rest);
	else {
		warm.word = { ...warm.word, text: warm.word.text + rest };
		warm.node.append(rest);
		if (warm.glow) warm.glow.dataset.word = oneLine(warm.word.text);
	}
	return true;
}

export function fade(scroller: HTMLElement, top: number) {
	const above = String(Math.round(Math.max(0, Math.min(top, FADE))));
	if (scroller.dataset.fade === above) return;
	scroller.dataset.fade = above;
	scroller.style.maskImage = above === "0" ? "" : `linear-gradient(transparent, #000 ${above}px)`;
}

function glowsToMove({ live }: Page, isWhole: boolean) {
	const moves: [Live, string][] = [];
	for (let i = live.length - 1; i >= 0; i--) {
		const { node, glow, spot } = live[i];
		if (!glow) continue;
		const isSplit = node.offsetHeight > glow.offsetHeight;
		const now = isSplit ? "scale(0)" : `translate(${node.offsetLeft + node.offsetWidth / 2}px, ${node.offsetTop + node.offsetHeight / 2}px)`;
		if (now !== spot) moves.push([live[i], now]);
		else if (!isWhole) break;
	}
	return moves;
}

export function shine(page: Page, light: HTMLElement, scroller: HTMLElement, isStill: boolean) {
	const { nib, lamp } = page;
	const moves = glowsToMove(page, isStill);
	let [x, y] = [nib.offsetWidth / 2, nib.offsetHeight / 2 - scroller.scrollTop];
	for (let node: Element | null = nib; node instanceof HTMLElement && node !== scroller; node = node.offsetParent) {
		x += node.offsetLeft;
		y += node.offsetTop;
	}
	const isSeen = nib.offsetHeight > 0 && y > 0 && y < scroller.clientHeight;
	if (isSeen) lamp.goal = [x + scroller.offsetLeft, y + scroller.offsetTop];
	light.style.opacity = isSeen ? "" : "0";
	if (isStill && isSeen) glide(page, light, Infinity);
	for (const [one, spot] of moves) if (one.glow) one.glow.style.transform = one.spot = spot;
}

export function glide({ lamp }: Page, light: HTMLElement, seconds: number) {
	const [x, y] = [lamp.goal[0] - lamp.at[0], lamp.goal[1] - lamp.at[1]];
	if (x === 0 && y === 0) return true;
	const part = Math.hypot(x, y) < 0.3 ? 1 : 1 - Math.exp(-seconds / GLIDE);
	lamp.at = part === 1 ? lamp.goal : [lamp.at[0] + x * part, lamp.at[1] + y * part];
	light.style.transform = `translate(${lamp.at[0].toFixed(1)}px, ${lamp.at[1].toFixed(1)}px)`;
	return part === 1;
}

export function slideUp(page: Page, way: number, most: number) {
	const last = page.slide;
	const rest = last ? last.from * (1 - (last.flight.effect?.getComputedTiming().progress ?? 1)) : 0;
	const from = Math.min(way + rest, most);
	last?.flight.cancel();
	page.slide = { from, flight: page.sheet.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }) };
}

export function cool(page: Page, seconds: number, coolMs: number, isAwake: boolean) {
	const newest = page.live.length - 1;
	for (const [i, one] of page.live.entries()) one.age = Math.min(1, Math.max(one.age + (seconds * 1000) / Math.max(1, coolMs), (newest - i) / WARM_AT_MOST));
	page.wait += seconds * 1000;
	if (page.wait > Math.min(STEP, coolMs / 24) * (isAwake ? 0.5 : 1)) {
		page.wait = 0;
		for (const one of page.live) if (one.age - one.shown >= FINE) tint(one);
	}
	while (page.live.at(-1)?.age === 1) fold(page);
	return page.live.length === 0;
}

export function hold(page: Page, isHeld: boolean) {
	for (const flight of flightsOf(page)) {
		if (isHeld && flight.playState === "running") flight.pause();
		if (!isHeld && flight.playState === "paused") flight.play();
	}
}
