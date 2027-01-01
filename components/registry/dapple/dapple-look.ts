export type Rgb = [number, number, number];

export interface Look {
	lit: Rgb;
	shade: Rgb;
	tint: Rgb;
	relief: number;
}

export const within = (value: number, low: number, high: number, usual: number) => {
	const given = Number(value ?? NaN);
	return Math.min(high, Math.max(low, Number.isFinite(given) ? given : usual));
};

export function readColor(color: string, usual: string): Rgb {
	const given = /^#((?:[\da-f]{3,4}){1,2})$/i.exec(String(color))?.[1];
	if (!given) console.warn(`Dapple needs a hex color, not "${color}". It uses ${usual}.`);
	const digits = given ?? usual.slice(1);
	const wide = digits.length > 4 ? digits : digits.replace(/./g, "$&$&");
	const part = (from: number) => (Number.parseInt(wide.slice(from, from + 2), 16) / 255) ** 2;
	return [part(0), part(2), part(4)];
}

export const toByte = (part: number) => 255 * Math.sqrt(part);
export const toCss = (color: Rgb) => `rgb(${color.map((part) => Math.round(toByte(part))).join(" ")})`;

export const grayOf = ([red, green, blue]: Rgb) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;
export const isNight = (shade: Rgb) => grayOf(shade) < 0.26;

export const inkOn = (ground: Rgb, isDark = isNight(ground)) => {
	const gray = grayOf(ground);
	if (isDark) return gray > 0.16 ? "#ffffff" : "#f4f1ea";
	return gray < 0.42 ? "#000000" : "#15121c";
};

export function tintOf(lit: Rgb): Rgb {
	const gray = grayOf(lit);
	const tint = (part: number) => within((part / gray) ** 2.2, 0.6, 1.5, 1);
	return [tint(lit[0]), tint(lit[1]), tint(lit[2])];
}
