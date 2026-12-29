import { CORD, EYE_DEPTH, FULL_POWER, MIDDLE, ROD_FLOATS, SHARD_FLOATS, bulbRadius, copyOnWall, layOut, type Box, type Cloud, type Look, type Vector, type Workshop } from "./penumbra-cloud";
import type { Pose } from "./penumbra-motion";
import * as ink from "./penumbra-shaders";
import { createDice } from "./penumbra-word";

export interface Scene {
	gl?: WebGL2RenderingContext;
	state(): "compiling" | "ready" | "failed";
	show(look: Look): void;
	resize(box: Box): void;
	draw(pose: Pose, dt: number, mustFinish: boolean): boolean;
}

const MOST_PIXELS = 3.7e6;
const FEWER_PIXELS = 2.4e6;
const LEAST_KEPT = 0.45;
const SETTLING = 2;
const CHANGING = 0.3;
const ROUND = 1;
const ROUNDS_IF_SURE = 2;
const ROUNDS_IF_UNSURE = 4;
const SLOW_FRAME = 0.02;
const GOOD_FRAME = 0.013;
const BETTER = 0.9;
const MOST_TRIALS = 4;
const MUCH_LARGER = 1.5;
const SHADOW_SCALE = 2;
const UNIT = { concrete: 0, shadow: 1, poured: 2, grain: 3 };
const SAMPLERS = { uConcrete: UNIT.concrete, uDents: UNIT.concrete, uShadow: UNIT.shadow, uPoured: UNIT.poured, uGrain: UNIT.grain };
const SLOT = { stage: 0, eye: 4, lamp: 8, rest: 12, axis: 16, sway: 20, tint: 24, wall: 28, metal: 32, rim: 36, night: 40, pivot: 44, hand: 48, copy: 52, end: 56 };

type Batch = { array: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number };

const fitting = ({ bufferWidth, bufferHeight }: Box, most: number) => {
	const share = Math.min(Math.sqrt(most / (bufferWidth * bufferHeight)), 1);
	return { width: Math.round(bufferWidth * share), height: Math.round(bufferHeight * share) };
};

const unjudged = () => ({ most: MOST_PIXELS, from: 0, frames: -1, late: 0, slow: 0, before: 0, area: 0, isSure: false, isProven: false, isSettled: false, trials: 0 });

function createPace(gl: WebGL2RenderingContext) {
	const pace = unjudged();
	let lastFrame: WebGLSync | null = null;
	const drawAt = (most: number, now: number) => {
		Object.assign(pace, { most, from: now + CHANGING, frames: -1 });
		return true;
	};
	const judge = (frame: number, isChipBehind: boolean, area: number, now: number) => {
		if (pace.before) {
			const isBetter = frame < pace.before * BETTER;
			pace.isSettled = pace.isProven || !isBetter || ++pace.trials === MOST_TRIALS;
			if (pace.isSettled && isBetter) return false;
			Object.assign(pace, { before: 0, isSure: isBetter, isProven: isBetter, slow: Number(isBetter) });
			return drawAt(MOST_PIXELS, now);
		}
		const isSlow = frame > SLOW_FRAME;
		pace.slow = isSlow ? pace.slow + 1 : 0;
		pace.isSure = isSlow && (pace.isSure || isChipBehind);
		pace.isProven &&= isSlow;
		if (pace.slow < (pace.isSure ? ROUNDS_IF_SURE : ROUNDS_IF_UNSURE)) return false;
		Object.assign(pace, { before: frame, slow: 0, area });
		return drawAt(Math.min(FEWER_PIXELS, Math.min(area, MOST_PIXELS) * Math.max(LEAST_KEPT, GOOD_FRAME / frame)), now);
	};
	return {
		most: () => pace.most,
		resize(area: number) {
			if (area > pace.area * MUCH_LARGER) Object.assign(pace, unjudged());
		},
		hasChanged(dt: number, area: number) {
			const isLate = lastFrame !== null && gl.getSyncParameter(lastFrame, gl.SYNC_STATUS) === gl.UNSIGNALED;
			gl.deleteSync(lastFrame);
			lastFrame = null;
			if (pace.isSettled) return false;
			const now = performance.now() / 1000;
			pace.from ||= now + SETTLING;
			if (!dt) pace.frames = -1;
			if (now < pace.from) return false;
			if (++pace.frames === 0) {
				pace.from = now;
				pace.late = 0;
			} else if (isLate) pace.late++;
			const time = now - pace.from;
			if (time < ROUND) return false;
			const frame = time / pace.frames;
			const isChipBehind = pace.late > pace.frames / 2;
			Object.assign(pace, { from: now, frames: 0, late: 0 });
			return judge(frame, isChipBehind, area, now);
		},
		mark() {
			if (!pace.slow) return;
			lastFrame = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
			gl.flush();
		},
	};
}

function compile(gl: WebGL2RenderingContext) {
	const build = (vertex: string, fragment: string) => {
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
	return {
		dent: build(ink.FULL, ink.DENT),
		pour: build(ink.FULL, ink.POUR),
		set: build(ink.FULL, ink.SET),
		cast: build(ink.CAST, ink.SHADOW),
		line: build(ink.LINE, ink.SOFT_LINE),
		wall: build(ink.FULL, ink.WALL),
		shard: build(ink.SHARD, ink.METAL),
		wire: build(ink.WIRE, ink.THREAD),
		rod: build(ink.ROD, ink.STEEL),
		bulb: build(ink.BULB, ink.GLASS),
	};
}

function furnish(gl: WebGL2RenderingContext) {
	const texture = (unit: number, filter: number, wrap: number) => {
		const made = gl.createTexture() as WebGLTexture;
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, made);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		return made;
	};
	const target = (unit: number, filter: number) => {
		const made = texture(unit, filter, gl.CLAMP_TO_EDGE);
		const frame = gl.createFramebuffer() as WebGLFramebuffer;
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made, 0);
		return frame;
	};
	const batch = (...sizes: number[]): Batch => {
		const array = gl.createVertexArray() as WebGLVertexArrayObject;
		const buffer = gl.createBuffer() as WebGLBuffer;
		const stride = sizes.reduce((sum, count) => sum + count, 0) * 4;
		let offset = 0;
		gl.bindVertexArray(array);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		sizes.forEach((count, location) => {
			gl.enableVertexAttribArray(location);
			gl.vertexAttribPointer(location, count, gl.FLOAT, false, stride, offset);
			gl.vertexAttribDivisor(location, 1);
			offset += count * 4;
		});
		return { array, buffer, count: 0 };
	};

	texture(UNIT.grain, gl.LINEAR, gl.REPEAT);
	const dice = createDice(41);
	const specks = new Uint32Array(ink.GRAIN_CELLS ** 2);
	for (let i = 0; i < specks.length; i++) specks[i] = dice() * 4294967296;
	gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, ink.GRAIN_CELLS, ink.GRAIN_CELLS, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(specks.buffer));
	gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, gl.createBuffer());
	gl.bufferData(gl.UNIFORM_BUFFER, SLOT.end * 4, gl.DYNAMIC_DRAW);
	return {
		concrete: target(UNIT.concrete, gl.NEAREST),
		shadow: target(UNIT.shadow, gl.LINEAR),
		poured: target(UNIT.poured, gl.NEAREST),
		shards: batch(3, 3, 3, 3, 3, 3, 4, 4),
		frame: batch(4, 4, 4),
		wires: batch(4, 4, 4),
		empty: gl.createVertexArray(),
	};
}

type Kit = ReturnType<typeof furnish>;

export function createScene(canvas: HTMLCanvasElement, first: Box, workshop: Workshop): Scene | null {
	Object.assign(canvas, fitting(first, MOST_PIXELS));
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, depth: true, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const programs = compile(gl);
	const built = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (built) gl.flush();
	const room = new Float32Array(SLOT.end);
	const size = { width: 0, height: 0 };
	const pace = createPace(gl);

	let kit: Kit | null = null;
	let box = first;
	let layout = layOut(first);
	let look: Look | null = null;
	let cloud: Cloud | null = null;
	let isLinked = false;
	let isBroken = false;
	let isWet = true;
	let isStale = true;
	let mirror: WebGLUniformLocation | null = null;

	const link = () => {
		const all = Object.values(programs);
		const isBuilt = built ? gl.getSyncParameter(built, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || all.every((program) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));
		if (!isBuilt) return;
		const failed = all.filter((program) => !gl.getProgramParameter(program, gl.LINK_STATUS));
		if (gl.isContextLost()) return;
		for (const program of failed) {
			const logs = (gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader));
			console.warn(["Penumbra: a shader did not build.", gl.getProgramInfoLog(program), ...logs].filter(Boolean).join("\n"));
		}
		isBroken = failed.length > 0;
		isLinked = !isBroken;
		if (isBroken) return;
		for (const program of all) {
			gl.useProgram(program);
			gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, "Room"), 0);
			for (const [name, unit] of Object.entries(SAMPLERS)) gl.uniform1i(gl.getUniformLocation(program, name), unit);
		}
		mirror = gl.getUniformLocation(programs.cast, "uMirror");
	};
	const load = (batch: Batch, data: Float32Array, floats: number) => {
		batch.count = data.length / floats;
		gl.bindBuffer(gl.ARRAY_BUFFER, batch.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
	};
	const hang = ({ shards, wires, frame }: Kit, now: Look, mustFinish = false) => {
		const hung = workshop.work(now, box.side, mustFinish);
		if (!hung || hung === cloud) return;
		cloud = hung;
		isWet = isStale = true;
		load(shards, hung.shards, SHARD_FLOATS);
		load(wires, hung.wires, ROD_FLOATS);
		load(frame, hung.frame, ROD_FLOATS);
	};

	const allot = (unit: number, width: number, height: number, format: number, type: number) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.texImage2D(gl.TEXTURE_2D, 0, format, width, height, 0, gl.RGBA, type, null);
	};
	const fit = () => {
		const { width, height } = fitting(box, pace.most());
		if (canvas.width !== width) canvas.width = width;
		if (canvas.height !== height) canvas.height = height;
		if (size.width === width && size.height === height) return;
		Object.assign(size, { width, height });
		allot(UNIT.concrete, width, height, gl.RGBA8, gl.UNSIGNED_BYTE);
		allot(UNIT.shadow, Math.ceil(width / SHADOW_SCALE), Math.ceil(height / SHADOW_SCALE), gl.RGB10_A2, gl.UNSIGNED_INT_2_10_10_10_REV);
	};
	const describe = (now: Look, hung: Cloud) => {
		isStale = false;
		const { lamp: tint, rim, metal, wall, haze, hold } = now;
		const { lamp, wordHeight, coarse } = hung;
		const { unit, x, y } = layout;
		const { width, height } = box;
		const night = rim.map((v) => v * 0.12);
		room.set([(2 * unit) / width, (2 * unit) / height, (2 * x) / width - 1, 1 - (2 * y) / height], SLOT.stage);
		room.set([0, 0, EYE_DEPTH, (unit * size.width) / width], SLOT.eye);
		room.set([...lamp, bulbRadius(now, hung)], SLOT.rest);
		room.set([lamp[0] * (1 - MIDDLE), lamp[2] * (1 - MIDDLE)], SLOT.axis);
		room.set([...tint, haze * 0.014], SLOT.tint);
		room.set([...wall, hold], SLOT.wall);
		room.set(metal, SLOT.metal);
		room.set(night, SLOT.rim);
		room.set([...night, -wordHeight / 2 - 0.007], SLOT.night);
		room.set([lamp[0], lamp[1] + CORD, 1 / size.width, 1 / size.height], SLOT.pivot);
		room[SLOT.hand + 3] = coarse;
		room.set(copyOnWall(box, layout), SLOT.copy);
	};
	const strike = (pose: Pose, power: number, lamp: Vector, eye: Vector) => {
		room[SLOT.eye] = eye[0] + pose.leanX;
		room[SLOT.eye + 1] = eye[1] + pose.leanY;
		room[SLOT.lamp] = lamp[0] + CORD * Math.sin(pose.swing);
		room[SLOT.lamp + 1] = lamp[1] + CORD * (1 - Math.cos(pose.swing) * Math.cos(pose.sweep));
		room[SLOT.lamp + 2] = lamp[2] + CORD * Math.sin(pose.sweep);
		room[SLOT.lamp + 3] = pose.glow * power;
		room[SLOT.axis + 2] = Math.cos(pose.yaw);
		room[SLOT.axis + 3] = Math.sin(pose.yaw);
		room[SLOT.sway] = pose.tilt;
		room[SLOT.sway + 1] = pose.sway;
		room[SLOT.sway + 2] = pose.phase;
		room[SLOT.sway + 3] = pose.flutter;
		room[SLOT.metal + 3] = pose.yaw;
		room[SLOT.hand] = pose.draftX;
		room[SLOT.hand + 1] = pose.draftY;
		room[SLOT.hand + 2] = pose.draft;
		gl.bufferSubData(gl.UNIFORM_BUFFER, 0, room);
	};

	const fill = ({ empty }: Kit, program: WebGLProgram, corners = 3) => {
		gl.useProgram(program);
		gl.bindVertexArray(empty);
		gl.drawArrays(corners === 3 ? gl.TRIANGLES : gl.TRIANGLE_STRIP, 0, corners);
	};
	const strew = (program: WebGLProgram, { array, count }: Batch, corners: number, mode: number = gl.TRIANGLE_STRIP) => {
		gl.useProgram(program);
		gl.bindVertexArray(array);
		gl.drawArraysInstanced(mode, 0, corners, count);
	};
	const castWall = (tools: Kit) => {
		isWet = false;
		allot(UNIT.poured, size.width, size.height, gl.RGBA8, gl.UNSIGNED_BYTE);
		gl.viewport(0, 0, size.width, size.height);
		for (const [frame, program] of [
			[tools.concrete, programs.dent],
			[tools.poured, programs.pour],
			[tools.concrete, programs.set],
		]) {
			gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
			fill(tools, program);
		}
		allot(UNIT.poured, 1, 1, gl.RGBA8, gl.UNSIGNED_BYTE);
	};
	const castShadows = ({ shadow, shards, wires, frame }: Kit) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, shadow);
		gl.viewport(0, 0, Math.ceil(size.width / SHADOW_SCALE), Math.ceil(size.height / SHADOW_SCALE));
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		strew(programs.cast, shards, 4);
		gl.uniform1f(mirror, 1);
		strew(programs.cast, shards, 4);
		gl.uniform1f(mirror, 0);
		gl.blendEquation(gl.MAX);
		strew(programs.line, wires, 4);
		strew(programs.line, frame, 4);
		gl.blendEquation(gl.FUNC_ADD);
		gl.disable(gl.BLEND);
	};
	const drawRoom = (tools: Kit) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, size.width, size.height);
		fill(tools, programs.wall);
		gl.enable(gl.DEPTH_TEST);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		strew(programs.rod, tools.frame, 4);
		gl.disable(gl.BLEND);
		strew(programs.shard, tools.shards, 54, gl.TRIANGLES);
		gl.enable(gl.BLEND);
		gl.depthMask(false);
		strew(programs.wire, tools.wires, 32);
		gl.depthMask(true);
		gl.disable(gl.DEPTH_TEST);
		fill(tools, programs.bulb, 4);
		gl.disable(gl.BLEND);
	};

	return {
		gl,
		state() {
			if (gl.isContextLost() || !look) return "compiling";
			if (!kit) kit = furnish(gl);
			else if (!cloud) hang(kit, look);
			else if (!isLinked && !isBroken) link();
			return isBroken ? "failed" : isLinked ? "ready" : "compiling";
		},
		show(next) {
			look = next;
			isStale = true;
		},
		resize(next) {
			box = next;
			layout = layOut(next);
			pace.resize(next.bufferWidth * next.bufferHeight);
			isWet = isStale = true;
		},
		draw(pose, dt, mustFinish) {
			if (!look || !kit) return true;
			if (isStale || workshop.isBusy()) hang(kit, look, mustFinish);
			if (!cloud) return true;
			if (pace.hasChanged(dt, box.bufferWidth * box.bufferHeight)) isWet = isStale = true;
			if (isWet) fit();
			if (isStale) describe(look, cloud);
			strike(pose, look.intensity * FULL_POWER, cloud.lamp, layout.eye);
			if (isWet) castWall(kit);
			castShadows(kit);
			drawRoom(kit);
			pace.mark();
			return workshop.isBusy();
		},
	};
}
