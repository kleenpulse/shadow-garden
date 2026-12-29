import { createWeather, type Sea, type Sheet, type SkyPart } from "./tidal-sea";
import { CLOUD_BASE, EMBER, REDDENING } from "./tidal-sky";
import { WIND, dice } from "./tidal-waves";

type Rgb = [number, number, number];

export const COLORS = { water: "#0b3b40", sky: "#2b3a4a", sun: "#ffb56b", foam: "#e8f0ee" };
export const HORIZON = 0.59;
export const SUN_AT = 0.665;

const HEX = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const INK = { dark: "#0a1418", light: "#eee9dd" };
const PLATES = {
	[INK.dark]: { ground: INK.light, lit: "#fffdf6", text: INK.dark },
	[INK.light]: { ground: INK.dark, lit: "#1d343c", text: INK.light },
};
const FAR_BLOWN = 70;
const TILES_AT_REST = 1.6;
const TILES_IN_HASTE = 4;
const TILES_IN_A_STILL = 12;
const STRIPS = { first: 6, later: 14 };
const START = { x: 12400, z: 5200 };
const VIEW = 0.694;

const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const ease = (t: number) => t * t * (3 - 2 * t);
const each = (color: Rgb, change: (part: number, k: number) => number) => color.map(change) as Rgb;
const scaled = (color: Rgb, size: number) => each(color, (part) => part * size);
const grayOf = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
const exposed = (light: Rgb) => each(light, (part) => 1 - Math.exp(-part));
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

function toLinear(color: string, spare: string): Rgb {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits && process.env.NODE_ENV !== "production") console.warn(`Tidal needs a hex color, not "${color}". It uses ${spare}.`);
	const given = digits ?? spare.slice(1);
	const full = given.length < 5 ? given.replace(/./g, "$&$&") : given;
	return [0, 2, 4].map((at) => {
		const part = Number.parseInt(full.slice(at, at + 2), 16) / 255;
		return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	}) as Rgb;
}

const toBytes = (color: Rgb) => color.map((part) => Math.round(255 * clamp(part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055, 0, 1)));

const inkOn = (ground: number) => (contrast(grayOf(toLinear(INK.dark, INK.dark)), ground) > contrast(grayOf(toLinear(INK.light, INK.light)), ground) ? INK.dark : INK.light);

function clearSky({ band, upper, beam }: Record<"band" | "upper" | "beam", Rgb>, aside: number, high: number, sunHeight: number) {
	const along = Math.hypot(0.6 * aside, 1.3 * (high - sunHeight));
	const glow = 0.2 * Math.exp(-along / 0.4) + 1.1 * Math.exp(-along / 0.15);
	const halo = 1.8 * Math.exp(-Math.hypot(aside, high - sunHeight) / 0.035);
	const air = each(band, (part, k) => mix(part, upper[k], 1 - Math.exp(-7 * high)));
	return each(air, (part, k) => {
		const ember = beam[k] ** EMBER[k];
		return mix(part, 1.25 * ember * air[1], 0.78 * Math.exp(-along / REDDENING[k])) + ember * glow + beam[k] * halo;
	});
}

interface SkyPalette {
	skyColor: string;
	sunColor: string;
	sunHeight: number;
	clouds: number;
	clearStrip: number;
}

export function readSky({ skyColor, sunColor, sunHeight, clouds, clearStrip }: SkyPalette) {
	const sky = toLinear(skyColor, COLORS.sky);
	const strongest = clamp(Math.max(...sky), 0.004, 0.985);
	const dense = -Math.log(1 - strongest);
	const open = Math.min(1.9, 8 * dense);
	const deck = scaled(sky, 1 / strongest);
	const upper = each(deck, (part) => open * mix(part, 1, 0.72));
	const band = scaled(upper, 0.8);
	const beam = scaled(
		each(toLinear(sunColor, COLORS.sun), (part) => part ** 0.85),
		clamp((dense / 0.071) ** 0.35, 0.45, 1.15),
	);
	return {
		deck,
		upper,
		band,
		beam,
		floor: (0.32 * dense) / open,
		sun: [0, sunHeight, -Math.sqrt(1 - sunHeight * sunHeight)] as Rgb,
		cover: 1.32 * clouds ** 0.54 - 0.4,
		shore: CLOUD_BASE / clamp(clearStrip, 0.05, 0.3),
	};
}

type Sky = ReturnType<typeof readSky>;

export function readLight(sky: Sky, waterColor: string, foamColor: string) {
	const { band, upper, sun } = sky;
	const water = toLinear(waterColor, COLORS.water);
	const behindTitle = clearSky(sky, -0.5, 0.05, sun[1]);
	const seaGray = grayOf(exposed(each(band, (part, k) => 0.05 * part + 0.39 * water[k] * upper[k])));
	const waterInk = contrast(grayOf(toLinear(INK.light, INK.light)), 0.6 * seaGray) > 4.5 ? INK.light : INK.dark;
	return {
		sky,
		water,
		foam: toLinear(foamColor, COLORS.foam),
		horizonInk: inkOn(grayOf(exposed(behindTitle))),
		waterInk,
		plate: PLATES[waterInk === INK.light ? INK.dark : INK.light],
	};
}

type Light = ReturnType<typeof readLight>;

function toPicture(wide: number, high: number, colorAt: (x: number, y: number) => Rgb) {
	const file = new Uint8Array(54 + wide * high * 3);
	const head = new DataView(file.buffer);
	head.setUint16(0, 0x4d42, true);
	for (const [at, value] of [[2, file.length], [10, 54], [14, 40], [18, wide], [22, high], [26, 0x180001]]) head.setUint32(at, value, true);
	for (let row = 0; row < high; row++) {
		for (let column = 0; column < wide; column++) {
			file.set(toBytes(exposed(colorAt((column + 0.5) / wide, 1 - (row + 0.5) / high))).reverse(), 54 + (row * wide + column) * 3);
		}
	}
	return `url(data:image/bmp;base64,${btoa(String.fromCharCode(...file))})`;
}

export function paintStandIn({ sky, water }: Light) {
	const { deck, upper, beam, floor, sun, cover } = sky;
	const covered = clamp(2 * cover, 0, 1);
	const above = toPicture(32, 32, (x, down) => {
		const high = (1 - down) * HORIZON * VIEW;
		const aside = (x - SUN_AT) * 1.6 * VIEW;
		const gap = Math.exp(-(((aside / 0.2) ** 2 + ((high - sun[1]) / 0.07) ** 2) ** 1.4));
		const cloudy = covered * (1 - gap) * ease(clamp((high - 0.066) / 0.042, 0, 1));
		return each(clearSky(sky, aside, high, sun[1]), (part, k) => mix(part, upper[k] * deck[k] * (floor + 0.02) + 0.03 * beam[k], cloudy));
	});
	const sea = toPicture(32, 24, (x, down) => {
		const y = down * (1 - HORIZON);
		const path = 0.15 * Math.exp(-(((x - SUN_AT) / (0.07 + 0.3 * y)) ** 2));
		return each(upper, (part, k) => 0.46 * part * water[k] + 0.038 * part + path * beam[k]);
	});
	return {
		backgroundImage: `${above}, ${sea}`,
		backgroundSize: `100% ${HORIZON * 100}%, 100% ${100 - HORIZON * 100}%`,
		backgroundPosition: "top, bottom",
	};
}

export function drawGlitter() {
	const random = dice(5);
	return Array.from({ length: 46 }, (_, i) => {
		const down = 0.6 + 40 * ((i + random()) / 46) ** 1.7;
		const wide = (0.7 + 0.16 * down) * (0.5 + random());
		const x = 50 + (random() - 0.5) * (3 + 0.75 * down) - wide / 2;
		return `M${x.toFixed(2)} ${down.toFixed(2)}h${wide.toFixed(2)}`;
	}).join("");
}

export function dressSea(sheet: Sheet, { water, foam, waterInk }: Light, { sun, beam }: Sky) {
	sheet.sun.set(sun);
	sheet.sun[3] = waterInk === INK.light ? 1 : 0;
	sheet.water.set(water);
	sheet.beam.set(beam);
	sheet.foam.set(foam);
}

export function createSkies() {
	const weather = createWeather();
	const paintedAt = [0, 0];
	let stage: "sketching" | "resting" | "painting" | "fading" = "resting";
	let painted: Sky | null = null;
	let seen: Sky | null = null;
	let isRough = false;
	let strip = 0;
	let blown = 0;
	let shown = 0;
	let share = 0;

	const begin = (sea: Sea, next: Sky, side: number, ahead: number) => {
		painted = next;
		paintedAt[side] = blown + ahead;
		weather.sunward.set(next.sun);
		weather.wind.set([(START.x + paintedAt[side] * WIND.x) % 23100, (START.z + paintedAt[side] * WIND.z) % 23100, next.cover, next.shore]);
		weather.deck.set([...next.deck, next.floor]);
		weather.band.set(next.band);
		weather.upper.set(next.upper);
		weather.dawn.set([...next.beam, 0.16]);
		sea.beginSky(weather, side);
		stage = "painting";
	};

	const sketch = (sea: Sea, next: Sky) => {
		if (stage !== "sketching") {
			if (share > 0.5) shown = 1 - shown;
			share = 0;
			strip = 0;
			isRough = true;
			begin(sea, next, 1 - shown, 0);
		}
		const strips = seen ? STRIPS.later : STRIPS.first;
		sea.sketchSky(strip++, strips);
		stage = strip < strips ? "sketching" : "painting";
		if (stage === "sketching") return;
		paintedAt[shown] = paintedAt[1 - shown];
		seen = painted;
		sea.reflect(shown);
	};

	const show = (sea: Sea) => {
		shown = 1 - shown;
		share = 0;
		isRough = false;
		stage = "resting";
		sea.reflect(shown);
	};

	return {
		seen: () => seen,
		isRough: () => isRough,
		isSettled: (sea: Sea, part: SkyPart) => stage === "resting" && sea.isPainted(part),
		forget() {
			painted = seen = null;
			stage = "resting";
		},
		tend(sea: Sea, next: Sky, flow: number, dt: number, stillNeeds: SkyPart | null) {
			blown += flow;
			if (painted !== next || stage === "sketching") return sketch(sea, next);
			if (stage === "resting") {
				const isDone = sea.paintSky(stillNeeds ? TILES_IN_A_STILL : TILES_AT_REST, stillNeeds ?? "whole");
				if (stillNeeds || !isDone || Math.abs(blown - paintedAt[shown]) * WIND.x < FAR_BLOWN) return;
				begin(sea, next, 1 - shown, (FAR_BLOWN * Math.sign(flow)) / WIND.x);
			}
			if (stage === "painting") {
				const tiles = stillNeeds ? TILES_IN_A_STILL : isRough ? TILES_IN_HASTE : TILES_AT_REST;
				if (sea.paintSky(tiles, stillNeeds ?? (isRough ? "ahead" : "whole"))) stage = "fading";
				return;
			}
			share += stillNeeds ? 1 : dt / (isRough ? 0.5 : 3.2);
			if (share >= 1) return show(sea);
			sea.reflect(shown ? 1 - ease(share) : ease(share));
		},
		describe({ beam, frame }: Sheet) {
			beam[3] = shown ? 1 - ease(share) : ease(share);
			frame[2] = blown - paintedAt[0];
			frame[3] = blown - paintedAt[1];
		},
	};
}
