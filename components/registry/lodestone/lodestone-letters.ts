export type Pen = { font: string; letterSpacing: string; wordSpacing: string; fontVariantCaps: string; fontStretch: string; direction: "ltr" | "rtl"; lang: string };
export type Lettering = { text: string; em: number; pen: Pen; isJustified: boolean; lines: Line[] };
export type Tilt = Pick<DOMMatrix, "a" | "b" | "c" | "d">;
export type Raster = { width: number; height: number; scale: number; pixels: Uint8ClampedArray };
export type Grid = { columns: number; rows: number; cell: number; field: Float32Array; ink: Float32Array; crowd: Float32Array };

type Line = { text: string; left: number; right: number; baseline: number };

const RASTER_PER_EM = 130;
const MOST_RASTER = 600_000;
const CELLS_PER_EM = 30;
const MOST_CELLS = 96_000;
const OCTAVES = 6;
const DEPTH_IN_CELLS = 1.4;
const OWN_FIELD = 0.95;
const PULL = 3;
const BRISTLES = 0.4;
const DUST = 0.1;
const DUSTY_SHEET = 30;
const LINES_AT_ONCE = 24;
const TILE = 32;
const SMALLEST_ZOOM = 0.01;
const EM_WITHOUT_LETTERS = 96;
const WRONG_WIDTH = 0.01;
const SOFT_HYPHEN = "\u00ad";
const HYPHEN = 0.1;
const TONOS = "\u0301";
const SIGN = /[^]\p{M}*(?:\p{Emoji_Modifier}|\u200d[^]?\p{M}*)*/gu;
const WORD_OR_GAP = /\s+|\S+/g;
const LETTERS_OF_A_WORD = /[\p{L}\p{N}][\p{L}\p{N}\p{M}'’·_]*/gu;
const SPREADS_LETTERS = /[\u2e80-\u9fff\uf900-\ufaff]/;
const STRETCHES: [number, string][] = [
	[56, "ultra-condensed"],
	[69, "extra-condensed"],
	[81, "condensed"],
	[94, "semi-condensed"],
	[106, "normal"],
	[119, "semi-expanded"],
	[138, "expanded"],
	[175, "extra-expanded"],
	[Infinity, "ultra-expanded"],
];

export const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export const tiltOf = (node: HTMLElement): Tilt => {
	const tilt = new DOMMatrix();
	for (let at: HTMLElement | null = node; at; at = at.parentElement) {
		const { rotate, scale, transform } = getComputedStyle(at);
		if (transform !== "none") tilt.preMultiplySelf(new DOMMatrix(transform));
		if (scale !== "none") tilt.preMultiplySelf(new DOMMatrix(`scale(${scale.split(" ").slice(0, 2)})`));
		if (/^\S+$/.test(rotate) && rotate !== "none") tilt.preMultiplySelf(new DOMMatrix(`rotate(${rotate})`));
	}
	return tilt;
};
export const zoomUnder = ({ a, c }: Tilt, sheet: HTMLElement, width: number) => width / (sheet.offsetWidth * Math.abs(a) + sheet.offsetHeight * Math.abs(c));
export const sizeUnder = ({ a, b, c, d }: Tilt) => Math.sqrt(Math.abs(a * d - b * c));

export function toSheet(sheet: HTMLElement, tilt: Tilt, x: number, y: number, { left, top, width, height } = sheet.getBoundingClientRect()) {
	const { a, b, c, d } = tilt;
	const shrink = 1 / (zoomUnder(tilt, sheet, width) * (a * d - b * c));
	const right = (x - left - width / 2) * shrink;
	const down = (y - top - height / 2) * shrink;
	return { x: right * d - down * c + sheet.offsetWidth / 2, y: down * a - right * b + sheet.offsetHeight / 2 };
}

const smooth = (share: number) => share * share * (3 - 2 * share);

const localeOf = (lang: string) => {
	try {
		return Intl.getCanonicalLocales(lang)[0] ?? "en";
	} catch {
		return "en";
	}
};

const capitals = (word: string, locale: string) => {
	const large = word.toLocaleUpperCase(locale);
	return locale.startsWith("el") && word.length > 1 ? large.normalize("NFD").replaceAll(TONOS, "").normalize("NFC") : large;
};

const cased = (word: string, style: string, locale: string) => {
	if (style === "uppercase") return capitals(word, locale);
	if (style === "lowercase") return word.toLocaleLowerCase(locale);
	if (style !== "capitalize") return word;
	return word.replace(LETTERS_OF_A_WORD, (letters) => letters.charAt(0).toLocaleUpperCase(locale) + letters.slice(1));
};

const signsIn = (text: string): string[] => text.match(SIGN) ?? [];

function* signsOf(words: HTMLElement, style: string, locale: string) {
	const range = document.createRange();
	const walker = document.createTreeWalker(words, NodeFilter.SHOW_TEXT);
	for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
		let at = 0;
		for (const word of node.data.match(WORD_OR_GAP) ?? []) {
			const written = signsIn(word);
			const shown = signsIn(cased(word, style, locale));
			const more = shown.length - written.length;
			for (let i = 0; i < written.length; i++) {
				range.setStart(node, at);
				at += written[i].length;
				range.setEnd(node, at);
				yield { sign: i === 0 ? shown.slice(0, 1 + more).join("") : (shown[i + more] ?? ""), box: Array.from(range.getClientRects()).at(-1) };
			}
		}
	}
}

const lengthOr = (value: string, usual: string) => (Number.parseFloat(value) ? value : usual);

const holdPen = (css: CSSStyleDeclaration, lang: string): Pen => ({
	font: `${css.fontStyle} ${css.fontWeight} ${css.fontSize} ${css.fontFamily}`,
	letterSpacing: lengthOr(css.letterSpacing, "0px"),
	wordSpacing: lengthOr(css.wordSpacing, "0px"),
	fontVariantCaps: css.fontVariantCaps,
	fontStretch: STRETCHES.find(([limit]) => Number.parseFloat(css.fontStretch) < limit)?.[1] ?? "normal",
	direction: css.direction === "rtl" ? "rtl" : "ltr",
	lang,
});

export function readLettering(words: HTMLElement, sheet: HTMLElement, tilt: Tilt): Lettering | null {
	const context = document.createElement("canvas").getContext("2d");
	if (!context || sizeUnder(tilt) < SMALLEST_ZOOM) return null;
	const zoom = zoomUnder(tilt, sheet, sheet.getBoundingClientRect().width);
	const css = getComputedStyle(words);
	const pen = holdPen(css, words.closest<HTMLElement>("[lang]")?.lang ?? "");
	Object.assign(context, pen);
	const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = context.measureText("Hg");
	const [across, beside, along, down] = [tilt.a, tilt.b, tilt.c, tilt.d].map(Math.abs);
	const isStraight = beside + along < 1e-4;
	const placeOf = (box: DOMRect) => {
		const middle = toSheet(sheet, tilt, box.left + box.width / 2, box.top + box.height / 2);
		const high = isStraight ? box.height / zoom / down : ascent + descent;
		const wide = across > beside ? (box.width / zoom - high * along) / across : (box.height / zoom - high * down) / beside;
		return { left: middle.x - wide / 2, top: middle.y - high / 2, wide, high };
	};
	const rows = Array.from(words.getClientRects(), (box) => placeOf(box).top);
	const lines: Line[] = [];
	let lineTop = 0;
	for (const { sign, box } of signsOf(words, css.textTransform, localeOf(pen.lang))) {
		const isInk = sign.trim() !== "";
		if (!box || (box.width === 0 && !isInk)) continue;
		let line = lines.at(-1);
		const { left, top, wide, high } = placeOf(box);
		if (!line || Math.abs(top - lineTop) > high * 0.4) {
			if (!isInk) continue;
			const row = rows.reduce((nearest, one) => (Math.abs(one - top) < Math.abs(nearest - top) ? one : nearest));
			line = { text: "", left, right: left, baseline: row + ascent };
			lines.push(line);
			lineTop = top;
		}
		line.text += sign === SOFT_HYPHEN && wide > HYPHEN * high ? "-" : sign;
		if (!isInk) continue;
		line.left = Math.min(line.left, left);
		line.right = Math.max(line.right, left + wide);
	}
	const em = Number.parseFloat(css.fontSize);
	const isVisible = em >= 1;
	return {
		text: words.textContent ?? "",
		em: isVisible ? em : EM_WITHOUT_LETTERS,
		pen,
		isJustified: css.textAlign === "justify",
		lines: isVisible ? lines.map((line) => ({ ...line, text: line.text.trimEnd() })) : [],
	};
}

function justify(context: CanvasRenderingContext2D, pen: Pen, text: string, width: number) {
	const spare = width - context.measureText(text).width;
	if (SPREADS_LETTERS.test(text)) {
		const gap = spare / (Array.from(text).length - 1);
		context.letterSpacing = `${Number.parseFloat(pen.letterSpacing) + gap}px`;
		return gap;
	}
	const gaps = text.match(/\s/g)?.length ?? 1;
	context.wordSpacing = `${Number.parseFloat(pen.wordSpacing) + spare / gaps}px`;
	return 0;
}

export function rasterize({ em, pen, isJustified, lines }: Lettering, unit: number, width: number, height: number): Raster | null {
	const scale = Math.min(unit, (RASTER_PER_EM * unit) / em, Math.sqrt(MOST_RASTER / (width * height)));
	const canvas = document.createElement("canvas");
	canvas.width = Math.ceil(width * scale);
	canvas.height = Math.ceil(height * scale);
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return null;
	context.textAlign = "left";
	for (const { text, left, right, baseline } of lines) {
		Object.assign(context, pen);
		const gapAfter = isJustified ? justify(context, pen, text, right - left) : 0;
		const stretch = (right - left + gapAfter) / context.measureText(text).width;
		const grow = Math.abs(stretch - 1) > WRONG_WIDTH && Number.isFinite(stretch) ? stretch : 1;
		context.setTransform((scale / unit) * grow, 0, 0, scale / unit, (left * scale) / unit, (baseline * scale) / unit);
		context.fillText(text, 0, 0);
	}
	return { width: canvas.width, height: canvas.height, scale, pixels: context.getImageData(0, 0, canvas.width, canvas.height).data };
}

export const inkAt = ({ width, height, scale, pixels }: Raster, x: number, y: number) =>
	pixels[(clamp((y * scale) | 0, 0, height - 1) * width + clamp((x * scale) | 0, 0, width - 1)) * 4 + 3] / 255;

export const cellAt = ({ columns, rows, cell }: Grid, x: number, y: number) =>
	clamp((y / cell) | 0, 0, rows - 1) * columns + clamp((x / cell) | 0, 0, columns - 1);

function* gatherInk({ width, height, scale, pixels }: Raster, { columns, rows, cell, ink }: Grid): Generator<void, void> {
	const seen = new Float32Array(ink.length);
	const cells = 1 / (scale * cell);
	for (let y = 0; y < height; y++) {
		const row = Math.min(rows - 1, (y * cells) | 0) * columns;
		for (let x = 0; x < width; x++) {
			const at = row + Math.min(columns - 1, (x * cells) | 0);
			ink[at] += pixels[(y * width + x) * 4 + 3];
			seen[at] += 255;
		}
		if (y % LINES_AT_ONCE === 0) yield;
	}
	for (let i = 0; i < ink.length; i++) ink[i] /= seen[i] || 1;
}

function blurAndTurn(from: Float32Array, to: Float32Array, width: number, height: number, radius: number) {
	const size = 2 * radius + 1;
	for (let y = 0; y < height; y++) {
		const row = y * width;
		let sum = 0;
		for (let x = 0; x <= radius && x < width; x++) sum += from[row + x];
		for (let x = 0; x < width; x++) {
			to[x * height + y] = sum / size;
			if (x + radius + 1 < width) sum += from[row + x + radius + 1];
			if (x - radius >= 0) sum -= from[row + x - radius];
		}
	}
}

function blur(values: Float32Array, spare: Float32Array, { columns, rows }: Grid, radius: number) {
	for (let pass = 0; pass < 3; pass++) {
		blurAndTurn(values, spare, columns, rows, radius);
		blurAndTurn(spare, values, rows, columns, radius);
	}
}

function chargeEdges({ columns, rows, ink }: Grid, right: number, down: number) {
	const charge = new Float32Array(ink.length);
	for (let y = 1; y < rows - 1; y++) {
		for (let x = 1; x < columns - 1; x++) {
			const at = y * columns + x;
			charge[at] = ((ink[at - 1] - ink[at + 1]) * right + (ink[at - columns] - ink[at + columns]) * down) / 2;
		}
	}
	return charge;
}

function* magnetize(grid: Grid, axis: number): Generator<void, void> {
	const { columns, rows, field, ink } = grid;
	const right = Math.cos((axis * Math.PI) / 180);
	const down = -Math.sin((axis * Math.PI) / 180);
	const charge = chargeEdges(grid, right, down);
	const potential = new Float32Array(ink.length);
	const spare = new Float32Array(ink.length);
	for (let octave = 0; octave < OCTAVES; octave++) {
		const reach = 2 ** octave;
		const added = octave === 0 ? 1 : 0.75 * reach * reach;
		blur(charge, spare, grid, Math.max(1, Math.round((Math.sqrt(4 * added + 1) - 1) / 2)));
		const weight = 3.475 * reach * Math.exp((-DEPTH_IN_CELLS * DEPTH_IN_CELLS) / (2 * reach * reach));
		const upward = (weight * DEPTH_IN_CELLS) / (reach * reach);
		for (let i = 0; i < charge.length; i++) {
			potential[i] += charge[i] * weight;
			field[i * 4 + 2] += charge[i] * upward;
		}
		yield;
	}
	for (let y = 1; y < rows - 1; y++) {
		for (let x = 1; x < columns - 1; x++) {
			const at = y * columns + x;
			field[at * 4] = (potential[at - 1] - potential[at + 1]) / 2 + OWN_FIELD * right * ink[at];
			field[at * 4 + 1] = (potential[at - columns] - potential[at + columns]) / 2 + OWN_FIELD * down * ink[at];
			field[at * 4 + PULL] = field[at * 4] ** 2 + field[at * 4 + 1] ** 2 + field[at * 4 + 2] ** 2;
		}
	}
}

export function* mapField(raster: Raster, width: number, height: number, em: number, axis: number): Generator<void, Grid> {
	const cell = Math.max(em / CELLS_PER_EM, Math.sqrt((width * height) / MOST_CELLS));
	const columns = Math.ceil(width / cell) + 1;
	const rows = Math.ceil(height / cell) + 1;
	const cells = columns * rows;
	const grid: Grid = { columns, rows, cell, field: new Float32Array(cells * 4), ink: new Float32Array(cells), crowd: new Float32Array(cells) };
	yield* gatherInk(raster, grid);
	yield* magnetize(grid, axis);
	grid.crowd.set(grid.ink);
	blur(grid.crowd, new Float32Array(cells), grid, 3);
	return grid;
}

function attract({ field, crowd }: Grid) {
	const chances = new Float32Array(crowd.length);
	for (let at = 0; at < chances.length; at++) {
		const open = 1 - smooth(clamp((crowd[at] - 0.42) / 0.2, 0, 1));
		chances[at] = Math.min(1, BRISTLES * field[at * 4 + PULL]) * (0.1 + 0.9 * open);
	}
	return chances;
}

function spread(count: number, scale: number, cell: number, cells: number) {
	const firsts = new Int32Array(count);
	const shares = new Float32Array(count);
	const rims = new Float32Array(count);
	for (let i = 0; i < count; i++) {
		const at = clamp((i + 0.5) / (scale * cell) - 0.5, 0, cells - 1.01);
		firsts[i] = at;
		shares[i] = at - firsts[i];
		rims[i] = smooth(clamp(Math.min(i, count - i) / (0.75 * scale), 0, 1));
	}
	return { firsts, shares, rims };
}

export function* weighPlaces({ width, height, scale, pixels }: Raster, grid: Grid): Generator<void, { chances: Float32Array; mass: number }> {
	const { columns, rows, cell } = grid;
	const chances = new Float32Array(width * height);
	const near = attract(grid);
	const across = spread(width, scale, cell, columns);
	const down = spread(height, scale, cell, rows);
	const dust = DUST * Math.min(1, (DUSTY_SHEET * scale * scale) / (width * height));
	let mass = 0;
	const weighTile = (fromX: number, fromY: number) => {
		const toX = Math.min(width, fromX + TILE);
		const toY = Math.min(height, fromY + TILE);
		for (let y = fromY; y < toY; y++) {
			const top = down.firsts[y] * columns;
			const low = top + columns;
			const v = down.shares[y];
			const rim = down.rims[y];
			for (let x = fromX; x < toX; x++) {
				const cover = pixels[(y * width + x) * 4 + 3] / 255;
				const column = across.firsts[x];
				const u = across.shares[x];
				const upper = near[top + column] * (1 - u) + near[top + column + 1] * u;
				const lower = near[low + column] * (1 - u) + near[low + column + 1] * u;
				const loose = dust * (0.35 + 0.65 * Math.min(across.rims[x], rim)) + upper * (1 - v) + lower * v;
				const chance = loose + (1 - loose) * cover;
				chances[x * height + y] = chance;
				mass += chance;
			}
		}
	};
	for (let y = 0; y < height; y += TILE) {
		for (let x = 0; x < width; x += TILE) weighTile(x, y);
		yield;
	}
	return { chances, mass };
}
