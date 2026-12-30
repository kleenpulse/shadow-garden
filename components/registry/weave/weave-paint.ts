import { dressCloth, WALL, type Cloth } from "./weave-cloth";
import { BLUR_VERTEX, CLOTH, MASK, METAL, METAL_VERTEX, SHADOW, SILK, SOFT, WALL as WALL_FRAGMENT, WALL_VERTEX } from "./weave-shaders";

export type Rgb = [number, number, number];
export type WeaveShading = "strain" | "wireframe" | "solid";

export interface Camera {
	width: number;
	height: number;
	yaw: number;
	pitch: number;
}

export interface Dye {
	warp: Rgb;
	weft: Rgb;
	hot: Rgb;
}

export interface Scene {
	cloth: Cloth;
	camera: Camera;
	dye: Dye;
	shading: WeaveShading;
	share: number;
}

export interface Painter {
	canvas: HTMLCanvasElement;
	state: () => "waiting" | "ready" | "failed";
	resize: (width: number, height: number, dpr: number) => void;
	paint: (scene: Scene) => void;
	close: () => void;
}

const LAMP = [-0.5735, -0.5735, 0.585];
const SPLITS = 2;
const SHADE = 1024;
const MASK_SIZE = 160;
const THREAD = 2.6;
const FULL = 900;
const MOST_PIXELS = 5.2e6;
const TURN = -0.34;
const BRASS: Rgb = [0.83, 0.58, 0.26];
const TURNS = [0, 1, 2, 1, 3, 2];
const CORNERS = [-0.5, -0.5, 0.5, -0.5, -0.5, 0.5, 0.5, 0.5];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const linear = (value: number) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const eyeOf = ({ width, height }: Camera) => 1.35 * Math.max(width, height) + 420;

export function lookAt(camera: Camera, x: number, y: number, z: number, out: Float64Array) {
	const sa = Math.sin(camera.yaw);
	const ca = Math.cos(camera.yaw);
	const sb = Math.sin(camera.pitch);
	const cb = Math.cos(camera.pitch);
	const back = ca * z - sa * x;
	const near = sb * y + cb * back;
	const grow = 1 / (1 - near / eyeOf(camera));
	out[0] = camera.width / 2 + (ca * x + sa * z) * grow;
	out[1] = camera.height / 2 + (cb * y - sb * back) * grow;
	out[2] = near;
}

export function reachFor(camera: Camera, left: number, top: number, near: number, out: Float64Array) {
	const sa = Math.sin(camera.yaw);
	const ca = Math.cos(camera.yaw);
	const sb = Math.sin(camera.pitch);
	const cb = Math.cos(camera.pitch);
	const shrink = 1 - near / eyeOf(camera);
	const x = (left - camera.width / 2) * shrink;
	const y = (top - camera.height / 2) * shrink;
	out[0] = ca * x + sb * sa * y - cb * sa * near;
	out[1] = cb * y + sb * near;
	out[2] = sa * x - sb * ca * y + cb * ca * near;
}

export function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number, dpr: number) {
	const ratio = Math.min(dpr, Math.sqrt(MOST_PIXELS / Math.max(1, width * height)));
	const wide = Math.max(1, Math.round(width * ratio));
	const tall = Math.max(1, Math.round(height * ratio));
	if (canvas.width !== wide) canvas.width = wide;
	if (canvas.height !== tall) canvas.height = tall;
	return ratio;
}

const flat = (light: Rgb) => light.map((value) => (value <= 0.0031308 ? 12.92 * value : 1.055 * value ** (1 / 2.4) - 0.055) ** 2) as Rgb;

export function dyeOf(tint: string, hot: string): Dye {
	const read = (hex: string) => [1, 3, 5].map((at) => linear(Number.parseInt(hex.slice(at, at + 2), 16) / 255)) as Rgb;
	const warp = read(tint);
	const [r, g, b] = warp;
	const x = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
	const y = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
	const z = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
	const light = (0.2104542553 * x + 0.793617785 * y - 0.0040720468 * z) * 0.86;
	const u = 1.9779984951 * x - 2.428592205 * y + 0.4505937099 * z;
	const v = 0.0259040371 * x + 0.7827717662 * y - 0.808675766 * z;
	const p = 0.95 * (u * Math.cos(TURN) - v * Math.sin(TURN));
	const q = 0.95 * (u * Math.sin(TURN) + v * Math.cos(TURN));
	const i = (light + 0.3963377774 * p + 0.2158037573 * q) ** 3;
	const j = (light - 0.1055613458 * p - 0.0638541728 * q) ** 3;
	const k = (light - 0.0894841775 * p - 1.291485548 * q) ** 3;
	const weft: Rgb = [clamp(4.0767416621 * i - 3.3077115913 * j + 0.2309699292 * k, 0, 1), clamp(-1.2684380046 * i + 2.6097574011 * j - 0.3413193965 * k, 0, 1), clamp(-0.0041960863 * i - 0.7034186147 * j + 1.707614701 * k, 0, 1)];
	return { warp: flat(warp), weft: flat(weft), hot: flat(read(hot)) };
}

export function createPainter(canvas: HTMLCanvasElement): Painter | null {
	const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, depth: true, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const make = (vertex: string, fragment: string) => {
		const program = gl.createProgram();
		for (const [kind, source] of [
			[gl.VERTEX_SHADER, vertex],
			[gl.FRAGMENT_SHADER, fragment],
		] as const) {
			const shader = gl.createShader(kind);
			if (!shader) continue;
			gl.shaderSource(shader, source);
			gl.compileShader(shader);
			gl.attachShader(program, shader);
			gl.deleteShader(shader);
		}
		gl.linkProgram(program);
		return { program, at: {} as Record<string, WebGLUniformLocation | null> };
	};
	const cast = make(CLOTH, SHADOW);
	const silk = make(CLOTH, SILK);
	const mask = make(BLUR_VERTEX, MASK);
	const soft = make(BLUR_VERTEX, SOFT);
	const wall = make(WALL_VERTEX, WALL_FRAGMENT);
	const metal = make(METAL_VERTEX, METAL);
	const kits = [cast, silk, mask, soft, wall, metal];
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const isLinked = () => (fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || kits.every(({ program }) => gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)));

	const spots: number[] = [];
	const order: number[] = [];
	for (let j = 0; j <= SPLITS; j++) for (let i = 0; i <= SPLITS; i++) spots.push(i / SPLITS - 0.5, j / SPLITS - 0.5);
	for (let j = 0; j < SPLITS; j++) {
		for (let i = 0; i < SPLITS; i++) {
			const k = j * (SPLITS + 1) + i;
			order.push(k, k + 1, k + SPLITS + 1, k + 1, k + SPLITS + 2, k + SPLITS + 1);
		}
	}
	const patch = gl.createVertexArray();
	gl.bindVertexArray(patch);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(spots), gl.STATIC_DRAW);
	gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(order), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	const quad = gl.createVertexArray();
	gl.bindVertexArray(quad);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(CORNERS), gl.STATIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	const parts = new Float32Array(7 * 6 * 12);
	const ware = gl.createVertexArray();
	const wareBuffer = gl.createBuffer();
	gl.bindVertexArray(ware);
	gl.bindBuffer(gl.ARRAY_BUFFER, wareBuffer);
	gl.bufferData(gl.ARRAY_BUFFER, parts.byteLength, gl.DYNAMIC_DRAW);
	gl.enableVertexAttribArray(0);
	gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
	gl.enableVertexAttribArray(1);
	gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);

	const sheet = (filter: number) => {
		const texture = gl.createTexture();
		gl.bindTexture(gl.TEXTURE_2D, texture);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
		return texture;
	};
	const skinSheet = sheet(gl.NEAREST);
	const moodSheet = sheet(gl.NEAREST);
	const shadeSheet = sheet(gl.LINEAR);
	gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADE, SHADE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
	gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
	const maskSheets = [0, 1].map(() => {
		const texture = sheet(gl.LINEAR);
		gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, MASK_SIZE, MASK_SIZE);
		return texture;
	});
	const shadeFrame = gl.createFramebuffer();
	gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFrame);
	gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadeSheet, 0);
	const maskFrames = maskSheets.map((texture) => {
		const frame = gl.createFramebuffer();
		gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
		gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
		return frame;
	});

	const view = new Float32Array(16);
	const lamp = new Float32Array(16);
	const seat = new Float32Array(3);
	let reach = 1;
	const size = { width: 1, height: 1 };
	let phase: "waiting" | "ready" | "failed" = "waiting";
	let grid = 0;
	const seen = { width: 0, height: 0, yaw: 0, pitch: 0, cols: 0, rows: 0, cellX: 0, cellY: 0, top: 0, pin: "" };
	let count = 0;

	const aim = (camera: Camera) => {
		const sa = Math.sin(camera.yaw);
		const ca = Math.cos(camera.yaw);
		const sb = Math.sin(camera.pitch);
		const cb = Math.cos(camera.pitch);
		const deep = 1.3 * Math.max(camera.width, camera.height);
		const eye = eyeOf(camera);
		view[0] = (2 * ca) / camera.width;
		view[1] = (-2 * sb * sa) / camera.height;
		view[2] = (cb * sa) / deep;
		view[3] = (cb * sa) / eye;
		view[5] = (-2 * cb) / camera.height;
		view[6] = -sb / deep;
		view[7] = -sb / eye;
		view[8] = (2 * sa) / camera.width;
		view[9] = (2 * sb * ca) / camera.height;
		view[10] = (-cb * ca) / deep;
		view[11] = (-cb * ca) / eye;
		view[15] = 1;
		seat[0] = -cb * sa * eye;
		seat[1] = sb * eye;
		seat[2] = cb * ca * eye;
	};

	const light = ({ cols, rows, cellX, cellY }: Cloth) => {
		const flat = Math.sqrt(LAMP[0] * LAMP[0] + LAMP[2] * LAMP[2]);
		const rx = LAMP[2] / flat;
		const rz = -LAMP[0] / flat;
		const wide = cols * cellX;
		const tall = rows * cellY;
		reach = 0.72 * Math.sqrt(wide * wide + tall * tall) + 60;
		lamp[0] = rx / reach;
		lamp[1] = (LAMP[1] * rz) / reach;
		lamp[2] = -LAMP[0] / reach;
		lamp[5] = (LAMP[2] * rx - LAMP[0] * rz) / reach;
		lamp[6] = -LAMP[1] / reach;
		lamp[8] = rz / reach;
		lamp[9] = (-LAMP[1] * rx) / reach;
		lamp[10] = -LAMP[2] / reach;
		lamp[15] = 1;
	};

	const corner = (x: number, y: number, z: number, u: number, v: number, kind: number) => {
		const k = count * 7;
		parts[k] = x;
		parts[k + 1] = y;
		parts[k + 2] = z;
		parts[k + 3] = u;
		parts[k + 4] = v;
		parts[k + 5] = 0;
		parts[k + 6] = kind;
		count++;
	};

	const plate = (camera: Camera, x: number, y: number, z: number, wide: number, kind: number) => {
		const sa = Math.sin(camera.yaw);
		const ca = Math.cos(camera.yaw);
		const sb = Math.sin(camera.pitch);
		const cb = Math.cos(camera.pitch);
		for (let i = 0; i < 6; i++) {
			const u = CORNERS[TURNS[i] * 2] * 2.2;
			const v = CORNERS[TURNS[i] * 2 + 1] * 2.2;
			corner(x + (ca * u + sb * sa * v) * wide, y + cb * v * wide, z + (sa * u - sb * ca * v) * wide, u, v, kind);
		}
	};

	const rod = (camera: Camera, x: number, y: number, wide: number) => {
		const sb = Math.sin(camera.pitch);
		const cb = Math.cos(camera.pitch);
		for (let i = 0; i < 6; i++) {
			const u = CORNERS[TURNS[i] * 2] * 2;
			const v = CORNERS[TURNS[i] * 2 + 1] * 2.2;
			corner(u * x, y + cb * v * wide, -sb * v * wide, u, v, 1);
		}
		plate(camera, -x, y, 0, wide * 1.75, 0);
		plate(camera, x, y, 0, wide * 1.75, 0);
	};

	const hasMoved = ({ width, height, yaw, pitch }: Camera, { cols, rows, cellX, cellY, top, pin }: Cloth) => {
		const isSame = seen.width === width && seen.height === height && seen.yaw === yaw && seen.pitch === pitch && seen.cols === cols && seen.rows === rows && seen.cellX === cellX && seen.cellY === cellY && seen.top === top && seen.pin === pin;
		if (!isSame) Object.assign(seen, { width, height, yaw, pitch, cols, rows, cellX, cellY, top, pin });
		return !isSame;
	};

	const forge = (camera: Camera, { cols, rows, cellX, pin, at, pinned }: Cloth) => {
		const unit = clamp((cols * cellX) / FULL, 0.6, 1);
		count = 0;
		if (pin === "corners") {
			for (let n = 0; n < cols * 2; n++) if (pinned[n]) plate(camera, at[n * 3], at[n * 3 + 1], at[n * 3 + 2] + 7 * unit, 9 * unit, -1);
		} else if (pin !== "free") {
			const half = at[(cols - 1) * 3] + 30 * unit;
			rod(camera, half, at[1], 5.5 * unit);
			if (pin === "top-and-bottom") rod(camera, half, at[(rows - 1) * cols * 3 + 1], 5.5 * unit);
		}
		gl.bindBuffer(gl.ARRAY_BUFFER, wareBuffer);
		gl.bufferSubData(gl.ARRAY_BUFFER, 0, parts, 0, count * 7);
	};

	const load = ({ program, at }: (typeof kits)[number]) => {
		gl.useProgram(program);
		return at;
	};

	const drawCloth = (instances: number) => gl.drawElementsInstanced(gl.TRIANGLES, order.length, gl.UNSIGNED_SHORT, 0, instances);

	return {
		canvas,

		state() {
			if (phase !== "waiting" || !isLinked()) return phase;
			phase = "ready";
			for (const { program, at } of kits) {
				if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
					console.warn(`Weave: ${gl.getProgramInfoLog(program) ?? "a program did not link"}`, ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
					phase = "failed";
					return phase;
				}
				for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
					const name = gl.getActiveUniform(program, i)?.name ?? "";
					at[name] = gl.getUniformLocation(program, name);
				}
			}
			for (const { program, at } of kits) {
				gl.useProgram(program);
				if (at.uSkin) gl.uniform1i(at.uSkin, 0);
				if (at.uMood) gl.uniform1i(at.uMood, 1);
				if (at.uShade) gl.uniform1i(at.uShade, 2);
				if (at.uMask) gl.uniform1i(at.uMask, 3);
			}
			return phase;
		},

		resize(width, height, dpr) {
			sizeCanvas(canvas, width, height, dpr);
			size.width = width;
			size.height = height;
		},

		paint({ cloth, camera, dye, shading, share }) {
			const { cols, rows, cellX, cellY, mood, skin, cuts } = cloth;
			const instances = cols * rows;
			const isNet = shading === "wireframe";
			const unit = clamp((cols * cellX) / FULL, 0.6, 1);
			const thread = THREAD * Math.max(0.68, unit);
			dressCloth(cloth, share);
			gl.activeTexture(gl.TEXTURE0);
			gl.bindTexture(gl.TEXTURE_2D, skinSheet);
			if (grid !== cols * 1000 + rows) {
				grid = cols * 1000 + rows;
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, cols, rows, 0, gl.RGBA, gl.FLOAT, skin);
				gl.activeTexture(gl.TEXTURE1);
				gl.bindTexture(gl.TEXTURE_2D, moodSheet);
				gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, cols, rows, 0, gl.RGBA, gl.FLOAT, mood);
			} else {
				gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.FLOAT, skin);
				gl.activeTexture(gl.TEXTURE1);
				gl.bindTexture(gl.TEXTURE_2D, moodSheet);
				gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.FLOAT, mood);
			}
			if (hasMoved(camera, cloth)) {
				aim(camera);
				light(cloth);
				forge(camera, cloth);
			}

			gl.disable(gl.BLEND);
			gl.enable(gl.DEPTH_TEST);
			gl.depthMask(true);
			gl.activeTexture(gl.TEXTURE2);
			gl.bindTexture(gl.TEXTURE_2D, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, shadeFrame);
			gl.viewport(0, 0, SHADE, SHADE);
			gl.clear(gl.DEPTH_BUFFER_BIT);
			let spot = load(cast);
			gl.uniform2i(spot.uGrid, cols, rows);
			gl.uniform2f(spot.uCell, cellX, cellY);
			gl.uniformMatrix4fv(spot.uView, false, lamp);
			gl.bindVertexArray(patch);
			drawCloth(instances);
			gl.bindTexture(gl.TEXTURE_2D, shadeSheet);

			gl.disable(gl.DEPTH_TEST);
			gl.viewport(0, 0, MASK_SIZE, MASK_SIZE);
			gl.bindVertexArray(quad);
			const smear = 30 / reach / 2 / 5;
			gl.activeTexture(gl.TEXTURE3);
			gl.bindTexture(gl.TEXTURE_2D, null);
			gl.bindFramebuffer(gl.FRAMEBUFFER, maskFrames[0]);
			spot = load(mask);
			gl.uniform2f(spot.uReach, smear, 0);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.bindTexture(gl.TEXTURE_2D, maskSheets[0]);
			gl.bindFramebuffer(gl.FRAMEBUFFER, maskFrames[1]);
			spot = load(soft);
			gl.uniform2f(spot.uReach, 0, smear);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
			gl.bindTexture(gl.TEXTURE_2D, maskSheets[1]);

			gl.bindFramebuffer(gl.FRAMEBUFFER, null);
			gl.viewport(0, 0, canvas.width, canvas.height);
			gl.clearColor(0, 0, 0, 0);
			gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
			gl.enable(gl.BLEND);
			gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
			gl.enable(gl.DEPTH_TEST);
			if (count) {
				spot = load(metal);
				gl.bindVertexArray(ware);
				gl.uniformMatrix4fv(spot.uView, false, view);
				gl.uniform3f(spot.uMetal, BRASS[0], BRASS[1], BRASS[2]);
				gl.drawArrays(gl.TRIANGLES, 0, count);
			}

			spot = load(silk);
			gl.uniform2i(spot.uGrid, cols, rows);
			gl.uniform2f(spot.uCell, cellX, cellY);
			gl.uniformMatrix4fv(spot.uView, false, view);
			gl.uniformMatrix4fv(spot.uCast, false, lamp);
			gl.uniform3f(spot.uEye, seat[0], seat[1], seat[2]);
			gl.uniform2f(spot.uThreads, isNet ? 1 : Math.max(1, Math.round(cellX / thread)), isNet ? 1 : Math.max(1, Math.round(cellY / thread)));
			gl.uniform1f(spot.uUnit, unit);
			gl.uniform2f(spot.uGrip, isNet ? 0 : 1, isNet ? 0.17 : 0);
			gl.uniform3f(spot.uWarp, dye.warp[0], dye.warp[1], dye.warp[2]);
			gl.uniform3f(spot.uWeft, dye.weft[0], dye.weft[1], dye.weft[2]);
			gl.uniform3f(spot.uHot, dye.hot[0], dye.hot[1], dye.hot[2]);
			gl.uniform4f(spot.uSize, cols - 1, rows - 1, cellX, cellY);
			gl.uniform4f(spot.uLook, shading === "solid" ? 0 : 1, 0.6, 0.42, 2.6 / SHADE);
			gl.uniform1f(spot.uFringe, 0);
			gl.bindVertexArray(patch);
			drawCloth(instances);

			gl.depthMask(false);
			if (cuts > 0 || isNet) {
				gl.uniform1f(spot.uFringe, isNet ? 2 : 1);
				drawCloth(instances);
			}
			gl.blendFunc(gl.ONE_MINUS_DST_ALPHA, gl.ONE);
			spot = load(wall);
			gl.uniformMatrix4fv(spot.uView, false, view);
			gl.uniformMatrix4fv(spot.uCast, false, lamp);
			gl.uniform4f(spot.uPlane, camera.width * 0.5, camera.height * 0.5, WALL, 0.05);
			gl.bindVertexArray(quad);
			gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
		},

		close() {
			gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}

export function createPlainPainter(canvas: HTMLCanvasElement): Painter | null {
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	const spot = new Float64Array(3);
	let flat = new Float64Array(0);
	let scale = 1;
	const mix = (a: Rgb, b: Rgb, share: number, light: number) => `rgb(${a.map((value, i) => Math.round(255 * Math.min(1, Math.sqrt((value + (b[i] - value) * share) * light)))).join(" ")})`;
	return {
		canvas,
		state: () => "ready",
		resize(width, height, dpr) {
			scale = sizeCanvas(canvas, width, height, dpr);
		},
		paint({ cloth, camera, dye, shading, share }) {
			const { cols, whole, face, skin, mood, across, down, pinned } = cloth;
			dressCloth(cloth, share);
			if (flat.length !== whole.length * 3) flat = new Float64Array(whole.length * 3);
			for (let n = 0; n < whole.length; n++) {
				lookAt(camera, skin[n * 4], skin[n * 4 + 1], skin[n * 4 + 2], spot);
				flat.set(spot, n * 3);
			}
			ctx.setTransform(scale, 0, 0, scale, 0, 0);
			ctx.clearRect(0, 0, camera.width, camera.height);
			const line = (n: number, m: number) => {
				ctx.moveTo(flat[n * 3], flat[n * 3 + 1]);
				ctx.lineTo(flat[m * 3], flat[m * 3 + 1]);
			};
			if (shading === "wireframe") {
				for (let n = 0; n < whole.length; n++) {
					ctx.strokeStyle = mix(dye.warp, dye.hot, Math.max(mood[n * 4], mood[n * 4 + 1]), 1);
					ctx.beginPath();
					if (across[n]) line(n, n + 1);
					if (down[n]) line(n, n + cols);
					ctx.stroke();
				}
			} else {
				const order = Array.from(whole.keys()).filter((n) => whole[n]);
				order.sort((a, b) => flat[a * 3 + 2] - flat[b * 3 + 2]);
				for (const n of order) {
					const light = 0.34 + 0.66 * Math.abs(face[n * 3] * LAMP[0] + face[n * 3 + 1] * LAMP[1] + face[n * 3 + 2] * LAMP[2]);
					const color = mix(dye.warp, dye.hot, shading === "strain" ? Math.max(mood[n * 4], mood[n * 4 + 1]) : 0, light);
					ctx.fillStyle = ctx.strokeStyle = color;
					ctx.beginPath();
					line(n, n + 1);
					ctx.lineTo(flat[(n + cols + 1) * 3], flat[(n + cols + 1) * 3 + 1]);
					ctx.lineTo(flat[(n + cols) * 3], flat[(n + cols) * 3 + 1]);
					ctx.closePath();
					ctx.fill();
					ctx.stroke();
				}
			}
			ctx.fillStyle = mix(BRASS, BRASS, 0, 1);
			for (let n = 0; n < pinned.length; n++) {
				if (!pinned[n]) continue;
				ctx.beginPath();
				ctx.arc(flat[n * 3], flat[n * 3 + 1], 4, 0, 7);
				ctx.fill();
			}
		},
		close() {},
	};
}
