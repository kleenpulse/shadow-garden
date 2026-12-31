export type Rgb = [number, number, number];

export interface Look {
	water: Rgb;
	bed: Rgb;
	caustics: number;
	ripple: number;
	clarity: number;
}

export const COLORS = { water: "#0a3430", floor: "#575147", patches: "#e85c2c" };

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const BARE_FLOOR = [0.234, 0.213, 0.155];
const SKYLIGHT = [0.26, 0.36, 0.4];
const SUNLIGHT = [1.42, 1.16, 0.88];

export const clamp = (value: number, low: number, high: number) => (value < low ? low : value > high ? high : value);
export const distance = (x: number, y: number) => Math.sqrt(x * x + y * y);

export function readColor(color: string, instead: string) {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits) console.warn(`Koi needs a hex color, not "${color}". It uses ${instead}.`);
	const full = digits ?? instead.slice(1);
	const pairs = full.length < 5 ? full.replace(/./g, "$&$&") : full;
	return [0, 2, 4].map((at) => {
		const value = Number.parseInt(pairs.slice(at, at + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	}) as Rgb;
}

export const relativeToFloor = (color: Rgb) => color.map((value, i) => value / BARE_FLOOR[i]) as Rgb;
export const murkOf = (clarity: number) => 2.1 / clarity;
const luminance = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function pondColor({ water, bed, clarity }: Look, sun: number) {
	const clearest = Math.max(...water, 1e-4);
	return water.map((tint, i) => {
		const ground = 1.5 * bed[i] * BARE_FLOOR[i] * (SKYLIGHT[i] * (0.74 + 0.26 * sun) + SUNLIGHT[i] * sun);
		const left = Math.exp(-0.46 * (0.42 + 0.78 * (1 - tint / clearest)) * murkOf(clarity));
		return (ground * left + tint * 1.224 * (1 - left)) * (0.58 + 0.42 * sun) + 0.002;
	}) as Rgb;
}

export const writeColor = (color: Rgb) => `rgb(${color.map((value) => Math.round(255 * clamp(value, 0, 1) ** (1 / 2.2))).join(" ")})`;
export const paintWater = (look: Look, sun: number) => writeColor(pondColor(look, sun));

export function inkOn(look: Look) {
	const light = luminance(pondColor(look, 0));
	return light > 0.179 ? "#000000" : light > 0.12 ? "#ffffff" : "#f4f8f6";
}
