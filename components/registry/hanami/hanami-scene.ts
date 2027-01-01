import type { Metrics } from "@/hooks/use-animation-loop";
import { BENCH_STRIDE, BLADES, FALLEN, TUFTS, bindBouquets, bladeMesh, buildBench, lensFor, petalDisc, seedLawn, strewPetals, type Box } from "./hanami-parts";
import { MOST_PETALS, POSE, createFlock } from "./hanami-petals";
import * as ink from "./hanami-shaders";
import { DAPPLE_MIDDLE, DAPPLE_REACH, GROVE_HIGH, GROVE_LONG, SHADE, SLOT, STAGE_LENGTH, SUN, type Slot } from "./hanami-shaders";
import { BLOSSOM_STRIDE, FIRST_LEAF, TAU, clamp, cross, dice, mix, smooth, unit, type Shade, type Vector } from "./hanami-tree";
import { BARK_STRIDE, growTree, type Tree } from "./hanami-wood";

export type HanamiWeather = "clear" | "breezy" | "overcast" | "storm";
export type Light = [number, number, number];

export interface Look {
	blossom: Light;
	leaf: Light;
	sky: Light;
	bloomAmount: number;
	leafAmount: number;
	fallingPetals: number;
	windSpeed: number;
	windDirection: number;
	weather: HanamiWeather;
	cameraDistance: number;
	lean: number;
	seed: number;
	still: boolean;
	paused: boolean;
}

export interface Scene {
	gl?: WebGL2RenderingContext;
	state(): "compiling" | "ready" | "failed";
	isGrowing(): boolean;
	resize(box: Box): void;
	show(look: Look): void;
	grab(x: number, y: number): void;
	turn(yaw: number, pitch: number): void;
	release(onPurpose: boolean): void;
	undo(): void;
	step(yaw: number, pitch: number): void;
	point(x: number, y: number): void;
	leave(): void;
	tremble(): void;
	shake(): void;
	draw(dt: number): boolean;
}

interface Weather {
	wind: number;
	rain: number;
	petals: number;
	yonder: number;
	cloud: number;
	haze: number;
	glare: number;
	gray: number;
	dark: number;
	sunlight: Light;
	skylight: Light;
}

const WEATHER: Record<HanamiWeather, Weather> = {
	clear: { wind: 1, rain: 0, petals: 1, yonder: 1, cloud: 0.24, haze: 0.0052, glare: 1, gray: 0, dark: 0, sunlight: [3.6, 3.3, 2.95], skylight: [0.45, 0.47, 0.56] },
	breezy: { wind: 1.8, rain: 0, petals: 1.4, yonder: 1, cloud: 0.55, haze: 0.0042, glare: 0.8, gray: 0.1, dark: 0, sunlight: [2.8, 2.7, 2.45], skylight: [0.4, 0.41, 0.5] },
	overcast: { wind: 1.3, rain: 0, petals: 1, yonder: 0.7, cloud: 0.95, haze: 0.01, glare: 0.5, gray: 0.75, dark: 0.08, sunlight: [0.5, 0.5, 0.52], skylight: [0.7, 0.68, 0.69] },
	storm: { wind: 5, rain: 1, petals: 4, yonder: 0.2, cloud: 1, haze: 0.012, glare: 0.12, gray: 0.5, dark: 0.955, sunlight: [0.16, 0.17, 0.18], skylight: [0.45, 0.5, 0.54] },
};
const LEVELS = ["wind", "rain", "petals", "yonder", "cloud", "haze", "glare", "gray", "dark"] as const;
const LIGHTS = ["sunlight", "skylight"] as const;
const HORIZON: Light = [1.76, 1.32, 1.12];
const MOONLIGHT: Light = [0.2, 0.27, 0.42];
const NIGHTLIGHT: Light = [0.2, 0.26, 0.4];
const LAMPLIGHT: Light = [1.28, 0.9, 0.68];

const MOST_LINKING = 4;
const LOOKUP_MS = 4;
const GROW_MS = 9;
const GROW_MS_ALONE = 4;
const REGROW_MS = 5;
const TURF_STRIPS = 8;
const MOST_PIXELS = 3.7e6;
const FEWER_PIXELS = 2.1e6;
const SLOW_FRAME = 0.02;
const QUICK_FRAME = 0.018;
const SLOWEST_FRAME = 0.06;
const FRAMES_TO_JUDGE = 50;
const FRAMES_OF_CHANGE = 10;
const QUICK_ROUNDS = 4;
const MOST_TRIES = 2;
const DEGREE = Math.PI / 180;
const EYE_HEIGHT = 1.6;
const LOWEST_PITCH = -0.1;
const HIGHEST_PITCH = 0.3;
const FASTEST_IN_HAND = 4;
const FASTEST_THROW = 1.9;
const FASTEST_BY_KEY = 1.1;
const FASTEST_NOD = 0.8;
const ARRIVAL = 2.8;
const BUDS_WAIT = 0.35;
const OPENING_TAKES = 1.9;
const FINISHED = 99;
const CHANGE_LASTS = 5;
const HARDEST_PUSH = 1;
const STROKE = 15;
const WIDEST_PART = 1.2;
const SWAY_REPEATS_AFTER = 20 * Math.PI;
const DRIFT_REPEATS_AFTER = 5000 / 3;
const BREATHS = 252 * TAU / DRIFT_REPEATS_AFTER;
const WIND_REPEATS_AFTER = 800;
const MOST_DROPS = 900;
const CALM = { clock: 0, day: 0, driftX: 0, driftZ: 0, pace: 0, gust: 0, squall: 0, shake: 0, jolt: 0, galeX: 0, galeZ: 0 };
const GUSTY = { clock: 0.1, day: 0.1, driftX: 0.1, driftZ: 0.1, pace: 0.9, gust: 0.1, squall: 0.9, shake: 0.9, jolt: 0.1, galeX: 0.5, galeZ: -0.5 };
const REHEARSED_FRAMES = 1200;
const BINS = 512;
const DEEPEST = 24;
const SORT_AFTER = 0.6;
const FRAMES_BETWEEN_SORTS = 24;
const CARD_CORNERS = 6;
const CLUSTER_WORDS = BLOSSOM_STRIDE / 4;
const WORDS = { right: -0.28, bottom: -0.3 };
const UNIT = { uGrain: 0, uYoung: 1, uOld: 2, uForm: 3, uDye: 4, uDapple: 5, uGrove: 6, uFar: 7, uTurf: 8, uHide: 9 };
const LOOPS = { uOctaves: 5, uMarks: 9, uBlades: 36, uPetals: 27 };
const FIXED: Record<string, number> = { ...UNIT, ...LOOPS };

type Amounts = Pick<Look, "bloomAmount" | "leafAmount">;
const BARE: Amounts = { bloomAmount: -1, leafAmount: -1 };
const FAR_BANK: Amounts = { bloomAmount: 1, leafAmount: 0 };
type Uniform = "uToward" | "uAge" | "uDyed";
type Pass = { program: WebGLProgram; vertex: string; fragment: string; at: Partial<Record<Uniform, WebGLUniformLocation>> };
type Target = { texture: WebGLTexture; unit: number; frame: WebGLFramebuffer; width: number; height: number; sharp: number; format: number };
type ProvokingVertex = { provokingVertexWEBGL(convention: number): void; FIRST_VERTEX_CONVENTION_WEBGL: number };

export const isNight = ([r, g, b]: Light) => r + g + b < 0.36;
export const richer = (color: Light, palest: number) => {
	const most = Math.max(...color, 1e-4);
	const power = clamp(Math.log(palest) / Math.log(Math.min(...color) / most), 1, 9);
	return color.map((v) => most * (v / most) ** power);
};
const follow = (rate: number, dt: number) => 1 - Math.exp(-rate * dt);
const approach = (from: number, to: number, share: number) => (Math.abs(to - from) < 1e-3 ? to : from + (to - from) * share);
const limit = (value: number, most: number) => clamp(value, -most, most);

const fitting = ({ bufferWidth, bufferHeight }: Metrics, most: number) => {
	const share = Math.min(Math.sqrt(most / (bufferWidth * bufferHeight)), 1);
	return { width: Math.round(bufferWidth * share), height: Math.round(bufferHeight * share) };
};

export function createScene(canvas: HTMLCanvasElement, box: Box): Scene | null {
	const size = fitting(box, MOST_PIXELS);
	canvas.width = size.width;
	canvas.height = size.height;
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: true, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const stretch = gl.getExtension("EXT_texture_filter_anisotropic");
	const provoking = gl.getExtension("WEBGL_provoking_vertex") as ProvokingVertex | null;
	provoking?.provokingVertexWEBGL(provoking.FIRST_VERTEX_CONVENTION_WEBGL);

	const build = (vertex: string, fragment: string): Pass => ({ program: gl.createProgram(), vertex, fragment, at: {} });
	const pass = {
		backdrop: build(ink.SCREEN, ink.BACKDROP),
		turf: build(ink.SCREEN, ink.TURF),
		branch: build(ink.BRANCH, ink.BRANCH_INK),
		cluster: build(ink.CLUSTER, ink.CLUSTER_INK),
		ground: build(ink.GROUND, ink.GROUND_INK),
		petal: build(ink.PETAL, ink.PETAL_INK),
		bench: build(ink.BENCH, ink.BENCH_INK),
		blade: build(ink.BLADE, ink.BLADE_INK),
		hide: build(ink.SCREEN, ink.HIDE),
		flower: build(ink.FLOWER, ink.FLOWER_INK),
		near: build(ink.NEAR, ink.NEAR_INK),
		grain: build(ink.SCREEN, ink.GRAIN),
		husk: build(ink.SCREEN, ink.HUSK),
		branchShade: build(ink.BRANCH_BAKED, ink.BRANCH_SHADE),
		clusterShade: build(ink.CLUSTER_BAKED, ink.CLUSTER_SHADE),
		benchShade: build(ink.BENCH_BAKED, ink.BENCH_SHADE),
		branchGrove: build(ink.BRANCH_BAKED, ink.BRANCH_GROVE),
		clusterGrove: build(ink.CLUSTER_BAKED, ink.CLUSTER_GROVE),
		spread: build(ink.SCREEN, ink.SPREAD),
	};
	const { backdrop: slowest, ...others } = pass;

	const target = (width: number, height: number, sharp: number, unit: number, format: number = gl.RGBA8): Target => ({ texture: gl.createTexture(), unit, frame: gl.createFramebuffer(), width, height, sharp, format });
	const map = {
		grain: target(512, 512, 4, UNIT.uGrain),
		hide: target(512, 512, 1, UNIT.uHide, gl.RGB10_A2),
		young: target(512, 512, 4, UNIT.uYoung),
		old: target(512, 512, 4, UNIT.uOld),
		turf: target(1024, 1024, 4, UNIT.uTurf),
		form: target(1024, 1024, 1, UNIT.uForm),
		dye: target(1024, 1024, 1, UNIT.uDye),
		dapple: target(1024, 1024, 1, UNIT.uDapple),
		grove: target(4096, 512, 1, UNIT.uGrove),
		far: target(0, 0, 1, UNIT.uFar),
	};

	const stage = new Float32Array(STAGE_LENGTH);
	const stageBuffer = gl.createBuffer();
	const bare = gl.createVertexArray();
	const wood = { array: gl.createVertexArray(), points: gl.createBuffer(), corners: gl.createBuffer(), thick: 0, count: 0 };
	const bloom = {
		array: gl.createVertexArray(),
		points: gl.createBuffer(),
		places: new Float32Array(0),
		words: new Uint32Array(0),
		sorted: new Uint32Array(0),
		bins: new Uint16Array(0),
		ends: new Uint32Array(BINS + 2),
		sortedFrom: new Float32Array(3),
		sinceSort: 0,
		ranked: false,
		clusters: 0,
		count: 0,
		shown: 0,
	};
	const lawn = gl.createVertexArray();
	const petals = { array: gl.createVertexArray(), points: gl.createBuffer() };
	const seat = { array: gl.createVertexArray(), count: 0 };

	const view = { eye: new Float32Array(3), right: Float32Array.of(1, 0, 0), up: Float32Array.of(0, 1, 0), ahead: Float32Array.of(0, 0, -1), focal: 1, aspect: 1, shiftX: 0, shiftY: 0, stale: true };
	const walk = { yaw: 0, pitch: 0, yawPace: 0, pitchPace: 0, yawGoal: 0, pitchGoal: 0, yawAtPress: 0, pitchAtPress: 0, held: false, leanX: 0, leanY: 0, wishX: 0, wishY: 0 };
	const hand = { x: 0, y: 0, seenX: 0, seenY: 0, over: false, pressed: false, calm: true, owed: 0, pushX: 0, pushY: 0, paceX: 0, paceY: 0, part: 0, partPace: 0 };
	const sway = { ...CALM };
	const tempo = { frames: 0, time: 0, slow: 0, quick: 0, tries: 0, before: 0, judged: false, most: MOST_PIXELS };
	const glow = { glare: 0, flare: 1, flareGoal: 1, mist: 0, mistGoal: 0, calm: false };
	const weather: Weather = { ...WEATHER.clear, sunlight: [...WEATHER.clear.sunlight], skylight: [...WEATHER.clear.skylight] };
	const flock = createFlock(view);
	const { air } = flock;

	let phase: ReturnType<Scene["state"]> = "compiling";
	let look: Look | null = null;
	let shade: Shade | null = null;
	let growing: Generator<void, Tree> | null = null;
	let grown: Tree | null = null;
	let seed = Number.NaN;
	let latest = box;
	let shaded = BARE;
	let settled = false;
	let flurry = false;
	let changing = 0;
	let age = 0;

	const put = (slot: Slot, x: number, y: number, z: number, w: number) => {
		const at = SLOT[slot];
		stage[at] = x;
		stage[at + 1] = y;
		stage[at + 2] = z;
		stage[at + 3] = w;
	};
	const putVector = (slot: Slot, vector: ArrayLike<number>) => {
		const at = SLOT[slot];
		stage[at] = vector[0];
		stage[at + 1] = vector[1];
		stage[at + 2] = vector[2];
	};
	const sendStage = () => gl.bufferSubData(gl.UNIFORM_BUFFER, 0, stage);

	const setStageForBake = ({ bloomAmount, leafAmount }: Amounts, lens: number[], right: Vector, up: Vector, finest: number, falling: number, grow: number) => {
		put("wind", 0, 0, 0, 0);
		put("hand", 0, 0, 0, 0);
		put("clock", sway.clock, sway.day, 0, 0);
		put("shift", 0, 0, 2, bloomAmount);
		stage[SLOT.leaf + 3] = leafAmount;
		put("bake", finest, falling, grow, 0);
		putVector("right", right);
		putVector("up", up);
		stage.set(lens, SLOT.lens);
		sendStage();
	};
	const setStageForView = () => {
		view.stale = true;
		changing = Math.max(changing, 0.1);
	};

	const allot = ({ texture, unit, frame, width, height, sharp, format }: Target, wrap: number, deep = false) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(width, height))) + 1, format, width, height);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
		if (stretch && sharp > 1) gl.texParameterf(gl.TEXTURE_2D, stretch.TEXTURE_MAX_ANISOTROPY_EXT, sharp);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		if (deep) {
			const depth = gl.createRenderbuffer();
			gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
			gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
		}
	};
	const into = ({ frame, width, height }: Target) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.viewport(0, 0, width, height);
	};
	const mips = ({ unit }: Target) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.generateMipmap(gl.TEXTURE_2D);
	};
	const drawSheet = ({ program }: Pass, mode: number, corners: number) => {
		gl.useProgram(program);
		gl.bindVertexArray(bare);
		gl.drawArrays(mode, 0, corners);
	};
	const fill = (paint: Pass) => drawSheet(paint, gl.TRIANGLES, 3);
	const bake = (paint: Pass, place: Target) => {
		into(place);
		fill(paint);
		mips(place);
	};

	const attribute = (place: number, length: number, type: number, stride: number, offset: number, each = 0) => {
		gl.enableVertexAttribArray(place);
		gl.vertexAttribPointer(place, length, type, type !== gl.FLOAT, stride, offset);
		gl.vertexAttribDivisor(place, each);
	};
	const load = (data: ArrayBufferView<ArrayBuffer>, buffer = gl.createBuffer(), usage: number = gl.STATIC_DRAW) => {
		gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
		gl.bufferData(gl.ARRAY_BUFFER, data, usage);
	};

	const drawWood = ({ program }: Pass, corners: number) => {
		gl.useProgram(program);
		gl.bindVertexArray(wood.array);
		gl.drawElements(gl.TRIANGLES, corners, gl.UNSIGNED_INT, 0);
	};
	const drawBloom = ({ program }: Pass, count = bloom.shown) => {
		gl.useProgram(program);
		gl.bindVertexArray(bloom.array);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, CARD_CORNERS, count);
	};
	const drawBench = ({ program }: Pass) => {
		gl.useProgram(program);
		gl.bindVertexArray(seat.array);
		gl.drawElements(gl.TRIANGLES, seat.count, gl.UNSIGNED_SHORT, 0);
	};
	const drawPetals = ({ program }: Pass, count: number) => {
		gl.useProgram(program);
		gl.bindVertexArray(petals.array);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
	};
	const drawRain = ({ program }: Pass) => {
		gl.useProgram(program);
		gl.bindVertexArray(bare);
		gl.vertexAttrib4f(0, 0, 0, 0, -1);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.round(MOST_DROPS * weather.rain));
	};
	const drawLawn = ({ program }: Pass) => {
		gl.useProgram(program);
		gl.bindVertexArray(lawn);
		gl.drawArraysInstanced(gl.TRIANGLES, 0, BLADES * 3, TUFTS);
	};

	const bakeBouquets = () => {
		const disc = petalDisc();
		const parts = bindBouquets();
		const drawParts = () => gl.drawArraysInstanced(gl.TRIANGLES, 0, disc.length / 2, parts.length / 12);
		gl.bindVertexArray(gl.createVertexArray());
		load(disc);
		attribute(0, 2, gl.FLOAT, 0, 0);
		load(parts);
		for (let i = 0; i < 3; i++) attribute(i + 1, 4, gl.FLOAT, 48, i * 16, 1);
		gl.useProgram(pass.flower.program);
		into(map.form);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		gl.disable(gl.DEPTH_TEST);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ONE, gl.ONE);
		gl.colorMask(false, false, true, false);
		drawParts();
		gl.disable(gl.BLEND);
		gl.colorMask(true, true, false, true);
		gl.enable(gl.DEPTH_TEST);
		drawParts();
		gl.colorMask(true, true, true, true);
		mips(map.form);
		into(map.dye);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		gl.uniform1f(pass.flower.at.uDyed ?? null, 1);
		drawParts();
		mips(map.dye);
	};

	const untilDrawn = function* (): Generator<void, void> {
		const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
		do {
			yield;
			growFor(GROW_MS_ALONE);
		} while (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.UNSIGNALED);
		gl.deleteSync(fence);
	};
	const bakeTurf = function* (): Generator<void, void> {
		const { width, height } = map.turf;
		const strip = height / TURF_STRIPS;
		for (let from = 0; from < height; from += strip) {
			into(map.turf);
			gl.enable(gl.SCISSOR_TEST);
			gl.scissor(0, from, width, strip);
			fill(pass.turf);
			gl.disable(gl.SCISSOR_TEST);
			yield* untilDrawn();
		}
		mips(map.turf);
	};
	const bakeSkins = function* () {
		bake(pass.grain, map.grain);
		yield* untilDrawn();
		bake(pass.hide, map.hide);
		bake(pass.husk, map.young);
		gl.uniform1f(pass.husk.at.uAge ?? null, 1);
		bake(pass.husk, map.old);
		yield* untilDrawn();
		yield* bakeTurf();
		bakeBouquets();
		yield* untilDrawn();
	};

	const sowLawn = function* (): Generator<void, void> {
		const tufts = yield* seedLawn();
		gl.bindVertexArray(lawn);
		load(bladeMesh());
		attribute(0, 4, gl.FLOAT, 0, 0);
		load(tufts);
		attribute(1, 4, gl.FLOAT, 0, 0, 1);
	};

	const strewGround = () => {
		const airborne = MOST_PETALS * POSE;
		const all = new Float32Array(airborne + FALLEN * POSE);
		all.set(strewPetals(), airborne);
		gl.bindVertexArray(petals.array);
		load(all, petals.points, gl.DYNAMIC_DRAW);
		attribute(0, 4, gl.FLOAT, POSE * 4, 0, 1);
		attribute(1, 4, gl.FLOAT, POSE * 4, 16, 1);
	};

	const setBench = () => {
		const { points, corners } = buildBench();
		gl.bindVertexArray(seat.array);
		load(points);
		attribute(0, 3, gl.FLOAT, BENCH_STRIDE * 4, 0);
		attribute(1, 3, gl.FLOAT, BENCH_STRIDE * 4, 12);
		attribute(2, 1, gl.FLOAT, BENCH_STRIDE * 4, 24);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, corners, gl.STATIC_DRAW);
		seat.count = corners.length;
	};

	const rehearseWind = () => {
		Object.assign(sway, GUSTY);
		for (let k = 0; k < REHEARSED_FRAMES; k++) stir(0.07);
		Object.assign(sway, CALM);
	};

	const raise = function* (from: number): Generator<void, Tree> {
		if (seat.count === 0) {
			yield* sowLawn();
			strewGround();
			yield;
			setBench();
			yield;
			rehearseWind();
			yield* flock.rehearse();
		}
		return yield* growTree(from, SUN);
	};

	const plant = (tree: Tree) => {
		gl.bindVertexArray(wood.array);
		load(tree.bark, wood.points);
		attribute(0, 4, gl.FLOAT, BARK_STRIDE, 0);
		attribute(1, 4, gl.BYTE, BARK_STRIDE, 16);
		attribute(2, 2, gl.FLOAT, BARK_STRIDE, 20);
		attribute(3, 4, gl.UNSIGNED_BYTE, BARK_STRIDE, 28);
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, wood.corners);
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tree.triangles, gl.STATIC_DRAW);
		wood.count = tree.triangles.length;
		wood.thick = tree.thick;

		bloom.places = new Float32Array(tree.crown);
		bloom.words = new Uint32Array(tree.crown);
		bloom.sorted = new Uint32Array(bloom.words.length);
		bloom.clusters = tree.clusters;
		bloom.count = bloom.shown = tree.clusters + tree.sprigs;
		bloom.bins = new Uint16Array(bloom.count);
		gl.bindVertexArray(bloom.array);
		load(bloom.words, bloom.points, gl.DYNAMIC_DRAW);
		attribute(0, 4, gl.FLOAT, BLOSSOM_STRIDE, 0, 1);
		attribute(1, 4, gl.UNSIGNED_BYTE, BLOSSOM_STRIDE, 16, 1);
		attribute(2, 4, gl.UNSIGNED_BYTE, BLOSSOM_STRIDE, 20, 1);
		flock.perchOn(tree.crown.slice(0, tree.clusters * BLOSSOM_STRIDE));
		shade = tree.shade;
		settled = false;
		shaded = BARE;
		age = 0;
	};

	const plantGrove = () => {
		into(map.grove);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		const roll = dice(17);
		const trees = 11;
		for (let i = 0; i < trees; i++) {
			const middle = ((i + 0.5 + (roll() - 0.5) * 0.9) / trees) * GROVE_LONG;
			const turn = roll() * TAU;
			const scale = mix(0.68, 1.16, roll());
			const depth = 0.2 * roll() - 0.1;
			const c = Math.cos(turn);
			const s = Math.sin(turn);
			const sx = (2 / GROVE_LONG) * scale;
			const sy = (2 / GROVE_HIGH) * scale;
			const sz = 0.05 * scale;
			for (const { program, at } of [pass.branchGrove, pass.clusterGrove]) {
				gl.useProgram(program);
				gl.uniform3fv(at.uToward ?? null, unit([c * SUN[0] - s * SUN[2], SUN[1], s * SUN[0] + c * SUN[2]]));
			}
			for (const round of [-GROVE_LONG, 0, GROVE_LONG]) {
				if (Math.abs(middle + round - GROVE_LONG / 2) > GROVE_LONG / 2 + 8) continue;
				const lens = [c * sx, 0, s * sz, 0, 0, sy, 0, 0, s * sx, 0, -c * sz, 0, (2 * (middle + round)) / GROVE_LONG - 1, 0.7 / GROVE_HIGH - 1, depth, 1];
				setStageForBake(FAR_BANK, lens, [c, 0, s], [0, 1, 0], 0.012, 0, 1.5);
				drawWood(pass.branchGrove, wood.thick);
				drawBloom(pass.clusterGrove, bloom.clusters >> 1);
			}
		}
		mips(map.grove);
	};

	const forgetSort = () => {
		bloom.sortedFrom.fill(0);
		bloom.sinceSort = FRAMES_BETWEEN_SORTS;
		bloom.ranked = false;
		view.stale = true;
	};
	const showEveryCluster = () => {
		bloom.shown = bloom.count;
		forgetSort();
		gl.bindBuffer(gl.ARRAY_BUFFER, bloom.points);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, bloom.words);
	};

	const castShade = (amounts: Amounts) => {
		const s = 1 / DAPPLE_REACH;
		const side = unit(cross([0, 1, 0], SHADE));
		showEveryCluster();
		setStageForBake(amounts, [s, 0, 0, 0, -SHADE[0] * s, -SHADE[2] * s, 0, 0, 0, s, 0, 0, 0, -DAPPLE_MIDDLE * s, 0, 1], side, cross(SHADE, side), 0.006, 1, 1);
		into(map.dapple);
		gl.clearColor(1, 1, 1, 1);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.clearColor(0, 0, 0, 0);
		gl.enable(gl.BLEND);
		gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_COLOR);
		gl.colorMask(true, false, false, false);
		drawWood(pass.branchShade, wood.count);
		gl.colorMask(false, false, true, true);
		drawBench(pass.benchShade);
		gl.colorMask(false, true, false, false);
		drawBloom(pass.clusterShade);
		gl.colorMask(true, true, true, true);
		gl.disable(gl.BLEND);
		gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
		mips(map.dapple);
		setStageForView();
	};

	const refreshShade = (look: Look) => {
		const { bloomAmount, leafAmount } = look;
		if (shaded.bloomAmount === bloomAmount && shaded.leafAmount === leafAmount) return;
		shaded = { bloomAmount, leafAmount };
		castShade(look);
	};

	const growFor = (budget: number) => {
		const until = performance.now() + budget;
		while (growing) {
			const step = growing.next();
			if (step.done) {
				grown = step.value;
				growing = null;
			} else if (performance.now() > until) return;
		}
	};
	const plantGrown = () => {
		if (!grown) return;
		plant(grown);
		grown = null;
	};

	const findUniforms = ({ program, at }: Pass) => {
		gl.useProgram(program);
		const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
		for (let i = 0; i < count; i++) {
			const name = gl.getActiveUniform(program, i)?.name ?? "";
			const location = gl.getUniformLocation(program, name);
			if (!location) continue;
			if (name in FIXED) gl.uniform1i(location, FIXED[name]);
			else at[name as Uniform] = location;
		}
		const block = gl.getUniformBlockIndex(program, "Stage");
		if (block !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, block, 0);
	};

	let built: WebGLSync | null = null;
	const isLinking = ({ program }: Pass) => parallel !== null && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR);
	const areLinking = (passes: Pass[]) => (built ? gl.getSyncParameter(built, gl.SYNC_STATUS) !== gl.SIGNALED : passes.some(isLinking));
	const compile = function* (passes: Pass[]): Generator<void, void> {
		const shaders = new Map<string, WebGLShader>();
		const attach = (program: WebGLProgram, kind: number, source: string) => {
			const shader = shaders.get(source) ?? gl.createShader(kind);
			if (!shader) return;
			if (!shaders.has(source)) {
				gl.shaderSource(shader, source);
				gl.compileShader(shader);
				shaders.set(source, shader);
			}
			gl.attachShader(program, shader);
		};
		let linking: Pass[] = [];
		for (const each of passes) {
			while (parallel && linking.length === MOST_LINKING) {
				yield;
				linking = linking.filter(isLinking);
			}
			attach(each.program, gl.VERTEX_SHADER, each.vertex);
			attach(each.program, gl.FRAGMENT_SHADER, each.fragment);
			gl.linkProgram(each.program);
			linking.push(each);
		}
		for (const shader of shaders.values()) gl.deleteShader(shader);
		if (parallel) return;
		built = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
	};
	const isBroken = ({ program }: Pass) => {
		if (gl.getProgramParameter(program, gl.LINK_STATUS) || gl.isContextLost()) return false;
		console.warn(gl.getProgramInfoLog(program));
		for (const shader of gl.getAttachedShaders(program) ?? []) console.warn(gl.getShaderInfoLog(shader));
		return true;
	};
	const link = function* (passes: Pass[]): Generator<void, boolean> {
		while (areLinking(passes)) yield;
		if (passes.some(isBroken)) return false;
		let until = performance.now() + LOOKUP_MS;
		for (const each of passes) {
			findUniforms(each);
			if (performance.now() < until) continue;
			yield;
			until = performance.now() + LOOKUP_MS;
		}
		return true;
	};

	const fitFar = () => {
		const { far } = map;
		far.width = Math.ceil(canvas.width / 2);
		far.height = Math.ceil(canvas.height / 2);
		gl.bindFramebuffer(gl.FRAMEBUFFER, far.frame);
		gl.activeTexture(gl.TEXTURE0 + UNIT.uFar);
		gl.bindTexture(gl.TEXTURE_2D, far.texture);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, far.width, far.height, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, null);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, far.texture, 0);
	};

	const fitLens = () => {
		view.aspect = canvas.width / canvas.height;
		Object.assign(view, lensFor(view.aspect, latest.room, look?.cameraDistance));
		stage[SLOT.blossom + 3] = 1 - 2 * latest.room;
	};
	const fitCanvas = () => {
		if (canvas.width === size.width && canvas.height === size.height) return;
		canvas.width = size.width;
		canvas.height = size.height;
		fitLens();
		forgetSort();
		fitFar();
	};

	const drawAt = (most: number) => {
		tempo.most = most;
		tempo.frames = -FRAMES_OF_CHANGE;
		Object.assign(size, fitting(latest, most));
	};
	const easeLoad = (dt: number) => {
		if (tempo.judged || age < ARRIVAL || latest.bufferWidth * latest.bufferHeight <= FEWER_PIXELS) return;
		if (++tempo.frames > 0) tempo.time += dt;
		if (tempo.frames < FRAMES_TO_JUDGE) return;
		const frame = tempo.time / tempo.frames;
		tempo.frames = tempo.time = 0;
		tempo.quick = frame < QUICK_FRAME ? tempo.quick + 1 : 0;
		const isSmooth = tempo.quick >= QUICK_ROUNDS;
		if (tempo.before > 0) {
			const helped = frame <= tempo.before * 0.9 || frame >= SLOWEST_FRAME;
			tempo.before = 0;
			tempo.judged = !helped || tempo.tries === MOST_TRIES;
			if (!helped) drawAt(MOST_PIXELS);
			return;
		}
		if (tempo.most === FEWER_PIXELS) {
			if (!isSmooth) return;
			tempo.quick = 0;
			tempo.tries++;
			return drawAt(MOST_PIXELS);
		}
		if (isSmooth) tempo.tries = 0;
		tempo.slow = frame > SLOW_FRAME ? tempo.slow + 1 : 0;
		if (tempo.slow < 2) return;
		tempo.slow = tempo.quick = 0;
		tempo.before = frame;
		drawAt(FEWER_PIXELS);
	};

	const paintLight = ({ sky, blossom, leaf, bloomAmount, leafAmount }: Look) => {
		const { dark, gray, sunlight, skylight, glare, haze, cloud, yonder, rain } = weather;
		const mean = (sky[0] + sky[1] + sky[2]) / 3;
		const night = isNight(sky) ? 1 : 0;
		const bright = sunlight[0] / WEATHER.clear.sunlight[0];
		for (let i = 0; i < 3; i++) {
			stage[SLOT.zenith + i] = mix(sky[i], mean, gray) * (1 - dark);
			stage[SLOT.horizon + i] = mix(mix(HORIZON[i], mix(1.1, sky[i], 0.5), gray) * (1 - 0.84 * dark), Math.min(0.03 + 2.2 * sky[i], 0.1 + 0.3 * sky[i]), night);
			stage[SLOT.sunlight + i] = sunlight[i] * mix(1, MOONLIGHT[i], night);
			stage[SLOT.skylight + i] = skylight[i] * mix(1, NIGHTLIGHT[i], night);
		}
		stage[SLOT.zenith + 3] = cloud;
		stage[SLOT.bake + 3] = rain;
		glow.glare = glare * mix(1, 1.6, night);
		glow.calm = false;
		stage[SLOT.skylight + 3] = haze;
		stage[SLOT.shift + 3] = bloomAmount;
		putVector("blossom", blossom);
		put("leaf", leaf[0], leaf[1], leaf[2], leafAmount);
		putVector("lying", richer(blossom, 0.72));
		putVector("flying", richer(blossom, 0.27));
		put("bounce", mix(0.44 * bright, LAMPLIGHT[0], night), mix(0.4 * bright, LAMPLIGHT[1], night), mix(0.31 * bright, LAMPLIGHT[2], night), night);
		put("grass", 0.16, 0.2, 0.1, yonder * mix(1, 0.44, night));
	};

	const opened = () => (age - BUDS_WAIT) / OPENING_TAKES;
	const passTime = ({ still, paused }: Look, dt: number) => {
		if (still || (paused && age === 0)) age = FINISHED;
		else if (!paused) age = Math.min(age + dt, FINISHED);
	};

	const changeWeather = (look: Look, dt: number) => {
		if (changing <= 0) return;
		const goal = WEATHER[look.weather] ?? WEATHER.clear;
		const angle = look.windDirection * DEGREE;
		const force = look.windSpeed * goal.wind * 0.24;
		const share = look.still || look.paused || age < 0.3 ? 1 : follow(2.4, dt);
		changing = share === 1 ? 0 : changing - dt;
		for (const key of LEVELS) weather[key] += (goal[key] - weather[key]) * share;
		for (const key of LIGHTS) for (let i = 0; i < 3; i++) weather[key][i] += (goal[key][i] - weather[key][i]) * share;
		sway.galeX += (-Math.cos(angle) * force - sway.galeX) * share;
		sway.galeZ += (Math.sin(angle) * force - sway.galeZ) * share;
		sway.pace = 0.5 + (0.125 * look.windSpeed * weather.wind) / (1 + 0.02 * look.windSpeed * weather.wind);
		flock.keep(look.fallingPetals * weather.petals, look.bloomAmount);
		paintLight(look);
	};

	const stir = (dt: number) => {
		const clock = (sway.clock + dt * sway.pace) % SWAY_REPEATS_AFTER;
		const day = (sway.day + dt) % DRIFT_REPEATS_AFTER;
		const breath = Math.sin(day * BREATHS);
		const gust = breath > 0 ? breath * breath * breath : 0;
		let blown = 0.75 + 0.9 * gust;
		if (sway.squall > 0) {
			sway.squall = approach(sway.squall, 0, follow(0.55, dt));
			blown *= 1 + 1.7 * sway.squall;
		}
		const gustBegins = gust > 0.4 && sway.gust <= 0.4;
		sway.gust = gust;
		stage[SLOT.clock] = sway.clock = air.beat = clock;
		stage[SLOT.clock + 1] = sway.day = day;
		stage[SLOT.wind] = air.windX = sway.galeX * blown;
		stage[SLOT.wind + 1] = air.windZ = sway.galeZ * blown;
		stage[SLOT.lying + 3] = sway.driftX = (sway.driftX + air.windX * dt) % WIND_REPEATS_AFTER;
		stage[SLOT.flying + 3] = sway.driftZ = (sway.driftZ + air.windZ * dt) % WIND_REPEATS_AFTER;
		if (sway.shake > 0) {
			sway.jolt += dt * 24;
			sway.shake = approach(sway.shake, 0, follow(1.5, dt));
			stage[SLOT.wind + 2] = sway.jolt;
			stage[SLOT.wind + 3] = sway.shake;
		}
		return gustBegins;
	};

	const stopShaking = () => {
		sway.shake = sway.squall = 0;
		stage[SLOT.wind + 3] = 0;
	};

	const walkOn = ({ still }: Look, dt: number) => {
		if (still) {
			walk.yaw = walk.yawGoal;
			walk.pitch = walk.pitchGoal;
			walk.yawPace = walk.pitchPace = walk.leanX = walk.leanY = 0;
			view.stale = true;
			return;
		}
		if (walk.leanX !== walk.wishX || walk.leanY !== walk.wishY) {
			const share = follow(2.6, dt);
			walk.leanX = approach(walk.leanX, walk.wishX, share);
			walk.leanY = approach(walk.leanY, walk.wishY, share);
			view.stale = true;
		}
		if (walk.held) {
			const share = follow(13, dt);
			walk.yawPace = dt ? limit(((walk.yawGoal - walk.yaw) * share) / dt, FASTEST_IN_HAND) : 0;
			walk.pitchPace = dt ? ((walk.pitchGoal - walk.pitch) * share) / dt : 0;
		} else if (walk.yawPace !== 0 || walk.pitchPace !== 0) {
			walk.yawPace = approach(walk.yawPace, 0, follow(1.8, dt));
			walk.pitchPace = approach(walk.pitchPace, 0, follow(3, dt));
		} else return;
		walk.yaw += walk.yawPace * dt;
		walk.pitch = clamp(walk.pitch + walk.pitchPace * dt, LOWEST_PITCH, HIGHEST_PITCH);
		view.stale = true;
		if (walk.held) return;
		walk.yawGoal = walk.yaw;
		walk.pitchGoal = walk.pitch;
	};

	const stopWalking = () => {
		walk.yawPace = walk.pitchPace = 0;
		walk.yawGoal = walk.yaw;
		walk.pitchGoal = walk.pitch;
	};

	const aimCamera = ({ lean, cameraDistance }: Look) => {
		if (!view.stale && age > ARRIVAL + 0.1) return false;
		view.stale = false;
		const { eye, right, up, ahead } = view;
		const arriving = clamp(1 - age / ARRIVAL, 0, 1) ** 3;
		const yaw = walk.yaw + walk.leanX * lean + 0.12 * arriving;
		const pitch = walk.pitch + 0.5 * walk.leanY * lean;
		const distance = cameraDistance + 0.9 * arriving;
		const sinYaw = Math.sin(yaw);
		const cosYaw = Math.cos(yaw);
		const sinPitch = Math.sin(pitch);
		const cosPitch = Math.cos(pitch);
		ahead[0] = -sinYaw * cosPitch;
		ahead[1] = -sinPitch;
		ahead[2] = -cosYaw * cosPitch;
		right[0] = cosYaw;
		right[2] = -sinYaw;
		up[0] = -sinYaw * sinPitch;
		up[1] = cosPitch;
		up[2] = -cosYaw * sinPitch;
		eye[0] = -ahead[0] * distance;
		eye[1] = Math.max(EYE_HEIGHT + sinPitch * distance, 0.4);
		eye[2] = -ahead[2] * distance;
		putVector("eye", eye);
		putVector("right", right);
		putVector("up", up);
		putVector("ahead", ahead);
		stage[SLOT.eye + 3] = view.focal;
		stage[SLOT.right + 3] = view.aspect;
		stage[SLOT.up + 3] = 2 / (view.focal * canvas.height);
		stage[SLOT.ahead + 3] = canvas.height;
		stage[SLOT.shift] = view.shiftX;
		stage[SLOT.shift + 1] = view.shiftY;
		return true;
	};

	const seekSun = () => {
		if (shade) glow.flareGoal = 0.8 + 0.6 * Math.exp(-0.25 * shade(view.eye[0], view.eye[1], view.eye[2], SUN, DEEPEST, 0));
		glow.calm = false;
	};

	const rankBloom = ({ bloomAmount, leafAmount }: Look) => {
		const { eye, right, up, ahead, focal, aspect, shiftX, shiftY } = view;
		const { places, words, bins, ends, sortedFrom, count } = bloom;
		const moved = Math.abs(eye[0] - sortedFrom[0]) + Math.abs(eye[1] - sortedFrom[1]) + Math.abs(eye[2] - sortedFrom[2]);
		if (moved < SORT_AFTER) return;
		bloom.shown = count;
		if (bloom.sinceSort < FRAMES_BETWEEN_SORTS) {
			view.stale = true;
			return;
		}
		bloom.sinceSort = 0;
		bloom.ranked = true;
		sortedFrom.set(eye);
		ends.fill(0);
		const last = bloomAmount * 1.06 * 255;
		const lastLeaf = leafAmount * 1.06 * 255;
		const wordsTop = stage[SLOT.blossom + 3];
		let behind = 0;
		for (let i = 0; i < count; i++) {
			const b = i * CLUSTER_WORDS;
			const x = places[b] - eye[0];
			const y = places[b + 1] - eye[1];
			const z = places[b + 2] - eye[2];
			const away = ahead[0] * x + ahead[1] * y + ahead[2] * z;
			const across = ((right[0] * x + right[2] * z) * focal) / aspect + shiftX * away;
			const above = (up[0] * x + up[1] * y + up[2] * z) * focal + shiftY * away;
			const word = words[b + 5];
			const seen = away > 0 && word >>> 24 <= ((word & 255) < FIRST_LEAF ? last : lastLeaf) && Math.abs(across) < away * 1.1 + 0.6 && Math.abs(above) < away * 1.1 + 0.9;
			const bin = seen ? Math.min(Math.floor((away / DEEPEST) * BINS), BINS - 1) : BINS;
			bins[i] = bin;
			ends[bin + 1]++;
			if (seen && across > -away && across < WORDS.right * away && above > WORDS.bottom * away && above < wordsTop * away) behind++;
		}
		for (let bin = 0; bin < BINS; bin++) ends[bin + 1] += ends[bin];
		glow.mistGoal = aspect <= 1 ? 0 : 0.88 * smooth(0.005, 0.022, behind / count);
	};
	const arrangeBloom = () => {
		const { words, sorted, bins, ends, count } = bloom;
		bloom.ranked = false;
		bloom.shown = ends[BINS];
		for (let i = 0; i < count; i++) {
			const to = ends[bins[i]]++ * CLUSTER_WORDS;
			for (let k = 0; k < CLUSTER_WORDS; k++) sorted[to + k] = words[i * CLUSTER_WORDS + k];
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, bloom.points);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, sorted);
	};

	const frameTree = (look: Look) => {
		if (bloom.ranked) arrangeBloom();
		if (!aimCamera(look)) return;
		seekSun();
		rankBloom(look);
	};

	const clearAir = ({ still, paused }: Look, dt: number) => {
		if (glow.calm) return;
		const share = still || paused || age < 0.5 ? 1 : follow(3, dt);
		glow.mist = approach(glow.mist, glow.mistGoal, share);
		glow.flare = approach(glow.flare, glow.flareGoal, share);
		glow.calm = glow.mist === glow.mistGoal && glow.flare === glow.flareGoal;
		stage[SLOT.horizon + 3] = glow.mist;
		stage[SLOT.sunlight + 3] = glow.glare * glow.flare;
	};

	const spring = (bend: number, pace: number, dt: number) => pace - (46 * bend + 4.2 * pace) * dt;

	const brushCrown = ({ still }: Look, dt: number) => {
		const free = hand.over && !still && !walk.held;
		const movedX = free ? hand.x - hand.seenX : 0;
		const movedY = free ? hand.y - hand.seenY : 0;
		if (hand.calm && movedX === 0 && movedY === 0) return;
		air.handX = hand.seenX = hand.x;
		air.handY = hand.seenY = hand.y;
		hand.paceX = spring(hand.pushX, hand.paceX, dt) + STROKE * movedX;
		hand.paceY = spring(hand.pushY, hand.paceY, dt) + STROKE * movedY;
		const vigor = Math.abs(hand.paceX) + Math.abs(hand.paceY);
		hand.partPace = spring(hand.part - (hand.pressed ? 1 : Math.min(vigor * 0.09, 0.6)), hand.partPace, dt);
		hand.pushX = clamp(hand.pushX + hand.paceX * dt, -HARDEST_PUSH, HARDEST_PUSH);
		hand.pushY = clamp(hand.pushY + hand.paceY * dt, -HARDEST_PUSH, HARDEST_PUSH);
		hand.part += hand.partPace * dt;
		hand.calm = still || (!hand.pressed && vigor + Math.abs(hand.partPace) + Math.abs(hand.pushX) + Math.abs(hand.pushY) + Math.abs(hand.part) < 1e-3);
		if (hand.calm) hand.paceX = hand.paceY = hand.partPace = hand.pushX = hand.pushY = hand.part = 0;
		air.pushX = hand.pushX * 0.55;
		air.pushY = hand.pushY * 0.55;
		put("hand", hand.x, hand.y, air.pushX, air.pushY);
		stage[SLOT.clock + 2] = hand.part * WIDEST_PART;
		if (vigor > 2 && free) flock.pluck(900, vigor > 6 ? 2 : 1, 0.9);
		if (hand.owed > 0) flock.pluck(Infinity, hand.owed, 2.4);
		hand.owed = 0;
	};

	const releasePetals = (look: Look, dt: number) => {
		if (look.still || look.paused) flock.settle(settled ? (flurry ? 48 : 0) : 260);
		settled = true;
		flurry = false;
		const count = flock.fly(look.still ? 0 : dt, opened());
		gl.bindBuffer(gl.ARRAY_BUFFER, petals.points);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, flock.pose, 0, count * POSE);
		return count;
	};

	const paint = (airborne: number) => {
		into(map.far);
		fill(pass.backdrop);
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.clear(gl.DEPTH_BUFFER_BIT);
		fill(pass.spread);
		gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
		drawBloom(pass.cluster);
		gl.enable(gl.CULL_FACE);
		drawWood(pass.branch, wood.count);
		gl.disable(gl.CULL_FACE);
		drawPetals(pass.petal, MOST_PETALS + FALLEN);
		drawLawn(pass.blade);
		drawBench(pass.bench);
		drawSheet(pass.ground, gl.TRIANGLE_STRIP, 4);
		gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
		if (!flock.anyClose() && weather.rain < 0.01) return;
		gl.enable(gl.BLEND);
		gl.depthMask(false);
		if (flock.anyClose()) drawPetals(pass.near, airborne);
		if (weather.rain >= 0.01) drawRain(pass.near);
		gl.depthMask(true);
		gl.disable(gl.BLEND);
	};

	const rise = function* (): Generator<void, "ready" | "failed"> {
		yield* compile([slowest, ...Object.values(others)]);
		if (!(yield* link(Object.values(others)))) return "failed";
		gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, stageBuffer);
		gl.bufferData(gl.UNIFORM_BUFFER, stage, gl.DYNAMIC_DRAW);
		gl.clearColor(0, 0, 0, 0);
		gl.depthFunc(gl.LEQUAL);
		allot(map.grain, gl.REPEAT);
		allot(map.hide, gl.REPEAT);
		allot(map.young, gl.REPEAT);
		allot(map.old, gl.REPEAT);
		allot(map.turf, gl.REPEAT);
		allot(map.form, gl.CLAMP_TO_EDGE, true);
		allot(map.dye, gl.CLAMP_TO_EDGE, true);
		allot(map.dapple, gl.CLAMP_TO_EDGE);
		allot(map.grove, gl.REPEAT, true);
		fitFar();
		yield* bakeSkins();
		while (growing) {
			growFor(GROW_MS_ALONE);
			yield;
		}
		plantGrown();
		yield;
		plantGrove();
		yield;
		if (look) {
			passTime(look, 0);
			refreshShade(look);
			yield;
			frameTree(look);
			yield;
			arrangeBloom();
			yield;
		}
		return (yield* link([slowest])) ? "ready" : "failed";
	};
	const rising = rise();

	fitLens();

	return {
		gl,
		state() {
			if (phase !== "compiling" || gl.isContextLost()) return phase;
			growFor(GROW_MS);
			const step = rising.next();
			if (step.done) phase = step.value;
			return phase;
		},
		isGrowing: () => growing !== null,
		resize(next) {
			const moved = next.room !== latest.room;
			latest = next;
			Object.assign(size, fitting(next, tempo.most));
			if (!moved) return;
			fitLens();
			forgetSort();
		},
		show(next) {
			if (next.seed !== seed) growing = raise(next.seed);
			if (look && (look.fallingPetals !== next.fallingPetals || look.windSpeed !== next.windSpeed || look.windDirection !== next.windDirection || look.weather !== next.weather)) settled = false;
			const moved = look?.cameraDistance !== next.cameraDistance;
			seed = next.seed;
			look = next;
			changing = CHANGE_LASTS;
			view.stale = true;
			if (next.still) stopShaking();
			if (moved) fitLens();
		},
		grab(x, y) {
			stopWalking();
			walk.yawAtPress = walk.yaw;
			walk.pitchAtPress = walk.pitch;
			walk.held = true;
			if (look?.still) return;
			hand.x = hand.seenX = x;
			hand.y = hand.seenY = y;
			hand.pressed = true;
			hand.calm = false;
			hand.partPace += 5;
			hand.owed = 60;
		},
		turn(yaw, pitch) {
			hand.pressed = false;
			walk.yawGoal += yaw;
			walk.pitchGoal = clamp(walk.pitchGoal + pitch, LOWEST_PITCH, HIGHEST_PITCH);
		},
		release(onPurpose) {
			walk.held = false;
			walk.yawPace = limit(walk.yawPace, FASTEST_THROW);
			walk.pitchPace = limit(walk.pitchPace, FASTEST_NOD);
			if (!onPurpose) stopWalking();
			else if (hand.pressed) hand.owed += 200;
			hand.pressed = hand.over = false;
		},
		undo() {
			walk.yaw = walk.yawAtPress;
			walk.pitch = walk.pitchAtPress;
			stopWalking();
			walk.held = hand.pressed = hand.over = false;
			view.stale = true;
		},
		step(yaw, pitch) {
			walk.yawPace = limit(walk.yawPace + yaw * 2, FASTEST_BY_KEY);
			walk.pitchPace = limit(walk.pitchPace + pitch * 3, FASTEST_NOD);
			walk.yawGoal += yaw;
			walk.pitchGoal = clamp(walk.pitchGoal + pitch, LOWEST_PITCH, HIGHEST_PITCH);
		},
		point(x, y) {
			if (!hand.over) {
				hand.seenX = x;
				hand.seenY = y;
			}
			hand.x = walk.wishX = x;
			hand.y = y;
			walk.wishY = -y;
			hand.over = true;
		},
		leave() {
			walk.wishX = walk.wishY = 0;
			hand.over = false;
		},
		tremble() {
			if (sway.shake === 0) sway.jolt = 0;
			sway.shake = Math.max(sway.shake, 0.16);
			flock.shower(26, 0.6);
		},
		shake() {
			flurry = true;
			flock.shower(3400, 3.4);
			if (look?.still) return;
			sway.shake = sway.squall = 1;
			sway.jolt = 0;
		},
		draw(passed) {
			if (!look) return true;
			const dt = look.paused ? 0 : passed;
			if (growing) growFor(REGROW_MS);
			plantGrown();
			if (!look.still && !look.paused) easeLoad(dt);
			fitCanvas();
			passTime(look, dt);
			refreshShade(look);
			changeWeather(look, dt);
			const gustBegins = stir(look.still ? 0 : dt);
			if (gustBegins) flock.shower(Math.round(look.fallingPetals * 0.2 * weather.wind), 0.3);
			walkOn(look, dt);
			bloom.sinceSort++;
			frameTree(look);
			clearAir(look, dt);
			brushCrown(look, dt);
			stage[SLOT.shift + 2] = opened();
			const airborne = releasePetals(look, dt);
			sendStage();
			paint(airborne);
			return !look.still || growing !== null;
		},
	};
}
