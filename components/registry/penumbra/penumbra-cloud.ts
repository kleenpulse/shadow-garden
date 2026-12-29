import type { Metrics } from "@/hooks/use-animation-loop";
import { createDice, cutWord, type Cut, type CutWord, type Point } from "./penumbra-word";

export type Light = [r: number, g: number, b: number];
export type Vector = [x: number, y: number, z: number];
export type Area = [x: number, y: number, halfWidth: number, halfHeight: number];
export type Box = Metrics & { beside: number; above: number; side: number; zoom: number; copy: Area };
export type Paint = { lamp: Light; rim: Light; metal: Light; wall: Light; intensity: number; haze: number };
export type Look = Paint & { word: string; shardCount: number; shardSize: number; scatter: number; softness: number; hold: number };
export type Workshop = ReturnType<typeof createWorkshop>;
export type Cloud = { shards: Float32Array; wires: Float32Array; frame: Float32Array; coarse: number; lamp: Vector; wordHeight: number };

export const EYE_DEPTH = 2.5;
export const CORD = 0.95;
export const MIDDLE = 0.5;
export const FULL_POWER = 0.66;
export const SHARD_FLOATS = 26;
export const ROD_FLOATS = 12;
export const FRAME_HALF_WIDTH = 0.36;
export const FRAME_HALF_DEPTH = 0.2;

const LAMP_DEPTH = 0.5;
const LAMP_ASIDE = 0.24;
const LAMP_RISE = 0.5;
const FRAME_RISE = 0.2;
const ON_PIECE = 0;
const ON_FRAME = 1;
const FULL_SIZE_LETTERS = 0.21;
const LONGEST_STEP = 8;
const WIRES_ON_COARSE = 80;
const WIRES_ON_FINE = 45;
const NEAREST = 4.2;
const FARTHEST = 1.39;
const GEARS = [-3, -2, -1, 1, 2, 3];
const FAN: Record<number, number[]> = { 3: [0, 1, 2, 0, 0, 0], 4: [0, 1, 2, 2, 3, 0], 5: [0, 1, 2, 3, 4, 4], 6: [0, 1, 2, 3, 4, 5] };

export function layOut({ width, height, beside, above, side }: Box) {
	const isAlone = !beside && !above;
	const room = width - beside;
	const unit = isAlone ? 0.66 * Math.min(width, height) : Math.min(room * (beside ? 0.78 : 0.86), above * 0.835);
	const aside = beside + room * 0.485;
	const x = side < 0 ? width - aside : aside;
	const y = isAlone ? height * 0.57 : beside ? height * 0.755 : Math.min(above * 0.76, above - unit * 0.2);
	return { unit, x, y, eye: [(width / 2 - x) / unit, (y - height / 2) / unit, EYE_DEPTH] as Vector };
}

export function lampOnScreen(box: Box) {
	const { unit, x, y, eye } = layOut(box);
	const closer = EYE_DEPTH / (EYE_DEPTH - LAMP_DEPTH);
	return { unit, x: x + unit * (eye[0] + (LAMP_ASIDE * box.side - eye[0]) * closer), y: y - unit * (eye[1] + (LAMP_RISE + 0.11 - eye[1]) * closer) };
}

export function copyOnWall({ copy: [x, y, halfWidth, halfHeight] }: Box, layout: ReturnType<typeof layOut>): Area {
	return [(x - layout.x) / layout.unit, (layout.y - y) / layout.unit, halfWidth / layout.unit, halfHeight / layout.unit];
}

export const bulbRadius = ({ softness }: Look, { wordHeight }: Cloud) => (0.0015 + 0.014 * softness) * Math.min(1, wordHeight / FULL_SIZE_LETTERS);

const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vector, b: Vector) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unitOf = (a: Vector): Vector => {
	const length = Math.hypot(...a) || 1;
	return [a[0] / length, a[1] / length, a[2] / length];
};

function leanAt(place: Vector, lamp: Vector, eye: Vector, dice: () => number): Vector {
	const toLamp = unitOf(minus(lamp, place));
	const toEye = unitOf(minus(eye, place));
	const around = dice() * Math.PI * 2;
	const isMirror = dice() < 0.42;
	if (isMirror) {
		const jitter = 0.25 * dice();
		return unitOf([toLamp[0] + toEye[0] + Math.cos(around) * jitter, toLamp[1] + toEye[1] + Math.sin(around) * jitter, toLamp[2] + toEye[2]]);
	}
	const aside = unitOf([toLamp[2], 0, -toLamp[0]]);
	const upward: Vector = [toLamp[1] * aside[2] - toLamp[2] * aside[1], toLamp[2] * aside[0] - toLamp[0] * aside[2], toLamp[0] * aside[1] - toLamp[1] * aside[0]];
	const upright = 0.12 + 0.88 * dice() ** 0.8;
	const lying = Math.sqrt(1 - upright * upright);
	return unitOf([0, 1, 2].map((i) => toLamp[i] * upright + (aside[i] * Math.cos(around) + upward[i] * Math.sin(around)) * lying) as Vector);
}

function bendSheet(nearness: number[], corners: Point[], fan: number[], bend: number) {
	const [ax, ay] = corners[fan[0]];
	const [bx, by] = corners[fan[3]];
	const long = Math.hypot(bx - ax, by - ay) || 1;
	for (const slot of [fan[1], fan[2]]) {
		const [x, y] = corners[slot];
		if (slot !== fan[0] && slot !== fan[3]) nearness[slot] += (bend * Math.abs((bx - ax) * (y - ay) - (by - ay) * (x - ax))) / long;
	}
}

function hangShards({ coarse, fine, height }: CutWord, lamp: Vector, eye: Vector, { shardSize, scatter }: Look) {
	const dice = createDice(21);
	const cuts = [...coarse, ...fine];
	const shards = new Float32Array(cuts.length * SHARD_FLOATS);
	const wires: number[] = [];
	const spread = scatter * 0.57;
	const grow = 1 + (shardSize - 1) * 0.4;
	const wiredEvery = Math.ceil(coarse.length / WIRES_ON_COARSE);
	cuts.forEach(({ corners, middle }: Cut, index) => {
		const isCoarse = index < coarse.length;
		const start = index * SHARD_FLOATS;
		const depth = Math.min(0.78, Math.max(0.24, MIDDLE - 0.01 + (dice() - 0.5) * spread));
		const place: Vector = [lamp[0] + (middle[0] - lamp[0]) * depth, lamp[1] + (middle[1] - lamp[1]) * depth, lamp[2] * (1 - depth)];
		const normal = leanAt(place, lamp, eye, dice);
		const away = dot(normal, minus(place, lamp));
		const grown = corners.map(([x, y]): Point => [middle[0] + (x - middle[0]) * grow, middle[1] + (y - middle[1]) * grow]);
		const nearness = grown.map(([x, y]) => dot(normal, minus([x, y, 0], lamp)) / away);
		const fan = FAN[corners.length];
		if (dice() < (isCoarse ? 0.55 : 0.3) && corners.length > 3) bendSheet(nearness, grown, fan, (dice() - 0.5) * 26);
		const above = lamp[1] - height * (0.62 + 0.4 * dice());
		const depths = nearness.map((near, i) => Math.min(NEAREST, Math.max(FARTHEST, (lamp[1] - grown[i][1]) / above, near)));
		fan.forEach((corner, slot) => shards.set([grown[corner][0], grown[corner][1], depths[corner]], start + slot * 3));
		const isSteel = dice() < 0.42;
		const swayBy = 0.08 + 0.16 * dice();
		const cycles = 3 + Math.floor(dice() * 7);
		const gear = GEARS[Math.floor(dice() * GEARS.length)];
		shards.set([swayBy, cycles, dice() * Math.PI * 2, gear, isSteel ? 1 : 0, isSteel ? 0.5 : 0.28 + 0.2 * dice(), 0.7 + 0.5 * dice(), dice()], start + 18);

		const [from, to] = [fan[0], fan[3]];
		const hook = 2 / (depths[from] + depths[to]);
		const [x, y, z] = [0, 1, 2].map((i) => (i < 2 ? lamp[i] + ((grown[from][i] + grown[to][i]) / 2 - lamp[i]) * hook : lamp[2] * (1 - hook)));
		const shine = 0.08 + 1.8 * dice() ** 5;
		const isWired = isCoarse ? index % wiredEvery === 0 : dice() < WIRES_ON_FINE / fine.length;
		if (isWired) wires.push(x, y, z, 0.00015, x, lamp[1] + FRAME_RISE, z, ON_PIECE, 0, shine, 0, 0);
	});
	return { shards, wires: new Float32Array(wires) };
}

function weldFrame(lamp: Vector) {
	const rods: number[] = [];
	const x = lamp[0] * (1 - MIDDLE);
	const y = lamp[1] + FRAME_RISE;
	const z = lamp[2] * (1 - MIDDLE);
	const weld = (from: Vector, to: Vector, radius: number, tone: number, isCord = 0) => rods.push(...from, radius, ...to, ON_FRAME, isCord, tone, tone * 0.96, tone * 0.9);
	const bars = (count: number, bar: (at: number, radius: number) => void) => {
		for (let i = 0; i <= count; i++) bar((2 * i) / count - 1, i % count ? 0.0013 : 0.0036);
	};
	bars(12, (at, radius) => weld([x + at * FRAME_HALF_WIDTH, y, z - FRAME_HALF_DEPTH], [x + at * FRAME_HALF_WIDTH, y, z + FRAME_HALF_DEPTH], radius, 0.07));
	bars(6, (at, radius) => weld([x - FRAME_HALF_WIDTH, y, z + at * FRAME_HALF_DEPTH], [x + FRAME_HALF_WIDTH, y, z + at * FRAME_HALF_DEPTH], radius, 0.07));
	for (const [sideX, sideZ] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) weld([x + sideX * FRAME_HALF_WIDTH, y, z + sideZ * FRAME_HALF_DEPTH], [x, y + 0.34, z], 0.0011, 0.12);
	weld([x, y + 0.34, z], [x, y + 9, z], 0.0016, 0.1);
	weld([lamp[0], lamp[1] + 0.085, lamp[2]], [lamp[0], lamp[1] + CORD, lamp[2]], 0.0035, 0.03, 1);
	weld([lamp[0], lamp[1] + CORD, lamp[2]], [lamp[0], lamp[1] + 9, lamp[2]], 0.0035, 0.03, 1);
	return new Float32Array(rods);
}

function hangCloud(cut: CutWord, look: Look, side: number): Cloud {
	const lamp: Vector = [LAMP_ASIDE * side, cut.height / 2 + LAMP_RISE, LAMP_DEPTH];
	return { ...hangShards(cut, lamp, [-0.2 * side, 0.3, EYE_DEPTH], look), frame: weldFrame(lamp), coarse: cut.coarse.length, lamp, wordHeight: cut.height };
}

export function createWorkshop() {
	let cutting: Generator<void, CutWord> | null = null;
	let cut: CutWord | null = null;
	let cloud: Cloud | null = null;
	let cutFor = "";
	let hungFor = "";
	return {
		isBusy: () => cutting !== null,
		work(look: Look, side: number, mustFinish = false) {
			const until = mustFinish ? Infinity : performance.now() + LONGEST_STEP;
			const word = `${look.shardCount} ${look.word}`;
			if (word !== cutFor) cutting = cutWord(look.word, look.shardCount);
			cutFor = word;
			while (cutting && performance.now() < until) {
				const step = cutting.next();
				if (!step.done) continue;
				cut = step.value;
				cutting = null;
				hungFor = "";
			}
			const spread = `${look.shardSize} ${look.scatter} ${side}`;
			if (cut && !cutting && spread !== hungFor) {
				hungFor = spread;
				cloud = hangCloud(cut, look, side);
			}
			return cloud;
		},
	};
}
