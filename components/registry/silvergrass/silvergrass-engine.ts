import type { Metrics } from "@/hooks/use-animation-loop";
import { COARSE_ROWS, FINE_ROWS, IN_FOCUS, KINDS, STRAND_FLOATS, growPlume, plantField } from "./silvergrass-field";
import { GEESE } from "./silvergrass-geese";
import { RAYED, SEAS } from "./silvergrass-moon";
import * as shaders from "./silvergrass-shaders";
import { WAKE } from "./silvergrass-wake";

const UNIT = { uNoise: 0, uRaw: 1, uAtlas: 2, uSoft: 3, uMoonFace: 4, uVeil: 5, uStraw: 6, uWake: 7 };
type Picture = keyof typeof UNIT;
type StageRow = (typeof shaders.STAGE_ROWS)[number];

const SEEDS = 140;
const FAR = 13;

export function createEngine(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");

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
	const pass = {
		noise: build(shaders.SCREEN, shaders.NOISE),
		comb: build(shaders.COMB, shaders.COMB_INK),
		finish: build(shaders.SCREEN, shaders.FINISH),
		soften: build(shaders.SCREEN, shaders.SOFTEN),
		straw: build(shaders.STRAW, shaders.STRAW_INK),
		moon: build(shaders.SCREEN, shaders.MOON),
		veil: build(shaders.SCREEN, shaders.VEIL),
		sky: build(shaders.SCREEN, shaders.SKY),
		goose: build(shaders.GOOSE, shaders.GOOSE_INK),
		ground: build(shaders.GROUND, shaders.GROUND_INK),
		strand: build(shaders.STRAND, shaders.STRAND_INK),
		seed: build(shaders.SEED, shaders.STRAND_INK),
	};
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const areBuilt = (programs: WebGLProgram[]) =>
		fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || programs.every((program) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));

	const stage = new Float32Array(shaders.STAGE_ROWS.length * 4);
	const block = gl.createBuffer();
	gl.bindBuffer(gl.UNIFORM_BUFFER, block);
	gl.bufferData(gl.UNIFORM_BUFFER, stage.byteLength, gl.DYNAMIC_DRAW);
	gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, block);

	const bare = gl.createVertexArray();
	const target = gl.createFramebuffer();
	const textures: Partial<Record<Picture, WebGLTexture>> = {};
	const field = { points: gl.createBuffer(), ranges: [0, 0, 0, 0], arrays: [gl.createVertexArray(), gl.createVertexArray(), gl.createVertexArray()] };
	const spotAt: Record<string, WebGLUniformLocation | null> = {};

	const addTexture = (name: Picture, format: number, width: number, height: number, mipped: boolean, wrap: number) => {
		const texture = gl.createTexture() as WebGLTexture;
		textures[name] = texture;
		gl.activeTexture(gl.TEXTURE0 + UNIT[name]);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texStorage2D(gl.TEXTURE_2D, mipped ? Math.floor(Math.log2(Math.max(width, height))) + 1 : 1, format, width, height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
	};
	const at = (program: WebGLProgram, name: string) => gl.getUniformLocation(program, name);

	const fillAll = () => gl.drawArrays(gl.TRIANGLES, 0, 3);
	const bake = function* (name: Picture, program: WebGLProgram, width: number, height: number, wrap: number, bands = 1, paint: (band: number) => void = fillAll) {
		addTexture(name, gl.RGBA8, width, height, true, wrap);
		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[name] ?? null, 0);
		gl.enable(gl.SCISSOR_TEST);
		for (let band = 0; band < bands; band++) {
			if (band) yield;
			gl.viewport(0, 0, width, height);
			gl.scissor(0, (band * height) / bands, width, height / bands);
			gl.useProgram(program);
			gl.bindVertexArray(bare);
			paint(band);
		}
		gl.disable(gl.SCISSOR_TEST);
		gl.activeTexture(gl.TEXTURE0 + UNIT[name]);
		gl.generateMipmap(gl.TEXTURE_2D);
		yield;
	};

	const layOver = (paint: () => void) => {
		gl.clearColor(0, 0, 0, 0);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		paint();
		gl.disable(gl.BLEND);
	};
	const layStraw = () => gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 6, shaders.STRAWS * 4);
	const combPlumes = (plumes: ReturnType<typeof growPlume>[], row: number) => {
		const { columns, rows, width, height } = shaders.SHEET;
		const wide = width / columns;
		const tall = height / rows;
		plumes.forEach((plume, kind) => {
			if (Math.floor(kind / columns) !== row) return;
			const x = (kind % columns) * wide;
			gl.viewport(x, row * tall, wide, tall);
			gl.scissor(x, row * tall, wide, tall);
			gl.uniform4fv(at(pass.comb, "uRaceme"), plume.racemes);
			gl.uniform4fv(at(pass.comb, "uFrame"), plume.frame);
			gl.uniform1ui(at(pass.comb, "uKind"), kind);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, shaders.STROKES);
		});
	};

	const bindTextures = (program: WebGLProgram) => {
		gl.useProgram(program);
		for (const [name, unit] of Object.entries(UNIT)) gl.uniform1i(at(program, name), unit);
	};
	const prepare = function* (programs: WebGLProgram[]) {
		while (!areBuilt(programs)) yield;
		const broken = programs.find((program) => !gl.getProgramParameter(program, gl.LINK_STATUS));
		if (broken && !gl.isContextLost()) {
			console.warn(gl.getProgramInfoLog(broken));
			for (const shader of gl.getAttachedShaders(broken) ?? []) console.warn(gl.getShaderInfoLog(shader));
			return false;
		}
		programs.forEach(bindTextures);
		return true;
	};
	const fit = ({ bufferWidth, bufferHeight }: Metrics) => {
		if (canvas.width !== bufferWidth) canvas.width = bufferWidth;
		if (canvas.height !== bufferHeight) canvas.height = bufferHeight;
	};

	const start = function* (size: Metrics): Generator<undefined, "ready" | "failed"> {
		const { noise, comb, finish, soften, straw, veil, ...late } = pass;
		const { width, height, rows } = shaders.SHEET;
		const slanted = gl.getExtension("EXT_texture_filter_anisotropic");
		if (!(yield* prepare([noise, comb, finish, soften, straw, veil]))) return "failed";
		fit(size);
		addTexture("uWake", gl.RG32F, WAKE.columns, WAKE.rows, false, gl.REPEAT);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
		yield;

		const plumes = Array.from({ length: KINDS }, (_, kind) => growPlume(kind));
		const frames = plumes.flatMap((plume) => plume.frame);
		yield* bake("uRaw", comb, width, height, gl.CLAMP_TO_EDGE, rows, (row) => layOver(() => combPlumes(plumes, row)));
		yield* bake("uAtlas", finish, width, height, gl.CLAMP_TO_EDGE, 2);
		gl.deleteTexture(textures.uRaw ?? null);
		gl.useProgram(soften);
		gl.uniform4fv(at(soften, "uFrames"), frames);
		yield* bake("uSoft", soften, shaders.SOFT_SHEET, shaders.SOFT_SHEET, gl.CLAMP_TO_EDGE);

		gl.useProgram(noise);
		gl.uniform1i(at(noise, "uOctaves"), 4);
		yield* bake("uNoise", noise, 256, 256, gl.REPEAT);
		yield* bake("uVeil", veil, 1024, 512, gl.REPEAT);
		yield* bake("uStraw", straw, 1024, 1024, gl.REPEAT, 1, () => layOver(layStraw));
		if (slanted) gl.texParameterf(gl.TEXTURE_2D, slanted.TEXTURE_MAX_ANISOTROPY_EXT, 8);

		if (!(yield* prepare(Object.values(late)))) return "failed";
		gl.useProgram(late.strand);
		const fine = plumes.flatMap((plume) => plume.hull.slice(0, FINE_ROWS * 4));
		const coarse = plumes.flatMap((plume) => plume.hull.slice(FINE_ROWS * 4));
		gl.uniform4fv(at(late.strand, "uHull"), [...fine, ...coarse]);
		gl.uniform4fv(at(late.strand, "uFrames"), frames);
		spotAt.uAtlas = at(late.strand, "uAtlas");
		spotAt.uHeadRows = at(late.strand, "uHeadRows");
		spotAt.uGeese = at(late.goose, "uGeese");

		gl.useProgram(late.moon);
		gl.uniform3i(at(late.moon, "uMany"), SEAS.length, RAYED.length, 18);
		yield* bake("uMoonFace", late.moon, shaders.MOON_SIZE, shaders.MOON_SIZE, gl.CLAMP_TO_EDGE, 4);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		return "ready";
	};
	let starting: ReturnType<typeof start> | null = null;
	let state: "starting" | "ready" | "failed" = "starting";

	const drawStrands = (range: number, headRows: number, sheet: number) => {
		gl.uniform1i(spotAt.uHeadRows, headRows);
		gl.uniform1i(spotAt.uAtlas, sheet);
		gl.bindVertexArray(field.arrays[range]);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (headRows + (headRows === COARSE_ROWS ? 2 : 3)) * 2, field.ranges[range + 1] - field.ranges[range]);
	};

	return {
		gl,
		state(size: Metrics) {
			if (state !== "starting" || gl.isContextLost()) return state;
			starting ??= start(size);
			const step = starting.next();
			if (step.done) state = step.value;
			return state;
		},
		plant(plumes: number, leaves: number) {
			const strands = plantField(plumes, leaves);
			const count = strands.length / STRAND_FLOATS;
			const deeperThan = (depth: number) => {
				let i = 0;
				while (i < count && strands[i * STRAND_FLOATS + 1] > depth) i++;
				return i;
			};
			field.ranges = [0, deeperThan(FAR), deeperThan(IN_FOCUS), count];
			gl.bindBuffer(gl.ARRAY_BUFFER, field.points);
			gl.bufferData(gl.ARRAY_BUFFER, strands, gl.STATIC_DRAW);
			const stride = STRAND_FLOATS * 4;
			field.arrays.forEach((array, i) => {
				gl.bindVertexArray(array);
				for (const place of [0, 1]) {
					gl.enableVertexAttribArray(place);
					gl.vertexAttribPointer(place, 4, gl.FLOAT, false, stride, field.ranges[i] * stride + place * 16);
					gl.vertexAttribDivisor(place, 1);
				}
			});
		},
		setWake(cells: Float32Array) {
			gl.activeTexture(gl.TEXTURE0 + UNIT.uWake);
			gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, WAKE.columns, WAKE.rows, gl.RG, gl.FLOAT, cells);
		},
		setRow(row: StageRow, x: number, y: number, z: number, w: number) {
			const from = shaders.STAGE_ROWS.indexOf(row) * 4;
			stage[from] = x;
			stage[from + 1] = y;
			stage[from + 2] = z;
			stage[from + 3] = w;
		},
		setPower(row: StageRow, power: number) {
			stage[shaders.STAGE_ROWS.indexOf(row) * 4 + 3] = power;
		},
		draw(size: Metrics, crest: number, hasSeeds: boolean, geese: Float32Array | null) {
			fit(size);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.bindBuffer(gl.UNIFORM_BUFFER, block);
			gl.bufferSubData(gl.UNIFORM_BUFFER, 0, stage);
			gl.disable(gl.BLEND);
			gl.bindVertexArray(bare);
			gl.useProgram(pass.sky);
			const skyFrom = Math.floor((0.5 + 0.5 * crest) * canvas.height);
			gl.scissor(0, skyFrom, canvas.width, canvas.height - skyFrom);
			gl.enable(gl.SCISSOR_TEST);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.disable(gl.SCISSOR_TEST);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			if (geese) {
				gl.useProgram(pass.goose);
				gl.uniform4fv(spotAt.uGeese, geese);
				gl.drawArraysInstanced(gl.TRIANGLES, 0, shaders.GOOSE_CORNERS, GEESE);
			}
			gl.useProgram(pass.ground);
			gl.drawArrays(gl.TRIANGLES, 0, shaders.LAND.columns * shaders.LAND.rows * 6);
			gl.useProgram(pass.strand);
			drawStrands(0, COARSE_ROWS, UNIT.uAtlas);
			drawStrands(1, FINE_ROWS, UNIT.uAtlas);
			if (hasSeeds) {
				gl.useProgram(pass.seed);
				gl.bindVertexArray(bare);
				gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, SEEDS);
				gl.useProgram(pass.strand);
			}
			drawStrands(2, FINE_ROWS, UNIT.uSoft);
		},
		dispose() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
