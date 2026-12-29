import type { Metrics } from "@/hooks/use-animation-loop";
import { BOAT_FRAGMENT, BOAT_VERTEX, PRINT, PRINT_FRAGMENT, PRINT_VERTEX, ROPE_FRAGMENT, ROPE_VERTEX, createYard } from "./tidal-boat";
import {
	AMPLITUDES,
	COLUMNS,
	CREST_FRAGMENT,
	CREST_LINE,
	CREST_VERTEX,
	CUTS,
	FADE_PASS,
	FOAM,
	FOAM_PASS,
	FULL_SCREEN,
	LACE,
	LACE_PASS,
	MESH,
	RIPPLES,
	RIPPLE_PASS,
	ROWS,
	SEAM_FRAGMENT,
	SEA_FRAGMENT,
	SEA_VERTEX,
	SHEET,
	SLOPES,
	SPRAY,
	SPRAY_FRAGMENT,
	SPRAY_VERTEX,
	VAULT,
	VAULT_FRAGMENT,
	VAULT_VERTEX,
	WATER_FRAGMENT,
	WATER_VERTEX,
} from "./tidal-shaders";
import { DOME, MIRROR, MIRROR_PASS, PUFF, PUFFS, SKETCH, SKY, WEATHER } from "./tidal-sky";
import { GRID, LAP, TILES, WAVES, seedsOf } from "./tidal-waves";

const UNITS = { uSeeds: 0, uAmplitudes: 1, uColumns: 2, uLift: 3, uSlope: 4, uPlaces: 5, uPuffs: 6, uDome: 7, uNextDome: 8, uMirror: 9, uSuds: 10, uLace: 11, uRipples: 12, uBoat: 13, uCrests: 14 };
const DROPS = { always: SPRAY.near + SPRAY.far, splash: SPRAY.near + SPRAY.far + SPRAY.splash, veil: SPRAY.near + SPRAY.far + SPRAY.splash + SPRAY.veil };
const CORNERS = (MESH.columns - 1) * (MESH.rows - 1) * 6;
const TILE = { wide: 128, high: 48 };
const AHEAD = { left: 9, right: 22, top: 11 };
const ALL_AROUND = { left: 0, low: 0, right: FOAM.size, top: FOAM.size };
const MEMORY = { steps: 16, step: 0.25, fresh: 0.9, old: 7 };
const PER_DRAW = ["uTile", "uSlice", "uFade", "uGrain"] as const;

const sheetOf = <Name extends string>(names: readonly Name[]) => {
	const block = new Float32Array(names.length * 4);
	const rows = Object.fromEntries(names.map((name, i) => [name, block.subarray(i * 4, i * 4 + 4)])) as Record<Name, Float32Array>;
	return { block, ...rows };
};

function orderTiles() {
	const tiles = Array.from({ length: (DOME.width / TILE.wide) * (DOME.height / TILE.high) }, (_, i) => {
		const spot = (i * 145) % ((DOME.width / TILE.wide) * (DOME.height / TILE.high));
		return { column: spot % (DOME.width / TILE.wide), row: Math.floor(spot / (DOME.width / TILE.wide)) };
	});
	const isAhead = ({ column, row }: (typeof tiles)[number]) => column >= AHEAD.left && column < AHEAD.right && row < AHEAD.top;
	const ahead = tiles.filter(isAhead);
	return { ahead: ahead.length, whole: tiles.length, tiles: [...ahead, ...tiles.filter((tile) => !isAhead(tile))] };
}

export const createSheet = () => sheetOf(SHEET);
export const createWeather = () => sheetOf(WEATHER);

interface Print {
	x: number;
	y: number;
	wide: number;
	high: number;
}

interface Wedge {
	left: number;
	low: number;
	right: number;
	top: number;
}

export interface Shot {
	print: Print;
	wedge: Wedge;
	spray: keyof typeof DROPS;
	isWashed: boolean;
}

export type SkyPart = "ahead" | "whole";
export type Sheet = ReturnType<typeof createSheet>;
export type Weather = ReturnType<typeof createWeather>;

export function createSea(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: true, powerPreference: "high-performance" });
	const isFull = gl?.getExtension("EXT_color_buffer_float");
	if (!gl || (!isFull && !gl.getExtension("EXT_color_buffer_half_float"))) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const sharper = gl.getExtension("EXT_texture_filter_anisotropic");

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

	const programs = {
		puffs: build(FULL_SCREEN, PUFFS),
		sky: build(FULL_SCREEN, SKY),
		seam: build(WATER_VERTEX, SEAM_FRAGMENT),
		water: build(WATER_VERTEX, WATER_FRAGMENT),
		lace: build(FULL_SCREEN, LACE_PASS),
		spray: build(SPRAY_VERTEX, SPRAY_FRAGMENT),
		print: build(PRINT_VERTEX, PRINT_FRAGMENT),
		surface: build(SEA_VERTEX, SEA_FRAGMENT),
		foam: build(FULL_SCREEN, FOAM_PASS),
		fade: build(FULL_SCREEN, FADE_PASS),
		boat: build(BOAT_VERTEX, BOAT_FRAGMENT),
		mirror: build(FULL_SCREEN, MIRROR_PASS),
		vault: build(VAULT_VERTEX, VAULT_FRAGMENT),
		amplitudes: build(FULL_SCREEN, AMPLITUDES),
		columns: build(FULL_SCREEN, COLUMNS),
		rows: build(FULL_SCREEN, ROWS),
		slopes: build(FULL_SCREEN, SLOPES),
		ripples: build(FULL_SCREEN, RIPPLE_PASS),
		crest: build(CREST_VERTEX, CREST_FRAGMENT),
		crestLine: build(FULL_SCREEN, CREST_LINE),
		rope: build(ROPE_VERTEX, ROPE_FRAGMENT),
	};
	type Name = keyof typeof programs;
	const names = Object.keys(programs) as Name[];

	const spots = {} as Record<Name, Record<(typeof PER_DRAW)[number], WebGLUniformLocation | null>>;
	const blocks = { Sheet: gl.createBuffer(), Weather: gl.createBuffer() };
	const frames = {
		amplitudes: gl.createFramebuffer(),
		columns: gl.createFramebuffer(),
		places: gl.createFramebuffer(),
		mirror: gl.createFramebuffer(),
		ripples: gl.createFramebuffer(),
		domes: [gl.createFramebuffer(), gl.createFramebuffer()],
		lift: TILES.map(() => gl.createFramebuffer()),
		slopes: TILES.map(() => gl.createFramebuffer()),
		suds: FOAM.reach.map(() => gl.createFramebuffer()),
		lace: gl.createFramebuffer(),
		puffs: gl.createFramebuffer(),
		studio: gl.createFramebuffer(),
		print: gl.createFramebuffer(),
		crests: gl.createFramebuffer(),
	};
	const crests = { line: new Uint8Array(CUTS * 4), kept: gl.createBuffer(), rises: gl.createQuery() as WebGLQuery, fence: null as WebGLSync | null, cover: new Float32Array(CUTS), isTraced: false };
	const yard = createYard();
	const boat = { faces: gl.createVertexArray(), lines: gl.createVertexArray(), corners: 0, ends: 0 };
	const domes: (WebGLTexture | null)[] = [];
	const depth = gl.createRenderbuffer();
	let puffs: WebGLTexture | null = null;
	let places: WebGLTexture | null = null;
	let foamTurn = 0;
	let foamOwed = MEMORY.steps;
	const foamAge = FOAM.reach.map(() => 0);
	const touched = new Float32Array(4);
	const linked = new Set<Name>();
	let fence: WebGLSync | null = null;
	let pace = 1;
	let failed = false;

	const hang = (unit: number, target: number, wrap: number, smallest: number, largest: number) => {
		const texture = gl.createTexture();
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(target, texture);
		gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
		gl.texParameteri(target, gl.TEXTURE_WRAP_T, wrap);
		gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, smallest);
		gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, largest);
		return texture;
	};
	const sheetTexture = (unit: number, format: number, width: number, height: number) => {
		const texture = hang(unit, gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.NEAREST, gl.NEAREST);
		gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
		return texture;
	};
	const aim = (frame: WebGLFramebuffer | null, texture: WebGLTexture | null) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
	};
	const aimAtLayer = (frame: WebGLFramebuffer | null, texture: WebGLTexture | null, layer: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, texture, 0, layer);
	};
	const levelsOf = (size: number) => Math.floor(Math.log2(size)) + 1;
	const shrink = (unit: number, target: number) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.generateMipmap(target);
	};
	const aimAtScreen = () => gl.bindFramebuffer(gl.FRAMEBUFFER, null);
	const fill = (program: WebGLProgram, frame: WebGLFramebuffer | null, width: number, height: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.useProgram(program);
		gl.viewport(0, 0, width, height);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	};

	const setRules = () => {
		[SHEET, WEATHER].forEach((rows, slot) => {
			gl.bindBufferBase(gl.UNIFORM_BUFFER, slot, Object.values(blocks)[slot]);
			gl.bufferData(gl.UNIFORM_BUFFER, rows.length * 16, gl.DYNAMIC_DRAW);
		});
		gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
		gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, CORNERS * 4, gl.STATIC_DRAW);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.depthFunc(gl.GREATER);
		gl.clearDepth(0);
		gl.clearColor(0, 0, 0, 0);
	};

	const connect = (name: Name) => {
		const program = programs[name];
		gl.useProgram(program);
		for (const [uniform, value] of Object.entries({ ...UNITS, uKeepLoops: 1 })) {
			const spot = gl.getUniformLocation(program, uniform);
			if (spot) gl.uniform1i(spot, value);
		}
		spots[name] = Object.fromEntries(PER_DRAW.map((uniform) => [uniform, gl.getUniformLocation(program, uniform)])) as (typeof spots)[Name];
		Object.keys(blocks).forEach((block, slot) => {
			const at = gl.getUniformBlockIndex(program, block);
			if (at !== gl.INVALID_INDEX) gl.uniformBlockBinding(program, at, slot);
		});
		linked.add(name);
	};

	const linkCompiled = () => {
		const isCompiled = (name: Name) => !parallel || gl.getProgramParameter(programs[name], parallel.COMPLETION_STATUS_KHR);
		const next = names.filter((name) => !linked.has(name) && isCompiled(name)).slice(0, 3);
		for (const name of next) {
			if (gl.getProgramParameter(programs[name], gl.LINK_STATUS)) connect(name);
			else if (!gl.isContextLost()) {
				console.warn(gl.getProgramInfoLog(programs[name]), ...(gl.getAttachedShaders(programs[name]) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
				failed = true;
			}
		}
		for (const name of next) fill(programs[name], null, 1, 1);
	};

	const sow = (layer: number) => {
		gl.activeTexture(gl.TEXTURE0 + UNITS.uSeeds);
		gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, layer * WAVES, WAVES, WAVES, gl.RGBA, gl.FLOAT, seedsOf(layer));
	};

	const layWaves = () => {
		sheetTexture(UNITS.uSeeds, gl.RGBA32F, WAVES, WAVES * TILES.length);
		aim(frames.amplitudes, sheetTexture(UNITS.uAmplitudes, gl.RGBA16F, WAVES, WAVES * TILES.length));
		aim(frames.columns, sheetTexture(UNITS.uColumns, gl.RGBA16F, WAVES * TILES.length, GRID));
		for (const [unit, targets] of [
			[UNITS.uLift, frames.lift],
			[UNITS.uSlope, frames.slopes],
		] as const) {
			const texture = hang(unit, gl.TEXTURE_2D_ARRAY, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
			gl.texStorage3D(gl.TEXTURE_2D_ARRAY, levelsOf(GRID), gl.RGBA16F, GRID, GRID, TILES.length);
			targets.forEach((frame, layer) => aimAtLayer(frame, texture, layer));
		}
		const ripples = hang(UNITS.uRipples, gl.TEXTURE_2D, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
		gl.texStorage2D(gl.TEXTURE_2D, levelsOf(RIPPLES), gl.RGBA16F, RIPPLES, RIPPLES);
		aim(frames.ripples, ripples);
	};

	const weave = (part: number, parts: number) => {
		const { columns, rows } = MESH;
		const wide = Math.ceil((columns - 1) / parts);
		const left = part * wide;
		const right = Math.min(left + wide, columns - 1);
		const strip = new Uint32Array((right - left) * (rows - 1) * 6);
		let at = 0;
		for (let row = 0; row < rows - 1; row++) {
			for (let corner = row * columns + left; corner < row * columns + right; corner++) {
				strip[at++] = corner;
				strip[at++] = corner + 1;
				strip[at++] = corner + columns;
				strip[at++] = corner + 1;
				strip[at++] = corner + columns + 1;
				strip[at++] = corner + columns;
			}
		}
		gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, left * (rows - 1) * 24, strip);
	};

	const layFoam = () => {
		const suds = hang(UNITS.uSuds, gl.TEXTURE_2D_ARRAY, gl.CLAMP_TO_EDGE, gl.LINEAR, gl.LINEAR);
		gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RG16F, FOAM.size, FOAM.size, FOAM.reach.length);
		frames.suds.forEach((frame, layer) => aimAtLayer(frame, suds, layer));
	};

	const hangLace = () => {
		aim(frames.lace, hang(UNITS.uLace, gl.TEXTURE_2D, gl.REPEAT, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR));
		gl.texStorage2D(gl.TEXTURE_2D, levelsOf(LACE), gl.RGBA8, LACE, LACE);
		if (sharper) gl.texParameterf(gl.TEXTURE_2D, sharper.TEXTURE_MAX_ANISOTROPY_EXT, 4);
	};

	const bakeLace = (part: number, parts: number) => {
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(0, (LACE / parts) * part, LACE, LACE / parts);
		fill(programs.lace, frames.lace, LACE, LACE);
		gl.disable(gl.SCISSOR_TEST);
		if (part === parts - 1) shrink(UNITS.uLace, gl.TEXTURE_2D);
	};

	const hangPuffs = () => {
		puffs = hang(UNITS.uPuffs, gl.TEXTURE_3D, gl.REPEAT, gl.LINEAR, gl.LINEAR);
		gl.texStorage3D(gl.TEXTURE_3D, 1, gl.RGBA8, PUFF, PUFF, PUFF);
	};

	const bakePuffs = (part: number, parts: number) => {
		gl.useProgram(programs.puffs);
		for (let slice = (PUFF / parts) * part; slice < (PUFF / parts) * (part + 1); slice++) {
			aimAtLayer(frames.puffs, puffs, slice);
			gl.uniform1f(spots.puffs.uSlice, (slice + 0.5) / PUFF);
			fill(programs.puffs, frames.puffs, PUFF, PUFF);
		}
	};

	const launchBoat = () => {
		const load = (array: WebGLVertexArrayObject | null, data: number[], sizes: number[]) => {
			gl.bindVertexArray(array);
			gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
			gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
			const stride = sizes.reduce((sum, size) => sum + size, 0);
			let from = 0;
			sizes.forEach((size, slot) => {
				gl.enableVertexAttribArray(slot);
				gl.vertexAttribPointer(slot, size, gl.FLOAT, false, stride * 4, from * 4);
				from += size;
			});
			gl.bindVertexArray(null);
			return data.splice(0).length / stride;
		};
		boat.corners = load(boat.faces, yard.faces, [3, 3, 1]);
		boat.ends = load(boat.lines, yard.lines, [3]);
		aim(frames.print, sheetTexture(UNITS.uBoat, gl.RGBA8, PRINT.width, PRINT.height));
		gl.bindFramebuffer(gl.FRAMEBUFFER, frames.studio);
		for (const [format, attachment] of [
			[gl.RGBA8, gl.COLOR_ATTACHMENT0],
			[gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
		]) {
			const layer = gl.createRenderbuffer();
			gl.bindRenderbuffer(gl.RENDERBUFFER, layer);
			gl.renderbufferStorageMultisample(gl.RENDERBUFFER, 4, format, PRINT.width, PRINT.height);
			gl.framebufferRenderbuffer(gl.FRAMEBUFFER, attachment, gl.RENDERBUFFER, layer);
		}
	};

	const hangSky = () => {
		[UNITS.uDome, UNITS.uNextDome].forEach((unit, side) => {
			domes[side] = hang(unit, gl.TEXTURE_2D, gl.REPEAT, gl.LINEAR, gl.LINEAR);
			gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
			gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGB10_A2, DOME.width, DOME.height);
			aim(frames.domes[side], domes[side]);
		});
		const mirror = hang(UNITS.uMirror, gl.TEXTURE_2D, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
		gl.texStorage2D(gl.TEXTURE_2D, levelsOf(MIRROR), isFull ? gl.R11F_G11F_B10F : gl.RGBA16F, MIRROR, MIRROR);
		aim(frames.mirror, mirror);
		aim(frames.crests, sheetTexture(UNITS.uCrests, gl.RGBA8, CUTS, 1));
	};

	const order = orderTiles();
	const painting = { side: 0, tile: 0, due: 0 };

	const beginSky = (weather: Weather, side: number) => {
		gl.bindBuffer(gl.UNIFORM_BUFFER, blocks.Weather);
		gl.bufferSubData(gl.UNIFORM_BUFFER, 0, weather.block);
		painting.side = side;
		painting.tile = 0;
		painting.due = 0;
	};

	const fillSky = (side: number, grain: number) => {
		gl.useProgram(programs.sky);
		gl.uniform1f(spots.sky.uGrain, grain);
		fill(programs.sky, frames.domes[side], DOME.width / grain + 1, DOME.height / grain + 1);
	};

	const copySky = (from: number, to: number, grain: number) => {
		gl.bindFramebuffer(gl.READ_FRAMEBUFFER, frames.domes[from]);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frames.domes[to]);
		gl.blitFramebuffer(0, 0, DOME.width / grain, DOME.height / grain, 0, 0, DOME.width, DOME.height, gl.COLOR_BUFFER_BIT, gl.LINEAR);
	};

	const sketchSky = (part: number, parts: number) => {
		const { side } = painting;
		const wide = Math.ceil((DOME.width / SKETCH + 1) / parts);
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(part * wide, 0, wide, DOME.height);
		fillSky(side, SKETCH);
		gl.disable(gl.SCISSOR_TEST);
		if (part === parts - 1) {
			copySky(side, 1 - side, SKETCH);
			copySky(1 - side, side, 1);
		}
		aimAtScreen();
	};

	const isPainted = (part: SkyPart) => painting.tile >= order[part];

	const paintSky = (tiles: number, part: SkyPart) => {
		if (isPainted(part)) return true;
		painting.due = Math.min(painting.due + tiles, order[part]);
		gl.enable(gl.SCISSOR_TEST);
		for (; painting.tile < Math.floor(painting.due); painting.tile++) {
			const { column, row } = order.tiles[painting.tile];
			gl.scissor(column * TILE.wide, row * TILE.high, TILE.wide, TILE.high);
			fillSky(painting.side, 1);
		}
		gl.disable(gl.SCISSOR_TEST);
		return isPainted(part);
	};

	const reflect = (fade: number) => {
		gl.useProgram(programs.mirror);
		gl.uniform1f(spots.mirror.uFade, fade);
		fill(programs.mirror, frames.mirror, MIRROR, MIRROR);
		shrink(UNITS.uMirror, gl.TEXTURE_2D);
	};

	const fillTiles = (name: "rows" | "slopes", targets: WebGLFramebuffer[]) => {
		gl.useProgram(programs[name]);
		for (let tile = 0; tile < TILES.length; tile++) {
			gl.uniform1i(spots[name].uTile, tile);
			fill(programs[name], targets[tile], GRID, GRID);
		}
	};

	const moveWater = () => {
		fill(programs.amplitudes, frames.amplitudes, WAVES, WAVES * TILES.length);
		fill(programs.columns, frames.columns, WAVES * TILES.length, GRID);
		fillTiles("rows", frames.lift);
		fillTiles("slopes", frames.slopes);
		shrink(UNITS.uLift, gl.TEXTURE_2D_ARRAY);
		shrink(UNITS.uSlope, gl.TEXTURE_2D_ARRAY);
		fill(programs.ripples, frames.ripples, RIPPLES, RIPPLES);
		shrink(UNITS.uRipples, gl.TEXTURE_2D);
	};

	const churn = (ring: number, { left, low, right, top }: Wedge) => {
		const age = foamAge[ring];
		gl.enable(gl.SCISSOR_TEST);
		gl.scissor(left, low, right - left, top - low);
		gl.enable(gl.BLEND);
		gl.blendColor(Math.exp(-age / MEMORY.fresh), Math.exp(-age / MEMORY.old), 0, 0);
		gl.blendFunc(gl.ZERO, gl.CONSTANT_COLOR);
		fill(programs.fade, frames.suds[ring], FOAM.size, FOAM.size);
		gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
		gl.blendEquation(gl.MAX);
		gl.useProgram(programs.foam);
		gl.uniform1i(spots.foam.uTile, ring);
		fill(programs.foam, frames.suds[ring], FOAM.size, FOAM.size);
		gl.blendEquation(gl.FUNC_ADD);
		gl.disable(gl.BLEND);
		gl.disable(gl.SCISSOR_TEST);
		foamAge[ring] = 0;
	};

	const ageFoam = (dt: number, wedge: Wedge) => {
		for (let ring = 0; ring < foamAge.length; ring++) foamAge[ring] += dt;
		foamTurn = (foamTurn + 1) % foamAge.length;
		churn(foamTurn, wedge);
	};

	const post = (sheet: Sheet) => {
		gl.bindBuffer(gl.UNIFORM_BUFFER, blocks.Sheet);
		gl.bufferSubData(gl.UNIFORM_BUFFER, 0, sheet.block);
	};

	const recallFoam = (sheet: Sheet) => {
		const now = sheet.ahead[3];
		sheet.ahead[3] = (1 + now - (foamOwed * MEMORY.step) / LAP) % 1;
		post(sheet);
		moveWater();
		for (let ring = 0; ring < foamAge.length; ring++) {
			churn(ring, ALL_AROUND);
			foamAge[ring] = MEMORY.step;
		}
		sheet.ahead[3] = now;
		foamOwed--;
	};

	const traceCrests = () => {
		if (crests.fence) return;
		crests.isTraced = true;
		gl.bindFramebuffer(gl.FRAMEBUFFER, frames.crests);
		gl.clear(gl.COLOR_BUFFER_BIT);
		gl.beginQuery(gl.ANY_SAMPLES_PASSED, crests.rises);
		fill(programs.crestLine, frames.crests, CUTS, 1);
		gl.endQuery(gl.ANY_SAMPLES_PASSED);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, crests.kept);
		gl.bufferData(gl.PIXEL_PACK_BUFFER, crests.line.length, gl.STREAM_READ);
		gl.readPixels(0, 0, CUTS, 1, gl.RGBA, gl.UNSIGNED_BYTE, 0);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
		crests.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	};

	const forgetCrests = () => {
		gl.deleteSync(crests.fence);
		crests.fence = null;
		crests.isTraced = false;
		crests.cover.fill(0);
	};

	const coverAhead = (waits: boolean) => {
		const { line, kept, rises, fence, cover } = crests;
		if (!fence || (!waits && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED)) return cover;
		gl.deleteSync(fence);
		crests.fence = null;
		if (gl.getQueryParameter(rises, gl.QUERY_RESULT_AVAILABLE) && !gl.getQueryParameter(rises, gl.QUERY_RESULT)) return cover.fill(0);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, kept);
		gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, line);
		gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
		for (let i = 0; i < CUTS; i++) cover[i] = (line[i * 4] + line[i * 4 + 1] / 255) / 255;
		return cover;
	};

	const fit = ({ bufferWidth, bufferHeight }: Metrics) => {
		if (places && canvas.width === bufferWidth && canvas.height === bufferHeight) return;
		canvas.width = bufferWidth;
		canvas.height = bufferHeight;
		gl.deleteTexture(places);
		places = sheetTexture(UNITS.uPlaces, gl.RGBA16F, bufferWidth, bufferHeight);
		aim(frames.places, places);
		gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
		gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, bufferWidth, bufferHeight);
		gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
	};

	const raiseSea = () => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frames.places);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.enable(gl.DEPTH_TEST);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		gl.useProgram(programs.surface);
		gl.drawElements(gl.TRIANGLES, CORNERS, gl.UNSIGNED_INT, 0);
		gl.disable(gl.DEPTH_TEST);
	};

	const takePrint = ({ wide, high }: Print) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, frames.studio);
		gl.viewport(0, 0, wide, high);
		gl.enable(gl.DEPTH_TEST);
		gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
		gl.useProgram(programs.boat);
		gl.bindVertexArray(boat.faces);
		gl.drawArrays(gl.TRIANGLES, 0, boat.corners);
		gl.enable(gl.BLEND);
		gl.useProgram(programs.rope);
		gl.bindVertexArray(boat.lines);
		gl.drawArrays(gl.LINES, 0, boat.ends);
		gl.disable(gl.BLEND);
		gl.disable(gl.DEPTH_TEST);
		gl.bindVertexArray(null);
		gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, frames.print);
		gl.blitFramebuffer(0, 0, wide, high, 0, 0, wide, high, gl.COLOR_BUFFER_BIT, gl.NEAREST);
	};

	const smoothCrests = () => {
		gl.enable(gl.STENCIL_TEST);
		gl.colorMask(false, false, false, false);
		gl.stencilFunc(gl.ALWAYS, 1, 1);
		gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
		gl.useProgram(programs.crest);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		gl.colorMask(true, true, true, true);
		gl.stencilFunc(gl.EQUAL, 1, 1);
		gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
		gl.useProgram(programs.seam);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, (VAULT.columns + 1) * 2);
		gl.disable(gl.STENCIL_TEST);
	};

	const show = ({ x, y, wide, high }: Print, drops: number) => {
		gl.bindFramebuffer(gl.FRAMEBUFFER, null);
		gl.clear(gl.STENCIL_BUFFER_BIT);
		gl.viewport(0, 0, canvas.width, canvas.height);
		gl.useProgram(programs.vault);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (VAULT.columns + 1) * 2, VAULT.rows);
		gl.useProgram(programs.water);
		gl.drawArrays(gl.TRIANGLE_STRIP, 0, (VAULT.columns + 1) * 2);
		gl.enable(gl.BLEND);
		smoothCrests();
		if (wide > 0) {
			gl.viewport(x, y - high / 2, wide, high + high / 2);
			gl.useProgram(programs.print);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			gl.viewport(0, 0, canvas.width, canvas.height);
		}
		gl.useProgram(programs.spray);
		gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, drops);
		gl.disable(gl.BLEND);
	};

	interface Chore {
		needs: Name[];
		run: (sheet: Sheet) => void;
	}

	const inParts = (parts: number, needs: Name[], bake: (part: number, parts: number) => void) => Array.from({ length: parts }, (_, part): Chore => ({ needs, run: () => bake(part, parts) }));

	const chores: Chore[] = [
		...[setRules, layWaves, layFoam, ...yard.stages, launchBoat, hangSky, hangPuffs, hangLace].map((run): Chore => ({ needs: [], run })),
		...inParts(TILES.length, [], sow),
		...inParts(7, [], weave),
		...inParts(8, ["puffs"], bakePuffs),
		...inParts(8, ["puffs", "lace"], bakeLace),
		...Array.from({ length: MEMORY.steps }, (): Chore => ({ needs: ["puffs", "amplitudes", "columns", "rows", "slopes", "ripples", "fade", "foam"], run: recallFoam })),
	];

	const isBusy = () => {
		if (fence && gl.getSyncParameter(fence, gl.SYNC_STATUS) !== gl.SIGNALED) return true;
		gl.deleteSync(fence);
		fence = null;
		return false;
	};

	const prepare = (sheet: Sheet) => {
		if (failed) return "failed";
		if (gl.isContextLost()) return "preparing";
		const isLight = chores[0]?.needs.length === 0;
		if (!isLight && isBusy()) {
			pace = 1;
			return "preparing";
		}
		if (linked.size === names.length && chores.length === 0) return "ready";
		if (!isLight) linkCompiled();
		const start = performance.now();
		const most = isLight ? 4 : pace;
		for (let i = 0; i < most && performance.now() - start < 8; i++) {
			const next = chores.findIndex(({ needs }) => needs.every((name) => linked.has(name)));
			if (next >= 0) chores.splice(next, 1)[0].run(sheet);
		}
		if (!isLight) pace = Math.min(pace * 2, 8);
		aimAtScreen();
		if (!parallel && !isLight) gl.clear(gl.COLOR_BUFFER_BIT);
		fence ??= gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
		gl.flush();
		return "preparing";
	};

	return {
		gl,
		prepare,
		beginSky,
		sketchSky,
		isPainted,
		paintSky,
		reflect,
		coverAhead,
		waterAt(x: number, y: number) {
			if (!places || gl.isContextLost()) return null;
			gl.bindFramebuffer(gl.FRAMEBUFFER, frames.places);
			gl.readPixels(Math.floor((0.5 + 0.5 * x) * canvas.width), Math.floor((0.5 + 0.5 * y) * canvas.height), 1, 1, gl.RGBA, gl.FLOAT, touched);
			aimAtScreen();
			return touched[2] > 0 ? touched : null;
		},
		forgetFoam() {
			foamAge.fill(60);
			foamOwed = MEMORY.steps;
		},
		draw(size: Metrics, sheet: Sheet, { print, wedge, spray, isWashed }: Shot, dt: number) {
			const isRecalled = foamOwed > 0;
			while (foamOwed > 0) recallFoam(sheet);
			fit(size);
			post(sheet);
			moveWater();
			ageFoam(dt, wedge);
			if (isRecalled) for (let ring = 1; ring < foamAge.length; ring++) ageFoam(0, wedge);
			raiseSea();
			if (isWashed) traceCrests();
			else if (crests.isTraced) forgetCrests();
			if (print.wide > 0) takePrint(print);
			show(print, DROPS[spray]);
		},
		dispose() {
			if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

export type Sea = NonNullable<ReturnType<typeof createSea>>;
