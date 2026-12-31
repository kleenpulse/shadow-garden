export const POWER = 1.1;
const GLIDE: KeyframeAnimationOptions = { duration: 190, easing: "cubic-bezier(0.2, 0.9, 0.25, 1)" };
const FLY: KeyframeAnimationOptions = { duration: 210, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" };

const FADE = 20;

export type Reason = "fresh" | "typed" | "moved" | "pointed" | "in" | "out" | null;

export interface Desk {
	rod: HTMLElement;
	print: HTMLElement;
	sheet: HTMLElement;
	scroller: HTMLElement;
	panel: HTMLElement;
	slab: HTMLElement;
	veil: HTMLElement;
	foot: HTMLElement | null;
}

export interface Before {
	tops: Map<string, number>;
	high: number;
}

interface Spot {
	row: HTMLElement;
	id: string;
	top: number;
	center: number;
}

export interface Plan {
	spots: Spot[];
	target: Spot | undefined;
	line: number;
	reach: number;
	long: number;
	high: number;
	rod: number;
	at: number;
	slide: number;
	ahead: number;
}

export function deskOf(root: HTMLElement | null): Desk | null {
	const pick = (name: string) => root?.querySelector<HTMLElement>(`[data-${name}]`) ?? null;
	const [rod, print, sheet, scroller, panel, slab, veil] = ["rod", "print", "sheet", "scroller", "panel", "slab", "veil"].map(pick);
	return rod && print && sheet && scroller && panel && slab && veil ? { rod, print, sheet, scroller, panel, slab, veil, foot: pick("foot") } : null;
}

const aheadOf = (sheet: HTMLElement) => (getComputedStyle(sheet).direction === "rtl" ? -1 : 1);
const rowsOf = (sheet: HTMLElement) => [...sheet.querySelectorAll<HTMLElement>("[data-row]")];
const flights = new WeakMap<HTMLElement, Animation>();
const isFlying = (node: HTMLElement) => flights.get(node)?.playState === "running";
const shiftOf = (node: HTMLElement) => (isFlying(node) ? new DOMMatrixReadOnly(getComputedStyle(node).transform).f : 0);
const within = (way: number, reach: number) => Math.max(-reach, Math.min(reach, way));
const rodAt = (center: number, high: number) => `translateY(${(center - high / 2).toFixed(2)}px)`;
const printAt = (center: number, high: number) => `translateY(${(high / 2 / POWER - center).toFixed(2)}px)`;

function launch(node: HTMLElement, from: Keyframe, to: Keyframe, how: KeyframeAnimationOptions) {
	flights.get(node)?.cancel();
	flights.set(node, node.animate([from, to], how));
}

export function remember({ sheet, scroller, panel }: Desk): Before {
	const view = scroller.getBoundingClientRect();
	const scale = view.height / scroller.offsetHeight || 1;
	const tops = new Map<string, number>();
	for (const row of rowsOf(sheet)) {
		const { top, bottom } = row.getBoundingClientRect();
		if (bottom > view.top && top < view.bottom) tops.set(row.dataset.row ?? "", (top - view.top) / scale);
	}
	return { tops, high: panel.offsetHeight };
}

export function survey({ rod, sheet, scroller, panel }: Desk, value: string): Plan {
	const rows = rowsOf(sheet);
	const line = rows[0]?.offsetHeight ?? 0;
	const spots = rows.map((row) => ({ row, id: row.dataset.row ?? "", top: row.offsetTop, center: row.offsetTop + line / 2 }));
	const high = rod.offsetHeight;
	return {
		spots,
		target: spots.find(({ id }) => id === value),
		line,
		reach: scroller.clientHeight,
		long: sheet.offsetHeight,
		high: panel.offsetHeight,
		rod: high,
		at: rod.dataset.at === undefined ? Number.NaN : isFlying(rod) ? shiftOf(rod) + high / 2 : Number(rod.dataset.at),
		slide: shiftOf(sheet),
		ahead: aheadOf(sheet),
	};
}

function say({ style }: HTMLElement, name: string, value: string) {
	if (style.getPropertyValue(name) !== value) style.setProperty(name, value);
}

export function face({ panel, sheet }: Desk, ahead = aheadOf(sheet)) {
	say(panel, "--ahead", ahead < 0 ? "-1" : "");
}

export function room({ panel }: Desk) {
	const view = window.visualViewport;
	say(panel, "--room", view ? `${Math.floor(view.height * view.scale)}px` : "");
}

export function fade(scroller: HTMLElement, long = (scroller.firstElementChild as HTMLElement).offsetHeight) {
	const left = long - scroller.clientHeight - scroller.scrollTop;
	const [above, below] = [scroller.scrollTop, left].map((way) => Math.round(Math.max(0, Math.min(way, FADE))));
	const key = `${above} ${below}`;
	if (scroller.dataset.fade === key) return;
	scroller.dataset.fade = key;
	scroller.style.maskImage = above + below > 0 ? `linear-gradient(transparent, #000 ${above}px calc(100% - ${below}px), transparent)` : "";
}

export function settle({ rod, scroller }: Desk, { target, line, reach }: Plan, why: Reason) {
	const now = scroller.scrollTop;
	const isNew = why === "fresh" || why === "in" || why === "out";
	if (isNew) delete rod.dataset.ran;
	let to = now;
	if (why === "typed" || (isNew && !target)) to = 0;
	else if (isNew && target) to = target.top + line * 2 > reach ? target.center - reach / 2 : 0;
	else if (why === "moved" && target) to = Math.max(target.top + line * 2 - reach, Math.min(now, target.top - line));
	if (to !== now) scroller.scrollTop = to;
	return scroller.scrollTop;
}

export function fly({ slab, foot }: Desk, { spots, line, reach, high }: Plan, before: Before, scroll: number, isTyped: boolean) {
	const shifts = new Map<string, number>();
	const seen = isTyped ? spots.filter(({ top }) => top - scroll < reach && top - scroll + line > 0) : [];
	for (const [i, { row, id, top }] of seen.entries()) {
		const was = before.tops.get(id);
		const way = (was ?? 0) - (top - scroll);
		if (was === undefined) launch(row, { opacity: 0 }, { opacity: 1 }, { duration: 140, delay: Math.min(i, 8) * 12, fill: "backwards" });
		else if (Math.abs(way) > 0.5) {
			shifts.set(id, way);
			launch(row, { transform: `translateY(${way}px)` }, { transform: "none" }, FLY);
		} else flights.get(row)?.cancel();
	}
	if (Math.abs(before.high - high) > 0.5) {
		launch(slab, { height: `${before.high}px` }, { height: `${high}px` }, FLY);
		if (foot) launch(foot, { transform: `translateY(${before.high - high}px)` }, { transform: "none" }, FLY);
	}
	return shifts;
}

export function turnPage({ sheet }: Desk, { ahead }: Plan, side: number) {
	launch(sheet, { opacity: 0, transform: `translateX(${side * ahead * 28}px)` }, { opacity: 1, transform: "none" }, FLY);
}

function copyOf({ row, top }: Spot) {
	const copy = row.firstElementChild?.cloneNode(true) as HTMLElement;
	copy.style.cssText = `position:absolute;left:0;top:${top}px;width:${100 / POWER}%`;
	return copy;
}

export function aim({ rod, print, sheet }: Desk, plan: Plan, scrolled: number, shifts: Map<string, number>, isStill: boolean) {
	const { spots, target, reach, rod: high, at } = plan;
	if (!target) {
		delete rod.dataset.at;
		return;
	}
	const { center } = target;
	const slip = isStill ? 0 : scrolled + plan.slide;
	const slide = within(slip, reach);
	const from = isStill || Number.isNaN(at) ? center : within(at + slip - slide - center, reach * 2) + center;
	const isMoving = Number(rod.dataset.at) !== center || slide !== 0;
	const [top, bottom] = [Math.min(from, center) - high, Math.max(from, center) + high];
	const near = spots.filter((spot) => spot.center > top && spot.center < bottom);
	const copies = near.map(copyOf);
	print.replaceChildren(...copies);
	for (const [i, { id }] of near.entries()) {
		const shift = shifts.get(id);
		if (shift) launch(copies[i], { transform: `translateY(${shift}px)` }, { transform: "none" }, FLY);
	}
	if (!isMoving) return;
	rod.dataset.at = String(center);
	rod.style.transform = rodAt(center, high);
	print.style.transform = printAt(center, high);
	for (const node of [rod, print, sheet]) flights.get(node)?.cancel();
	if (Math.abs(from - center) > 0.5) {
		launch(rod, { transform: rodAt(from, high) }, { transform: rodAt(center, high) }, GLIDE);
		launch(print, { transform: printAt(from, high) }, { transform: printAt(center, high) }, GLIDE);
	}
	if (Math.abs(slide) > 0.5) launch(sheet, { transform: `translateY(${slide}px)` }, { transform: "none" }, GLIDE);
}
