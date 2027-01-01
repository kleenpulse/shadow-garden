import type { Metrics } from "@/hooks/use-animation-loop";
import { ACROSS, BENCH_AT, BENCH_TURN, EDGE, SHORE } from "./hanami-shaders";
import { FIRST_LEAF, TAU, clamp, cross, dice, mix, smooth, unit, type Vector } from "./hanami-tree";

export interface Box extends Metrics {
	room: number;
}

const LAWN = 14.5;
const OUTSKIRTS = 46;
const SHORE_TUFTS = 3600;
const MEADOW_TUFTS = 14400;
const OUTER_TUFTS = 5000;
export const TUFTS = SHORE_TUFTS + MEADOW_TUFTS + OUTER_TUFTS;
export const BLADES = 5;
export const FALLEN = 6000;
const AT_FEET = 72;
const ON_BENCH = 70;
const AT_ROOTS = 560;

const TRUNK_BELOW_EYE = 0.2;
const TRUNK_OVER_COPY = 0.045;
const CLOSE_BY = 8;

export function lensFor(aspect: number, room: number, distance = CLOSE_BY) {
	const wide = smooth(0.85, 1.4, aspect);
	const tall = 1 - smooth(0.88, 0.99, aspect);
	const focal = mix(mix(1.7, 1.5 * Math.min(aspect / 0.52, 1), tall), 2.12 * Math.min(aspect / 1.6, 1), wide);
	const shiftX = mix(0.2, 0.33 + 0.5 * Math.min(Math.max(1.6 - aspect, 0), 0.16) + 0.1 * smooth(CLOSE_BY, 12, distance), wide);
	const shiftY = mix(mix(-0.08, -0.33, wide), 0.195, tall);
	const trunk = (1 - shiftY + TRUNK_BELOW_EYE * focal) / 2;
	const squeeze = aspect > 1 ? 1 : clamp((room + TRUNK_OVER_COPY) / trunk, 0.5, 1);
	return { focal: focal * squeeze, shiftX, shiftY: 1 - (1 - shiftY) * squeeze };
}

export const horizonFor = ({ width, height, room }: Box) => (1 - lensFor(width / height, room).shiftY) / 2;

export function bladeMesh() {
	const rows: number[] = [];
	for (let k = 0; k < BLADES; k++) rows.push(-1, 0, k, 0, 1, 0, k, 0, 0, 1, k, 0);
	return new Float32Array(rows);
}

const shoreAt = (along: number) => SHORE.reduce((at, [reach, pace, shift]) => at - reach * Math.sin(along * pace + shift), EDGE - 0.3);

const isInRiver = (x: number, z: number) => ACROSS[0] * x + ACROSS[1] * z > shoreAt(ACROSS[0] * z - ACROSS[1] * x);

const wildness = (x: number, z: number) => smooth(0.62, 0.9, 0.5 + 0.28 * Math.sin(x * 1.3 + 2 * Math.sin(z * 0.9)) + 0.28 * Math.sin(z * 1.7 + 1.4 * Math.sin(x * 0.7 + 2)));

function seedMeadow(roll: () => number) {
	const turn = roll() * TAU;
	const far = Math.pow(mix(0.0018, 1, roll()), 0.62) * LAWN;
	const x = Math.cos(turn) * far;
	const z = Math.sin(turn) * far;
	const wild = wildness(x, z);
	const tall = mix(0.022, 0.05, roll() * roll()) + (0.05 * wild + 0.09 * smooth(1.1, 0.7, far)) * roll();
	return [x, z, tall * smooth(0.3, 0.6, far) + 0.004];
}

const beside = (x: number, z: number) => [BENCH_AT[0] + Math.cos(BENCH_TURN) * x + Math.sin(BENCH_TURN) * z, BENCH_AT[2] - Math.sin(BENCH_TURN) * x + Math.cos(BENCH_TURN) * z];

function seedFeet(roll: () => number) {
	const [x, z] = beside((roll() < 0.5 ? -0.76 : 0.76) + 0.17 * (roll() - 0.5), (roll() < 0.5 ? -0.24 : 0.24) + 0.17 * (roll() - 0.5));
	return [x, z, mix(0.045, 0.12, roll())];
}

function seedShore(roll: () => number) {
	const along = mix(-44, 24, Math.pow(roll(), 0.8));
	const across = shoreAt(along) - 0.9 * roll() * roll();
	const clump = 0.5 + 0.5 * Math.sin(along * 3.1 + 2 * Math.sin(along * 0.9));
	return [across * ACROSS[0] - along * ACROSS[1], across * ACROSS[1] + along * ACROSS[0], mix(0.05, 0.13 + 0.17 * clump, roll() * roll())];
}

function seedOutskirts(roll: () => number) {
	const turn = roll() * TAU;
	const far = 11 * Math.pow(OUTSKIRTS / 11, roll());
	const x = Math.cos(turn) * far;
	const z = Math.sin(turn) * far;
	return [x, z, mix(0.05, 0.11 + 0.1 * wildness(x * 0.5, z * 0.5), roll())];
}

const TUFTS_A_SLICE = 2000;

export function* seedLawn(): Generator<void, Float32Array<ArrayBuffer>> {
	const roll = dice(23);
	const tufts = new Float32Array(TUFTS * 4);
	for (let i = 0; i < TUFTS; ) {
		const [x, z, tall] = (i < AT_FEET ? seedFeet : i < SHORE_TUFTS ? seedShore : i < SHORE_TUFTS + MEADOW_TUFTS ? seedMeadow : seedOutskirts)(roll);
		if (isInRiver(x, z)) continue;
		tufts.set([x, z, tall, roll()], i * 4);
		if (++i % TUFTS_A_SLICE === 0) yield;
	}
	return tufts;
}

export function strewPetals() {
	const roll = dice(29);
	const petals = new Float32Array(FALLEN * 8);
	const drift = (x: number, z: number) => 0.5 + 0.25 * Math.sin(x * 1.9 + 2 * Math.sin(z * 0.8)) + 0.25 * Math.sin(z * 2.3 + 1.7 * Math.sin(x * 1.1 + 1));
	for (let i = 0; i < FALLEN; ) {
		const turn = roll() * TAU;
		const seated = i < ON_BENCH;
		const gathered = !seated && i < ON_BENCH + AT_ROOTS;
		const far = gathered ? 0.44 + 0.8 * roll() * roll() : Math.sqrt(-Math.log(1 - 0.92 * roll())) * 3.7;
		const x = Math.cos(turn) * far;
		const z = Math.sin(turn) * far;
		if (roll() > (gathered ? 1 : 0.15 + 0.85 * drift(x, z)) || isInRiver(x, z)) continue;
		const spot = seated ? [BENCH_AT[0] + mix(-0.78, 0.78, roll()), BENCH_AT[1] + 0.02, BENCH_AT[2] + mix(-0.26, 0.26, roll())] : [x, 0.012 + 0.05 * roll(), z];
		petals.set([...spot, mix(0.012, 0.0185, roll()), roll() * TAU, (roll() - 0.5) * (seated ? 0.4 : 1.3), roll() * TAU, mix(0.75, 1, roll())], i * 8);
		i++;
	}
	return petals;
}

export const BENCH_STRIDE = 7;

export function buildBench() {
	const points: number[] = [];
	const corners: number[] = [];
	const [cx, cy, cz] = BENCH_AT;
	const c = Math.cos(BENCH_TURN);
	const s = Math.sin(BENCH_TURN);
	const set = ([x, y, z]: Vector): Vector => [cx + c * x + s * z, y, cz - s * x + c * z];
	const face = (a: Vector, b: Vector, d: Vector, e: Vector, kind: number) => {
		const [p, q, r, t] = [set(a), set(b), set(d), set(e)];
		const normal = unit(cross([q[0] - p[0], q[1] - p[1], q[2] - p[2]], [t[0] - p[0], t[1] - p[1], t[2] - p[2]]));
		const first = points.length / BENCH_STRIDE;
		for (const corner of [p, q, r, t]) points.push(...corner, ...normal, kind);
		corners.push(first, first + 1, first + 2, first, first + 2, first + 3);
	};
	const box = (x: number, y: number, z: number, w: number, h: number, d: number) => {
		const at = (i: number, j: number, k: number): Vector => [x + (i - 0.5) * w, y + j * h, z + (k - 0.5) * d];
		face(at(0, 0, 1), at(1, 0, 1), at(1, 1, 1), at(0, 1, 1), 1);
		face(at(1, 0, 0), at(0, 0, 0), at(0, 1, 0), at(1, 1, 0), 1);
		face(at(0, 0, 0), at(0, 0, 1), at(0, 1, 1), at(0, 1, 0), 1);
		face(at(1, 0, 1), at(1, 0, 0), at(1, 1, 0), at(1, 1, 1), 1);
		face(at(0, 1, 1), at(1, 1, 1), at(1, 1, 0), at(0, 1, 0), 1);
	};
	const sheet = (across: number, down: number, spot: (u: number, v: number) => Vector, kindAt: (x: number, z: number) => number) => {
		const e = 0.002;
		const from = (a: Vector, b: Vector): Vector => [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
		const first = points.length / BENCH_STRIDE;
		const row = across + 1;
		for (let at = 0; at < row * (down + 1); at++) {
			const u = (at % row) / across;
			const v = Math.floor(at / row) / down;
			const here = spot(u, v);
			const overU = u > 0.5 ? from(spot(u - e, v), here) : from(here, spot(u + e, v));
			const overV = v > 0.5 ? from(spot(u, v - e), here) : from(here, spot(u, v + e));
			const [nx, ny, nz] = unit(cross(overU, overV));
			points.push(...set(here), c * nx + s * nz, ny, c * nz - s * nx, kindAt(here[0], here[2]));
		}
		for (let j = 0; j < down; j++) {
			for (let i = 0; i < across; i++) {
				const a = first + j * row + i;
				corners.push(a, a + 1, a + row + 1, a, a + row + 1, a + row);
			}
		}
	};
	const long = 1.9;
	const deep = 0.64;
	for (const x of [-0.76, 0.76]) {
		for (const z of [-0.24, 0.24]) box(x, 0, z, 0.06, cy - 0.02, 0.06);
		box(x, 0.1, 0, 0.045, 0.05, 0.48);
	}
	box(0, cy - 0.09, 0, 1.8, 0.075, 0.6);
	const drape = 0.2;
	const span = deep + 2 * drape;
	const cloth = (u: number, v: number): Vector => {
		const along = v * span;
		const front = v < 0.5 ? 1 : -1;
		const hang = Math.max(drape - along, along - span + drape, 0);
		const pleat = Math.sin(u * 31 + 2.6 * Math.sin(u * 7 + front));
		const fold = (0.024 * pleat * Math.abs(pleat) + 0.007 * Math.sin(u * 67 + front * 2)) * smooth(0, drape, hang);
		const x = (u - 0.5) * long;
		if (hang > 0) return [x, cy + 0.012 - hang * (1 + 0.03 * Math.sin(u * 8 + front)), front * (deep / 2 + 0.014 * (1 - Math.exp(-hang * 60)) + fold)];
		return [x, cy + 0.012 + 0.003 * Math.sin(u * 19 + v * 7), deep / 2 - along + drape];
	};
	const tray = 0.44;
	const underTray = (x: number, z: number) => 0.4 * Math.exp(-Math.hypot(Math.max(Math.abs(x - tray) - 0.19, 0), Math.max(Math.abs(z - 0.03) - 0.13, 0)) / 0.028);
	sheet(96, 40, cloth, underTray);
	const turned = (x: number, y: number, z: number, profile: [number, number][]) => {
		const outline = (v: number, k: 0 | 1) => {
			const at = Math.min(Math.max(v, 0), 1) * (profile.length - 1);
			const i = Math.min(Math.floor(at), profile.length - 2);
			return mix(profile[i][k], profile[i + 1][k], at - i);
		};
		sheet(16, profile.length - 1, (u, v) => [x + Math.cos(u * TAU) * outline(v, 0), y + outline(v, 1), z - Math.sin(u * TAU) * outline(v, 0)], () => 2);
	};
	const top = cy + 0.014;
	box(tray, top, 0.02, 0.4, 0.016, 0.28);
	turned(tray - 0.09, top + 0.016, -0.02, [[0.03, 0], [0.043, 0.018], [0.046, 0.055], [0.036, 0.095], [0.016, 0.125], [0.015, 0.145], [0.023, 0.168], [0.012, 0.166]]);
	turned(tray + 0.05, top + 0.016, 0.05, [[0.014, 0], [0.026, 0.012], [0.031, 0.046], [0.025, 0.044], [0.001, 0.02]]);
	turned(tray + 0.13, top + 0.016, -0.03, [[0.014, 0], [0.026, 0.012], [0.031, 0.046], [0.025, 0.044], [0.001, 0.02]]);
	return { points: new Float32Array(points), corners: new Uint16Array(corners) };
}

const PETAL_ROUND = 22;

export function petalDisc() {
	const spots: number[] = [];
	const ring = (reach: number, k: number) => [((k / PETAL_ROUND) * 2 - 1) * Math.PI, reach];
	for (let k = 0; k < PETAL_ROUND; k++) {
		spots.push(...ring(0, k), ...ring(0.55, k), ...ring(0.55, k + 1));
		spots.push(...ring(0.55, k), ...ring(1, k), ...ring(0.55, k + 1), ...ring(0.55, k + 1), ...ring(1, k), ...ring(1, k + 1));
	}
	return new Float32Array(spots);
}

const LEAVES_ON_SPRIG = [6, 7, 5, 8];
const LEAF_WIDE = 0.21;

export function bindBouquets() {
	const roll = dice(41);
	const parts: number[] = [];
	const add = (at: Vector, kind: number, across: Vector, along: Vector, cell: number) => parts.push(...at, kind, ...across, roll(), ...along, cell);
	const scaled = (v: Vector, s: number): Vector => [v[0] * s, v[1] * s, v[2] * s];
	const plus = (a: Vector, b: Vector, s: number): Vector => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
	const flower = (at: Vector, axis: Vector, size: number, cell: number) => {
		const side = unit(cross(axis, Math.abs(axis[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]));
		const rise = cross(side, axis);
		const first = roll() * TAU;
		const cupped = mix(0.1, 0.42, roll());
		for (let k = 0; k < 5; k++) {
			const angle = first + ((k + (roll() - 0.5) * 0.18) / 5) * TAU;
			const spread = plus(scaled(side, Math.cos(angle)), rise, Math.sin(angle));
			const tilt = cupped + (roll() - 0.5) * 0.24;
			const along = plus(scaled(spread, Math.cos(tilt)), axis, Math.sin(tilt));
			const across = unit(cross(along, axis));
			const long = size * mix(0.92, 1.06, roll());
			add(plus(at, axis, k * 0.004), 0, scaled(across, long), scaled(along, long), cell);
		}
		add(plus(at, axis, size * 0.16), 1, scaled(side, size * 0.62), scaled(rise, size * 0.62), cell);
	};
	for (const [k, leaves] of LEAVES_ON_SPRIG.entries()) {
		const cell = FIRST_LEAF + k;
		const bow = mix(-0.3, 0.3, roll());
		add([0, -0.74, 0], 2, [0.016, 0, 0], [0.42 * bow, 1.02, 0], cell);
		for (let i = 0; i < leaves; i++) {
			const t = (i + 0.4) / (leaves - 0.6);
			const side = i === leaves - 1 ? 0 : i % 2 ? 1 : -1;
			const turn = side * mix(1.3, 0.62, t) * mix(0.8, 1.2, roll()) + 0.6 * bow;
			const nod = 1.1 * (roll() - 0.5);
			const along: Vector = [Math.sin(turn) * Math.cos(nod), Math.cos(turn) * Math.cos(nod), Math.sin(nod)];
			const across = unit(cross(along, unit([1.5 * (roll() - 0.5), 1.5 * (roll() - 0.5), 1])));
			const long = mix(0.5, 0.72, Math.sin(Math.PI * mix(0.15, 0.8, t))) * mix(0.88, 1.1, roll());
			add([0.5 * bow * t, mix(-0.78, 0.26, t), 0.3 * (roll() - 0.5)], 3, scaled(across, long * LEAF_WIDE), scaled(along, long), cell);
		}
	}
	for (let cell = 0; cell < FIRST_LEAF; cell++) {
		const flowers = cell < 9 ? 12 + (cell % 3) : 7 + (cell % 2);
		const lean = roll() * TAU;
		for (let i = 0; i < flowers; i++) {
			const up = 1 - (2 * (i + 0.5)) / flowers;
			const wide = Math.sqrt(1 - up * up);
			const turn = i * 2.39996 + lean;
			const away = unit([wide * Math.cos(turn) + 0.3 * (roll() - 0.5), up + 0.3 * (roll() - 0.5), wide * Math.sin(turn) + 0.3 * (roll() - 0.5) + (cell < 9 ? 0 : 0.25)]);
			const far = cell < 9 ? mix(0.42, 0.62, roll()) : mix(0.34, 0.68, roll());
			const at = scaled(away, far);
			flower(at, unit(plus(away, [roll() - 0.5, roll() - 0.5, roll() * 0.7], 0.7)), mix(0.27, 0.33, roll()), cell);
			const reach = plus(at, scaled(away, 0.08), -1);
			const across = unit(cross(reach, [0.2, 0.1, 1]));
			add([0, 0, 0], 2, scaled(across, 0.017), reach, cell);
		}
	}
	return new Float32Array(parts);
}
