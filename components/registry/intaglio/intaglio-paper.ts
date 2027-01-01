import { between, brightness, isLight, toHex, type Rgb } from "./intaglio-inks";
import { REST } from "./intaglio-motion";
import { BANDS, cutPlate, dice, LEGEND, MEDAL, RIM, SEAL, SOLID, type Plate } from "./intaglio-plate";
import { MARK_SIDE, OVERPRINT, TOOTH } from "./intaglio-shaders";

export interface Look {
	mark: string;
	family: string;
	relief: number;
	lineWeight: number;
	pitch: number;
	underprint: number;
	colorShift: boolean;
	inkA: Rgb;
	inkB: Rgb;
	paper: Rgb;
}

export interface Page {
	width: number;
	height: number;
	x: number;
	y: number;
}

export interface Note {
	serial: string;
	legend: string;
	look: Look;
	page: Page;
	width: number;
	ratio: number;
	isOnWhite: boolean;
}

interface Pens {
	a: CanvasRenderingContext2D;
	b: CanvasRenderingContext2D;
	unit: number;
	ratio: number;
	weight: number;
	bleed: number;
	look: Look;
}

const TAU = Math.PI * 2;
const RULER = 36;
const EMOJI = /\p{Emoji_Presentation}|\uFE0F/u;
const SEEN_FROM = 2000;
const MARK_BOX = { width: 360, height: 300 };
const FIBERS = 7000;
const LEVELS = 8;
const LINES_AT_ONCE = 24;
const MOST_PIXELS = 4_000_000;
const LIGHT = [-0.6, -0.8];
const ROLL = [0.92, 0.39];
const DARKEST_ON_WHITE = 0.16;
const BLEED = 0.16;

const leaner = ({ paper }: Look) => 0.78 + 0.22 * Math.min(1, brightness(paper) / 0.3);

export const weightOf = (look: Look, unit: number) => 0.6 * look.lineWeight * leaner(look) * Math.min(1.25, Math.max(unit, Math.min(0.85, 0.62 + 0.3 * unit)));
export const reliefOf = (look: Look) => look.relief * leaner(look);
export const underOf = ({ underprint, paper }: Look) => {
	const share = Math.min(1, Math.max(0, (brightness(paper) - 0.05) / 0.3));
	return underprint * (0.12 + 0.2 * share * share * (3 - 2 * share));
};
export const cellOf = ({ pitch }: Look, unit: number, ratio: number) => Math.max(3 / ratio, Math.min(0.8 * pitch, (2 * MEDAL * unit) / 60));

const newSheet = (width: number, height: number) => {
	const canvas = document.createElement("canvas");
	canvas.width = Math.max(1, Math.round(width));
	canvas.height = Math.max(1, Math.round(height));
	const pen = canvas.getContext("2d", { willReadFrequently: true })!;
	pen.fillStyle = "#fff";
	return { canvas, pen };
};
const whiten = (pen: CanvasRenderingContext2D) => {
	pen.globalCompositeOperation = "source-in";
	pen.fillRect(0, 0, pen.canvas.width, pen.canvas.height);
	pen.globalCompositeOperation = "source-over";
};
const isDark = (pen: CanvasRenderingContext2D) => {
	const { data } = pen.getImageData(0, 0, pen.canvas.width, pen.canvas.height);
	let seen = 0;
	for (let i = 0; i < data.length; i += 4) seen += data[i] > 127 ? 1 : 0;
	return seen < SEEN_FROM;
};

export function pressPaper() {
	const roll = dice(41);
	const heights = new Float32Array(TOOTH * TOOTH);
	const edge = TOOTH - 1;
	for (let i = 0; i < FIBERS; i++) {
		let x = roll() * TOOTH;
		let y = roll() * TOOTH;
		const angle = roll() * TAU;
		let across = Math.cos(angle);
		let down = Math.sin(angle);
		const bend = (roll() - 0.5) / 2;
		const lift = 0.3 + 0.7 * roll();
		for (let left = 2 + 6 * roll(); left > 0; left--) {
			const column = Math.floor(x);
			const row = Math.floor(y);
			const right = lift * (x - column);
			const low = y - row;
			const above = (row & edge) * TOOTH;
			const below = ((row + 1) & edge) * TOOTH;
			heights[above + (column & edge)] += (lift - right) * (1 - low);
			heights[above + ((column + 1) & edge)] += right * (1 - low);
			heights[below + (column & edge)] += (lift - right) * low;
			heights[below + ((column + 1) & edge)] += right * low;
			across -= bend * down;
			down += bend * across;
			x += across;
			y += down;
		}
	}
	const tile = new Uint8ClampedArray(heights.length);
	for (let i = 0; i < tile.length; i++) {
		const column = i & edge;
		const row = i - column;
		const lower = ((row + TOOTH) % tile.length) + ((column + 1) & edge);
		const upper = ((row + tile.length - TOOTH) % tile.length) + ((column - 1) & edge);
		tile[i] = 128 + 37 * (heights[lower] - heights[upper]);
	}
	return tile;
}

export function drawMark({ mark, family }: Look) {
	const { canvas, pen } = newSheet(MARK_SIDE, MARK_SIDE);
	pen.font = `700 100px ${family}`;
	const { actualBoundingBoxLeft: left, actualBoundingBoxRight: right, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = pen.measureText(mark);
	const scale = Math.min(MARK_BOX.width / (left + right), MARK_BOX.height / (up + down));
	if (!(scale > 0 && scale < Infinity)) return canvas;
	pen.font = `700 ${100 * scale}px ${family}`;
	pen.fillText(mark, (MARK_SIDE + (left - right) * scale) / 2, (MARK_SIDE + (up - down) * scale) / 2);
	if (EMOJI.test(mark) && isDark(pen)) whiten(pen);
	return canvas;
}

export function drawLegend(legend: string, { family }: Look, fine: number) {
	if (!legend.trim()) return { canvas: newSheet(1, 1).canvas, repeats: 1 };
	const high = LEGEND.height * fine;
	const around = TAU * (LEGEND.from + LEGEND.height / 2) * fine;
	const letters = [...legend].length;
	const set = (pen: CanvasRenderingContext2D, size: number, spacing: number) => {
		pen.font = `700 ${size}px ${family}`;
		pen.letterSpacing = `${spacing}px`;
		return pen.measureText(legend);
	};
	const ruler = newSheet(1, 1).pen;
	const measure = (tall: number) => {
		const { actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = set(ruler, tall * 1.12, 0);
		const fit = Math.min(1, (0.84 * tall) / Math.max(1, up + down));
		const loose = tall * 0.18;
		return { up, down, fit, loose, taken: set(ruler, tall * 1.12 * fit, loose).width - loose };
	};
	const repeats = Math.max(1, Math.round(around / high / (measure(RULER).taken / RULER + 1.9)));
	const { up, down, fit, loose, taken } = measure(high);
	const { canvas, pen } = newSheet(around / repeats, high);
	const room = canvas.width - high * 1.9;
	const more = Math.max(0, room - taken) / Math.max(1, letters - 1);
	set(pen, high * 1.12 * fit, loose + more);
	const wide = Math.min(room, taken + more * (letters - 1));
	pen.fillText(legend, (high + canvas.width - wide) / 2, (high + fit * (up - down)) / 2, wide + loose + more);
	pen.arc(high * 0.5, high * 0.5, high * 0.14, 0, TAU);
	pen.fill();
	whiten(pen);
	return { canvas, repeats };
}

const onWhite = (ink: Rgb) => ink.map((value) => value * Math.min(1, DARKEST_ON_WHITE / brightness(ink))) as Rgb;

const shifting = (pen: CanvasRenderingContext2D, from: Rgb, to: Rgb) => {
	const plum = between(from, to);
	const front = pen.createLinearGradient(-99 * ROLL[0], -99 * ROLL[1], 140 * ROLL[0], 140 * ROLL[1]);
	for (let i = 0; i <= 10; i++) {
		const share = (i / 10) ** 2 * (3 - i / 5);
		const light = from.map((value, at) => value + (to[at] - value) * share + 4 * share * (1 - share) * (plum[at] - (value + to[at]) / 2));
		front.addColorStop(i / 10, toHex(light as Rgb));
	}
	return front;
};

const bake = (pen: CanvasRenderingContext2D) => void pen.getImageData(0, 0, 1, 1);
const thicken = (pen: CanvasRenderingContext2D) => pen.drawImage(pen.canvas, 0, 0);

const newStrokes = (thin: number, thick: number, relief: number) => {
	const paths = Array.from({ length: LEVELS }, () => new Path2D());
	const span = Math.max(0.001, thick - thin);
	let lastX = 0;
	let lastY = 0;
	let last = -1;
	return {
		jump(x: number, y: number) {
			lastX = x;
			lastY = y;
			last = -1;
		},
		draw(x: number, y: number, width: number, tiltX: number, tiltY: number) {
			const across = x - lastX;
			const down = y - lastY;
			const reach = width + (relief * Math.abs(down * tiltX - across * tiltY)) / Math.sqrt(across * across + down * down);
			const level = Math.min(LEVELS - 1, Math.max(0, Math.round(((reach - thin) / span) * (LEVELS - 1))));
			if (level !== last) {
				paths[last]?.lineTo(lastX + 0.3 * across, lastY + 0.3 * down);
				paths[level].moveTo(lastX, lastY);
			}
			paths[level].lineTo(x, y);
			lastX = x;
			lastY = y;
			last = level;
		},
		*ink(pen: CanvasRenderingContext2D, unit: number, bleed: number) {
			for (const [level, path] of paths.entries()) {
				pen.lineWidth = (2 * Math.max(0.1, thin + (span * level) / (LEVELS - 1) + bleed)) / unit;
				pen.stroke(path);
				bake(pen);
				yield;
			}
		},
	};
};

function* strokeBand(pen: CanvasRenderingContext2D, { rings, petals, weaves }: Plate, band: number, { unit, weight, bleed }: Pens, relief: number) {
	const at = band * 4;
	const [radius, half, folds, waves] = rings.subarray(at, at + 4);
	const [mid1, mid2, wide1, wide2] = petals.subarray(at, at + 4);
	const [lines, , whirl] = weaves.subarray(at, at + 4);
	const swell = relief * Math.hypot(...REST);
	const thin = Math.max(0.12, Math.min(0.5 * weight, 0.5 * weight + swell));
	const thick = 1.5 * weight + Math.max(0, swell);
	const steps = waves * 24;
	const strokes = newStrokes(thin, thick, relief);
	for (let line = 0; line < lines; line++) {
		for (let i = 0; i <= steps; i++) {
			const angle = (i / steps) * TAU;
			const swing = Math.sin(waves * angle + (line / lines) * TAU);
			let out = 0;
			for (let round = whirl ? 4 : 1; round--; ) {
				const leaning = folds * (angle + (whirl / half) * out);
				const [c1, c2] = [Math.cos(leaning), Math.cos(2 * leaning)];
				out = mid1 * c1 + mid2 * c2 + (half + wide1 * c1 + wide2 * c2) * swing;
			}
			const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
			const [x, y] = [(radius + out) * cos, (radius + out) * sin];
			if (i) strokes.draw(x, y, weight * (1 - 0.5 * swing * (cos * LIGHT[0] + sin * LIGHT[1])), REST[0], REST[1]);
			else strokes.jump(x, y);
		}
	}
	yield;
	yield* strokes.ink(pen, unit, band === SEAL ? -bleed : bleed);
}

function cutLetters({ a: pen, unit, ratio, bleed, look }: Pens, legend: string) {
	const fine = unit * ratio;
	const { canvas, repeats } = drawLegend(legend, look, fine);
	if (bleed < 0) thicken(canvas.getContext("2d")!);
	const slices = Math.ceil(canvas.width / (3 * fine));
	const turn = TAU / (repeats * slices);
	const wide = canvas.width / slices;
	for (let i = 0; i < repeats * slices; i++) {
		pen.save();
		pen.rotate((i + 0.5) * turn + TAU / 4);
		pen.drawImage(canvas, (i % slices) * wide, 0, wide, canvas.height, -wide / fine / 2, -LEGEND.from - LEGEND.height, wide / fine, LEGEND.height);
		pen.restore();
	}
}

function* strokeMedal({ a: pen, unit, ratio, weight, bleed, look }: Pens) {
	const letters = drawMark(look);
	const fine = unit * ratio;
	const size = cellOf(look, unit, ratio);
	const cell = size / unit;
	const scale = size / (0.8 * look.pitch);
	const most = Math.ceil(MEDAL / cell);
	pen.save();
	pen.beginPath();
	pen.arc(0, 0, MEDAL - 2 / unit, 0, TAU);
	pen.clip();
	for (const [side, cutting, lift] of [
		[1, "destination-in", REST[0]],
		[-1, "destination-out", REST[1]],
	] as const) {
		const hatch = newSheet(2 * MEDAL * fine, 2 * MEDAL * fine);
		hatch.pen.scale(fine, fine);
		hatch.pen.translate(MEDAL, MEDAL);
		hatch.pen.lineWidth = (2 * (scale * (1.05 * weight + 1.25 * reliefOf(look) * lift) + bleed)) / unit;
		for (let i = -most; i < most; i++) {
			const across = (i + 0.5) * cell * Math.SQRT2;
			hatch.pen.moveTo(side * (across - MEDAL), MEDAL);
			hatch.pen.lineTo(side * (across + MEDAL), -MEDAL);
		}
		hatch.pen.stroke();
		hatch.pen.globalCompositeOperation = cutting;
		hatch.pen.drawImage(letters, -MEDAL, -MEDAL, 2 * MEDAL, 2 * MEDAL);
		pen.drawImage(hatch.canvas, -MEDAL, -MEDAL, 2 * MEDAL, 2 * MEDAL);
		bake(pen);
		yield;
	}
	pen.restore();
	pen.lineWidth = 2 / unit;
	pen.beginPath();
	pen.arc(0, 0, MEDAL, 0, TAU);
	pen.stroke();
}

function* paintRosette(canvas: HTMLCanvasElement, { serial, legend, look, width, ratio, isOnWhite }: Note) {
	const unit = width / 720;
	const fine = unit * ratio;
	const sheets = [newSheet(width * ratio, width * ratio), newSheet(width * ratio, width * ratio)];
	const [a, b] = sheets.map(({ pen }) => pen);
	const [inkA, inkB] = isOnWhite ? [onWhite(look.inkA), onWhite(look.inkB)] : [look.inkA, look.inkB];
	const isDarkOnLight = isOnWhite || isLight(look.paper);
	const pens = { a, b, unit, ratio, weight: weightOf(look, unit), bleed: (isDarkOnLight ? -BLEED : BLEED) / ratio, look };
	const plate = cutPlate(serial, unit, look.pitch);
	for (const pen of [a, b]) pen.setTransform(fine, 0, 0, fine, (width * ratio) / 2, (width * ratio) / 2);
	a.lineWidth = 2 * SOLID.width;
	a.beginPath();
	a.arc(0, 0, SOLID.radius, 0, TAU);
	a.stroke();
	a.globalCompositeOperation = "destination-out";
	yield* strokeBand(a, plate, SEAL, pens, -0.4 * reliefOf(look));
	cutLetters(pens, legend);
	bake(a);
	yield;
	a.globalCompositeOperation = "source-over";
	yield* strokeMedal(pens);
	for (let band = 0; band < BANDS; band++) {
		if (band !== SEAL) yield* strokeBand(plate.weaves[band * 4 + 1] ? b : a, plate, band, pens, 0.62 * reliefOf(look));
	}
	for (const [pen, from, to] of [
		[a, inkA, inkB],
		[b, inkB, inkA],
	] as const) {
		pen.globalCompositeOperation = "source-in";
		pen.fillStyle = look.colorShift ? shifting(pen, from, to) : toHex(from);
		pen.fillRect(-360, -360, 720, 720);
		bake(pen);
		yield;
	}
	canvas.width = canvas.height = sheets[0].canvas.width;
	const pen = canvas.getContext("2d")!;
	pen.drawImage(sheets[0].canvas, 0, 0);
	if (isDarkOnLight) {
		pen.globalCompositeOperation = "multiply";
		pen.drawImage(sheets[1].canvas, 0, 0);
		pen.globalCompositeOperation = "source-over";
		pen.globalAlpha = 1 - OVERPRINT;
	}
	pen.drawImage(sheets[1].canvas, 0, 0);
}

const tinted = (pen: CanvasRenderingContext2D, look: Look, { width, x }: Page) => {
	const under = underOf(look);
	const tint = pen.createLinearGradient(-x, 0, width - x, 0);
	for (let i = 0; i <= 8; i++) {
		const at = Math.min(1, Math.max(0, (i / 8 + 0.25 * REST[0] - 0.12) / 0.76));
		const share = at * at * (3 - 2 * at);
		const light = look.paper.map((blank, c) => blank + under * (look.inkB[c] + (look.inkA[c] - look.inkB[c]) * share - blank));
		tint.addColorStop(i / 8, toHex(light as Rgb));
	}
	return tint;
};

function* paintWaves(canvas: HTMLCanvasElement, { serial, look, page, width, ratio }: Note) {
	const unit = width / 720;
	const rim = RIM * unit;
	const gap = 1.42 * look.pitch;
	const bow = Math.max(1500 * Math.max(unit, 0.5), 0.58 * Math.max(page.width, page.height));
	const farthest = Math.hypot(Math.max(page.x, page.width - page.x), Math.max(page.y, page.height - page.y)) + 13 * unit;
	const { rings, petals } = cutPlate(serial, unit, look.pitch);
	const folds = rings[2];
	const point = petals[0] ? Math.min(0.25, Math.max(-0.25, petals[1] / petals[0])) : 0;
	const thin = 0.68 * weightOf(look, unit);
	const relief = 0.62 * reliefOf(look);
	const steps = folds * 24;
	const fine = Math.min(ratio, Math.sqrt(MOST_PIXELS / (page.width * page.height)));
	const sheet = newSheet(page.width * fine, page.height * fine);
	const { pen } = sheet;
	pen.setTransform(fine, 0, 0, fine, page.x * fine, page.y * fine);
	pen.strokeStyle = tinted(pen, look, page);
	for (let line = Math.ceil((0.86 * rim) / gap); line * gap < farthest; ) {
		const strokes = newStrokes(thin, thin + relief * (Math.hypot(...REST) + farthest / bow), relief);
		for (let more = LINES_AT_ONCE; more-- && line * gap < farthest; line++) {
			for (let i = 0; i <= steps; i++) {
				const angle = (i / steps) * TAU;
				let out = line * gap;
				for (let round = 2; round--; ) {
					const past = out / unit - RIM;
					const phase = folds * (angle + (0.25 * past) / RIM);
					out = line * gap + 13 * unit * Math.exp(-Math.max(past, 0) / 450) * (Math.cos(phase) + point * Math.cos(2 * phase));
				}
				const [x, y] = [out * Math.cos(angle), out * Math.sin(angle)];
				if (i) strokes.draw(x, y, thin, REST[0] + x / bow, REST[1] + y / bow);
				else strokes.jump(x, y);
			}
		}
		yield* strokes.ink(pen, 1, 0);
	}
	const middle = pen.createRadialGradient(0, 0, 0.86 * rim, 0, 0, rim);
	middle.addColorStop(0, "#000");
	middle.addColorStop(1, "#0000");
	pen.globalCompositeOperation = "destination-out";
	pen.fillStyle = middle;
	pen.arc(0, 0, rim, 0, TAU);
	pen.fill();
	canvas.width = sheet.canvas.width;
	canvas.height = sheet.canvas.height;
	canvas.getContext("2d")!.drawImage(sheet.canvas, 0, 0);
}

export function* paintNote(copy: HTMLCanvasElement, waves: HTMLCanvasElement | null, note: Note) {
	yield* paintRosette(copy, note);
	if (waves) yield* paintWaves(waves, note);
}
