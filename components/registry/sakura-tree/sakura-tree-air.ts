import { PANELS, PANEL_WIDE, SCREEN_HIGH, SCREEN_LONG, TAU, clamp, dice, mix, smooth, type Painting } from "./sakura-tree-painting";
import { FOLD } from "./sakura-tree-shaders";

export const MOST_PETALS = 300;
export const MOST_LYING = 560;
export const PETAL_FLOATS = 8;
export const SHADE_FLOATS = 4;

export interface Weather {
	petals: number;
	wind: number;
	direction: number;
	bloomAmount: number;
}
interface Petal {
	from: number;
	x: number;
	y: number;
	z: number;
	vx: number;
	vy: number;
	vz: number;
	size: number;
	phase: number;
	pace: number;
	spin: number;
	turn: number;
	age: number;
	isFlying: boolean;
}
type Place = [x: number, y: number, z: number];

const STEP = 1 / 90;
const REHEARSAL = { passes: 60, step: 1 / 10 };
const AWAKE_FOR = 16;
const FALLING_TIME = 6;
const PEEL = 0.7;
const GROWS_AFTER = 3;
const GROWS_IN = 1.6;
const LANTERN = 0.07;
const DRAG = 3.4;
const PER_BREATH = 18;
const FADES_LAST = 90;
const OPEN_KINDS = 8;
const [C, S] = [Math.cos(FOLD), Math.sin(FOLD)];
const DEEP = (PANEL_WIDE * S) / 2;
const MIDDLE = (SCREEN_LONG * C) / 2;
const wayOf = (panel: number) => (panel % 2) * 2 - 1;

const hang = (x: number, y: number, off = 0): Place => {
	const panel = clamp(Math.floor(x / PANEL_WIDE), 0, PANELS - 1);
	const way = wayOf(panel);
	const along = x - panel * PANEL_WIDE;
	return [panel * PANEL_WIDE * C - MIDDLE + along * C + off * way * S, y, way * DEEP - along * way * S + off * C];
};
const goldAt = (x: number) => {
	const along = clamp((x + MIDDLE) / C, 0, SCREEN_LONG - 1e-4);
	const panel = Math.floor(along / PANEL_WIDE);
	return wayOf(panel) * (DEEP - (along - panel * PANEL_WIDE) * S);
};
const shadeOf = ({ x, y, z }: Petal, [lx, ly, lz]: Place) => {
	let near = Infinity;
	let spot: [x: number, y: number] = [0, 0];
	for (let panel = 0; panel < PANELS; panel++) {
		const way = wayOf(panel);
		const [ex, ez] = [panel * PANEL_WIDE * C - MIDDLE, way * DEEP];
		const t = (way * S * (ex - lx) + C * (ez - lz)) / (way * S * (x - lx) + C * (z - lz));
		if (!(t >= 1) || t >= near) continue;
		const along = (lx + t * (x - lx) - ex) * C - (lz + t * (z - lz) - ez) * way * S;
		const up = ly + t * (y - ly);
		if (along < 0 || along > PANEL_WIDE || up < 0 || up > SCREEN_HIGH) continue;
		near = t;
		spot = [panel * PANEL_WIDE + along, up];
	}
	return { near, spot };
};

export function createAir(painting: Painting) {
	const { blossoms, seed } = painting;
	const roll = dice(seed * 331 + 5);
	const petals = Array.from({ length: MOST_PETALS }, (): Petal => ({ from: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, size: 0, phase: 0, pace: 0, spin: 0, turn: 0, age: 0, isFlying: false }));
	const lying = new Float32Array(MOST_LYING * 4);
	const lost = new Float32Array(blossoms.length);
	const lostFor = new Float32Array(blossoms.length);
	const list = new Float32Array((MOST_PETALS + MOST_LYING) * PETAL_FLOATS);
	const shades = new Float32Array(MOST_PETALS * SHADE_FLOATS);
	const breath = { x: 0, y: 0, power: 0 };
	let landed = 0;
	let clock = 0;
	let awake = AWAKE_FOR;
	let strength = 1;
	let owed = 0;
	let isRehearsed = false;

	const lay = (x: number, z: number, turn: number, size: number) => lying.set([x, z, turn, size], (landed++ % MOST_LYING) * 4);
	const put = (i: number, x: number, y: number, z: number, size: number, phase: number, turn: number, loose: number, shown: number) => {
		const at = i * PETAL_FLOATS;
		list[at] = x;
		list[at + 1] = y;
		list[at + 2] = z;
		list[at + 3] = size;
		list[at + 4] = phase;
		list[at + 5] = turn;
		list[at + 6] = loose;
		list[at + 7] = shown;
	};
	const loosen = (petal: Petal, from: number, push: number) => {
		const { x, y, size } = blossoms[from];
		const angle = roll() * TAU;
		[petal.x, petal.y, petal.z] = hang(x + Math.cos(angle) * size * 0.24, y + Math.sin(angle) * size * 0.24, 0.006);
		petal.vx = push * (roll() - 0.5) * 0.9;
		petal.vy = push * (0.1 + roll() * 0.5);
		petal.vz = push * (0.5 + roll() * 0.7);
		petal.size = size * mix(0.4, 0.5, roll());
		petal.phase = roll() * TAU;
		petal.pace = mix(2.1, 3.7, roll());
		petal.spin = mix(-2.6, 2.6, roll());
		petal.turn = roll() * TAU;
		petal.age = 0;
		petal.from = from;
		petal.isFlying = true;
		lost[from] = 1 + Math.floor(roll() * 5);
		lostFor[from] = 0;
	};
	const canLose = (i: number, bloomAmount: number) => blossoms[i].kind < OPEN_KINDS && !lost[i] && blossoms[i].rank < bloomAmount;
	const pickBlossom = (bloomAmount: number) => {
		for (let tries = 0; tries < 6; tries++) {
			const i = Math.floor(roll() * blossoms.length);
			if (canLose(i, bloomAmount)) return i;
		}
		return -1;
	};
	const idle = () => petals.find(({ isFlying }) => !isFlying);

	const windOf = ({ wind, direction }: Weather) => {
		const speed = Math.tanh(0.075 * wind) * strength;
		return { x: -Math.cos(direction) * speed, z: Math.sin(direction) * speed };
	};
	const gustOf = (weather: Weather) => {
		const gust = 1.1 * (0.75 + 0.35 * Math.sin(clock * 0.53) + 0.25 * Math.sin(clock * 1.27 + 2));
		const blow = windOf(weather);
		return { x: blow.x * gust, z: blow.z * gust * 0.55 };
	};
	const drift = (petal: Petal, gust: { x: number; z: number }, h: number, follow: number) => {
		petal.age += h;
		const loose = smooth(0, PEEL, petal.age);
		petal.phase += petal.pace * h * loose;
		petal.turn += petal.spin * h * loose;
		petal.vx += ((gust.x + 0.2 * Math.sin(petal.phase)) * loose - petal.vx) * follow;
		petal.vy += (-(0.2 + 0.09 * Math.cos(petal.phase * 2)) * loose - petal.vy) * follow;
		petal.vz += ((gust.z + 0.05 + 0.08 * Math.cos(petal.phase * 0.8)) * loose - petal.vz) * follow;
		petal.x += petal.vx * h;
		petal.y += petal.vy * h;
		petal.z = Math.max(petal.z + petal.vz * h, goldAt(petal.x) + 0.006 + 0.02 * loose);
		if (petal.y < 0.004) lay(petal.x, petal.z, petal.turn, petal.size);
		if (petal.y < 0.004 || Math.abs(petal.x) > 2.8 || petal.z > 2.6) petal.isFlying = false;
	};
	const fly = (weather: Weather, h: number) => {
		const gust = gustOf(weather);
		const follow = 1 - Math.exp(-DRAG * h);
		for (const petal of petals) if (petal.isFlying) drift(petal, gust, h, follow);
	};
	const growBack = (dt: number) => {
		for (let i = 0; i < lost.length; i++) {
			if (!lost[i]) continue;
			lostFor[i] += dt;
			const back = smooth(GROWS_AFTER, GROWS_AFTER + GROWS_IN, lostFor[i]);
			lost[i] = back >= 1 ? 0 : Math.floor(lost[i]) + Math.min(back, 0.99);
		}
	};
	const wantedBy = ({ petals: many, bloomAmount }: Weather) => Math.round(clamp(many, 0, MOST_PETALS) * smooth(0, 0.08, bloomAmount));
	const letGo = (weather: Weather, dt: number) => {
		const wanted = wantedBy(weather);
		let missing = wanted;
		for (const { isFlying } of petals) if (isFlying) missing--;
		owed = missing > 0 ? Math.min(owed + ((wanted / FALLING_TIME) * 1.15 + 1) * dt * smooth(0.3, 0.9, strength), missing) : 0;
		for (; owed >= 1; owed--) {
			const from = pickBlossom(weather.bloomAmount);
			const petal = idle();
			if (from >= 0 && petal) loosen(petal, from, 0.12);
		}
	};
	const fill = (weather: Weather) => {
		const wanted = wantedBy(weather);
		const flying = petals.filter(({ isFlying }) => isFlying);
		for (const petal of flying.slice(wanted)) {
			petal.isFlying = false;
			lost[petal.from] = 0;
		}
		const gust = gustOf(weather);
		const follow = 1 - Math.exp(-DRAG * REHEARSAL.step);
		for (let i = flying.length; i < wanted; i++) {
			const from = pickBlossom(weather.bloomAmount);
			const petal = idle();
			if (from < 0 || !petal) continue;
			loosen(petal, from, 0.12);
			const low = petal.y * roll();
			while (petal.isFlying && petal.y > low) drift(petal, gust, REHEARSAL.step, follow);
			lostFor[from] = petal.age;
		}
		growBack(0);
	};
	const pass = (weather: Weather, dt: number, step = STEP) => {
		awake = Math.max(0, awake - dt);
		strength += ((awake > 0 ? 1 : 0) - strength) * (1 - Math.exp(-dt * 0.7));
		if (awake === 0 && strength < 0.02) strength = 0;
		breath.power *= Math.exp(-dt * 2.1);
		if (breath.power < 0.004) breath.power = 0;
		const steps = Math.max(1, Math.ceil(dt / step - 1e-6));
		for (let i = 0; i < steps; i++) {
			clock += dt / steps;
			fly(weather, dt / steps);
		}
		growBack(dt);
		letGo(weather, dt);
	};

	return {
		painting,
		lost,
		list,
		shades,
		breath,
		pass,
		fill,
		windOf,
		wantedBy,
		get strength() {
			return strength;
		},
		get clock() {
			return clock;
		},
		get isCalm() {
			return strength === 0 && breath.power === 0 && !lost.some(Boolean) && !petals.some(({ isFlying }) => isFlying);
		},
		get isRehearsed() {
			return isRehearsed;
		},
		wake() {
			awake = AWAKE_FOR;
		},
		blow() {
			strength = 1;
		},
		rehearse(weather: Weather) {
			isRehearsed = true;
			const { x: blowX } = windOf(weather);
			for (let i = Math.min(MOST_LYING / 2, wantedBy(weather) * 2); i > 0; i--) {
				const { x, size } = blossoms[Math.floor(roll() * blossoms.length)];
				const [from] = hang(x, 0);
				const at = from + blowX * (1 + 5 * roll()) + 0.5 * (roll() - 0.5);
				lay(at, goldAt(at) + 0.03 + 1.3 * roll() ** 1.6, roll() * TAU, size * mix(0.4, 0.5, roll()));
			}
			for (let i = 0; i < REHEARSAL.passes; i++) pass(weather, REHEARSAL.step, REHEARSAL.step);
			awake = AWAKE_FOR;
			strength = 1;
		},
		breathe(x: number, y: number, weather: Weather) {
			Object.assign(breath, { x, y, power: 1 });
			const [bx, by, bz] = hang(x, y);
			for (const petal of petals) {
				if (!petal.isFlying) continue;
				const [dx, dy, dz] = [petal.x - bx, petal.y - by, petal.z - bz];
				const far = Math.hypot(dx, dy, dz);
				const push = 1.6 * Math.exp(-far * far * 9);
				petal.vx += (dx / (far + 0.05)) * push;
				petal.vy += (dy / (far + 0.05)) * push + 0.4 * push;
				petal.vz += Math.abs(dz / (far + 0.05)) * push + 0.5 * push;
			}
			if (!wantedBy(weather)) return;
			const near = blossoms.map((blossom, i) => ({ i, far: Math.hypot(blossom.x - x, blossom.y - y) })).filter(({ i, far }) => far < 0.3 && canLose(i, weather.bloomAmount));
			near.sort((a, b) => a.far - b.far);
			for (const { i, far } of near.slice(0, PER_BREATH)) {
				const petal = idle();
				if (petal) loosen(petal, i, 1.5 * (1 - far / 0.4));
			}
		},
		write(lamp: Place) {
			let [count, behind, shadeCount] = [0, 0, 0];
			for (const isBefore of [false, true]) {
				for (let i = Math.max(0, landed - MOST_LYING); i < landed; i++) {
					const at = (i % MOST_LYING) * 4;
					if (lying[at + 1] > lamp[2] !== isBefore) continue;
					const shown = clamp((i - (landed - MOST_LYING)) / FADES_LAST, 0, 1);
					put(count++, lying[at], 0.004, lying[at + 1], lying[at + 3], 0, lying[at + 2], 1, shown);
				}
				for (const petal of petals) {
					if (!petal.isFlying || petal.z > lamp[2] !== isBefore) continue;
					const loose = smooth(0, PEEL, petal.age);
					put(count++, petal.x, petal.y, petal.z, petal.size, petal.phase, petal.turn, loose, 0);
					const { near, spot } = shadeOf(petal, lamp);
					const reach = petal.size * 0.5 * near;
					const soft = LANTERN * (near - 1) * 1.4 + 0.002;
					const dark = (0.62 * loose * reach * reach) / ((reach + soft) * (reach + soft));
					if (!(dark > 0.03)) continue;
					shades.set([...spot, reach + soft, dark], shadeCount * SHADE_FLOATS);
					shadeCount++;
				}
				if (!isBefore) behind = count;
			}
			return { count, behind, shadeCount };
		},
	};
}
export type Air = ReturnType<typeof createAir>;
