export const RAYS = 64;
export const RAYS_PER_LEAF = 12;
const ROWS = 128;
const GOLDEN_ANGLE = 2.39996323;
const MOON_SIZE = 0.93;
const MOON_WAY = { x: 0.857, y: -0.515 };
const LOW_SUN = { angle: -0.92, stretch: 1.2 };
const DARKEST = 0.74;
const STEELY = [2.5, 2.1, 1.7];

const STEPS_PER_SECOND = 120;
const CRESCENT = 0.41;
const GOES_ACROSS_FROM = 0.3;
const PULL = 8;
const PACE = { ring: 0.055, crescent: 0.36, rim: 1.26, scroll: 6 };
const FADE_TIME = 0.25;
const FADES_FROM = 0.2;
const DAWN_TIME = 1.7;
const STAYS_FOR = 1.6;

const isOpen = (eclipse: number) => eclipse <= 0 || eclipse >= 1;

interface Slant {
	xx: number;
	xy: number;
	yy: number;
}

function mirrored({ xx, xy, yy }: Slant) {
	const { x, y } = MOON_WAY;
	const flip = { xx: x * x - y * y, xy: 2 * x * y, yy: y * y - x * x };
	const spot = 1 / (xx * yy - xy * xy);
	const back = { xx: yy * spot, xy: -xy * spot, yy: xx * spot };
	const a = { xx: xx * flip.xx + xy * flip.xy, xy: xx * flip.xy + xy * flip.yy, yx: xy * flip.xx + yy * flip.xy, yy: xy * flip.xy + yy * flip.yy };
	return new Float32Array([a.xx * back.xx + a.xy * back.xy, a.yx * back.xx + a.yy * back.xy, a.xx * back.xy + a.xy * back.yy, a.yx * back.xy + a.yy * back.yy]);
}

function spiral(count: number) {
	const spots = new Float64Array(count * 2);
	for (let i = 0; i < count; i++) {
		const radius = Math.sqrt((i + 0.5) / count);
		const angle = i * GOLDEN_ANGLE + Math.PI / 2;
		const y = radius * Math.sin(angle);
		const half = Math.sqrt(1 - y * y);
		spots[i * 2] = 0.5 + (y * half + Math.asin(y)) / Math.PI;
		spots[i * 2 + 1] = 0.5 + (0.5 * radius * Math.cos(angle)) / half;
	}
	return { spots, rays: new Float32Array(count * 3) };
}

export function createSun() {
	const wall = spiral(RAYS);
	const leaf = spiral(RAYS_PER_LEAF);
	const lengths = new Float64Array(ROWS + 1);
	const chord = { y: 0, moonAt: 0, half: 0, left: 0, rightFrom: 0, length: 0 };
	const cos = Math.cos(LOW_SUN.angle);
	const sin = Math.sin(LOW_SUN.angle);
	const slant = {
		xx: cos * cos * LOW_SUN.stretch + sin * sin,
		xy: cos * sin * (LOW_SUN.stretch - 1),
		yy: sin * sin * LOW_SUN.stretch + cos * cos,
	};
	const sun = { rays: wall.rays, leafRays: leaf.rays, mirror: mirrored(slant), open: 1, dusk: new Float32Array(3), aim };
	let aimedAt = -1;
	let shone = -1;

	const cut = () => {
		const { y, moonAt } = chord;
		chord.half = Math.sqrt(Math.max(0, 1 - y * y));
		const moon = Math.sqrt(Math.max(0, MOON_SIZE * MOON_SIZE - y * y));
		chord.rightFrom = moon > 0 ? Math.max(-chord.half, moonAt + moon) : chord.half;
		chord.left = Math.max(0, (moon > 0 ? Math.min(chord.half, moonAt - moon) : chord.half) + chord.half);
		chord.length = chord.left + Math.max(0, chord.half - chord.rightFrom);
	};
	const rowOf = (length: number) => {
		let low = 0;
		let high = ROWS;
		while (high - low > 1) {
			const middle = (low + high) >> 1;
			if (lengths[middle] <= length) low = middle;
			else high = middle;
		}
		return low;
	};

	const spread = ({ spots, rays }: ReturnType<typeof spiral>) => {
		for (let i = 0; i * 3 < rays.length; i++) {
			const length = spots[i * 2] * lengths[ROWS];
			const row = rowOf(length);
			const share = (length - lengths[row]) / Math.max(1e-9, lengths[row + 1] - lengths[row]);
			const y = ((row + share) / ROWS) * 2 - 1;
			chord.y = y;
			cut();
			const way = spots[i * 2 + 1] * chord.length;
			const x = way < chord.left ? way - chord.half : chord.rightFrom + way - chord.left;
			const skyX = x * MOON_WAY.x - y * MOON_WAY.y;
			const skyY = x * MOON_WAY.y + y * MOON_WAY.x;
			rays[i * 3] = slant.xx * skyX + slant.xy * skyY;
			rays[i * 3 + 1] = slant.xy * skyX + slant.yy * skyY;
			rays[i * 3 + 2] = 1 - Math.sqrt(Math.max(0, 1 - x * x - y * y));
		}
	};

	function aim({ value, glow }: Pick<Moon, "value" | "glow">) {
		if (value === aimedAt && glow === shone) return;
		aimedAt = value;
		shone = glow;
		chord.moonAt = (1 - 2 * value) * (1.02 + MOON_SIZE);
		for (let row = 0; row < ROWS; row++) {
			chord.y = ((row + 0.5) / ROWS) * 2 - 1;
			cut();
			lengths[row + 1] = lengths[row] + chord.length;
		}
		sun.open = (lengths[ROWS] * 2) / ROWS / Math.PI;
		const light = DARKEST + (1 - DARKEST) * Math.sqrt(sun.open) * glow;
		for (let i = 0; i < 3; i++) sun.dusk[i] = light ** STEELY[i];
		spread(wall);
		spread(leaf);
	}

	return sun;
}
export type Sun = ReturnType<typeof createSun>;

export function createMoon() {
	let mode: "follow" | "hold" | "leave" | "cross" = "follow";
	let value = 0;
	let speed = 0;
	let goal = 0;
	let asked = 0;
	let streak = 0;
	let glow = 1;
	let stay = 0;

	const paceAt = () => {
		if (streak > 2) return PACE.scroll;
		const away = Math.abs(value - 0.5);
		const ring = Math.min(1, Math.max(0, (away - 0.02) / 0.07));
		const rim = Math.min(1, Math.max(0, (away - 0.22) / 0.28));
		return PACE.ring + (PACE.crescent - PACE.ring) * ring * ring * (3 - 2 * ring) + (PACE.rim - PACE.crescent) * rim * rim;
	};
	const pullTo = (end: number, time: number) => {
		const fastest = paceAt();
		speed += (PULL * PULL * (end - value) - 2 * PULL * speed) * time;
		speed = Math.min(fastest, Math.max(-fastest, speed));
		value += speed * time;
	};
	const settle = (end: number) => {
		value = isOpen(end) ? 0 : end;
		speed = 0;
		if (mode !== "hold") mode = "follow";
	};
	const nextStep = (eclipse: number, time: number) => {
		if (mode === "hold") {
			pullTo(value > 0.5 ? 1 - CRESCENT : CRESCENT, time);
			return true;
		}
		if (mode === "follow" && value < 0.02 && eclipse > 0.5) value = 1;
		if (mode === "follow" && value > 0.98 && eclipse < 0.5) value = 0;
		const isCrossing = mode === "cross";
		const end = isCrossing || (mode === "leave" && isOpen(eclipse)) ? goal : eclipse;
		pullTo(end, time);
		const isThere = Math.abs(end - value) < 0.004 && Math.abs(speed) < 0.02;
		if (isThere) settle(end);
		return !isThere || (isCrossing && !isOpen(eclipse));
	};
	const leaveFor = (side: 0 | 1) => {
		if (mode !== "hold") return;
		mode = "leave";
		goal = side;
	};
	const place = (eclipse: number) => {
		mode = "follow";
		glow = 1;
		asked = eclipse;
		settle(eclipse);
	};

	return {
		place,
		get glow() {
			return glow;
		},
		get value() {
			return Math.min(1, Math.max(0, value));
		},
		hold() {
			mode = "hold";
		},
		release() {
			leaveFor(value > GOES_ACROSS_FROM ? 1 : 0);
		},
		takeBack() {
			leaveFor(0);
		},
		cross() {
			if (mode === "hold") return;
			if (value > 0.98) value = 0;
			mode = "cross";
			goal = 1;
			stay = STAYS_FOR;
		},
		step(dt: number, eclipse: number) {
			let isMoving = true;
			glow = 1;
			streak = eclipse === asked ? Math.max(0, streak - dt * 6) : Math.min(5, streak + 1);
			asked = eclipse;
			const steps = dt > 0 ? Math.max(1, Math.round(dt * STEPS_PER_SECOND)) : 0;
			for (let i = 0; i < steps; i++) isMoving = nextStep(eclipse, dt / steps);
			return isMoving;
		},
		fadeTo(dt: number, eclipse: number) {
			if (mode === "cross" && value === CRESCENT && glow === 1) stay -= dt;
			if (mode === "leave" || (mode === "cross" && stay <= 0)) mode = "follow";
			const end = mode !== "follow" ? CRESCENT : isOpen(eclipse) ? 0 : eclipse;
			const away = Math.abs(end - value);
			speed = 0;
			if (Math.min(away, 1 - away) < FADES_FROM) value = end;
			else glow = Math.max(0, glow - dt / FADE_TIME);
			if (glow === 0) value = end;
			if (value === end) glow = Math.min(1, glow + dt / FADE_TIME);
			return glow < 1 || value !== end || mode === "cross";
		},
		waitAt(eclipse: number) {
			glow = 1;
			if (eclipse !== asked) place(eclipse);
			return false;
		},
	};
}
export type Moon = ReturnType<typeof createMoon>;

export function createDawn() {
	let light = 0;
	return {
		get light() {
			return light;
		},
		rise(dt: number) {
			light = Math.min(1, light + dt / DAWN_TIME);
			return light < 1;
		},
		finish() {
			light = 1;
		},
		restart() {
			light = 0;
		},
	};
}
export type Dawn = ReturnType<typeof createDawn>;
