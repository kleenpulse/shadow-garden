import { between } from "./intaglio-inks";
import type { Pose } from "./intaglio-motion";
import { cellOf, drawLegend, drawMark, pressPaper, reliefOf, underOf, weightOf, type Look, type Page } from "./intaglio-paper";
import { BANDS, cutPlate, type Plate } from "./intaglio-plate";
import { FRAGMENT, TOOTH, VERTEX } from "./intaglio-shaders";

export interface Seat extends Page {
	ratio: number;
	unit: number;
}

export type Engine = NonNullable<ReturnType<typeof createEngine>>;

const SHARPEST_LEGEND = 3.5;
const PREPARES_FOR = 4;
const PIXELS = { easy: 3_700_000, most: 9_000_000, fewer: 2_400_000, share: 0.45, growth: 1.5, alike: 1.1 };
const PACE = { starts: 2, changes: 0.3, frames: 50, round: 1.2, slow: 0.021, good: 0.013, slowest: 0.06, gain: 0.35, tries: 4, rest: 10, glance: 0.5 };
const CLIMB = { round: 1, late: 0.025, forgiven: 4, rest: 8, tries: 2 };
const UNJUDGED = { wait: PACE.starts, frames: 0, time: 0, slow: 0, enough: 0, pixels: 0, tries: 0, isProven: false, isOver: false };

const legendScaleOf = ({ unit, ratio }: Seat) => Math.min(SHARPEST_LEGEND, Math.ceil(8 * unit * ratio) / 4);

export function createDensity() {
	const climb = { easy: PIXELS.easy, tooMany: Infinity, time: 0, late: 0, tries: 0, isTrying: false };
	const trial = { ...UNJUDGED };
	let wanted = 0;
	let shown = 0;
	let fewer = Infinity;
	let rest = PACE.rest;

	const allow = (pixels: number) => {
		fewer = pixels;
		trial.wait = PACE.changes;
		return true;
	};

	const climbs = (dt: number) => {
		if (fewer < Infinity || wanted <= climb.easy || wanted >= climb.tooMany) return false;
		climb.time += dt;
		if (climb.time > 0 && dt > CLIMB.late) climb.late++;
		const isSmooth = climb.late <= CLIMB.forgiven;
		if (isSmooth && climb.time < CLIMB.round) return false;
		const hasChanged = climb.isTrying !== isSmooth;
		const hasFailed = climb.isTrying && !isSmooth;
		if (climb.isTrying && isSmooth) climb.easy = wanted * PIXELS.alike;
		if (hasFailed && ++climb.tries === CLIMB.tries) climb.tooMany = wanted / PIXELS.alike;
		climb.time = hasFailed ? -CLIMB.rest : 0;
		climb.late = 0;
		climb.isTrying = isSmooth && !climb.isTrying;
		return hasChanged;
	};

	const eases = (dt: number) => {
		if (climb.isTrying || (trial.isOver && fewer === Infinity)) return false;
		trial.wait -= dt;
		if (trial.wait > 0) return false;
		trial.time += dt;
		if (++trial.frames < PACE.frames && trial.time < (trial.slow === Infinity ? PACE.glance : PACE.round)) return false;
		const frame = trial.time / trial.frames;
		trial.frames = trial.time = 0;
		if (trial.isOver) {
			if (frame > PACE.slow) return false;
			Object.assign(trial, UNJUDGED, { isProven: true, slow: Infinity });
			return allow(Infinity);
		}
		if (trial.enough) {
			const helps = frame < trial.enough || frame > PACE.slowest;
			trial.isOver = trial.isProven || !helps || ++trial.tries === PACE.tries;
			if (trial.isOver && helps) {
				trial.wait = rest;
				rest *= 2;
				return false;
			}
			trial.isProven = helps;
			trial.slow = trial.enough = 0;
			return allow(Infinity);
		}
		const before = Math.min(trial.slow, frame);
		trial.slow = frame > PACE.slow ? frame : 0;
		trial.isProven &&= trial.slow > 0;
		if (before <= PACE.slow) return false;
		const drawn = Math.min(climb.easy, wanted);
		const next = Math.min(PIXELS.fewer, Math.max(shown * PIXELS.share, (drawn * PACE.good) / before));
		trial.enough = Math.max(PACE.slow, before * (1 - PACE.gain * (1 - next / drawn)));
		trial.pixels = wanted;
		return allow(next);
	};

	return {
		ratioFor(area: number, density: number, isStill: boolean) {
			wanted = Math.min(PIXELS.most, area * density * density);
			shown = Math.min(area, wanted);
			if (trial.pixels && wanted > trial.pixels * PIXELS.growth) {
				Object.assign(trial, UNJUDGED);
				fewer = Infinity;
			}
			const most = isStill || (climb.isTrying && fewer === Infinity) ? PIXELS.most : Math.min(fewer, climb.easy);
			return Math.min(density, Math.sqrt(most / area));
		},
		changesAfter: (dt: number) => dt > 0 && (climbs(dt) || eases(dt)),
	};
}

export function createEngine(canvas: HTMLCanvasElement) {
	const gl = canvas.getContext("webgl2", { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" });
	if (!gl) return null;
	const longest = gl.getParameter(gl.MAX_TEXTURE_SIZE) ?? Infinity;
	const parallel = gl.getExtension("KHR_parallel_shader_compile");
	const program = gl.createProgram();
	for (const [kind, source] of [
		[gl.VERTEX_SHADER, VERTEX],
		[gl.FRAGMENT_SHADER, FRAGMENT],
	] as const) {
		const shader = gl.createShader(kind) as WebGLShader;
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		gl.attachShader(program, shader);
		gl.deleteShader(shader);
	}
	gl.linkProgram(program);
	const fence = parallel ? null : gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
	if (fence) gl.flush();
	const isCompiled = () => (fence ? gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED : !parallel || gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR));

	const places: Record<string, WebGLUniformLocation | null> = {};
	const rings = new Float32Array(BANDS * 4);
	const before = new Float32Array(BANDS * 4);
	let state: "compiling" | "ready" | "failed" = "compiling";
	let seat: Seat | null = null;
	let look: Look | null = null;
	let plate: Plate | null = null;
	let serial = "";
	let legend = "";
	let repeats = 1;
	let legendScale = 0;
	let tooth: Uint8ClampedArray | null = null;
	let isCut = false;
	let isDressed = false;
	let isMarked = false;

	const hang = (slot: number, wrapAcross: number, wrapDown: number, shrinks: number = gl.LINEAR) => {
		gl.activeTexture(gl.TEXTURE0 + slot);
		gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, shrinks);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrapAcross);
		gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrapDown);
	};
	const show = (slot: number, picture: HTMLCanvasElement) => {
		gl.activeTexture(gl.TEXTURE0 + slot);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, picture);
	};

	const letter = () => {
		if (!seat || !look) return;
		legendScale = legendScaleOf(seat);
		const ring = drawLegend(legend, look, legendScale);
		repeats = ring.repeats;
		show(1, ring.canvas);
		isDressed = false;
	};
	const stamp = () => {
		if (!look) return;
		show(0, drawMark(look));
		gl.generateMipmap(gl.TEXTURE_2D);
		isMarked = true;
	};
	const press = () => {
		tooth = pressPaper();
	};
	const cut = ({ unit }: Seat, { pitch }: Look) => {
		if (plate) before.set(plate.rings);
		plate = cutPlate(serial, unit, pitch);
		gl.uniform4fv(places["uPetals[0]"], plate.petals);
		gl.uniform4fv(places["uWeaves[0]"], plate.weaves);
		isCut = true;
	};
	const dress = ({ width, height, x, y, unit, ratio }: Seat, now: Look) => {
		gl.uniform2f(places.uSize, width, height);
		gl.uniform2f(places.uCenter, x, y);
		gl.uniform1f(places.uUnit, unit);
		gl.uniform1f(places.uRatio, ratio);
		gl.uniform1f(places.uPitch, now.pitch);
		gl.uniform1f(places.uCell, cellOf(now, unit, ratio));
		gl.uniform1f(places.uWidth, weightOf(now, unit));
		gl.uniform1f(places.uRelief, reliefOf(now));
		gl.uniform1f(places.uUnder, underOf(now));
		gl.uniform1f(places.uShift, now.colorShift ? 1 : 0);
		gl.uniform1f(places.uRepeats, repeats);
		gl.uniform3fv(places.uInkA, now.inkA);
		gl.uniform3fv(places.uInkB, now.inkB);
		gl.uniform3fv(places.uPlum, between(now.inkA, now.inkB));
		gl.uniform3fv(places.uPaper, now.paper);
		isDressed = true;
	};
	const finish = () => {
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
			if (gl.isContextLost()) return;
			console.warn(gl.getProgramInfoLog(program), ...(gl.getAttachedShaders(program) ?? []).map((shader) => gl.getShaderInfoLog(shader)));
			state = "failed";
			return;
		}
		gl.useProgram(program);
		for (let i = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i--; ) {
			const { name } = gl.getActiveUniform(program, i)!;
			places[name] = gl.getUniformLocation(program, name);
		}
		gl.uniform1i(places.uMark, 0);
		gl.uniform1i(places.uLegend, 1);
		gl.uniform1i(places.uTooth, 2);
		hang(2, gl.REPEAT, gl.REPEAT);
		gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, TOOTH, TOOTH, 0, gl.RED, gl.UNSIGNED_BYTE, tooth);
		state = "ready";
	};

	hang(0, gl.CLAMP_TO_EDGE, gl.CLAMP_TO_EDGE, gl.LINEAR_MIPMAP_LINEAR);
	hang(1, gl.REPEAT, gl.CLAMP_TO_EDGE);
	gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
	gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
	const errands = [letter, stamp, press];

	return {
		gl,
		canvas,
		prepare() {
			const until = performance.now() + PREPARES_FOR;
			while (errands.length && performance.now() < until) errands.shift()?.();
		},
		state() {
			if (state === "compiling" && !errands.length && !gl.isContextLost() && isCompiled()) finish();
			return state;
		},
		isSeated: () => seat !== null,
		sit(next: Seat | null) {
			seat = next && { ...next, ratio: Math.min(next.ratio, longest / Math.max(next.width, next.height)) };
			isCut = isDressed = false;
		},
		wear(next: Look) {
			isCut &&= look?.pitch === next.pitch;
			isMarked &&= look?.mark === next.mark && look.family === next.family;
			if (look?.family !== next.family) legendScale = 0;
			isDressed = false;
			look = next;
		},
		engrave(nextSerial: string, nextLegend: string) {
			if (legend !== nextLegend) legendScale = 0;
			serial = nextSerial;
			legend = nextLegend;
			isCut = false;
		},
		reletter() {
			isMarked = false;
			legendScale = 0;
		},
		draw(pose: Pose) {
			if (!seat || !look) return;
			const wide = Math.round(seat.width * seat.ratio);
			const high = Math.round(seat.height * seat.ratio);
			if (canvas.width !== wide || canvas.height !== high) {
				canvas.width = wide;
				canvas.height = high;
				gl.viewport(0, 0, wide, high);
			}
			if (legendScale !== legendScaleOf(seat)) letter();
			if (!isMarked) stamp();
			if (!isCut) cut(seat, look);
			if (!isDressed) dress(seat, look);
			for (let i = 0; i < rings.length; i++) {
				const now = plate!.rings[i];
				rings[i] = i % 4 ? now : before[i] + (now - before[i]) * pose.glide;
			}
			gl.uniform4fv(places["uRings[0]"], rings);
			gl.uniform4fv(places["uWaves[0]"], pose.waves);
			gl.uniform4fv(places.uTurns, pose.turns);
			gl.uniform4fv(places.uOpens, pose.opens);
			gl.uniform4fv(places.uArcs, pose.arcs);
			gl.uniform3fv(places.uSpread, pose.spread);
			gl.uniform2fv(places.uTilt, pose.tilt);
			gl.uniform2fv(places.uLean, pose.lean);
			gl.uniform1f(places.uMedal, pose.medal);
			gl.uniform1f(places.uLit, pose.light);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
		},
		dispose() {
			if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext();
		},
	};
}
