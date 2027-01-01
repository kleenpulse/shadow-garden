export type Rgb = [number, number, number];

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const LIGHT_FROM = 0.18;
const READABLE = 4.5;

const fraction = (value: number) => Math.min(1, Math.max(0, value));

export const readHex = (color: string, fallback: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits) console.warn(`Intaglio needs a hex color, not "${color}". It uses ${fallback}.`);
	const given = digits ?? fallback.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};

export const toLight = (hex: string) =>
	[1, 3, 5].map((at) => {
		const value = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
		return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
	}) as Rgb;

export const toHex = (light: Rgb) =>
	`#${light
		.map((value) => Math.round(255 * (value <= 0.0031308 ? 12.92 * fraction(value) : 1.055 * fraction(value) ** (1 / 2.4) - 0.055)))
		.map((value) => value.toString(16).padStart(2, "0"))
		.join("")}`;

export const brightness = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export const isLight = (paper: Rgb) => brightness(paper) > LIGHT_FROM;

export const readableOn = (paper: Rgb) => {
	const [soft, hard] = isLight(paper) ? ["#1d1a26", "#000000"] : ["#f4f1ea", "#ffffff"];
	const [darker, lighter] = [brightness(paper), brightness(toLight(soft))].sort((a, b) => a - b);
	return (lighter + 0.05) / (darker + 0.05) >= READABLE ? soft : hard;
};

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

const fromLab = ([lightness, a, b]: Rgb) => {
	const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
	return [
		4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
		-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
		-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
	].map(fraction) as Rgb;
};

export const between = (one: Rgb, other: Rgb) => {
	const [lightA, a1, b1] = toLab(one);
	const [lightB, a2, b2] = toLab(other);
	const [a, b] = [a1 + a2, b1 + b2];
	const strength = (Math.hypot(a1, b1) + Math.hypot(a2, b2)) / 2 / Math.max(Math.hypot(a, b), 0.0001);
	return fromLab([(lightA + lightB) / 2 + 0.06, a * strength, b * strength]);
};
