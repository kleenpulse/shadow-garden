import type { Point } from "./canvas-camera";
import { noiseOf } from "./canvas-card";

const SPAN = 9;
export const REACH = 3;

const PLIES = [
	{ size: 260, many: 30, tones: ["#00000030", "#0000001f", "#ffffff12", "#ffffff24", "#6b2f0a33"] },
	{ size: 386, many: 34, tones: ["#0000002b", "#ffffff1c", "#6b2f0a2e"] },
];

function crumbsOf(tone: string, size: number, many: number) {
	const random = noiseOf(`cork ${size} ${tone}`);
	let crumbs = "";
	for (let i = 0; i < many; i++) {
		const [x, y, wide] = [random() * size, random() * size, 1.2 + random() ** 2.4 * 7];
		const [long, flat, turn, lean] = [wide * (1.3 + random() * 0.9), wide * (1 + random() * 0.6), random() * 180, random() * 70 - 35];
		const near = wide * 1.7;
		const across = x < near ? [0, size] : x > size - near ? [0, -size] : [0];
		const down = y < near ? [0, size] : y > size - near ? [0, -size] : [0];
		for (const dx of across) for (const dy of down) crumbs += `<rect x="${(-long / 2).toFixed(1)}" y="${(-flat / 2).toFixed(1)}" width="${long.toFixed(1)}" height="${flat.toFixed(1)}" rx="${(wide * 0.3).toFixed(1)}" transform="translate(${(x + dx).toFixed(1)} ${(y + dy).toFixed(1)})rotate(${turn.toFixed()})skewX(${lean.toFixed()})"/>`;
	}
	return `<g fill="${tone}">${crumbs}</g>`;
}

const tileOf = ({ size, many, tones }: (typeof PLIES)[number]) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}">${tones.map((tone) => crumbsOf(tone, size, many)).join("")}</svg>`)}")`;

const FALL = [[0, 0], [20, 2], [34, 7], [46, 14], [56, 21], [65, 29], [73, 37], [80, 47], [87, 62], [94, 82], [100, 100]];
const GLOW_ENDS = 65;

function shadeOf(glow: number[], lit: number, dusk: number[], dim: number) {
	const stops = FALL.map(([at, part]) => {
		const over = lit * Math.max(0, 1 - at / GLOW_ENDS);
		const under = (1 - over) * dim * (part / 100);
		const mixed = glow.map((value, i) => Math.round((value * over + dusk[i] * under) / (over + under)));
		return `rgb(${mixed.join(" ")} / ${(over + under).toFixed(4)}) ${at}%`;
	});
	return `radial-gradient(75% 85% at 50% 42%, ${stops.join()})`;
}

export const DAY = shadeOf([255, 243, 214], 0.12, [26, 13, 4], 0.5);
export const NIGHT = shadeOf([255, 217, 160], 0.09, [5, 3, 2], 0.85);

export const CORK = PLIES.map(tileOf).join();
export const GRAINS = PLIES.map(({ size }) => size);

export function wallAt(sizes: number[], middle: Point, view: { width: number; height: number }, zoom: number) {
	const [width, height] = [view.width * SPAN, view.height * SPAN];
	const [left, top] = [Math.round(middle.x - width / 2), Math.round(middle.y - height / 2)];
	const cells = sizes.map((size) => {
		let cell = size * zoom;
		while (cell < 11) cell *= 2;
		return cell;
	});
	const first = (at: number, edge: number, cell: number) => `${(Math.round(at / cell) * cell - edge).toFixed(3)}px`;
	return {
		left: `${left}px`,
		top: `${top}px`,
		width: `${width}px`,
		height: `${height}px`,
		backgroundSize: cells.map((cell) => `${cell.toFixed(3)}px ${cell.toFixed(3)}px`).join(),
		backgroundPosition: cells.map((cell) => `${first(middle.x, left, cell)} ${first(middle.y, top, cell)}`).join(),
	};
}
