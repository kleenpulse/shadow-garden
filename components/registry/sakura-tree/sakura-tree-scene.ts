import type { Metrics } from "@/hooks/use-animation-loop";
import { MOST_LYING, MOST_PETALS, PETAL_FLOATS, SHADE_FLOATS } from "./sakura-tree-air";
import { ATLAS_CELLS, ATLAS_SIZE, GRAIN_SIZE, MOST_BARS } from "./sakura-tree-bakes";
import { NODE, PANELS, PANEL_WIDE, SCREEN_HIGH, SCREEN_LONG, clamp, dice, type Painting, type Touch } from "./sakura-tree-painting";
import type { Hole } from "./sakura-tree-room";
import { CARD_CORNERS, DICE_SIZE, ROOM_FLOATS, SHADERS, type ProgramName } from "./sakura-tree-shaders";

export interface Flock {
	lost: Float32Array;
	list: Float32Array;
	count: number;
	behind: number;
	shades: Float32Array;
	shadeCount: number;
}
export interface Frame extends Metrics {
	flock: Flock;
	room: Float32Array;
	lens: [number, number];
	turn: number[];
	hole: Hole | null;
	rain: number;
}

const UNITS = { uGrain: 0, uCloud: 1, uDice: 2, uShape: 3, uTint: 4 };
const CLOUD_TEXELS = { wide: 1116, high: 510 };
const STEM_FLOATS = 9;
const DAB_FLOATS = 8;
const MARGIN = 0.012;
const SWAY_ROOM = 0.05;
const MOST_LINKING = 4;

function stripsOf({ stems }: Painting) {
	const points: number[] = [];
	const corners: number[] = [];
	for (const { nodes, count, length } of stems) {
		const made = new Map<number, number>();
		const cornersAt = (i: number, panel: number) => {
			const key = i * PANELS + panel;
			const known = made.get(key);
			if (known !== undefined) return known;
			const at = i * NODE;
			const [back, ahead] = [Math.max(i - 1, 0) * NODE, Math.min(i + 1, count - 1) * NODE];
			const [dx, dy] = [nodes[ahead] - nodes[back], nodes[ahead + 1] - nodes[back + 1]];
			const long = Math.hypot(dx, dy) || 1;
			const [x, y, radius, flex] = [nodes[at], nodes[at + 1], nodes[at + 2], nodes[at + 3]];
			const reach = radius + Math.min(MARGIN, radius * 0.5 + 0.003);
			const first = points.length / STEM_FLOATS;
			const run = (length * i) / count;
			for (const side of [-1, 1]) points.push(x, y, ((-dy / long) * reach) * side, ((dx / long) * reach) * side, reach * side, radius, flex, panel, run);
			made.set(key, first);
			return first;
		};
		for (let i = 0; i < count - 1; i++) {
			const [a, b] = [i * NODE, (i + 1) * NODE];
			const wide = Math.max(nodes[a + 2], nodes[b + 2]) + MARGIN + SWAY_ROOM * Math.max(nodes[a + 3], nodes[b + 3]);
			const from = clamp(Math.floor((Math.min(nodes[a], nodes[b]) - wide) / PANEL_WIDE), 0, PANELS);
			const to = clamp(Math.floor((Math.max(nodes[a], nodes[b]) + wide) / PANEL_WIDE), -1, PANELS - 1);
			for (let panel = from; panel <= to; panel++) {
				const [p, q] = [cornersAt(i, panel), cornersAt(i + 1, panel)];
				corners.push(p, p + 1, q, q, p + 1, q + 1);
			}
		}
	}
	return { points: new Float32Array(points), corners: new Uint16Array(corners) };
}

const listOf = (touches: Touch[], first: number) => new Float32Array(touches.flatMap(({ x, y, size, turn, kind, flex, shade, rank }) => [x, y, size, turn, kind + first, flex, shade, rank]));

export function createScene(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: true, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");

	const waiting = Object.keys(SHADERS) as ProgramName[];
	const linking = new Set<ProgramName>();
	const ready = new Set<ProgramName>();
	const programs = {} as Record<ProgramName, WebGLProgram>;
	const uniforms = {} as Record<ProgramName, Record<string, WebGLUniformLocation | null>>;
	const isCompiled = (name: ProgramName) => !parallel || gl.getProgramParameter(programs[name], parallel.COMPLETION_STATUS_KHR);
	const compile = (name: ProgramName) => {
		const program = gl.createProgram();
		SHADERS[name].forEach((source, i) => {
			const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER) as WebGLShader;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
		});
		gl.linkProgram(program);
		programs[name] = program;
		linking.add(name);
	};
	const handOver = () => {
		const many = parallel ? MOST_LINKING - [...linking].filter((name) => !isCompiled(name)).length : waiting.length;
		waiting.splice(0, many).forEach(compile);
	};
	handOver();

	const room = gl.createBuffer();
	gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, room);
	gl.bufferData(gl.UNIFORM_BUFFER, ROOM_FLOATS * 4, gl.DYNAMIC_DRAW);

	const makeTexture = (unit: number, wide: number, high: number, wrap: number, isSharp = false, pixels: Uint8Array | null = null) => {
		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, wide, high, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, isSharp ? gl.NEAREST : gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, isSharp ? gl.NEAREST : gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		return texture;
	};
	const frameOn = (...textures: WebGLTexture[]) => {
		const frame = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		textures.forEach((texture, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, texture, 0));
		gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
		return frame;
	};
	const shrinkable = (unit: number) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.generateMipmap(gl.TEXTURE_2D);
	};
	const grainFrame = frameOn(makeTexture(UNITS.uGrain, GRAIN_SIZE, GRAIN_SIZE, gl.REPEAT));
	const cloudFrame = frameOn(makeTexture(UNITS.uCloud, CLOUD_TEXELS.wide, CLOUD_TEXELS.high, gl.CLAMP_TO_EDGE));
	const roll = dice(7);
	makeTexture(UNITS.uDice, DICE_SIZE, DICE_SIZE, gl.REPEAT, true, Uint8Array.from({ length: DICE_SIZE * DICE_SIZE * 4 }, () => roll() * 256));
	const atlasFrame = frameOn(makeTexture(UNITS.uShape, ATLAS_SIZE, ATLAS_SIZE, gl.CLAMP_TO_EDGE), makeTexture(UNITS.uTint, ATLAS_SIZE, ATLAS_SIZE, gl.CLAMP_TO_EDGE));

	const empty = gl.createVertexArray();
	const attributes = (buffer: WebGLBuffer, floats: number, divisor: number, skipped = 0) => {
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		for (let i = 0; i < 2; i++) {
			gl.enableVertexAttribArray(i);
			gl.vertexAttribPointer(i, 4, gl.FLOAT, false, floats * 4, i * 16 + skipped * floats * 4);
			gl.vertexAttribDivisor(i, divisor);
		}
	};
	const wood = { shape: gl.createVertexArray(), points: gl.createBuffer(), corners: gl.createBuffer(), count: 0 };
	gl.bindVertexArray(wood.shape);
	attributes(wood.points, STEM_FLOATS, 0);
	gl.enableVertexAttribArray(2);
	gl.vertexAttribPointer(2, 1, gl.FLOAT, false, STEM_FLOATS * 4, 32);
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wood.corners);
	const dabs = { shape: gl.createVertexArray(), spots: gl.createBuffer(), lost: gl.createBuffer(), count: 0, leaves: 0 };
	gl.bindVertexArray(dabs.shape);
	attributes(dabs.spots, DAB_FLOATS, 1);
	gl.bindBuffer(gl.ARRAY_BUFFER, dabs.lost);
	gl.enableVertexAttribArray(2);
	gl.vertexAttribPointer(2, 1, gl.FLOAT, false, 4, 0);
	gl.vertexAttribDivisor(2, 1);
	const petals = { shape: gl.createVertexArray(), places: gl.createBuffer() };
	gl.bindVertexArray(petals.shape);
	attributes(petals.places, PETAL_FLOATS, 1);
	gl.bufferData(gl.ARRAY_BUFFER, (MOST_PETALS + MOST_LYING) * PETAL_FLOATS * 4, gl.DYNAMIC_DRAW);
	const shades = { shape: gl.createVertexArray(), places: gl.createBuffer() };
	gl.bindVertexArray(shades.shape);
	gl.bindBuffer(gl.ARRAY_BUFFER, shades.places);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 4, gl.FLOAT, false, SHADE_FLOATS * 4, 0);
	gl.vertexAttribDivisor(0, 1);
	gl.bufferData(gl.ARRAY_BUFFER, MOST_PETALS * SHADE_FLOATS * 4, gl.DYNAMIC_DRAW);
	gl.bindVertexArray(null);

	let fence: WebGLSync | null = null;

	const pick = (name: ProgramName) => {
		gl.useProgram(programs[name]);
		return uniforms[name];
	};
	const into = (frame: WebGLFramebuffer | null, wide: number, high: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.viewport(0, 0, wide, high);
	};
	const fill = () => {
		gl.bindVertexArray(empty);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
	const bakeGrain = () => {
		into(grainFrame, GRAIN_SIZE, GRAIN_SIZE);
		pick("grain");
		fill();
		shrinkable(UNITS.uGrain);
	};
	const bakeClouds = ({ clouds }: Painting) => {
		const at = pick("cloud");
		into(cloudFrame, CLOUD_TEXELS.wide, CLOUD_TEXELS.high);
		const bars = new Float32Array(MOST_BARS * 4);
		clouds.slice(0, MOST_BARS).forEach(({ from, to, y, radius }, i) => bars.set([from, to, y, radius], i * 4));
		gl.uniform4fv(at.uBars, bars);
		gl.uniform1i(at.uCount, Math.min(clouds.length, MOST_BARS));
		gl.uniform2f(at.uTexel, SCREEN_LONG / CLOUD_TEXELS.wide, SCREEN_HIGH / CLOUD_TEXELS.high);
		fill();
	};
	const bakeCells = (row: number) => {
		const at = pick("atlas");
		const cell = ATLAS_SIZE / ATLAS_CELLS;
		into(atlasFrame, ATLAS_SIZE, ATLAS_SIZE);
		gl.enable(gl.SCISSOR_TEST);
		for (let i = 0; i < ATLAS_CELLS; i++) {
			gl.scissor(i * cell, row * cell, cell, cell);
			gl.uniform1i(at.uCell, row * ATLAS_CELLS + i);
			fill();
		}
		gl.disable(gl.SCISSOR_TEST);
		if (row < ATLAS_CELLS - 1) return;
		shrinkable(UNITS.uShape);
		shrinkable(UNITS.uTint);
	};
	const loadWood = (painting: Painting) => {
		const { points, corners } = stripsOf(painting);
		gl.bindVertexArray(wood.shape);
		gl.bindBuffer(gl.ARRAY_BUFFER, wood.points);
		gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW);
		gl.bindVertexArray(null);
		wood.count = corners.length;
	};
	const loadDabs = ({ blossoms, leaves }: Painting) => {
		const [under, over] = [listOf(leaves, 12), listOf(blossoms, 0)];
		const all = new Float32Array(under.length + over.length);
		all.set(under);
		all.set(over, under.length);
		gl.bindBuffer(gl.ARRAY_BUFFER, dabs.spots);
		gl.bufferData(gl.ARRAY_BUFFER, all, gl.STATIC_DRAW);
		dabs.leaves = leaves.length;
		dabs.count = all.length / DAB_FLOATS;
		gl.bindBuffer(gl.ARRAY_BUFFER, dabs.lost);
		gl.bufferData(gl.ARRAY_BUFFER, dabs.count * 4, gl.DYNAMIC_DRAW);
	};

	const fit = ({ bufferWidth, bufferHeight }: Frame) => {
		if (canvas.width === bufferWidth && canvas.height === bufferHeight) return;
		canvas.width = bufferWidth;
		canvas.height = bufferHeight;
	};
	const drawPetals = (from: number, count: number) => {
		if (!count) return;
		pick("petal");
		gl.bindVertexArray(petals.shape);
		attributes(petals.places, PETAL_FLOATS, 1, from);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
	};
	const drawRoom = (frame: Frame) => {
		gl.bindBuffer(gl.UNIFORM_BUFFER, room);
		gl.bufferSubData(gl.UNIFORM_BUFFER, 0, frame.room);
		into(null, gl.drawingBufferWidth, gl.drawingBufferHeight);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		gl.bindVertexArray(empty);
		if (frame.hole) {
			const at = pick("room");
			gl.uniform4f(at.uLens, 2 / gl.drawingBufferWidth, 2 / gl.drawingBufferHeight, frame.lens[0], frame.lens[1]);
			gl.uniformMatrix3fv(at.uTurn, false, frame.turn);
			gl.uniform4fv(at.uHole, frame.hole);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 4);
			gl.enable(gl.BLEND);
		}
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		pick("panel");
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, PANELS);
		gl.enable(gl.BLEND);
		gl.enable(gl.DEPTH_TEST);
		pick("stem");
		gl.bindVertexArray(wood.shape);
		gl.drawElements(gl.TRIANGLES, wood.count, gl.UNSIGNED_SHORT, 0);
		gl.disable(gl.DEPTH_TEST);
		const { lost, list, count, behind, shadeCount } = frame.flock;
		pick("dab");
		gl.bindVertexArray(dabs.shape);
		gl.bindBuffer(gl.ARRAY_BUFFER, dabs.lost);
		gl.bufferSubData(gl.ARRAY_BUFFER, dabs.leaves * 4, lost);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, CARD_CORNERS, dabs.count);
		if (shadeCount) {
			pick("shade");
			gl.bindVertexArray(shades.shape);
			gl.bindBuffer(gl.ARRAY_BUFFER, shades.places);
			gl.bufferSubData(gl.ARRAY_BUFFER, 0, frame.flock.shades, 0, shadeCount * SHADE_FLOATS);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shadeCount);
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, petals.places);
		if (count) gl.bufferSubData(gl.ARRAY_BUFFER, 0, list, 0, count * PETAL_FLOATS);
		drawPetals(0, behind);
		gl.bindVertexArray(empty);
		pick("lantern");
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		if (frame.rain) {
			pick("rain");
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, frame.rain);
		}
		drawPetals(behind, count - behind);
		gl.disable(gl.BLEND);
	};

	const adopt = (name: ProgramName) => {
		const program = programs[name];
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			if (gl.isContextLost()) return true;
			console.warn(name, gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
			return false;
		}
		uniforms[name] = {};
		gl.useProgram(program);
		for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) {
			const uniform = gl.getActiveUniform(program, i)?.name.replace("[0]", "") ?? "";
			uniforms[name][uniform] = gl.getUniformLocation(program, uniform);
		}
		const block = gl.getUniformBlockIndex(program, "Room");
		if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0);
		for (const [uniform, unit] of Object.entries(UNITS)) gl.uniform1i(uniforms[name][uniform] ?? null, unit);
		gl.uniform1i(uniforms[name].uOne ?? null, 1);
		linking.delete(name);
		ready.add(name);
		return true;
	};
	const layers = { cloud: bakeClouds, stem: loadWood, dab: loadDabs };
	const layerNames = Object.keys(layers) as (keyof typeof layers)[];
	const shown: Partial<Record<keyof typeof layers, Painting>> = {};
	const hang = (name: keyof typeof layers, painting: Painting) => {
		if (shown[name] === painting) return;
		shown[name] = painting;
		layers[name](painting);
	};
	const chores: [program: ProgramName, work: (painting: Painting) => void][] = [
		...layerNames.map((name): [ProgramName, (painting: Painting) => void] => [name, (painting) => hang(name, painting)]),
		["grain", bakeGrain],
		...Array.from({ length: ATLAS_CELLS }, (_, row): [ProgramName, () => void] => ["atlas", () => bakeCells(row)]),
	];
	const watchDriver = () => {
		fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
	};
	if (!parallel) watchDriver();
	const isBusy = () => {
		if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
		gl.deleteSync(fence);
		fence = null;
		return false;
	};

	return {
		gl,
		prepare(painting: Painting) {
			if (gl.isContextLost()) return "compiling" as const;
			handOver();
			if (isBusy()) return "compiling" as const;
			for (const name of linking) if (isCompiled(name) && !adopt(name)) return "failed" as const;
			const next = chores.findIndex(([program]) => ready.has(program));
			if (next < 0) return linking.size ? ("compiling" as const) : ("ready" as const);
			chores.splice(next, 1)[0][1](painting);
			if (parallel) watchDriver();
			return "compiling" as const;
		},
		draw(painting: Painting, frame: Frame) {
			for (const name of layerNames) hang(name, painting);
			fit(frame);
			drawRoom(frame);
		},
		dispose() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
export type Scene = NonNullable<ReturnType<typeof createScene>>;
