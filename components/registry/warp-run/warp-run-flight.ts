import type { Metrics } from "@/hooks/use-animation-loop";
import { LAPS, MOST_STARS, SHEET, SUN_RADIUS } from "./warp-run-shaders";
import { dice } from "./warp-run-sky";

type Rgb = [number, number, number];

type World = {
	planet: { tilt: number; radius: number; sunBelow: number };
	air: { depth: number; turn: number; warmth: number; glow: number };
	galaxy: { light: number; tint: Rgb; x: number; y: number; along: number; angle: number };
	moon: { x: number; y: number; size: number };
	towns: { light: number; bearing: number };
	weather: [number, number];
	starTwist: number;
	ring?: { lean: number; turn: number };
};

const WORLDS: World[] = [
	{
		planet: { tilt: 0.5, radius: 1.17, sunBelow: 0.012 },
		air: { depth: 0.005, turn: 0, warmth: 0, glow: 0.011 },
		galaxy: { light: 0.12, tint: [1, 1, 1], x: -0.2, y: 0.13, along: 0.5, angle: -0.95 },
		moon: { x: 0.095, y: 0.215, size: 0.0135 },
		towns: { light: 1, bearing: 0 },
		weather: [2.11, 0.53],
		starTwist: 0,
	},
	{
		planet: { tilt: 0.66, radius: 0.92, sunBelow: 0.016 },
		air: { depth: 0.0052, turn: -30, warmth: 0.08, glow: 0.014 },
		galaxy: { light: 0.17, tint: [0.7, 1.05, 1], x: -0.13, y: 0.115, along: 0.8, angle: 0.9 },
		moon: { x: -0.2, y: 0.27, size: 0.0085 },
		towns: { light: 0.7, bearing: 1.1 },
		weather: [0.91, 2.03],
		starTwist: 2.4,
	},
	{
		planet: { tilt: 0.36, radius: 1.24, sunBelow: 0.009 },
		air: { depth: 0.0075, turn: 14, warmth: 0.8, glow: 0.005 },
		galaxy: { light: 0.16, tint: [0.85, 0.95, 1.25], x: -0.2, y: 0.09, along: 0.36, angle: -1.2 },
		moon: { x: 0.27, y: 0.3, size: 0.02 },
		towns: { light: 0.9, bearing: 2.3 },
		weather: [1.73, 0.93],
		starTwist: -1.7,
	},
	{
		planet: { tilt: 0.58, radius: 0.7, sunBelow: 0.02 },
		air: { depth: 0.0036, turn: 6, warmth: 0, glow: 0.008 },
		galaxy: { light: 0.16, tint: [1, 1, 1], x: 0.35, y: 0.06, along: 0.5, angle: -0.3 },
		moon: { x: -0.34, y: 0.2, size: 0.009 },
		towns: { light: 0.8, bearing: 3.4 },
		weather: [0.37, 0.11],
		starTwist: 3.1,
	},
	{
		planet: { tilt: 0.3, radius: 1.2, sunBelow: 0.013 },
		air: { depth: 0.0052, turn: -28, warmth: 0.36, glow: 0.004 },
		galaxy: { light: 0.14, tint: [1, 1, 1], x: 0.195, y: 0.12, along: 0.72, angle: 0.9 },
		moon: { x: 0.2, y: 0.29, size: 0.007 },
		towns: { light: 1, bearing: 4.2 },
		weather: [0.19, 1.31],
		starTwist: -2.6,
		ring: { lean: 0.36, turn: 1.43 },
	},
	{
		planet: { tilt: 0.72, radius: 1.06, sunBelow: 0.018 },
		air: { depth: 0.0046, turn: -45, warmth: 0.5, glow: 0.01 },
		galaxy: { light: 0.16, tint: [1.4, 0.75, 0.75], x: -0.085, y: 0.075, along: 0.42, angle: 1.25 },
		moon: { x: 0.02, y: 0.24, size: 0.032 },
		towns: { light: 0.8, bearing: 5 },
		weather: [1.73, 0.93],
		starTwist: 1.2,
	},
	{
		planet: { tilt: 0.44, radius: 0.8, sunBelow: 0.011 },
		air: { depth: 0.0056, turn: -16, warmth: 1, glow: 0.006 },
		galaxy: { light: 0.12, tint: [1.1, 0.95, 0.95], x: -0.07, y: 0.13, along: 0.5, angle: 0.12 },
		moon: { x: 0.42, y: 0.2, size: 0.009 },
		towns: { light: 0.7, bearing: 5.8 },
		weather: [2.11, 0.53],
		starTwist: -0.8,
	},
];

export const COLORS = { thread: "#eaf1ff", air: "#6fc3ff", dusk: "#ff8a4c", space: "#04060a" };
const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;

const FOCAL = 1.07;
const SUNLIGHT = 9;
const TOP_SPEED = 9;
const FARTHEST = 110;
const FIRM_HOLD = 260;
const HEADROOM = 0.045;
const MOST_LIFT = 0.42;
const FAINT_LIGHTS = [SHEET.glow, SHEET.farLight, SHEET.galaxyLight, SHEET.lamplight];

const BLINK_AT = 0.12;
const CORRIDOR_AT = 0.42;
const NEXT_AIR_AT = 0.44;
const SWAP_AT = 0.52;
const ENTER_AT = 0.54;
const ARRIVING_AT = 0.82;
const DIP_SECONDS = 0.7;
const USUAL_STARS = 24_000;

const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));

const ramp = (from: number, to: number, at: number) => {
	const t = clamp((at - from) / (to - from));
	return t * t * (3 - 2 * t);
};

const drawNear = (value: number, goal: number, share: number) => (Math.abs(goal - value) < 1e-4 ? goal : value + (goal - value) * share);

const readHex = (color: string, fallback: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits && process.env.NODE_ENV !== "production") console.warn(`WarpRun needs a hex color, not "${color}". It uses ${fallback}.`);
	const given = digits ?? fallback.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};

const toLinear = (hex: string) =>
	[1, 3, 5].map((at) => {
		const v = Number.parseInt(hex.slice(at, at + 2), 16) / 255;
		return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
	}) as Rgb;

const toBytes = (color: Rgb) => color.map((v) => Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))).join(" ");

const blend = (a: Rgb, b: Rgb, share: number): Rgb => [
	a[0] + (b[0] - a[0]) * share,
	a[1] + (b[1] - a[1]) * share,
	a[2] + (b[2] - a[2]) * share,
];

const neverZero = ([r, g, b]: Rgb): Rgb => [Math.max(0.004, r), Math.max(0.004, g), Math.max(0.004, b)];

const turnHue = ([r, g, b]: Rgb, degrees: number): Rgb => {
	const angle = (degrees * Math.PI) / 180;
	const c = Math.cos(angle);
	const s = Math.sin(angle) / Math.sqrt(3);
	const k = (1 - c) / 3;
	return neverZero([(c + k) * r + (k - s) * g + (k + s) * b, (k + s) * r + (c + k) * g + (k - s) * b, (k - s) * r + (k + s) * g + (c + k) * b]);
};

const indexOf = (place: number) => (Number.isFinite(place) ? (Math.max(1, Math.round(place)) - 1) % WORLDS.length : 0);

export function readPalette(streakColor: string, accentColor: string, warmColor: string, backgroundColor: string) {
	const hex = {
		thread: readHex(streakColor, COLORS.thread),
		air: readHex(accentColor, COLORS.air),
		dusk: readHex(warmColor, COLORS.dusk),
		space: readHex(backgroundColor, COLORS.space),
	};
	const space = toLinear(hex.space);
	const paper = 0.2126 * space[0] + 0.7152 * space[1] + 0.0722 * space[2] > 0.28;
	return { hex, thread: toLinear(hex.thread), air: toLinear(hex.air), dusk: toLinear(hex.dusk), space, paper, ink: paper ? "#12161f" : "#f2f6fd" };
}

export type Palette = ReturnType<typeof readPalette>;

const airsOf = (palette: Palette) => {
	const warmAir = blend(palette.dusk, palette.thread, 0.25);
	return WORLDS.map(({ air }) => turnHue(blend(palette.air, warmAir, air.warmth), air.turn));
};

export function paintOf(palette: Palette, place: number) {
	const air = toBytes(airsOf(palette)[indexOf(place)]);
	const ground = palette.paper ? palette.space : blend([0, 0, 0], palette.space, 0.07);
	const moonlit = blend(ground, palette.paper ? [0.35, 0.4, 0.5] : [0.8, 0.95, 1.3], palette.paper ? 0.12 : 0.01);
	return { air, ground: toBytes(ground), moonlit: toBytes(moonlit) };
}

export type Look = {
	palette: Palette;
	speed: number;
	streakLength: number;
	steer: number;
	seconds: number;
	stars: number;
};

export const withinRange = ({ palette, speed, streakLength, steer, seconds, stars }: Omit<Look, "stars"> & { stars: string }): Look => ({
	palette,
	speed: clamp(Number(speed) || 0, 0, 4),
	streakLength: clamp(Number(streakLength) || 0),
	steer: clamp(Number(steer) || 0, 0, 1.5),
	seconds: clamp(Number(seconds) || 4, 0.5, 60),
	stars: clamp(Number(stars) || USUAL_STARS, 0, MOST_STARS),
});

export type CopySpot = { left: number; top: number };

export type Stage = "here" | "leaving" | "corridor" | "arriving";

const cruise = (speed: number) => 0.04 * speed * (1 + 1.1 * speed * speed);
const surgeAt = (progress: number) => ramp(0.08, 0.42, progress) * (1 - ramp(0.62, 0.9, progress));

function rimAbove(x: number, tilt: number, radius: number) {
	const cos = Math.cos(radius);
	const toward = (x / FOCAL) * Math.sin(tilt) * Math.sin(radius) + cos;
	const down = -Math.cos(tilt) * Math.sin(radius);
	const a = down * down - cos * cos;
	const b = toward * down;
	const inside = b * b - a * (toward * toward - cos * cos * (1 + (x / FOCAL) ** 2));
	return inside < 0 ? Number.POSITIVE_INFINITY : (FOCAL * (-b - Math.sqrt(inside))) / a;
}

function put(sheet: Float32Array, slot: number, x: number, y: number, z: number) {
	sheet[slot] = x;
	sheet[slot + 1] = y;
	sheet[slot + 2] = z;
}

function putColor(sheet: Float32Array, slot: number, color: Rgb) {
	put(sheet, slot, color[0], color[1], color[2]);
}

function putDirection(sheet: Float32Array, slot: number, tilt: number, angle: number) {
	put(sheet, slot, Math.sin(tilt) * Math.sin(angle), -Math.cos(tilt) * Math.sin(angle), Math.cos(angle));
}

function putRing(sheet: Float32Array, lean: number, turn: number, tilt: number, axis: number) {
	const side = Math.sin(turn) * Math.cos(lean);
	const forward = Math.cos(turn) * Math.cos(lean);
	const outward = forward * Math.cos(axis) - Math.sin(lean) * Math.sin(axis);
	const depth = -forward * Math.sin(axis) - Math.sin(lean) * Math.cos(axis);
	const x = outward * Math.sin(tilt) + side * Math.cos(tilt);
	const y = side * Math.sin(tilt) - outward * Math.cos(tilt);
	put(sheet, SHEET.ring, x, y, depth);
}

export function createFlight() {
	const sheet = new Float32Array(SHEET.length);
	const undimmed = new Float32Array(FAINT_LIGHTS.length);
	const random = dice(77);

	let place = 0;
	let progress = 1;
	let surge = 0;
	let dip = 1;

	let posed = false;
	let posedLook: Look | null = null;
	let posedSize: Metrics | null = null;
	let mixedPalette: Palette | null = null;
	let airs: Rgb[] = [];
	let wide = 1;
	let lean = 1;
	let centerX = 0;
	let centerY = 0;
	let lifts = WORLDS.map(() => 0);
	let lift = 0;
	let pivotX = 0;
	let pivotY = 0;
	let shore = 0;

	let throttle = -1;
	let throttleMoves = false;
	let travel = 0;
	let turn = 0;
	let sway = 0;
	let dazzle = 0;
	let adaptedTo = 0;

	let wantsArm = false;
	let armed = 0;
	let pulled = false;
	let breath = 0;
	let iris = 1;
	let starlight = 1;
	let handX = 0;
	let handY = 0;
	let leadX = 0;
	let leadY = 0;
	let courseX = 0;
	let courseY = 0;
	let bank = 0;
	let bankSpeed = 0;
	let heldAt: number | null = null;
	let firmness = FIRM_HOLD;

	let strike = 0;
	let strikeAngle = -0.5;
	let strikeInland = 0.8;
	let untilStrike = 2.4;

	const goTo = (index: number) => {
		place = index % WORLDS.length;
		posed = false;
	};

	const cutTo = (index: number) => {
		goTo(index);
		travel = (place * 0.37) % 1;
	};

	const setProgress = (at: number) => {
		progress = at;
		surge = surgeAt(at);
		posed = false;
	};

	const jumpOn = (dt: number, seconds: number) => {
		const before = progress;
		setProgress(Math.min(1, before + dt / seconds));
		if (before < SWAP_AT && progress >= SWAP_AT) goTo(place + 1);
	};

	const dipOn = (dt: number) => {
		dip = Math.min(1, dip + dt / DIP_SECONDS);
		posed = false;
	};

	const settle = () => {
		if (progress < SWAP_AT) goTo(place + 1);
		setProgress(1);
		dazzle = 0;
		if (dip < 1) dipOn(DIP_SECONDS);
	};

	const workThrottle = (dt: number, speed: number) => {
		const free = progress >= 1;
		const ready = free && wantsArm && !pulled ? 1 : 0;
		const held = (free ? pulled : progress < BLINK_AT) ? 1 : 0;
		throttleMoves = throttle !== speed || armed !== ready || breath !== held;
		if (!throttleMoves) return;
		throttle = drawNear(throttle, speed, 1 - Math.exp(-dt * 3));
		armed = drawNear(armed, ready, 1 - Math.exp(-dt * (pulled ? 14 : 5)));
		breath = drawNear(breath, held, 1 - Math.exp(-dt * (held ? 20 : 2.6)));
	};

	const speedNow = () => throttle + 0.9 * armed;
	const rateNow = () => cruise(speedNow()) + TOP_SPEED * surge ** 1.25;

	const followHand = (dt: number) => {
		if (Math.abs(handX - courseX) + Math.abs(handY - courseY) < 1e-5) return;
		const share = 1 - Math.exp(-dt * 4.2);
		leadX += (handX - leadX) * share;
		leadY += (handY - leadY) * share;
		courseX += (leadX - courseX) * share;
		courseY += (leadY - courseY) * share;
	};

	const swingBank = (dt: number) => {
		if (heldAt === null && Math.abs(bank) + Math.abs(bankSpeed) < 1e-5) return;
		const stiffness = heldAt === null ? 9 : firmness;
		const damping = heldAt === null ? 3.4 : 1.86 * Math.sqrt(firmness);
		for (let left = dt; left > 0; left -= 1 / 120) {
			const slice = Math.min(left, 1 / 120);
			bankSpeed += (((heldAt ?? 0) - bank) * stiffness - bankSpeed * damping) * slice;
			bank += bankSpeed * slice;
		}
	};

	const brewStorm = (dt: number) => {
		strike *= Math.exp(-dt * 11);
		untilStrike -= dt;
		if (untilStrike > 0) return;
		const again = random() < 0.62;
		if (!again) {
			strikeAngle = (random() < 0.5 ? 1 : -1) * (0.22 + 0.5 * random());
			strikeInland = 0.66 + 0.24 * random();
		}
		strike = Math.max(strike, 0.35 + 0.65 * random());
		untilStrike = again ? 0.05 + 0.16 * random() : 2.2 + 5 * random();
	};

	const poseLens = (size: Metrics, mirrored: boolean) => {
		const blink = ramp(0.02, BLINK_AT, progress) * (1 - ramp(BLINK_AT, 0.21, progress));
		const closed = ramp(0, 0.5, dip) * (1 - ramp(0.5, 1, dip));
		iris = 1 - Math.max(0.6 * blink, closed);
		sheet[SHEET.size] = size.bufferWidth;
		sheet[SHEET.size + 1] = size.bufferHeight;
		sheet[SHEET.focal] = FOCAL;
		sheet[SHEET.mirror] = mirrored ? -1 : 1;
		sheet[SHEET.sigma] = 0.34 + 0.3 * size.dpr - 0.1 * surge;
		starlight = clamp(size.height / 800, 0.34, 1.2);
	};

	const poseSun = (sunBelow: number, tilt: number, approach: number, leaving: boolean) => {
		const p = progress;
		const nearing = leaving ? 0 : ramp(SWAP_AT, 0.64, p);
		const sunk = leaving ? sunBelow + 0.09 * ramp(0, 0.13, p) : (sunBelow - 0.055 * (1 - ramp(0.7, 1, p))) * nearing;
		const heart = Math.tan(Math.min(sunk, -0.5 * SUN_RADIUS * nearing) / 2);
		const sunUp = ramp(0.53, 0.68, p) * (1 - ramp(-0.004, 0.006, sunk));
		putDirection(sheet, SHEET.sun, tilt, sunk);
		sheet[SHEET.heart] = heart * Math.sin(tilt);
		sheet[SHEET.heart + 1] = -heart * Math.cos(tilt);
		sheet[SHEET.glare] = leaving ? 0 : sunUp * (1 + 4 * (1 - approach));
		sheet[SHEET.shine] = SUNLIGHT * (leaving ? 1 - ramp(0.01, 0.13, p) : 1);
	};

	const poseWorld = ({ planet, air, moon, towns, weather, ring }: World, leaving: boolean) => {
		const p = progress;
		const fallen = leaving ? 1 : ramp(0.52, 1, p);
		const approach = 1 - (1 - fallen) * (1 - fallen);
		const landed = 1 / Math.sin(planet.radius) - 1;
		const altitude = landed ** approach * FARTHEST ** (1 - approach);
		const radius = Math.asin(1 / (1 + altitude));
		const gone = leaving ? ramp(0.05, 0.34, p) ** 2 : 0;
		const axis = radius + 1.2 * gone;
		const tilt = planet.tilt * lean;
		const presence = leaving ? 1 - ramp(0.3, 0.44, p) : ramp(0.012, 0.035, radius);

		poseSun(planet.sunBelow, tilt, approach, leaving);
		putDirection(sheet, SHEET.planet, tilt, axis);
		sheet[SHEET.reach] = (1 + altitude) * Math.exp(3 * gone);
		sheet[SHEET.presence] = presence;
		sheet[SHEET.airDepth] = (air.depth * (0.15 + 0.85 * approach * approach)) / Math.tan(radius);
		sheet[SHEET.glow] = air.glow * (leaving ? 1 - ramp(0.12, 0.3, p) : ramp(0.86, 1, p));

		const settled = leaving ? 1 - ramp(0.02, 0.18, p) : ramp(0.8, 0.95, p);
		const moonX = moon.x * lean;
		put(sheet, SHEET.moon, moonX, moon.y, Math.sqrt(1 - moonX * moonX - moon.y * moon.y));
		sheet[SHEET.moonSize] = moon.size;
		sheet[SHEET.moonlight] = settled;
		sheet[SHEET.lamplight] = towns.light * (leaving ? 1 - ramp(0.02, 0.14, p) : ramp(0.86, 1, p));
		shore = towns.bearing;
		sheet[SHEET.weather] = weather[0];
		sheet[SHEET.weather + 1] = weather[1];
		sheet[SHEET.ringLight] = 0;
		if (!ring) return;
		sheet[SHEET.ringLight] = leaving ? settled : presence;
		putRing(sheet, ring.lean, ring.turn - 0.13 * (1 - wide), tilt, axis);
	};

	const poseSky = ({ galaxy, starTwist }: World, leaving: boolean) => {
		const p = progress;
		const x = galaxy.x * lean;
		const cos = Math.cos(galaxy.angle);
		const sin = Math.sin(galaxy.angle);
		sheet[SHEET.rush] = surge;
		sheet[SHEET.twist] = starTwist;
		sheet[SHEET.farLight] = leaving ? 1 - ramp(0.14, 0.28, p) : ramp(0.74, 0.97, p);
		sheet[SHEET.beam] = 1.1 * ramp(0.26, 0.62, p) * (1 - ramp(0.62, 0.78, p));
		sheet[SHEET.dawn] = leaving ? 0 : ramp(0.6, 0.74, p) * (1 - ramp(0.75, 0.87, p));
		sheet[SHEET.galaxyLight] = galaxy.light * (leaving ? 1 - ramp(0.02, 0.18, p) : ramp(0.74, 1, p));
		putColor(sheet, SHEET.galaxy, galaxy.tint);
		sheet[SHEET.galaxyFrame] = cos;
		sheet[SHEET.galaxyFrame + 1] = sin;
		sheet[SHEET.galaxyFrame + 2] = x * sin - galaxy.y * cos;
		sheet[SHEET.galaxyFrame + 3] = galaxy.along - (x * cos + galaxy.y * sin) * (2 / Math.PI);
	};

	const mixPalette = (palette: Palette) => {
		if (mixedPalette === palette) return;
		mixedPalette = palette;
		airs = airsOf(palette);
		putColor(sheet, SHEET.dusk, neverZero(palette.dusk));
		putColor(sheet, SHEET.space, palette.space);
		putColor(sheet, SHEET.thread, neverZero(palette.thread));
		sheet[SHEET.paper] = palette.paper ? 1 : 0;
	};

	const crossOver = () => {
		const behind = progress < SWAP_AT ? place : (place + WORLDS.length - 1) % WORLDS.length;
		const next = (behind + 1) % WORLDS.length;
		putColor(sheet, SHEET.air, blend(airs[behind], airs[next], ramp(NEXT_AIR_AT, ENTER_AT, progress)));
		lift = lifts[behind] * (1 - ramp(0.04, 0.34, progress)) + lifts[next] * ramp(0.62, 0.92, progress);
	};

	const liftOver = ({ left, top }: CopySpot, { tilt, radius }: World["planet"]) =>
		clamp(top + HEADROOM - centerY - rimAbove(left - centerX, tilt * lean, radius), 0, MOST_LIFT);

	const compose = ({ width, height }: Metrics, copy: CopySpot | null) => {
		const aspect = width / height;
		wide = copy ? Number(copy.left > -0.2 * aspect) : clamp((aspect - 0.7) / 0.7);
		lean = 0.45 + 0.55 * wide;
		centerX = (-0.02 * (1 - wide) - 0.176 * wide) * Math.max(1, aspect / 1.6);
		centerY = 0.1 - 0.07 * wide;
		lifts = WORLDS.map(({ planet }) => (copy ? liftOver(copy, planet) : 0));
		pivotX = -0.05 * (1 - wide) + 0.22 * aspect * wide;
		pivotY = -0.27 + 0.08 * wide;
	};

	const pose = (size: Metrics, palette: Palette, mirrored: boolean) => {
		const world = WORLDS[place];
		const leaving = progress < SWAP_AT;
		poseLens(size, mirrored);
		poseWorld(world, leaving);
		poseSky(world, leaving);
		mixPalette(palette);
		crossOver();
		for (let i = 0; i < FAINT_LIGHTS.length; i++) undimmed[i] = sheet[FAINT_LIGHTS[i]];
	};

	const watchGlare = (dt: number) => {
		const glare = Math.min(sheet[SHEET.glare], 1);
		if (glare === dazzle) return;
		dazzle = drawNear(dazzle, glare, 1 - Math.exp(-dt * (glare > dazzle ? 12 : 2.6)));
	};

	const adaptEyes = () => {
		for (let i = 0; i < FAINT_LIGHTS.length; i++) sheet[FAINT_LIGHTS[i]] = undimmed[i] * (1 - 0.9 * dazzle);
		adaptedTo = dazzle;
	};

	const poseSpeed = (speed: number, { streakLength, seconds, stars }: Look) => {
		const cruising = progress < SWAP_AT ? 1 - ramp(0, 0.14, progress) : ramp(0.82, 1, progress);
		const crowding = 0.045 * speed * speed * cruising - 0.035 * breath;
		const haste = (speed * speed) / (1 + speed * speed);
		const underWay = ramp(0, 0.1, surge);
		const rate = rateNow();
		const patience = 20 * streakLength ** 4 * (1 - underWay) * (1 - armed) * (1 - haste);
		const slowness = 2.5 * underWay * (1 - surge) ** 2;
		const openFor = 0.18 * Math.sqrt(streakLength) * (1 + slowness);
		const heldOpen = streakLength * ((2 + 2 * streakLength) * armed + patience);
		const shutter = openFor * Math.max(underWay, haste) + heldOpen;
		const surgeBefore = surge > 0 ? surgeAt(progress - openFor / seconds) : 0;
		const extraLight = Math.max(1, 5 * streakLength) ** (0.6 * surge);
		sheet[SHEET.bend] = Math.exp(-crowding - 1.6 * surge);
		sheet[SHEET.bendBefore] = Math.exp(-crowding - 1.6 * surgeBefore);
		sheet[SHEET.shift] = Math.exp(-1.3 * crowding - 1.05 * surge);
		sheet[SHEET.trail] = rate * shutter * (1 + 0.5 * surge);
		sheet[SHEET.starlight] = starlight * extraLight;
		sheet[SHEET.swarm] = stars / 1000;
		sheet[SHEET.linger] = 1 + slowness + 42 * rate * heldOpen;
		sheet[SHEET.exposure] = Math.min(iris, 1 - 0.36 * breath);
	};

	const holdCourse = (steer: number) => {
		const wave = sway * Math.PI * 2;
		const grip = steer * (1 + 1.6 * surge);
		const roll = bank + 0.07 * steer * courseX + 0.005 * Math.sin(wave * 4) + 0.22 * surge;
		const sin = Math.sin(roll);
		const cos = Math.cos(roll);

		sheet[SHEET.ahead] = centerX - 0.085 * grip * courseX + 0.004 * Math.sin(wave * 7) + pivotX * (cos - 1) + pivotY * sin;
		sheet[SHEET.ahead + 1] = centerY + lift - 0.07 * grip * courseY + 0.003 * Math.sin(wave * 5 + 1) + pivotY * (cos - 1) - pivotX * sin;
		sheet[SHEET.roll] = sin;
		sheet[SHEET.roll + 1] = cos;
		sheet[SHEET.travel] = travel;
		sheet[SHEET.turn] = turn;
		sheet[SHEET.shore] = Math.cos(shore + turn * Math.PI * 2);
		sheet[SHEET.shore + 1] = Math.sin(shore + turn * Math.PI * 2);
		put(sheet, SHEET.strike, strikeAngle, strikeInland, 0.55 * strike);
	};

	return {
		sheet,
		get place() {
			return place + 1;
		},
		get firstLift() {
			return lifts[0];
		},
		stage(): Stage {
			if (progress >= 1) return "here";
			if (progress < CORRIDOR_AT) return "leaving";
			return progress < ARRIVING_AT ? "corridor" : "arriving";
		},
		goTo(world: number) {
			const announced = progress >= CORRIDOR_AT && progress < SWAP_AT;
			const index = (indexOf(world) + (announced ? WORLDS.length - 1 : 0)) % WORLDS.length;
			if (index !== place) cutTo(index);
		},
		next: () => cutTo(place + 1),
		enter: (late: boolean) => setProgress(late ? ARRIVING_AT : ENTER_AT),
		leave: () => setProgress(0),
		settle,
		dip() {
			if (dip >= 0.5) dip = 1 - dip;
		},
		dipping: () => dip < 1,
		isDark: () => dip >= 0.5 && dip < 1,
		aim(x: number, y: number) {
			handX = x;
			handY = y;
		},
		arm(on: boolean) {
			wantsArm = on;
			pulled &&= on;
		},
		pull(on: boolean) {
			pulled = on;
		},
		bankTo(angle: number | null, hold = FIRM_HOLD) {
			heldAt = angle;
			firmness = hold;
		},
		stopSwing() {
			bankSpeed = 0;
		},
		layOut(size: Metrics, copy: CopySpot | null) {
			if (size.width >= 2 && size.height >= 2) compose(size, copy);
		},

		step(dt: number, look: Look, still: boolean) {
			if (throttle < 0 || still) throttle = look.speed;
			if (dip < 1) dipOn(dt);
			if (still) {
				if (progress < 1) settle();
				dazzle = breath = armed = 0;
				leadX = leadY = courseX = courseY = bank = bankSpeed = 0;
				heldAt = null;
				return;
			}
			if (progress < 1) jumpOn(dt, look.seconds);
			followHand(dt);
			swingBank(dt);
			watchGlare(dt);
			workThrottle(dt, look.speed);
			travel = (travel + (dt * rateNow()) / LAPS) % 1;
			turn = (turn + dt * 0.0011) % 1;
			sway = (sway + dt / 113) % 1;
			if (progress >= 1) brewStorm(dt);
			else strike = 0;
		},

		describe(size: Metrics, look: Look, mirrored: boolean) {
			const fresh = !posed || size !== posedSize || look !== posedLook;
			if (fresh) {
				pose(size, look.palette, mirrored);
				posed = progress >= 1 && dip >= 1;
				posedSize = size;
				posedLook = look;
			}
			if (fresh || dazzle !== adaptedTo) adaptEyes();
			if (fresh || throttleMoves) poseSpeed(speedNow(), look);
			holdCourse(look.steer);
		},
	};
}
