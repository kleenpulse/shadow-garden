import { CREST, NEAREST, clamp, dice, groundAt, periodAt, smooth } from "./silvergrass-field";

export const WAKE = { columns: 96, rows: 24 };

export interface View {
	aspect: number;
	lens: number;
	horizon: number;
	eye: number;
	yaw: number;
	walk: number;
	tall: number;
}

export interface Hand {
	x: number;
	y: number;
	drag: number;
	reach: number;
	strength: number;
}

export interface Ring {
	x: number;
	depth: number;
	age: number;
}

export const BEYOND = 99;
export interface Lane {
	x: number;
	front: number;
	back: number;
	peek: number;
}

const { columns, rows } = WAKE;
const CELLS = columns * rows;
const SPRINGY = { stiff: 52, grip: 3 };
const HEAVY = { stiff: 21, grip: 6 };
const FALLEN = 2.1;
const TICK = 1 / 120;
const RING_SPEED = 9;
export const RING_LIFE = 3.6;

const DEPTHS = Float64Array.from({ length: rows }, (_, row) => NEAREST * (CREST / NEAREST) ** (row / (rows - 1)));
const canopyAt = (view: View, depth: number, height: number) => (groundAt(depth) + height * view.tall - view.eye) / (depth * view.lens) + view.horizon;
const partingAt = (lane: Lane, depth: number) => Math.max(lane.peek, smooth(lane.front, lane.front - 2, depth) * smooth(lane.back - 4, lane.back, depth));

export function findGround(view: View, x: number, y: number): Ring {
	let near = NEAREST;
	let far = CREST;
	for (let i = 0; i < 14; i++) {
		const middle = (near + far) / 2;
		if (canopyAt(view, middle, 1.7) < y) near = middle;
		else far = middle;
	}
	return { x: near * (x * view.lens + Math.tan(view.yaw)) + view.walk, depth: near, age: 0 };
}

export function createWake(view: View, hand: Hand, rings: Ring[], lane: Lane) {
	const random = dice(8);
	const cells = new Float32Array(CELLS * 2);
	const speed = new Float32Array(CELLS);
	const firm = Float32Array.from({ length: CELLS }, () => 0.75 + 0.5 * random());
	const isAwake = new Uint8Array(rows);
	let isCalm = true;

	const swing = (i: number, goal: number, push: number, dt: number, stalk: typeof SPRINGY) => {
		const ticks = Math.ceil(dt / TICK);
		const tick = dt / Math.max(ticks, 1);
		const stiff = stalk.stiff * firm[i];
		const grip = stalk.grip + 5 * Math.min(1, Math.abs(goal));
		for (let j = 0; j < ticks; j++) {
			speed[i] += ((goal - cells[i * 2]) * stiff - speed[i] * grip + push) * tick;
			cells[i * 2] += speed[i] * tick;
		}
		cells[i * 2 + 1] = Math.max(cells[i * 2 + 1] * (1 - 2.4 * dt), Math.min(1, Math.abs(speed[i]) * 0.21 + Math.abs(push) * 0.022));
	};
	const calmDown = (row: number) => {
		cells.fill(0, row * columns * 2, (row + 1) * columns * 2);
		speed.fill(0, row * columns, (row + 1) * columns);
	};
	const graspAt = (depth: number, reach: number) => {
		if (hand.strength < 0.01) return 0;
		const miss = Math.max(hand.y - canopyAt(view, depth, 1.7), canopyAt(view, depth, 0.7) - hand.y, 0) / reach;
		return miss < 2 ? hand.strength * Math.exp(-miss * miss) : 0;
	};
	const pushOfRings = (x: number, depth: number) => {
		let push = 0;
		for (let i = 0; i < rings.length; i++) {
			const off = x - rings[i].x;
			const away = Math.hypot(off, depth - rings[i].depth);
			const edge = (away - rings[i].age * RING_SPEED) / 1.3;
			if (Math.abs(edge) < 2.5) push += (off / (away + 0.2) + 0.35) * 46 * Math.exp(-edge * edge - rings[i].age * 0.12);
		}
		return push;
	};

	const moveRow = (row: number, dt: number, isStill: boolean) => {
		const depth = DEPTHS[row];
		const scale = 1 / (depth * view.lens);
		const reach = clamp(hand.reach * scale * 0.42, 0.06, 0.16 + 0.2 * hand.reach);
		const grasp = graspAt(depth, reach);
		const opening = FALLEN * partingAt(lane, depth);
		const isPushed = grasp > 0.01 || opening > 0.001 || rings.length > 0;
		if (!isPushed && !isAwake[row]) return;

		const period = periodAt(depth);
		const half = period / 2;
		const stride = period / columns;
		const middle = view.walk + depth * Math.tan(view.yaw);
		const handX = hand.x / scale;
		const handWide = reach / scale;
		const laneX = lane.x / scale;
		const lying = 0.22 + 0.025 * depth;
		const upright = 0.72 + 0.07 * depth;
		const isRising = lane.back > depth && lane.back < BEYOND;
		const turns = -0.5 / columns - middle / period;
		const first = row * columns;
		let across = (turns - Math.floor(turns)) * period - half;
		let most = 0;
		for (let i = first; i < first + columns; i++) {
			across += stride;
			if (across > half) across -= period;
			let goal = 0;
			let push = rings.length ? pushOfRings(across + middle, depth) : 0;
			const off = (across - handX) / handWide;
			if (grasp > 0.01 && Math.abs(off) < 2.5) {
				const near = grasp * Math.exp(-off * off);
				goal = 2 * off * near;
				push += hand.drag * near;
			}
			const aside = Math.abs(across - laneX);
			if (opening > 0.001) goal += Math.sign(across - laneX) * opening * smooth(upright, lying, aside);
			const isAtRest = !goal && !push && !speed[i] && !cells[i * 2];
			if (isAtRest) continue;
			if (isStill) {
				cells[i * 2] = goal;
				cells[i * 2 + 1] = speed[i] = 0;
			} else swing(i, goal, push, dt, isRising && aside < upright ? HEAVY : SPRINGY);
			most = Math.max(most, Math.abs(cells[i * 2]) + cells[i * 2 + 1]);
		}
		isAwake[row] = isPushed || most > 0.004 ? 1 : 0;
		if (isAwake[row]) isCalm = false;
		else calmDown(row);
	};

	return {
		cells,
		step(dt: number, isStill: boolean) {
			const isShut = lane.peek < 0.001 && lane.back > CREST + 4;
			if (isCalm && hand.strength < 0.01 && isShut && !rings.length) return false;
			isCalm = true;
			for (let row = 0; row < rows; row++) moveRow(row, dt, isStill);
			return true;
		},
	};
}
