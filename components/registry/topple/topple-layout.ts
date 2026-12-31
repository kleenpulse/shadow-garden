export const MOST = 32;
export const WIDE = 0.5;
export const THICK = 0.16;

const EYE = 10;
const PITCH = (28 * Math.PI) / 180;
const TAN = Math.tan((13 * Math.PI) / 180);
const NEAR = 0.5;
const FAR = 60;
const DEGREES = 180 / Math.PI;
const STEEPEST = 1.22;
const SAMPLES = 97;
const FIRST_STRIDE = 0.16;
const LAST_STRIDE = 0.006;
const WALL_TURN = (13 * Math.PI) / 180;
const MARGIN = 0.04;
const LEAST_TURN = 0.2;
const SEARCHED_AT = 720;

const UPRIGHT = [1.25, 1.0, 1.05, 0.2, 0.34, 0.36];
const HOME = {
	wide: { start: [0.07, 0.54], curve: [1.0, 1.16, 0.99, 0.43, 0.58, 0.31], short: [0.78, 1.08, 0.99, 0.6, 0.7, 0.35] },
	tall: { start: [0.12, 0.9], curve: UPRIGHT, short: UPRIGHT },
};

export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export interface Camera {
	width: number;
	height: number;
	mirrored: boolean;
	tanX: number;
	pivot: number[];
	eye: Float32Array;
	axes: Float32Array;
	matrix: Float32Array;
}

export interface Row {
	count: number;
	x: Float64Array;
	z: Float64Array;
	wayX: Float64Array;
	wayZ: Float64Array;
	height: Float64Array;
	gap: Float64Array;
	curve: number[] | null;
	stride: number;
}

export interface Plan {
	words: Box | null;
	button: Box | null;
	tallest: number;
	spacing: number;
}

export const clamp = (value: number, low: number, high: number) =>
	value > low ? Math.min(value, high) : low;

const over = (value: number, limit: number) => Math.max(0, value - limit);

export const ray = [0, 0, 0];
export const spot = [0, 0];
const ground = [0, 0];

export function createCamera(width: number, height: number, mirrored: boolean): Camera {
	const camera = {
		width,
		height,
		mirrored,
		tanX: (TAN * width * (mirrored ? -1 : 1)) / height,
		pivot: [0, 0],
		eye: new Float32Array(3),
		axes: new Float32Array(9),
		matrix: new Float32Array(16),
	};
	aimCamera(camera, 0, 0, 0);
	return camera;
}

export function aimCamera({ eye, axes, matrix, tanX, pivot }: Camera, yaw: number, tilt: number, dip: number) {
	const cosPitch = Math.cos(PITCH + tilt);
	const sinPitch = Math.sin(PITCH + tilt);
	const cosYaw = Math.cos(yaw);
	const sinYaw = Math.sin(yaw);
	const [x, z] = pivot;
	axes[0] = cosYaw;
	axes[1] = 0;
	axes[2] = -sinYaw;
	axes[3] = -sinYaw * sinPitch;
	axes[4] = cosPitch;
	axes[5] = -cosYaw * sinPitch;
	axes[6] = sinYaw * cosPitch;
	axes[7] = sinPitch;
	axes[8] = cosYaw * cosPitch;
	const shiftX = x - axes[0] * x - axes[2] * z;
	const shiftY = -Math.sin(PITCH) * z - axes[3] * x - axes[5] * z;
	const shiftZ = Math.cos(PITCH) * z - axes[6] * x - axes[8] * z - EYE;
	for (let k = 0; k < 3; k++) eye[k] = -axes[k] * shiftX - axes[3 + k] * shiftY - axes[6 + k] * shiftZ;
	for (let column = 0; column < 4; column++) {
		const moved = column === 3;
		const right = moved ? shiftX : axes[column];
		const up = moved ? shiftY : axes[3 + column];
		const back = moved ? shiftZ : axes[6 + column];
		const depth = (-(FAR + NEAR) / (FAR - NEAR)) * back;
		matrix[column * 4] = right / tanX;
		matrix[column * 4 + 1] = up / TAN - back * dip;
		matrix[column * 4 + 2] = moved ? depth - (2 * FAR * NEAR) / (FAR - NEAR) : depth;
		matrix[column * 4 + 3] = -back;
	}
}

export const unitsPerPixel = ({ height }: Camera) => (2 * TAN * EYE) / height;

export function lookThrough({ width, height, tanX, axes }: Camera, x: number, y: number) {
	const right = ((x / width) * 2 - 1) * tanX;
	const up = (1 - (y / height) * 2) * TAN;
	for (let k = 0; k < 3; k++) ray[k] = axes[k] * right + axes[3 + k] * up - axes[6 + k];
}

function lookAtFloor(camera: Camera, x: number, y: number) {
	lookThrough(camera, x, y);
	const reach = -camera.eye[1] / ray[1];
	ground[0] = camera.eye[0] + ray[0] * reach;
	ground[1] = camera.eye[2] + ray[2] * reach;
}

export function project({ width, height, matrix: m }: Camera, x: number, y: number, z: number) {
	const w = m[3] * x + m[7] * y + m[11] * z + m[15];
	spot[0] = (((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) * 0.5 + 0.5) * width;
	spot[1] = (0.5 - ((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) * 0.5) * height;
}

export function projectCorner(row: Row, camera: Camera, i: number, side: number, up: number, front: number) {
	const size = row.height[i];
	const across = side * WIDE * 0.5 * size;
	const along = front * THICK * 0.5 * size;
	project(
		camera,
		row.x[i] + row.wayZ[i] * across + row.wayX[i] * along,
		up * size,
		row.z[i] - row.wayX[i] * across + row.wayZ[i] * along,
	);
}

export function createRow(count: number): Row {
	const floats = () => new Float64Array(MOST);
	return {
		count,
		x: floats(),
		z: floats(),
		wayX: floats(),
		wayZ: floats(),
		height: floats(),
		gap: floats(),
		curve: null,
		stride: FIRST_STRIDE,
	};
}

const pathX = new Float64Array(SAMPLES);
const pathZ = new Float64Array(SAMPLES);
const length = new Float64Array(SAMPLES);
const knots = new Float64Array(8);

function drawPath(camera: Camera, start: number[], curve: number[]) {
	const { width, height } = camera;
	for (let k = 0; k < 4; k++) {
		if (k === 0) lookAtFloor(camera, start[0], start[1]);
		else lookAtFloor(camera, curve[k * 2 - 2] * width, curve[k * 2 - 1] * height);
		knots[k * 2] = ground[0];
		knots[k * 2 + 1] = ground[1];
	}
	for (let i = 0; i < SAMPLES; i++) {
		const t = i / (SAMPLES - 1);
		const u = 1 - t;
		const a = u * u * u;
		const b = 3 * u * u * t;
		const c = 3 * u * t * t;
		const d = t * t * t;
		pathX[i] = a * knots[0] + b * knots[2] + c * knots[4] + d * knots[6];
		pathZ[i] = a * knots[1] + b * knots[3] + c * knots[5] + d * knots[7];
		length[i] = i ? length[i - 1] + Math.hypot(pathX[i] - pathX[i - 1], pathZ[i] - pathZ[i - 1]) : 0;
	}
}

function standAlongPath(row: Row, growth: number, spacing: number) {
	const { count, x, z, wayX, wayZ, height, gap } = row;
	let steps = 0;
	for (let i = 1; i < count; i++) steps += spacing * 0.5 * (growth ** (i - 1) + growth ** i);
	const smallest = length[SAMPLES - 1] / steps;
	let at = 0;
	let k = 1;
	for (let i = 0; i < count; i++) {
		height[i] = smallest * growth ** i;
		if (i) at += spacing * 0.5 * (height[i - 1] + height[i]);
		while (k < SAMPLES - 1 && length[k] < at) k++;
		const share = clamp((at - length[k - 1]) / (length[k] - length[k - 1] || 1), 0, 1);
		x[i] = pathX[k - 1] + (pathX[k] - pathX[k - 1]) * share;
		z[i] = pathZ[k - 1] + (pathZ[k] - pathZ[k - 1]) * share;
	}
	for (let i = 0; i < count; i++) {
		const from = Math.max(0, i - 1);
		const to = Math.min(count - 1, i + 1);
		const span = Math.hypot(x[to] - x[from], z[to] - z[from]) || 1;
		wayX[i] = (x[to] - x[from]) / span;
		wayZ[i] = (z[to] - z[from]) / span;
		gap[i] = i < count - 1 ? Math.hypot(x[i + 1] - x[i], z[i + 1] - z[i]) : 0;
	}
}

const shortness = ({ count }: Row) => clamp((26 - count) / 10, 0, 1);
const wideness = ({ width, height }: Camera) => clamp((width / height - 1) / 0.4, 0, 1);

function bendFaults({ count, wayX, wayZ, height, gap }: Row, spacing: number) {
	let faults = 0;
	for (let i = 1; i < count; i++) {
		const turn = Math.acos(Math.min(1, wayX[i] * wayX[i - 1] + wayZ[i] * wayZ[i - 1])) * DEGREES;
		const room = 0.475 * spacing * (height[i - 1] + height[i]);
		faults += over(turn, 17) * 1.4 + (over(room, gap[i - 1]) * 400) / height[i];
	}
	return faults;
}

function projectLanded(row: Row, camera: Camera, k: number) {
	const last = row.count - 1;
	const size = row.height[last];
	const along = ((k & 1) + THICK / 2) * size;
	const across = (k & 2 ? 0.5 : -0.5) * WIDE * size;
	project(
		camera,
		row.x[last] + row.wayX[last] * along + row.wayZ[last] * across,
		k & 4 ? THICK * size : 0,
		row.z[last] + row.wayZ[last] * along - row.wayX[last] * across,
	);
}

function landingFaults(row: Row, camera: Camera, words: Box | null) {
	const { width, height } = camera;
	let left = Infinity;
	let top = Infinity;
	let bottom = -Infinity;
	for (let k = 0; k < 8; k++) {
		projectLanded(row, camera, k);
		left = Math.min(left, spot[0]);
		top = Math.min(top, spot[1]);
		bottom = Math.max(bottom, spot[1]);
	}
	const high = over(height * 0.03, top) * 0.3;
	if (!words) return high + over(width * 0.05, left) * 0.5;
	if (width < height) return high + over(bottom, words.top - 14) * 0.6 + over(8, left) * 0.3;
	return high + over(words.right + 26, left) * 0.6 + over(left, words.right + width * (0.1 + 0.22 * shortness(row))) * 0.12;
}

function placeFaults(row: Row, camera: Camera, words: Box | null) {
	const { width, height } = camera;
	const wide = width >= height;
	const below = words ? clamp(words.bottom / height + 0.1, 0.84, 0.97) : 0.7;
	const lowest = height * (wide ? below : 0.99);
	let faults = 0;
	let right = 0;
	for (let i = 0; i < row.count; i++)
		for (let k = 0; k < 4; k++) {
			projectCorner(row, camera, i, k & 1 ? 1 : -1, k >> 1, 0);
			right = Math.max(right, spot[0]);
			faults += over(spot[0], width - 10) * 0.12;
			if (k < 2) faults += over(spot[1], lowest) * 0.2;
			if (!words || i === 0) continue;
			const inX = Math.min(spot[0] - words.left + 14, words.right + 14 - spot[0]);
			const inY = Math.min(spot[1] - words.top + 10, words.bottom - spot[1] - 34);
			if (inX > 0 && inY > 0) faults += Math.min(inX, inY) * 0.5;
		}
	const [least, most] = wide ? [0.94, 0.955] : [0.97, Infinity];
	return faults + (over(width * least, right) + over(right, width * most)) * 0.09;
}

function lastBlockFaults(row: Row, camera: Camera) {
	const { height } = camera;
	const last = row.count - 1;
	const size = row.height[last];
	let faults = 0;
	for (let i = 0; i < row.count - 7; i++) {
		let nearest = Infinity;
		for (let k = 0; k <= 4; k++) {
			const along = size * k * 0.25;
			const x = row.x[last] + row.wayX[last] * along - row.x[i];
			const z = row.z[last] + row.wayZ[last] * along - row.z[i];
			nearest = Math.min(nearest, Math.hypot(x, z));
		}
		faults += over(0.32 * size + 0.6 * row.height[i], nearest) * 40;
	}
	projectCorner(row, camera, last, 0, 0, 0);
	const foot = spot[1];
	projectCorner(row, camera, last, 0, 1, 0);
	const wide = wideness(camera);
	const wanted = height * (0.3 + 0.14 * wide);
	return faults + over(wanted, foot - spot[1]) * 0.16 + over(height * (0.03 - 0.13 * wide), spot[1]) * 0.25;
}

function inMiniature({ width, height, mirrored }: Camera, plan: Plan) {
	const scale = Math.min(1, SEARCHED_AT / Math.min(width, height));
	const shrink = (box: Box | null) =>
		box && {
			left: scale * (mirrored ? width - box.right : box.left),
			top: scale * box.top,
			right: scale * (mirrored ? width - box.left : box.right),
			bottom: scale * box.bottom,
		};
	return {
		camera: createCamera(width * scale, height * scale, false),
		words: shrink(plan.words),
		button: shrink(plan.button),
	};
}

export function hangWindow(row: Row, view: Camera, plan: Plan, sun: number[]) {
	const { camera, words } = inMiniature(view, plan);
	const { width, height } = camera;
	const cos = Math.cos(WALL_TURN);
	const sin = Math.sin(WALL_TURN);
	const slant = (sun[0] * cos + sun[2] * sin) / (sun[2] * cos - sun[0] * sin);
	const axes = [cos + sin * slant, sin - cos * slant, -sin, cos];
	const along = (x: number, y: number, axis: number) => {
		lookAtFloor(camera, x, y);
		return ground[0] * axes[axis] + ground[1] * axes[axis + 1];
	};
	let left = along(-width * 0.2, height * 0.5, 0);
	let right = -Infinity;
	let far = along(width * 0.5, height * 0.05, 2);
	let near = along(0, height * 0.87, 2);
	for (let k = 0; words && k < 4; k++) {
		const x = k & 1 ? words.right : words.left;
		const y = k & 2 ? words.bottom + height * 0.05 : words.top;
		left = Math.min(left, along(x, y, 0) - 0.4);
		right = Math.max(right, along(x, y, 0) + 0.4);
		far = Math.min(far, along(x, y, 2) - 0.4);
		near = Math.max(near, along(x, y, 2));
	}
	for (let i = 0; i < row.count; i++) {
		const margin = 0.35 * row.height[i] + 0.25;
		right = Math.max(right, row.x[i] * axes[0] + row.z[i] * axes[1] + margin);
		near = Math.max(near, row.x[i] * axes[2] + row.z[i] * axes[3] + margin + 0.6);
	}
	const rail = along(width * 0.5, height * (width >= height ? 0.2 : 0.3), 2);
	const bar = words
		? along(words.right + width * 0.03, (words.top + words.bottom) / 2, 0)
		: along(width * 0.33, height * 0.5, 0);
	return new Float32Array([...axes, left, right, far, near, bar, rail, 0, 0]);
}

function startOf(words: Box | null, button: Box | null, width: number, height: number, home: number[]) {
	const beside = button ?? words;
	if (!words || !beside) return [home[0] * width, home[1] * height];
	const x = beside.right + Math.max(20, width * 0.026);
	return x < width * 0.9 ? [x, beside.bottom - 2] : [words.left + 8, words.top - 14];
}

function edgeOfFirst(row: Row, camera: Camera, up: number, axis: number) {
	let edge = Infinity;
	for (let k = 0; k < 4; k++) {
		projectCorner(row, camera, 0, k & 1 ? 1 : -1, up, k & 2 ? 1 : -1);
		edge = Math.min(edge, spot[axis]);
	}
	return edge;
}

function strayed(row: Row, camera: Camera, text: Box | null) {
	let most = 0;
	for (let k = -8; k < row.count * 4; k++) {
		if (k < 0) projectLanded(row, camera, k + 8);
		else projectCorner(row, camera, k >> 2, k & 1 ? 1 : -1, (k >> 1) & 1, 0);
		const [x, y] = spot;
		if (k >= 0) most = Math.max(most, Math.max(-x, x - camera.width) / (camera.width * MARGIN));
		if (!text || (k >= 0 && k < 4)) continue;
		most = Math.max(most, Math.min(x - text.left, text.right - x, y - text.top, text.bottom - y) / 8);
	}
	return most;
}

export function reachOf(row: Row, view: Camera, plan: Plan, yaw: number, tilt: number) {
	const { camera, words, button } = inMiniature(view, plan);
	const text = words && { ...words, bottom: button?.top ?? words.bottom };
	camera.pivot = view.pivot;
	const allowed = Math.max(1, strayed(row, camera, text));
	let share = LEAST_TURN;
	while (share < 1) {
		aimCamera(camera, yaw * (share + 0.1), tilt * (share + 0.1), 0);
		if (strayed(row, camera, text) > allowed) break;
		share += 0.1;
	}
	return Math.min(share, 1) * Math.max(Math.abs(yaw), Math.abs(tilt));
}

export function searchAgain(row: Row) {
	row.curve = null;
	row.stride = FIRST_STRIDE;
}

export function layOut(row: Row, view: Camera, plan: Plan, rounds: number) {
	const { camera, words, button } = inMiniature(view, plan);
	const { width, height } = camera;
	const spacing = clamp(plan.spacing, 0.34, 0.8);
	const home = width >= height ? HOME.wide : HOME.tall;
	const start = startOf(words, button, width, height, home.start);
	const homeCurve = home.curve.map((value, i) => value + (home.short[i] - value) * shortness(row));
	const growth = Math.min(clamp(plan.tallest, 1, 100) ** (1 / (row.count - 1)), STEEPEST);

	const stand = (curve: number[]) => {
		drawPath(camera, start, curve);
		standAlongPath(row, growth, spacing);
	};
	const faultsOf = (curve: number[]) => {
		stand(curve);
		let faults = bendFaults(row, spacing);
		faults += landingFaults(row, camera, words);
		faults += placeFaults(row, camera, words);
		faults += lastBlockFaults(row, camera);
		for (let i = 0; i < curve.length; i++) faults += (curve[i] - homeCurve[i]) ** 2 * 6;
		return faults;
	};

	const beside = (button ?? words)?.right ?? 0;
	if (start[0] > beside) {
		stand(homeCurve);
		const left = edgeOfFirst(row, camera, 0.5, 0);
		const clear = (words?.right ?? 0) + 14;
		const covers = button && left < clear ? over(button.top - 8, edgeOfFirst(row, camera, 1, 1)) : 0;
		const stepsAside = covers > 0 && width < height;
		start[0] += over(stepsAside ? clear : beside + 8, left);
		if (!stepsAside) start[1] += covers;
	}
	const best = (row.curve ?? homeCurve).slice();
	const next = best.slice();
	let fewest = rounds > 0 ? faultsOf(best) : 0;
	for (; rounds > 0 && row.stride > LAST_STRIDE; rounds--) {
		for (let k = 0; k < 24; k++) {
			for (let i = 0; i < best.length; i++) next[i] = best[i];
			next[(k % 12) >> 1] += k & 1 ? row.stride : -row.stride;
			if (next[1] < 0.15 || next[3] < -0.1 || next[5] < 0.06) continue;
			const faults = faultsOf(next);
			if (faults >= fewest) continue;
			fewest = faults;
			for (let i = 0; i < best.length; i++) best[i] = next[i];
		}
		row.stride *= 0.62;
	}
	row.curve = best;
	stand(best);
	return row.stride <= LAST_STRIDE;
}
