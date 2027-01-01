export type Vector = [number, number, number];

export const BLOSSOM_STRIDE = 24;

export const TAU = Math.PI * 2;
const DEGREE = Math.PI / 180;
const TRUNK_HEIGHT = 2.25;
export const NODE = 5;

export const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
export const mix = (from: number, to: number, t: number) => from + (to - from) * t;
export const smooth = (from: number, to: number, value: number) => {
	const t = clamp((value - from) / (to - from), 0, 1);
	return t * t * (3 - 2 * t);
};
export const unit = ([x, y, z]: Vector): Vector => {
	const long = Math.hypot(x, y, z);
	return [x / long, y / long, z / long];
};
export const cross = (a: Vector, b: Vector): Vector => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

type Dice = () => number;

export function dice(seed: number): Dice {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

function hash(x: number, y: number, z: number) {
	let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
	h = Math.imul(h ^ (h >>> 13), 1274126177);
	return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise(x: number, y: number, z: number) {
	const ix = Math.floor(x);
	const iy = Math.floor(y);
	const iz = Math.floor(z);
	const fx = smooth(0, 1, x - ix);
	const fy = smooth(0, 1, y - iy);
	const fz = smooth(0, 1, z - iz);
	const row = (dy: number, dz: number) => mix(hash(ix, iy + dy, iz + dz), hash(ix + 1, iy + dy, iz + dz), fx);
	return mix(mix(row(0, 0), row(1, 0), fy), mix(row(0, 1), row(1, 1), fy), fz);
}

interface Habit {
	step: number;
	wander: number;
	kick: number;
	first: number;
	gap: [number, number];
	fork: [number, number];
	lift: [number, number];
	tip: [number, number];
	reach: (left: number, roll: Dice) => number;
	thick: number;
	flex: number;
}

const HABITS: Habit[] = [
	{
		step: 0.16,
		wander: 0.42,
		kick: 0.1,
		first: 0.9,
		gap: [0.23, 0.46],
		fork: [36, 76],
		lift: [0, 34],
		tip: [-26, 22],
		reach: (left, roll) => (0.72 + 0.3 * left) * mix(0.65, 1.2, roll()),
		thick: 0.036,
		flex: 0.3,
	},
	{
		step: 0.12,
		wander: 0.62,
		kick: 0.2,
		first: 0.22,
		gap: [0.17, 0.31],
		fork: [32, 68],
		lift: [-14, 48],
		tip: [0, 48],
		reach: (left, roll) => (0.26 + 0.32 * left) * mix(0.7, 1.25, roll()),
		thick: 0.013,
		flex: 0.32,
	},
	{
		step: 0.12,
		wander: 0.8,
		kick: 0.26,
		first: 0.08,
		gap: [0.14, 0.25],
		fork: [30, 64],
		lift: [-16, 50],
		tip: [10, 62],
		reach: (left, roll) => (0.12 + 0.24 * left) * mix(0.7, 1.3, roll()),
		thick: 0.0056,
		flex: 0.24,
	},
];
const TWIG = HABITS.length;

interface Shoot {
	level: number;
	parent: Stem | null;
	x: number;
	y: number;
	z: number;
	turn: number;
	bend: number;
	rise: number;
	climb: number;
	tip: number;
	length: number;
	radius: number;
	flex: number;
	splits: number;
	inside: number;
	flare: number;
	from: number;
	end?: Vector;
}

export interface Stem extends Shoot {
	nodes: Float32Array;
	count: number;
}

interface Site {
	at: number;
	side: number;
	split: boolean;
}

interface Limb {
	on: number;
	from: number;
	turn: number;
	rise: number;
	end: Vector;
	radius: number;
}

const TRUNK = -1;
const LIMBS: Limb[] = [
	{ on: TRUNK, from: 1.5, turn: 172, rise: 50, end: [-6.7, 5.5, 0.9], radius: 0.2 },
	{ on: TRUNK, from: 1.72, turn: 4, rise: 46, end: [6.4, 4.5, -0.7], radius: 0.18 },
	{ on: TRUNK, from: 1.8, turn: -150, rise: 76, end: [-1.1, 7.8, -0.6], radius: 0.18 },
	{ on: 0, from: 0.85, turn: 118, rise: 52, end: [-3.1, 4.25, 3.9], radius: 0.12 },
	{ on: 0, from: 1.5, turn: -128, rise: 56, end: [-4.1, 6.1, -4.8], radius: 0.13 },
	{ on: 0, from: 2.5, turn: 160, rise: 66, end: [-4.3, 6.9, -0.9], radius: 0.1 },
	{ on: 1, from: 0.7, turn: 48, rise: 56, end: [3.6, 4.4, 3.5], radius: 0.115 },
	{ on: 1, from: 1.15, turn: -56, rise: 50, end: [3.6, 5.7, -5.4], radius: 0.13 },
	{ on: 2, from: 0.6, turn: -88, rise: 58, end: [0.5, 6.3, -4.4], radius: 0.12 },
];

interface Sprout {
	on: number;
	from: number;
	turn: number;
}

const SPROUTS: Sprout[] = [
	{ on: TRUNK, from: 1.24, turn: 88 },
	{ on: 0, from: 0.95, turn: 82 },
	{ on: 4, from: 0.7, turn: 100 },
	{ on: TRUNK, from: 0.9, turn: -76 },
	{ on: 1, from: 0.8, turn: -64 },
];

const SPUR_GAP = [0.09, 0.3] as const;
const SPURS_UNTIL = 0.66;
const SHOOTS = 0.17;
const OLD_WOOD = 0.02;

const FORK_X = -0.4;
export const trunkX = (height: number) => FORK_X * smooth(0, 1, height / TRUNK_HEIGHT) + 0.06 * Math.sin(height * 2.4);
export const trunkZ = (height: number) => 0.07 * Math.sin(height * 1.8 + 0.6) - 0.04;
export const trunkRadius = (height: number) => (0.32 - 0.02 * smooth(0.2, 1.2, height)) * Math.sqrt(Math.max(1 - Math.max((height - 1.3) / 0.84, 0) ** 2, 0.0001));

const lowest = (x: number, z: number) => 2.8 + 0.58 * Math.max(-x - 1, 0) * smooth(3.6, 1.8, z) + 0.16 * Math.max(-z - 2, 0);
const highest = (x: number, z: number) => 8.2 - 0.05 * (x * x + z * z);
const vigor = (x: number, y: number, z: number) => smooth(0.8, 3.4, Math.hypot(x - FORK_X, 0.8 * (y - 2.2), z));

function sitesOf({ level, length, splits }: Shoot, roll: Dice) {
	if (level === TWIG) return [];
	const { first, gap } = HABITS[level];
	const sites: Site[] = [];
	let side = roll() < 0.5 ? 1 : -1;
	for (let at = first * mix(0.8, 1.2, roll()); at < length * 0.97; at += mix(gap[0], gap[1], roll())) {
		sites.push({ at, side, split: false });
		side = roll() < 0.86 ? -side : side;
	}
	for (let i = 0; i < splits; i++) sites.push({ at: length * mix(0.2 + 0.3 * i, 0.36 + 0.3 * i, roll()), side: i % 2 ? 1 : -1, split: true });
	return sites.sort((a, b) => a.at - b.at);
}

function extend(shoot: Shoot, sites: Site[], roll: Dice): Stem {
	const { step, wander, kick, flex } = HABITS[Math.min(shoot.level, TWIG - 1)];
	const count = Math.max(Math.round(shoot.length / step), 1) + 1;
	const stride = shoot.length / (count - 1);
	const nodes = new Float32Array(count * NODE);
	const slow = roll() * TAU;
	const quick = roll() * TAU;
	const bow = roll() * TAU;
	const point = shoot.level === 0 ? 0.007 : shoot.radius * 0.2;
	let { x, y, z, turn, bend } = shoot;
	let rise = shoot.rise * DEGREE;
	let body = shoot.radius;
	let slimmer = body;
	let site = 0;
	const neck = shoot.inside * 1.15;
	for (let i = 0; i < count; i++) {
		const t = i / (count - 1);
		const along = i * stride;
		nodes[i * NODE] = x;
		nodes[i * NODE + 1] = y;
		nodes[i * NODE + 2] = z;
		nodes[i * NODE + 3] = (point + (body - point) * Math.pow(1 - t, 0.85)) * (1 + shoot.flare * (along / neck) * Math.exp(1 - along / neck));
		nodes[i * NODE + 4] = Math.min(shoot.flex + flex * Math.pow(t, 1.4) * (shoot.level === 0 ? 0.8 : shoot.length / (shoot.length + 0.4)), 1);
		turn += stride * wander * (Math.cos(along * 1.5 + slow) + 0.8 * Math.cos(along * 4.3 + quick));
		const veer = bend * (1 - Math.exp(-stride * 3.2));
		turn += veer;
		bend -= veer;
		body += (slimmer - body) * (1 - Math.exp(-stride * 3.6));
		for (; site < sites.length && sites[site].at < along + stride; site++) {
			turn -= sites[site].side * mix(0.4, 1.4, roll()) * (sites[site].split ? 0.3 : kick);
			if (sites[site].split) slimmer *= 0.8;
		}
		const goal = mix(shoot.climb, shoot.tip, smooth(0, 1, t)) * DEGREE + 0.3 * wander * Math.sin(along * 2.6 + bow);
		const held = y < lowest(x, z) ? 0.5 : 0;
		const pressed = y > highest(x, z) ? 0.5 : 0;
		if (shoot.end) {
			const [ex, ey, ez] = [shoot.end[0] - x, shoot.end[1] - y, shoot.end[2] - z];
			const pull = (1 - Math.exp(-stride * mix(0.12, 1.7, t))) * smooth(0.7, 1.6, Math.hypot(ex, ey, ez));
			const aside = Math.atan2(ez, ex) - turn;
			turn += Math.atan2(Math.sin(aside), Math.cos(aside)) * pull;
			rise += (Math.atan2(ey, Math.hypot(ex, ez)) + 0.24 * Math.sin(along * 1.9 + bow) - rise) * pull;
		} else rise += (goal + held - pressed - rise) * (1 - Math.exp(-stride * (shoot.level === 0 ? 2.6 : 5)));
		x += Math.cos(turn) * Math.cos(rise) * stride;
		y += Math.sin(rise) * stride;
		z += Math.sin(turn) * Math.cos(rise) * stride;
	}
	return { ...shoot, nodes, count };
}

function rootOn({ nodes, count, length }: Stem, at: number) {
	const place = (at / length) * (count - 1);
	const i = Math.min(Math.floor(place), count - 2) * NODE;
	const t = place - Math.floor(place);
	const read = (k: number) => mix(nodes[i + k], nodes[i + NODE + k], t);
	return { i, x: read(0), y: read(1), z: read(2), inside: read(3), flex: read(4) };
}

const footing = (on: number, from: number, limbs: Stem[]) => (on === TRUNK ? { x: trunkX(from), y: from, z: trunkZ(from), flex: 0, inside: trunkRadius(from) } : rootOn(limbs[on], from));

function branchOff(stem: Stem, { at, side, split }: Site, roll: Dice): Shoot {
	const { nodes, length, level } = stem;
	const { fork, lift, tip, reach, thick } = HABITS[level];
	const { i, ...place } = rootOn(stem, at);
	const root = { ...place, from: at };
	const dx = nodes[i + NODE] - nodes[i];
	const dy = nodes[i + NODE + 1] - nodes[i + 1];
	const dz = nodes[i + NODE + 2] - nodes[i + 2];
	const heading = Math.atan2(dz, dx);
	const left = length - at;
	if (split) {
		const rise = Math.atan2(dy, Math.hypot(dx, dz)) / DEGREE;
		return {
			...root,
			parent: stem,
			level,
			splits: 0,
			turn: heading + side * 5 * DEGREE,
			bend: side * mix(26, 46, roll()) * DEGREE,
			rise,
			climb: rise + mix(-10, 28, roll()),
			tip: stem.tip + mix(-4, 16, roll()),
			length: left * mix(0.72, 0.98, roll()),
			radius: root.inside * 0.78,
			flare: 0,
		};
	}
	const upright = level === 0 && roll() < 0.34;
	const long = reach(left, roll) * (upright ? 0.9 : 1);
	const climb = upright ? mix(46, 80, roll()) : mix(lift[0], lift[1], roll());
	return {
		...root,
		parent: stem,
		level: level + 1,
		splits: 0,
		turn: heading + side * mix(fork[0], fork[1], roll()) * DEGREE,
		bend: 0,
		rise: climb,
		climb,
		flare: 0.42,
		tip: upright ? mix(16, 56, roll()) : mix(tip[0], tip[1], roll()),
		length: long,
		radius: Math.min(root.inside * 0.62, thick * mix(0.4, 1.1, clamp(long / reach(length * 0.8, () => 0.5), 0, 1))),
	};
}

function spurOn(limb: Stem, at: number, roll: Dice): Shoot {
	const { i, ...root } = rootOn(limb, at);
	const { nodes } = limb;
	const heading = Math.atan2(nodes[i + NODE + 2] - nodes[i + 2], nodes[i + NODE] - nodes[i]);
	const isShoot = roll() < SHOOTS;
	const rise = mix(isShoot ? 10 : -42, 78, Math.sqrt(roll()));
	return {
		...root,
		parent: limb,
		level: isShoot ? TWIG - 1 : TWIG,
		turn: heading + (roll() < 0.5 ? -1 : 1) * mix(40, 125, roll()) * DEGREE,
		bend: 0,
		rise,
		climb: rise,
		tip: rise + mix(-30, 20, roll()),
		length: root.inside + (isShoot ? mix(0.4, 0.95, roll()) : mix(0.1, 0.36, roll() * roll())),
		radius: isShoot ? 0.0085 : 0.0055,
		flex: Math.max(root.flex, 0.1),
		splits: 0,
		flare: 0,
		from: at,
	};
}

const STEMS_A_SLICE = 24;

export function* growStems(seed: number): Generator<void, Stem[]> {
	const roll = dice(seed * 7919 + 11);
	const stems: Stem[] = [];
	const grow = function* (shoot: Shoot, roll: Dice, always = false): Generator<void, void> {
		const sites = sitesOf(shoot, roll);
		const stem = extend(shoot, sites, roll);
		stems.push(stem);
		if (stems.length % STEMS_A_SLICE === 0) yield;
		for (const site of sites) {
			const next = branchOff(stem, site, roll);
			if (always || site.split || roll() < mix(0.12, 1, vigor(next.x, next.y, next.z))) yield* grow(next, roll, always);
		}
	};
	const loose = seed === 1 ? 0 : 1;
	const limbs: Stem[] = [];
	for (const limb of LIMBS) {
		const { x, y, z, flex, inside } = footing(limb.on, limb.from, limbs);
		const first = stems.length;
		const swing = loose * mix(-0.5, 0.5, roll());
		const reach = 1 + loose * mix(-0.16, 0.1, roll());
		const [ex, ey, ez] = limb.end;
		const end: Vector = [(ex * Math.cos(swing) - ez * Math.sin(swing)) * reach, ey + loose * mix(-0.6, 0.7, roll()), (ex * Math.sin(swing) + ez * Math.cos(swing)) * reach];
		yield* grow({
			level: 0,
			parent: limb.on === TRUNK ? null : limbs[limb.on],
			x,
			y,
			z,
			turn: limb.turn * DEGREE + swing,
			bend: 0,
			rise: limb.rise,
			climb: limb.rise,
			flare: 0.3,
			tip: 12,
			end,
			length: Math.hypot(end[0] - x, end[1] - y, end[2] - z) * 1.13,
			radius: limb.radius,
			flex,
			splits: 2,
			inside,
			from: limb.from,
		}, roll);
		limbs.push(stems[first]);
	}
	for (const { on, from, turn } of SPROUTS) {
		const { x, y, z, flex, inside } = footing(on, from, limbs);
		yield* grow({
			level: TWIG,
			parent: limbs[on] ?? null,
			x,
			y,
			z,
			turn: (turn + loose * mix(-70, 70, roll())) * DEGREE,
			bend: 0,
			rise: 12,
			climb: 4,
			tip: 0,
			length: inside + mix(0.2, 0.28, roll()),
			radius: 0.006,
			flex: Math.max(flex, 0.1),
			splits: 0,
			inside,
			flare: 0,
			from,
		}, roll);
	}
	const chance = dice(seed * 6151 + 29);
	for (const limb of stems.filter(({ level }) => level === 0)) {
		for (let at = mix(0.25, 0.5, chance()); at < limb.length * SPURS_UNTIL; at += mix(SPUR_GAP[0], SPUR_GAP[1], chance())) yield* grow(spurOn(limb, at, chance), chance, true);
	}
	return stems;
}

interface Buds {
	at: Float32Array;
	flex: Float32Array;
	order: Uint32Array;
	count: number;
}

function tipsFirst(isTip: Uint8Array, count: number, roll: Dice) {
	const order = new Uint32Array(count).map((_, i) => i);
	for (let i = count - 1; i > 0; i--) {
		const j = Math.floor(roll() * (i + 1));
		const held = order[i];
		order[i] = order[j];
		order[j] = held;
	}
	for (let i = 0, front = 0; i < count; i++) {
		if (!isTip[order[i]]) continue;
		const held = order[front];
		order[front++] = order[i];
		order[i] = held;
	}
	return order;
}

const TAPERED = 3;

function prune(stems: Stem[], inBloom: Map<Stem, number>) {
	for (let n = stems.length - 1; n >= 0; n--) {
		const stem = stems[n];
		const { nodes, length, count, parent, from } = stem;
		const reach = Math.min(inBloom.get(stem) ?? 0, length);
		if (reach === 0 && stem.level > 0) {
			stems.splice(n, 1);
			continue;
		}
		if (parent) inBloom.set(parent, Math.max(inBloom.get(parent) ?? 0, from));
		const stride = length / (count - 1);
		const last = clamp(Math.ceil(reach / stride), 1, count - 1);
		const share = reach / stride - last + 1;
		for (let k = 0; k < NODE; k++) nodes[last * NODE + k] = mix(nodes[(last - 1) * NODE + k], nodes[last * NODE + k], share);
		for (let i = Math.max(last - TAPERED + 1, 1); i <= last; i++) nodes[i * NODE + 3] *= mix(0.3, 1, (last - i) / TAPERED);
		stem.count = last + 1;
		stem.length = reach;
	}
}

const MOST_CLUSTERS = 24000;
const SPACING = [0.17, 0.088, 0.072, 0.064];

export function* setBuds(stems: Stem[], seed: number): Generator<void, Buds> {
	const roll = dice(seed * 104729 + 5);
	const at = new Float32Array(MOST_CLUSTERS * 3);
	const flex = new Float32Array(MOST_CLUSTERS);
	const isTip = new Uint8Array(MOST_CLUSTERS);
	const inBloom = new Map<Stem, number>();
	let count = 0;
	let work = 0;
	for (const stem of stems) {
		const { level, nodes, count: size, length, radius, inside } = stem;
		const first = count;
		let last = 0;
		const onOldWood = level === TWIG && inside > OLD_WOOD;
		const from = level === 0 ? length * 0.46 : level === 1 ? 0.28 : onOldWood ? mix(inside, length, 0.42) : Math.max(inside + 0.02, 0.04);
		const gap = onOldWood ? 0.036 : SPACING[level];
		for (let s = from + roll() * gap; s <= length + 0.02; s += gap * mix(0.7, 1.35, roll())) {
			const place = Math.min(s / length, 1) * (size - 1);
			const i = Math.min(Math.floor(place), size - 2) * NODE;
			const t = place - i / NODE;
			const x = mix(nodes[i], nodes[i + NODE], t);
			const y = mix(nodes[i + 1], nodes[i + NODE + 1], t);
			const z = mix(nodes[i + 2], nodes[i + NODE + 2], t);
			const mass = noise(x * 0.85 + 31, y * 0.95 + 17, z * 0.85 + 53);
			if (!onOldWood && mass < 0.33 && roll() > mass * 2) continue;
			if (count === MOST_CLUSTERS) break;
			const round = roll() * TAU;
			const off = radius * (1 - s / length) + mix(0.015, 0.05, roll());
			at[count * 3] = x + Math.cos(round) * off;
			at[count * 3 + 1] = y + Math.sin(round) * off * 0.8 - 0.012;
			at[count * 3 + 2] = z + Math.sin(round * 1.7) * off;
			flex[count] = mix(nodes[i + 4], nodes[i + NODE + 4], t);
			count++;
			last = s;
		}
		if (count > first) isTip[count - 1] = 1;
		inBloom.set(stem, last);
		if (++work % (2 * STEMS_A_SLICE) === 0) yield;
	}
	prune(stems, inBloom);
	return { at, flex, count, order: tipsFirst(isTip, count, roll) };
}

const MOST_SPRIGS = 9000;
const SPRIG_GAP = [0, 0.2, 0.17, 0];
const PAST_TIP = 0.03;
const SCATTER = 0.05;
const leafy = (x: number, y: number, z: number) => noise(x * 0.8 + 7, y * 0.85 + 3, z * 0.8 + 11);

export function* setLeaves(stems: Stem[], seed: number): Generator<void, Buds> {
	const roll = dice(seed * 49999 + 13);
	const at = new Float32Array(MOST_SPRIGS * 3);
	const flex = new Float32Array(MOST_SPRIGS);
	const turn = new Float32Array(MOST_SPRIGS);
	let count = 0;
	let work = 0;
	for (const { level, nodes, count: size, length, inside } of stems) {
		const sprout = (s: number) => {
			const place = clamp(s / length, 0, 1) * (size - 1);
			const i = Math.min(Math.floor(place), size - 2) * NODE;
			const t = (s / length) * (size - 1) - i / NODE;
			for (let k = 0; k < 3; k++) at[count * 3 + k] = nodes[i + k] + (nodes[i + NODE + k] - nodes[i + k]) * t + SCATTER * (roll() - 0.5);
			flex[count] = mix(nodes[i + 4], nodes[i + NODE + 4], Math.min(t, 1));
			turn[count] = level === TWIG && inside > OLD_WOOD ? 2 : leafy(at[count * 3], at[count * 3 + 1], at[count * 3 + 2]) + 0.4 * roll();
			count++;
		};
		const gap = SPRIG_GAP[level];
		for (let s = 0.24 + roll() * gap; gap > 0 && s < length - 0.1 && count < MOST_SPRIGS; s += gap * mix(0.6, 1.5, roll())) sprout(s);
		if (level > 0 && count < MOST_SPRIGS) sprout(length + PAST_TIP);
		if (++work % (2 * STEMS_A_SLICE) === 0) yield;
	}
	return { at, flex, count, order: new Uint32Array(count).map((_, i) => i).sort((a, b) => turn[b] - turn[a]) };
}

const CELL = 0.28;
const GRID_X = 60;
const GRID_Y = 34;
const GRID_LOW = 0.1;

export type Shade = (x: number, y: number, z: number, toward: Vector, reach: number, first: number) => number;

export function* shadeGrid({ at, count }: Buds, stems: Stem[]): Generator<void, Shade> {
	const cells = new Float32Array(GRID_X * GRID_Y * GRID_X);
	const cellAt = (x: number, y: number, z: number) => {
		const i = Math.floor(x / CELL) + GRID_X / 2;
		const j = Math.floor((y - GRID_LOW) / CELL);
		const k = Math.floor(z / CELL) + GRID_X / 2;
		return i < 0 || j < 0 || k < 0 || i >= GRID_X || j >= GRID_Y || k >= GRID_X ? -1 : (k * GRID_Y + j) * GRID_X + i;
	};
	const each = (0.0085 * 0.8) / (CELL * CELL * CELL);
	for (let n = 0; n < count; n++) {
		const cell = cellAt(at[n * 3], at[n * 3 + 1], at[n * 3 + 2]);
		if (cell >= 0) cells[cell] += each;
	}
	yield;
	for (const { nodes, count: size, length } of stems) {
		const long = length / (size - 1);
		for (let i = 0; i < size * NODE; i += NODE) {
			const cell = cellAt(nodes[i], nodes[i + 1], nodes[i + 2]);
			if (cell >= 0 && nodes[i + 3] > 0.03) cells[cell] += (5 * nodes[i + 3] * long) / (CELL * CELL * CELL);
		}
	}
	yield;
	for (let height = GRID_LOW; height < TRUNK_HEIGHT; height += CELL / 2) {
		for (let k = 0; k < 9; k++) {
			const cell = cellAt(trunkX(height) + 0.2 * ((k % 3) - 1), height, trunkZ(height) + 0.2 * (Math.floor(k / 3) - 1));
			if (cell >= 0) cells[cell] += 3;
		}
	}
	return (x, y, z, toward, reach, first) => {
		const stride = CELL * 0.9;
		let depth = 0;
		for (let s = first; s < reach; s += stride) {
			const cell = cellAt(x + toward[0] * s, y + toward[1] * s, z + toward[2] * s);
			if (cell >= 0) depth += cells[cell] * stride;
		}
		return depth;
	};
}

const SKY_WAYS: Vector[] = [
	[0, 1, 0],
	[0.75, 0.66, 0],
	[-0.37, 0.66, 0.65],
	[-0.37, 0.66, -0.65],
];

export const sunAt = (shade: Shade, sun: Vector, x: number, y: number, z: number, from = 0.14) => Math.exp(-0.9 * shade(x, y, z, sun, 5, from));
export const skyAt = (shade: Shade, x: number, y: number, z: number) => {
	let open = 0;
	for (const way of SKY_WAYS) open += Math.exp(-1.4 * shade(x, y, z, way, 2.6, 0.14));
	return open / SKY_WAYS.length;
};

const BLOSSOMS_A_SLICE = 180;
export const FIRST_LEAF = 12;
const KINDS = 16;

export function* dress({ at, flex, order, count }: Buds, packed: ArrayBuffer, first: number, shade: Shade, sun: Vector, seed: number): Generator<void, void> {
	const roll = dice(seed * 15485863 + 3);
	const isLeaf = first > 0;
	const floats = new Float32Array(packed, first * BLOSSOM_STRIDE);
	const bytes = new Uint8Array(packed, first * BLOSSOM_STRIDE);
	for (let n = 0; n < count; n++) {
		const from = order[n];
		const x = at[from * 3];
		const y = at[from * 3 + 1];
		const z = at[from * 3 + 2];
		const f = n * (BLOSSOM_STRIDE / 4);
		const b = n * BLOSSOM_STRIDE + 16;
		floats[f] = x;
		floats[f + 1] = y;
		floats[f + 2] = z;
		floats[f + 3] = isLeaf ? mix(0.085, 0.13, roll()) : mix(0.07, 0.104, roll() * roll()) + 0.006 * roll();
		bytes[b] = 255 * sunAt(shade, sun, x, y, z);
		bytes[b + 1] = 255 * skyAt(shade, x, y, z);
		bytes[b + 2] = 255 * flex[from];
		bytes[b + 3] = 255 * clamp(Math.hypot(x, y - 2, z) / 8.5 + 0.16 * (roll() - 0.5), 0, 1);
		bytes[b + 4] = isLeaf ? FIRST_LEAF + Math.floor(roll() * (KINDS - FIRST_LEAF)) : Math.floor(roll() * FIRST_LEAF);
		bytes[b + 5] = 256 * roll();
		bytes[b + 6] = 256 * roll();
		bytes[b + 7] = (255 * (n + 0.5)) / count;
		if (n % BLOSSOMS_A_SLICE === 0) yield;
	}
}
