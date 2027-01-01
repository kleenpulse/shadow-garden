import { PANELS, PANEL_WIDE, SCREEN_HIGH, SCREEN_LONG, clamp, mix, smooth } from "./sakura-tree-painting";
import { FOLD, ROOM_FLOATS, SLOT } from "./sakura-tree-shaders";

export type SakuraWeather = "clear" | "breezy" | "overcast" | "storm";
export type Light = [red: number, green: number, blue: number];

interface Mood {
	flame: Light;
	lamp: number;
	flicker: number;
	door: Light;
	doorOpen: number;
	metal: Light;
	worn: Light;
	wear: number;
	tarnish: number;
	rain: number;
	wind: number;
}
const GOLD: Light = [1, 0.77, 0.36];
const CANDLE: Light = [1, 0.72, 0.42];
const MOODS: Record<SakuraWeather, Mood> = {
	clear: { flame: CANDLE, lamp: 2.6, flicker: 0.025, door: [0.5, 0.56, 0.66], doorOpen: 0.08, metal: GOLD, worn: [0.16, 0.045, 0.025], wear: 0.85, tarnish: 0, rain: 0, wind: 1 },
	breezy: { flame: [1, 0.69, 0.38], lamp: 2.5, flicker: 0.11, door: [0.5, 0.56, 0.66], doorOpen: 0.1, metal: GOLD, worn: [0.16, 0.045, 0.025], wear: 0.85, tarnish: 0, rain: 0, wind: 1.8 },
	overcast: { flame: [1, 0.79, 0.56], lamp: 1, flicker: 0.02, door: [0.72, 0.84, 1], doorOpen: 0.46, metal: [0.95, 0.94, 0.9], worn: [0.16, 0.12, 0.1], wear: 0.7, tarnish: 0.15, rain: 0, wind: 1.3 },
	storm: { flame: [1, 0.72, 0.45], lamp: 1.5, flicker: 0.16, door: [0.46, 0.58, 0.84], doorOpen: 0.2, metal: [0.72, 0.7, 0.7], worn: [0.1, 0.07, 0.07], wear: 1, tarnish: 1, rain: 1, wind: 3 },
};
const moodOf = (weather: SakuraWeather) => {
	const { flame, lamp, flicker, door, doorOpen, metal, worn, wear, tarnish, rain, wind } = MOODS[weather] ?? MOODS.clear;
	return Float32Array.from([...flame, lamp, ...door, doorOpen, ...metal, tarnish, ...worn, wear, flicker, rain, wind]);
};

export interface Wish {
	distance: number;
	weather: SakuraWeather;
	wind: number;
	direction: number;
	petals: number;
	bloomAmount: number;
	blossom: Light;
	leaf: Light;
}
export interface Lens {
	wide: number;
	high: number;
	bufferHeight: number;
}
export type Hole = [left: number, low: number, right: number, high: number];
const NO_HOLE: Hole = [1, -1, 1, 1];

export const HALF_VIEW = Math.tan((15 * Math.PI) / 180);
const EYE_PER_DISTANCE = 0.5;
const EYE_HEIGHT = 0.96;
const AIM_HEIGHT = 0.74;
const TURNS = 0.55;
const FARTHEST = 1.15;
const LAMP_HOME = { x: -0.62, z: 0.78 };
const LAMP_HIGH = 0.2;
const NARROW = { from: 1.35, to: 0.7, stands: 0.5, lamp: 0.8 };
const USUAL_SHAPE = 1.95;
export const standAt = (distance: number, aspect: number) => {
	const narrow = smooth(NARROW.from, NARROW.to, aspect);
	return { away: distance * EYE_PER_DISTANCE * Math.min(1, (USUAL_SHAPE / aspect) ** 0.3), home: NARROW.stands * narrow, lamp: LAMP_HOME.x + NARROW.lamp * narrow, narrow };
};
const LIT_IN = 1.5;
const STILL = 0.0004;

const unit = ([x, y, z]: number[]) => {
	const long = Math.hypot(x, y, z) || 1;
	return [x / long, y / long, z / long];
};
const cross = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: number[], b: number[]) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

interface Spring {
	at: number;
	pace: number;
	goal: number;
}
const spring = (at: number): Spring => ({ at, pace: 0, goal: at });
const put = (one: Spring, at: number) => Object.assign(one, { at, pace: 0, goal: at });
const settle = (one: Spring, speed: number, dt: number) => {
	const off = one.at - one.goal;
	const rate = (one.pace + speed * off) * dt;
	const decay = Math.exp(-speed * dt);
	one.at = one.goal + (off + rate) * decay;
	one.pace = (one.pace - speed * rate) * decay;
	if (Math.abs(one.at - one.goal) < STILL && Math.abs(one.pace) < STILL) {
		one.at = one.goal;
		one.pace = 0;
	}
	return one.at !== one.goal;
};

export function createRoom(first: Wish) {
	const floats = new Float32Array(ROOM_FLOATS);
	const walk = spring(0);
	const rise = spring(0);
	const lampX = spring(LAMP_HOME.x);
	const lampZ = spring(LAMP_HOME.z);
	const distance = spring(first.distance);
	const bloom = spring(first.bloomAmount);
	const springs = [walk, rise, lampX, lampZ, distance, bloom];
	const mood = moodOf(first.weather);
	const press = { walk: 0, rise: 0, isHeld: false };
	let lit = 0;
	let flame = 1;
	let isChanging = false;
	let stand = standAt(first.distance, 2);
	let eye = [0, EYE_HEIGHT, 4];
	let axes = [
		[1, 0, 0],
		[0, 1, 0],
		[0, 0, 1],
	];

	const spotAt = (x: number, y: number, lens: Lens): [x: number, y: number] | null => {
		const aspect = look(lens);
		const way = [0, 1, 2].map((i) => axes[0][i] * x * HALF_VIEW * aspect + axes[1][i] * y * HALF_VIEW - axes[2][i]);
		for (let panel = 0; panel < PANELS; panel++) {
			const side = (panel % 2) * 2 - 1;
			const [nx, nz] = [side * Math.sin(FOLD), Math.cos(FOLD)];
			const [ex, ez] = [(panel * PANEL_WIDE - SCREEN_LONG / 2) * nz, side * PANEL_WIDE * 0.5 * Math.sin(FOLD)];
			const t = (nx * (ex - eye[0]) + nz * (ez - eye[2])) / (nx * way[0] + nz * way[2]);
			const along = (eye[0] + way[0] * t - ex) * nz - (eye[2] + way[2] * t - ez) * nx;
			const up = eye[1] + way[1] * t;
			if (t > 0 && along >= 0 && along <= PANEL_WIDE && up >= 0 && up <= SCREEN_HIGH) return [panel * PANEL_WIDE + along, up];
		}
		return null;
	};
	const isFilled = (lens: Lens) =>
		[-1, 1].every((x) =>
			[-1, 1].every((y) => {
				const spot = spotAt(x, y, lens);
				return spot && spot[0] > 0.06 && spot[0] < SCREEN_LONG - 0.06 && spot[1] > 0.06 && spot[1] < SCREEN_HIGH - 0.1;
			}),
		);

	const holeOf = ({ wide, high, bufferHeight }: Lens): Hole => {
		const at = SLOT.view;
		const sides: Hole = [-1, -1, 1, 1];
		for (let hinge = 0; hinge <= PANELS; hinge++) {
			const x = (hinge * PANEL_WIDE - SCREEN_LONG / 2) * Math.cos(FOLD);
			const z = ((hinge % 2) - 0.5) * PANEL_WIDE * Math.sin(FOLD);
			for (const y of [0, SCREEN_HIGH]) {
				const [right, up, , deep] = [0, 1, 2, 3].map((i) => floats[at + i] * x + floats[at + 4 + i] * y + floats[at + 8 + i] * z + floats[at + 12 + i]);
				if (deep < 0.1) return NO_HOLE;
				if (y) sides[3] = Math.min(sides[3], up / deep - 4 / bufferHeight);
				else sides[1] = Math.max(sides[1], up / deep + 4 / bufferHeight);
				if (hinge === 0) sides[0] = Math.max(sides[0], right / deep + (4 * high) / (wide * bufferHeight));
				if (hinge === PANELS) sides[2] = Math.min(sides[2], right / deep - (4 * high) / (wide * bufferHeight));
			}
		}
		return sides[0] < sides[2] && sides[1] < sides[3] ? sides : NO_HOLE;
	};

	const limitOf = (value: number, most: number) => most * Math.tanh(value / most);
	const look = ({ wide, high }: Lens) => {
		const aspect = wide / high;
		stand = standAt(distance.at, aspect);
		const walked = limitOf(walk.at, FARTHEST * 1.3);
		eye = [stand.home + walked, EYE_HEIGHT + limitOf(rise.at, 0.4), stand.away];
		const ahead = unit([stand.home + walked * TURNS - eye[0], AIM_HEIGHT - eye[1], -eye[2]]);
		const right = unit(cross(ahead, [0, 1, 0]));
		axes = [right, cross(right, ahead), ahead.map((part) => -part)];
		return aspect;
	};

	const lampAt = (): [x: number, y: number, z: number] => [lampX.at + NARROW.lamp * stand.narrow, LAMP_HIGH, lampZ.at];

	return {
		floats,
		get wind() {
			return mood[18];
		},
		get rain() {
			return mood[17];
		},
		get lamp() {
			return lampAt();
		},
		finish(wish: Wish) {
			lit = LIT_IN;
			mood.set(moodOf(wish.weather));
			distance.goal = wish.distance;
			bloom.goal = wish.bloomAmount;
			for (const one of springs) put(one, one.goal);
			isChanging = false;
		},
		follow(wish: Wish, before: Wish) {
			if (wish.weather !== before.weather) mood.set(moodOf(wish.weather));
			if (wish.distance !== before.distance) put(distance, wish.distance);
			if (wish.bloomAmount !== before.bloomAmount) put(bloom, wish.bloomAmount);
		},
		step(dt: number, wish: Wish, clock: number, strength: number) {
			lit = Math.min(LIT_IN, lit + dt);
			distance.goal = wish.distance;
			bloom.goal = wish.bloomAmount;
			const goal = moodOf(wish.weather);
			const near = 1 - Math.exp(-dt * 2.4);
			isChanging = false;
			mood.forEach((value, i) => {
				const left = goal[i] - value;
				if (Math.abs(left) < 0.002) mood[i] = goal[i];
				else {
					mood[i] = value + left * near;
					isChanging = true;
				}
			});
			flame = 1 + strength * mood[16] * (0.6 * Math.sin(clock * 7.3) + 0.5 * Math.sin(clock * 11.9 + 1) + 0.7 * Math.sin(clock * 2.1 + 2));
			const moving = [settle(walk, press.isHeld ? 22 : 5, dt), settle(rise, press.isHeld ? 22 : 5, dt), settle(lampX, 3.2, dt), settle(lampZ, 3.2, dt), settle(distance, 5, dt), settle(bloom, 4, dt)];
			return isChanging || lit < LIT_IN || moving.some(Boolean);
		},
		grab() {
			Object.assign(press, { walk: walk.at, rise: rise.at, isHeld: true });
			walk.goal = walk.at;
			rise.goal = rise.at;
		},
		pull(right: number, down: number) {
			walk.goal -= (right * 2 * HALF_VIEW * stand.away) / TURNS;
			rise.goal += down * 0.6;
		},
		release(isThrown: boolean) {
			press.isHeld = false;
			walk.goal = clamp(walk.goal + (isThrown ? clamp(walk.pace, -3, 3) * 0.16 : 0), -FARTHEST, FARTHEST);
			rise.goal = clamp(rise.goal, -0.34, 0.34);
		},
		stay() {
			press.isHeld = false;
			Object.assign(walk, { goal: clamp(walk.at, -FARTHEST, FARTHEST), pace: 0 });
			Object.assign(rise, { goal: clamp(rise.at, -0.34, 0.34), pace: 0 });
		},
		undo() {
			press.isHeld = false;
			Object.assign(walk, { goal: press.walk });
			Object.assign(rise, { goal: press.rise });
		},
		carry(x: number, y: number) {
			lampX.goal = clamp(x * 1.5 * (1 - 0.6 * stand.narrow) + walk.at * 0.5 + stand.home - NARROW.lamp * stand.narrow, -1.45, 1.45);
			lampZ.goal = mix(1.15, 0.55, clamp(y * 0.5 + 0.5, 0, 1));
		},
		spotAt,
		set(lens: Lens, wish: Wish, air: { clock: number; strength: number; breath: { x: number; y: number; power: number } }, blow: { x: number; z: number }) {
			const aspect = look(lens);
			const [near, far] = [0.05, 20];
			const scale = [1 / (HALF_VIEW * aspect), 1 / HALF_VIEW, -(far + near) / (far - near)];
			const place = axes.map((axis) => -dot(axis, eye));
			for (let c = 0; c < 4; c++) {
				const [x, y, z] = axes.map((axis, i) => (c < 3 ? axis[c] : place[i]));
				floats.set([x * scale[0], y * scale[1], z * scale[2] + (c === 3 ? (-2 * far * near) / (far - near) : 0), -z], SLOT.view + c * 4);
			}
			const kindled = smooth(0, LIT_IN, lit) * (1 + 0.22 * Math.sin(lit * 17) * (1 - lit / LIT_IN));
			floats.set([...eye, 1.5], SLOT.eye);
			floats.set([...lampAt(), mood[3] * kindled * flame], SLOT.lamp);
			floats.set([mood[0], mood[1], mood[2], kindled * (0.5 + 0.5 * flame)], SLOT.flame);
			floats.set(mood.subarray(4, 8), SLOT.door);
			floats.set(mood.subarray(8, 12), SLOT.metal);
			floats.set(mood.subarray(12, 16), SLOT.worn);
			floats.set([air.clock, 0.018 * air.strength, blow.x * 0.055, blow.z * 0.02], SLOT.wind);
			floats.set([air.breath.x, air.breath.y, air.breath.power * 0.16, (2 * HALF_VIEW) / lens.bufferHeight], SLOT.breath);
			floats.set([...wish.blossom, 0], SLOT.blossom);
			floats.set([...wish.leaf, 0], SLOT.leaf);
			floats.set([bloom.at, 1, 1.1 / lens.wide, mood[17] * air.strength], SLOT.share);
			return { lens: [HALF_VIEW * aspect, HALF_VIEW] as [number, number], turn: axes.flat(), hole: isFilled(lens) ? null : holeOf(lens) };
		},
	};
}
export type Room = ReturnType<typeof createRoom>;
