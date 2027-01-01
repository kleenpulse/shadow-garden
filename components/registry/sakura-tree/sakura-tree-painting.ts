export const PANELS = 6;
export const PANEL_WIDE = 0.62;
export const SCREEN_HIGH = 1.7;
export const SCREEN_LONG = PANELS * PANEL_WIDE;

export const TAU = Math.PI * 2;
const DEGREE = Math.PI / 180;
export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (from: number, to: number, value: number) => {
	const t = clamp((value - from) / (to - from), 0, 1);
	return t * t * (3 - 2 * t);
};

export type Dice = () => number;
export function dice(seed: number): Dice {
	let state = (seed ^ 0x6d2b79f5) >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

export const NODE = 4;
export interface Stem {
	nodes: Float32Array;
	count: number;
	level: number;
	length: number;
}
export interface Bar {
	from: number;
	to: number;
	y: number;
	radius: number;
}
export interface Touch {
	x: number;
	y: number;
	size: number;
	turn: number;
	kind: number;
	flex: number;
	shade: number;
	rank: number;
}
export interface Painting {
	seed: number;
	stems: Stem[];
	clouds: Bar[];
	blossoms: Touch[];
	leaves: Touch[];
}

type Knot = [x: number, y: number, radius: number];

const LIMBS: { knots: Knot[]; flex: number; bare: number }[] = [
	{
		knots: [
			[3.08, -0.14, 0.185],
			[2.95, 0.2, 0.158],
			[2.71, 0.53, 0.14],
			[2.63, 0.86, 0.126],
			[2.44, 1.18, 0.108],
			[2.13, 1.47, 0.092],
			[1.9, 1.84, 0.08],
		],
		flex: 0,
		bare: 0.52,
	},
	{
		knots: [
			[2.64, 0.82, 0.088],
			[2.83, 1.05, 0.076],
			[3.05, 1.19, 0.062],
			[3.36, 1.28, 0.046],
			[3.84, 1.5, 0.032],
		],
		flex: 0.06,
		bare: 0.28,
	},
	{
		knots: [
			[2.76, 0.47, 0.06],
			[2.53, 0.6, 0.049],
			[2.26, 0.61, 0.038],
			[2.0, 0.71, 0.027],
			[1.73, 0.73, 0.015],
		],
		flex: 0.1,
		bare: 0.3,
	},
	{
		knots: [
			[1.66, 1.84, 0.05],
			[1.47, 1.53, 0.043],
			[1.19, 1.31, 0.035],
			[0.88, 1.2, 0.027],
			[0.6, 1.03, 0.019],
			[0.27, 1.01, 0.01],
		],
		flex: 0.12,
		bare: 0.08,
	},
];

const CLOUDS: Bar[] = [
	{ from: -0.3, to: 0.86, y: 1.62, radius: 0.105 },
	{ from: -0.3, to: 0.5, y: 1.47, radius: 0.075 },
	{ from: 0.4, to: 1.16, y: 1.69, radius: 0.07 },
	{ from: -0.3, to: 1.0, y: 0.11, radius: 0.12 },
	{ from: 0.42, to: 1.58, y: 0.25, radius: 0.078 },
	{ from: 0.9, to: 2.28, y: 0.08, radius: 0.085 },
	{ from: -0.3, to: 0.34, y: 0.33, radius: 0.062 },
	{ from: 3.22, to: 4, y: 0.2, radius: 0.1 },
	{ from: 2.72, to: 4, y: 0.06, radius: 0.085 },
];
export const MELT = 0.07;

export function cloudAt(clouds: Bar[], x: number, y: number) {
	let sum = 0;
	for (const { from, to, y: at, radius } of clouds) sum += Math.exp((radius - Math.hypot(Math.max(from - x, 0, x - to), y - at)) / MELT);
	return MELT * Math.log(sum);
}

const STEP = 0.03;
function splineOf(knots: Knot[], flex: number, level: number): Stem {
	const nodes: number[] = [];
	let travelled = 0;
	for (let k = 0; k < knots.length - 1; k++) {
		const [a, b, c, d] = [knots[Math.max(k - 1, 0)], knots[k], knots[k + 1], knots[Math.min(k + 2, knots.length - 1)]];
		const long = Math.hypot(c[0] - b[0], c[1] - b[1]);
		const parts = Math.max(2, Math.round(long / STEP));
		for (let i = k === 0 ? 0 : 1; i <= parts; i++) {
			const t = i / parts;
			const at = (n: 0 | 1 | 2) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
			const [x, y, radius] = [at(0), at(1), Math.max(at(2), 0.002)];
			const last = nodes.length - NODE;
			if (last >= 0) travelled += Math.hypot(x - nodes[last], y - nodes[last + 1]);
			nodes.push(x, y, radius, travelled);
		}
	}
	for (let i = 3; i < nodes.length; i += NODE) {
		const along = nodes[i] / travelled;
		nodes[i - 1] *= Math.sqrt(1 - smooth(0.72, 1, along) * 0.96);
		nodes[i] = flex + along ** 1.5 * (0.1 + 0.22 * level);
	}
	return { nodes: new Float32Array(nodes), count: nodes.length / NODE, level, length: travelled };
}

const SHARE = [0, 0.56, 0.5, 0.42];
const GAP = [0.15, 0.095, 0.075];
const LAST_LEVEL = 3;

function branchOff(parent: Stem, at: number, side: number, long: number, roll: Dice): Stem {
	const i = clamp(Math.round(at * (parent.count - 1)), 1, parent.count - 2) * NODE;
	const { nodes, level } = parent;
	const heading = Math.atan2(nodes[i + NODE + 1] - nodes[i - NODE + 1], nodes[i + NODE] - nodes[i - NODE]);
	const radius = Math.min(nodes[i + 2] * SHARE[Math.min(level + 1, 3)], 0.03 / (level + 0.6));
	const knots: Knot[] = [[nodes[i], nodes[i + 1], radius]];
	let angle = heading + side * mix(38, 72, roll()) * DEGREE;
	const parts = level === 0 ? 5 : level === 1 ? 4 : 3;
	const sag = mix(-0.18, 0.1, roll());
	for (let k = 1; k <= parts; k++) {
		const [x, y] = knots[k - 1];
		const kink = (roll() - 0.5) * (level === 0 ? 0.55 : 0.75);
		const toward = Math.atan2(Math.sin(angle) + 0.16 + sag, Math.cos(angle) * 1.25);
		angle = mix(angle, toward, 0.5) + kink;
		const stride = (long / parts) * mix(0.8, 1.2, roll());
		knots.push([x + Math.cos(angle) * stride, y + Math.sin(angle) * stride, Math.max(radius * (1 - (0.82 * k) / parts), 0.0022)]);
	}
	return splineOf(knots, nodes[i + 3], level + 1);
}

function growBranches(parent: Stem, bare: number, roll: Dice, stems: Stem[]) {
	stems.push(parent);
	if (parent.level >= LAST_LEVEL) return;
	let side = roll() < 0.5 ? -1 : 1;
	const gap = GAP[parent.level];
	for (let along = parent.length * bare + gap * roll(); along < parent.length * 0.97; along += gap * mix(0.6, 1.35, roll())) {
		side = roll() < 0.8 ? -side : side;
		const at = along / parent.length;
		const long = (parent.level === 0 ? mix(0.46, 0.26, at) : parent.level === 1 ? mix(0.24, 0.13, at) : 0.09) * mix(0.6, 1.3, roll());
		growBranches(branchOff(parent, at, side, long, roll), parent.level === 0 ? 0.24 : 0.18, roll, stems);
	}
}

const PLENTY = 760;
const KINDS = { open: 8, side: 3, bud: 1 };
export const LEAF_KINDS = 4;

function flowerOn(stems: Stem[], clouds: Bar[], roll: Dice) {
	const blossoms: Touch[] = [];
	const leaves: Touch[] = [];
	const isFree = (x: number, y: number, size: number) => {
		for (const one of blossoms) {
			const right = one.x - x;
			const up = one.y - y;
			const apart = (one.size + size) * 0.33;
			if (right * right + up * up <= apart * apart) return false;
		}
		return true;
	};
	const offFold = (x: number, reach: number) => {
		const fold = Math.round(x / PANEL_WIDE) * PANEL_WIDE;
		return Math.abs(x - fold) < reach ? fold + (x < fold ? -reach : reach) : x;
	};
	const isOn = (x: number, y: number, size: number) => x > size * 0.5 && x < SCREEN_LONG - size * 0.5 && y > size * 0.5 && y < SCREEN_HIGH + size && cloudAt(clouds, x, y) < size * 0.2;
	const spots: { x: number; y: number; angle: number; flex: number; isTip: boolean }[] = [];
	for (const { nodes, count, level } of stems) {
		if (level === 0) continue;
		for (let i = Math.round(count * 0.3); i < count; i += 2) {
			const k = Math.min(i, count - 2) * NODE;
			spots.push({ x: nodes[i * NODE], y: nodes[i * NODE + 1], angle: Math.atan2(nodes[k + NODE + 1] - nodes[k + 1], nodes[k + NODE] - nodes[k]), flex: nodes[i * NODE + 3], isTip: i >= count - 2 });
		}
	}
	for (let i = spots.length - 1; i > 0; i--) {
		const j = Math.floor(roll() * (i + 1));
		[spots[i], spots[j]] = [spots[j], spots[i]];
	}
	for (const spot of spots) {
		const many = 1 + Math.floor(roll() * 3);
		for (let n = 0; n < many && blossoms.length < PLENTY; n++) {
			const isBud = roll() < 0.1;
			const size = isBud ? mix(0.026, 0.036, roll()) : mix(0.058, 0.092, roll() ** 0.9);
			const way = roll() * TAU;
			const off = n === 0 ? 0.012 : size * mix(0.4, 0.85, roll());
			const x = offFold(spot.x + Math.cos(way) * off, size * 0.52);
			const y = spot.y + Math.sin(way) * off;
			if (!isFree(x, y, size) || !isOn(x, y, size)) continue;
			const kind = isBud ? KINDS.open + KINDS.side : roll() < 0.24 ? KINDS.open + Math.floor(roll() * KINDS.side) : Math.floor(roll() * KINDS.open);
			blossoms.push({ x, y, size, turn: roll() * TAU, kind, flex: spot.flex, shade: roll(), rank: 0 });
		}
		if (!spot.isTip && roll() > 0.34) continue;
		const pair = spot.isTip ? 3 : 2;
		for (let n = 0; n < pair; n++) {
			const size = mix(0.05, 0.088, roll());
			const turn = spot.angle + (n - (pair - 1) / 2) * mix(0.5, 0.95, roll()) + 0.3 * (roll() - 0.5);
			const x = spot.x + Math.cos(turn) * size * 0.5;
			const y = spot.y + Math.sin(turn) * size * 0.5;
			if (!isOn(x, y, size * 0.8) || Math.abs(x - Math.round(x / PANEL_WIDE) * PANEL_WIDE) < size * 0.5) continue;
			leaves.push({ x, y, size, turn, kind: Math.floor(roll() * LEAF_KINDS), flex: spot.flex, shade: roll(), rank: 0 });
		}
	}
	for (const list of [blossoms, leaves]) for (const [i, one] of list.entries()) one.rank = (i + 0.5) / list.length;
	return { blossoms, leaves };
}

export function paintTree(seed: number): Painting {
	const roll = dice(seed * 7919 + 17);
	const loose = seed === 1 ? 0 : 1;
	const stems: Stem[] = [];
	const shift = loose * 0.3 * (roll() - 0.5);
	for (const { knots, flex, bare } of LIMBS) {
		const swing = loose * 0.16;
		const moved = knots.map(([x, y, radius], k): Knot => [x + shift + (k ? swing * (roll() - 0.5) : 0), y + (k ? swing * 0.8 * (roll() - 0.5) : 0), radius]);
		growBranches(splineOf(moved, flex, 0), bare, roll, stems);
	}
	const clouds = CLOUDS.map(({ from, to, y, radius }) => ({ from: from + loose * 0.3 * (roll() - 0.5), to: to + loose * 0.4 * (roll() - 0.5), y, radius: radius * mix(1, mix(0.8, 1.2, roll()), loose) }));
	return { seed, stems, clouds, ...flowerOn(stems, clouds, roll) };
}
