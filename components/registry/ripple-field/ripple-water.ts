import type { Floor } from "./ripple-floor";
import { COVER, FIELD, LIGHT, LIGHT_VERTEX, POOL, POOL_VERTEX, PUSH, PUSH_VERTEX, SOFTEN, STEP } from "./ripple-shaders";

export type Rgb = [number, number, number];
export type RippleQuality = "low" | "medium" | "high";

export interface Ring {
	x: number;
	y: number;
	turn: number;
	size: number;
	tube: number;
}

export interface Look {
	water: Rgb;
	deep: Rgb;
	ring: Rgb;
	refraction: number;
	specular: number;
	gloss: number;
	caustics: number;
	grain: number;
}

export interface Pool {
	canvas: HTMLCanvasElement;
	pushes: Float32Array;
	state: () => "waiting" | "ready" | "failed";
	resize: (width: number, height: number, dpr: number, quality: RippleQuality) => void;
	lay: (floor: Floor) => void;
	step: (count: number, speed: number, keep: number) => void;
	paint: (time: number, share: number, swell: number, ring: Ring | null, look: Look, seed: number) => void;
	close: () => void;
}

export const TICK = 1 / 60;
export const MOST_PUSHES = 24;
const MOST_PIXELS = 5_200_000;
const BLOCK = 32;
const ROWS: Record<RippleQuality, number> = { low: 224, medium: 320, high: 448 };
const LIGHTS: Record<RippleQuality, number> = { low: 900, medium: 1280, high: 1700 };
const LEAST_CELL = 1.4;
const PULL = 150;
const SWELL: [long: number, tall: number, way: number][] = [
	[214, 1.5, 0.35],
	[163, 1.1, 2.9],
	[138, 0.86, 1.62],
	[112, 0.62, 4.4],
	[97, 0.5, 5.55],
	[83, 0.4, 3.52],
	[71, 0.3, 0.98],
	[60, 0.22, 2.26],
	[51, 0.17, 5.02],
	[43, 0.12, 4.02],
];
const FIRST_WAVE = 9 * 4;
const LAW = 19 * 4;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export const unitFor = (width: number, height: number) => clamp(Math.sqrt(Math.min(width, height) / 760), 0.62, 1.3);
export const tileFor = (width: number, height: number) => 15 * unitFor(width, height) * clamp(Math.min(width, height) / 560, 0.72, 1);

export function openPool(canvas: HTMLCanvasElement): Pool | null {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const make = (vertex: string, fragment: string) => {
		const program = gl.createProgram();
		for (const [kind, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
			const shader = gl.createShader(kind);
			if (!shader) continue;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		return { program, all: null as WebGLUniformLocation | null };
	};
	const wave = make(COVER, STEP);
	const push = make(PUSH_VERTEX, PUSH);
	const shape = make(COVER, FIELD);
	const beam = make(LIGHT_VERTEX, LIGHT);
	const soften = make(COVER, SOFTEN);
	const show = make(POOL_VERTEX, POOL);
	const kits = [wave, push, shape, beam, soften, show];
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const isLinked = () => (fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || kits.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)));

	const sheet = (filter: number, wrap: number) => {
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		return texture;
	};
	const film = () => ({ texture: sheet(gl.LINEAR, gl.CLAMP_TO_EDGE), frame: gl.createFramebuffer() });
	const water = [film(), film()];
	const slope = film();
	const focus = film();
	const light = film();
	const glow = film();
	const tiles = sheet(gl.NEAREST, gl.REPEAT);
	const mesh = new Uint16Array(BLOCK * BLOCK * 6);
	for (let i = 0; i < BLOCK * BLOCK; i++) {
		const at = i + Math.floor(i / BLOCK);
		mesh.set([at, at + 1, at + BLOCK + 1, at + 1, at + BLOCK + 2, at + BLOCK + 1], i * 6);
	}
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh, gl.STATIC_DRAW);

	const cut = ({ texture, frame }: ReturnType<typeof film>, inner: number, format: number, wide: number, high: number) => {
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, inner, wide, high, 0, format, gl.HALF_FLOAT, null);
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
	};

	const pour = (cols: number, rows: number, spanX: number, spanY: number) => {
		const old = water[on];
		const fresh = water[1 - on];
		cut(fresh, gl.RG16F, gl.RG, cols, rows);
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		if (size.cols > 0) {
			const edge = (count: number, span: number, least: number) => Math.round((count * (1 - Math.min(span, least) / span)) / 2);
			const [fromX, fromY] = [edge(size.cols, size.spanX, spanX), edge(size.rows, size.spanY, spanY)];
			const [toX, toY] = [edge(cols, spanX, size.spanX), edge(rows, spanY, size.spanY)];
			gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.frame);
			gl.blitFramebuffer(fromX, fromY, size.cols - fromX, size.rows - fromY, toX, toY, cols - toX, rows - toY, gl.COLOR_BUFFER_BIT, gl.LINEAR);
		}
		cut(old, gl.RG16F, gl.RG, cols, rows);
		on = 1 - on;
	};

	const pushes = new Float32Array(MOST_PUSHES * 4);
	const all = new Float32Array(24 * 4);
	const size = { wide: 1, high: 1, spanX: 1, spanY: 1, cols: 0, rows: 0, lightX: 0, lightY: 0 };
	let phase: "waiting" | "ready" | "failed" = "waiting";
	let on = 0;

	const load = ({ program, all: at }: (typeof kits)[number]) => {
		gl.useProgram(program);
		if (at) gl.uniform4fv(at, all);
	};
	const bind = (unit: number, texture: WebGLTexture) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, texture);
	};
	const aim = (frame: WebGLFramebuffer | null, wide: number, high: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.viewport(0, 0, wide, high);
	};
	const cover = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
	const mix = () => {
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
	};

	let uPush: WebGLUniformLocation | null = null;
	return {
		canvas,
		pushes,

		state() {
			if (phase !== "waiting" || !isLinked()) return phase;
			phase = "ready";
			for (const kit of kits) {
				const { program } = kit;
				if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
					if (gl.isContextLost()) return "waiting";
					console.warn(`RippleField: ${gl.getProgramInfoLog(program) ?? "a program did not link"}`, ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
					phase = "failed";
					return phase;
				}
				gl.useProgram(program);
				kit.all = gl.getUniformLocation(program, "uAll");
				for (const [unit, name] of ["uWater", "uSlope", "uFocus", "uLight", "uTiles"].entries()) gl.uniform1i(gl.getUniformLocation(program, name), unit);
			}
			uPush = gl.getUniformLocation(push.program, "uPush");
			return phase;
		},

		resize(width, height, dpr, quality) {
			const ratio = Math.min(dpr, Math.sqrt(MOST_PIXELS / Math.max(1, width * height)));
			const wide = Math.max(1, Math.round(width * ratio));
			const high = Math.max(1, Math.round(height * ratio));
			const unit = unitFor(width, height);
			const spanX = width + 96 * unit;
			const spanY = height + 96 * unit;
			const cell = Math.max(Math.min(spanX, spanY) / ROWS[quality], LEAST_CELL);
			const beam = Math.max(Math.max(spanX, spanY) / LIGHTS[quality], 0.8) * 2;
			const net = Math.max(Math.min(spanX, spanY) / 360, 2) * BLOCK;
			const cols = Math.round(spanX / cell);
			const rows = Math.round(spanY / cell);
			const lightX = Math.round(spanX / beam);
			const lightY = Math.round(spanY / beam);
			all.set([width, height, spanX, spanY, wide / width, tileFor(width, height), unit, 128 * unit]);
			all.set([54 * unit, -65 * unit, Math.max(1, Math.round(spanX / net)), Math.max(1, Math.round(spanY / net))], 12);
			if (cols !== size.cols || rows !== size.rows) {
				pour(cols, rows, spanX, spanY);
				cut(slope, gl.RG16F, gl.RG, cols, rows);
				cut(focus, gl.R16F, gl.RED, cols, rows);
				gl.bindFramebuffer(gl.FRAMEBUFFER, slope.frame);
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, focus.texture, 0);
				gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
			}
			if (lightX !== size.lightX || lightY !== size.lightY) {
				cut(light, gl.R16F, gl.RED, lightX * 2, lightY * 2);
				cut(glow, gl.R16F, gl.RED, lightX, lightY);
			}
			Object.assign(size, { wide, high, spanX, spanY, cols, rows, lightX, lightY });
		},

		lay(floor) {
			bind(4, tiles);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, floor.cols, floor.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, floor.tiles);
		},

		step(count, speed, keep) {
			const cells = (speed * TICK * size.cols) / size.spanX;
			const parts = Math.max(1, Math.ceil(cells / 0.68));
			all[LAW] = (cells / parts) ** 2;
			all[LAW + 1] = keep ** (1 / parts);
			all[LAW + 2] = 0.02;
			if (count > 0) {
				aim(water[on].frame, size.cols, size.rows);
				mix();
				load(push);
				gl.uniform4fv(uPush, pushes);
				gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
			}
			gl.disable(gl.BLEND);
			load(wave);
			for (let i = 0; i < parts; i++) {
				bind(0, water[on].texture);
				on = 1 - on;
				aim(water[on].frame, size.cols, size.rows);
				cover();
			}
		},

		paint(time, share, swell, ring, look, seed) {
			const unit = all[6];
			all[8] = ring ? ring.x : 0;
			all[9] = ring ? ring.y : 0;
			all[10] = ring ? ring.size : 0;
			all[11] = ring ? ring.tube : 0;
			all[16] = share;
			all[17] = ring ? ring.turn : 0;
			all[18] = (time * 0.21) % (2 * Math.PI);
			all[19] = (time * 0.17 + 2) % (2 * Math.PI);
			all.set(look.deep, 20);
			all[23] = look.grain;
			all.set(look.water, 24);
			all[27] = seed;
			all.set(look.ring, 28);
			all[31] = look.refraction * 46 * unit;
			all[32] = look.specular;
			all[33] = look.gloss * 30;
			all[34] = look.caustics / 1.5;
			for (let i = 0; i < SWELL.length; i++) {
				const wave = SWELL[i];
				const bend = (2 * Math.PI) / (wave[0] * unit);
				const at = FIRST_WAVE + i * 4;
				all[at] = Math.cos(wave[2]) * bend;
				all[at + 1] = Math.sin(wave[2]) * bend;
				all[at + 2] = (i * 2.399 - time * Math.sqrt((PULL * 2 * Math.PI) / wave[0])) % (2 * Math.PI);
				all[at + 3] = wave[1] * unit * swell;
			}
			gl.disable(gl.BLEND);
			bind(0, water[on].texture);
			aim(slope.frame, size.cols, size.rows);
			load(shape);
			cover();

			bind(1, slope.texture);
			bind(2, focus.texture);
			aim(light.frame, size.lightX * 2, size.lightY * 2);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT);
			mix();
			load(beam);
			gl.drawElementsInstanced(gl.TRIANGLES, mesh.length, gl.UNSIGNED_SHORT, 0, all[14] * all[15]);
			gl.disable(gl.BLEND);

			bind(3, light.texture);
			aim(glow.frame, size.lightX, size.lightY);
			load(soften);
			cover();

			bind(3, glow.texture);
			bind(4, tiles);
			if (canvas.width !== size.wide) canvas.width = size.wide;
			if (canvas.height !== size.high) canvas.height = size.high;
			aim(null, size.wide, size.high);
			load(show);
			cover();
		},

		close() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
