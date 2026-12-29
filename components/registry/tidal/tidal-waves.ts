export const TILES = [353, 37.3, 4.31];
export const WAVES = 48;
export const GRID = 160;
export const LAP = 480;
export const TURN = 0.61;

export const SWELL_HEADING = 0.35;
export const WIND = { x: 8.6, z: 2.6 };
export const RING = { many: 3, wave: 1.15, start: 0.8, swift: 4.6, near: 0.04, least: 0.4, most: 1.7 };
export const LIP = { narrow: 2.9, lean: 0.3, pinch: 0.11, calm: 0.17 };

const GRAVITY = 9.81;
const FULL_TURN = Math.PI * 2;
const HALF = WAVES / 2;
const LOUD = 0.0544;
const STRIDE = 0x6d2b79f5;
const ROWS_AT_ONCE = 16;

interface System {
	height: number;
	length: number;
	heading: number;
	focus: number;
	peak: number;
}

const SYSTEMS: System[] = [
	{ height: 3.1, length: 52, heading: SWELL_HEADING, focus: 12, peak: 4 },
	{ height: 1.3, length: 19, heading: -0.95, focus: 4, peak: 3.3 },
];

export function dice(seed: number, skipped = 0) {
	let state = (seed + skipped * STRIDE) >>> 0;
	return () => {
		state = (state + STRIDE) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), state | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

const rateOf = (k: number) => Math.sqrt(GRAVITY * k);

function energyAt({ length, peak }: System, rate: number) {
	const top = rateOf(FULL_TURN / length);
	const width = (rate > top ? 0.09 : 0.07) * top;
	return rate ** -5 * Math.exp(-1.25 * (top / rate) ** 4) * peak ** Math.exp(-((rate - top) ** 2) / (2 * width * width));
}

function totalEnergy(system: System) {
	const top = rateOf(FULL_TURN / system.length);
	let sum = 0;
	for (let i = 0; i < 400; i++) sum += energyAt(system, top * (0.5 + (i + 0.5) * 0.02)) * top * 0.02;
	return sum;
}

function densityOf(system: System) {
	const top = rateOf(FULL_TURN / system.length);
	const scale = (system.height / 4) ** 2 / totalEnergy(system);
	return (k: number, heading: number) => {
		const rate = rateOf(k);
		const focus = Math.max(1.4, system.focus * Math.min(1, top / rate) ** 1.6);
		const around = Math.sqrt((4 * Math.PI) / (focus + 0.27));
		const spread = Math.abs(Math.cos((heading - system.heading) / 2)) ** (2 * focus);
		return (scale * energyAt(system, rate) * spread * 0.5 * Math.sqrt(GRAVITY / k)) / (k * around);
	};
}

const rolled = TILES.map(() => ({ rows: 0, seeds: new Float32Array(WAVES * WAVES * 4) }));
let densities: ReturnType<typeof densityOf>[] | null = null;

export function rollSeeds(layer: number) {
	const { rows, seeds } = rolled[layer];
	if (rows === WAVES) return true;
	const random = dice(7, (layer * WAVES + rows) * WAVES * 2);
	const [swell, chop] = (densities ??= SYSTEMS.map(densityOf));
	const step = FULL_TURN / TILES[layer];
	const low = layer === 0 ? 0 : (HALF * FULL_TURN) / TILES[layer - 1];
	for (let i = rows * WAVES; i < (rows + ROWS_AT_ONCE) * WAVES; i++) {
		const across = ((i % WAVES) - HALF) * step;
		const along = (Math.floor(i / WAVES) - HALF) * step;
		const k = Math.hypot(across, along);
		const luck = Math.sqrt(-Math.log(Math.max(random(), 1e-6)));
		const phase = random() * FULL_TURN;
		if (k <= low || k > HALF * step) continue;
		const heading = Math.atan2(across, along) + TURN;
		const size = Math.sqrt(2 * (swell(k, heading) + chop(k, heading))) * step * luck;
		seeds[i * 4] = size * Math.cos(phase);
		seeds[i * 4 + 1] = size * Math.sin(phase);
		seeds[i * 4 + 2] = Math.round((rateOf(k) * LAP) / FULL_TURN);
	}
	rolled[layer].rows += ROWS_AT_ONCE;
	return rolled[layer].rows === WAVES;
}

export function seedsOf(layer: number) {
	while (!rollSeeds(layer));
	return rolled[layer].seeds;
}

export function loudest() {
	const seeds = seedsOf(0);
	const step = FULL_TURN / TILES[0];
	const [cos, sin] = [Math.cos(TURN), Math.sin(TURN)];
	const loud = Array.from({ length: WAVES * WAVES }, (_, i) => i).filter((i) => Math.hypot(seeds[i * 4], seeds[i * 4 + 1]) > LOUD);
	const each = (read: (across: number, along: number, i: number) => number) => Float64Array.from(loud, (i) => read(((i % WAVES) - HALF) * step, (Math.floor(i / WAVES) - HALF) * step, i));
	return {
		size: each((_x, _z, i) => Math.hypot(seeds[i * 4], seeds[i * 4 + 1])),
		phase: each((_x, _z, i) => Math.atan2(seeds[i * 4 + 1], seeds[i * 4])),
		laps: each((_x, _z, i) => seeds[i * 4 + 2]),
		x: each((across, along) => across * cos + along * sin),
		z: each((across, along) => along * cos - across * sin),
		reach: each((across, along, i) => Math.hypot(seeds[i * 4], seeds[i * 4 + 1]) / Math.hypot(across, along)),
	};
}
