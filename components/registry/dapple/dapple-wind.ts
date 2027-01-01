export interface Spot {
	x: number;
	y: number;
}

const FULL_TURN = Math.PI * 2;
const STEPS_PER_SECOND = 120;
const PERIODS = [9, 14, 23, 12];
const CALM_POSE = [0.8, 2.1, 1.2, 0.4];
const PATIENCE = 16;
const RISES = 0.9;
const DIES = 2.6;
const CELL = 64;
const REACH = 1 / (2 * 110 * 110);
const STIFFNESS = 28.09;
const DAMPING = 2.332;
const FASTEST_HAND = 1600;
const FASTEST_LEAF = 440;
const HAND = 1.7;
const PUFF = 230;
const HAND_WAITS = 0.1;
const RUSTLE = { way: 600, calms: 0.55, fromPuff: 0.7 };
const PER_CELL = 3;

export function createWind() {
	const phase = new Float32Array(CALM_POSE);
	const grid = { columns: 0, rows: 0, shift: new Float32Array(0) };
	const box = { width: 1, height: 1 };
	const from: Spot = { x: 0, y: 0 };
	const to: Spot = { x: 0, y: 0 };
	let speed = new Float32Array(0);
	let hasHand = false;
	let handRests = 0;
	let strength = 0;
	let patience = PATIENCE;
	let unrest = 0;

	const swing = (dt: number, x: number, y: number, handX: number, handY: number) => {
		const { columns, rows, shift } = grid;
		const hand = Math.sqrt(handX * handX + handY * handY);
		const share = HAND * (hand > FASTEST_HAND ? FASTEST_HAND / hand : 1);
		let most = 0;
		for (let j = 0, n = 0; j < rows; j++)
			for (let i = 0; i < columns; i++, n += PER_CELL) {
				const awayX = (i / (columns - 1)) * box.width - x;
				const awayY = (j / (rows - 1)) * box.height - y;
				const near = hand > 0 ? Math.exp(-(awayX * awayX + awayY * awayY) * REACH) : 0;
				const push = share * near;
				let a = speed[n] + (handX * push - STIFFNESS * shift[n] - DAMPING * speed[n]) * dt;
				let b = speed[n + 1] + (handY * push - STIFFNESS * shift[n + 1] - DAMPING * speed[n + 1]) * dt;
				const fast = Math.sqrt(a * a + b * b);
				if (fast > FASTEST_LEAF) {
					a *= FASTEST_LEAF / fast;
					b *= FASTEST_LEAF / fast;
				}
				speed[n] = a;
				speed[n + 1] = b;
				shift[n] += a * dt;
				shift[n + 1] += b * dt;
				shift[n + 2] = Math.min(1, shift[n + 2] * (1 - dt / RUSTLE.calms) + (near * hand * dt) / RUSTLE.way);
				most = Math.max(most, Math.abs(shift[n]) + Math.abs(shift[n + 1]) + fast * 0.1, 3 * shift[n + 2]);
			}
		return most;
	};

	const hush = () => {
		hasHand = false;
		speed.fill(0);
	};

	return {
		phase,
		grid,
		hush,
		get strength() {
			return strength;
		},
		fit(width: number, height: number) {
			const columns = Math.ceil(width / CELL) + 1;
			const rows = Math.ceil(height / CELL) + 1;
			box.width = width;
			box.height = height;
			if (columns === grid.columns && rows === grid.rows) return;
			grid.columns = columns;
			grid.rows = rows;
			grid.shift = new Float32Array(columns * rows * PER_CELL);
			speed = new Float32Array(columns * rows * PER_CELL);
		},
		wake() {
			patience = PATIENCE;
		},
		sweep(spot: Spot) {
			if (!hasHand) Object.assign(from, spot);
			Object.assign(to, spot);
			hasHand = true;
			handRests = 0;
		},
		lift() {
			hasHand = false;
		},
		puff({ x, y }: Spot) {
			const { columns, rows } = grid;
			unrest = 1;
			for (let j = 0, n = 0; j < rows; j++)
				for (let i = 0; i < columns; i++, n += PER_CELL) {
					const awayX = (i / (columns - 1)) * box.width - x;
					const awayY = (j / (rows - 1)) * box.height - y;
					const away = Math.hypot(awayX, awayY) + 1;
					const near = Math.exp(-away * away * REACH);
					speed[n] += (awayX * near * PUFF) / away;
					speed[n + 1] += (awayY * near * PUFF) / away;
					grid.shift[n + 2] = Math.min(1, grid.shift[n + 2] + near * RUSTLE.fromPuff);
				}
		},
		calmDown() {
			hush();
			grid.shift.fill(0);
			phase.set(CALM_POSE);
			strength = unrest = 0;
		},
		step(dt: number, wind: number) {
			patience = Math.max(0, patience - dt);
			const goal = patience > 0 ? wind : 0;
			strength += (goal - strength) * (1 - Math.exp(-dt / (goal > strength ? RISES : DIES)));
			if (goal === 0 && strength < 0.01) strength = 0;
			if (strength > 0 || unrest > 0.05) for (let i = 0; i < phase.length; i++) phase[i] = (phase[i] + (dt * FULL_TURN) / PERIODS[i]) % FULL_TURN;

			handRests += dt;
			if (handRests > HAND_WAITS) hasHand = false;
			const steps = dt > 0 ? Math.max(1, Math.round(dt * STEPS_PER_SECOND)) : 0;
			const handX = steps && hasHand ? (to.x - from.x) / dt : 0;
			const handY = steps && hasHand ? (to.y - from.y) / dt : 0;
			const isStirred = handX !== 0 || handY !== 0 || unrest > 0.05;
			for (let i = 1; isStirred && i <= steps; i++) {
				const way = i / steps;
				unrest = swing(dt / steps, from.x + (to.x - from.x) * way, from.y + (to.y - from.y) * way, handX, handY);
			}
			if (steps) Object.assign(from, to);
			if (isStirred && unrest <= 0.05) {
				grid.shift.fill(0);
				speed.fill(0);
			}
			return strength > 0 || goal > 0 || unrest > 0.05;
		},
	};
}
export type Wind = ReturnType<typeof createWind>;
