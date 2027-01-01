import type { Metrics } from "@/hooks/use-animation-loop";
import type { Look } from "./dapple-look";
import { PLASTER_SIZE, SHADERS, type ProgramName } from "./dapple-shaders";
import { RAYS_PER_LEAF, type Dawn, type Moon, type Sun } from "./dapple-sky";
import { BOUGHS, FLOATS_PER_LEAF, growBough, growBranch, outlineOf, type Tree } from "./dapple-tree";
import type { Wind } from "./dapple-wind";

export interface Air {
	sun: Sun;
	moon: Moon;
	wind: Wind;
	dawn: Dawn;
}

export interface Wall extends Metrics {
	unitsWide: number;
	unitsHigh: number;
}

const UNITS = { uCrown: 0, uLight: 1, uSoftLight: 2, uBranch: 3, uPlaster: 4, uGust: 5 };
const UNITS_PER_TEXEL = { crown: 3.2, light: 4 };
const PLASTER_STRIPS = 4;
const TWIG_SWAY = { lag: 0.7, sway: 0.55 };
const SOFT_EDGE = { crownPerSun: 0.25, nearTwigs: 1, farTwigs: 4 };
export const EXPOSURE = 26;

export function createScene(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");

	const names = Object.keys(SHADERS) as ProgramName[];
	const programs = {} as Record<ProgramName, WebGLProgram>;
	const uniforms = {} as Record<ProgramName, Record<string, WebGLUniformLocation | null>>;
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

	const makeTexture = (unit: number, wrap: number, smaller: number) => {
		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, smaller);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		return texture;
	};
	const makeFrame = (unit: number, wrap: number = gl.CLAMP_TO_EDGE, smaller: number = gl.LINEAR) => {
		const texture = makeTexture(unit, wrap, smaller);
		const frame = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		return frame;
	};
	const crownFrame = makeFrame(UNITS.uCrown);
	const lightFrame = makeFrame(UNITS.uLight, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_NEAREST);
	const softLightFrame = makeFrame(UNITS.uSoftLight);
	const branchFrame = makeFrame(UNITS.uBranch);
	const plasterFrame = makeFrame(UNITS.uPlaster, gl.REPEAT);
	makeTexture(UNITS.uGust, gl.CLAMP_TO_EDGE, gl.LINEAR);

	const makeBunch = () => {
		const shape = gl.createVertexArray();
		const buffer = gl.createBuffer();
		gl.bindVertexArray(shape);
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		for (let i = 0; i < 3; i++) {
			gl.enableVertexAttribArray(i);
			gl.vertexAttribPointer(i, 4, gl.FLOAT, false, FLOATS_PER_LEAF * 4, i * 16);
			gl.vertexAttribDivisor(i, 1);
		}
		return { shape, buffer, count: 0 };
	};
	const empty = gl.createVertexArray();
	const boughs = BOUGHS.map(makeBunch);
	const nearTwigs = makeBunch();
	const farTwigs = makeBunch();
	const size = { crownWide: 0, crownHigh: 0, lightWide: 0, lightHigh: 0, softWide: 0, softHigh: 0, branchWide: 0, branchHigh: 0 };
	let mostTexels = 0;
	let planted: Tree | null = null;
	let outline = outlineOf("birch");
	let gusts: Float32Array | null = null;
	let fence: WebGLSync | null = null;
	let isLinked = false;
	let step = 0;
	let turn = 0;

	const drawInto = (frame: WebGLFramebuffer | null, wide: number, high: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.viewport(0, 0, wide, high);
	};
	const pick = (name: ProgramName) => {
		gl.useProgram(programs[name]);
		return uniforms[name];
	};
	const fill = () => {
		gl.bindVertexArray(empty);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};
	const makeRoom = (unit: number, inner: number, wide: number, high: number, format: number, type: number) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.texImage2D(gl.TEXTURE_2D, 0, inner, wide, high, 0, format, type, null);
	};

	const bakePlaster = (strip: number) => {
		const high = PLASTER_SIZE / PLASTER_STRIPS;
		if (strip === 0) makeRoom(UNITS.uPlaster, gl.RGB10_A2, PLASTER_SIZE, PLASTER_SIZE, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV);
		drawInto(plasterFrame, PLASTER_SIZE, PLASTER_SIZE);
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(0, strip * high, PLASTER_SIZE, high);
		gl.uniform1i(pick("plaster").uThree, 3);
		fill();
		gl.disable(gl.SCISSOR_TEST);
	};
	const load = (bunch: { buffer: WebGLBuffer; count: number }, leaves: Float32Array) => {
		bunch.count = leaves.length / FLOATS_PER_LEAF;
		gl.bindBuffer(gl.ARRAY_BUFFER, bunch.buffer);
		gl.bufferData(gl.ARRAY_BUFFER, leaves, gl.STATIC_DRAW);
	};
	const plantTwigs = (tree: Tree) => {
		const { near, far } = growBranch(tree.kind);
		load(nearTwigs, near);
		load(farTwigs, far);
		outline = outlineOf(tree.kind.foliage);
	};
	const plant = (tree: Tree) => {
		if (tree === planted) return false;
		planted = tree;
		boughs.forEach((bough, i) => load(bough, growBough(tree, i)));
		plantTwigs(tree);
		return true;
	};
	const texels = (units: number, perTexel: number) => Math.min(mostTexels, Math.ceil(units / perTexel));
	const fit = ({ width, height, kind }: Tree, { bufferWidth, bufferHeight }: Wall) => {
		if (canvas.width !== bufferWidth || canvas.height !== bufferHeight) {
			canvas.width = bufferWidth;
			canvas.height = bufferHeight;
		}
		const crownWide = texels(width + 2 * kind.margin, UNITS_PER_TEXEL.crown);
		const crownHigh = texels(height + 2 * kind.margin, UNITS_PER_TEXEL.crown);
		const lightWide = texels(width, UNITS_PER_TEXEL.light);
		const lightHigh = texels(height, UNITS_PER_TEXEL.light);
		if (size.crownWide === crownWide && size.crownHigh === crownHigh && size.lightWide === lightWide && size.lightHigh === lightHigh) return false;
		size.crownWide = crownWide;
		size.crownHigh = crownHigh;
		size.lightWide = lightWide;
		size.lightHigh = lightHigh;
		size.softWide = texels(width, UNITS_PER_TEXEL.light / 2);
		size.softHigh = texels(height, UNITS_PER_TEXEL.light / 2);
		size.branchWide = texels(width, 1);
		size.branchHigh = texels(height, 1);
		makeRoom(UNITS.uCrown, gl.RG8, crownWide, crownHigh, gl.RG, gl.UNSIGNED_BYTE);
		makeRoom(UNITS.uLight, gl.RGB10_A2, lightWide, lightHigh, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV);
		makeRoom(UNITS.uSoftLight, gl.SRGB8_ALPHA8, size.softWide, size.softHigh, gl.RGBA, gl.UNSIGNED_BYTE);
		makeRoom(UNITS.uBranch, gl.RGBA8, size.branchWide, size.branchHigh, gl.RGBA, gl.UNSIGNED_BYTE);
		return true;
	};
	const feelWind = ({ grid }: Wind) => {
		gl.activeTexture(gl.TEXTURE0 + UNITS.uGust);
		if (gusts === grid.shift) return gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, grid.columns, grid.rows, gl.RGB, gl.FLOAT, grid.shift);
		gusts = grid.shift;
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB16F, grid.columns, grid.rows, 0, gl.RGB, gl.FLOAT, grid.shift);
	};

	const takeLeaves = (tree: Tree, wind: Wind) => {
		const at = pick("leaf");
		gl.uniform2f(at.uBox, tree.width, tree.height);
		gl.uniform4fv(at.uPhase, wind.phase);
		gl.uniform1f(at.uWind, wind.strength);
		gl.uniform3f(at.uShape, outline.p, outline.q, outline.widest);
		gl.uniform2f(at.uEdge, outline.stalk, outline.teeth);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ZERO, gl.SRC_COLOR);
		gl.clearColor(1, 1, 1, 1);
		return at;
	};
	const hangLeaves = ({ shape, count }: { shape: WebGLVertexArrayObject; count: number }) => {
		gl.bindVertexArray(shape);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
	};
	const hangBough = (i: number, tree: Tree, { wind }: Air) => {
		const { margin, sunSize } = tree.kind;
		const wide = tree.width + 2 * margin;
		const high = tree.height + 2 * margin;
		const at = takeLeaves(tree, wind);
		drawInto(crownFrame, size.crownWide, size.crownHigh);
		gl.colorMask(i === 0, i === 1, false, false);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.uniform2f(at.uCorner, 0, 0);
		gl.uniform4f(at.uFrame, 2 / wide, -2 / high, (2 * margin) / wide - 1, 1 - (2 * margin) / high);
		gl.uniform1i(at.uMany, 1);
		gl.uniform1f(at.uSoft, Math.max(5, SOFT_EDGE.crownPerSun * sunSize));
		gl.uniform2f(at.uSway, BOUGHS[i].lag, BOUGHS[i].sway);
		hangLeaves(boughs[i]);
		gl.colorMask(true, true, true, true);
		gl.disable(gl.BLEND);
	};
	const hangTwigs = (twigs: { shape: WebGLVertexArrayObject; count: number }, softEdge: number, tree: Tree, { tint }: Look, { wind, sun }: Air, { unitsWide, unitsHigh }: Wall) => {
		const at = takeLeaves(tree, wind);
		gl.uniform3fv(at.uTint, tint);
		gl.uniform2f(at.uCorner, (tree.width + unitsWide) / 2, (tree.height - unitsHigh) / 2);
		gl.uniform4f(at.uFrame, 2 / tree.width, -2 / tree.height, -1, 1);
		gl.uniform3fv(at.uRays, sun.leafRays);
		gl.uniform1i(at.uMany, RAYS_PER_LEAF);
		gl.uniform1f(at.uSoft, softEdge);
		gl.uniform2f(at.uSway, TWIG_SWAY.lag, TWIG_SWAY.sway);
		hangLeaves(twigs);
		gl.disable(gl.BLEND);
	};
	const hangBranch = (tree: Tree, look: Look, air: Air, wall: Wall) => {
		drawInto(branchFrame, size.branchWide, size.branchHigh);
		gl.clearColor(1, 1, 1, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		hangTwigs(nearTwigs, SOFT_EDGE.nearTwigs, tree, look, air, wall);
	};
	const castLight = (tree: Tree, look: Look, air: Air, wall: Wall) => {
		const { sun, moon } = air;
		const { width, height } = tree;
		const { margin, sunSize } = tree.kind;
		const wide = width + 2 * margin;
		const high = height + 2 * margin;
		const at = pick("sunlight");
		drawInto(lightFrame, size.lightWide, size.lightHigh);
		gl.uniform4f(at.uWindow, width / size.lightWide / wide, height / size.lightHigh / high, margin / wide, margin / high);
		gl.uniform2f(at.uReach, sunSize / wide, -sunSize / high);
		gl.uniform3fv(at.uRays, sun.rays);
		gl.uniformMatrix2fv(at.uMirror, false, sun.mirror);
		gl.uniform3fv(at.uTint, look.tint);
		gl.uniform1f(at.uGain, EXPOSURE * moon.glow);
		fill();
		hangTwigs(farTwigs, SOFT_EDGE.farTwigs, tree, look, air, wall);
		gl.activeTexture(gl.TEXTURE0 + UNITS.uLight);
		gl.generateMipmap(gl.TEXTURE_2D);
		drawInto(softLightFrame, size.softWide, size.softHigh);
		gl.uniform2f(pick("soften").uCanvas, size.softWide, size.softHigh);
		fill();
	};
	const paintWall = ({ width, height }: Tree, { lit, shade, tint, relief }: Look, { sun, dawn }: Air, { dpr, unitsWide, unitsHigh }: Wall) => {
		const at = pick("wall");
		drawInto(null, gl.drawingBufferWidth, gl.drawingBufferHeight);
		gl.uniform2f(at.uCanvas, gl.drawingBufferWidth, gl.drawingBufferHeight);
		gl.uniform2f(at.uView, unitsWide / width, unitsHigh / height);
		gl.uniform3fv(at.uLit, lit);
		gl.uniform3fv(at.uShade, shade);
		gl.uniform3fv(at.uTint, tint);
		gl.uniform3fv(at.uDusk, sun.dusk);
		gl.uniform1f(at.uDawn, dawn.light);
		gl.uniform1f(at.uRelief, relief);
		gl.uniform1f(at.uTile, 1 / (PLASTER_SIZE * Math.sqrt(dpr)));
		fill();
	};

	const link = () => {
		for (const name of names) {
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
			for (const [uniform, unit] of Object.entries(UNITS)) gl.uniform1i(uniforms[name][uniform] ?? null, unit);
		}
		mostTexels = gl.getParameter(gl.MAX_TEXTURE_SIZE);
		isLinked = true;
		return true;
	};

	const FIRST_DRAWING = PLASTER_STRIPS;
	const chores: ((tree: Tree, look: Look, air: Air, wall: Wall) => void)[] = [
		() => bakePlaster(0),
		(tree) => {
			bakePlaster(1);
			planted = tree;
			load(boughs[0], growBough(tree, 0));
		},
		(tree) => {
			bakePlaster(2);
			load(boughs[1], growBough(tree, 1));
		},
		(tree) => {
			bakePlaster(3);
			plantTwigs(tree);
		},
		(tree, _, air) => hangBough(0, tree, air),
		(tree, _, air) => hangBough(1, tree, air),
		castLight,
		hangBranch,
		paintWall,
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
		prepare(tree: Tree, look: Look, air: Air, wall: Wall) {
			if (step === chores.length) return "ready" as const;
			if (gl.isContextLost() || isBusy()) return "compiling" as const;
			if (!isLinked) return link() ? ("compiling" as const) : ("failed" as const);
			if (fit(tree, wall)) step = Math.min(step, FIRST_DRAWING);
			feelWind(air.wind);
			chores[step](tree, look, air, wall);
			step++;
			if (parallel) watchDriver();
			return step === chores.length ? ("ready" as const) : ("compiling" as const);
		},
		draw(tree: Tree, look: Look, air: Air, wall: Wall, isStill: boolean) {
			const isRoomy = fit(tree, wall);
			const isReplanted = plant(tree);
			feelWind(air.wind);
			if (isStill || isRoomy || isReplanted) hangBough(turn, tree, air);
			turn = 1 - turn;
			hangBough(turn, tree, air);
			castLight(tree, look, air, wall);
			hangBranch(tree, look, air, wall);
			paintWall(tree, look, air, wall);
		},
		dispose() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
export type Scene = NonNullable<ReturnType<typeof createScene>>;
