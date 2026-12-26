import type { Metrics } from "@/hooks/use-animation-loop";
import { BEHIND, FULL_SCREEN, GALAXY, HEAD, LAPS, MILKY_WAY, MOST_STARS, NOISE, NOISE_SIZE, SCENE, SCENE_VERTEX, SEED_SIZE, SHEET, STAR_FRAGMENT, STAR_VERTEX, SWARM, SWARM_SIZE } from "./warp-run-shaders";

const LAMPS = 4000;
const TOWNS = 34;
const UNIT = { uNoise: 0, uStars: 1, uGalaxy: 2, uSwarm: 3, uSeed: 4 };

type Sampler = keyof typeof UNIT;

export function dice(seed: number) {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), state | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

type Dice = ReturnType<typeof dice>;
type Chart = { path: Float32Array; light: Float32Array };

function plantTowns(random: Dice) {
	return Array.from({ length: TOWNS }, (_, i) => {
		const bearing = ((i + 0.8 * random()) / TOWNS) * Math.PI * 2;
		const inland = 0.55 + 0.36 * random();
		return { x: inland * Math.cos(bearing), y: inland * Math.sin(bearing), size: 0.014 + 0.06 * random() ** 3 };
	});
}

function chartLamps({ path, light }: Chart, random: Dice) {
	const towns = plantTowns(random);
	for (let i = 0; i < LAMPS; i++) {
		let at = Math.floor(random() * TOWNS);
		while (random() > towns[at].size / 0.05) at = Math.floor(random() * TOWNS);
		const town = towns[at];
		const next = towns[(at + 1) % TOWNS];
		const travel = random() < 0.22 ? random() ** 1.6 * 0.8 : 0;
		const kind = random();
		const roads = 5 + (at % 4);
		const bearing = at * 2.4 + (Math.floor(random() * roads) / roads) * Math.PI * 2;
		const angle = kind < 0.5 && travel === 0 ? bearing + 0.16 * (random() - 0.5) : random() * Math.PI * 2;
		const away = travel > 0 ? 0.0016 : kind < 0.5 ? town.size * 1.35 * random() ** 0.8 : town.size * 0.3 * random() ** 1.3;
		path[i * 4] = town.x + (next.x - town.x) * travel + away * Math.cos(angle);
		path[i * 4 + 1] = town.y + (next.y - town.y) * travel + away * Math.sin(angle);
		path[i * 4 + 3] = -1;
		const inner = travel > 0 ? 0.6 : 0.35 + 2.6 * Math.exp(-away / (town.size * 0.16));
		light[i * 2] = 0.022 * inner * Math.max(random(), 1e-3) ** -0.75;
		light[i * 2 + 1] = random() < 0.7 ? 2700 + 900 * random() : 4300 + 1500 * random();
	}
}

function heatOf(kind: number, share: number) {
	if (kind < 0.34) return 3300 + 1500 * share;
	if (kind < 0.62) return 5000 + 1900 * share;
	return 7600 + 9000 * share * share;
}

function chartStars({ path, light }: Chart, random: Dice) {
	for (let i = LAMPS; i < LAMPS + MOST_STARS; i++) {
		const luck = Math.max(random(), 1e-5);
		if (i % 7 < 3) {
			const angle = 2.07 + (random() < 0.86 ? 0.56 : 1) * (random() * 2 - 1) * Math.PI;
			const widest = random() < 0.86 ? 0.74 - 0.5 * random() ** 2 : -0.6;
			const cos = 1 - random() * (1 - widest);
			const sin = Math.sqrt(1 - cos * cos);
			path[i * 4] = Math.cos(angle) * sin;
			path[i * 4 + 1] = Math.sin(angle) * sin;
			path[i * 4 + 2] = cos;
			light[i * 2] = Math.min(0.016 * luck ** -0.9, 60);
		} else {
			const angle = random() * Math.PI * 2;
			const miss = 0.06 + 0.82 * Math.sqrt(random());
			const span = Math.sqrt(1 - miss * miss) + BEHIND * miss;
			path[i * 4] = Math.cos(angle) * miss;
			path[i * 4 + 1] = Math.sin(angle) * miss;
			path[i * 4 + 2] = random();
			path[i * 4 + 3] = Math.round(LAPS / span);
			light[i * 2] = Math.min(0.0013 * luck ** -1.08, 3);
		}
		light[i * 2 + 1] = heatOf(random(), random());
	}
}

type SkyState = "compiling" | "ready" | "failed";

export type Sky = {
	state(): SkyState;
	draw(size: Metrics, sheet: Float32Array, stars: number): void;
	dispose(): void;
};

export function createSky(canvas: HTMLCanvasElement): Sky | null {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;

	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const smallFloat = Boolean(gl.getExtension("EXT_color_buffer_float"));
	const halfFloat = smallFloat || Boolean(gl.getExtension("EXT_color_buffer_half_float"));
	const deep = halfFloat ? gl.RGBA16F : gl.RGBA8;
	const small = smallFloat ? gl.R11F_G11F_B10F : deep;

	const build = (vertex: string, fragment: string) => {
		const program = gl.createProgram() as WebGLProgram;
		for (const [kind, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(kind) as WebGLShader;
			gl.shaderSource(shader, halfFloat ? source : source.replace(HEAD, `${HEAD}#define EIGHT_BITS\n`));
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		return program;
	};
	const noise = build(FULL_SCREEN, NOISE);
	const milkyWay = build(FULL_SCREEN, MILKY_WAY);
	const swarm = build(FULL_SCREEN, SWARM);
	const scene = build(SCENE_VERTEX, SCENE);
	const stars = build(STAR_VERTEX, STAR_FRAGMENT);
	const programs = [noise, milkyWay, swarm, scene, stars];
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	let state: SkyState = "compiling";

	const block = gl.createBuffer();
	gl.bindBuffer(gl.UNIFORM_BUFFER, block);
	gl.bufferData(gl.UNIFORM_BUFFER, SHEET.length * 4, gl.DYNAMIC_DRAW);
	gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, block);
	gl.blendFunc(gl.ONE, halfFloat ? gl.ONE : gl.ONE_MINUS_SRC_COLOR);
	gl.clearColor(0, 0, 0, 0);

	const shapes = gl.createVertexArray();
	const buffers = [gl.createBuffer(), gl.createBuffer()];
	const target = gl.createFramebuffer();
	const textures = new Map<Sampler, WebGLTexture | null>();

	const hang = (name: Sampler, format: number, width: number, height: number, levels = 1) => {
		gl.deleteTexture(textures.get(name) ?? null);
		textures.set(name, gl.createTexture());
		gl.activeTexture(gl.TEXTURE0 + UNIT[name]);
		gl.bindTexture(gl.TEXTURE_2D, textures.get(name) ?? null);
		gl.texStorage2D(gl.TEXTURE_2D, levels, format, width, height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, levels > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, levels > 1 ? gl.LINEAR : gl.NEAREST);
	};
	const aimAt = (name: Sampler, width: number, height: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, target);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures.get(name) ?? null, 0);
		gl.viewport(0, 0, width, height);
	};
	const bake = (name: Sampler, program: WebGLProgram, width: number, height: number) => {
		aimAt(name, width, height);
		gl.useProgram(program);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
		gl.generateMipmap(gl.TEXTURE_2D);
	};

	const loadChart = () => {
		const chart = { path: new Float32Array((LAMPS + MOST_STARS) * 4), light: new Float32Array((LAMPS + MOST_STARS) * 2) };
		const random = dice(11);
		chartLamps(chart, random);
		chartStars(chart, random);
		gl.bindVertexArray(shapes);
		[chart.path, chart.light].forEach((data, slot) => {
			gl.bindBuffer(gl.ARRAY_BUFFER, buffers[slot]);
			gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
			gl.enableVertexAttribArray(slot);
			gl.vertexAttribPointer(slot, data.length / (LAMPS + MOST_STARS), gl.FLOAT, false, 0, 0);
			gl.vertexAttribDivisor(slot, 1);
		});
	};
	const sowSeed = () => {
		const random = dice(5);
		const specks = new Uint8Array(SEED_SIZE * SEED_SIZE * 4);
		for (let i = 0; i < specks.length; i++) specks[i] = random() * 256;
		hang("uSeed", gl.RGBA8, SEED_SIZE, SEED_SIZE);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, SEED_SIZE, SEED_SIZE, gl.RGBA, gl.UNSIGNED_BYTE, specks);
	};
	const connect = () => {
		const broken = programs.find((program) => !gl.getProgramParameter(program, gl.LINK_STATUS));
		if (gl.isContextLost()) return;
		if (broken) {
			console.warn(gl.getProgramInfoLog(broken));
			for (const shader of gl.getAttachedShaders(broken) ?? []) console.warn(gl.getShaderInfoLog(shader));
			state = "failed";
			return;
		}
		for (const program of programs) {
			gl.useProgram(program);
			for (const [name, unit] of Object.entries(UNIT)) gl.uniform1i(gl.getUniformLocation(program, name), unit);
		}
		for (const program of [scene, stars]) gl.uniformBlockBinding(program, gl.getUniformBlockIndex(program, "Flight"), 0);
	};
	const bakeNoise = () => {
		hang("uNoise", gl.RGBA8, NOISE_SIZE, NOISE_SIZE, 10);
		bake("uNoise", noise, NOISE_SIZE, NOISE_SIZE);
	};
	const bakeGalaxy = () => {
		hang("uGalaxy", small, GALAXY.width, GALAXY.height, 4);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		bake("uGalaxy", milkyWay, GALAXY.width, GALAXY.height);
	};

	const bakeSwarm = () => {
		hang("uSwarm", gl.R8, SWARM_SIZE, SWARM_SIZE, 8);
		bake("uSwarm", swarm, SWARM_SIZE, SWARM_SIZE);
	};

	const compiled = () =>
		fence
			? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED
			: !parallel || programs.every((program) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));
	const chores = [loadChart, sowSeed, connect, bakeNoise, bakeGalaxy, bakeSwarm];

	return {
		state() {
			if (state !== "compiling" || gl.isContextLost()) return state;
			if (chores[0] === connect && !compiled()) return state;
			chores.shift()?.();
			if (state === "compiling" && chores.length === 0) state = "ready";
			return state;
		},
		draw({ bufferWidth, bufferHeight }, sheet, count) {
			const resized = canvas.width !== bufferWidth || canvas.height !== bufferHeight;
			if (resized) {
				canvas.width = bufferWidth;
				canvas.height = bufferHeight;
			}
			if (resized || !textures.has("uStars")) {
				hang("uStars", small, bufferWidth, bufferHeight);
				aimAt("uStars", bufferWidth, bufferHeight);
			}
			gl.bufferSubData(gl.UNIFORM_BUFFER, 0, sheet);
			gl.bindFramebuffer(gl.FRAMEBUFFER, target);
			gl.clear(gl.COLOR_BUFFER_BIT);
			gl.enable(gl.BLEND);
			gl.useProgram(stars);
			gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, LAMPS + count);
			gl.disable(gl.BLEND);
			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.useProgram(scene);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
		dispose() {
			if (gl.isBuffer(block)) {
				for (const program of programs) gl.deleteProgram(program);
				for (const buffer of [...buffers, block]) gl.deleteBuffer(buffer);
				for (const texture of textures.values()) gl.deleteTexture(texture);
				gl.deleteFramebuffer(target);
				gl.deleteVertexArray(shapes);
			}
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
