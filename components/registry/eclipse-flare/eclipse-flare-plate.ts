import type { Metrics } from "@/hooks/use-animation-loop";
import { dice, MOON_SIZE, RIM_STEPS, type Pace, type Passage } from "./eclipse-flare-moon";
import { DEVELOP, EYES, GLARE, HELMETS, MOON, NOISE, PAGE, PLATE, PLATE_SCREEN, RAY_SPOTS, SCREEN, SEA_SPOTS, TREES } from "./eclipse-flare-shaders";

export type Rgb = [number, number, number];

export interface Look extends Pace {
	core: Rgb;
	rim: Rgb;
	sky: Rgb;
	ink: Rgb;
	print: boolean;
	disc: number;
	rays: number;
}

const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;

export const toLinear = (color: string, fallback: string): Rgb => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits && process.env.NODE_ENV !== "production") console.warn(`EclipseFlare needs a hex color, not "${color}". It uses ${fallback}.`);
	const given = digits ?? fallback.slice(1);
	const long = given.length < 5 ? given.replace(/./g, "$&$&") : given;
	return [0, 2, 4].map((at) => {
		const part = Number.parseInt(long.slice(at, at + 2), 16) / 255;
		return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
	}) as Rgb;
};

export const toScreen = (color: Rgb) => color.map((part) => (part <= 0.0031308 ? part * 12.92 : 1.055 * part ** (1 / 2.4) - 0.055)) as Rgb;

export const grayOf = ([r, g, b]: Rgb) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export const toCss = (color: Rgb, light = 1) => `rgb(${color.map((part) => Math.round(255 * Math.min(Math.max(part, 0), 1))).join(" ")} / ${light})`;

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
const PIXELS = { most: 3_700_000, fewer: 2_400_000, share: 0.45, growth: 1.5 };
const TEMPO = { from: 3, frames: 50, change: 10, slow: 0.02, good: 0.013, slowest: 0.06, quick: 0.018, quickRounds: 4, tries: 2 };
const PILE = { width: 4096, height: 640, pages: 40, perStep: 2 };
const MOON_TURN = -0.57;
const NOTE_MARGIN = 20;
const EARTHS_ACROSS = 109;
const PLANETS = [
	{ across: 0.115, down: 0.15 },
	{ across: 0.86, down: 0.106 },
];

const CROWN = [
	{ at: -34, wide: 30, cusp: 2.7, light: 1.05, sway: 9, far: -27, phase: 0.1 },
	{ at: 10, wide: 15, cusp: 2, light: 0.85, sway: 6, far: 13, phase: 0.6 },
	{ at: 108, wide: 9, cusp: 1.6, light: 0.62, sway: 5, far: 112, phase: 0.35 },
	{ at: 147, wide: 27, cusp: 2.45, light: 1, sway: 8, far: 149, phase: 0.8 },
	{ at: 188, wide: 15, cusp: 1.9, light: 0.8, sway: 6, far: 182, phase: 0.45 },
	{ at: 211, wide: 6, cusp: 1.35, light: 0.4, sway: 4, far: 208, phase: 0.2 },
	{ at: 284, wide: 9, cusp: 1.55, light: 0.55, sway: 5, far: 288, phase: 0.7 },
];

const WHORLS = [
	{ at: 21, wide: 0.15, up: 0.055, tall: 0.14 },
	{ at: -41, wide: 0.17, up: 0.05, tall: 0.17 },
	{ at: 151, wide: 0.19, up: 0.075, tall: 0.18 },
	{ at: 190, wide: 0.1, up: 0.03, tall: 0.1 },
];

const FLAME_SHEET = { width: 4096, height: 96 };
const FLAMES = [
	{ at: 17.9, wide: 0.022, from: -0.02, to: 0.108, lean: 0.25, bend: 3.2, spread: 0.1, light: 1 },
	{ at: 21.8, wide: 0.017, from: -0.02, to: 0.134, lean: -0.1, bend: 1.2, spread: 0.5, light: 0.9 },
	{ at: 25.3, wide: 0.017, from: -0.02, to: 0.122, lean: -0.4, bend: -0.2, spread: 0.3, light: 1 },
	{ at: 13.6, wide: 0.014, from: -0.02, to: 0.06, lean: 0.4, bend: 3, spread: 0.4, light: 0.9 },
	{ at: 66, wide: 0.01, from: -0.02, to: 0.046, lean: -0.5, bend: 0, spread: 0.5, light: 0.9 },
	{ at: -47.4, wide: 0.018, from: -0.02, to: 0.056, lean: -0.5, bend: 0, spread: 0.5, light: 0.9 },
	{ at: -44.8, wide: 0.022, from: -0.02, to: 0.08, lean: -0.35, bend: -2, spread: 0.4, light: 0.95 },
	{ at: -42, wide: 0.024, from: -0.02, to: 0.09, lean: -0.25, bend: -2, spread: 0.3, light: 1 },
	{ at: -39.3, wide: 0.02, from: -0.02, to: 0.058, lean: -0.2, bend: 0, spread: 0.4, light: 0.95 },
	{ at: 153.2, wide: 0.02, from: -0.02, to: 0.07, lean: 0.4, bend: 0, spread: 0.3, light: 0.95 },
	{ at: 156.6, wide: 0.018, from: -0.02, to: 0.05, lean: 0.6, bend: 0, spread: 0.3, light: 0.9 },
	{ at: 155.6, wide: 0.07, from: 0.05, to: 0.128, lean: -0.25, bend: 0, spread: 0.1, light: 0.8 },
	{ at: 189.8, wide: 0.02, from: -0.02, to: 0.05, lean: 0.5, bend: 0, spread: 0.3, light: 0.9 },
	{ at: 192, wide: 0.016, from: -0.02, to: 0.06, lean: 0.5, bend: 0, spread: 0.3, light: 0.9 },
	{ at: 253, wide: 0.012, from: -0.02, to: 0.038, lean: 0.4, bend: 0, spread: 0.3, light: 0.9 },
];

export const sunFrom = (width: number, height: number, disc: number, room: number) => ({
	left: width * 0.5,
	top: Math.min(height * 0.44, height * 0.3 + width * 0.12) * room,
	radius: Math.min(height * 0.5, width * 0.6) * disc * room,
});

const groveFrom = (width: number, height: number) => Math.min(height * 0.18, width * 0.216);

type Spot = readonly [number, number];

export interface Note {
	before: boolean;
	places: readonly { from: Spot; to: Spot }[];
}

export function hangNotes(layer: HTMLElement, notes: readonly Note[], sun: ReturnType<typeof sunFrom>, width: number) {
	const lines = layer.querySelectorAll("path");
	const labels = layer.querySelectorAll<HTMLElement>("[data-note]");
	const lengths = Array.from(labels, (label) => label.offsetWidth);
	layer.style.setProperty("--earth", `${Math.max(Math.round((2 * sun.radius) / EARTHS_ACROSS), 1)}px`);
	notes.forEach(({ before, places }, i) => {
		const place = places
			.map(({ from, to }) => {
				const x = sun.left + to[0] * sun.radius;
				const y = sun.top + to[1] * sun.radius;
				const end = before ? Math.max(x, NOTE_MARGIN + lengths[i]) : Math.min(x, width - NOTE_MARGIN - lengths[i]);
				const level = Math.max(y, NOTE_MARGIN);
				return { from, end, level, moved: Math.hypot(end - x, level - y) };
			})
			.find(({ moved }) => moved < sun.radius * 0.3);
		labels[i].style.visibility = place ? "visible" : "hidden";
		lines[i].style.visibility = place ? "visible" : "hidden";
		if (!place) return;
		const { from, end, level } = place;
		labels[i].style[before ? "right" : "left"] = `${before ? width - end : end}px`;
		labels[i].style.top = `${level}px`;
		lines[i].setAttribute("d", `M${sun.left + from[0] * sun.radius} ${sun.top + from[1] * sun.radius}L${end} ${level}`);
	});
}

export function roomAbove(copy: HTMLElement[], width: number, height: number, disc: number) {
	const { left, top, radius } = sunFrom(width, height, disc, 1);
	const below = copy.filter((part) => part.offsetWidth > 0 && part.offsetLeft < left + radius && part.offsetLeft + part.offsetWidth > left - radius);
	const free = Math.min(height, ...below.map((part) => part.offsetTop));
	return Math.min(Math.max(free / (top + radius * 1.45), 0.2), 1);
}

function kindleFlames() {
	const sheet = new Uint8Array(FLAME_SHEET.width * FLAME_SHEET.height);
	const unit = FLAME_SHEET.width / TAU;
	const grain = Float32Array.from({ length: 65536 }, dice(7));
	const ease = (part: number) => part * part * (3 - 2 * part);
	const step = (from: number, to: number, value: number) => ease(Math.min(Math.max((value - from) / (to - from), 0), 1));
	const noise = (x: number, y: number) => {
		const left = Math.floor(x);
		const low = Math.floor(y);
		const near = (low & 255) * 256;
		const far = ((low + 1) & 255) * 256;
		const from = left & 255;
		const to = (left + 1) & 255;
		const part = ease(x - left);
		const below = grain[near + from] + (grain[near + to] - grain[near + from]) * part;
		return below + (grain[far + from] + (grain[far + to] - grain[far + from]) * part - below) * ease(y - low);
	};
	const strand = (x: number, y: number) => (1 - Math.abs(2 * noise(x, y) - 1)) ** 6;
	const add = (x: number, y: number, light: number) => {
		const at = y * FLAME_SHEET.width + ((x + FLAME_SHEET.width) % FLAME_SHEET.width);
		sheet[at] = Math.min(255, sheet[at] + 255 * light);
	};

	const kindle = ({ at, wide, from, to, lean, bend, spread, light }: (typeof FLAMES)[number], seed: number) => {
		const foot = (((at + 360) % 360) / 360) * FLAME_SHEET.width;
		const fine = 1 + wide * 20;
		const room = wide * (1.2 + spread) + 0.01;
		for (let y = Math.max(Math.floor((from - 0.01) * unit), 0); y < Math.min((to + 0.02) * unit, FLAME_SHEET.height); y++) {
			const high = y / unit;
			const up = (high - from) / (to - from);
			const spine = lean * high + bend * high * high;
			for (let x = Math.floor(foot + (spine - room) * unit); x <= foot + (spine + room) * unit; x++) {
				const along = (x - foot) / unit;
				const swirl = 0.014 * (noise(along * 34 + seed * 9, high * 28) - 0.5) + 0.006 * (noise(along * 95 + seed * 5, high * 85 + 40) - 0.5);
				const across = (along + swirl * Math.min(0.3 + high * 16, 1.4) - spine) / (wide * (1 + spread * up));
				if (Math.abs(across) > 1.1) continue;
				const crest = up + 0.55 * (noise(across * 3.5 + seed * 17, 3) - 0.5) + 0.2 * (noise(across * 11 + seed * 23, high * 40) - 0.5);
				const body = (1 - step(0.45, 1.1, Math.abs(across))) * (1 - step(0.55, 1.02, crest)) * step(-0.05, 0.25, up);
				if (body === 0) continue;
				const strands = 0.055 + 0.6 * strand(across * 2.3 * fine + seed * 13, high * 12 + seed) + 0.5 * strand(across * 5.6 * fine + seed * 31, high * 24);
				add(x, y, light * body * strands * (0.45 + 1.1 * noise(along * 75 + seed, high * 75 + 9)));
			}
		}
	};
	const kindleRim = () => {
		for (let x = 0; x < FLAME_SHEET.width; x++) {
			const top = 7 + 4 * noise(x / 40, 5) + 6 * strand(x / 5, 11);
			const beads = 0.3 + 0.7 * step(0.45, 0.85, noise(x / 9, 21));
			for (let y = 0; y < top; y++) add(x, y, beads * (1 - step(0.6, 1, y / top)));
		}
	};
	return { sheet, parts: [...FLAMES.map((flame, i) => () => kindle(flame, i)), kindleRim] };
}

export function engrave(canvas: HTMLCanvasElement, size: Metrics, look: Look, room: number) {
	const pen = canvas.getContext("2d");
	if (!pen || size.width < 2 || size.height < 2) return;
	canvas.width = size.bufferWidth;
	canvas.height = size.bufferHeight;
	const random = dice(3);
	const { left, top, radius } = sunFrom(size.bufferWidth, size.bufferHeight, look.disc, room);
	const ink = look.print ? look.ink : toScreen(look.core);
	const fade = (light: number, power: number) => {
		const glow = pen.createRadialGradient(0, 0, 1, 0, 0, 5.2);
		for (let i = 0; i <= 10; i++) glow.addColorStop(i / 10, toCss(ink, light * (1 - i / 10) ** power));
		return glow;
	};
	const dusk = pen.createLinearGradient(0, canvas.height, 0, canvas.height * 0.78);
	for (let i = 0; i <= 10; i++) dusk.addColorStop(i / 10, look.print ? toCss(ink, 0.3 * (1 - i / 10) ** 4) : `rgb(${206 - 12 * i} ${128 - 9 * i} ${78 - i} / ${0.9 * (1 - i / 10) ** 3.2})`);
	pen.fillStyle = dusk;
	pen.fillRect(0, 0, canvas.width, canvas.height);
	pen.setTransform(radius, 0, 0, -radius, left, top);
	pen.fillStyle = fade(0.42, 3);
	pen.beginPath();
	pen.arc(0, 0, 5.2, 0, TAU);
	pen.fill();
	pen.strokeStyle = fade(1, 1.9);
	pen.lineCap = "round";

	const crown = [...CROWN].sort((one, other) => one.at - other.at);
	const centerOf = (k: number, up: number) => (crown[k].at + (crown[k].far - crown[k].at) * (1 - Math.exp(-1.4 * up))) * DEG;
	const widthOf = (k: number, up: number) => {
		const part = Math.min(up / (crown[k].cusp - 1), 1);
		return crown[k].wide * DEG * (1 - part) ** 2 * (1 + 1.1 * part);
	};
	const draw = (points: number[][]) => {
		pen.globalAlpha = 0.12 + 0.5 * random() ** 3;
		pen.lineWidth = 0.003 + 0.005 * random();
		pen.beginPath();
		for (const [angle, up] of points) pen.lineTo(Math.cos(angle) * (1 + up), Math.sin(angle) * (1 + up));
		pen.stroke();
	};
	crown.forEach((helmet, k) => {
		const next = (k + 1) % crown.length;
		const round = next === 0 ? TAU : 0;
		const span = centerOf(next, 1) + round - widthOf(next, 1) - centerOf(k, 1) - widthOf(k, 1);
		for (let i = 0; i < span * 150; i++) {
			const share = random() ** (random() < 0.5 ? 1.7 : 1);
			const side = random() < 0.5 ? share : 1 - share;
			const end = 1 + 3.4 * random();
			draw(
				Array.from({ length: 30 }, (_, step) => {
					const up = end * (step / 29) ** 1.3;
					const low = centerOf(k, up) + widthOf(k, up);
					return [low + side * (centerOf(next, up) + round - widthOf(next, up) - low), up];
				}),
			);
		}
		for (let i = 0; i < helmet.wide * 6; i++) {
			const level = random() ** 1.3;
			const steep = (helmet.cusp - 1) / (1.15 * helmet.wide * DEG);
			const tall = Math.sqrt(1 - level);
			const top = tall / (steep - tall * (steep - 1));
			const half = Array.from({ length: 13 }, (_, step) => {
				const part = top * Math.sin((step / 12) * (Math.PI / 2));
				const height = (steep * part) / (1 + (steep - 1) * part);
				const up = part * (helmet.cusp - 1);
				return [Math.sqrt(Math.max(1 - level / (1 - height * height), 0)) * widthOf(k, up), up];
			});
			draw([...half.map(([off, up]) => [centerOf(k, up) - off, up]), ...[...half].reverse().map(([off, up]) => [centerOf(k, up) + off, up])]);
		}
	});
	pen.strokeStyle = toCss(toScreen(look.rim));
	for (const { at, wide, from, to, lean, bend } of FLAMES) {
		for (let i = 0; i < wide * 1200; i++) {
			const side = at * DEG + wide * (2 * random() - 1);
			const foot = Math.max(from, 0);
			const top = to * (0.55 + 0.45 * random());
			draw(
				Array.from({ length: 9 }, (_, step) => {
					const up = foot + ((top - foot) * step) / 8;
					return [side + lean * up + bend * up * up, up];
				}),
			);
		}
	}
	pen.globalAlpha = 0.9;
	pen.lineWidth = 0.012;
	pen.beginPath();
	pen.arc(0, 0, 1.024, 0.2, 1.4);
	pen.stroke();
	pen.globalAlpha = 1;
	pen.fillStyle = look.print ? "#fff" : "#0d0e10";
	pen.beginPath();
	pen.arc(0, 0, MOON_SIZE, 0, TAU);
	pen.fill();

	const { width, height } = canvas;
	const ridgeAt = (x: number) => 0.024 + 0.009 * Math.sin(x * 3.1 - 0.3) + 0.002 * Math.sin(x * 13) + 0.0008 * Math.sin(x * 47);
	const hillAt = (x: number) => 0.017 + 0.006 * Math.sin(x * 2.3 + 0.6) + 0.003 * Math.sin(x * 5.9 + 2) + 0.0008 * Math.sin(x * 23);
	const raise = (landAt: (x: number) => number, light: number) => {
		pen.fillStyle = toCss(toScreen(look.print ? look.sky : (look.sky.map((part) => part * 0.4) as Rgb)), light);
		pen.beginPath();
		pen.moveTo(0, height);
		for (let x = 0; x <= width + 4; x += 4) pen.lineTo(x, height * (1 - landAt(x / height)));
		pen.lineTo(width, height);
		pen.fill();
	};
	pen.setTransform(1, 0, 0, 1, 0, 0);
	raise(ridgeAt, 0.84);
	raise(hillAt, 1);
	for (const { at, tall } of TREES) {
		const x = left + at * groveFrom(width, height);
		const foot = height * (1 - hillAt(x / height)) + 1;
		const belly = foot - 0.35 * tall * height;
		pen.beginPath();
		pen.moveTo(x - 0.07 * tall * height, foot);
		pen.quadraticCurveTo(x - 0.17 * tall * height, belly, x, foot - tall * height);
		pen.quadraticCurveTo(x + 0.17 * tall * height, belly, x + 0.07 * tall * height, foot);
		pen.fill();
	}
}

function createTempo() {
	const box = { shown: 0, pixels: 0, drawn: 0 };
	const trial = { frames: 0, time: 0, slow: 0, quick: 0, tries: 0, before: 0, pixels: 0, isProven: false, isOver: false };
	let most = PIXELS.most;
	let seen = 0;

	return {
		fit({ width, height, bufferWidth, bufferHeight }: Metrics) {
			box.pixels = bufferWidth * bufferHeight;
			box.shown = Math.min(width * height, box.pixels);
			if (trial.pixels > 0 && box.pixels > trial.pixels * PIXELS.growth) {
				Object.assign(trial, { frames: -TEMPO.change, time: 0, slow: 0, quick: 0, tries: 0, before: 0, pixels: 0, isProven: false, isOver: false });
				most = PIXELS.most;
			}
			box.drawn = Math.min(box.pixels, most);
			return Math.sqrt(box.drawn / box.pixels);
		},
		wantsNewSize(dt: number) {
			seen += dt;
			if (trial.isOver || dt === 0 || seen < TEMPO.from) return false;
			if (++trial.frames > 0) trial.time += dt;
			if (trial.frames < TEMPO.frames) return false;
			const frame = trial.time / trial.frames;
			trial.frames = trial.time = 0;
			trial.quick = frame < TEMPO.quick ? trial.quick + 1 : 0;
			const isSmooth = trial.quick >= TEMPO.quickRounds;
			if (trial.isProven) {
				if (!isSmooth) return false;
				Object.assign(trial, { frames: -TEMPO.change, slow: 0, quick: 0, tries: trial.tries + 1, before: 0, isProven: false });
				most = PIXELS.most;
				return true;
			}
			if (trial.before > 0) {
				trial.isProven = frame < trial.before * 0.9 || frame > TEMPO.slowest;
				trial.isOver = !trial.isProven || trial.tries === TEMPO.tries;
				if (trial.isProven) return false;
				most = PIXELS.most;
				return true;
			}
			if (isSmooth) trial.tries = 0;
			trial.slow = frame > TEMPO.slow ? trial.slow + 1 : 0;
			if (trial.slow < 2) return false;
			Object.assign(trial, { frames: -TEMPO.change, quick: 0, before: frame, pixels: box.pixels });
			most = Math.min(PIXELS.fewer, Math.max(box.shown * PIXELS.share, (box.drawn * TEMPO.good) / frame));
			return true;
		},
	};
}

export function createEngine(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const anisotropy = gl.getExtension("EXT_texture_filter_anisotropic");
	const provoking = gl.getExtension("WEBGL_provoking_vertex");
	provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);

	const build = (fragment: string, vertex = SCREEN) => {
		const program = gl.createProgram() as WebGLProgram;
		for (const [kind, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(kind) as WebGLShader;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		return program;
	};

	const noise = build(NOISE);
	const plate = build(PLATE, PLATE_SCREEN);
	const glare = build(GLARE);
	const moon = build(MOON);
	const page = build(PAGE);
	const develop = build(DEVELOP);
	const unlinked = new Set([noise, plate, glare, moon, page, develop]);
	const find = (program: WebGLProgram, name: string) => gl.getUniformLocation(program, name);
	const spots: Record<"moon" | "light" | "developed" | "seconds" | "glareMoon" | "glareLight" | "lamps", WebGLUniformLocation | null> = {
		moon: null,
		light: null,
		developed: null,
		seconds: null,
		glareMoon: null,
		glareLight: null,
		lamps: null,
	};

	const sheets: WebGLTexture[] = [];
	const lay = (unit: number, width: number, height: number, format: number, levels: number) => {
		const texture = gl.createTexture() as WebGLTexture;
		sheets[unit] = texture;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, unit === 0 ? gl.REPEAT : gl.CLAMP_TO_EDGE);
		return texture;
	};
	const frame = gl.createFramebuffer();
	const paintOn = (unit: number, width: number, height: number) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, sheets[unit], 0);
		gl.viewport(0, 0, width, height);
	};

	const bakeNoise = () => {
		lay(0, 512, 512, gl.RGBA8, 10);
		gl.useProgram(noise);
		paintOn(0, 512, 512);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.generateMipmap(gl.TEXTURE_2D);
	};

	const warmPlate = () => {
		lay(2, PILE.width, PILE.height, gl.RGBA8, 12);
		if (anisotropy) gl.texParameterf(gl.TEXTURE_2D, anisotropy.TEXTURE_MAX_ANISOTROPY_EXT, 4);
		lay(3, 1024, 1024, gl.R8, 11);
		lay(4, FLAME_SHEET.width, FLAME_SHEET.height, gl.R8, 7);
		lay(5, RIM_STEPS, 1, gl.RGBA16F, 1);
		gl.useProgram(plate);
		gl.uniform1i(find(plate, "uNoise"), 0);
		gl.uniform1i(find(plate, "uCorona"), 2);
		gl.uniform1i(find(plate, "uMoonMap"), 3);
		gl.uniform1i(find(plate, "uFlames"), 4);
		gl.uniform1i(find(plate, "uRimLight"), 5);
		spots.moon = find(plate, "uMoon");
		spots.light = find(plate, "uLight");
		spots.developed = find(plate, "uDeveloped");
		spots.seconds = find(plate, "uSeconds");
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, 1, 1);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const warmGlare = () => {
		gl.useProgram(glare);
		gl.uniform1i(find(glare, "uRimLight"), 5);
		spots.glareMoon = find(glare, "uMoon");
		spots.glareLight = find(glare, "uLight");
		spots.lamps = find(glare, "uLamps");
		gl.enable(gl.BLEND);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.disable(gl.BLEND);
	};

	const bakeMoon = () => {
		gl.useProgram(moon);
		gl.uniform1i(find(moon, "uNoise"), 0);
		gl.uniform4fv(find(moon, "uSeas"), SEA_SPOTS);
		gl.uniform4fv(find(moon, "uRays"), RAY_SPOTS);
		paintOn(3, 1024, 1024);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.generateMipmap(gl.TEXTURE_2D);
	};

	const flames = kindleFlames();
	const hangFlames = () => {
		gl.activeTexture(gl.TEXTURE4);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, FLAME_SHEET.width, FLAME_SHEET.height, gl.RED, gl.UNSIGNED_BYTE, flames.sheet);
		gl.generateMipmap(gl.TEXTURE_2D);
	};

	const helmets = new Float32Array(HELMETS * 4);
	const stalks = new Float32Array(HELMETS * 4);
	const eyes = new Float32Array(EYES * 4);
	const shareOf = (at: number) => 0.35 + 0.65 * Math.sin(Math.PI * at) ** 2;
	let shares = 0;
	for (let i = 0; i < PILE.pages; i++) shares += shareOf((i + 0.5) / PILE.pages);

	const bakePages = (first: number) => {
		if (first === 0) lay(1, PILE.width, PILE.height, gl.R16F, 7);
		gl.useProgram(page);
		paintOn(1, PILE.width, PILE.height);
		if (first === 0) {
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.uniform1i(find(page, "uNoise"), 0);
		}
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		for (let i = first; i < first + PILE.perStep; i++) {
			const at = (i + 0.5) / PILE.pages;
			CROWN.forEach(({ at: angle, wide, cusp, light, sway, far, phase }, k) => {
				const turn = 2 * ((at + phase) % 1) - 1;
				const swing = 2.1 * turn * turn - 0.7;
				const grow = Math.cos(TAU * (at + phase * 1.7));
				helmets.set([(angle + sway * swing * 0.9) * DEG, wide * (0.84 + 0.2 * grow) * DEG, 1 + (cusp - 1) * (0.78 + 0.26 * grow), light * (0.75 + 0.35 * grow)], k * 4);
				stalks.set([(far + sway * swing * 0.55) * DEG, 0.05], k * 4);
			});
			WHORLS.forEach(({ at: angle, wide, up, tall }, k) => {
				const swing = Math.sin(TAU * (at * 1.5 + k * 0.37));
				const grow = 0.86 + 0.2 * Math.cos(TAU * (at + k * 0.21));
				eyes.set([(angle + 1.4 * swing) * DEG, wide * grow, up * (0.9 + 0.2 * grow), tall * grow], k * 4);
			});
			gl.uniform4fv(find(page, "uHelmets"), helmets);
			gl.uniform4fv(find(page, "uStalks"), stalks);
			gl.uniform4fv(find(page, "uEyes"), eyes);
			gl.uniform2f(find(page, "uPage"), i * 0.13, shareOf(at) / shares);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.disable(gl.BLEND);
	};

	const developPile = () => {
		gl.activeTexture(gl.TEXTURE1);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.useProgram(develop);
		gl.uniform1i(find(develop, "uPile"), 1);
		paintOn(2, PILE.width, PILE.height);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.generateMipmap(gl.TEXTURE_2D);
		gl.deleteTexture(sheets[1]);
	};

	const steps = [
		{ program: noise, run: bakeNoise },
		{ program: plate, run: warmPlate },
		{ program: glare, run: warmGlare },
		{ program: moon, run: bakeMoon },
		...Array.from({ length: PILE.pages / PILE.perStep }, (_, i) => ({
			program: page,
			run: () => {
				bakePages(i * PILE.perStep);
				flames.parts[i]?.();
			},
		})),
		{ program: plate, run: hangFlames },
		{ program: develop, run: developPile },
	];
	const all = steps.length;
	const tempo = createTempo();
	let fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();

	return {
		gl,
		wantsNewSize: tempo.wantsNewSize,
		prepare(): "compiling" | "started" | "ready" | "failed" {
			const now = steps.length === 0 && !fence ? "ready" : all - steps.length >= 3 ? "started" : "compiling";
			if (now === "ready" || gl.isContextLost()) return now;
			if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return now;
			gl.deleteSync(fence);
			fence = null;
			for (const program of unlinked) {
				if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) continue;
				if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
					if (gl.isContextLost()) return now;
					console.warn(gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
					return "failed";
				}
				unlinked.delete(program);
			}
			const next = steps[0];
			if (!next || unlinked.has(next.program)) return now;
			steps.shift();
			next.run();
			fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
			gl.flush();
			return now;
		},
		dress(size: Metrics, look: Look, room: number) {
			const shrink = tempo.fit(size);
			const wide = Math.max(1, Math.round(size.bufferWidth * shrink));
			const high = Math.max(1, Math.round(size.bufferHeight * shrink));
			if (canvas.width !== wide || canvas.height !== high) {
				canvas.width = wide;
				canvas.height = high;
			}
			const { left, top, radius } = sunFrom(wide, high, look.disc, room);
			for (const program of [glare, plate]) {
				gl.useProgram(program);
				gl.uniform4f(find(program, "uFrame"), left, high - top, radius, high);
				gl.uniform4f(find(program, "uInk"), look.ink[0], look.ink[1], look.ink[2], look.print ? 1 : 0);
			}
			gl.uniform4fv(
				find(plate, "uPlanets"),
				PLANETS.flatMap(({ across, down }) => [across * wide - left, top - down * high]),
			);
			gl.uniform1f(find(plate, "uGrove"), groveFrom(wide, high));
			gl.uniform1f(find(plate, "uGrain"), 0.45 + (0.55 * wide) / size.width);
			gl.uniform1f(find(plate, "uBreath"), look.still ? 0 : 0.26 * look.breathe);
			gl.uniform3fv(find(plate, "uCore"), look.core);
			gl.uniform3fv(find(plate, "uRim"), look.rim);
			gl.uniform3fv(find(plate, "uSky"), look.sky);
		},
		draw(look: Look, passage: Passage) {
			const { exposure, sunlight, adapted } = passage;
			const flare = sunlight > 0 ? Math.min(sunlight, 4) ** 0.75 * (0.3 + 1.2 * exposure) : 0;
			const developed = passage.developed * passage.developed * (3 - 2 * passage.developed);
			const day = adapted > 0 ? 1 - Math.exp(-3.2 * adapted * (0.6 + 0.6 * exposure)) : 0;
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			if (passage.rimStale) {
				passage.rimStale = false;
				gl.activeTexture(gl.TEXTURE5);
				gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, RIM_STEPS, 1, gl.RGBA, gl.FLOAT, passage.rim);
			}
			gl.useProgram(plate);
			gl.uniform4f(spots.moon, passage.x, passage.y, MOON_SIZE, MOON_TURN);
			gl.uniform4f(spots.light, look.rays * developed, exposure, flare, day);
			gl.uniform1f(spots.developed, developed);
			gl.uniform1f(spots.seconds, passage.seconds);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			if (flare === 0) return;
			gl.useProgram(glare);
			gl.uniform4f(spots.glareMoon, passage.x, passage.y, MOON_SIZE, MOON_TURN);
			gl.uniform4f(spots.glareLight, look.rays, exposure, flare, 0.3 + 1.5 * exposure);
			gl.uniform3fv(spots.lamps, passage.lamps);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, look.print ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE_MINUS_SRC_COLOR);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.disable(gl.BLEND);
		},
		dispose() {
			if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

export type Engine = NonNullable<ReturnType<typeof createEngine>>;
