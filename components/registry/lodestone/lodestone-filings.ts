import { cellAt, clamp, inkAt, mapField, rasterize, weighPlaces, type Grid, type Lettering, type Raster } from "./lodestone-letters";

export type Sheet = { width: number; height: number; ratio: number };
export type Recipe = { axis: number; density: number; needle: number };
export type Beginning = { before: Filings | null; isNewWord: boolean; calledTo: number };
export type Filings = {
	lettering: Lettering;
	sheet: Sheet;
	recipe: Recipe;
	unit: number;
	width: number;
	height: number;
	way: number;
	growth: number;
	grid: Grid;
	count: number;
	stride: number;
	tuft: Float32Array;
	homes: Float32Array;
	falls: Float32Array;
	tufts: Float32Array;
	origins: Float32Array;
	traits: Float32Array;
};

type Dice = () => number;
type Move = { growth: number; right: number; down: number };
type FindOrigin = (rank: number, x: number, y: number) => number;

export const BAR_LENGTH = 0.56;

const SEED = 1337;
const LARGEST_UNIT = 0.22;
const STRANDS = 7600;
const MOST_STRANDS = 45_000;
const WIDTH = 0.0048;
const HAIRLINE = 0.0036;
const TUFT_PLACES = 4096;
const TRAITS = 3;
const SHORTEST = 0.25;
const NOBODY = -1;
const MIXED = 0.08;
const NEARBY = 0.08;
const COLUMNS_AT_ONCE = 16;

export const thinnestAt = (ratio: number) => 0.8 * ratio ** 0.25;

export const createDice = (seed: number): Dice => {
	let state = seed;
	return () => {
		state = (state + 0x6d2b79f5) | 0;
		let mixed = Math.imul(state ^ (state >>> 15), state | 1);
		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
		return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
	};
};

const commonDivisor = (a: number, b: number): number => (b === 0 ? a : commonDivisor(b, a % b));
const strideFor = (count: number) => {
	let stride = 7919;
	while (commonDivisor(stride, count) !== 1) stride += 2;
	return stride;
};
const slotOf = (rank: number, { count, stride }: Filings) => ((rank + 1) * stride) % count;

function countStrands(area: number, unit: number, ratio: number, { density, needle }: Recipe) {
	const sharpness = Math.min(1, (0.006 * unit * ratio) / thinnestAt(ratio));
	const wanted = (area * STRANDS * density * sharpness ** 0.6) / needle;
	const count = clamp(Math.round(wanted), 1, MOST_STRANDS);
	return { count, stoutness: clamp(Math.sqrt(wanted / count), 1, 1.6) };
}

function growTuft(dice: Dice) {
	const places = new Float32Array(TUFT_PLACES * 2);
	const pole = BAR_LENGTH / 2;
	const pull = (x: number, y: number) => (x * x + y * y + 0.018) ** -1.5;
	for (let grown = 0; grown < TUFT_PLACES; ) {
		const x = (dice() * 2 - 1) * 1.15;
		const y = (dice() * 2 - 1) * 0.95;
		const north = pull(x - pole, y);
		const south = pull(x + pole, y);
		if (dice() > 0.11 * Math.hypot((x - pole) * north - (x + pole) * south, y * (north - south))) continue;
		places[grown * 2] = x;
		places[grown * 2 + 1] = y;
		grown++;
	}
	return places;
}

function middleOf({ lines }: Lettering) {
	const left = Math.min(...lines.map((line) => line.left));
	const right = Math.max(...lines.map((line) => line.right));
	return { x: (left + right) / 2, y: (lines[0].baseline + lines[lines.length - 1].baseline) / 2 };
}

function moveOf(before: Filings, lettering: Lettering, unit: number, isNewWord: boolean): Move {
	if (isNewWord || lettering.lines.length === 0) return { growth: before.unit / unit, right: 0, down: 0 };
	const growth = lettering.em / before.lettering.em;
	const from = middleOf(before.lettering);
	const to = middleOf(lettering);
	return { growth: (growth * before.unit) / unit, right: (to.x - from.x * growth) / unit, down: (to.y - from.y * growth) / unit };
}

function originByRank(before: Filings, count: number, dice: Dice): FindOrigin {
	const keys = new Float64Array(count);
	for (let rank = 0; rank < count; rank++) keys[rank] = Math.floor(rank + MIXED * count * dice()) * MOST_STRANDS + rank;
	keys.sort();
	return (rank) => slotOf(Math.floor(((keys[rank] % MOST_STRANDS) * before.count) / count), before);
}

function originByPlace({ count, homes }: Filings, { growth, right, down }: Move, width: number, height: number): FindOrigin {
	const columns = Math.ceil(width / NEARBY);
	const rows = Math.ceil(height / NEARBY);
	const firsts = new Int32Array(columns * rows).fill(NOBODY);
	const nexts = new Int32Array(count);
	const places = new Float32Array(count * 2);
	const binAt = (x: number, y: number) => clamp((y / NEARBY) | 0, 0, rows - 1) * columns + clamp((x / NEARBY) | 0, 0, columns - 1);
	for (let slot = 0; slot < count; slot++) {
		const x = homes[slot * 4] * growth + right;
		const y = homes[slot * 4 + 1] * growth + down;
		const bin = binAt(x, y);
		places[slot * 2] = x;
		places[slot * 2 + 1] = y;
		nexts[slot] = firsts[bin];
		firsts[bin] = slot;
	}
	return (_, x, y) => {
		const bin = binAt(x, y);
		let nearest = NOBODY;
		let ahead = NOBODY;
		let least = Infinity;
		for (let slot = firsts[bin], last = NOBODY; slot !== NOBODY; last = slot, slot = nexts[slot]) {
			const far = (places[slot * 2] - x) ** 2 + (places[slot * 2 + 1] - y) ** 2;
			if (far >= least) continue;
			least = far;
			nearest = slot;
			ahead = last;
		}
		if (nearest === NOBODY) return nearest;
		if (ahead === NOBODY) firsts[bin] = nexts[nearest];
		else nexts[ahead] = nexts[nearest];
		return nearest;
	};
}

function rollTraits({ tuft, falls, tufts, traits }: Filings, slot: number, dice: Dice) {
	const place = ((dice() * TUFT_PLACES) | 0) * 2;
	tufts[slot * 4] = tuft[place] + (dice() - 0.5) * 0.03;
	tufts[slot * 4 + 1] = tuft[place + 1] + (dice() - 0.5) * 0.03;
	tufts[slot * 4 + 2] = dice();
	falls[slot * 4 + 3] = dice();
	traits[slot * TRAITS] = dice() < 0.08 ? 0.35 : 0.5 + 1.4 * dice() ** 2.2;
	traits[slot * TRAITS + 1] = 0.6 + 1.1 * dice() ** 2;
	traits[slot * TRAITS + 2] = dice();
}

function inheritTraits({ falls, tufts, traits }: Filings, slot: number, before: Filings, from: number) {
	falls[slot * 4 + 3] = before.falls[from * 4 + 3];
	for (let part = 0; part < 3; part++) {
		tufts[slot * 4 + part] = before.tufts[from * 4 + part];
		traits[slot * TRAITS + part] = before.traits[from * TRAITS + part];
	}
}

const isCounter = (raster: Raster, grid: Grid, x: number, y: number) => grid.crowd[cellAt(grid, x, y)] > 0.45 && inkAt(raster, x, y) < 0.3;

const endsInCounter = (raster: Raster, grid: Grid, x: number, y: number, right: number, down: number) => isCounter(raster, grid, x + right, y + down) || isCounter(raster, grid, x - right, y - down);

function lengthThatFits(raster: Raster, grid: Grid, x: number, y: number, long: number) {
	const at = cellAt(grid, x, y) * 4;
	const half = (0.5 * long) / (Math.sqrt(grid.field[at] ** 2 + grid.field[at + 1] ** 2) || 1);
	const right = grid.field[at] * half;
	const down = grid.field[at + 1] * half;
	let share = 1;
	while (share > SHORTEST && (endsInCounter(raster, grid, x, y, right * share, down * share) || endsInCounter(raster, grid, x, y, right * share * 0.6, down * share * 0.6))) share -= 0.15;
	return long * share;
}

function shapeStrand({ grid, recipe, homes, tufts, traits }: Filings, slot: number, raster: Raster, x: number, y: number, stoutness: number) {
	const uneven = traits[slot * TRAITS];
	const stout = traits[slot * TRAITS + 1];
	const tone = traits[slot * TRAITS + 2];
	const cover = inkAt(raster, x, y);
	const isHairline = cover < 0.5 && tone < 0.5;
	homes[slot * 4] = x;
	homes[slot * 4 + 1] = y;
	homes[slot * 4 + 2] = lengthThatFits(raster, grid, x, y, recipe.needle * uneven * (0.17 - 0.08 * cover));
	homes[slot * 4 + 3] = isHairline ? HAIRLINE * (0.3 + 0.7 * tone) : WIDTH * stoutness * (1 + 0.35 * cover) * stout;
	tufts[slot * 4 + 3] = clamp(0.45 * tone + 0.5 * cover, 0.01, 0.98);
}

function dropStrand({ homes, falls, width, way }: Filings, slot: number, dice: Dice) {
	const angle = dice() * 2 * Math.PI;
	const far = 0.42 * Math.sqrt(-2 * Math.log(1 - 0.98 * dice()));
	const along = homes[slot * 4] / width;
	falls[slot * 4] = Math.cos(angle) * far;
	falls[slot * 4 + 1] = Math.sin(angle) * far;
	falls[slot * 4 + 2] = 0.35 * (way > 0 ? along : 1 - along) + 0.12 * dice();
}

function bringStrand({ homes, falls, origins }: Filings, slot: number, before: Filings, from: number, { growth, right, down }: Move, calledTo: number) {
	const at = slot * 4;
	const old = from * 4;
	const waits = before.homes[old] * before.way < calledTo ? 0 : growth;
	origins[at + 1] = (before.homes[old + 2] * growth) / homes[at + 2];
	origins[at + 2] = before.homes[old] * growth + right - homes[at];
	origins[at + 3] = before.homes[old + 1] * growth + down - homes[at + 1];
	falls[at] = origins[at + 2] + before.falls[old] * waits;
	falls[at + 1] = origins[at + 3] + before.falls[old + 1] * waits;
	falls[at + 2] = before.falls[old + 2];
}

function* sweep({ width, height, scale }: Raster, chances: Float32Array, share: number, count: number, dice: Dice, lay: (rank: number, x: number, y: number) => void) {
	let passed = 0;
	let laid = 0;
	let next = dice() * share;
	for (let x = 0; x < width; x++) {
		for (let y = 0; y < height; y++) {
			passed += chances[x * height + y];
			for (; next < passed && laid < count; next = (laid + dice()) * share) {
				lay(laid, (x + dice()) / scale, (y + dice()) / scale);
				laid++;
			}
		}
		if (x % COLUMNS_AT_ONCE === 0) yield;
	}
}

export function* strewFilings(lettering: Lettering, sheet: Sheet, recipe: Recipe, { before, isNewWord, calledTo }: Beginning): Generator<void, Filings | null> {
	const unit = Math.min(lettering.em, LARGEST_UNIT * Math.sqrt(sheet.width * sheet.height));
	const width = sheet.width / unit;
	const height = sheet.height / unit;
	const raster = rasterize(lettering, unit, width, height);
	if (!raster) return null;
	yield;
	const grid = yield* mapField(raster, width, height, lettering.em / unit, recipe.axis);
	const { chances, mass } = yield* weighPlaces(raster, grid);
	const { count, stoutness } = countStrands(mass / raster.scale ** 2, unit, sheet.ratio, recipe);
	const move: Move = before ? moveOf(before, lettering, unit, isNewWord) : { growth: 0, right: 0, down: 0 };
	const dice = createDice(SEED);
	const filings: Filings = {
		lettering,
		sheet,
		recipe,
		unit,
		width,
		height,
		way: lettering.pen.direction === "rtl" ? -1 : 1,
		growth: move.growth,
		grid,
		count,
		stride: strideFor(count),
		tuft: before?.tuft ?? growTuft(dice),
		homes: new Float32Array(count * 4),
		falls: new Float32Array(count * 4),
		tufts: new Float32Array(count * 4),
		origins: new Float32Array(count * 4),
		traits: new Float32Array(count * TRAITS),
	};

	const isTaken = new Uint8Array(before?.count ?? 0);
	const findOrigin = before && (isNewWord ? originByRank(before, count, dice) : originByPlace(before, move, width, height));
	yield;

	yield* sweep(raster, chances, mass / count, count, dice, (rank, x, y) => {
		const slot = slotOf(rank, filings);
		const from = findOrigin ? findOrigin(rank, x, y) : NOBODY;
		filings.origins[slot * 4] = from;
		if (before && from !== NOBODY && !isTaken[from]) inheritTraits(filings, slot, before, from);
		else rollTraits(filings, slot, dice);
		shapeStrand(filings, slot, raster, x, y, stoutness);
		if (before && from !== NOBODY) {
			isTaken[from] = 1;
			bringStrand(filings, slot, before, from, move, calledTo);
		} else if (x * filings.way > calledTo) dropStrand(filings, slot, dice);
	});
	return filings;
}
