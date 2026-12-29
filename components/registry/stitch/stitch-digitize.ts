import { around, axis, norm, read, satin, seeded, type Slices, type Stitch, type Tile } from "./stitch-strokes";

export type Glyph = { sign: string; x: number; width: number; index: number; column: number };
export type Line = { baseline: number; glyphs: Glyph[] };
export type Layout = { font: string; size: number; spacing: number; direction: CanvasDirection; ascent: number; descent: number; lines: Line[] };
export type Print = { tile: Tile; mask: Uint8Array; scale: number; left: number; top: number };
export type Outline = { print: Print | null; weights: number[]; kept: number; thin: boolean };
export type Letter = { from: number; count: number; box: [number, number, number, number] };
export type Batch = { letter: Letter; data: Float32Array };
export type Digitizer = Generator<Outline | Batch | undefined, void, void>;

type Place = (x: number, y: number) => [number, number];
export type Plane = { from: Place; to: Place; turned: boolean };
type Loop = { x: Float32Array; y: Float32Array; count: number; length: number };
type Box = { left: number; right: number; top: number; bottom: number };
type Span = { row: number; from: number; to: number };
type Slot = Box & { glyphs: Glyph[]; baseline: number; sheet: Print; loops: Loop[] };

const DETAIL = 120;
const LIMIT = 1_200_000;
const SPACING = 0.5;
const SMALLEST = 20;
const LARGE = 48;
const THREADBARE = 0.07;
const SLANT = -0.6;
export const MARGIN = 0.2;
const STRIDE = 8;
const NO_LIGATURES = 0.01;
const SOFT_HYPHEN = "\u00ad";
const LETTER = /[\p{L}\p{N}]/u;
const INSIDE = /[\p{M}\u00ad'’._:]/u;
const SINKS = [1.4, 0.5, 0.15];
const TUCKS = [0.9, 0.4, 0.12];
const STRETCHES: [number, string][] = [[56, "ultra-condensed"], [69, "extra-condensed"], [81, "condensed"], [94, "semi-condensed"], [106, "normal"], [119, "semi-expanded"], [138, "expanded"], [175, "extra-expanded"], [Infinity, "ultra-expanded"]];
const PLAIN = { sunk: 0, tuck: 0, end: 0 };

const written = (sign: string, first: boolean, style: string, language: string) => {
	if (style === "uppercase" || (style === "capitalize" && first)) return sign.toLocaleUpperCase(language);
	return style === "lowercase" ? sign.toLocaleLowerCase(language) : sign;
};

const through = ([a, b, c, d, e, f, g, h, i]: number[]): Place => (x, y) => {
	const depth = g * x + h * y + i;
	return [(a * x + b * y + c) / depth, (d * x + e * y + f) / depth];
};

export function planeOf(film: HTMLElement): Plane | null {
	const css = getComputedStyle(film);
	const [width, height] = [Number.parseFloat(css.width), Number.parseFloat(css.height)];
	const [p, q, r, s] = Array.from(film.querySelectorAll("i"), (corner) => corner.getBoundingClientRect());
	const [ux, uy, vx, vy] = [q.x - r.x, q.y - r.y, s.x - r.x, s.y - r.y];
	const [tx, ty] = [p.x - q.x + r.x - s.x, p.y - q.y + r.y - s.y];
	const area = ux * vy - vx * uy;
	if (!(Math.abs(area) > 5e-5 * width * height)) return null;
	const [g, h, i] = [(tx * vy - vx * ty) / area / width, (ux * ty - tx * uy) / area / height, 1];
	const [a, b, c] = [(q.x - p.x) / width + g * q.x, (s.x - p.x) / height + h * s.x, p.x];
	const [d, e, f] = [(q.y - p.y) / width + g * q.y, (s.y - p.y) / height + h * s.y, p.y];
	return {
		to: through([a, b, c, d, e, f, g, h, i]),
		from: through([e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d]),
		turned: Math.abs(b) + Math.abs(d) + Math.abs(g) * width + Math.abs(h) * height > 1e-4,
	};
}

function flatten({ from, to, turned }: Plane, { left, right, top, bottom }: DOMRect, tall: number) {
	const [ax, ay] = from(left, top);
	const [bx, by] = from(right, bottom);
	if (!turned) return { x: Math.min(ax, bx), y: Math.min(ay, by), width: Math.abs(bx - ax), height: Math.abs(by - ay) };
	const [cx, cy] = from((left + right) / 2, (top + bottom) / 2);
	let [x, y, width] = [cx, cy, tall / 2];
	for (let pass = 0; pass < 12; pass++) {
		const spots = [-1, 1].flatMap((side) => [-1, 1].map((end) => to(x + (side * width) / 2, y + (end * tall) / 2)));
		const [xs, ys] = [0, 1].map((axis) => spots.map((spot) => spot[axis]));
		const [low, high, over, under] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
		const [nx, ny] = from((low + high) / 2, (over + under) / 2);
		x += cx - nx;
		y += cy - ny;
		const [head, foot] = [to(x - 0.5, y), to(x + 0.5, y)];
		width += (right - left + bottom - top - high + low - under + over) / (Math.abs(foot[0] - head[0]) + Math.abs(foot[1] - head[1]));
	}
	return { x: x - width / 2, y: y - tall / 2, width, height: tall };
}

export function readLayout(node: HTMLElement, plane: Plane): Layout | null {
	const css = getComputedStyle(node);
	const pen = document.createElement("canvas").getContext("2d");
	if (!pen) return null;
	const stretch = STRETCHES.find(([most]) => Number.parseFloat(css.fontStretch) < most)?.[1] ?? "normal";
	const caps = css.fontVariantCaps === "small-caps" ? "small-caps" : "normal";
	const font = [css.fontStyle, caps, css.fontWeight, stretch, css.fontSize, css.fontFamily].join(" ");
	pen.font = font;
	const metrics = pen.measureText("Hg");
	const size = Number.parseFloat(css.fontSize);
	const tall = Math.round(metrics.fontBoundingBoxAscent) + Math.round(metrics.fontBoundingBoxDescent);
	const language = /^(az|el|lt|tr)\b/i.exec(node.closest("[lang]")?.getAttribute("lang") ?? "")?.[0] ?? "en";
	const range = document.createRange();
	const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
	const lines: Line[] = [];
	let top = 0;
	let first = true;
	let index = 0;
	let column = 0;
	for (let part = walker.nextNode() as Text | null; part; part = walker.nextNode() as Text | null) {
		const source = part.data;
		for (let at = 0; at < source.length; ) {
			const step = (source.codePointAt(at) ?? 0) > 0xffff ? 2 : 1;
			range.setStart(part, at);
			range.setEnd(part, at + step);
			const boxes = range.getClientRects();
			const box = boxes.length > 0 ? flatten(plane, boxes[boxes.length - 1], tall) : null;
			const sign = written(source.slice(at, at + step), first, css.textTransform, language);
			const solid = sign.trim() !== "";
			at += step;
			if (LETTER.test(sign)) first = false;
			else if (!INSIDE.test(sign)) first = true;
			let line = lines[lines.length - 1];
			if (!box || box.width < size * 0.002) {
				const glyph = line?.glyphs[line.glyphs.length - 1];
				if (glyph && solid) glyph.sign += sign;
				continue;
			}
			if (!line || Math.abs(box.y - top) > box.height * 0.4) {
				line = { baseline: box.y + metrics.fontBoundingBoxAscent, glyphs: [] };
				lines.push(line);
				top = box.y;
				column = 0;
			}
			if (solid) line.glyphs.push({ sign: sign === SOFT_HYPHEN ? "-" : sign, x: box.x, width: box.width, index: index++, column });
			column++;
		}
	}
	return {
		font,
		size,
		spacing: css.letterSpacing === "normal" ? 0 : Number.parseFloat(css.letterSpacing),
		direction: css.direction === "rtl" ? "rtl" : "ltr",
		ascent: metrics.fontBoundingBoxAscent,
		descent: metrics.fontBoundingBoxDescent,
		lines: lines.filter((line) => line.glyphs.length > 0),
	};
}

const wordsOf = (glyphs: Glyph[]) => {
	const words: { sign: string; x: number }[] = [];
	for (const [i, { sign, x, column }] of glyphs.entries()) {
		const word = words[words.length - 1];
		if (!word || column > glyphs[i - 1].column + 1) {
			words.push({ sign, x });
			continue;
		}
		word.sign += sign;
		word.x = Math.min(word.x, x);
	}
	return words;
};

function drawLines(pen: CanvasRenderingContext2D, layout: Layout) {
	const spaced = Reflect.has(pen, "letterSpacing");
	pen.font = layout.font;
	pen.fillStyle = "#fff";
	pen.textAlign = "left";
	pen.direction = layout.direction;
	if (spaced) pen.letterSpacing = `${layout.spacing}px`;
	for (const { baseline, glyphs } of layout.lines) {
		for (const { sign, x } of spaced || layout.spacing === 0 ? wordsOf(glyphs) : glyphs) pen.fillText(sign, x, baseline);
	}
}

function print(layout: Layout): Print | null {
	const { size, lines, ascent, descent } = layout;
	const glyphs = lines.flatMap((line) => line.glyphs);
	const pad = size * MARGIN;
	const left = Math.min(...glyphs.map((glyph) => glyph.x)) - pad;
	const right = Math.max(...glyphs.map((glyph) => glyph.x + glyph.width)) + pad;
	const top = lines[0].baseline - ascent - pad;
	const bottom = lines[lines.length - 1].baseline + descent + pad;
	const scale = Math.min(DETAIL / size, Math.sqrt(LIMIT / ((right - left) * (bottom - top))));
	const canvas = document.createElement("canvas");
	const width = (canvas.width = Math.ceil((right - left) * scale));
	const height = (canvas.height = Math.ceil((bottom - top) * scale));
	const pen = canvas.getContext("2d", { willReadFrequently: true });
	if (!pen) return null;
	pen.scale(scale, scale);
	pen.translate(-left, -top);
	drawLines(pen, layout);
	const pixels = pen.getImageData(0, 0, width, height).data;
	const mask = new Uint8Array(width * height);
	const ink = new Float32Array(width * height);
	for (let i = 0; i < ink.length; i++) {
		mask[i] = pixels[i * 4 + 3];
		ink[i] = mask[i] / 255;
	}
	return { tile: { ink, width, height }, mask, scale, left, top };
}

function shareThinnerThan(row: number, { ink, width, height }: Tile) {
	const thin = new Uint8Array(ink.length);
	const scan = (lines: number, down: number, length: number, on: number) => {
		for (let line = 0; line < lines; line++) {
			for (let i = 0, from = 0; i < length; i++) {
				if (ink[line * down + i * on] > 0.5) continue;
				if (i - from < row) for (let k = from; k < i; k++) thin[line * down + k * on] = 1;
				from = i + 1;
			}
		}
	};
	scan(height, width, width, 1);
	scan(width, 1, height, width);
	return thin.reduce((sum, value) => sum + value, 0) / ink.reduce((sum, value) => sum + (value > 0.5 ? 1 : 0), 0);
}

function* outline({ ink, width, height }: Tile): Slices<number[][]> {
	const first = new Int32Array(2 * width * height).fill(-1);
	const second = new Int32Array(2 * width * height).fill(-1);
	const starts: number[] = [];
	const link = (a: number, b: number) => {
		if (first[a] < 0) first[a] = b;
		else second[a] = b;
		if (first[b] < 0) first[b] = a;
		else second[b] = a;
	};
	for (let y = 0; y < height - 1; y++) {
		if (y % 64 === 63) yield;
		for (let x = 0; x < width - 1; x++) {
			const at = y * width + x;
			const a = ink[at] > 0.5 ? 1 : 0;
			const b = ink[at + 1] > 0.5 ? 2 : 0;
			const c = ink[at + width + 1] > 0.5 ? 4 : 0;
			const d = ink[at + width] > 0.5 ? 8 : 0;
			const kind = a | b | c | d;
			if (kind === 0 || kind === 15) continue;
			const north = 2 * at;
			const east = 2 * (at + 1) + 1;
			const south = 2 * (at + width);
			const west = 2 * at + 1;
			starts.push((a === 0) !== (b === 0) ? north : west);
			if (kind === 1 || kind === 14) link(west, north);
			else if (kind === 2 || kind === 13) link(north, east);
			else if (kind === 3 || kind === 12) link(west, east);
			else if (kind === 4 || kind === 11) link(east, south);
			else if (kind === 6 || kind === 9) link(north, south);
			else if (kind === 7 || kind === 8) link(west, south);
			else {
				const filled = ink[at] + ink[at + 1] + ink[at + width] + ink[at + width + 1] > 2;
				if ((kind === 5) === filled) {
					link(west, south);
					link(north, east);
				} else {
					link(west, north);
					link(east, south);
				}
			}
		}
	}
	const seen = new Uint8Array(2 * width * height);
	const loops: number[][] = [];
	for (const start of starts) {
		if (first[start] < 0 || seen[start]) continue;
		const points: number[] = [];
		let edge = start;
		let last = -1;
		while (edge >= 0 && !seen[edge]) {
			seen[edge] = 1;
			const cell = edge >> 1;
			const x = cell % width;
			const y = (cell / width) | 0;
			const next = edge & 1 ? cell + width : cell + 1;
			const share = (0.5 - ink[cell]) / (ink[next] - ink[cell]);
			points.push(x + 0.5 + (edge & 1 ? 0 : share), y + 0.5 + (edge & 1 ? share : 0));
			const onward = first[edge] !== last && !seen[first[edge]] ? first[edge] : second[edge];
			last = edge;
			edge = onward;
		}
		if (points.length > 16) loops.push(points);
	}
	return loops;
}

function even(points: number[]): Loop {
	const size = points.length / 2;
	const along = new Float32Array(size + 1);
	for (let i = 0; i < size; i++) {
		const j = (i + 1) % size;
		along[i + 1] = along[i] + norm(points[2 * j] - points[2 * i], points[2 * j + 1] - points[2 * i + 1]);
	}
	const length = along[size];
	const count = Math.max(12, Math.round(length / SPACING));
	const loop: Loop = { x: new Float32Array(count), y: new Float32Array(count), count, length };
	for (let i = 0, from = 0; i < count; i++) {
		const target = (i / count) * length;
		while (along[from + 1] < target) from++;
		const to = (from + 1) % size;
		const share = (target - along[from]) / Math.max(1e-6, along[from + 1] - along[from]);
		loop.x[i] = points[2 * from] + (points[2 * to] - points[2 * from]) * share;
		loop.y[i] = points[2 * from + 1] + (points[2 * to + 1] - points[2 * from + 1]) * share;
	}
	return loop;
}

const boxOf = (loops: Loop[]): Box => {
	const box = { left: 1e9, right: -1e9, top: 1e9, bottom: -1e9 };
	for (const { x, y, count } of loops) {
		for (let i = 0; i < count; i++) {
			box.left = Math.min(box.left, x[i]);
			box.right = Math.max(box.right, x[i]);
			box.top = Math.min(box.top, y[i]);
			box.bottom = Math.max(box.bottom, y[i]);
		}
	}
	return box;
};

function sort(loops: Loop[], sheet: Print, { lines, ascent, descent }: Layout): Slot[] {
	const { tile, scale, left, top } = sheet;
	const slots = lines.flatMap(({ glyphs, baseline }) =>
		glyphs.map((glyph): Slot => ({
			glyphs: [glyph],
			baseline,
			sheet,
			left: (glyph.x - left) * scale,
			right: (glyph.x + glyph.width - left) * scale,
			top: (baseline - ascent - top) * scale,
			bottom: (baseline + descent - top) * scale,
			loops: [],
		})),
	);
	const shapes: { box: Box; slot: Slot }[] = [];
	const holes: Loop[] = [];
	for (const loop of loops) {
		const box = boxOf([loop]);
		const peak = loop.y.indexOf(box.top);
		if (tile.ink[Math.floor(box.top - 1) * tile.width + Math.floor(loop.x[peak])] > 0.5) {
			holes.push(loop);
			continue;
		}
		const middle = (box.top + box.bottom) / 2;
		const shared = (slot: Slot) => Math.min(box.right, slot.right) - Math.max(box.left, slot.left) - Math.abs(box.left + box.right - slot.left - slot.right) * 0.005;
		const row = slots.filter((slot) => middle >= slot.top && middle <= slot.bottom).sort((a, b) => shared(b) - shared(a));
		const slot = row[0] ?? slots[0];
		slot.loops.push(loop);
		shapes.push({ box, slot });
		for (const other of row.slice(1)) {
			if (shared(other) >= 0.5 * (other.right - other.left)) slot.glyphs.push(other.glyphs[0]);
		}
	}
	for (const hole of holes) {
		const { left: x0, right: x1, top: y0, bottom: y1 } = boxOf([hole]);
		const around = shapes.filter(({ box }) => box.left < x0 && box.right > x1 && box.top < y0 && box.bottom > y1);
		around.sort((a, b) => a.box.right - a.box.left - (b.box.right - b.box.left))[0]?.slot.loops.push(hole);
	}
	return slots.filter((slot) => slot.loops.length > 0);
}

const untracked = (layout: Layout): Layout => {
	const back = ({ x, width, column, ...glyph }: Glyph): Glyph => ({ ...glyph, x: x - column * layout.spacing, width: width - layout.spacing, column });
	return { ...layout, spacing: NO_LIGATURES, lines: layout.lines.map((line) => ({ ...line, glyphs: line.glyphs.map(back) })) };
};
const only = (layout: Layout, wanted: Glyph[]): Layout => {
	const lines = layout.lines.map((line) => ({ ...line, glyphs: line.glyphs.filter(({ index }) => wanted.some((glyph) => glyph.index === index)) }));
	return { ...layout, lines: lines.filter(({ glyphs }) => glyphs.length > 0) };
};
const runsRight = ({ glyphs }: Line) => glyphs.every(({ x }, i) => i === 0 || x > glyphs[i - 1].x);

const partsOf = ({ glyphs }: Slot, groups: Slot[]) => {
	const own = new Set(glyphs.map(({ index }) => index));
	const parts = groups.filter((group) => group.glyphs.every(({ index }) => own.has(index)));
	return parts.reduce((sum, part) => sum + part.glyphs.length, 0) === own.size ? parts : [];
};

function* shapes(layout: Layout, sheet: Print): Slices<Slot[]> {
	return sort((yield* outline(sheet.tile)).map(even), sheet, layout);
}

function* alone(layout: Layout, glyphs: Glyph[]): Slices<Slot[]> {
	const own = only(layout, glyphs);
	const sheet = print(own);
	return sheet ? yield* shapes(own, sheet) : [];
}

function* letters(layout: Layout, sheet: Print): Slices<Slot[]> {
	const slots = yield* shapes(layout, sheet);
	const tight = layout.spacing < 0 && layout.lines.every(runsRight);
	if (!tight || slots.every(({ glyphs }) => glyphs.length === 1)) return slots;
	const wide = untracked(layout);
	const natural = print(wide);
	const groups = natural ? yield* shapes(wide, natural) : [];
	const out: Slot[] = [];
	for (const slot of slots) {
		const parts = partsOf(slot, groups);
		if (parts.length < 2) out.push(slot);
		else for (const { glyphs } of parts) out.push(...(yield* alone(layout, glyphs)));
	}
	return out;
}

function spans(loops: Loop[], slant: number, spacing: number, phase: number): Span[] {
	const cos = Math.cos(slant);
	const sin = Math.sin(slant);
	const crossings = new Map<number, number[]>();
	for (const { x, y, count } of loops) {
		for (let i = 0; i < count; i++) {
			const j = (i + 1) % count;
			const q0 = (cos * y[i] - sin * x[i]) / spacing - phase;
			const q1 = (cos * y[j] - sin * x[j]) / spacing - phase;
			const t0 = cos * x[i] + sin * y[i];
			const t1 = cos * x[j] + sin * y[j];
			const high = Math.max(q0, q1);
			for (let row = Math.ceil(Math.min(q0, q1)); row < high; row++) {
				const list = crossings.get(row) ?? [];
				list.push(t0 + ((t1 - t0) * (row - q0)) / (q1 - q0));
				crossings.set(row, list);
			}
		}
	}
	const out: Span[] = [];
	for (const row of [...crossings.keys()].sort((a, b) => a - b)) {
		const list = (crossings.get(row) as number[]).sort((a, b) => a - b);
		for (let i = 0; i + 1 < list.length; i += 2) out.push({ row, from: list[i], to: list[i + 1] });
	}
	return out;
}

function cutOut({ ink, width }: Tile, loops: Loop[], { left, right, top, bottom }: Box) {
	const x0 = Math.floor(left) - 3;
	const y0 = Math.floor(top) - 3;
	const tile: Tile = { ink: new Float32Array(0), width: Math.ceil(right) + 3 - x0, height: Math.ceil(bottom) + 3 - y0 };
	tile.ink = new Float32Array(tile.width * tile.height);
	for (const { row, from, to } of spans(loops, 0, 1, 0.5)) {
		for (let y = row - 1; y <= row + 1; y++) {
			const start = y * width + Math.floor(from) - 1;
			tile.ink.set(ink.subarray(start, y * width + Math.ceil(to) + 1), (y - y0) * tile.width + Math.floor(from) - 1 - x0);
		}
	}
	const own = loops.map((loop) => ({ ...loop, x: loop.x.map((x) => x - x0), y: loop.y.map((y) => y - y0) }));
	return { tile, loops: own, x0, y0 };
}

const lay = ({ row, from, to }: Span, spacing: number, slant = SLANT): Stitch => {
	const cos = Math.cos(slant);
	const sin = Math.sin(slant);
	const q = row * spacing;
	return [cos * from - sin * q, sin * from + cos * q, cos * to - sin * q, sin * to + cos * q];
};

const tighten = (list: Span[], inset: number, shortest: number) =>
	list.map(({ row, from, to }) => ({ row, from: from + inset, to: to - inset })).filter(({ from, to }) => to - from >= shortest);

const legByLeg = (list: Span[]) => {
	const left = [...list].reverse();
	const out: Span[] = [];
	while (left.length > 0) {
		const at = out[out.length - 1];
		const above = at ? left.findIndex(({ row, from, to }) => row === at.row - 1 && from < at.to && to > at.from) : 0;
		out.push(...left.splice(Math.max(0, above), 1));
	}
	return out;
};

const sides = (at: number, width: number, steps: number) => [at - steps, at + steps, at - steps * width, at + steps * width];

function bareSpots({ ink, width }: Tile, taken: Uint8Array) {
	const bare = ink.map((value, at) => (value > 0.5 && !taken[at] ? 1 : 0));
	const ring = around(width);
	const spotOf = new Uint16Array(ink.length);
	const spots: number[][] = [];
	const open = (at: number) => bare[at] === 1 && spotOf[at] === 0 && ring.every((step) => bare[at + step]);
	for (const start of bare.keys()) {
		if (!open(start)) continue;
		const spot = [start];
		spotOf[start] = spots.push(spot);
		for (const at of spot) {
			for (const next of sides(at, width, 1)) {
				if (!open(next)) continue;
				spotOf[next] = spots.length;
				spot.push(next);
			}
		}
	}
	return { spots, spotOf };
}

function patches(tile: Tile, taken: Uint8Array, loops: Loop[], pitch: number): Stitch[][] {
	const { width } = tile;
	const { spots, spotOf } = bareSpots(tile, taken);
	const pointsOf = (list: number[]) => ({ x: Float32Array.from(list, (at) => (at % width) + 0.5), y: Float32Array.from(list, (at) => Math.floor(at / width) + 0.5) });
	const patch = (spot: number[], index: number) => {
		const seam = spot.filter((at) => sides(at, width, 2).some((beside) => taken[beside]));
		const slant = seam.length > 2 ? axis(pointsOf(seam)) : SLANT;
		const [cos, sin] = [Math.cos(slant), Math.sin(slant)];
		const { x, y } = pointsOf(spot);
		const levels = x.map((value, i) => cos * y[i] - sin * value);
		const top = levels.reduce((a, b) => Math.min(a, b)) - 1.5;
		const height = levels.reduce((a, b) => Math.max(a, b)) + 1.5 - top;
		const spacing = height / Math.max(1, Math.round(height / pitch));
		const phase = top / spacing + 0.5;
		const out: Stitch[] = [];
		for (const { row, from, to } of tighten(spans(loops, slant, spacing, phase), pitch * 0.4, pitch)) {
			const q = (row + phase) * spacing;
			let open: number | null = null;
			for (let t = from; t <= to + 0.75; t += 0.75) {
				const inside = t <= to && spotOf[Math.floor(sin * t + cos * q) * width + Math.floor(cos * t - sin * q)] === index + 1;
				if (inside) open ??= t;
				if (inside || open === null) continue;
				out.push(lay({ row: row + phase, from: Math.max(from, open - 1 - pitch), to: Math.min(to, t + 1 + pitch) }, spacing, slant));
				open = null;
			}
		}
		return out;
	};
	return spots.map(patch).filter((run) => run.length > 1);
}

const closes = (run: Stitch[], step: number) => {
	const [ax, ay, bx, by] = run[0] ?? [];
	const [cx, cy, dx, dy] = run[run.length - 1] ?? [];
	return run.length > 8 && norm(ax + bx - cx - dx, ay + by - cy - dy) < 6 * step;
};

const openEnd = (tile: Tile, row: Stitch | undefined, inner: Stitch | undefined, step: number) => {
	if (!row || !inner) return 0;
	const [ax, ay, bx, by] = row;
	const [dx, dy] = [ax + bx - inner[0] - inner[2], ay + by - inner[1] - inner[3]];
	const out = (1.6 * step) / (norm(dx, dy) || 1);
	if (read(tile, (ax + bx) / 2 + dx * out, (ay + by) / 2 + dy * out) > 0.5) return 0;
	return dy * (bx - ax) > dx * (by - ay) ? 1 : 4;
};

const signsOf = ({ glyphs }: Slot) => glyphs.map(({ sign }) => sign).join("");

function* sew(slot: Slot, step: number, side: number, hangs: boolean): Slices<Float32Array> {
	const { loops, baseline, glyphs } = slot;
	const { tile: whole, scale, left, top } = slot.sheet;
	const { x } = glyphs[0];
	const { tile, loops: own, x0, y0 } = cutOut(whole, loops, boxOf(loops));
	const { runs, taken } = yield* satin(tile, step, side, hangs);
	const under = legByLeg(tighten(spans(own, SLANT, step * 1.3, 0), step * 2.2, step)).map((span) => lay(span, step * 1.3));
	const filled = patches(tile, taken, own, step);
	yield;
	const count = under.length + [...filled, ...runs].reduce((sum, run) => sum + run.length, 0);
	const data = new Float32Array(count * STRIDE);
	const random = seeded(signsOf(slot));
	let at = 0;
	const put = (stitch: Stitch, kind: number, { sunk, tuck, end }: typeof PLAIN) => {
		const turned = (count - 1 - at / STRIDE) % 2;
		const [ax, ay, bx, by] = turned ? [stitch[2], stitch[3], stitch[0], stitch[1]] : stitch;
		const slip = (step * 0.4) / (norm(bx - ax, by - ay) || 1);
		const pull = Math.min(0.12, tuck * slip * 2.5);
		const [near, far] = [pull + (random() - 0.5) * slip, (random() - 0.5) * slip - pull];
		const sway = end ? slip * 0.1 : slip * 0.7;
		const [off, away] = [(random() - 0.5) * sway, (random() - 0.5) * sway];
		data[at] = (ax + (bx - ax) * near - (by - ay) * off + x0) / scale + left - x;
		data[at + 1] = (ay + (by - ay) * near + (bx - ax) * off + y0) / scale + top - baseline;
		data[at + 2] = (bx + (bx - ax) * far - (by - ay) * away + x0) / scale + left - x;
		data[at + 3] = (by + (by - ay) * far + (bx - ax) * away + y0) / scale + top - baseline;
		data[at + 4] = at / STRIDE;
		data[at + 5] = random();
		data[at + 6] = random() - sunk;
		data[at + 7] = kind + 2 * turned + end;
		at += STRIDE;
	};
	for (const stitch of under) put(stitch, 0, PLAIN);
	for (const stitch of filled.flat()) put(stitch, 1, PLAIN);
	for (const run of runs) {
		const ring = closes(run, step);
		const last = run.length - 1;
		const [head, foot] = ring ? [0, 0] : [openEnd(tile, run[0], run[1], step), openEnd(tile, run[last], run[last - 1], step)];
		for (const [row, stitch] of run.entries()) {
			const edge = Math.min(row, last - row);
			const end = row < last - row ? head : foot;
			put(stitch, 1, ring ? PLAIN : { sunk: SINKS[edge] ?? 0, tuck: (end && TUCKS[edge]) || 0, end: end && edge < 3 ? 4 * (end + 2 - edge) : 0 });
		}
	}
	return data;
}

export function createDigitizer() {
	const known = new Map<string, Float32Array>();
	let cut = "";
	return function* digitize(layout: Layout, pitch: number, same: number): Digitizer {
		const small = layout.size < SMALLEST;
		const sheet = layout.lines.length > 0 && !small ? print(layout) : null;
		if (!sheet) return void (yield { print: null, weights: [], kept: 0, thin: small });
		yield;
		const slots = yield* letters(layout, sheet);
		const weights = slots.map((slot) => slot.loops.reduce((sum, loop) => sum + loop.length, 0) / slot.sheet.scale);
		if (layout.size < LARGE && shareThinnerThan(pitch * sheet.scale, sheet.tile) > THREADBARE) return void (yield { print: null, weights: [], kept: 0, thin: true });
		yield { print: sheet, thin: false, weights, kept: slots.filter((slot) => slot.glyphs.every(({ index }) => index < same)).length };

		const { glyphs } = layout.lines[layout.lines.length - 1];
		const side = glyphs[0].x > glyphs[glyphs.length - 1].x ? -1 : 1;
		const now = [layout.font, layout.direction, side, pitch].join("|");
		if (now !== cut) known.clear();
		cut = now;
		let from = 0;
		for (const [index, slot] of slots.entries()) {
			const { scale, left, top } = slot.sheet;
			const box = boxOf(slot.loops);
			const hangs = index === slots.length - 1;
			const name = [signsOf(slot), scale, Math.round(box.right - box.left), Math.round(box.bottom - box.top), hangs].join(" ");
			let made = known.get(name);
			if (!made) {
				made = yield* sew(slot, pitch * scale, side, hangs);
				known.set(name, made);
			}
			const data = made.slice();
			const { x } = slot.glyphs[0];
			for (let at = 0; at < data.length; at += STRIDE) {
				data[at] += x;
				data[at + 1] += slot.baseline;
				data[at + 2] += x;
				data[at + 3] += slot.baseline;
				data[at + 4] += from;
			}
			const count = data.length / STRIDE;
			yield { letter: { from, count, box: [box.left / scale + left, box.top / scale + top, box.right / scale + left, box.bottom / scale + top] }, data };
			from += count;
		}
	};
}
