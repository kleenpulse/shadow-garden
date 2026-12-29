import type { Metrics } from "@/hooks/use-animation-loop";
import { KINDS, STRAND_FLOATS, clamp, dice, groundAt, growPlume, periodAt, plantField, smooth } from "./silvergrass-field";
import { createGeese } from "./silvergrass-geese";
import { RAYED, SEAS, onDisc } from "./silvergrass-moon";
import { compose, eyeFor, hazeOf, type Light, type Look } from "./silvergrass-scene";

const mixed = (from: number[], to: number[], share: number) => from.map((value, k) => value + (to[k] - value) * share);
export const cssOf = (light: number[], alpha = 1) => `rgb(${light.map((v) => Math.round(255 * Math.sqrt(clamp(v, 0, 1)))).join(" ")} / ${alpha})`;
export const inkOf = (light: Light, strength: number) => {
	const brightest = Math.max(...light, 0.001);
	return cssOf(light.map((v) => strength * (0.6 * (v / brightest) + 0.4)));
};

export function duskPicture(sky: Light, glow: Light, blade: Light) {
	const wide = 40;
	const high = 26;
	const file = new Uint8Array(54 + wide * high * 3);
	const head = new DataView(file.buffer);
	head.setUint16(0, 0x4d42, true);
	for (const [at, value] of [[2, file.length], [10, 54], [14, 40], [18, wide], [22, high], [26, 0x180001]]) head.setUint32(at, value, true);
	const haze = hazeOf(sky);
	for (let i = 0; i < wide * high; i++) {
		const x = (((i % wide) + 0.5) / wide - 0.4) * 3.2;
		const y = ((Math.floor(i / wide) + 0.5) / high) * 2 - 1;
		const low = (1 - clamp(y / 1.5, 0, 1)) ** 3;
		const shine = 0.05 * Math.exp(-3 * (x * x + (y + 0.05) ** 2));
		const above = mixed(sky.map((v) => v * 0.75), haze, low).map((v, k) => v + glow[k] * shine);
		const paint = mixed(blade.map((v) => v * 0.2), above, smooth(-0.45, 0.1, y));
		for (let k = 0; k < 3; k++) file[56 + i * 3 - k] = 255 * Math.sqrt(clamp(paint[k], 0, 1));
	}
	return `${cssOf(sky)} url(data:image/bmp;base64,${btoa(String.fromCharCode(...file))}) 0 0 / 100% 100% no-repeat`;
}

const STEADY_WIND = 0.24;
const PLUMES = 2600;
const GOOSE = "M-.6 0L-.4-.05Q-.1-.12.2-.05L.46-.03.6-.06.66-.02.46.01Q.1.09-.4.03ZM.14-.05Q.02-.5-.3-.74-.3-.3-.14-.05Z";

const describe = (size: Metrics, look: Look, room: number | null) => {
	const aspect = size.width / size.height;
	return { ...compose(aspect, look.zoom, room), aspect, look, unit: size.bufferHeight / 2, haze: hazeOf(look.sky), eye: eyeFor(look.bladeHeight) };
};
type Scenery = ReturnType<typeof describe>;

function paintNight(pen: CanvasRenderingContext2D, { aspect, horizon, moonX, moonY, radius, haze, look }: Scenery) {
	const night = pen.createLinearGradient(0, -1, 0, -horizon);
	for (let i = 0; i <= 6; i++) night.addColorStop(i / 6, cssOf(mixed(look.sky.map((v) => v * 0.75), haze, (i / 6) ** 3)));
	const halo = pen.createRadialGradient(moonX, -moonY, radius * 0.9, moonX, -moonY, radius * 4);
	for (const [at, alpha] of [[0, 0.42], [0.06, 0.24], [0.16, 0.12], [0.4, 0.05], [1, 0]]) halo.addColorStop(at, cssOf(look.glow, alpha));
	for (const paint of [night, halo]) {
		pen.fillStyle = paint;
		pen.fillRect(-aspect, -1, 2 * aspect, 2);
	}
}

const COAST = 60;

function drawSeas(size: number) {
	const random = dice(5);
	const seas = new Path2D();
	for (const [east, north, wide, high] of SEAS) {
		const slant = Math.cos((north * Math.PI) / 180);
		const waves = [2, 3, 5, 8, 13].map((count) => ({ count, turn: 6.283 * random(), high: (0.3 * random()) / count ** 0.6 }));
		for (let i = 0; i < COAST; i++) {
			const turn = (i / COAST) * 2 * Math.PI;
			const reach = waves.reduce((sum, wave) => sum + wave.high * Math.sin(wave.count * turn + wave.turn), size);
			const [x, y] = onDisc(clamp(east + (Math.cos(turn) * wide * reach) / slant, -90, 90), clamp(north + Math.sin(turn) * high * reach, -90, 90));
			if (i) seas.lineTo(x, -y);
			else seas.moveTo(x, -y);
		}
		seas.closePath();
	}
	return seas;
}

function paintRays(pen: CanvasRenderingContext2D) {
	for (const [east, north, , reach, shine] of RAYED) {
		const [x, y] = onDisc(east, north);
		const wide = 0.01 * reach + 0.03;
		const splash = pen.createRadialGradient(x, -y, 0, x, -y, wide);
		for (const [at, alpha] of [[0, 0.9], [0.2, 0.4], [0.5, 0.12], [1, 0]]) splash.addColorStop(at, `rgb(255 255 255 / ${alpha * shine})`);
		pen.fillStyle = splash;
		pen.fillRect(x - wide, -y - wide, 2 * wide, 2 * wide);
	}
}

function paintMoon(pen: CanvasRenderingContext2D, { moonX, moonY, radius, look }: Scenery) {
	const [red, green, blue] = look.glow;
	const left = moonX - radius;
	const top = -moonY - radius;
	const warm = pen.createLinearGradient(0, top, 0, top + 2 * radius);
	warm.addColorStop(0.3, cssOf(look.glow));
	warm.addColorStop(1, cssOf([red * 0.8, green * 0.52, blue * 0.32]));
	pen.save();
	pen.beginPath();
	pen.arc(moonX, -moonY, radius, 0, 2 * Math.PI);
	pen.clip();
	pen.fillStyle = warm;
	pen.fillRect(left, top, 2 * radius, 2 * radius);
	pen.translate(moonX, -moonY);
	pen.scale(radius, radius);
	pen.fillStyle = cssOf([red * 0.3, green * 0.32, blue * 0.46]);
	for (const [size, alpha] of [[1.16, 0.1], [1.05, 0.16], [0.95, 0.2]]) {
		pen.globalAlpha = alpha;
		pen.fill(drawSeas(size));
	}
	pen.globalAlpha = 0.6;
	paintRays(pen);
	pen.restore();
}

function paintGeese(pen: CanvasRenderingContext2D, { moonX, moonY, radius, haze }: Scenery) {
	const { spots, pose } = createGeese();
	const goose = new Path2D(GOOSE);
	const size = 0.115 * radius;
	pose();
	pen.fillStyle = cssOf(haze.map((v) => v * 0.4));
	for (let i = 0; i < spots.length; i += 4) {
		const [x, y, beat, heading] = spots.subarray(i, i + 4);
		pen.save();
		pen.translate(moonX + x * radius, -moonY - y * radius);
		pen.rotate(-heading);
		pen.scale(size, Math.sin(beat) > 0 ? size : -size);
		pen.fill(goose);
		pen.restore();
	}
}

function paintGround(pen: CanvasRenderingContext2D, { aspect, horizon, haze, look }: Scenery) {
	const crest = -horizon - 0.22;
	const ground = pen.createLinearGradient(0, crest, 0, 1);
	ground.addColorStop(0, cssOf(haze, 0));
	ground.addColorStop(0.08, cssOf(mixed(haze, look.blade, 0.4)));
	ground.addColorStop(0.6, cssOf(look.blade.map((v) => v * 0.2)));
	pen.fillStyle = ground;
	pen.fillRect(-aspect, crest, 2 * aspect, 2);
}

function drawPlume(racemes: Float32Array, x: number, y: number, long: number, bend: number, isNear: boolean) {
	const plume = new Path2D();
	const across = (u: number, v: number) => x + (u + 1.2 * bend * v) * long;
	const down = (v: number) => -y - v * long;
	for (let i = 0; i < racemes.length; i += isNear ? 8 : 24) {
		const [ax, ay, bx, by, cx, cy] = racemes.subarray(i, i + 6);
		plume.moveTo(across(ax, ay), down(ay));
		plume.quadraticCurveTo(across(bx, by), down(by), across(cx, cy), down(cy));
	}
	return plume;
}

function paintGrass(pen: CanvasRenderingContext2D, { aspect, horizon, lens, moonX, moonY, unit, eye, haze, look }: Scenery) {
	const kinds = Array.from({ length: KINDS }, (_, kind) => growPlume(kind).racemes);
	const strands = plantField(PLUMES, 0);
	pen.lineCap = "round";
	for (let i = 0; i < strands.length; i += STRAND_FLOATS) {
		const [root, depth, tall, head, lean, , kind] = strands.subarray(i, i + STRAND_FLOATS);
		const scale = 1 / (depth * lens);
		const x = (root - 0.5) * periodAt(depth) * scale;
		if (depth < 2.2 || Math.abs(x) > aspect + 0.5 * scale) continue;

		const bend = lean + STEADY_WIND * look.windStrength;
		const stalk = (tall * look.bladeHeight - head) * scale;
		const foot = horizon + (groundAt(depth) - eye) * scale;
		const neckX = x + bend * stalk * 0.8;
		const neckY = foot + stalk;
		const mist = 1 - Math.exp(-0.03 * Math.max(depth - 4, 0));
		pen.strokeStyle = cssOf(mixed(look.blade.map((v) => v * 0.12), haze, mist));
		pen.lineWidth = Math.max(0.004 * scale, 0.8 / unit);
		pen.beginPath();
		pen.moveTo(x, -foot);
		pen.quadraticCurveTo(x, -foot - stalk * 0.5, neckX, -neckY);
		pen.stroke();

		const away = Math.hypot(neckX - moonX, (neckY - moonY) * (neckY < moonY ? 0.62 : 1));
		const light = 0.9 * Math.exp(-3 * away * away) + 0.2 * Math.exp(-1.1 * away);
		const silk = mixed(look.silver, look.glow, Math.exp(-away));
		const long = head * scale;
		const plume = drawPlume(kinds[kind], neckX, neckY, long, bend, long * unit > 40);
		for (const [wide, share, alpha] of [[0.034, 0.3, 0.5], [0.009, 1, 0.9]]) {
			pen.lineWidth = Math.max(wide * long, 0.6 / unit);
			pen.strokeStyle = cssOf(mixed(silk.map((v) => v * light * share), haze, mist), alpha);
			pen.stroke(plume);
		}
	}
}

export function drawStill(canvas: HTMLCanvasElement, size: Metrics, look: Look, room: number | null) {
	const pen = canvas.getContext("2d");
	if (!pen) return;
	const scenery = describe(size, look, room);
	canvas.width = size.bufferWidth;
	canvas.height = size.bufferHeight;
	pen.setTransform(scenery.unit, 0, 0, scenery.unit, size.bufferWidth / 2, scenery.unit);
	paintNight(pen, scenery);
	if (look.hasMoon) paintMoon(pen, scenery);
	if (look.hasGeese) paintGeese(pen, scenery);
	paintGround(pen, scenery);
	paintGrass(pen, scenery);
}
