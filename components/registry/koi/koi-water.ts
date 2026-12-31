import type { Metrics } from "@/hooks/use-animation-loop";
import type { Rgb } from "./koi-colors";
import { MOST_FISH, NET_CELLS, PELLETS, RINGS, SHADERS, STONES, type ProgramName, type Sheet } from "./koi-shaders";

const SURFACE = 256;
const NET = 1024;
const FLOOR = { size: 1024, strips: 8 };
const COAT = { width: 768, height: 192, atOnce: 2 };
const UNITS = { uSurface: 0, uSwell: 1, uNet: 2, uFloor: 3, uShadow: 4, uCoat: 5 };
const RAW_NET = 6;
const HALF_SHADOW = 7;
const FISH_PARTS = [
	{ part: 1, side: 1, along: 8, across: 8 },
	{ part: 1, side: -1, along: 8, across: 8 },
	{ part: 2, side: 1, along: 5, across: 4 },
	{ part: 2, side: -1, along: 5, across: 4 },
	{ part: 3, side: 0, along: 12, across: 6 },
	{ part: 5, side: 1, along: 4, across: 1 },
	{ part: 5, side: -1, along: 4, across: 1 },
	{ part: 0, side: 0, along: 48, across: 10 },
	{ part: 4, side: 0, along: 20, across: 3 },
	{ part: 6, side: 0, along: 2, across: 2 },
];
const PIXELS = { most: 3_700_000, fewer: 2_400_000, share: 0.45, growth: 1.5 };
const PACE = { starts: 2000, changes: 300, frames: 50, round: 1200, slow: 20, good: 13, slowest: 60, gain: 0.35, tries: 4 };
const UNJUDGED = { from: 0, frames: 0, slow: 0, enough: 0, pixels: 0, tries: 0, isProven: false, isOver: false };

export interface Coat {
	patches: Rgb;
	seed: number;
}

function buildFish() {
	const corners: number[] = [];
	for (const { part, side, along, across } of FISH_PARTS) {
		const point = (a: number, b: number) => corners.push(part === 0 ? (a / along) ** 1.8 : a / along, (b / across) * 2 - 1, part, side);
		for (let a = 0; a < along; a++)
			for (let b = 0; b < across; b++) {
				point(a, b);
				point(a + 1, b);
				point(a + 1, b + 1);
				point(a, b);
				point(a + 1, b + 1);
				point(a, b + 1);
			}
	}
	return new Float32Array(corners);
}

export function createTempo() {
	const box = { shown: 0, pixels: 0 };
	const trial = { ...UNJUDGED };
	let most = PIXELS.most;

	const measureFrom = (from: number) => {
		trial.from = from;
		trial.frames = 0;
	};
	const allow = (pixels: number, now: number) => {
		most = pixels;
		measureFrom(now + PACE.changes);
		return true;
	};

	return {
		fit(shown: number, dpr: number) {
			box.pixels = shown * dpr * dpr;
			box.shown = Math.min(shown, box.pixels);
			if (trial.pixels > 0 && box.pixels > trial.pixels * PIXELS.growth) {
				Object.assign(trial, UNJUDGED);
				most = PIXELS.most;
			}
			return Math.min(1, Math.sqrt(most / box.pixels));
		},
		wantsNewSize(now: number, isMoving: boolean) {
			if (trial.isOver) return false;
			if (trial.from === 0) measureFrom(now + PACE.starts);
			const passed = now - trial.from;
			if (passed < 0) return false;
			if (!isMoving) measureFrom(now);
			if (!isMoving || (++trial.frames < PACE.frames && passed < PACE.round)) return false;
			const frame = passed / trial.frames;
			measureFrom(now);
			if (trial.enough > 0) {
				const helps = frame < trial.enough || frame > PACE.slowest;
				trial.isOver = trial.isProven || !helps || ++trial.tries === PACE.tries;
				if (trial.isOver && helps) return false;
				trial.isProven = helps;
				trial.slow = trial.enough = 0;
				return allow(PIXELS.most, now);
			}
			const before = Math.min(trial.slow, frame);
			trial.slow = frame > PACE.slow ? frame : 0;
			trial.isProven &&= trial.slow > 0;
			if (before <= PACE.slow) return false;
			const drawn = Math.min(most, box.pixels);
			const fewer = Math.min(PIXELS.fewer, Math.max(box.shown * PIXELS.share, (drawn * PACE.good) / before));
			trial.enough = Math.max(PACE.slow, before * (1 - PACE.gain * (1 - fewer / drawn)));
			trial.pixels = box.pixels;
			return allow(fewer, now);
		},
	};
}

export function createWater(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	if (!gl.getExtension("EXT_color_buffer_float") && !gl.getExtension("EXT_color_buffer_half_float")) {
		gl.getExtension("WEBGL_lose_context")?.loseContext();
		return null;
	}
	const parallel = gl.getExtension("KHR_parallel_shader_compile");

	const names = Object.keys(SHADERS) as ProgramName[];
	const programs = {} as Record<ProgramName, WebGLProgram>;
	for (const name of names) {
		const program = gl.createProgram();
		SHADERS[name].forEach((source, i) => {
			const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER) as WebGLShader;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
		});
		gl.linkProgram(program);
		programs[name] = program;
	}

	const empty = gl.createVertexArray();
	const body = { shape: gl.createVertexArray(), count: 0 };
	const block = gl.createBuffer();
	const size = { wide: 0, high: 0, quarterWide: 0, quarterHigh: 0, thirdWide: 0, thirdHigh: 0 };
	let fence: WebGLSync | null = null;
	let isLinked = false;
	let painted: Coat | null = null;
	let shaded: Metrics | null = null;
	let step = 0;

	const hang = (unit: number, target: number, wrap: number, smaller: number) => {
		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(target, texture);
		gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, smaller);
		gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
		return texture;
	};
	const flat = (unit: number, wrap: number, smaller: number = gl.LINEAR) => {
		const frame = gl.createFramebuffer();
		const texture = hang(unit, gl.TEXTURE_2D, wrap, smaller);
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		return frame;
	};
	const surfaceFrame = flat(UNITS.uSurface, gl.REPEAT);
	const swellFrame = flat(UNITS.uSwell, gl.CLAMP_TO_EDGE);
	const netFrame = flat(UNITS.uNet, gl.REPEAT);
	const rawNetFrame = flat(RAW_NET, gl.REPEAT);
	const floorFrame = flat(UNITS.uFloor, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR);
	const shadowFrame = flat(UNITS.uShadow, gl.CLAMP_TO_EDGE);
	const halfShadowFrame = flat(HALF_SHADOW, gl.CLAMP_TO_EDGE);
	const coats = hang(UNITS.uCoat, gl.TEXTURE_2D_ARRAY, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR);
	const coatFrame = gl.createFramebuffer();

	const drawInto = (frame: WebGLFramebuffer | null, wide: number, high: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.viewport(0, 0, wide, high);
	};
	const fill = (name: ProgramName) => {
		gl.useProgram(programs[name]);
		gl.bindVertexArray(empty);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
	const place = (name: ProgramName, uniform: string) => gl.getUniformLocation(programs[name], uniform);

	const makeRoom = () => {
		gl.activeTexture(gl.TEXTURE0 + UNITS.uSurface);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA16F, SURFACE, SURFACE);
		for (const unit of [UNITS.uNet, RAW_NET]) {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R16F, NET, NET);
		}
		gl.activeTexture(gl.TEXTURE0 + UNITS.uFloor);
		gl.texStorage2D(gl.TEXTURE_2D, Math.log2(FLOOR.size) + 1, gl.RGBA8, FLOOR.size, FLOOR.size);
		gl.activeTexture(gl.TEXTURE0 + UNITS.uCoat);
		gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 6, gl.RGBA8, COAT.width, COAT.height, MOST_FISH);
	};
	const shapeFish = () => {
		const corners = buildFish();
		body.count = corners.length / 4;
		gl.bindVertexArray(body.shape);
		gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
		gl.enableVertexAttribArray(0);
		gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
		gl.bindVertexArray(null);
	};
	const layFloor = (strip: number) => {
		const high = Math.ceil(FLOOR.size / FLOOR.strips);
		drawInto(floorFrame, FLOOR.size, FLOOR.size);
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(0, strip * high, FLOOR.size, high);
		gl.colorMask(true, true, true, false);
		fill("stoneBake");
		gl.colorMask(false, false, false, true);
		fill("leafBake");
		gl.colorMask(true, true, true, true);
		gl.disable(gl.SCISSOR_TEST);
		if (strip < FLOOR.strips - 1) return;
		gl.activeTexture(gl.TEXTURE0 + UNITS.uFloor);
		gl.generateMipmap(gl.TEXTURE_2D);
	};
	const paintCoats = (coat: Coat, from: number, to: number) => {
		if (from === 0) painted = coat;
		drawInto(coatFrame, COAT.width, COAT.height);
		gl.useProgram(programs.coatBake);
		gl.uniform3fv(place("coatBake", "uPatches"), coat.patches);
		gl.uniform1f(place("coatBake", "uSeed"), coat.seed);
		for (let row = from; row < Math.min(to, MOST_FISH); row++) {
			gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, coats, 0, row);
			gl.uniform1f(place("coatBake", "uRow"), row);
			fill("coatBake");
		}
		if (to < MOST_FISH) return;
		gl.activeTexture(gl.TEXTURE0 + UNITS.uCoat);
		gl.generateMipmap(gl.TEXTURE_2D_ARRAY);
	};

	const fit = ({ bufferWidth, bufferHeight, dpr }: Metrics) => {
		if (size.wide === bufferWidth && size.high === bufferHeight) return;
		size.wide = canvas.width = bufferWidth;
		size.high = canvas.height = bufferHeight;
		size.quarterWide = Math.ceil(bufferWidth / 4);
		size.quarterHigh = Math.ceil(bufferHeight / 4);
		size.thirdWide = Math.ceil(bufferWidth / dpr / 3);
		size.thirdHigh = Math.ceil(bufferHeight / dpr / 3);
		gl.activeTexture(gl.TEXTURE0 + UNITS.uSwell);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, size.quarterWide, size.quarterHigh, 0, gl.RGBA, gl.HALF_FLOAT, null);
		for (const unit of [UNITS.uShadow, HALF_SHADOW]) {
			gl.activeTexture(gl.TEXTURE0 + unit);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, size.thirdWide, size.thirdHigh, 0, gl.RED, gl.UNSIGNED_BYTE, null);
		}
	};

	const castNet = () => {
		drawInto(surfaceFrame, SURFACE, SURFACE);
		fill("surface");
		drawInto(rawNetFrame, NET, NET);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.useProgram(programs.net);
		gl.bindVertexArray(empty);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 2 * NET_CELLS + 2, NET_CELLS);
		gl.disable(gl.BLEND);
		drawInto(netFrame, NET, NET);
		fill("soften");
	};
	const castShade = (box: Metrics) => {
		drawInto(swellFrame, size.quarterWide, size.quarterHigh);
		gl.colorMask(false, false, false, true);
		fill("shade");
		gl.colorMask(true, true, true, true);
		shaded = box;
	};
	const spreadRings = () => {
		drawInto(swellFrame, size.quarterWide, size.quarterHigh);
		gl.colorMask(true, true, true, false);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.useProgram(programs.ring);
		gl.bindVertexArray(empty);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, RINGS);
		gl.disable(gl.BLEND);
		gl.colorMask(true, true, true, true);
	};
	const blur = (sharp: number, frame: WebGLFramebuffer, x: number, y: number) => {
		drawInto(frame, size.thirdWide, size.thirdHigh);
		gl.useProgram(programs.blur);
		gl.uniform1i(blurPlaces.uSharp, sharp);
		gl.uniform2f(blurPlaces.uStep, x, y);
		fill("blur");
	};
	const blurPlaces = { uSharp: null as WebGLUniformLocation | null, uStep: null as WebGLUniformLocation | null };
	const castShadows = (count: number) => {
		drawInto(shadowFrame, size.thirdWide, size.thirdHigh);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendEquation(gl.MAX);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.useProgram(programs.shadow);
		gl.bindVertexArray(body.shape);
		gl.drawArraysInstanced(gl.TRIANGLES, 0, body.count, count);
		gl.blendEquation(gl.FUNC_ADD);
		gl.disable(gl.BLEND);
		blur(UNITS.uShadow, halfShadowFrame, 1.3 / size.thirdWide, 0);
		blur(HALF_SHADOW, shadowFrame, 0, 1.3 / size.thirdHigh);
	};
	const drawPond = () => {
		drawInto(null, size.wide, size.high);
		fill("pond");
	};
	const drawFish = (count: number) => {
		drawInto(null, size.wide, size.high);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.useProgram(programs.fish);
		gl.bindVertexArray(body.shape);
		gl.drawArraysInstanced(gl.TRIANGLES, 0, body.count, count);
		gl.useProgram(programs.pellet);
		gl.bindVertexArray(empty);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PELLETS);
		gl.disable(gl.BLEND);
	};

	const link = () => {
		for (const name of names) {
			const program = programs[name];
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
				if (gl.isContextLost()) return true;
				console.warn(name, gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
				return false;
			}
			const pond = gl.getUniformBlockIndex(program, "Pond");
			if (pond !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, pond, 0);
			gl.useProgram(program);
			for (const [uniform, unit] of Object.entries(UNITS)) gl.uniform1i(place(name, uniform), unit);
		}
		gl.useProgram(programs.stoneBake);
		gl.uniform1i(place("stoneBake", "uStones"), STONES.length);
		gl.useProgram(programs.soften);
		gl.uniform1i(place("soften", "uSharp"), RAW_NET);
		blurPlaces.uSharp = place("blur", "uSharp");
		blurPlaces.uStep = place("blur", "uStep");
		isLinked = true;
		return true;
	};

	const post = (sheet: Sheet) => {
		sheet.view[2] = sheet.view[1] / size.high;
		gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, block);
		gl.bufferData(gl.UNIFORM_BUFFER, sheet.block, gl.DYNAMIC_DRAW);
	};

	const chores: ((sheet: Sheet, count: number, coat: Coat, box: Metrics) => void)[] = [
		makeRoom,
		shapeFish,
		...Array.from({ length: FLOOR.strips }, (_, strip) => () => layFloor(strip)),
		...Array.from({ length: Math.ceil(MOST_FISH / COAT.atOnce) }, (_, i) => (_: Sheet, __: number, coat: Coat) => paintCoats(coat, i * COAT.atOnce, (i + 1) * COAT.atOnce)),
		castNet,
		(_, __, ___, box) => castShade(box),
		spreadRings,
		(_, count) => castShadows(count),
		drawPond,
		(_, count) => drawFish(count),
	];

	const watchDriver = () => {
		fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
	};
	if (!parallel) watchDriver();
	const isBusy = () => {
		if (!isLinked && parallel) return names.some((name) => !gl.getProgramParameter(programs[name], parallel.COMPLETION_STATUS_KHR));
		if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
		gl.deleteSync(fence);
		fence = null;
		return false;
	};

	return {
		gl,
		prepare(sheet: Sheet, count: number, coat: Coat, box: Metrics) {
			if (step === chores.length) return "ready" as const;
			if (gl.isContextLost() || isBusy()) return "compiling" as const;
			if (!isLinked) return link() ? ("compiling" as const) : ("failed" as const);
			fit(box);
			post(sheet);
			chores[step](sheet, count, coat, box);
			step++;
			if (parallel) watchDriver();
			return step === chores.length ? ("ready" as const) : ("compiling" as const);
		},
		draw(sheet: Sheet, count: number, coat: Coat, box: Metrics) {
			fit(box);
			post(sheet);
			if (coat !== painted) paintCoats(coat, 0, MOST_FISH);
			if (box !== shaded) castShade(box);
			castNet();
			spreadRings();
			castShadows(count);
			drawPond();
			drawFish(count);
		},
		dispose() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

export type Water = NonNullable<ReturnType<typeof createWater>>;
