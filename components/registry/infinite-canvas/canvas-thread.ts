import type { Point } from "./canvas-camera";
import { type Card, pinOf, spring } from "./canvas-card";

export interface ThreadParts {
	key: string;
	strands: Element[];
	line: Element | undefined;
}

export interface Thread extends ThreadParts {
	from: Card;
	to: Card;
	spare: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	isLoose: boolean;
}

type End = Point & { wide: number; goal?: Point | null };

const SWAY = { pace: 9.5, loss: 0.26 };
const SLACK = 1.012;

const lengthOf = (from: End, to: End) => {
	const [a, b] = [pinOf({ ...from, ...from.goal }), pinOf({ ...to, ...to.goal })];
	return Math.hypot(b.x - a.x, b.y - a.y) * SLACK + 3;
};

const restOf = ({ from, to, spare }: { from: End; to: End; spare: number }) => {
	const [a, b] = [pinOf(from), pinOf(to)];
	const long = Math.hypot(b.x - a.x, b.y - a.y);
	const sag = Math.sqrt(Math.max(0, (spare ** 2 - long ** 2) * 0.24));
	return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 + Math.min(spare * 0.42, sag) };
};

export function newThread(from: Card, to: Card, parts: ThreadParts): Thread {
	const spare = lengthOf(from, to);
	return { ...parts, from, to, spare, ...restOf({ from, to, spare }), vx: 0, vy: 0, isLoose: false };
}

export function fit(thread: Thread) {
	thread.spare = lengthOf(thread.from, thread.to);
}

export function hang(thread: Thread, seconds: number, isStill: boolean) {
	const rest = restOf(thread);
	const [x, vx] = spring(thread.x - rest.x, thread.vx, SWAY, seconds);
	const [y, vy] = spring(thread.y - rest.y, thread.vy, SWAY, seconds);
	thread.isLoose = !isStill && (Math.hypot(vx, vy) > 0.6 || Math.hypot(x, y) > 0.15);
	Object.assign(thread, thread.isLoose ? { x: rest.x + x, y: rest.y + y, vx, vy } : { ...rest, vx: 0, vy: 0 });
	return thread.isLoose;
}

const lineOf = ({ from, to, x, y }: Point & { from: End; to: End }) => {
	const [a, b] = [pinOf(from), pinOf(to)];
	return `M${a.x.toFixed(1)},${a.y.toFixed(1)}Q${(2 * x - (a.x + b.x) / 2).toFixed(1)},${(2 * y - (a.y + b.y) / 2).toFixed(1)} ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
};

export const firstLine = (from: End, to: End) => lineOf({ from, to, ...restOf({ from, to, spare: lengthOf(from, to) }) });

export function showThread(thread: Thread) {
	const line = lineOf(thread);
	for (const strand of thread.strands) strand.setAttribute("d", line);
}
