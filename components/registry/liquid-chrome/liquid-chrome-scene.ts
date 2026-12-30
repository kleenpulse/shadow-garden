import type { Metrics } from "@/hooks/use-animation-loop";
import type { Drop, LiquidMetal, Ring, Thread } from "./liquid-chrome-physics";
import { MIRRORED_BEADS, SHADERS, STAGE, type ProgramName } from "./liquid-chrome-shaders";

export type Rgb = [number, number, number];

export interface Look {
	metal: Rgb;
	accent: Rgb;
	room: Rgb;
	base: Rgb;
	paper: Rgb;
	ink: Rgb;
	blur: number;
	power: number;
	falloff: number;
}

export interface Frame {
	width: number;
	height: number;
	bufferWidth: number;
	bufferHeight: number;
	unit: number;
	x: number;
	y: number;
	mirrored: boolean;
}

export interface Camera {
	yaw: number;
	pitch: number;
}

export const AIM = 1.3;
export const PITCH = (13 * Math.PI) / 180;
const DISTANCE = 13;

export const scaleAt = (y: number, z: number) => DISTANCE / (DISTANCE - z * Math.cos(PITCH) - (y - AIM) * Math.sin(PITCH));
export const heightAt = (up: number) => AIM + (DISTANCE * up) / (DISTANCE * Math.cos(PITCH) + up * Math.sin(PITCH));

const STUDIO_SIZE = 512;
const STUDIO_LEVELS = 8;
const DRIVER_NEEDS = 700;
const FIRST_CALM = 3200;
const ECHO_FRAMES = 24;
const PIXELS = { most: 3_700_000, fewer: 2_400_000, share: 0.45, growth: 1.5 };
const TEMPO = { from: 4, frames: 50, rounds: 3, change: 10, slow: 0.02, good: 0.013, slowest: 0.06, quick: 0.018, quickRounds: 4, tries: 2 };
const MESHES = { pool: [80, 30], drop: [48, 28], thread: [24, 48], bead: [14, 8], mirrored: [32, 20] } as const;
const KINDS = { pool: 0, drop: 1, thread: 2, bead: 3, mirrored: -1 } as const;
type MeshName = keyof typeof MESHES;

function packer() {
	const rows = Object.values(STAGE).reduce((sum, count) => sum + count, 0);
	const block = new Float32Array(rows * 4);
	const starts = {} as Record<keyof typeof STAGE, number>;
	let next = 0;
	for (const name of Object.keys(STAGE) as (keyof typeof STAGE)[]) {
		starts[name] = next;
		next += STAGE[name] * 4;
	}
	const put = (name: keyof typeof STAGE, row: number, a: number, b: number, c: number, d: number) => {
		const at = starts[name] + row * 4;
		block[at] = a;
		block[at + 1] = b;
		block[at + 2] = c;
		block[at + 3] = d;
	};
	const putVec = (name: keyof typeof STAGE, row: number, vec: ArrayLike<number>, last: number) => {
		const at = starts[name] + row * 4;
		block.set(vec, at);
		block[at + 3] = last;
	};
	return { block, starts, put, putVec };
}

function gridOf([columns, rows]: readonly [number, number]) {
	const index = new Uint16Array(columns * rows * 6);
	let at = 0;
	for (let row = 0; row < rows; row++)
		for (let column = 0; column < columns; column++) {
			const a = row * (columns + 1) + column;
			const b = a + columns + 1;
			index.set([a, b, a + 1, a + 1, b, b + 1], at);
			at += 6;
		}
	return index;
}

export function createTempo() {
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
			if (trial.slow < TEMPO.rounds) return false;
			Object.assign(trial, { frames: -TEMPO.change, quick: 0, before: frame, pixels: box.pixels });
			most = Math.min(PIXELS.fewer, Math.max(box.shown * PIXELS.share, (box.drawn * TEMPO.good) / frame));
			return true;
		},
	};
}

export function createEngine(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const deep = gl.getExtension("EXT_color_buffer_float") ?? gl.getExtension("EXT_color_buffer_half_float");
	const sharper = gl.getExtension("EXT_texture_filter_anisotropic");
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const provoking = gl.getExtension("WEBGL_provoking_vertex");
	provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);
	const colorFormat = deep ? gl.RGBA16F : gl.RGBA8;

	const programs = Object.fromEntries(
		(Object.keys(SHADERS) as ProgramName[]).map((name) => {
			const program = gl.createProgram() as WebGLProgram;
			SHADERS[name].forEach((source, i) => {
				const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER) as WebGLShader;
				gl.shaderSource(shader, source);
				gl.compileShader(shader);
				gl.attachShader(program, shader);
			});
			gl.linkProgram(program);
			return [name, program];
		}),
	) as Record<ProgramName, WebGLProgram>;
	const names = Object.keys(programs) as ProgramName[];
	const places = {} as Record<ProgramName, Record<string, WebGLUniformLocation | null>>;

	const { block, starts, put, putVec } = packer();
	const buffer = gl.createBuffer();
	gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer);
	gl.bufferData(gl.UNIFORM_BUFFER, block.byteLength, gl.DYNAMIC_DRAW);

	const plain = gl.createVertexArray();
	const meshes = Object.fromEntries(
		(Object.keys(MESHES) as MeshName[]).map((name) => {
			const vao = gl.createVertexArray();
			gl.bindVertexArray(vao);
			gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
			const index = gridOf(MESHES[name]);
			gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW);
			const [columns, rows] = MESHES[name];
			return [name, { vao, count: index.length, columns, rows }];
		}),
	) as Record<MeshName, { vao: WebGLVertexArrayObject; count: number; columns: number; rows: number }>;

	const studio = gl.createTexture();
	const letters = gl.createTexture();
	const mirror = gl.createTexture();
	const mirrorDepth = gl.createRenderbuffer();
	const mirrorFrame = gl.createFramebuffer();
	const table = gl.createTexture();
	const tableFrame = gl.createFramebuffer();
	const studioFrame = gl.createFramebuffer();
	const drawn = { drops: 0, threads: 0, beads: 0 };
	let mirrorWide = 0;
	let mirrorHigh = 0;
	let frame: Frame | null = null;
	let look: Look | null = null;
	let printLetters: ((mirrored: boolean) => TexImageSource) | null = null;
	let coat: "quick" | "metal" = "quick";
	let echo = 0;
	let studioStale = true;
	let viewStale = true;
	const seen = { yaw: 0, pitch: 0, flash: 0 };
	let lettersStale = true;

	const locate = (name: ProgramName) => {
		const program = programs[name];
		const found: Record<string, WebGLUniformLocation | null> = {};
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
		for (let i = 0; i < count; i++) {
			const uniform = gl.getActiveUniform(program, i)?.name ?? "";
			found[uniform] = gl.getUniformLocation(program, uniform);
		}
		places[name] = found;
		const stage = gl.getUniformBlockIndex(program, "Stage");
		if (stage !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, stage, 0);
		gl.useProgram(program);
		gl.uniform1i(found.uStudio ?? null, 0);
		gl.uniform1i(found.uLetters ?? null, 1);
		gl.uniform1i(found.uMirror ?? null, 2);
		gl.uniform1i(found.uTable ?? null, 3);
	};

	const makeTextures = () => {
		gl.activeTexture(gl.TEXTURE0);
		gl.bindTexture(gl.TEXTURE_CUBE_MAP, studio);
		gl.texStorage2D(gl.TEXTURE_CUBE_MAP, STUDIO_LEVELS, colorFormat, STUDIO_SIZE, STUDIO_SIZE);
		gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		if (sharper) gl.texParameterf(gl.TEXTURE_CUBE_MAP, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 8);
		gl.activeTexture(gl.TEXTURE1);
		gl.bindTexture(gl.TEXTURE_2D, letters);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.activeTexture(gl.TEXTURE2);
		gl.bindTexture(gl.TEXTURE_2D, mirror);
		gl.activeTexture(gl.TEXTURE3);
		gl.bindTexture(gl.TEXTURE_2D, table);
	};

	const drawFaces = (from: number, to: number) => {
		if (!look) return;
		if (!from) studioStale = false;
		gl.bindVertexArray(plain);
		gl.disable(gl.DEPTH_TEST);
		gl.bindFramebuffer(gl.FRAMEBUFFER, studioFrame);
		gl.useProgram(programs.studio);
		gl.uniform3fv(places.studio.uWall, look.room);
		gl.uniform3fv(places.studio.uTube, look.accent);
		gl.viewport(0, 0, STUDIO_SIZE, STUDIO_SIZE);
		for (let face = from; face < to; face++) {
			gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, studio, 0);
			gl.uniform1i(places.studio.uFace, face);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
	};

	const softenStudio = () => {
		gl.bindVertexArray(plain);
		gl.disable(gl.DEPTH_TEST);
		gl.activeTexture(gl.TEXTURE0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, studioFrame);
		gl.useProgram(programs.soften);
		for (let level = 1; level < STUDIO_LEVELS; level++) {
			const size = STUDIO_SIZE >> level;
			gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_BASE_LEVEL, level - 1);
			gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAX_LEVEL, level - 1);
			gl.uniform1f(places.soften.uTexel, 1 / size);
			gl.viewport(0, 0, size, size);
			for (let face = 0; face < 6; face++) {
				gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, studio, level);
				gl.uniform1i(places.soften.uFace, face);
				gl.drawArrays(gl.TRIANGLES, 0, 3);
			}
		}
		gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_BASE_LEVEL, 0);
		gl.texParameteri(gl.TEXTURE_CUBE_MAP, gl.TEXTURE_MAX_LEVEL, STUDIO_LEVELS - 1);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	};

	const loadLetters = () => {
		if (!printLetters || !frame) return;
		const sheet = printLetters(frame.mirrored);
		gl.activeTexture(gl.TEXTURE1);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
		gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
		gl.generateMipmap(gl.TEXTURE_2D);
		lettersStale = false;
	};

	const sizeMirror = (view: Frame) => {
		const third = Math.min(1, view.bufferWidth / view.width) / 3;
		const wide = Math.max(8, Math.round(view.width * third));
		const high = Math.max(8, Math.round(view.height * third));
		if (mirrorWide === wide && mirrorHigh === high) return;
		mirrorWide = wide;
		mirrorHigh = high;
		gl.activeTexture(gl.TEXTURE2);
		gl.texImage2D(gl.TEXTURE_2D, 0, colorFormat, wide, high, 0, gl.RGBA, deep ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindRenderbuffer(gl.RENDERBUFFER, mirrorDepth);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, wide, high);
		gl.bindFramebuffer(gl.FRAMEBUFFER, mirrorFrame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, mirror, 0);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, mirrorDepth);
		gl.activeTexture(gl.TEXTURE3);
		gl.texImage2D(gl.TEXTURE_2D, 0, colorFormat, wide, high, 0, gl.RGBA, deep ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.bindFramebuffer(gl.FRAMEBUFFER, tableFrame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, table, 0);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	};

	const packLook = (scene: Look) => {
		put("room", 0, scene.room[0], scene.room[1], scene.room[2], scene.power);
		put("base", 0, scene.base[0], scene.base[1], scene.base[2], scene.falloff);
		put("metal", 0, scene.metal[0] * 0.92, scene.metal[1] * 0.92, scene.metal[2] * 0.92, scene.blur);
		put("card", 0, -5.2, 0.05, 1.7, 0);
		put("card", 1, 4.2, 0, 3.3, 0);
		put("card", 2, 0, 3.7, 0, 0);
		put("paper", 0, scene.paper[0], scene.paper[1], scene.paper[2], 0);
		put("ink", 0, scene.ink[0], scene.ink[1], scene.ink[2], 0);
	};

	const packView = (view: Frame, camera: Camera, flash: number) => {
		if (!viewStale && camera.yaw === seen.yaw && camera.pitch === seen.pitch && flash === seen.flash) return;
		viewStale = false;
		seen.yaw = camera.yaw;
		seen.pitch = camera.pitch;
		seen.flash = flash;
		const cy = Math.cos(camera.yaw);
		const sy = Math.sin(camera.yaw);
		const cp = Math.cos(camera.pitch);
		const sp = Math.sin(camera.pitch);
		put("lens", 0, view.width / 2 / view.unit / DISTANCE, view.height / 2 / view.unit / DISTANCE, 1 - (2 * view.x) / view.width, (2 * view.y) / view.height - 1);
		put("eye", 0, sy * cp * DISTANCE, AIM + sp * DISTANCE, cy * cp * DISTANCE, flash);
		put("ahead", 0, -sy * cp, -sp, -cy * cp, 0);
		put("right", 0, cy, 0, -sy, 0);
		put("up", 0, -sy * sp, cp, -cy * sp, 0);
		put("pool", 0, 0, 0, 0, 1.15);
	};

	const packDrop = ({ at, axis, radius, blend, modes }: Drop, row: number) => {
		putVec("drops", row * 3, at, radius);
		putVec("drops", row * 3 + 1, axis, blend);
		putVec("drops", row * 3 + 2, modes, 0);
	};

	const packThread = ({ foot, tip, bend, flare, waist, knob }: Thread, row: number) => {
		putVec("threads", row * 3, foot, flare);
		putVec("threads", row * 3 + 1, tip, waist);
		putVec("threads", row * 3 + 2, bend, knob);
	};

	const packPool = (metal: LiquidMetal) => {
		const { pool } = metal;
		const high = metal.poolHigh();
		block[starts.pool] = pool.x;
		block[starts.pool + 1] = 0.806 * high;
		block[starts.pool + 2] = pool.z;
		block[starts.poolSize] = metal.poolWide();
		block[starts.poolSize + 1] = high;
		putVec("lobes", 0, pool.lobes, pool.lobes[3]);
	};

	const packRing = (ring: Ring, row: number) => {
		const at = starts.rings + row * 8;
		block[at] = ring.x;
		block[at + 1] = ring.z;
		block[at + 2] = ring.radius;
		block[at + 3] = ring.height;
		block[at + 4] = ring.waves;
		block[at + 5] = ring.narrow;
	};

	const packMetal = (metal: LiquidMetal) => {
		const { drops, rings, beads } = metal;
		packPool(metal);
		let linked = 0;
		let threads = 0;
		for (let i = 0; i < drops.length; i++) {
			const drop = drops[i];
			if (drop.thread.state !== "none") packThread(drop.thread, threads++);
			if (drop.radius > 0.01 && drop.blend > 0.004) packDrop(drop, linked++);
		}
		let count = linked;
		for (let i = 0; i < drops.length; i++) if (drops[i].radius > 0.01 && drops[i].blend <= 0.004) packDrop(drops[i], count++);
		let ringCount = 0;
		for (let i = 0; i < rings.length; i++) if (rings[i].height) packRing(rings[i], ringCount++);
		for (let i = 0; i < beads.length; i++) putVec("beads", i, beads[i].at, beads[i].radius);
		put("counts", 0, count, threads, ringCount, beads.length);
		block[starts.linked] = linked;
		block[starts.linked + 1] = beads.length < MIRRORED_BEADS ? beads.length : MIRRORED_BEADS;
		block[starts.linked + 2] = echo;
		drawn.drops = count;
		drawn.threads = threads;
		drawn.beads = beads.length;
	};

	const drawMesh = (name: MeshName, instances: number) => {
		if (!instances) return;
		const { vao, count, columns, rows } = meshes[name];
		gl.uniform3i(places[coat].uMesh, columns, rows, KINDS[name]);
		gl.bindVertexArray(vao);
		gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, instances);
	};

	gl.enable(gl.CULL_FACE);

	const drawMirror = (view: Frame) => {
		sizeMirror(view);
		gl.enable(gl.DEPTH_TEST);
		gl.bindFramebuffer(gl.FRAMEBUFFER, mirrorFrame);
		gl.viewport(0, 0, mirrorWide, mirrorHigh);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		gl.useProgram(programs[coat]);
		gl.uniform1f(places[coat].uFlip, -1);
		drawMesh("mirrored", 1 + drawn.threads + drawn.drops);
		gl.activeTexture(gl.TEXTURE2);
		gl.generateMipmap(gl.TEXTURE_2D);
	};

	const drawTable = () => {
		gl.disable(gl.DEPTH_TEST);
		gl.bindVertexArray(plain);
		gl.bindFramebuffer(gl.FRAMEBUFFER, tableFrame);
		gl.useProgram(programs.table);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		gl.useProgram(programs.room);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const drawBeadsOnTable = () => {
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.useProgram(programs.shadow);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drawn.beads);
		gl.useProgram(programs[coat]);
		drawMesh("bead", drawn.beads);
		gl.disable(gl.BLEND);
	};

	const drawStage = () => {
		gl.enable(gl.DEPTH_TEST);
		gl.useProgram(programs[coat]);
		gl.uniform1f(places[coat].uFlip, 1);
		drawMesh("pool", 1);
		drawMesh("drop", drawn.drops);
		drawMesh("thread", drawn.threads);
		drawMesh("bead", drawn.beads);
	};

	const unlinked = new Set<ProgramName>(names);
	let fence: WebGLSync | null = null;
	let warm = 0;
	let shownAt = 0;
	let linkedAt = 0;

	const link = () => {
		for (const name of unlinked) {
			const program = programs[name];
			if (parallel && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) continue;
			if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
				if (gl.isContextLost()) return true;
				console.warn(name, gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
				if (name !== "metal") return false;
				unlinked.delete(name);
				warmUp.length = quickSteps;
				continue;
			}
			locate(name);
			unlinked.delete(name);
			linkedAt = performance.now();
		}
		return true;
	};

	const touchPrograms = (target: WebGLFramebuffer | null, touched: ProgramName[]) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		gl.bindVertexArray(plain);
		gl.viewport(0, 0, 1, 1);
		for (const name of touched) {
			gl.useProgram(programs[name]);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		}
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	};

	const touchMetal = (target: WebGLFramebuffer | null, name: typeof coat) => {
		const before = coat;
		coat = name;
		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		gl.viewport(0, 0, 1, 1);
		gl.useProgram(programs[name]);
		drawMesh("mirrored", 1);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		if (target) coat = before;
	};

	const warmUp: { needs: ProgramName[]; run: () => void }[] = [
		{ needs: [], run: makeTextures },
		{ needs: ["studio"], run: () => drawFaces(0, 3) },
		{ needs: [], run: () => drawFaces(3, 6) },
		{ needs: ["soften"], run: softenStudio },
		{ needs: [], run: loadLetters },
		{ needs: [], run: () => frame && sizeMirror(frame) },
		{ needs: ["table", "room", "shadow"], run: () => touchPrograms(tableFrame, ["table", "shadow"]) },
		{ needs: [], run: () => touchPrograms(null, ["room"]) },
		{ needs: ["quick"], run: () => touchMetal(mirrorFrame, "quick") },
		{ needs: [], run: () => touchMetal(null, "quick") },
		{ needs: ["metal"], run: () => touchMetal(mirrorFrame, "metal") },
		{ needs: [], run: () => touchMetal(null, "metal") },
	];
	const quickSteps = warmUp.length - 2;

	const standing = (whole: boolean) => {
		if (warm === warmUp.length) return coat === "metal" && shownAt && echo < 1 ? ("quick" as const) : ("whole" as const);
		return warm >= quickSteps && !whole && (shownAt || unlinked.has("metal")) ? ("quick" as const) : ("compiling" as const);
	};

	const watchDriver = () => {
		fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
	};
	if (!parallel) watchDriver();

	const takeStep = () => {
		const { needs, run } = warmUp[warm];
		if (needs.some((name) => unlinked.has(name))) return;
		if (shownAt && performance.now() < Math.max(linkedAt + DRIVER_NEEDS, shownAt + FIRST_CALM)) return;
		run();
		warm++;
		if (parallel) watchDriver();
	};

	return {
		gl,
		prepare(whole: boolean) {
			if (warm === warmUp.length) return standing(whole);
			if (gl.isContextLost() || !look || !frame) return "compiling" as const;
			const busy = fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED;
			if (!busy) {
				gl.deleteSync(fence);
				fence = null;
				if (unlinked.size && !link()) return "failed" as const;
				if (warm < warmUp.length) takeStep();
			}
			return standing(whole);
		},
		setLook(next: Look) {
			studioStale = true;
			look = next;
			packLook(next);
		},
		setLetters(print: (mirrored: boolean) => TexImageSource) {
			printLetters = print;
			lettersStale = true;
		},
		resize(next: Frame) {
			viewStale = true;
			lettersStale ||= next.mirrored !== frame?.mirrored;
			frame = next;
		},
		rehearse: packMetal,
		draw(metal: LiquidMetal, camera: Camera) {
			if (!look || !frame) return;
			if (coat === "metal") echo = shownAt ? Math.min(echo + 1 / ECHO_FRAMES, 1) : 1;
			shownAt ||= performance.now();
			if (studioStale) {
				drawFaces(0, 6);
				softenStudio();
			}
			if (lettersStale) loadLetters();
			if (canvas.width !== frame.bufferWidth || canvas.height !== frame.bufferHeight) {
				canvas.width = frame.bufferWidth;
				canvas.height = frame.bufferHeight;
			}
			packView(frame, camera, metal.flash);
			packMetal(metal);
			gl.bufferSubData(gl.UNIFORM_BUFFER, 0, block);
			drawMirror(frame);
			drawTable();
			if (drawn.beads) drawBeadsOnTable();
			drawStage();
		},
		dispose() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

export type Engine = NonNullable<ReturnType<typeof createEngine>>;
