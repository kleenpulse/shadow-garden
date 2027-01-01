import type { Box, Point } from "./canvas-camera";

export interface CardParts {
	node: HTMLElement;
	pin: Element;
	spot: Element | undefined;
}

export interface Card extends CardParts {
	id: string;
	x: number;
	y: number;
	vx: number;
	vy: number;
	loose: number;
	spin: number;
	lift: number;
	wide: number;
	high: number;
	tilt: number;
	goal: Point | null;
	asked: Point;
	told: Point[];
}

export const PIN = 9;
export const WIDTH = 200;
export const GUESS = 0.63;
export const HEAD = [
	{ dx: 4, dy: 9, look: { rx: 7, ry: 4.5, fill: "#14080266" } },
	{ dx: 0, dy: 0, look: { rx: 7.5, ry: 7.5, fill: "var(--thread)" } },
	{ dx: -0.8, dy: -0.9, look: { rx: 5.4, ry: 5.4, fill: "#fff", fillOpacity: 0.14 } },
	{ dx: -2.4, dy: -2.8, look: { rx: 1.9, ry: 1.9, fill: "#fff", fillOpacity: 0.75 } },
];
const FARTHEST = 13;
const TO_DEGREES = 180 / Math.PI;
const SWING = { pace: 8.4, loss: 0.24 };
const SETTLE = { pace: 19, loss: 0.82 };

export function noiseOf(key: string) {
	let state = 2166136261;
	for (let i = 0; i < key.length; i++) state = Math.imul(state ^ key.charCodeAt(i), 16777619);
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
}

export const tiltOf = (id: string) => (noiseOf(id)() - 0.5) * 4.4;

export function newCard(id: string, at: Point, wide: number, parts: CardParts): Card {
	return { id, ...parts, x: at.x, y: at.y, vx: 0, vy: 0, loose: 0, spin: 0, lift: 0, wide, high: 0, tilt: tiltOf(id), goal: null, asked: at, told: [] };
}

export function ask(card: Card, at: Point) {
	if (card.asked.x === at.x && card.asked.y === at.y) return;
	const echo = card.told.findIndex((one) => one.x === at.x && one.y === at.y);
	Object.assign(card, { asked: at, told: echo < 0 ? [] : card.told.slice(echo + 1), goal: echo < 0 ? at : card.goal });
}

export const pinOf = ({ x, y, wide }: Pick<Card, "x" | "y" | "wide">): Point => ({ x: x + wide / 2, y: y + PIN });

const soft = (loose: number) => FARTHEST * Math.tanh(loose / FARTHEST);
export const turnOf = (card: Card) => card.tilt + soft(card.loose);

const rotated = ({ x, y }: Point, degrees: number): Point => {
	const turn = degrees / TO_DEGREES;
	return { x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn) };
};

export function gripOf(card: Card, at: Point): Point {
	const pin = pinOf(card);
	return rotated({ x: at.x - pin.x, y: at.y - pin.y }, -turnOf(card));
}

export function holdAt(card: Card, grip: Point, at: Point) {
	const arm = rotated(grip, turnOf(card));
	Object.assign(card, { x: at.x - arm.x - card.wide / 2, y: at.y - arm.y - PIN });
}

export function drag(card: Card, grip: Point, way: Point) {
	const arm = rotated({ x: grip.x, y: grip.y - card.high / 2 + PIN }, turnOf(card));
	const weight = arm.x ** 2 + arm.y ** 2 + (card.wide ** 2 + card.high ** 2) / 12;
	card.loose += ((way.x * -arm.y + way.y * arm.x) / weight) * TO_DEGREES;
}

export function spring(off: number, speed: number, { pace, loss }: { pace: number; loss: number }, seconds: number): [number, number] {
	const beat = pace * Math.sqrt(1 - loss * loss);
	const left = Math.exp(-loss * pace * seconds);
	const [cos, sin] = [Math.cos(beat * seconds), Math.sin(beat * seconds)];
	const swing = (speed + loss * pace * off) / beat;
	return [left * (off * cos + swing * sin), left * (speed * cos - ((pace * pace * off + loss * pace * speed) / beat) * sin)];
}

export const isAtRest = ({ goal, loose, spin, lift }: Card) => !goal && loose === 0 && spin === 0 && lift === 0;

export function moveCard(card: Card, seconds: number, isHeld: boolean, isStill: boolean) {
	const goal = card.goal;
	if (isStill) {
		Object.assign(card, { ...goal, vx: 0, vy: 0, loose: 0, spin: 0, lift: isHeld ? 1 : 0, goal: null });
		return false;
	}
	[card.loose, card.spin] = spring(card.loose, card.spin, SWING, seconds);
	card.lift += ((isHeld ? 1 : 0) - card.lift) * (1 - Math.exp(-seconds * 16));
	if (goal && !isHeld) {
		const [x, vx] = spring(card.x - goal.x, card.vx, SETTLE, seconds);
		const [y, vy] = spring(card.y - goal.y, card.vy, SETTLE, seconds);
		Object.assign(card, { x: goal.x + x, y: goal.y + y, vx, vy });
		if (Math.hypot(x, y) < 0.05 && Math.hypot(vx, vy) < 2) Object.assign(card, { ...goal, vx: 0, vy: 0, goal: null });
	}
	const isMoving = isHeld || card.goal !== null || Math.abs(card.loose) > 0.03 || Math.abs(card.spin) > 0.4 || card.lift > 0.004;
	if (!isMoving) Object.assign(card, { loose: 0, spin: 0, lift: 0 });
	return isMoving;
}

export function showCard(card: Card, zoom: number) {
	const { style, firstElementChild: shade } = card.node;
	const { wide, lift } = card;
	const at = pinOf(card);
	const place = `${(at.x * zoom - wide / 2).toFixed(2)}px,${(at.y * zoom - PIN).toFixed(2)}px`;
	style.transform = `${isAtRest(card) ? `translate(${place})` : `translate3d(${place},0)`} rotate(${turnOf(card).toFixed(3)}deg) scale(${(zoom * (1 + lift * 0.03)).toFixed(5)})`;
	if (shade instanceof HTMLElement) shade.style.transform = lift > 0 ? `translate(${(lift * 5).toFixed(1)}px,${(lift * 15).toFixed(1)}px)` : "";
}

export function showPin(card: Card) {
	const at = pinOf(card);
	for (const [i, { dx, dy }] of HEAD.entries()) {
		card.pin.children[i]?.setAttribute("cx", (at.x + dx).toFixed(1));
		card.pin.children[i]?.setAttribute("cy", (at.y + dy).toFixed(1));
	}
}

export function boundsOf(cards: Iterable<Pick<Card, "x" | "y" | "wide" | "high" | "goal">>, margin: number): Box {
	const box = { left: Number.POSITIVE_INFINITY, top: Number.POSITIVE_INFINITY, right: Number.NEGATIVE_INFINITY, bottom: Number.NEGATIVE_INFINITY };
	for (const { x, y, wide, high, goal } of cards) {
		const at = goal ?? { x, y };
		box.left = Math.min(box.left, at.x);
		box.top = Math.min(box.top, at.y);
		box.right = Math.max(box.right, at.x + wide);
		box.bottom = Math.max(box.bottom, at.y + high);
	}
	if (box.right < box.left) return { left: 0, top: 0, right: 400, bottom: 300 };
	return { left: box.left - margin, top: box.top - margin, right: box.right + margin, bottom: box.bottom + margin };
}
