import { POINTS, type End, type Rope } from "./patchbay-rope";
import { FRAGMENT, VERTEX } from "./patchbay-shaders";

export type Wave = "sine" | "saw" | "square" | "triangle" | "noise";
export type Rgb = [number, number, number];

export interface Box {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface View {
	eyeX: number;
	eyeY: number;
	lampX: number;
	lampY: number;
	unit: number;
	gauge: number;
	clock: number;
	plate: Box;
	pulse: Rgb;
}

export interface Shades {
	body: Rgb;
	glow: Rgb;
	trace: Rgb;
}

export interface Strand {
	feet: [End, End];
	rope: Rope;
	shades: Shades;
	pulses: number;
	phase: number;
	veil: number;
}

export interface Trace {
	wave: Wave;
	level: number;
	shade: Rgb;
}

export interface Painter {
	canvas: HTMLCanvasElement;
	state: () => "waiting" | "ready" | "failed";
	resize: (width: number, height: number, dpr: number) => void;
	begin: (view: View) => void;
	shadow: (strand: Strand) => void;
	shine: () => void;
	light: (strand: Strand) => void;
	led: (at: { x: number; y: number }, shade: Rgb, level: number) => void;
	screen: (box: Box, trace: Trace) => void;
	plug: (strand: Strand, way: 0 | 1, isOut: boolean) => void;
	cable: (strand: Strand) => void;
	end: () => void;
	close: () => void;
}

type Part = { from: number; to: number; wide: number; narrow: number; shade: Rgb | null; ribs: number };

const DEPTH = 1150;
const LAMP_Z = 760;
const BARREL = 26;
const RELIEF = 15;
const PLUG = BARREL + RELIEF;
const MIDDLE = POINTS >> 1;
const CAST = POINTS + 4;
const DARKNESS = 0.78;
const FLOATS = 16;
const X = 0;
const Y = 1;
const U = 2;
const V = 3;
const FORM = 4;
const SHADE = 8;
const VEIL = 11;
const KIND = 12;
const SPEC = 13;
const SHADOW = 0;
const CABLE = 1;
const ROD = 2;
const GLOW = 3;
const LED = 4;
const SCREEN = 5;
const BALL = 6;
const SHEEN = 7;
const WAVES: Wave[] = ["sine", "saw", "square", "triangle", "noise"];
const CYCLES = [2, 2.5, 2, 1.25, 2.5];
const TINTS = [0, 2.62, 4.45, 1.4, 3.75, 5.41];
const STEEL: Rgb = [1, 1, 1];
const SOOT: Rgb = [0.012, 0.013, 0.016];
const part = (from: number, to: number, wide: number, narrow: number, shade: Rgb | null = null, ribs = 0): Part => ({ from, to, wide, narrow, shade, ribs });
const NECK = part(BARREL, PLUG, 7.4, 6.2, null, 0.42);
const HANDLE: Part[] = [
	part(1, 5, 12, 12, STEEL),
	part(5.5, 8, 9.8, 11),
	part(8, 22, 11, 11),
	part(22, BARREL, 11, 8.4),
	NECK,
];
const TIP: Part[] = [
	part(-27, -24, 1.2, 4.2, STEEL),
	part(-24, -21, 4.2, 2.9, STEEL),
	part(-21, -19.5, 2.9, 4.2, STEEL),
	part(-19.5, -16, 4.2, 4.2, STEEL),
	part(-16, -14, 4.25, 4.25, SOOT),
	part(-14, 1, 4.2, 4.2, STEEL),
];
const WHOLE = [...TIP, ...HANDLE];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const coded = (value: number) => clamp(value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055, 0, 1);

export const rgbOf = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as Rgb;

function fromLch(l: number, c: number, h: number): Rgb {
	const u = c * Math.cos(h);
	const v = c * Math.sin(h);
	const x = (l + 0.3963377774 * u + 0.2158037573 * v) ** 3;
	const y = (l - 0.1055613458 * u - 0.0638541728 * v) ** 3;
	const z = (l - 0.0894841775 * u - 1.291485548 * v) ** 3;
	const r = 4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z;
	const g = -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z;
	const b = -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z;
	return [clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)];
}

export function shadesOf(hex: string, tint: number, spread: number): Shades {
	const [r, g, b] = rgbOf(hex).map(linear);
	const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	const u = 1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z;
	const v = 0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z;
	const turn = TINTS[tint % TINTS.length];
	const h = Math.atan2(v, u) + (turn > Math.PI ? turn - 2 * Math.PI : turn) * spread;
	const c = Math.hypot(u, v);
	const l = clamp(0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z + (tint > 0 ? 0.07 * Math.cos(h - 1.75) * spread : 0), 0.2, 0.9);
	return {
		body: fromLch(l, c * 1.08, h),
		glow: fromLch(clamp(l + 0.04, 0, 0.88), c * 1.1, h).map(coded) as Rgb,
		trace: fromLch(clamp(l + 0.12, 0, 0.93), c * 0.9, h).map(coded) as Rgb,
	};
}

export const sizeCanvas = (canvas: HTMLCanvasElement, width: number, height: number, dpr: number) => {
	const wide = Math.max(1, Math.round(width * dpr));
	const tall = Math.max(1, Math.round(height * dpr));
	if (canvas.width !== wide) canvas.width = wide;
	if (canvas.height !== tall) canvas.height = tall;
};

export const tailOf = (foot: End, unit: number, into: End) => {
	const reach = PLUG * unit;
	into.x = foot.x + foot.ax * reach;
	into.y = foot.y + foot.ay * reach;
	into.z = foot.z + foot.az * reach;
	into.ax = foot.ax;
	into.ay = foot.ay;
	into.az = foot.az;
	return into;
};

function createSheet() {
	const next = new Float32Array(FLOATS);
	const sheet = {
		next,
		data: new Float32Array(FLOATS * 4096),
		count: 0,
		isNew: true,
		start(kind: number, shade: Rgb, veil: number) {
			next[KIND] = kind;
			next[SHADE] = shade[0];
			next[SHADE + 1] = shade[1];
			next[SHADE + 2] = shade[2];
			next[VEIL] = veil;
			sheet.isNew = true;
		},
		add() {
			if ((sheet.count + 3) * FLOATS > sheet.data.length) {
				const wider = new Float32Array(sheet.data.length * 2);
				wider.set(sheet.data);
				sheet.data = wider;
			}
			const { data } = sheet;
			const at = sheet.count * FLOATS;
			const isJoin = sheet.isNew && at > 0;
			for (let i = 0; i < FLOATS; i++) {
				if (isJoin) {
					data[at + i] = data[at - FLOATS + i];
					data[at + FLOATS + i] = next[i];
				}
				data[at + (isJoin ? 2 * FLOATS : 0) + i] = next[i];
			}
			sheet.count += isJoin ? 3 : 1;
			sheet.isNew = false;
		},
	};
	return sheet;
}

export function createPainter(canvas: HTMLCanvasElement): Painter | null {
	const gl = canvas.getContext("webgl2", { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const program = gl.createProgram();
	for (const [kind, source] of [
		[gl.VERTEX_SHADER, VERTEX],
		[gl.FRAGMENT_SHADER, FRAGMENT],
	] as const) {
		const shader = gl.createShader(kind);
		if (!shader) return null;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}
	gl.linkProgram(program);
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const isCompiled = () => (fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));

	const buffer = gl.createBuffer();
	gl.bindVertexArray(gl.createVertexArray());
	gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
	for (let i = 0; i < 4; i++) {
		gl.enableVertexAttribArray(i);
		gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS * 4, i * 16);
	}

	const sheet = createSheet();
	const { next } = sheet;
	const cast = new Float32Array(CAST * 3);
	const seen = new Float32Array(POINTS * 3);
	const spark = { x: 0, y: 0, z: 0, strength: 0 };
	const size = { width: 1, height: 1, ratio: 1 };
	const places: Record<string, WebGLUniformLocation | null> = {};
	let view: View = { eyeX: 0, eyeY: 0, lampX: 0, lampY: 0, unit: 1, gauge: 1, clock: 0, plate: { x: 0, y: 0, width: 0, height: 0 }, pulse: [1, 1, 1] };
	let phase: "waiting" | "ready" | "failed" = "waiting";
	let room = 0;
	let shadows = 0;

	const facesAway = (foot: End) => foot.az + (foot.ax * (view.eyeX - foot.x) + foot.ay * (view.eyeY - foot.y)) / DEPTH < 0;

	const square = () => {
		const x = next[X];
		const y = next[Y];
		const reach = next[U];
		const edge = next[V];
		for (let corner = 0; corner < 4; corner++) {
			const u = corner % 2 ? 1 : -1;
			const v = corner < 2 ? -1 : 1;
			next[X] = x + u * reach;
			next[Y] = y + v * reach;
			next[U] = u * edge;
			next[V] = v * edge;
			sheet.add();
		}
	};

	const catchSpark = ({ rope: { curve, run }, pulses, phase: turn }: Strand, index: number) => {
		const share = (turn + index / pulses) % 1;
		const goal = share * run[POINTS - 1];
		let i = 1;
		while (i < POINTS - 1 && run[i] < goal) i++;
		const part = (goal - run[i - 1]) / (run[i] - run[i - 1] || 1);
		const k = i * 3;
		spark.x = curve[k - 3] + (curve[k] - curve[k - 3]) * part;
		spark.y = curve[k - 2] + (curve[k + 1] - curve[k - 2]) * part;
		spark.z = curve[k - 1] + (curve[k + 2] - curve[k - 1]) * part;
		spark.strength = clamp(Math.min(share, 1 - share) * 12, 0, 1);
	};

	const rod = (foot: End, { from, to, wide, narrow, shade, ribs }: Part, body: Rgb, isTurned: boolean, veil: number) => {
		const { eyeX, eyeY, unit } = view;
		const low = (isTurned ? to : from) * unit;
		const high = (isTurned ? from : to) * unit;
		const near = DEPTH / (DEPTH - foot.z - foot.az * low);
		const far = DEPTH / (DEPTH - foot.z - foot.az * high);
		const x = eyeX + (foot.x + foot.ax * low - eyeX) * near;
		const y = eyeY + (foot.y + foot.ay * low - eyeY) * near;
		const dx = eyeX + (foot.x + foot.ax * high - eyeX) * far - x;
		const dy = eyeY + (foot.y + foot.ay * high - eyeY) * far - y;
		const grow = ((near + far) / 2) * unit;
		const span = (to - from) * grow;
		const way = Math.sqrt(dx * dx + dy * dy);
		const steep = Math.min(0.9999, way / span);
		const ux = way > 0.001 ? dx / way : 1;
		const uy = way > 0.001 ? dy / way : 0;
		const top = Math.max(wide, narrow) * grow + 1.5;
		const pad = top * Math.sqrt(1 - steep * steep) + 1.5;
		sheet.start(ROD, shade ?? body, veil);
		next[SPEC] = ux * steep;
		next[SPEC + 1] = uy * steep;
		next[SPEC + 2] = ribs;
		next[FORM] = span;
		next[FORM + 1] = (isTurned ? narrow : wide) * grow;
		next[FORM + 2] = (isTurned ? wide : narrow) * grow;
		next[FORM + 3] = shade === STEEL ? 1 : 0;
		for (let corner = 0; corner < 4; corner++) {
			const u = corner < 2 ? -pad : span * steep + pad;
			const v = corner % 2 ? top : -top;
			next[X] = x + ux * u - uy * v;
			next[Y] = y + uy * u + ux * v;
			next[U] = u;
			next[V] = v;
			sheet.add();
		}
	};

	const isStraight = (before: number, at: number, after: number) => {
		const ax = seen[at * 3] - seen[before * 3];
		const ay = seen[at * 3 + 1] - seen[before * 3 + 1];
		const bx = seen[after * 3] - seen[at * 3];
		const by = seen[after * 3 + 1] - seen[at * 3 + 1];
		return ax * bx + ay * by > 0.95 * Math.sqrt((ax * ax + ay * ay) * (bx * bx + by * by));
	};

	const knuckle = ({ rope: { run }, shades, pulses, phase: turn, veil }: Strand, i: number) => {
		const radius = seen[i * 3 + 2];
		sheet.start(BALL, shades.body, veil);
		next[SPEC] = pulses;
		next[SPEC + 1] = turn;
		next[SPEC + 2] = run[POINTS - 1];
		next[FORM] = run[i] / run[POINTS - 1];
		next[X] = seen[i * 3];
		next[Y] = seen[i * 3 + 1];
		next[U] = radius + 1;
		next[V] = 1 + 1 / radius;
		square();
		sheet.start(CABLE, shades.body, veil);
	};

	const rib = ({ rope: { curve, run } }: Strand, i: number, before: number, after: number) => {
		const k = i * 3;
		const p = before * 3;
		const q = after * 3;
		const sx = seen[q] - seen[p];
		const sy = seen[q + 1] - seen[p + 1];
		const flat = Math.sqrt(sx * sx + sy * sy) || 1;
		const bx = -sy / flat;
		const by = sx / flat;
		const isJoint = before === i || after === i;
		const cx = isJoint ? 0 : by * (curve[q + 2] - curve[p + 2]);
		const cy = isJoint ? 0 : -bx * (curve[q + 2] - curve[p + 2]);
		const cz = isJoint ? 1 : bx * (curve[q + 1] - curve[p + 1]) - by * (curve[q] - curve[p]);
		const all = (Math.sqrt(cx * cx + cy * cy + cz * cz) || 1) * (cz < 0 ? -1 : 1);
		const dx = view.lampX - curve[k];
		const dy = view.lampY - curve[k + 1];
		const dz = LAMP_Z - curve[k + 2];
		const far = Math.sqrt(dx * dx + dy * dy + dz * dz);
		const half = Math.sqrt(2 + (2 * dz) / far);
		const beside = (bx * dx + by * dy) / far;
		const ahead = (cx * dx + cy * dy + cz * dz) / (far * all);
		const wide = seen[k + 2] + 1;
		next[FORM] = beside;
		next[FORM + 1] = ahead;
		next[FORM + 2] = beside / half;
		next[FORM + 3] = (ahead + cz / all) / half;
		for (let edge = 1; edge > -2; edge -= 2) {
			next[X] = seen[k] + bx * wide * edge;
			next[Y] = seen[k + 1] + by * wide * edge;
			next[U] = (wide / seen[k + 2]) * edge;
			next[V] = run[i] / run[POINTS - 1];
			sheet.add();
		}
	};

	return {
		canvas,
		state() {
			if (phase !== "waiting" || !isCompiled()) return phase;
			phase = gl.getProgramParameter(program, gl.LINK_STATUS) || gl.isContextLost() ? "ready" : "failed";
			for (const name of ["uSize", "uLamp", "uPlate", "uPulse"]) places[name] = gl.getUniformLocation(program, name);
			return phase;
		},

		resize(width, height, dpr) {
			Object.assign(size, { width, height, ratio: dpr });
			sizeCanvas(canvas, width, height, dpr);
		},

		begin(latest) {
			view = latest;
			shadows = 0;
			sheet.count = 0;
		},

		shadow({ feet, rope, veil }) {
			const { lampX, lampY, unit, gauge } = view;
			const { curve } = rope;
			let total = 0;
			for (let i = 0; i < CAST; i++) {
				const isRope = i > 1 && i < CAST - 2;
				const foot = feet[i > 1 ? 1 : 0];
				const reach = i === 0 || i === CAST - 1 ? 0 : BARREL * unit;
				const k = (i - 2) * 3;
				const x = isRope ? curve[k] : foot.x + foot.ax * reach;
				const y = isRope ? curve[k + 1] : foot.y + foot.ay * reach;
				const z = isRope ? curve[k + 2] : foot.z + foot.az * reach;
				const grow = LAMP_Z / (LAMP_Z - z);
				const c = i * 3;
				cast[c] = lampX + (x - lampX) * grow;
				cast[c + 1] = lampY + (y - lampY) * grow;
				cast[c + 2] = 2 + z * 0.15;
				if (i) total += Math.sqrt((cast[c] - cast[c - 3]) ** 2 + (cast[c + 1] - cast[c - 2]) ** 2);
			}
			let run = 0;
			sheet.start(SHADOW, SOOT, DARKNESS * veil);
			for (let i = 0; i < CAST; i++) {
				const k = i * 3;
				const p = Math.max(0, i - 1) * 3;
				const q = Math.min(CAST - 1, i + 1) * 3;
				const dx = cast[q] - cast[p];
				const dy = cast[q + 1] - cast[p + 1];
				const flat = Math.sqrt(dx * dx + dy * dy) || 1;
				const ux = dx / flat;
				const uy = dy / flat;
				const soft = cast[k + 2];
				const radius = i < 2 || i > CAST - 3 ? 10 * unit : gauge / 2;
				const wide = radius + soft * 2.4;
				const past = i === 0 ? -soft * 2.4 : i === CAST - 1 ? soft * 2.4 : 0;
				if (i) run += Math.sqrt((cast[k] - cast[p]) ** 2 + (cast[k + 1] - cast[p + 1]) ** 2);
				next[FORM] = radius;
				next[FORM + 1] = soft;
				next[FORM + 2] = total;
				for (let edge = 1; edge > -2; edge -= 2) {
					next[X] = cast[k] + ux * past - uy * wide * edge;
					next[Y] = cast[k + 1] + uy * past + ux * wide * edge;
					next[U] = wide * edge;
					next[V] = run + past;
					sheet.add();
				}
			}
			shadows = sheet.count;
		},

		shine() {
			const { x, y, width, height } = view.plate;
			const middle = 0.4 + ((view.eyeX - x) / width - 0.5) * 0.5;
			sheet.start(SHEEN, SOOT, 1);
			for (let corner = 0; corner < 4; corner++) {
				const u = corner < 2 ? 0 : 1;
				const v = corner % 2;
				next[X] = x + u * width;
				next[Y] = y + v * height;
				next[U] = u - middle;
				next[V] = v - 0.5;
				sheet.add();
			}
		},

		light(strand) {
			for (let i = 0; i < strand.pulses; i++) {
				catchSpark(strand, i);
				sheet.start(GLOW, strand.shades.glow, 1);
				next[VEIL] = (0.62 * spark.strength) / (1 + (spark.z / 90) ** 2);
				next[FORM] = 3;
				next[FORM + 1] = 1;
				next[X] = spark.x;
				next[Y] = spark.y;
				next[U] = 26 + view.gauge * 1.6 + spark.z * 0.9;
				next[V] = 1;
				square();
			}
		},

		led(at, shade, level) {
			const radius = 2.4 * Math.max(0.8, view.unit);
			sheet.start(LED, shade, 1);
			next[FORM] = radius;
			next[FORM + 1] = level;
			next[X] = at.x;
			next[Y] = at.y;
			next[U] = next[V] = radius * 6;
			square();
		},

		screen({ x, y, width, height }, { wave, level, shade }) {
			const kind = WAVES.indexOf(wave);
			const inset = Math.max(3, height * 0.14);
			const wide = width - inset * 2;
			const tall = height / 2 - 1;
			sheet.start(SCREEN, shade, 1);
			next[VEIL] = 0.25 + 0.75 * Math.min(1, level);
			next[SPEC] = view.clock % 1000;
			next[SPEC + 1] = CYCLES[kind];
			next[SPEC + 2] = 1 / size.ratio;
			next[FORM] = wide;
			next[FORM + 1] = height;
			next[FORM + 2] = (height / 2 - inset) * 0.86 * level;
			next[FORM + 3] = kind;
			for (let corner = 0; corner < 4; corner++) {
				const u = corner < 2 ? 0 : wide;
				const v = corner % 2 ? tall : -tall;
				next[X] = x + inset + u;
				next[Y] = y + height / 2 + v;
				next[U] = u;
				next[V] = v;
				sheet.add();
			}
		},

		plug({ feet, shades, veil }, way, isOut) {
			const foot = feet[way];
			const parts = isOut ? WHOLE : HANDLE;
			const isTurned = facesAway(foot);
			NECK.narrow = clamp(view.gauge / 2 / view.unit + 0.9, 3, 8);
			NECK.wide = NECK.narrow + 1.2;
			for (let i = 0; i < parts.length; i++) rod(foot, parts[isTurned ? parts.length - 1 - i : i], shades.body, isTurned, veil);
		},

		cable(strand) {
			const { rope, shades, pulses, veil } = strand;
			const { eyeX, eyeY, gauge } = view;
			const { curve } = rope;
			for (let k = 0; k < POINTS * 3; k += 3) {
				const grow = DEPTH / (DEPTH - curve[k + 2]);
				seen[k] = eyeX + (curve[k] - eyeX) * grow;
				seen[k + 1] = eyeY + (curve[k + 1] - eyeY) * grow;
				seen[k + 2] = Math.max(0.35, (gauge / 2) * grow);
			}
			for (let way = 1; way > -2; way -= 2) {
				let i = way > 0 ? 0 : POINTS - 1;
				knuckle(strand, i);
				rib(strand, i, i, i + way);
				for (i += way; i !== MIDDLE; i += way) {
					if (isStraight(i - way, i, i + way)) rib(strand, i, i - way, i + way);
					else {
						rib(strand, i, i - way, i);
						knuckle(strand, i);
						rib(strand, i, i, i + way);
					}
				}
				rib(strand, i, i - way, i + way);
			}
			for (let i = 0; i < pulses; i++) {
				catchSpark(strand, i);
				const grow = DEPTH / (DEPTH - spark.z);
				sheet.start(GLOW, shades.glow, 1);
				next[VEIL] = 0.5 * spark.strength * veil;
				next[FORM] = 3.4;
				next[FORM + 1] = 0;
				next[X] = eyeX + (spark.x - eyeX) * grow;
				next[Y] = eyeY + (spark.y - eyeY) * grow;
				next[U] = 12 + gauge * 3.2;
				next[V] = 1;
				square();
			}
		},

		end() {
			const { plate, lampX, lampY, pulse } = view;
			const { count, data } = sheet;
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.useProgram(program);
			gl.uniform2f(places.uSize, size.width, size.height);
			gl.uniform3f(places.uLamp, lampX, lampY, LAMP_Z);
			gl.uniform4f(places.uPlate, plate.x + plate.width / 2, plate.y + plate.height / 2, plate.width / 2, plate.height / 2);
			gl.uniform3f(places.uPulse, linear(pulse[0]), linear(pulse[1]), linear(pulse[2]));
			if (count > room) {
				room = count * 2;
				gl.bufferData(gl.ARRAY_BUFFER, room * FLOATS * 4, gl.DYNAMIC_DRAW);
			}
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, count * FLOATS);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.blendEquation(gl.MAX);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, shadows);
			gl.blendEquation(gl.FUNC_ADD);
			gl.drawArrays(gl.TRIANGLE_STRIP, shadows, count - shadows);
		},

		close() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

export function createPlainPainter(canvas: HTMLCanvasElement): Painter | null {
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	const css = (shade: Rgb) => `rgb(${shade.map((light) => Math.round(coded(light) * 255)).join(" ")})`;
	const skip = () => {};
	let gauge = 1;
	return {
		canvas,
		state: () => "ready",
		resize(width, height, dpr) {
			sizeCanvas(canvas, width, height, dpr);
			ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
			ctx.lineCap = "round";
			ctx.lineJoin = "round";
		},
		begin(view) {
			gauge = view.gauge;
			ctx.clearRect(0, 0, canvas.width, canvas.height);
		},
		shadow: skip,
		shine: skip,
		light: skip,
		led: skip,
		screen: skip,
		plug({ feet, shades, veil }, way) {
			ctx.globalAlpha = clamp(veil, 0, 1);
			ctx.fillStyle = css(shades.body);
			ctx.beginPath();
			ctx.arc(feet[way].x, feet[way].y, 11, 0, 2 * Math.PI);
			ctx.fill();
		},
		cable({ rope: { curve }, shades, veil }) {
			ctx.globalAlpha = clamp(veil, 0, 1);
			ctx.beginPath();
			for (let k = 0; k < curve.length; k += 3) ctx.lineTo(curve[k], curve[k + 1]);
			ctx.lineWidth = gauge;
			ctx.strokeStyle = css(shades.body);
			ctx.stroke();
		},
		end: skip,
		close: skip,
	};
}
