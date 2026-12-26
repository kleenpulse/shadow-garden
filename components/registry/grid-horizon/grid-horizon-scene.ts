import type { Metrics } from "@/hooks/use-animation-loop";
import {
	CLOUDS,
	CLOUD_HEIGHT,
	CLOUD_WIDTH,
	EVEN_LEVELS,
	EXPOSURE,
	EYE,
	FARTHEST,
	FOCAL,
	FRAME_FLOATS,
	GRAIN,
	GRAIN_SIZE,
	GROUP,
	HORIZON,
	LAYER_SPAN,
	LAYER_STEPS,
	MIRROR,
	MIRROR_HEIGHT,
	MIRROR_WIDTH,
	ODD_LEVELS,
	RIDGE_REACH,
	RIDGE_STEPS,
	SCENE,
	SKY_TOP,
	SLAB_ROWS,
	SLAB_TABLE_ROWS,
	SOFTEN,
	STONE_SPAN,
	SUN_ASIDE,
	VERTEX,
	WALK,
	WALKER,
	WAVES,
	WORDS_TO_JOINT,
} from "./grid-horizon-shaders";

type Rgb = [number, number, number];

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

export const smooth = (from: number, to: number, value: number) => {
	if (value <= from) return 0;
	if (value >= to) return 1;
	const t = (value - from) / (to - from);
	return t * t * (3 - 2 * t);
};

const hash = (n: number) => {
	const s = Math.sin(n * 127.1 + 11.7) * 43758.5453;
	return s - Math.floor(s);
};

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;

const toLinear = (color: string, fallback: string): Rgb => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits && process.env.NODE_ENV !== "production") console.warn(`GridHorizon needs a hex color, not "${color}". It uses ${fallback}.`);
	const given = digits ?? fallback.slice(1);
	const long = given.length < 5 ? given.replace(/./g, "$&$&") : given;
	return [0, 2, 4].map((at) => (Number.parseInt(long.slice(at, at + 2), 16) / 255) ** 2.2) as Rgb;
};

const toBytes = (color: Rgb) => color.map((value) => Math.round(255 * clamp(value) ** (1 / 2.2)));

const toCss = (color: Rgb) => `rgb(${toBytes(color).join(" ")})`;

const toLab = ([r, g, b]: Rgb): Rgb => {
	const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	return [
		0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
		1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
		0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
	];
};

const fromLab = ([light, a, b]: Rgb): Rgb => {
	const l = (light + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (light - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (light - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	].map((value) => clamp(value)) as Rgb;
};

const blend = (from: Rgb, to: Rgb, share: number): Rgb => {
	const a = toLab(from);
	const b = toLab(to);
	return fromLab([a[0] + (b[0] - a[0]) * share, a[1] + (b[1] - a[1]) * share, a[2] + (b[2] - a[2]) * share]);
};

const dim = (color: Rgb, share: number): Rgb => [color[0] * share, color[1] * share, color[2] * share];

const lightFor = (shown: Rgb): Rgb => shown.map((value) => -Math.log(1 - Math.min(value, 0.98)) / EXPOSURE) as Rgb;

const shownFor = (light: Rgb): Rgb => light.map((value) => 1 - Math.exp(-value * EXPOSURE)) as Rgb;

const overlay = (top: Rgb, under: Rgb, share: number): Rgb =>
	top.map((value, i) => (share * value ** (1 / 2.2) + (1 - share) * under[i] ** (1 / 2.2)) ** 2.2) as Rgb;

const bigEndian = (value: number) => [value >>> 24, (value >>> 16) & 255, (value >>> 8) & 255, value & 255];

function pngChunk(name: string, body: number[]) {
	const named = Array.from(name, (letter) => letter.charCodeAt(0)).concat(body);
	let check = -1;
	for (const byte of named) {
		check ^= byte;
		for (let bit = 0; bit < 8; bit++) check = (check >>> 1) ^ (check & 1 ? 0xedb88320 : 0);
	}
	return [...bigEndian(body.length), ...named, ...bigEndian(~check)];
}

function pressPicture(width: number, rows: number, pixelAt: (x: number, row: number) => number[]) {
	const pixels: number[] = [];
	for (let row = 0; row < rows; row++) {
		pixels.push(0);
		for (let x = 0; x < width; x++) pixels.push(...pixelAt(x, row));
	}
	let sum = 1;
	let sums = 0;
	for (const byte of pixels) {
		sum = (sum + byte) % 65521;
		sums = (sums + sum) % 65521;
	}
	const size = [pixels.length & 255, pixels.length >> 8];
	const file = [
		...[137, 80, 78, 71, 13, 10, 26, 10],
		...pngChunk("IHDR", [...bigEndian(width), ...bigEndian(rows), 8, 6, 0, 0, 0]),
		...pngChunk("IDAT", [120, 1, 1, ...size, ...size.map((byte) => 255 - byte), ...pixels, ...bigEndian(sums * 65536 + sum)]),
		...pngChunk("IEND", []),
	];
	return `url(data:image/png;base64,${btoa(String.fromCharCode(...file))})`;
}

const brightness = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

const contrast = (a: Rgb, b: Rgb) => {
	const [low, high] = [brightness(a), brightness(b)].sort((x, y) => x - y);
	return (high + 0.05) / (low + 0.05);
};

type Paints = {
	sun: Rgb;
	foot: Rgb;
	base: Rgb;
	mist: Rgb;
	ember: Rgb;
	rose: Rgb;
	petrol: Rgb;
	stone: Rgb;
	shade: Rgb;
	pale: Rgb;
	daylight: boolean;
	dryness: number;
};

function mixPaints(sunColor: string, hazeColor: string, backgroundColor: string): Paints {
	const sun = toLinear(sunColor, "#ff5a2c");
	const haze = toLinear(hazeColor, "#f0a17c");
	const base = toLinear(backgroundColor, "#0b2229");
	const [sunBright, sunRed, sunYellow] = toLab(sun);
	const [hazeLight, hazeRed, hazeYellow] = toLab(haze);
	const [baseLight, baseRed, baseYellow] = toLab(base);
	const daylight = baseLight > 0.68;
	const day = smooth(0.35, 0.8, baseLight);
	const at = (dusk: number, noon: number) => dusk + (noon - dusk) * day;
	const petrol = fromLab([baseLight + at(0.12, 0.02), baseRed * at(1.9, 1.2), baseYellow * at(1.9, 1.2)]);
	return {
		sun,
		foot: fromLab([sunBright * 0.88, sunRed * 1.3, sunYellow * 0.95]),
		base,
		mist: dim(blend(haze, sun, 0.12), at(0.72, 0.9)),
		ember: dim(blend(haze, sun, at(0.4, 0.24)), at(0.5, 0.8)),
		rose: fromLab([at(hazeLight * 0.62, (hazeLight + baseLight) * 0.48), hazeRed * at(1.35, 0.9), hazeYellow * 0.32]),
		petrol,
		stone: daylight
			? fromLab([0.84, (hazeRed + baseRed) * 0.35, (hazeYellow + baseYellow) * 0.35])
			: dim(blend(petrol, base, 0.5), at(0.36, 0.17)),
		shade: fromLab([Math.min(0.165, baseLight * 0.75), baseRed * 0.6, baseYellow * 0.6]),
		pale: fromLab([0.94, hazeRed * 0.24, hazeYellow * 0.4]),
		daylight,
		dryness: at(0.74, 0.94),
	};
}

function layerSky({ mist, ember, rose, petrol, base }: Paints) {
	const stops: [number, Rgb][] = [
		[0, mist],
		[0.035, blend(mist, ember, 0.75)],
		[0.085, blend(ember, rose, 0.3)],
		[0.18, rose],
		[0.3, blend(rose, petrol, 0.55)],
		[0.44, blend(petrol, base, 0.15)],
		[SKY_TOP, base],
	];
	return (height: number) => {
		let k = 0;
		while (k < stops.length - 2 && height > stops[k + 1][0]) k++;
		const [from, below] = stops[k];
		const [to, above] = stops[k + 1];
		return blend(below, above, smooth(from, to, height) * 0.4 + clamp((height - from) / (to - from)) * 0.6);
	};
}

function printStandIn({ sun, base, mist, ember, rose, stone, daylight }: Paints, skyAt: (height: number) => Rgb) {
	const glowing = (height: number) => {
		const glow = 0.06 * Math.exp(-3.4 * Math.hypot(0.25, height - 0.2));
		return shownFor(lightFor(skyAt(height)).map((value, i) => value * 0.84 + sun[i] * glow) as Rgb);
	};
	const sky = [0.5, 0.44, 0.37, 0.3, 0.23, 0.17, 0.12, 0.085, 0.055, 0.035, 0.015, 0].map(
		(height): [number, Rgb] => [100 * (HORIZON - (height * FOCAL) / 2), glowing(height)],
	);
	const floor: [number, Rgb][] = daylight
		? [
				[67, dim(blend(ember, stone, 0.6), 0.85)],
				[76, dim(stone, 0.84)],
				[100, dim(stone, 0.8)],
			]
		: [
				[67, dim(blend(ember, rose, 0.4), 0.7)],
				[76, dim(blend(rose, base, 0.25), 0.55)],
				[88, dim(blend(rose, base, 0.4), 0.42)],
				[100, dim(blend(rose, base, 0.5), 0.38)],
			];
	const stops: [number, Rgb][] = [...sky, [62, blend(mist, ember, 0.8)], ...floor];
	const rowAt = (row: number) => {
		const place = ((row + 0.5) * 100) / 128;
		const next = stops.findIndex(([at]) => at > place);
		const [from, above] = stops[next - 1];
		const [to, below] = stops[next];
		return [...toBytes(overlay(below, above, (place - from) / (to - from))), 255];
	};
	return `${toCss(base)} ${pressPicture(1, 128, (_, row) => rowAt(row))} 0 0 / 100% 100% no-repeat`;
}

function lightLetters({ sun, mist }: Paints) {
	const from = toBytes(sun);
	const haze = toBytes(mist);
	const fading = (peak: number, share: number) => Math.round(255 * peak * (1 - smooth(0, 1, share)));
	const light = pressPicture(16, 16, (x, row) => [...from, fading(0.22, Math.hypot(x - 7.5, row - 7.5) / 8)]);
	const foot = pressPicture(1, 16, (_, row) => [...haze, fading(0.09, ((15.5 - row) / 16 - 0.45) / 0.55)]);
	return `${light}, ${foot}`;
}

export type Palette = {
	air: Float32Array<ArrayBuffer>;
	sun: Rgb;
	sunFoot: Rgb;
	sunGain: number;
	joint: Rgb;
	stone: Rgb;
	dryness: number;
	farRidge: Rgb;
	nearRidge: Rgb;
	ink: Rgb;
	shade: Rgb;
	page: Record<`--${string}`, string>;
	standIn: string;
	letters: string;
	slabFace: string;
};

export function mixPalette(lineColor: string, sunColor: string, hazeColor: string, backgroundColor: string): Palette {
	const paints = mixPaints(sunColor, hazeColor, backgroundColor);
	const { sun, foot, base, mist, ember, rose, petrol, stone, shade, pale, daylight, dryness } = paints;
	const joint = toLinear(lineColor, "#ffd9a8");
	const skyAt = layerSky(paints);
	const air = new Float32Array(256 * 4);
	for (let i = 0; i < 256; i++) air.set(lightFor(skyAt(((i + 0.5) / 256) * SKY_TOP)), i * 4);
	const legible = (on: Rgb) => (contrast(on, shade) > contrast(on, pale) ? shade : pale);
	const ink = legible(blend(mist, ember, 0.5));
	const overhead = lightFor(skyAt(0.36));
	const brass = shownFor(joint.map((value, i) => value * (0.45 + 0.7 * value) * (0.07 + 0.8 * overhead[i]) + sun[i] * 0.1) as Rgb);
	return {
		air,
		sun,
		sunFoot: foot.map((value, i) => Math.max(0.004, value) / Math.max(0.004, sun[i])) as Rgb,
		sunGain: clamp(2.9 / brightness(sun), 2.5, 16),
		joint,
		stone: lightFor(stone),
		dryness,
		farRidge: lightFor(blend(rose, petrol, 0.3)),
		nearRidge: lightFor(blend(rose, base, 0.88)),
		ink: lightFor(ink),
		shade: lightFor(shade).map((value, i) => value + sun[i] * 0.04) as Rgb,
		page: {
			"--ink": toCss(ink),
			"--shade": toCss(shade),
			"--pale": toCss(pale),
			"--copy": toCss(legible(dim(stone, 0.8))),
			"--joint": toCss(daylight ? dim(stone, 0.45) : shade),
			"--brass": toCss(brass),
			"--clear": ink === pale ? "0%" : "100%",
			"--mist": toCss(mist),
			"--ember": toCss(ember),
			"--sun": toCss(sun),
			"--light": toCss(joint),
		},
		standIn: printStandIn(paints, skyAt),
		letters: lightLetters(paints),
		slabFace: `linear-gradient(${toCss(overlay(mist, shade, 0.13))}, ${toCss(overlay(mist, shade, 0.03))})`,
	};
}

export const discAt = ({ air, sun, sunFoot, sunGain }: Palette, depth: number) => {
	const row = 4 * Math.round(25 + 123 * depth);
	const thickAir = (1 - depth) ** 2;
	return toCss(shownFor(sun.map((value, i) => value * (0.2 + 0.7 * sunFoot[i] ** thickAir * (1 + sunGain * depth * depth)) + 0.45 * air[row + i]) as Rgb));
};

const scatter = (cell: number, seed: number) => {
	let mixed = Math.imul(cell, 374761393) + Math.imul(seed, 668265263);
	mixed = Math.imul(mixed ^ (mixed >>> 13), 1274126177);
	return ((mixed ^ (mixed >>> 16)) >>> 0) / 4294967296;
};

const ripple = (at: number, seed: number, period: number) => {
	const cell = Math.floor(at);
	const part = at - cell;
	const ease = part * part * (3 - 2 * part);
	const here = ((cell % period) + period) % period;
	return scatter(here, seed) * (1 - ease) + scatter((here + 1) % period, seed) * ease;
};

type AirLayer = { at: number; lift: number; thick: number };

const stackLayers = (gap: number, spread: number, lift: number, thick: number, seed: number) => {
	const layers: AirLayer[] = [];
	for (let i = 0, at = 0; at < LAYER_SPAN - gap - spread; i++) {
		at += gap + spread * hash(i * 3.1 + seed);
		layers.push({ at, lift: lift * (0.75 + 0.7 * hash(i * 7.7 + seed - 2)), thick: thick * (1 + hash(i * 1.9 + seed - 2)) });
	}
	return layers;
};

export function foldLayers() {
	const table = new Float32Array(LAYER_STEPS * 4);
	const nearby = LAYER_STEPS / LAYER_SPAN;
	const fold = (channel: number, layers: AirLayer[]) => {
		for (const { at, lift, thick } of layers)
			for (let i = Math.ceil((at - thick * 5) * nearby); i < (at + thick * 9) * nearby; i++) {
				const off = (i + 0.5) / nearby - at;
				const bend = off > 0 ? (1 - Math.exp(-off / (thick * 0.12))) * Math.exp(-off / thick) : -0.3 * Math.exp(off / (thick * 0.45));
				table[((i + LAYER_STEPS) % LAYER_STEPS) * 4 + channel] += lift * bend * thick;
			}
	};
	fold(0, stackLayers(0.16, 0.17, 1, 0.055, 4));
	fold(1, stackLayers(0.045, 0.06, 1, 0.014, 9));
	for (let i = 0; i < LAYER_STEPS; i++) {
		const height = ((i + 0.5) / LAYER_STEPS) * LAYER_SPAN;
		table[i * 4 + 2] = (ripple(height * 26, 21, 156) - 0.5) * 0.02;
		table[i * 4 + 3] = 0.65 * ripple(height * 9, 3, 54) + 0.35 * ripple(height * 25, 77, 150);
	}
	return table;
}

export function ridgeHeight(ridge: number, azimuth: number) {
	const near = ridge / 5;
	let height = 0;
	let total = 0;
	let size = 1;
	let pace = 2.2 + 3.4 * near + hash(ridge + 60) * 1.2;
	for (let octave = 0; octave < 8; octave++) {
		const bump = ripple(azimuth * pace + 40 + ridge * 13.7, ridge * 31 + octave * 7, 4096);
		height += (octave < 3 ? 1 - Math.abs(bump * 2 - 1) : bump) * size;
		total += size;
		size *= octave < 3 ? 0.46 : 0.56;
		pace *= 2.13;
	}
	const valley = 0.35 + 0.65 * smooth(0.04, 0.42, Math.abs(azimuth - 0.03 * Math.cos(ridge * 2.4)));
	const trees = ridge < 4 ? 0 : 0.0024 * near * ripple(azimuth * 420, 90 + ridge, 4096) * ripple(azimuth * 31, 95 + ridge, 4096);
	return 0.034 - 0.03 * near + (0.085 - 0.05 * near) * (height / total) * valley + trees;
}

function raiseRidges() {
	const table = new Float32Array(RIDGE_STEPS * 2 * 4);
	for (let i = 0; i < RIDGE_STEPS; i++) {
		const azimuth = ((i + 0.5) / RIDGE_STEPS - 0.5) * RIDGE_REACH * 2;
		for (let ridge = 0; ridge < 6; ridge++) table[((ridge < 4 ? 0 : RIDGE_STEPS) + i) * 4 + (ridge % 4)] = ridgeHeight(ridge, azimuth);
	}
	return table;
}

function laySlabs() {
	const across = SLAB_ROWS * 4;
	const table = new Float32Array(across * SLAB_TABLE_ROWS);
	const bell = (n: number) => (hash(n) + hash(n + 0.37) + hash(n + 0.71) - 1.5) * 1.15;
	const copyRow = (from: number, to: number) => table.copyWithin(to * across, from * across, (from + 1) * across);
	for (let i = 0; i < SLAB_ROWS * SLAB_ROWS; i++) {
		const at = across + i * 4;
		table[at] = bell(i * 1.13 + 3) * 0.02;
		table[at + 1] = bell(i * 1.37 + 9) * 0.02;
		table[at + 2] = hash(i * 0.91 + 17);
		table[at + 3] = hash(i * 0.53 + 29);
	}
	for (let first = 1, rows = SLAB_ROWS; rows >= 1; first += rows + 2, rows /= 2) {
		copyRow(first + rows - 1, first - 1);
		copyRow(first, first + rows);
		for (let row = 0; row < rows / 2 && rows > 1; row++)
			for (let i = 0; i < across; i++)
				table[(first + rows + 2 + row) * across + i] = 0.5 * (table[(first + row * 2) * across + i] + table[(first + row * 2 + 1) * across + i]);
	}
	return table;
}

type Spring = { at: number; speed: number };

const follow = (spring: Spring, goal: number, stiffness: number, damping: number, dt: number) => {
	if (!Number.isFinite(goal + spring.at + spring.speed)) {
		spring.at = 0;
		spring.speed = 0;
		return;
	}
	if (spring.speed === 0 && spring.at === goal) return;
	if (Math.abs(spring.speed) + Math.abs(goal - spring.at) < 2e-5) {
		spring.speed = 0;
		spring.at = goal;
		return;
	}
	for (let left = dt; left > 0; left -= 1 / 120) {
		const step = Math.min(left, 1 / 120);
		spring.speed += ((goal - spring.at) * stiffness - spring.speed * damping) * step;
		spring.at += spring.speed * step;
	}
};

const isCentered = ({ at, speed }: Spring) => at === 0 && speed === 0;

type WaveKind = "arriving" | "sent" | "tapped";

const WAVE_SHAPES: Record<WaveKind, { life: number; radius(age: number): number; strength(age: number, radius: number): number }> = {
	arriving: {
		life: 5.2,
		radius: (age) => FARTHEST * (1 - Math.exp(-0.84 * age)),
		strength: (age, radius) => 1.2 * smooth(0, 0.9, age) * smooth(0.7, 3.4, FARTHEST - radius),
	},
	sent: {
		life: 3.1,
		radius: (age) => 0.6 + 3.2 * age + 7.7 * age * age,
		strength: (_, radius) => 1.5 * (1 - smooth(52, 84, radius)),
	},
	tapped: {
		life: 2.2,
		radius: (age) => 7 * age,
		strength: (age) => 0.9 * (1 - smooth(0.2, 2.2, age)),
	},
};

export type Look = {
	palette: Palette;
	pace: number;
	slabsPerMeter: number;
	sunSize: number;
	mirage: number;
	glow: number;
	wetness: number;
	walkers: number;
	steer: boolean;
	still: boolean;
};

export type Journey = {
	waited: number;
	clock: number;
	rises: boolean;
	stirred: boolean;
	drift: number;
	wind: number;
	slabs: number;
	stone: number;
	stride: number;
	shift: Spring;
	lift: Spring;
	roll: Spring;
	aimX: number;
	aimY: number;
	held: boolean;
	pull: number;
	flare: number;
	flash: number;
	warm: number;
	warmGoal: number;
	warmX: number;
	warmZ: number;
	warmToX: number;
	warmToZ: number;
	untilWave: number;
	wavesSent: number;
	waves: { kind: WaveKind; age: number; x: number; z: number; boost: number }[];
	waveTable: Float32Array;
};

export const LONGEST_WAIT = 0.8;
export const ARRIVED = 3;
const STEPS_PER_METER = Math.PI / 0.62;
const STRIDE_PERIOD = Math.PI * 100;
const WIND_PERIOD = Math.PI * 2;

export const createJourney = (rises: boolean): Journey => ({
	waited: 0,
	clock: 0,
	rises,
	stirred: true,
	drift: 0,
	wind: 0,
	slabs: 0,
	stone: 0,
	stride: 0,
	shift: { at: 0, speed: 0 },
	lift: { at: 0, speed: 0 },
	roll: { at: 0, speed: 0 },
	aimX: 0,
	aimY: 0,
	held: false,
	pull: 0,
	flare: 0,
	flash: 0,
	warm: 0,
	warmGoal: 0,
	warmX: 0,
	warmZ: 1,
	warmToX: 0,
	warmToZ: 1,
	untilWave: 2,
	wavesSent: 0,
	waves: Array.from({ length: WAVES }, () => ({ kind: "arriving" as WaveKind, age: -1, x: 0, z: 0, boost: 1 })),
	waveTable: new Float32Array(WAVES * 4),
});

export function finish(journey: Journey) {
	journey.clock = ARRIVED;
	journey.stirred = true;
	journey.held = false;
	for (const spring of [journey.shift, journey.lift, journey.roll]) spring.at = spring.speed = 0;
	for (const wave of journey.waves) wave.age = -1;
	journey.waveTable.fill(0);
}

const stillToGo = (clock: number, from: number, length: number) => (clock < from + length ? (1 - clamp((clock - from) / length)) ** 4 : 0);

export const sinkOfTitle = ({ rises, clock }: Journey) => (rises ? stillToGo(clock, 0.35, 1.7) : 0);

export const copyToCome = ({ rises, clock }: Journey) => (rises ? stillToGo(clock, 1, 1.3) : 0);

export function launch({ waves }: Journey, kind: WaveKind, x: number, z: number, boost = 1) {
	let slot = waves[0];
	for (const wave of waves) if (slot.age >= 0 && (wave.age < 0 || wave.age > slot.age)) slot = wave;
	slot.kind = kind;
	slot.age = 0;
	slot.x = x;
	slot.z = z;
	slot.boost = boost;
}

function runWaves(journey: Journey, dt: number) {
	const { waves, waveTable } = journey;
	let sunIsCalled = false;
	for (let i = 0; i < WAVES; i++) {
		const wave = waves[i];
		if (wave.age < 0) continue;
		const shape = WAVE_SHAPES[wave.kind];
		const age = wave.age + dt;
		const over = age > shape.life;
		const radius = shape.radius(age);
		waveTable[i * 4] = wave.x;
		waveTable[i * 4 + 1] = wave.z;
		waveTable[i * 4 + 2] = radius;
		waveTable[i * 4 + 3] = over ? 0 : wave.boost * shape.strength(age, radius);
		if (wave.kind === "sent" && radius > 42) sunIsCalled = true;
		wave.age = over ? -1 : age;
	}
	if (sunIsCalled) journey.flare += (1 - journey.flare) * (1 - Math.exp(-dt * 5));
	else if (journey.flare > 0) journey.flare = journey.flare < 0.002 ? 0 : journey.flare * Math.exp(-dt * 0.9);
	const untilWave = journey.untilWave - dt;
	journey.untilWave = untilWave > 0 ? untilWave : 8 + 3 * hash(journey.wavesSent++);
	if (untilWave <= 0) launch(journey, "arriving", 0, FARTHEST, 1 + 0.6 * journey.flare);
}

export function warmJoints(journey: Journey, x: number, z: number, goal: number, flash = 0) {
	journey.warmToX = x;
	journey.warmToZ = z;
	if (flash > 0 || journey.warm < 0.02) {
		journey.warmX = x;
		journey.warmZ = z;
	}
	journey.warmGoal = goal;
	journey.warm = Math.max(journey.warm, flash);
}

function glowUnderHand(journey: Journey, dt: number) {
	if (journey.warm === 0 && journey.warmGoal === 0) return false;
	const missing = journey.warmGoal - journey.warm;
	const x = journey.warmToX - journey.warmX;
	const z = journey.warmToZ - journey.warmZ;
	const settled = Math.abs(missing) < 0.004;
	journey.warm = settled ? journey.warmGoal : journey.warm + missing * (1 - Math.exp(-dt * (missing > 0 ? 14 : 4.5)));
	const near = 1 - Math.exp(-dt * 18);
	journey.warmX += x * near;
	journey.warmZ += z * near;
	return !settled || (journey.warm > 0 && Math.abs(x) + Math.abs(z) > 0.004);
}

export const reachOfPull = (toward: number, side: number, aspect: number) => (toward * side < 0 ? 0.08 : 0.16) * aspect;

function steer(journey: Journey, { steer: allowed }: Look, { aspect, side }: Camera, dt: number) {
	const { shift, lift, roll, held } = journey;
	const aimX = allowed && !held ? journey.aimX : 0;
	const aimY = allowed && !held ? journey.aimY : 0;
	if (!held && aimX === 0 && aimY === 0 && isCentered(shift) && isCentered(lift) && isCentered(roll)) return;
	const wasMoving = shift.speed !== 0 || lift.speed !== 0 || roll.speed !== 0;
	const limit = reachOfPull(journey.pull, side, aspect);
	follow(shift, held ? limit * Math.tanh(journey.pull / limit) : -aimX * 0.028 * aspect, held ? 170 : 34, held ? 26 : 8.6, dt);
	follow(lift, -aimY * 0.016, 34, 10, dt);
	follow(roll, clamp(shift.speed * 0.02 - aimX * 0.007, -0.03, 0.03), 30, 9, dt);
	if (wasMoving || shift.speed !== 0 || lift.speed !== 0 || roll.speed !== 0) journey.stirred = true;
}

const wrapped = (value: number, period: number) => (value < period && value > -period ? value : value % period);

export function advance(journey: Journey, look: Look, camera: Camera, dt: number) {
	const glowing = glowUnderHand(journey, dt);
	if (journey.flash > 0) journey.flash = journey.flash < 0.004 ? 0 : journey.flash * Math.exp(-dt * 2.2);
	if (look.still) return journey.flash > 0 || glowing;
	const arriving = journey.clock < ARRIVED;
	if (arriving) journey.clock += dt;
	if (arriving || journey.flare > 0) journey.stirred = true;
	runWaves(journey, dt);
	steer(journey, look, camera, dt);
	journey.drift = wrapped(journey.drift + dt * (journey.flare > 0 ? 0.022 + 0.2 * journey.flare : 0.022), LAYER_SPAN);
	journey.wind = wrapped(journey.wind + dt * 0.0125, WIND_PERIOD);
	const step = dt * look.pace;
	journey.slabs = wrapped(journey.slabs + step * look.slabsPerMeter, SLAB_ROWS);
	journey.stone = wrapped(journey.stone + step / STONE_SPAN, 1);
	journey.stride = wrapped(journey.stride + step * STEPS_PER_METER, STRIDE_PERIOD);
	return true;
}

export type Camera = {
	aspect: number;
	side: number;
	focal: number;
	lift: number;
	sunX: number;
	sunY: number;
	sunRadius: number;
	sin: number;
	cos: number;
	quiet: [x: number, y: number, halfWidth: number, halfHeight: number];
};

export const createCamera = (): Camera => ({ aspect: 1, side: 1, focal: FOCAL, lift: 0.2, sunX: 0, sunY: 0, sunRadius: 0.1, sin: 0, cos: 1, quiet: [9, 9, 0, 0] });

export function aimCamera(camera: Camera, journey: Journey, look: Look, titled: boolean) {
	const { aspect, side } = camera;
	camera.focal = FOCAL * Math.max(1, aspect / 3.4);
	camera.lift = 2 * HORIZON - 1 + journey.lift.at;
	camera.sunX = (aspect * side * (titled ? SUN_ASIDE : 0.12) + journey.shift.at) / camera.focal;
	camera.sunRadius = Math.min(look.sunSize, (0.64 * aspect) / camera.focal, 0.58 / camera.focal - 0.015);
	camera.sunY = camera.sunRadius * 0.82 + 0.03 + 0.15 * stillToGo(journey.clock, 0, ARRIVED);
	camera.cos = 1 / Math.sqrt(1 + camera.sunX * camera.sunX);
	camera.sin = -camera.sunX * camera.cos;
}

const FARTHEST_TOUCH = 26;

export function floorUnder(camera: Camera, { width, height }: Metrics, x: number, y: number, spot = { near: 0, x: 0, z: 0 }) {
	const across = (2 * x - width) / height / camera.focal;
	const down = -((height - 2 * y) / height + camera.lift) / camera.focal;
	const reach = EYE / Math.max(0.01, down);
	spot.near = 1 - smooth(FARTHEST_TOUCH * 0.4, FARTHEST_TOUCH, reach);
	spot.x = (camera.sin + camera.cos * across) * reach;
	spot.z = (camera.cos - camera.sin * across) * reach;
	return spot;
}

function jointPastWords({ aspect, side, focal, quiet: [x, y, halfWidth, halfHeight] }: Camera, slabsPerMeter: number) {
	const down = (halfHeight - y - 2 * HORIZON + 1) / focal;
	if (halfWidth === 0 || down < 0.02) return 0.37;
	const sunX = (aspect * side * SUN_ASIDE) / focal;
	const across = (x + side * (halfWidth + WORDS_TO_JOINT)) / focal;
	const joint = ((((across - sunX) / Math.hypot(1, sunX)) * EYE) / down) * slabsPerMeter;
	return Math.ceil(joint) - joint;
}

export type Words = { left: number; bottom: number; width: number; height: number; end: number; tall: number; hidden: number };

export function drawWords(heading: HTMLElement, frame: DOMRect, side: number) {
	const outer = heading.getBoundingClientRect();
	const style = getComputedStyle(heading);
	const pad = Number.parseFloat(style.fontSize) * 0.25;
	const scale = Math.min(1, 1100 / (outer.width + pad * 2));
	const picture = document.createElement("canvas");
	picture.width = Math.ceil((outer.width + pad * 2) * scale);
	picture.height = Math.ceil((outer.height + pad * 2) * scale);
	const pen = picture.getContext("2d", { willReadFrequently: true });
	let end = side > 0 ? outer.right : outer.left;
	if (pen) {
		pen.scale(scale, scale);
		pen.translate(pad - outer.left, pad - outer.top);
		pen.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
		pen.letterSpacing = style.letterSpacing === "normal" ? "0px" : style.letterSpacing;
		pen.fillStyle = "#fff";
		const { fontBoundingBoxAscent } = pen.measureText("H");
		const range = document.createRange();
		const texts = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
		let line = Number.NEGATIVE_INFINITY;
		for (let text = texts.nextNode(); text; text = texts.nextNode())
			for (const { 0: word, index } of (text.textContent ?? "").matchAll(/\S+/g)) {
				range.setStart(text, index);
				range.setEnd(text, index + word.length);
				const place = range.getBoundingClientRect();
				pen.fillText(word, place.left, place.top + fontBoundingBoxAscent, place.width);
				const reached = side > 0 ? place.right : place.left;
				end = place.top > line + place.height / 2 ? reached : side * Math.max(side * end, side * reached);
				line = Math.max(line, place.top);
			}
	}
	const unit = frame.height / 2;
	const middle = frame.left + frame.width / 2;
	const horizon = frame.top + HORIZON * frame.height;
	const words: Words = {
		left: (outer.left - pad - middle) / unit,
		bottom: (horizon - outer.bottom - pad) / unit,
		width: (outer.width + pad * 2) / unit,
		height: (outer.height + pad * 2) / unit,
		end: (side * (end - middle)) / unit,
		tall: outer.height,
		hidden: outer.bottom - horizon,
	};
	return { picture, words, outer };
}

type Program = { program: WebGLProgram; at: Record<string, WebGLUniformLocation | null> };

export type Engine = {
	gl: WebGL2RenderingContext;
	state(): "compiling" | "ready" | "failed";
	castWords(picture: HTMLCanvasElement): void;
	draw(look: Look, journey: Journey, camera: Camera, metrics: Metrics, words: Words | null): void;
	dispose(): void;
};

export function createEngine(canvas: HTMLCanvasElement): Engine | null {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl?.getExtension("EXT_color_buffer_float") && !gl?.getExtension("EXT_color_buffer_half_float")) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const sharper = gl.getExtension("EXT_texture_filter_anisotropic");

	const build = (fragment: string, vertex = VERTEX): Program => {
		const program = gl.createProgram() as WebGLProgram;
		for (const [kind, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(kind) as WebGLShader;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		return { program, at: {} };
	};
	const grain = build(GRAIN);
	const cloud = build(CLOUDS);
	const mirror = build(MIRROR);
	const soften = build(SOFTEN);
	const scene = build(SCENE);
	const walker = build(WALKER, WALK);
	const programs = [grain, cloud, mirror, soften, scene, walker];
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();

	const textures: WebGLTexture[] = [];
	const targets: WebGLFramebuffer[] = [];
	const texture = (width: number, height: number, format: number, wrap: number) => {
		const made = gl.createTexture() as WebGLTexture;
		gl.activeTexture(gl.TEXTURE0 + textures.length);
		gl.bindTexture(gl.TEXTURE_2D, made);
		gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, gl.RGBA, format === gl.RGBA8 ? gl.UNSIGNED_BYTE : gl.FLOAT, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		return textures.push(made) - 1;
	};
	const withMips = () => {
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
	};
	const targetFor = (unit: number) => {
		const made = gl.createFramebuffer() as WebGLFramebuffer;
		targets.push(made);
		gl.bindFramebuffer(gl.FRAMEBUFFER, made);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[unit], 0);
		return made;
	};

	const layers = texture(LAYER_STEPS, 1, gl.RGBA16F, gl.REPEAT);
	const ridges = texture(RIDGE_STEPS, 2, gl.RGBA16F, gl.MIRRORED_REPEAT);
	const slabs = texture(SLAB_ROWS, SLAB_TABLE_ROWS, gl.RGBA16F, gl.REPEAT);
	const air = texture(256, 1, gl.RGBA16F, gl.CLAMP_TO_EDGE);
	const wordMask = texture(1, 1, gl.RGBA8, gl.CLAMP_TO_EDGE);
	const stone = texture(GRAIN_SIZE, GRAIN_SIZE, gl.RGBA8, gl.REPEAT);
	const sky = texture(CLOUD_WIDTH, CLOUD_HEIGHT, gl.RGBA8, gl.MIRRORED_REPEAT);
	const even = texture(MIRROR_WIDTH, EVEN_LEVELS.rows, gl.RGBA16F, gl.CLAMP_TO_EDGE);
	const odd = texture(MIRROR_WIDTH, ODD_LEVELS.rows, gl.RGBA16F, gl.CLAMP_TO_EDGE);
	const evenTarget = targetFor(even);
	const oddTarget = targetFor(odd);
	const halvings = [
		{ source: even, from: 0, rows: 512, target: oddTarget, into: 0 },
		{ source: odd, from: 0, rows: 256, target: evenTarget, into: EVEN_LEVELS.second },
		{ source: even, from: EVEN_LEVELS.second, rows: 128, target: oddTarget, into: ODD_LEVELS.third },
		{ source: odd, from: ODD_LEVELS.third, rows: 64, target: evenTarget, into: EVEN_LEVELS.fourth },
		{ source: even, from: EVEN_LEVELS.fourth, rows: 32, target: oddTarget, into: ODD_LEVELS.fifth },
	];

	const frame = new Float32Array(FRAME_FLOATS);
	const frameBuffer = gl.createBuffer();
	gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, frameBuffer);
	gl.bufferData(gl.UNIFORM_BUFFER, frame.byteLength, gl.DYNAMIC_DRAW);

	let state: "compiling" | "ready" | "failed" = "compiling";
	let shownPalette: Palette | null = null;
	let shownLook: Look | null = null;
	let shownQuiet: Camera["quiet"] | null = null;
	let shownClock = 0;
	let shownFlare = 0;
	let crowdShown = 0;
	let crowd = 0;
	let firstJoint = 0;
	let dryness = 0;

	const load = (unit: number, width: number, height: number, table: Float32Array<ArrayBuffer>) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RGBA, gl.FLOAT, table);
	};

	const fill = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
	const put = (slot: number, x: number, y: number, z: number, w: number) => {
		frame[slot * 4] = x;
		frame[slot * 4 + 1] = y;
		frame[slot * 4 + 2] = z;
		frame[slot * 4 + 3] = w;
	};
	const putColor = (slot: number, color: Rgb, beside: number) => put(slot, color[0], color[1], color[2], beside);

	const connect = ({ program, at }: Program, units: Record<string, number>) => {
		gl.useProgram(program);
		const block = gl.getUniformBlockIndex(program, "Frame");
		if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0);
		for (const [name, unit] of Object.entries(units)) gl.uniform1i(gl.getUniformLocation(program, name), unit);
		for (const name of ["uSource", "uRows"]) at[name] = gl.getUniformLocation(program, name);
	};
	const linked = (...asked: Program[]) =>
		fence
			? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED
			: !parallel || asked.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));
	const works = ({ program }: Program) => gl.getProgramParameter(program, gl.LINK_STATUS);
	const bake = ({ program }: Program, unit: number, width: number, height: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, targetFor(unit));
		gl.viewport(0, 0, width, height);
		gl.useProgram(program);
		fill();
		gl.activeTexture(gl.TEXTURE0 + unit);
	};
	const bakeStone = () => {
		bake(grain, stone, GRAIN_SIZE, GRAIN_SIZE);
		withMips();
		if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 4);
	};
	const oneChorePerFrame = [
		() => load(ridges, RIDGE_STEPS, 2, raiseRidges()),
		() => load(slabs, SLAB_ROWS, SLAB_TABLE_ROWS, laySlabs()),
		() => {
			load(layers, LAYER_STEPS, 1, foldLayers());
			withMips();
		},
		bakeStone,
		() => bake(cloud, sky, CLOUD_WIDTH, CLOUD_HEIGHT),
	];
	const connectAll = () => {
		connect(mirror, { uAir: air, uLayers: layers, uRidges: ridges, uStone: stone, uClouds: sky, uWords: wordMask });
		connect(scene, { uAir: air, uLayers: layers, uRidges: ridges, uStone: stone, uClouds: sky, uSlabs: slabs, uMirrorEven: even, uMirrorOdd: odd });
		connect(soften, {});
		connect(walker, {});
		gl.uniform4fv(gl.getUniformLocation(walker.program, "uWalker"), GROUP.flatMap(({ aside, away, tall, seed }) => [aside, away, tall, seed]));
		gl.uniform4fv(gl.getUniformLocation(walker.program, "uOutfit"), GROUP.flatMap(({ hem, flare, hair, pose }) => [hem, flare, hair, pose]));
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
	};

	const describeLook = ({ palette, mirage, wetness, slabsPerMeter, walkers }: Look, camera: Camera, words: Words | null) => {
		const { focal, aspect, side } = camera;
		putColor(1, palette.farRidge, mirage);
		putColor(2, palette.nearRidge, wetness);
		putColor(4, palette.ink, focal);
		putColor(5, palette.shade, camera.lift);
		putColor(6, palette.stone, slabsPerMeter);
		const edge = aspect / focal;
		const begin = words ? Math.min(edge - 0.06, words.end / focal + 0.022) : edge * 0.12 - 0.07;
		const room = clamp((edge - begin - 0.03) / GROUP[GROUP.length - 1].aside, 0.6, 1);
		crowd = 0;
		while (crowd < walkers && begin + GROUP[crowd].aside * room + 0.014 < edge) crowd++;
		putColor(7, palette.joint, side * (begin - edge * (words ? SUN_ASIDE : 0.12)));
		putColor(8, palette.sunFoot, palette.sunGain);
		put(16 + WAVES, palette.air[0], palette.air[1], palette.air[2], side * room);
		firstJoint = jointPastWords(camera, slabsPerMeter);
		dryness = palette.dryness + (0.94 - palette.dryness) * (1 - smooth(0.8, 1.4, aspect));
	};

	const kindle = ({ palette, glow }: Look, { clock, flare }: Journey) => {
		const kindled = 0.06 + 0.94 * smooth(0, 1.3, clock);
		const bright = (1 + 0.5 * flare) * kindled;
		put(0, palette.sun[0] * bright, palette.sun[1] * bright, palette.sun[2] * bright, (glow * (1 + 0.7 * flare)) / kindled);
		crowdShown = clamp((clock - 1.2) / 1.4);
		shownClock = clock;
		shownFlare = flare;
	};

	const describeView = (journey: Journey, { focal, aspect, lift, sunX, sunY, sunRadius, sin, cos, quiet }: Camera, words: Words | null) => {
		const { roll, shift } = journey;
		put(3, sunX, sunY, sunRadius, dryness);
		frame[5 * 4 + 3] = lift;
		put(9, canvas.width, canvas.height, aspect / focal + 0.05, (1 + lift) / focal + 0.12);
		put(10, sin, cos, Math.cos(roll.at), Math.sin(roll.at));
		if (words) put(11, (words.left + shift.at) / focal, (words.bottom - sinkOfTitle(journey) * words.height) / focal, words.width / focal, words.height / focal);
		else put(11, -10, -10, 1, 1);
		const dry = copyToCome(journey) * 0.7;
		put(12, quiet[0], quiet[1], quiet[2] - dry, quiet[3] - dry);
	};

	const describeMoment = ({ drift, wind, stride, slabs, stone, warmX, warmZ, warm, flash, waveTable }: Journey) => {
		put(13, drift, 0.16 * Math.sin(wind), stride, crowdShown);
		put(14, firstJoint, slabs, 0.2, stone);
		put(15, warmX, warmZ, warm, flash);
		frame.set(waveTable, 16 * 4);
		gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frame);
	};

	const paintMirror = () => {
		gl.useProgram(mirror.program);
		gl.bindFramebuffer(gl.FRAMEBUFFER, evenTarget);
		gl.viewport(0, 0, MIRROR_WIDTH, MIRROR_HEIGHT);
		fill();
		gl.useProgram(soften.program);
		for (let i = 0; i < halvings.length; i++) {
			const { source, from, rows, target, into } = halvings[i];
			gl.bindFramebuffer(gl.FRAMEBUFFER, target);
			gl.viewport(0, into, MIRROR_WIDTH, rows / 2);
			gl.uniform1i(soften.at.uSource, source);
			gl.uniform3f(soften.at.uRows, rows, from, into);
			fill();
		}
	};

	const paintView = () => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.useProgram(scene.program);
		fill();
		if (crowd === 0) return;
		gl.useProgram(walker.program);
		gl.enable(gl.BLEND);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, crowd);
		gl.disable(gl.BLEND);
	};

	return {
		gl,
		state() {
			if (state !== "compiling" || gl.isContextLost()) return state;
			if (oneChorePerFrame.length > 0) {
				if (oneChorePerFrame.length > 2 || linked(grain, cloud)) oneChorePerFrame.shift()?.();
			} else if (linked(...programs)) {
				const broken = programs.filter((one) => !works(one));
				if (broken.length > 0 && gl.isContextLost()) return state;
				for (const { program } of broken) {
					const logs = (gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader));
					console.warn(["GridHorizon: a shader did not build.", gl.getProgramInfoLog(program), ...logs].filter(Boolean).join("\n"));
				}
				state = broken.length > 0 ? "failed" : "ready";
				if (state === "ready") connectAll();
			}
			return state;
		},
		castWords(picture) {
			gl.activeTexture(gl.TEXTURE0 + wordMask);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
			gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		},
		draw(look, journey, camera, metrics, words) {
			if (canvas.width !== metrics.bufferWidth || canvas.height !== metrics.bufferHeight) {
				canvas.width = metrics.bufferWidth;
				canvas.height = metrics.bufferHeight;
			}
			if (shownPalette !== look.palette) {
				shownPalette = look.palette;
				load(air, 256, 1, look.palette.air);
			}
			const relit = look !== shownLook || camera.quiet !== shownQuiet;
			if (relit) {
				shownLook = look;
				shownQuiet = camera.quiet;
				describeLook(look, camera, words);
			}
			if (relit || journey.stirred) {
				journey.stirred = false;
				if (relit || journey.clock !== shownClock || journey.flare !== shownFlare) kindle(look, journey);
				describeView(journey, camera, words);
			}
			describeMoment(journey);
			paintMirror();
			paintView();
		},
		dispose() {
			for (const { program } of programs) gl.deleteProgram(program);
			for (const one of textures) gl.deleteTexture(one);
			for (const one of targets) gl.deleteFramebuffer(one);
			gl.deleteBuffer(frameBuffer);
		},
	};
}
