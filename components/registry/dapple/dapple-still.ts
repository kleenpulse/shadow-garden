import { grayOf, toByte, toCss, type Look, type Rgb } from "./dapple-look";
import { EXPOSURE, type Air, type Wall } from "./dapple-scene";
import { RAYS } from "./dapple-sky";
import { BOUGHS, FLOATS_PER_LEAF, growBough, growBranch, outlineOf, type Tree } from "./dapple-tree";
import type { Spot } from "./dapple-wind";

const UNITS_PER_TEXEL = { crown: 4, light: 6 };
const POINTS_PER_SIDE = 9;
const RINGS = 9;
const AROUND = [
	[0, 0],
	[-1, -1],
	[1, -1],
	[-1, 1],
	[1, 1],
];
const WOOD = 0.97;

const skyAt = (down: number) => 1.09 - 0.18 * down;

interface Outline {
	along: number;
	broad: number;
	taper: number;
}

function outlineFor({ kind }: Tree): Outline[] {
	const { p, q, widest, stalk } = outlineOf(kind.foliage);
	return Array.from({ length: POINTS_PER_SIDE + 1 }, (_, i) => {
		const along = i / POINTS_PER_SIDE;
		const t = Math.max(0, (along - stalk) / (1 - stalk));
		return { along, broad: widest * t ** p * (1 - t) ** q, taper: Math.min(1, 5 * along, 5 - 5 * along) };
	});
}

function traceLeaf(ink: CanvasRenderingContext2D, twigs: Float32Array, at: number, outline: Outline[], grow: number) {
	const x = twigs[at];
	const y = twigs[at + 1];
	const cos = Math.cos(twigs[at + 2]);
	const sin = Math.sin(twigs[at + 2]);
	const length = twigs[at + 3];
	const isLeaf = twigs[at + 7] > 0;
	const halfWidth = twigs[at + 4] * (isLeaf ? 0.8 + 0.2 * Math.cos(twigs[at + 6] * 3) : 1);
	const longer = isLeaf ? grow : 0;
	const point = ({ along, broad, taper }: Outline, side: number) => {
		const edge = isLeaf ? Math.max(halfWidth * broad, 0.9) + grow * taper : halfWidth + grow;
		const way = along * length + longer * (2 * along - 1);
		const across = twigs[at + 11] * length * along * (1 - along) + side * Math.max(0, edge);
		ink.lineTo(x + cos * way - sin * across, y + sin * way + cos * across);
	};
	ink.moveTo(x - cos * longer, y - sin * longer);
	for (let i = 0; i < outline.length; i++) point(outline[i], 1);
	for (let i = outline.length - 1; i >= 0; i--) point(outline[i], -1);
}

function makeSheet(wide: number, high: number) {
	const canvas = document.createElement("canvas");
	canvas.width = wide;
	canvas.height = high;
	return { canvas, ink: canvas.getContext("2d") };
}

const blurAlong = (values: Float32Array, step: number) => values.map((value, i) => 0.5 * value + 0.25 * ((values[i - step] ?? value) + (values[i + step] ?? value)));

function hangCrown(tree: Tree) {
	const { margin, sunSize } = tree.kind;
	const step = UNITS_PER_TEXEL.crown;
	const soft = Math.max(5, 0.25 * sunSize);
	const wide = Math.ceil((tree.width + 2 * margin) / step);
	const high = Math.ceil((tree.height + 2 * margin) / step);
	const open = new Float32Array(wide * high).fill(1);
	for (let bough = 0; bough < BOUGHS.length; bough++) {
		const leaves = growBough(tree, bough);
		for (let at = 0; at < leaves.length; at += FLOATS_PER_LEAF) {
			const x = (leaves[at] + margin) / step - 0.5;
			const y = (leaves[at + 1] + margin) / step - 0.5;
			const cos = Math.cos(leaves[at + 2]);
			const sin = Math.sin(leaves[at + 2]);
			const length = leaves[at + 3];
			const broad = leaves[at + 4] * (0.8 + 0.2 * Math.cos(leaves[at + 6] * 3));
			const pad = (broad + soft / 2) / step;
			const acrossX = (cos * length) / step;
			const acrossY = (sin * length) / step;
			const right = Math.min(wide - 1, x + Math.max(0, acrossX) + pad);
			const bottom = Math.min(high - 1, y + Math.max(0, acrossY) + pad);
			for (let row = Math.max(0, Math.ceil(y + Math.min(0, acrossY) - pad)); row <= bottom; row++)
				for (let column = Math.max(0, Math.ceil(x + Math.min(0, acrossX) - pad)); column <= right; column++) {
					const awayX = (column - x) * step;
					const awayY = (row - y) * step;
					const way = awayX * cos + awayY * sin;
					const along = Math.min(1, Math.max(0, way / length));
					const side = broad * 2.6 * Math.sqrt(along) * (1 - along) - Math.abs(awayY * cos - awayX * sin);
					const shade = Math.min(side, way, length - way) / soft + 0.5;
					if (shade > 0) open[row * wide + column] *= 1 - WOOD * Math.min(1, shade);
				}
		}
	}
	return { open: blurAlong(blurAlong(open, 1), wide), wide };
}

function castLight(tree: Tree, crown: ReturnType<typeof hangCrown>, { sun }: Air, { lit, shade, tint }: Look, farTwigs: Float32Array, corner: Spot, shadeAt: (y: number) => string) {
	const { sunSize, margin } = tree.kind;
	const reach = sunSize / UNITS_PER_TEXEL.crown;
	const steps = Int32Array.from({ length: RAYS }, (_, i) => Math.round(sun.rays[i * 3 + 1] * reach) * crown.wide + Math.round(sun.rays[i * 3] * reach));
	const wide = Math.ceil(tree.width / UNITS_PER_TEXEL.light);
	const high = Math.ceil(tree.height / UNITS_PER_TEXEL.light);
	const { canvas, ink } = makeSheet(wide, high);
	const picture = new ImageData(wide, high);
	for (let y = 0; y < high; y++) {
		const row = Math.round((((y + 0.5) * tree.height) / high + margin) / UNITS_PER_TEXEL.crown);
		const sky = skyAt((y + 0.5) / high);
		for (let x = 0; x < wide; x++) {
			const column = Math.round((((x + 0.5) * tree.width) / wide + margin) / UNITS_PER_TEXEL.crown);
			const pixel = (y * wide + x) * 4;
			let seen = 0;
			let rim = 0;
			for (let i = 0; i < RAYS; i++) {
				const open = crown.open[row * crown.wide + column + steps[i]];
				seen += open;
				rim += open * sun.rays[i * 3 + 2];
			}
			for (let c = 0; c < 3; c++) {
				const light = Math.max(0, seen - (1.03 - 0.4 * tint[c]) * rim) * (1.28 / RAYS);
				const share = 1 - Math.exp(-(light ** 1.5) * EXPOSURE * tint[c]);
				picture.data[pixel + c] = toByte(shade[c] * sun.dusk[c] * sky + (lit[c] - shade[c]) * share * 0.95);
			}
			picture.data[pixel + 3] = 255;
		}
	}
	const dim = grayOf(shade);
	const bright = grayOf(lit);
	const past = (open: number) => (open * (Math.sqrt(bright) + Math.sqrt(dim))) / (Math.sqrt(dim + (bright - dim) * open) + Math.sqrt(dim));
	if (ink) {
		ink.putImageData(picture, 0, 0);
		ink.scale(wide / tree.width, high / tree.height);
		ink.translate(corner.x, corner.y);
		hangTwigs(ink, farTwigs, tree, Math.sqrt(sun.open), shadeAt, past);
	}
	const smooth = makeSheet(wide * 2, high * 2);
	AROUND.forEach(([x, y], i) => {
		if (!smooth.ink) return;
		smooth.ink.globalAlpha = 1 / Math.max(1, i);
		smooth.ink.drawImage(canvas, x, y, wide * 2, high * 2);
	});
	return smooth.canvas;
}

function hangTwigs(ink: CanvasRenderingContext2D, twigs: Float32Array, tree: Tree, sharpness: number, shadeAt: (y: number) => string, past = (open: number) => open) {
	const outline = outlineFor(tree);
	const isWood = (at: number) => twigs[at + 7] === 0;
	for (let from = 0, to = 0; from < twigs.length; from = to) {
		to = from + FLOATS_PER_LEAF;
		while (isWood(from) && isWood(to)) to += FLOATS_PER_LEAF;
		const solid = isWood(from) ? WOOD : 0.74 + 0.16 * ((twigs[from + 6] * 1.7) % 1);
		const blur = twigs[from + 5] * sharpness;
		const rings = blur < 1 ? 1 : RINGS;
		ink.fillStyle = shadeAt(twigs[from + 1]);
		for (let ring = 0; ring < rings; ring++) {
			ink.globalAlpha = 1 - past(1 - (solid * (ring + 1)) / rings) / past(1 - (solid * ring) / rings);
			ink.beginPath();
			for (let at = from; at < to; at += FLOATS_PER_LEAF) traceLeaf(ink, twigs, at, outline, blur * (1 - (2 * ring + 1) / rings));
			ink.fill();
		}
	}
}

const grow = (tree: Tree) => ({ tree, crown: hangCrown(tree), ...growBranch(tree.kind) });

export function createStill(canvas: HTMLCanvasElement) {
	const ink = canvas.getContext("2d");
	let grown: ReturnType<typeof grow> | null = null;
	return {
		draw(tree: Tree, look: Look, air: Air, { bufferWidth, bufferHeight, unitsWide, unitsHigh }: Wall) {
			if (grown?.tree !== tree) {
				grown = grow(tree);
				return false;
			}
			canvas.width = bufferWidth;
			canvas.height = bufferHeight;
			if (!ink) return true;
			const { crown, near, far } = grown;
			const corner = { x: (tree.width + unitsWide) / 2, y: (tree.height - unitsHigh) / 2 };
			ink.imageSmoothingQuality = "high";
			ink.scale(bufferWidth / unitsWide, bufferHeight / unitsHigh);
			ink.translate((unitsWide - tree.width) / 2, -corner.y);
			const shadeAt = (y: number) => toCss(look.shade.map((part, i) => part * air.sun.dusk[i] * skyAt((y + corner.y) / tree.height)) as Rgb);
			ink.drawImage(castLight(tree, crown, air, look, far, corner, shadeAt), 0, 0, tree.width, tree.height);
			ink.translate(corner.x, corner.y);
			hangTwigs(ink, near, tree, Math.sqrt(air.sun.open), shadeAt);
			return true;
		},
	};
}
export type Still = ReturnType<typeof createStill>;
