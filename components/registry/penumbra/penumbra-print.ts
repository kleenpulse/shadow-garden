import { CORD, EYE_DEPTH, FULL_POWER, ROD_FLOATS, SHARD_FLOATS, bulbRadius, copyOnWall, layOut, type Area, type Box, type Cloud, type Light, type Look, type Paint, type Vector, type Workshop } from "./penumbra-cloud";
import { smooth, type Pose } from "./penumbra-motion";
import type { Scene } from "./penumbra-scene";
import { createDice } from "./penumbra-word";

const NIGHT = 0.12;
const BOARD = 0.122;

const developed = (light: number) => Math.min(1, (light * (2.51 * light + 0.03)) / (light * (2.43 * light + 0.59) + 0.14)) ** (1 / 2.2);
const css = (light: number[], alpha = 1) => `rgb(${light.map((v) => Math.round(255 * developed(Math.max(v, 0)))).join(" ")} / ${alpha})`;

function wallLight({ lamp: tint, wall, rim, haze }: Paint, lamp: Vector, power: number, x: number, y: number, open = 1): Light {
	const square = (x - lamp[0]) ** 2 + (y - lamp[1]) ** 2 + lamp[2] ** 2;
	const lit = lamp[2] * square ** -1.5 * Math.exp(-0.75 * Math.sqrt(square)) * 1.7;
	const veil = (0.035 * haze) / Math.sqrt(square + 0.01 - lamp[2] ** 2);
	const echo = wall.map((v) => 0.035 / (0.4 + square) + 0.08 * v ** 3);
	return [0, 1, 2].map((i) => wall[i] * (tint[i] * power * (lit * open + echo[i]) + rim[i] * NIGHT) + tint[i] * power * veil) as Light;
}

function bitmap(columns: number, rows: number, lightAt: (x: number, y: number) => number[]) {
	const file = new Uint8Array(54 + columns * rows * 3);
	const head = new DataView(file.buffer);
	head.setUint16(0, 0x4d42, true);
	for (const [at, value] of [[2, file.length], [10, 54], [14, 40], [18, columns], [22, rows], [26, 0x180001]]) head.setUint32(at, value, true);
	for (let i = 0; i < columns * rows; i++) {
		const light = lightAt(((i % columns) + 0.5) / columns, (Math.floor(i / columns) + 0.5) / rows);
		for (let k = 0; k < 3; k++) file[56 + i * 3 - k] = 255 * developed(light[k]);
	}
	return `url(data:image/bmp;base64,${btoa(String.fromCharCode(...file))})`;
}

export const GLANCE_REACH = 1.6;
const REST: Vector = [0.24, 0.61, 0.5];
const FAR_SIDE = -1.4;

export function firstGlance(look: Paint, hold: number) {
	const night = wallLight(look, REST, 0, 0, 0);
	const dim = wallLight(look, REST, look.intensity * FULL_POWER, FAR_SIDE, 0, 0);
	const held = heldAt(hold, dim, 1);
	const shade = dim.map((v) => v * held);
	const picture = bitmap(40, 40, (across, up) => {
		const x = (across * 2 - 1) * GLANCE_REACH;
		const y = (up * 2 - 1) * GLANCE_REACH;
		const inside = Math.max(0, 1 - Math.hypot(x, y) / GLANCE_REACH) ** 0.5;
		const light = wallLight(look, REST, 0.1 * look.intensity * FULL_POWER, REST[0] + x, REST[1] + y);
		return shade.map((dark, k) => dark + (light[k] - night[k]) * inside);
	});
	return { color: css(shade), picture };
}

const luminance = (light: number[]) => 0.2126 * light[0] + 0.7152 * light[1] + 0.0722 * light[2];
const contrast = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const PAPER = { ink: "#f3e9da", light: 0.82 };
const SOOT = { ink: "#17130f", light: 0.007 };

const BRIGHT_END = [-0.62, 0.26] as const;
const DARK_END = [-1.4, -0.1] as const;
const READABLE = 5;
export const FAINT = 0.86;

const onScreen = (light: number[]) => luminance(light.map((v) => developed(v) ** 2.2));

function readableGround(light: number) {
	const isPaper = light > 0.5;
	let [low, high] = [0, 1];
	for (let i = 0; i < 20; i++) {
		const ground = (low + high) / 2;
		const thinned = (FAINT * light ** (1 / 2.2) + (1 - FAINT) * ground ** (1 / 2.2)) ** 2.2;
		if (contrast(thinned, ground) > READABLE === isPaper) low = ground;
		else high = ground;
	}
	return low;
}

function dimmed(light: Light, goal: number) {
	let [low, high] = [0, 40];
	for (let i = 0; i < 24; i++) {
		const share = (low + high) / 2;
		if (onScreen(light.map((v) => v * share)) < goal) low = share;
		else high = share;
	}
	return luminance(light) * low;
}

export function inkFor(look: Paint) {
	const power = look.intensity * FULL_POWER;
	const [bright, dark] = [BRIGHT_END, DARK_END].map(([x, y]) => wallLight(look, REST, power, x, y));
	const most = Math.max(dimmed(bright, readableGround(PAPER.light)), 1e-4);
	const least = dimmed(dark, readableGround(SOOT.light));
	const isSoot = luminance(bright) * luminance(dark) > most * least;
	return isSoot ? { ink: SOOT.ink, hold: -least } : { ink: PAPER.ink, hold: most };
}

const heldAt = (hold: number, light: Light, near: number) => {
	const bright = luminance(light);
	const over = (hold > 0 ? bright / hold : -hold / bright) ** 2;
	const gentle = (1 + over * over) ** -0.25;
	return 1 + ((hold > 0 ? gentle : 1 / gentle) - 1) * near;
};

const SCRATCHES = 72;
const PLATE_OVERLAP = 0.4;
const DULL = 0.74;
const SHINY = 1.5;
const polished = (metal: Light) => metal.map((v) => (v + 0.01) ** 0.72) as Light;

export function plateFor({ metal, lamp }: Paint) {
	const dice = createDice(12);
	const scratches = Array.from({ length: SCRATCHES }, () => 0.93 + 0.14 * dice());
	const cut = polished(metal).map((v, k) => v * (0.6 + 0.4 * lamp[k])) as Light;
	const least = dimmed(cut, 0.24) / DULL;
	const most = dimmed(cut, 0.13) / SHINY;
	const bright = luminance(cut);
	const isPale = bright * bright > least * most;
	const skin = cut.map((v) => (v * (isPale ? Math.max(bright, least) : Math.min(bright, most))) / bright);
	const plate = bitmap(24, SCRATCHES, (across, y) => {
		const x = across * (1 + 2 * PLATE_OVERLAP) - PLATE_OVERLAP;
		const isLip = 1 - y < 0.045 * (1 - x) + 0.02;
		const isUnderside = y < 0.05 * x + 0.02;
		const sheen = Math.exp(-(((x - 0.72 - 0.1 * y) / 0.24) ** 2));
		const light = (DULL + (SHINY - DULL) * sheen + 0.08 * y) * scratches[Math.floor(y * SCRATCHES)];
		return skin.map((v) => v * light * (isLip ? 1.6 : isUnderside ? 0.5 : 1));
	});
	return { plate, tone: css(skin), engraved: isPale ? "#1a120a" : "#f6ecdd" };
}

const awayFrom = ([x, y, halfWidth, halfHeight]: Area, spotX: number, spotY: number) => Math.hypot(Math.max(Math.abs(spotX - x) - halfWidth, 0), Math.max(Math.abs(spotY - y) - halfHeight, 0));

function paintWall(pen: CanvasRenderingContext2D, look: Look, lamp: Vector, power: number, toScene: (x: number, y: number) => Vector, unit: number, copy: Area) {
	const { width, height } = pen.canvas;
	const small = document.createElement("canvas");
	small.width = 120;
	small.height = Math.max(2, Math.round((120 * height) / width));
	const brush = small.getContext("2d");
	if (!brush) return;
	const picture = brush.createImageData(small.width, small.height);
	for (let i = 0; i < small.width * small.height; i++) {
		const [x, y] = toScene((((i % small.width) + 0.5) / small.width) * width, ((Math.floor(i / small.width) + 0.5) / small.height) * height);
		const light = wallLight(look, lamp, power, x, y);
		const held = heldAt(look.hold, light, 1 - smooth(0, look.hold > 0 ? 0.45 : 0.8, awayFrom(copy, x, y)));
		for (let k = 0; k < 3; k++) picture.data[i * 4 + k] = 255 * developed(light[k] * held);
		picture.data[i * 4 + 3] = 255;
	}
	brush.putImageData(picture, 0, 0);
	pen.imageSmoothingQuality = "high";
	pen.drawImage(small, 0, 0, width, height);
	const dice = createDice(77);
	const isBare = (x: number, y: number) => {
		const [spotX, spotY] = toScene(x, y);
		return awayFrom(copy, spotX, spotY) > 0.04;
	};
	const [, top] = toScene(0, 0);
	const [, bottom] = toScene(0, height);
	for (let board = Math.ceil(bottom / BOARD); board * BOARD < top; board++) {
		const y = ((top - (board + 0.3 * dice()) * BOARD) / (top - bottom)) * height;
		for (let x = 0; x < width; ) {
			const run = unit * (0.03 + 0.12 * dice());
			const depth = dice();
			if (isBare(x, y) && isBare(x + run, y)) {
				pen.fillStyle = `rgb(0 0 0 / ${0.08 + 0.4 * depth ** 2})`;
				pen.fillRect(x, y, run, Math.max(1, unit * 0.0022));
				pen.fillStyle = `rgb(255 244 226 / ${0.05 * depth})`;
				pen.fillRect(x, y + Math.max(1, unit * 0.0022), run, Math.max(1, unit * 0.0015));
			}
			x += run;
		}
	}
	for (let i = 0; i < 300; i++) {
		const size = unit * (0.0009 + 0.0065 * dice() ** 8);
		const [x, y, tone, wide] = [dice() * width, dice() * height, 0.25 + 0.4 * dice(), 0.8 + dice()];
		if (!isBare(x, y)) continue;
		pen.fillStyle = `rgb(0 0 0 / ${tone})`;
		pen.beginPath();
		pen.ellipse(x, y, size * wide, size, 0, 0, Math.PI * 2);
		pen.fill();
	}
}

const cornersOf = (table: Float32Array, start: number, lamp: Vector) =>
	Array.from({ length: 6 }, (_, k): Vector => {
		const [x, y, near] = table.subarray(start + k * 3, start + k * 3 + 3);
		return [lamp[0] + (x - lamp[0]) / near, lamp[1] + (y - lamp[1]) / near, lamp[2] - lamp[2] / near];
	});

function paintRoom(pen: CanvasRenderingContext2D, box: Box, look: Look, cloud: Cloud, pose: Pose) {
	const { width, height } = pen.canvas;
	const ratio = width / box.width;
	const layout = layOut(box);
	const { x: left, y: top, unit: size, eye } = layout;
	const unit = size * ratio;
	const lamp: Vector = [cloud.lamp[0] + CORD * Math.sin(pose.swing), cloud.lamp[1] + CORD * (1 - Math.cos(pose.swing)), cloud.lamp[2]];
	const power = look.intensity * FULL_POWER;
	const seen = ([x, y, z]: Vector) => {
		const w = 1 - z / EYE_DEPTH;
		return [left * ratio + unit * (eye[0] + (x - eye[0]) / w), top * ratio - unit * (eye[1] + (y - eye[1]) / w)] as const;
	};
	const trace = (brush: CanvasRenderingContext2D, points: (readonly [number, number])[]) => {
		brush.beginPath();
		points.forEach(([x, y], i) => (i ? brush.lineTo(x, y) : brush.moveTo(x, y)));
		brush.closePath();
	};
	const stroke = (from: Vector, to: Vector, paint: string, wide: number) => {
		pen.strokeStyle = paint;
		pen.lineWidth = wide;
		pen.beginPath();
		pen.moveTo(...seen(from));
		pen.lineTo(...seen(to));
		pen.stroke();
	};
	paintWall(pen, look, lamp, power, (x, y) => [(x - left * ratio) / unit, (top * ratio - y) / unit, 0], unit, copyOnWall(box, layout));

	const shards = Array.from({ length: cloud.shards.length / SHARD_FLOATS }, (_, i) => ({ start: i * SHARD_FLOATS, corners: cornersOf(cloud.shards, i * SHARD_FLOATS, cloud.lamp) }));
	const mask = Object.assign(document.createElement("canvas"), { width, height });
	const brush = mask.getContext("2d");
	if (brush) {
		for (const { corners } of shards) {
			trace(brush, corners.map(([x, y, z]) => {
				const grown = lamp[2] / Math.max(lamp[2] - z, 0.06);
				return seen([lamp[0] + (x - lamp[0]) * grown, lamp[1] + (y - lamp[1]) * grown, 0]);
			}));
			brush.fill();
		}
		pen.save();
		pen.shadowColor = css(wallLight(look, lamp, power, 0, 0, 0), 0.9);
		pen.shadowBlur = 1.25 * bulbRadius(look, cloud) * unit;
		pen.shadowOffsetX = 2 * width;
		pen.drawImage(mask, -2 * width, 0);
		pen.restore();
	}

	const rods = (table: Float32Array, paint: string, least: number) => {
		for (let i = 0; i < table.length; i += ROD_FLOATS) {
			if (!table[i + 8]) stroke([table[i], table[i + 1], table[i + 2]], [table[i + 4], table[i + 5], table[i + 6]], paint, Math.max(least, 2 * table[i + 3] * unit));
		}
	};
	rods(cloud.wires, "rgb(255 244 224 / 0.1)", ratio * 0.6);
	rods(cloud.frame, css(look.metal.map((v) => 0.06 * v + 0.012)), ratio);
	shards.sort((a, b) => a.corners[0][2] - b.corners[0][2]);
	const brass = polished(look.metal);
	for (const { start, corners } of shards) {
		const [isSteel, , tone, luck] = cloud.shards.subarray(start + 22, start + 26);
		const skin = isSteel ? look.metal.map(() => 0.02) : brass.map((v) => v * tone);
		const shine = 0.1 + 1.3 * luck ** 4;
		trace(pen, corners.map(seen));
		pen.fillStyle = css(skin.map((v, i) => v * look.lamp[i] * shine * power * 1.5 + 0.004));
		pen.fill();
		pen.strokeStyle = css(skin.map((v, i) => v * look.lamp[i] * power * (0.5 + shine) + 0.01));
		pen.lineWidth = ratio * 0.6;
		pen.stroke();
	}

	const [x, y] = seen(lamp);
	const near = (unit * EYE_DEPTH) / (EYE_DEPTH - lamp[2]);
	stroke(lamp, [cloud.lamp[0], cloud.lamp[1] + CORD, lamp[2]], "#17130f", 0.0085 * near);
	pen.save();
	pen.translate(x, y);
	pen.rotate(-pose.swing);
	const halo = pen.createRadialGradient(0, 0, 0.03 * near, 0, 0, 0.24 * near);
	for (let i = 0; i <= 10; i++) halo.addColorStop(i / 10, css(look.lamp.map((v) => v * 4), 0.75 * (1 - i / 10) ** 3.2));
	pen.fillStyle = halo;
	pen.fillRect(-0.24 * near, -0.24 * near, 0.48 * near, 0.48 * near);
	pen.fillStyle = "#fffdf6";
	pen.beginPath();
	pen.arc(0, 0, 0.03 * near, -0.2, Math.PI + 0.2);
	pen.bezierCurveTo(-0.026 * near, -0.026 * near, -0.013 * near, -0.03 * near, -0.013 * near, -0.066 * near);
	pen.lineTo(0.013 * near, -0.066 * near);
	pen.bezierCurveTo(0.013 * near, -0.03 * near, 0.026 * near, -0.026 * near, 0.03 * near, 0);
	pen.fill();
	pen.fillStyle = "#0c0a09";
	pen.fillRect(-0.0165 * near, -0.106 * near, 0.033 * near, 0.042 * near);
	pen.fillRect(-0.0085 * near, -0.118 * near, 0.017 * near, 0.014 * near);
	pen.restore();
}

export function createPrint(canvas: HTMLCanvasElement, first: Box, workshop: Workshop): Scene {
	const pen = canvas.getContext("2d");
	let box = first;
	let look: Look | null = null;
	let isStale = true;
	let paintedAt = 0;
	return {
		state: () => (pen ? "ready" : "failed"),
		show(next) {
			look = next;
			isStale = true;
		},
		resize(next) {
			box = next;
			isStale = true;
		},
		draw(pose) {
			const cloud = look && workshop.work(look, box.side);
			if (!pen || !look || !cloud || workshop.isBusy()) return true;
			if (!isStale && paintedAt === pose.swing) return false;
			isStale = false;
			paintedAt = pose.swing;
			canvas.width = box.bufferWidth;
			canvas.height = box.bufferHeight;
			paintRoom(pen, box, look, cloud, pose);
			return false;
		},
	};
}
