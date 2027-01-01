import { BENCH_STRIDE, buildBench, lensFor, type Box } from "./hanami-parts";
import { isNight, richer, type HanamiWeather, type Look, type Scene } from "./hanami-scene";
import { ACROSS, BANK, EDGE, LEVEL, SUN } from "./hanami-shaders";
import { BLOSSOM_STRIDE, FIRST_LEAF, TAU, dice, mix, smooth } from "./hanami-tree";
import { BARK_STRIDE, growTree, type Tree } from "./hanami-wood";

const EYE_HEIGHT = 1.6;
const TONES = 6;
const FAR_TREES = 26;
const MIXES = 7919;
const HEDGE = "#d5dac2";
const FADE = [1, 0.94, 0.82, 0.66, 0.48, 0.32, 0.19, 0.1, 0.04, 0.01, 0];

const GLANCES = {
	day: { haze: [0.94, 0.94, 0.95], trees: [0.87, 0.82, 0.82], bank: [0.66, 0.62, 0.55], river: [0.82, 0.81, 0.81], lawn: [0.73, 0.73, 0.49], near: [0.63, 0.65, 0.37], glow: 1 },
	overcast: { haze: [0.93, 0.93, 0.94], trees: [0.81, 0.8, 0.81], bank: [0.63, 0.64, 0.6], river: [0.77, 0.78, 0.79], lawn: [0.52, 0.54, 0.43], near: [0.33, 0.36, 0.21], glow: 0 },
	storm: { haze: [0.46, 0.44, 0.44], trees: [0.44, 0.41, 0.42], bank: [0.34, 0.34, 0.3], river: [0.4, 0.4, 0.4], lawn: [0.32, 0.35, 0.26], near: [0.24, 0.28, 0.17], glow: 0 },
	night: { haze: [0.17, 0.19, 0.3], trees: [0.24, 0.24, 0.35], bank: [0.17, 0.2, 0.21], river: [0.19, 0.22, 0.29], lawn: [0.31, 0.37, 0.25], near: [0.35, 0.41, 0.26], glow: 0.5 },
};
const LID = [0.29, 0.31, 0.33];
const AS_PAINTED = [1.016, 1.09, 1.063];
const OVER_HORIZON = 66.5;
const UNDER_HORIZON = 60;
const HORIZON = "var(--horizon, clamp(40.25cqh, 125cqw - 69.75cqh, 54cqh) + clamp(0cqh, 22.7cqw - 19.3cqh, 12.5cqh))";

export function firstGlance(weather: HanamiWeather, sky: number[], blossom: number[], night: boolean) {
	const { haze, trees, bank, river, lawn, near, glow } = GLANCES[weather === "storm" ? "storm" : night ? "night" : weather === "overcast" ? "overcast" : "day"];
	const above = weather === "storm" ? LID : weather === "overcast" && !night ? haze : sky;
	const layers = [haze, [1, 1, 1], trees.map((v, k) => v * blossom[k] * AS_PAINTED[k]), bank, river, lawn, near];
	const wide = 28;
	const high = 48;
	const file = new Uint8Array(54 + wide * high * 3);
	const head = new DataView(file.buffer);
	head.setUint16(0, 0x4d42, true);
	for (const [at, value] of [[2, file.length], [10, 54], [14, 40], [18, wide], [22, high], [26, 0x180001]]) head.setUint32(at, value, true);
	for (let i = 0; i < wide * high; i++) {
		const x = (((i % wide) + 0.5) / wide - 0.6) * 200;
		const y = mix(UNDER_HORIZON, -OVER_HORIZON, (Math.floor(i / wide) + 0.5) / high);
		const water = 3.2 + 0.024 * x;
		const shore = 10.8 + 0.047 * x;
		const shares = [
			smooth(-60, -18, y),
			glow * Math.exp(-Math.hypot(x, y + 49.4) / 9),
			smooth(-19, -8, y + 1.6 * Math.sin(x * 0.07)),
			smooth(-1.6, 1.6, y - water),
			smooth(-1.6, 1.6, y - water - 2.6),
			smooth(-1.6, 1.6, y - shore),
			smooth(shore, 26, y),
		];
		for (let k = 0; k < 3; k++) {
			let paint = above[k];
			for (let n = 0; n < shares.length; n++) paint = mix(paint, layers[n][k], shares[n]);
			file[56 + i * 3 - k] = 255 * Math.min(paint, 1);
		}
	}
	const url = `url(data:image/bmp;base64,${btoa(String.fromCharCode(...file))})`;
	return `rgb(${near.map((v) => Math.round(255 * v)).join(" ")}) ${url} 60% calc(${HORIZON} - ${OVER_HORIZON}cqh) / max(100cqw, 200cqh) ${OVER_HORIZON + UNDER_HORIZON}cqh no-repeat`;
}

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

export function softGround(dark: boolean) {
	const paint = dark ? [38, 30, 40] : [252, 244, 240];
	const pixels: number[] = [];
	for (let row = 0; row < 100; row++) pixels.push(0, ...paint, Math.round(219 * smooth(0, 1, ((row + 0.5) / 18) ** 1.3)));
	let sum = 1;
	let sums = 0;
	for (const byte of pixels) {
		sum = (sum + byte) % 65521;
		sums = (sums + sum) % 65521;
	}
	const size = [pixels.length & 255, pixels.length >> 8];
	const file = [
		...[137, 80, 78, 71, 13, 10, 26, 10],
		...pngChunk("IHDR", [...bigEndian(1), ...bigEndian(100), 8, 6, 0, 0, 0]),
		...pngChunk("IDAT", [120, 1, 1, ...size, ...size.map((byte) => 255 - byte), ...pixels, ...bigEndian(sums * 65536 + sum)]),
		...pngChunk("IEND", []),
	];
	return `url(data:image/png;base64,${btoa(String.fromCharCode(...file))}) 0 0 / 100% max(100%, 100cqb) no-repeat`;
}

const css = (light: number[]) => `rgb(${light.map((v) => Math.round(255 * Math.min(v, 1) ** (1 / 2.2))).join(" ")})`;
const shown = (light: number[]) => css(light.map((v) => 1 - Math.exp(-1.6 * v)));

function drawTuft(paint: string, seed: number) {
	const sprite = document.createElement("canvas");
	sprite.width = sprite.height = 48;
	const pen = sprite.getContext("2d");
	if (!pen) return sprite;
	const roll = dice(seed);
	pen.fillStyle = paint;
	for (let i = 0; i < 26; i++) {
		const turn = roll() * TAU;
		const far = 19 * Math.sqrt(roll());
		pen.beginPath();
		pen.ellipse(24 + far * Math.cos(turn), 24 + far * Math.sin(turn), 5.4, 3.6, roll() * TAU, 0, TAU);
		pen.fill();
	}
	return sprite;
}

function drawSprig(paint: string, seed: number) {
	const sprite = document.createElement("canvas");
	sprite.width = sprite.height = 48;
	const pen = sprite.getContext("2d");
	if (!pen) return sprite;
	const roll = dice(seed);
	pen.fillStyle = paint;
	for (let i = 0; i < 7; i++) {
		const side = i === 6 ? 0 : i % 2 ? 1 : -1;
		const turn = side * mix(1.2, 0.6, i / 6) + 0.3 * (roll() - 0.5);
		const long = mix(13, 17, roll());
		pen.save();
		pen.translate(24, mix(40, 19, i / 6));
		pen.rotate(turn);
		pen.beginPath();
		pen.moveTo(0, 0);
		pen.quadraticCurveTo(0.42 * long, -0.45 * long, 0, -long);
		pen.quadraticCurveTo(-0.42 * long, -0.45 * long, 0, 0);
		pen.fill();
		pen.restore();
	}
	return sprite;
}

function paintScenery(pen: CanvasRenderingContext2D, room: number, { sky, blossom, leaf, bloomAmount, leafAmount, cameraDistance, weather }: Look, tree: Tree) {
	const { width, height } = pen.canvas;
	const { focal, shiftX, shiftY } = lensFor(width / height, room, cameraDistance);
	const scale = (focal * height) / 2;
	const middle = ((1 + shiftX) * width) / 2;
	const level = ((1 - shiftY) * height) / 2;
	const nearest = cameraDistance - 1;
	const across = (x: number, z: number) => middle + (x * scale) / (cameraDistance - z);
	const down = (y: number, z: number) => level - ((y - EYE_HEIGHT) * scale) / (cameraDistance - z);
	const roll = dice(5);
	const tufts = Array.from({ length: TONES }, (_, k) => {
		const lit = k / (TONES - 1);
		return drawTuft(css(blossom.map((v) => mix(0.62, 1.02, lit) * v ** mix(1.9, 0.5, lit))), k + 3);
	});
	const sprigs = Array.from({ length: TONES }, (_, k) => drawSprig(css(leaf.map((v) => mix(0.5, 0.9, k / (TONES - 1)) * v + (0.1 * k) / TONES)), k + 31));

	const fade = (gradient: CanvasGradient, rgb: string, strength: number) => {
		FADE.forEach((alpha, i) => gradient.addColorStop(i / (FADE.length - 1), `rgb(${rgb} / ${alpha * strength})`));
		return gradient;
	};
	const spill = (x: number, y: number, reach: number, squash: number, rgb: string, strength: number) => {
		pen.save();
		pen.translate(x, y);
		pen.scale(1, squash);
		pen.fillStyle = fade(pen.createRadialGradient(0, 0, 0, 0, 0, reach), rgb, strength);
		pen.fillRect(-reach, -reach, 2 * reach, 2 * reach);
		pen.restore();
	};
	const hill = (paint: string, high: number, swell: number, a: number, b: number) => {
		pen.fillStyle = paint;
		pen.beginPath();
		pen.moveTo(0, level);
		for (let x = 0; x < width + 8; x += 8) {
			const slant = (x - middle) / scale;
			const turn = Math.atan(slant);
			pen.lineTo(x, level - (high + swell * (Math.sin(turn * 3 + a) + 0.45 * Math.sin(turn * 7 + b))) * Math.hypot(1, slant) * scale);
		}
		pen.lineTo(width, level);
		pen.fill();
	};
	const land = (paint: string | CanvasGradient, from: number, high = 0) => {
		const edge = (x: number) => level + ((EYE_HEIGHT - high) * scale * ((ACROSS[0] * (x - middle)) / scale - ACROSS[1])) / (from - ACROSS[1] * cameraDistance);
		pen.fillStyle = paint;
		pen.beginPath();
		pen.moveTo(0, edge(0));
		pen.lineTo(width, edge(width));
		pen.lineTo(width, height);
		pen.lineTo(0, height);
		pen.fill();
	};
	const farTree = (along: number) => {
		const x = across(ACROSS[0] * 31 - ACROSS[1] * along, ACROSS[1] * 31 + ACROSS[0] * along);
		const meter = (scale / (cameraDistance - ACROSS[1] * 31 - ACROSS[0] * along)) * mix(0.8, 1.15, roll());
		const foot = level + EYE_HEIGHT * meter;
		pen.strokeStyle = "#b3a1a4";
		pen.lineWidth = 0.32 * meter;
		pen.beginPath();
		for (const lean of [-1.3, 0.2, 1.1]) {
			pen.moveTo(x, foot);
			pen.quadraticCurveTo(x, foot - 1.7 * meter, x + lean * meter, foot - 3.4 * meter);
		}
		pen.stroke();
		for (let i = 0; i < 90; i++) {
			const high = Math.sqrt(i / 90);
			const turn = roll() * TAU;
			const far = Math.sqrt(roll());
			const reach = mix(0.55, 0.85, roll()) * meter;
			pen.globalAlpha = mix(0.3, 0.75, high);
			pen.drawImage(tufts[high > 0.55 ? 4 : 2], x + 2.9 * far * Math.cos(turn) * meter - reach, foot - (mix(3, 4.5, high) + 1.3 * far * Math.sin(turn)) * meter - reach, 2 * reach, 2 * reach);
		}
		pen.globalAlpha = 1;
	};
	const strew = (paint: string, count: number, reach: number) => {
		pen.fillStyle = paint;
		pen.beginPath();
		for (let i = 0; i < count; i++) {
			const turn = roll() * TAU;
			const far = reach * Math.sqrt(-Math.log(1 - 0.95 * roll()));
			const x = far * Math.cos(turn);
			const z = far * Math.sin(turn);
			const meter = scale / (cameraDistance - z);
			if (z > nearest || ACROSS[0] * x + ACROSS[1] * z > EDGE - 0.2) continue;
			pen.moveTo(across(x, z), down(0, z));
			pen.ellipse(across(x, z), down(0, z), 0.028 * meter, 0.009 * meter, 0, 0, TAU);
		}
		pen.fill();
	};
	const fillFacets = (paint: string, places: Float32Array, stride: number, corners: ArrayLike<number>) => {
		pen.fillStyle = paint;
		pen.beginPath();
		for (let i = 0; i < corners.length; i += 3) {
			const [a, b, c] = [corners[i] * stride, corners[i + 1] * stride, corners[i + 2] * stride];
			const [ax, ay] = [across(places[a], places[a + 2]), down(places[a + 1], places[a + 2])];
			const [bx, by] = [across(places[b], places[b + 2]), down(places[b + 1], places[b + 2])];
			const [cx, cy] = [across(places[c], places[c + 2]), down(places[c + 1], places[c + 2])];
			if (Math.min(places[a + 1], places[b + 1], places[c + 1]) < -0.01 || Math.max(places[a + 2], places[b + 2], places[c + 2]) > nearest) continue;
			const facing = (bx - ax) * (cy - ay) < (by - ay) * (cx - ax);
			pen.moveTo(ax, ay);
			pen.lineTo(facing ? bx : cx, facing ? by : cy);
			pen.lineTo(facing ? cx : bx, facing ? cy : by);
		}
		pen.fill();
	};
	const drawBench = () => {
		const { points, corners } = buildBench();
		const those = (keep: (kind: number, up: number) => boolean) =>
			corners.filter((_, i) => {
				const first = corners[i - (i % 3)] * BENCH_STRIDE;
				return keep(points[first + 6], points[first + 4]);
			});
		fillFacets("#2b2224", points, BENCH_STRIDE, those((kind) => kind === 1));
		fillFacets("#8d1b22", points, BENCH_STRIDE, those((kind, up) => kind < 1 && up < 0.7));
		fillFacets("#a8242c", points, BENCH_STRIDE, those((kind, up) => kind < 1 && up >= 0.7));
		fillFacets("#e9edf1", points, BENCH_STRIDE, those((kind) => kind === 2));
	};
	const drawBlossoms = (before: boolean) => {
		const places = new Float32Array(tree.crown);
		const bytes = new Uint8Array(tree.crown);
		const last = bloomAmount * 1.06 * 255;
		const lastLeaf = leafAmount * 1.06 * 255;
		const many = bytes.length / BLOSSOM_STRIDE;
		for (let tone = 0; tone < TONES; tone++) {
			for (let i = 0; i < many; i++) {
				const b = ((i * MIXES) % many) * BLOSSOM_STRIDE;
				const [x, y, z, size] = places.subarray(b / 4, b / 4 + 4);
				const lit = (0.55 * bytes[b + 16] + 0.45 * bytes[b + 17]) / 255;
				const isLeaf = bytes[b + 20] >= FIRST_LEAF;
				if (z > nearest || z > 0 !== before || bytes[b + 23] >= (isLeaf ? lastLeaf : last) || Math.min(Math.floor(lit * 1.5 * TONES), TONES - 1) !== tone) continue;
				const reach = ((isLeaf ? 0.95 : 1.25) * size * scale) / (cameraDistance - z);
				pen.drawImage((isLeaf ? sprigs : tufts)[tone], across(x, z) - reach, down(y, z) - reach, 2 * reach, 2 * reach);
			}
		}
	};

	const above = pen.createLinearGradient(0, 0, 0, level);
	above.addColorStop(0, shown(sky));
	above.addColorStop(1, "#f5efec");
	pen.fillStyle = above;
	pen.fillRect(0, 0, width, height);
	spill(middle - (SUN[0] / SUN[2]) * scale, level + (SUN[1] / SUN[2]) * scale, 0.5 * height, 1, "255 253 248", 1);
	hill("#e3e5eb", 0.128, 0.034, 0.9, 2.3);
	hill("#d8dddd", 0.066, 0.026, 3.6, 0.4);
	hill(HEDGE, 0.016, 0.005, 2.1, 5.2);
	pen.fillRect(0, level, width, height - level);
	land("#e6e4d2", 50);
	for (let i = 0; i < FAR_TREES; i++) farTree(mix(-104, 52, (i + roll()) / FAR_TREES));
	land("#a3ab82", BANK);
	const water = pen.createLinearGradient(0, level, 0, down(LEVEL, EDGE / ACROSS[1]));
	water.addColorStop(0.3, "#c5cbd8");
	water.addColorStop(1, "#e4e3ea");
	land(water, BANK, LEVEL);
	const grass = pen.createLinearGradient(0, level, 0, height);
	grass.addColorStop(0, "#b9c58a");
	grass.addColorStop(1, "#8fa565");
	land(grass, EDGE);
	spill(across(0.1, 1.5), down(0, 1.5), 0.6 * scale, 0.24, "60 60 52", 0.6);
	spill(across(-1.65, 1.4), down(0, 1.4), 0.24 * scale, 0.2, "60 60 52", 0.6);
	const lying = Math.min(1.2 * bloomAmount, 1);
	strew(css(blossom.map((v) => 0.95 * v)), 2600 * lying, 5);
	strew(css(richer(blossom, 0.6).map((v) => 0.8 * v)), 1800 * lying, 3);
	drawBlossoms(false);
	fillFacets("#3b2d30", tree.bark, BARK_STRIDE / 4, tree.triangles.subarray(0, tree.thick));
	drawBench();
	drawBlossoms(true);
	const dusk = weather === "storm" ? "#6c7075" : isNight(sky) ? "#3a4066" : weather === "overcast" ? "#ced2d8" : null;
	if (!dusk) return;
	pen.globalCompositeOperation = "multiply";
	pen.fillStyle = dusk;
	pen.fillRect(0, 0, width, height);
	pen.globalCompositeOperation = "source-over";
}

export function createPrint(canvas: HTMLCanvasElement, box: Box): Scene {
	const pen = canvas.getContext("2d");
	let size = box;
	let look: Look | null = null;
	let growing: Generator<void, Tree> | null = null;
	let tree: Tree | null = null;
	let seed = Number.NaN;
	let stale = true;
	const idle = () => {};
	return {
		state() {
			if (!pen) return "failed";
			const until = performance.now() + 9;
			while (growing && performance.now() < until) {
				const step = growing.next();
				if (!step.done) continue;
				tree = step.value;
				growing = null;
			}
			return growing ? "compiling" : "ready";
		},
		isGrowing: () => growing !== null,
		resize(next) {
			size = next;
			stale = true;
		},
		show(next) {
			if (next.seed !== seed) growing = growTree(next.seed, SUN);
			seed = next.seed;
			look = next;
			stale = true;
		},
		draw() {
			if (!pen || !look || !tree) return true;
			if (!stale) return false;
			stale = false;
			canvas.width = size.bufferWidth;
			canvas.height = size.bufferHeight;
			paintScenery(pen, size.room, look, tree);
			return false;
		},
		grab: idle,
		turn: idle,
		release: idle,
		undo: idle,
		step: idle,
		point: idle,
		leave: idle,
		tremble: idle,
		shake: idle,
	};
}
