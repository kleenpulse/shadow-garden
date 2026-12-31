import type { Line } from "./ledger-paper";

interface Struck {
	owner: string;
	row: HTMLElement;
	clip: HTMLElement;
	ink: HTMLElement;
	width: number;
	start: number;
	long: number;
	end: number;
	from: number;
	size: number;
}

export interface Press {
	line: Struck | null;
	home: number;
	edge: number;
	x: number;
	lamp: number;
	feed: number;
	ease: number;
	turn: number;
	isReturning: boolean;
	isBusy: boolean;
}

export interface Machine {
	paper: HTMLElement;
	head: HTMLElement;
	lamp: HTMLElement;
	caret: HTMLElement | null;
	knobs: HTMLElement[];
}

const FEED = 0.032;
const RACE = 0.075;
const KNURL = 6;

export const newPress = (): Press => ({ line: null, home: 0, edge: 0, x: 0, lamp: 0, feed: 0, ease: FEED, turn: 0, isReturning: false, isBusy: false });

export function settleIn(press: Press, home: number, isStill: boolean) {
	if (isStill) Object.assign(press, { feed: 0, isReturning: false });
	if (isStill || press.x === press.home) Object.assign(press, { x: home, lamp: home });
	press.home = home;
}

export function feedBy(press: Press, way: number, isRace = false) {
	if (way <= 0) return;
	press.feed += way;
	press.ease = isRace ? RACE : FEED;
}

const placed = new WeakMap<HTMLElement, number>();

function slide(node: HTMLElement, axis: "X" | "Y", way: number) {
	const to = Math.round(way * 10) / 10;
	if (placed.get(node) === to) return;
	placed.set(node, to);
	node.style.transform = `translate${axis}(${to}px)`;
}

function release(line: Struck | null) {
	for (const node of line ? [line.clip, line.ink] : []) {
		node.removeAttribute("style");
		placed.delete(node);
	}
}

export function putUnderHead(press: Press, owner: string, row: HTMLElement | null, line: Line | null, isRtl: boolean) {
	const isSame = row !== null && press.line?.row === row;
	if (!isSame) release(press.line);
	const [clip, ink] = [row?.querySelector<HTMLElement>("[data-clip]"), row?.querySelector<HTMLElement>("[data-ink]")];
	if (!row || !line || !clip || !ink) {
		press.line = null;
		return;
	}
	if (!isSame) {
		clip.style.overflow = "clip";
		ink.style.position = "relative";
		slide(clip, "X", 0);
		slide(ink, "X", 0);
	}
	const text = ink.querySelector<HTMLElement>("[data-text]");
	const width = ink.offsetWidth;
	const long = text?.offsetWidth ?? 0;
	const left = text ? text.offsetLeft : 0;
	const start = text ? (isRtl ? width - left - long : left) : width;
	press.line = { owner, row, clip, ink, width, start, long, end: line.sum > 0 || !text ? width : start + long, from: line.from, size: line.text.length };
	if (isSame) return;
	press.edge = press.home;
	press.isReturning = press.x > press.home;
}

export function drive(press: Press, dt: number, printed: number, reach: number, high: number) {
	const { line, home } = press;
	if (press.feed > 0) {
		const was = press.feed;
		press.feed = was * Math.exp(-dt / press.ease);
		if (press.feed < 0.4) press.feed = 0;
		press.turn += was - press.feed;
	}
	press.lamp += (press.x - press.lamp) * (1 - Math.exp(-dt / 0.06));
	if (Math.abs(press.x - press.lamp) < 0.4) press.lamp = press.x;
	if (!line) {
		press.x = home + (press.x - home) * Math.exp(-dt / 0.05);
		if (Math.abs(press.x - home) < 0.4) press.x = home;
		return false;
	}
	const signs = Math.floor(Math.max(0, Math.min(line.size, printed - line.from)) + 1e-6);
	const isTyped = signs >= line.size;
	const goal = isTyped ? line.end : line.start + (signs / Math.max(1, line.size)) * line.long;
	if (press.isReturning) {
		press.x = Math.max(home, press.x - reach * 1.4 * dt);
		press.isReturning = press.x > home;
	} else if (press.feed < high * 0.4) {
		press.edge = Math.min(goal, press.edge + reach * dt);
		press.x = press.edge;
	}
	return isTyped && press.edge >= goal;
}

export const isAtRest = (press: Press) => !press.line && press.feed === 0 && press.lamp === press.home;

export function show(press: Press, { paper, head, lamp, knobs }: Machine, width: number, isRtl: boolean) {
	const dots = window.devicePixelRatio || 1;
	slide(paper, "Y", Math.round(press.feed * dots) / dots);
	slide(head, "X", isRtl ? width - press.x : press.x);
	slide(lamp, "X", isRtl ? width - press.lamp : press.lamp);
	for (const knob of knobs) slide(knob, "Y", -(press.turn % KNURL));
	if (!press.line) return;
	const rest = (press.line.width - press.edge) * (isRtl ? -1 : 1);
	slide(press.line.clip, "X", -rest);
	slide(press.line.ink, "X", rest);
}
