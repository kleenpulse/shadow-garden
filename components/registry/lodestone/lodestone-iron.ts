import { BAR_LENGTH, createDice, thinnestAt, type Filings, type Sheet } from "./lodestone-filings";
import { KNOCKS, MEMORY_WIDTH, PAPER_FRAGMENT, RIBBON, SCREEN_VERTEX, STEP_FRAGMENT, STEP_VERTEX, STRAND_FRAGMENT, STRAND_VERTEX } from "./lodestone-shaders";

export type Rgb = [number, number, number];
export type Look = { paper: Rgb; iron: Rgb; glint: Rgb };
export type Magnet = { x: number; y: number; angle: number; depth: number; strength: number };
export type View = { near: number; close: number; pour: number; budget: number };
export type Forces = { friction: number; heal: number; slide: number; share: number; radius: number; size: number; front: number; way: number; shake: number };

type Places = Record<string, WebGLUniformLocation | null>;
type Program = { handle: WebGLProgram; at: Places };

const MOST_PIXELS = 3e6;
const FEWEST = 0.45;
const FLOAT = 4;
const STATE_PARTS = 3;
const STATE_BYTES = STATE_PARTS * 4 * FLOAT;
const RESTART = 0xffff;
const SUN = [0.62, 0.78] as const;
const PAPER_SIDE = 256;
const FIBERS = 2600;
const SLIVERS = 16;
const SLIVER_TEXELS = 16;
const CUTS = 64;

function paintPaper() {
	const dice = createDice(5);
	const pixels = new Uint8ClampedArray(PAPER_SIDE * PAPER_SIDE);
	const inside = PAPER_SIDE - 1;
	for (let i = 0; i < pixels.length; i++) pixels[i] = 116 + 24 * dice();
	for (let fiber = 0; fiber < FIBERS; fiber++) {
		const tone = 70 * (dice() - 0.5);
		const long = 8 + 22 * dice();
		const angle = 2 * Math.PI * dice();
		const bend = 0.12 * (dice() - 0.5);
		let x = PAPER_SIDE * dice();
		let y = PAPER_SIDE * dice();
		let right = Math.cos(angle);
		let down = Math.sin(angle);
		for (let step = 0; step < long; step++) {
			const share = step / long;
			pixels[(y & inside) * PAPER_SIDE + (x & inside)] += tone * 4 * share * (1 - share);
			x += right;
			y += down;
			right -= bend * down;
			down += bend * right;
		}
	}
	return new Uint8Array(pixels.buffer);
}

function paintSlivers() {
	const dice = createDice(77);
	const width = SLIVERS * SLIVER_TEXELS;
	const pixels = new Uint8Array(width * CUTS * 4);
	for (let row = 0; row < CUTS; row++) {
		const packed = row / CUTS;
		for (let sliver = 0; sliver < SLIVERS; sliver++) {
			const wide = 0.3 + 0.7 * dice() ** (1.7 - 1.3 * packed);
			const shift = dice();
			const tilt = 0.9 * (dice() - 0.5);
			const peak = 0.25 + 0.5 * dice();
			const facet = dice();
			for (let texel = 0; texel < SLIVER_TEXELS; texel++) {
				const along = (texel + 0.5) / SLIVER_TEXELS;
				const taper = along < peak ? along / peak : (1 - along) / (1 - peak);
				const place = (row * width + sliver * SLIVER_TEXELS + texel) * 4;
				pixels[place] = 255 * wide * (0.12 + 0.6 * packed + (0.88 - 0.6 * packed) * taper ** 0.55);
				pixels[place + 1] = 255 * Math.min(1, Math.max(0, shift + tilt * (along - 0.5)));
				pixels[place + 2] = 255 * facet;
				pixels[place + 3] = 255;
			}
		}
	}
	return pixels;
}

function buildProgram(gl: WebGL2RenderingContext, vertex: string, fragment: string, outputs?: string[]): Program {
	const handle = gl.createProgram();
	for (const [kind, source] of [
		[gl.VERTEX_SHADER, vertex],
		[gl.FRAGMENT_SHADER, fragment],
	] as const) {
		const shader = gl.createShader(kind);
		if (!shader) continue;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(handle, shader);
		gl.deleteShader(shader);
	}
	if (outputs) gl.transformFeedbackVaryings(handle, outputs, gl.INTERLEAVED_ATTRIBS);
	gl.linkProgram(handle);
	return { handle, at: {} };
}

function findPlaces(gl: WebGL2RenderingContext, { handle, at }: Program) {
	const total = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
	for (let i = 0; i < total; i++) {
		const name = gl.getActiveUniform(handle, i)?.name ?? "";
		at[name.replace("[0]", "")] = gl.getUniformLocation(handle, name);
	}
}

function fitCanvas(canvas: HTMLCanvasElement, sheet: Sheet, budget: number) {
	const area = Math.max(1, sheet.width * sheet.height);
	const wanted = Math.min(MOST_PIXELS, area * sheet.ratio ** 2);
	const ratio = Math.sqrt(Math.min(wanted, Math.max(FEWEST * wanted, budget)) / area);
	const width = Math.max(1, Math.round(sheet.width * ratio));
	const height = Math.max(1, Math.round(sheet.height * ratio));
	if (canvas.width !== width) canvas.width = width;
	if (canvas.height !== height) canvas.height = height;
	return ratio;
}

export function createIron(canvas: HTMLCanvasElement, sheet: Sheet) {
	fitCanvas(canvas, sheet, Infinity);
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const provoking = gl.getExtension("WEBGL_provoking_vertex");
	provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);

	const stepping = buildProgram(gl, STEP_VERTEX, STEP_FRAGMENT, ["vPose", "vShape", "vGlide"]);
	const strands = buildProgram(gl, STRAND_VERTEX, STRAND_FRAGMENT);
	const paper = buildProgram(gl, SCREEN_VERTEX, PAPER_FRAGMENT);
	const programs = [stepping, strands, paper];
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const isCompiled = () =>
		fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || programs.every(({ handle }) => gl.getProgramParameter(handle, parallel.COMPLETION_STATUS_KHR));
	let phase: "compiling" | "ready" | "failed" = "compiling";
	let isPainted = false;

	const texture = (filter: number, wrap: number) => {
		const made = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, made);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		return made;
	};
	const grain = texture(gl.LINEAR, gl.REPEAT);
	const slivers = texture(gl.LINEAR, gl.REPEAT);
	const fieldMap = texture(gl.LINEAR, gl.CLAMP_TO_EDGE);
	const memory = texture(gl.NEAREST, gl.CLAMP_TO_EDGE);
	const feedback = gl.createTransformFeedback();
	const bare = gl.createVertexArray();
	const ribbons = gl.createBuffer();
	const corners = Array.from({ length: RIBBON }, (_, i) => i);
	const order = new Uint16Array([...corners, RESTART, ...corners.map((corner) => corner + RIBBON)]);
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ribbons);
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, order, gl.STATIC_DRAW);

	let buffers: WebGLBuffer[] = [];
	let states: WebGLBuffer[] = [];
	let stepArrays: WebGLVertexArrayObject[] = [];
	let drawArrays: WebGLVertexArrayObject[] = [];
	let current = 0;
	let isFirst = true;
	let filings: Filings | null = null;

	let time = 0;
	let wave = 9;
	let nextKnock = 0;
	let calmAt = 0;
	const knocks = new Float32Array(KNOCKS * 4);

	const activate = ({ handle, at }: Program) => {
		gl.useProgram(handle);
		return at;
	};
	const bind = (unit: number, made: WebGLTexture | null) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, made);
	};
	const paint = () => {
		bind(0, grain);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, PAPER_SIDE, PAPER_SIDE, 0, gl.RED, gl.UNSIGNED_BYTE, paintPaper());
		bind(0, slivers);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, SLIVERS * SLIVER_TEXELS, CUTS, 0, gl.RGBA, gl.UNSIGNED_BYTE, paintSlivers());
		isPainted = true;
	};
	const store = (content: Float32Array | number, usage: number) => {
		const buffer = gl.createBuffer();
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		if (typeof content === "number") gl.bufferData(gl.ARRAY_BUFFER, content, usage);
		else gl.bufferData(gl.ARRAY_BUFFER, content, usage);
		buffers.push(buffer);
		return buffer;
	};
	const arrayOf = (state: WebGLBuffer, fixed: WebGLBuffer[], isInstanced: boolean) => {
		const array = gl.createVertexArray();
		gl.bindVertexArray(array);
		const attribute = (slot: number, buffer: WebGLBuffer, size: number, stride: number, offset: number) => {
			gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
			gl.enableVertexAttribArray(slot);
			gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride, offset);
			gl.vertexAttribDivisor(slot, isInstanced ? 1 : 0);
		};
		for (let part = 0; part < STATE_PARTS; part++) attribute(part, state, 4, STATE_BYTES, part * 4 * FLOAT);
		const [homes, falls, tufts, origins] = fixed;
		attribute(3, homes, 4, 0, 0);
		attribute(4, falls, 4, 0, 0);
		attribute(5, tufts, 4, 0, 0);
		if (isInstanced) gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ribbons);
		else attribute(6, origins, 4, 0, 0);
		return array;
	};
	const rowsFor = (count: number) => Math.ceil(count / MEMORY_WIDTH);
	const remember = (count: number) => {
		bind(0, memory);
		gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, states[current]);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, MEMORY_WIDTH * STATE_PARTS, rowsFor(count), 0, gl.RGBA, gl.FLOAT, 0);
		gl.bindBuffer(gl.PIXEL_UNPACK_BUFFER, null);
	};
	const clear = () => {
		for (const buffer of buffers) gl.deleteBuffer(buffer);
		for (const array of [...stepArrays, ...drawArrays]) gl.deleteVertexArray(array);
		buffers = [];
	};
	const restartClock = () => {
		knocks.fill(0);
		time = calmAt = 0;
	};
	const setPoles = (at: Places, { x, y, angle }: Magnet) => {
		const right = (Math.cos(angle) * BAR_LENGTH) / 2;
		const down = (Math.sin(angle) * BAR_LENGTH) / 2;
		gl.uniform4f(at.uPoles, x + right, y + down, x - right, y - down);
	};
	const setKnocks = (at: Places) => {
		gl.uniform1f(at.uTime, time);
		gl.uniform1f(at.uWave, wave);
		gl.uniform1i(at.uAlive, time < calmAt ? KNOCKS : 0);
		gl.uniform4fv(at.uKnocks, knocks);
	};
	const drawPaper = ({ unit, width, height }: Filings, ratio: number, color: Rgb, magnet: Magnet, { near, close }: View) => {
		const at = activate(paper);
		bind(0, grain);
		gl.uniform1i(at.uGrain, 0);
		gl.uniform2f(at.uSheet, width, height);
		gl.uniform2f(at.uSun, SUN[0], SUN[1]);
		gl.uniform2f(at.uBeneath, near, close);
		gl.uniform1f(at.uPixels, unit * ratio);
		gl.uniform1f(at.uRatio, ratio);
		gl.uniform3fv(at.uPaper, color);
		setPoles(at, magnet);
		gl.disable(gl.BLEND);
		gl.bindVertexArray(bare);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
	const drawStrands = ({ unit, width, height, count }: Filings, ratio: number, look: Look, pour: number) => {
		const at = activate(strands);
		bind(0, slivers);
		gl.uniform1i(at.uSlivers, 0);
		gl.uniform2f(at.uSheet, width, height);
		gl.uniform2f(at.uSun, SUN[0], SUN[1]);
		gl.uniform1f(at.uPixels, unit * ratio);
		gl.uniform1f(at.uThinnest, thinnestAt(ratio));
		gl.uniform1f(at.uPour, pour);
		setKnocks(at);
		gl.uniform3fv(at.uIron, look.iron);
		gl.uniform3fv(at.uGlint, look.glint);
		gl.uniform3f(at.uShade, look.paper[0] * 0.16, look.paper[1] * 0.14, look.paper[2] * 0.14);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.bindVertexArray(drawArrays[current]);
		gl.drawElementsInstanced(gl.TRIANGLE_STRIP, order.length, gl.UNSIGNED_SHORT, 0, count);
		gl.bindVertexArray(null);
	};
	const checkLinks = () => {
		for (const program of programs) {
			if (gl.getProgramParameter(program.handle, gl.LINK_STATUS)) {
				findPlaces(gl, program);
				continue;
			}
			if (gl.isContextLost()) return phase;
			console.warn(gl.getProgramInfoLog(program.handle), ...(gl.getAttachedShaders(program.handle) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
			return "failed";
		}
		return "ready";
	};

	return {
		gl,
		state: () => phase,
		prepare() {
			if (phase !== "compiling" || gl.isContextLost()) return phase;
			if (!isPainted) paint();
			if (!isCompiled()) return phase;
			phase = checkLinks();
			return phase;
		},
		load(next: Filings) {
			if (next.growth > 0 && filings) remember(filings.count);
			else restartClock();
			clear();
			filings = next;
			current = 0;
			isFirst = true;
			const { grid, count, homes, falls, tufts, origins } = next;
			bind(0, fieldMap);
			gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, grid.columns, grid.rows, 0, gl.RGBA, gl.FLOAT, grid.field);
			const bytes = rowsFor(count) * MEMORY_WIDTH * STATE_BYTES;
			states = [store(bytes, gl.DYNAMIC_COPY), store(bytes, gl.DYNAMIC_COPY)];
			const fixed = [homes, falls, tufts, origins].map((values) => store(values, gl.STATIC_DRAW));
			stepArrays = states.map((state) => arrayOf(state, fixed, false));
			drawArrays = states.map((state) => arrayOf(state, fixed, true));
			gl.bindVertexArray(null);
			gl.bindBuffer(gl.ARRAY_BUFFER, null);
		},
		setWave(speed: number) {
			wave = speed;
		},
		isCalm: () => time >= calmAt,
		knock(x: number, y: number) {
			if (!filings) return;
			if (time >= calmAt) restartClock();
			knocks.set([x, y, time, 1], nextKnock * 4);
			nextKnock = (nextKnock + 1) % KNOCKS;
			calmAt = time + Math.hypot(filings.width, filings.height) / wave + 1;
		},
		step(seconds: number, magnet: Magnet, forces: Forces) {
			time += seconds;
			if (!filings) return;
			const { grid, count, growth } = filings;
			const at = activate(stepping);
			bind(0, fieldMap);
			gl.uniform1i(at.uField, 0);
			bind(1, memory);
			gl.uniform1i(at.uMemory, 1);
			gl.uniform1i(at.uIsFirst, isFirst ? 1 : 0);
			gl.uniform1f(at.uGrowth, growth);
			gl.uniform2f(at.uCover, grid.columns * grid.cell, grid.rows * grid.cell);
			setPoles(at, magnet);
			setKnocks(at);
			gl.uniform2f(at.uMagnet, magnet.depth, magnet.strength);
			gl.uniform1f(at.uStep, seconds);
			gl.uniform1f(at.uFriction, forces.friction);
			gl.uniform1f(at.uHeal, forces.heal);
			gl.uniform1f(at.uSlide, forces.slide);
			gl.uniform1f(at.uShake, forces.shake);
			gl.uniform2f(at.uFront, forces.front, forces.way);
			gl.uniform3f(at.uGrasp, forces.share, forces.radius, forces.size);
			gl.enable(gl.RASTERIZER_DISCARD);
			gl.bindVertexArray(stepArrays[current]);
			gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
			gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, states[1 - current]);
			gl.beginTransformFeedback(gl.POINTS);
			gl.drawArrays(gl.POINTS, 0, count);
			gl.endTransformFeedback();
			gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
			gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
			gl.bindVertexArray(null);
			gl.disable(gl.RASTERIZER_DISCARD);
			current = 1 - current;
			isFirst = false;
		},
		draw(look: Look, magnet: Magnet, view: View) {
			if (!filings) return;
			const ratio = fitCanvas(canvas, filings.sheet, view.budget);
			gl.viewport(0, 0, canvas.width, canvas.height);
			drawPaper(filings, ratio, look.paper, magnet, view);
			drawStrands(filings, ratio, look, view.pour);
		},
		dispose() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
