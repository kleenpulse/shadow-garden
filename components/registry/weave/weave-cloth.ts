export type WeavePin = "top-row" | "corners" | "top-and-bottom" | "free";

export interface Feel {
	gravity: number;
	wind: number;
	damping: number;
	stiffness: number;
	passes: number;
	tear: number;
}

export interface Place {
	cellX: number;
	cellY: number;
	top: number;
}

export interface Cloth extends Place {
	cols: number;
	rows: number;
	pin: WeavePin;
	at: Float64Array;
	was: Float64Array;
	last: Float64Array;
	push: Float64Array;
	loose: Float64Array;
	pinned: Uint8Array;
	across: Uint8Array;
	down: Uint8Array;
	whole: Uint8Array;
	firm: Float32Array;
	limp: Float32Array;
	face: Float32Array;
	taut: Float32Array;
	skin: Float32Array;
	mood: Float32Array;
	torn: Int32Array;
	gaps: Float64Array;
	cuts: number;
	held: Int32Array;
	holds: number;
	spots: Float64Array;
	grip: Float64Array;
	pull: Float64Array;
	goal: Float64Array;
	worst: Float64Array;
	gusts: Float64Array;
	clock: number;
	passes: number;
	ease: number;
	isSafe: boolean;
}

export const STEP = 1 / 60;
export const WALL = -120;
const METER = 170;
const FASTEST = 90;
const WEAK = 0.62;
const PATCH = 2.2;
const MOST_HELD = 32;

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function makeCloth(cols: number, rows: number, pin: WeavePin): Cloth {
	const count = cols * rows;
	return {
		cols,
		rows,
		pin,
		cellX: 1,
		cellY: 1,
		top: 0,
		at: new Float64Array(count * 3),
		was: new Float64Array(count * 3),
		last: new Float64Array(count * 3),
		push: new Float64Array(count * 3),
		loose: new Float64Array(count),
		pinned: new Uint8Array(count),
		across: new Uint8Array(count),
		down: new Uint8Array(count),
		whole: new Uint8Array(count),
		firm: new Float32Array(count),
		limp: new Float32Array(count),
		face: new Float32Array(count * 3),
		taut: new Float32Array(count * 2),
		skin: new Float32Array(count * 4),
		mood: new Float32Array(count * 4),
		torn: new Int32Array(count * 2),
		gaps: new Float64Array(count * 2).fill(Number.POSITIVE_INFINITY),
		cuts: 0,
		held: new Int32Array(MOST_HELD),
		holds: 0,
		spots: new Float64Array(MOST_HELD * 3),
		grip: new Float64Array(MOST_HELD * 3),
		pull: new Float64Array(MOST_HELD * 3),
		goal: new Float64Array(3),
		worst: new Float64Array(2),
		gusts: new Float64Array(cols * 3),
		clock: 0,
		passes: 1,
		ease: 1,
		isSafe: true,
	};
}

export function hangCloth(cloth: Cloth, { cellX, cellY, top }: Place, lift: number) {
	const { cols, rows, pin, at, was, last, loose, pinned, across, down, whole, firm, limp, taut, grip } = cloth;
	const slope = pin === "free" ? 1 : pin === "top-and-bottom" ? 0 : lift;
	const liftY = Math.cos(slope);
	const liftZ = Math.sin(slope);
	const isRow = pin === "top-row" || pin === "top-and-bottom";
	const gather = pin === "free" ? 0.94 : 0.8;
	const inset = cols > 15 && rows > 11 ? 1 : 0;
	const wide = (cols - 1) * cellX * gather;
	const pleat = Math.max(4, Math.round(74 / cellX));
	const deep = isRow ? (Math.sqrt(4 * (1 / gather - 1)) * pleat * cellX * gather) / (2 * Math.PI) : 0;
	for (let j = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++) {
			const n = j * cols + i;
			const k = n * 3;
			const share = i / (cols - 1);
			const far = j * cellY * (pin === "top-and-bottom" ? 0.97 : 1);
			const sag = pin === "corners" ? wide * 0.6 * share * (1 - share) : 0;
			const fold = Math.sin((2 * Math.PI * i) / pleat) * deep + Math.sin(share * 9 + j * 0.2) * 3;
			at[k] = (share - 0.5) * wide;
			at[k + 1] = top + sag + far * liftY;
			at[k + 2] = fold + far * liftZ - (pin === "free" ? 90 : 0);
			const isEdge = j === 0 || (pin === "top-and-bottom" && j === rows - 1);
			const isPinned = pin === "corners" ? j === inset && (i === inset || i === cols - 1 - inset) : isRow && isEdge;
			const near = Math.min(i, cols - 1 - i) + j;
			loose[n] = isPinned ? 0 : 1;
			pinned[n] = isPinned ? 1 : 0;
			across[n] = i < cols - 1 ? 1 : 0;
			down[n] = j < rows - 1 ? 1 : 0;
			whole[n] = i < cols - 1 && j < rows - 1 ? 1 : 0;
			firm[n] = pin === "corners" ? 1 + 2.6 * Math.max(0, 1 - near / 4) : isRow && (j < 2 || (pin === "top-and-bottom" && j > rows - 4)) ? 2.4 : 1;
			limp[n] = (i === 0 || j === 0 || i === cols - 1 || j === rows - 1 ? 0.09 : 0.003) + (firm[n] - 1) * 0.09;
		}
	}
	was.set(at);
	last.set(at);
	taut.fill(0);
	grip.fill(0);
	Object.assign(cloth, { cellX, cellY, top, cuts: 0, holds: 0, ease: 1, isSafe: true });
	shapeCloth(cloth);
}

export function scaleCloth(cloth: Cloth, { cellX, cellY, top }: Place) {
	const x = cellX / cloth.cellX;
	const y = cellY / cloth.cellY;
	for (const spots of [cloth.at, cloth.was, cloth.last]) {
		for (let k = 0; k < spots.length; k += 3) {
			spots[k] *= x;
			spots[k + 1] = top + (spots[k + 1] - cloth.top) * y;
			spots[k + 2] = Math.max(WALL, spots[k + 2] * x);
		}
	}
	Object.assign(cloth, { cellX, cellY, top });
	shapeCloth(cloth);
}

export function centerCloth({ at, was, last }: Cloth) {
	for (let axis = 0; axis < 3; axis++) {
		let sum = 0;
		for (let k = axis; k < at.length; k += 3) sum += at[k];
		const shift = (axis === 2 ? 40 : 0) - (sum * 3) / at.length;
		for (let k = axis; k < at.length; k += 3) {
			at[k] += shift;
			was[k] = last[k] = at[k];
		}
	}
}

function shapeCloth({ cols, rows, at, face, across, down }: Cloth) {
	const row = cols * 3;
	for (let j = 0, n = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++, n++) {
			const k = n * 3;
			const l = i > 0 && across[n - 1] ? k - 3 : k;
			const r = across[n] ? k + 3 : k;
			const u = j > 0 && down[n - cols] ? k - row : k;
			const d = down[n] ? k + row : k;
			const ax = at[r] - at[l];
			const ay = at[r + 1] - at[l + 1];
			const az = at[r + 2] - at[l + 2];
			const bx = at[d] - at[u];
			const by = at[d + 1] - at[u + 1];
			const bz = at[d + 2] - at[u + 2];
			const nx = ay * bz - az * by;
			const ny = az * bx - ax * bz;
			const nz = ax * by - ay * bx;
			const long = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-9;
			face[k] = nx / long;
			face[k + 1] = ny / long;
			face[k + 2] = nz / long;
		}
	}
}

function blow({ cols, rows, cellX, cellY, pin, at, was, push, face, loose, gusts, passes, clock }: Cloth, { gravity, wind }: Feel) {
	const pace = passes / STEP;
	const beat = 1 / (pace * pace);
	const fall = gravity * METER * (pin === "free" ? 0.45 : 1);
	const gale = wind * 62;
	const swell = gale * (0.62 + 0.38 * Math.sin(clock * 0.61) * Math.sin(clock * 0.27 + 1.3));
	const drag = pin === "free" ? 9 : 3.4;
	const side = pin === "free" ? swell * Math.sin(clock * 1.7) : swell * (0.55 + 0.45 * Math.sin(clock * 0.43));
	for (let i = 0; i < cols; i++) {
		const x = (i - cols / 2) * cellX;
		gusts[i * 3] = Math.sin(x * 0.0072 - clock * 2.3);
		gusts[i * 3 + 1] = Math.cos(x * 0.0072 - clock * 2.3);
		gusts[i * 3 + 2] = gale * 0.16 * Math.sin(clock * 0.9 + x * 0.004);
	}
	for (let j = 0, n = 0; j < rows; j++) {
		const lag = Math.sin(j * cellY * 0.006 + clock * 0.7);
		const c = 0.5 * swell * Math.cos(lag);
		const s = 0.5 * swell * Math.sin(lag);
		const roll = 0.32 * swell * Math.sin(clock * 1.27 + j * cellY * 0.009);
		for (let i = 0; i < cols; i++, n++) {
			if (loose[n] === 0) continue;
			const k = n * 3;
			const nx = face[k];
			const ny = face[k + 1];
			const nz = face[k + 2];
			const wx = side - (at[k] - was[k]) * pace;
			const wy = gusts[i * 3 + 2] - (at[k + 1] - was[k + 1]) * pace;
			const wz = gusts[i * 3] * c + gusts[i * 3 + 1] * s + roll - (at[k + 2] - was[k + 2]) * pace;
			const press = (wx * nx + wy * ny + wz * nz) * drag;
			push[k] = (press * nx + wx * 0.12) * beat;
			push[k + 1] = (press * ny + wy * 0.12 + fall) * beat;
			push[k + 2] = (press * nz + wz * 0.12) * beat;
		}
	}
}

export function fanCloth({ at, push, loose, passes }: Cloth, x: number, y: number, dx: number, dy: number, dz: number, reach: number) {
	const beat = (STEP / passes) ** 2;
	for (let n = 0; n < loose.length; n++) {
		const k = n * 3;
		const ax = at[k] - x;
		const ay = at[k + 1] - y;
		const near = 1 - (ax * ax + ay * ay) / (reach * reach);
		if (near <= 0) continue;
		const share = near * near * beat;
		push[k] += dx * share;
		push[k + 1] += dy * share;
		push[k + 2] += dz * share;
	}
}

function travel({ at, was, push, loose }: Cloth, keep: number, floor: number) {
	for (let n = 0; n < loose.length; n++) {
		if (loose[n] === 0) continue;
		const k = n * 3;
		const x = at[k];
		const y = at[k + 1];
		const z = at[k + 2];
		at[k] = x + (x - was[k]) * keep + push[k];
		at[k + 1] = Math.min(floor, y + (y - was[k + 1]) * keep + push[k + 1]);
		at[k + 2] = Math.max(WALL, z + (z - was[k + 2]) * keep + push[k + 2]);
		was[k] = x;
		was[k + 1] = y;
		was[k + 2] = z;
	}
}

function tighten({ at, loose }: Cloth, links: Uint8Array, first: number, hop: number, from: number, stride: number, goal: number, firm: number) {
	for (let n = first; n < links.length; n += hop) {
		if (links[n] === 0) continue;
		const p = (n + from) * 3;
		const q = p + stride * 3;
		const px = at[p];
		const py = at[p + 1];
		const pz = at[p + 2];
		const qx = at[q];
		const qy = at[q + 1];
		const qz = at[q + 2];
		const dx = qx - px;
		const dy = qy - py;
		const dz = qz - pz;
		const long = dx * dx + dy * dy + dz * dz + goal;
		const a = loose[n + from];
		const b = loose[n + from + stride];
		const share = ((long - 2 * goal) * firm) / (long * (a + b + 1e-9));
		const u = share * a;
		const v = share * b;
		at[p] = px + dx * u;
		at[p + 1] = py + dy * u;
		at[p + 2] = pz + dz * u;
		at[q] = qx - dx * v;
		at[q + 1] = qy - dy * v;
		at[q + 2] = qz - dz * v;
	}
}

function flatten({ at, loose, limp }: Cloth, links: Uint8Array, first: number, hop: number, stride: number) {
	for (let n = first; n < links.length - stride; n += hop) {
		if (links[n] === 0 || links[n + stride] === 0) continue;
		const p = n * 3;
		const q = p + stride * 3;
		const r = q + stride * 3;
		const firm = limp[n + stride];
		const dx = ((at[p] + at[r]) * 0.5 - at[q]) * firm;
		const dy = ((at[p + 1] + at[r + 1]) * 0.5 - at[q + 1]) * firm;
		const dz = ((at[p + 2] + at[r + 2]) * 0.5 - at[q + 2]) * firm;
		const a = loose[n] * 0.5;
		const b = loose[n + stride];
		const c = loose[n + 2 * stride] * 0.5;
		at[p] -= dx * a;
		at[p + 1] -= dy * a;
		at[p + 2] -= dz * a;
		at[q] += dx * b;
		at[q + 1] += dy * b;
		at[q + 2] += dz * b;
		at[r] -= dx * c;
		at[r + 1] -= dy * c;
		at[r + 2] -= dz * c;
	}
}

function load({ at, taut, firm, worst }: Cloth, links: Uint8Array, slot: number, stride: number, side: number, rest: number, tear: number) {
	const last = links.length - side;
	for (let n = 0; n < links.length; n++) {
		if (links[n] === 0) {
			taut[n * 2 + slot] = 0;
			continue;
		}
		const p = n * 3;
		const q = p + stride * 3;
		const dx = at[q] - at[p];
		const dy = at[q + 1] - at[p + 1];
		const dz = at[q + 2] - at[p + 2];
		const over = Math.sqrt(dx * dx + dy * dy + dz * dz) / rest - 1;
		const isTip = (n >= side && links[n - side] === 0) || (n < last && links[n + side] === 0);
		const share = over / ((tear - 1) * Math.min(firm[n], firm[n + stride]) * (isTip ? WEAK : 1));
		taut[n * 2 + slot] = share > 0 ? share : 0;
		if (share > worst[0]) {
			worst[0] = share;
			worst[1] = n * 2 + slot;
		}
	}
}

function join({ cols, across, down, whole }: Cloth, link: number, isJoined: number) {
	const n = link >> 1;
	const isAcross = (link & 1) === 1;
	(isAcross ? across : down)[n] = isJoined;
	const other = n - (isAcross ? cols : 1);
	whole[n] = across[n] & down[n] & (across[n + cols] ?? 0) & (down[n + 1] ?? 0);
	if (other >= 0) whole[other] = across[other] & down[other] & (across[other + cols] ?? 0) & (down[other + 1] ?? 0);
}

function shrink({ cols, at, torn, gaps, cuts, cellX, cellY }: Cloth, reach: number) {
	for (let i = 0; i < cuts; i++) {
		const isAcross = (torn[i] & 1) === 1;
		const p = (torn[i] >> 1) * 3;
		const q = p + (isAcross ? 3 : cols * 3);
		const dx = at[q] - at[p];
		const dy = at[q + 1] - at[p + 1];
		const dz = at[q + 2] - at[p + 2];
		gaps[i] = Math.max(isAcross ? cellX : cellY, Math.min(gaps[i], Math.sqrt(dx * dx + dy * dy + dz * dz)) - reach);
	}
}

function haul({ cols, at, loose, torn, gaps, cuts }: Cloth) {
	for (let i = 0; i < cuts; i++) {
		const n = torn[i] >> 1;
		const m = n + ((torn[i] & 1) === 1 ? 1 : cols);
		const p = n * 3;
		const q = m * 3;
		const dx = at[q] - at[p];
		const dy = at[q + 1] - at[p + 1];
		const dz = at[q + 2] - at[p + 2];
		const far = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9;
		if (far <= gaps[i]) continue;
		const share = (far - gaps[i]) / (far * (loose[n] + loose[m] + 1e-9));
		const u = share * loose[n];
		const v = share * loose[m];
		at[p] += dx * u;
		at[p + 1] += dy * u;
		at[p + 2] += dz * u;
		at[q] -= dx * v;
		at[q + 1] -= dy * v;
		at[q + 2] -= dz * v;
	}
}

function mend(cloth: Cloth) {
	const { torn, gaps, cellX, cellY } = cloth;
	for (let i = cloth.cuts - 1; i >= 0; i--) {
		if (gaps[i] > ((torn[i] & 1) === 1 ? cellX : cellY)) continue;
		join(cloth, torn[i], 1);
		cloth.cuts--;
		torn[i] = torn[cloth.cuts];
		gaps[i] = gaps[cloth.cuts];
		gaps[cloth.cuts] = Number.POSITIVE_INFINITY;
	}
}

export function windCloth(cloth: Cloth, feel: Feel) {
	const { at, was } = cloth;
	const passes = clamp(feel.passes, 1, 24);
	if (passes !== cloth.passes) {
		const turn = cloth.passes / passes;
		for (let k = 0; k < at.length; k++) was[k] = at[k] - (at[k] - was[k]) * turn;
		cloth.passes = passes;
	}
	cloth.clock += STEP;
	blow(cloth, feel);
}

export function stepCloth(cloth: Cloth, feel: Feel, floor: number, healing: number, drag: number) {
	const { cols, cellX, cellY, at, last, across, down, whole, gaps, held, spots, grip, pull, goal, worst, passes } = cloth;
	const firm = clamp(feel.stiffness, 0.02, 1);
	const keep = (1 - Math.max(drag, feel.damping)) ** (2 / passes);
	const slant = cellX * cellX + cellY * cellY;
	last.set(at);
	if (healing > 0) shrink(cloth, healing);
	else gaps.fill(Number.POSITIVE_INFINITY, 0, cloth.cuts);
	for (let i = 0; i < pull.length; i++) pull[i] = (clamp((goal[i % 3] + spots[i] - at[held[(i / 3) | 0] * 3 + (i % 3)]) * 0.5, -FASTEST, FASTEST) * grip[i]) / passes;
	for (let pass = 0; pass < passes; pass++) {
		travel(cloth, keep, floor);
		for (let i = 0; i < pull.length; i++) at[held[(i / 3) | 0] * 3 + (i % 3)] += pull[i];
		tighten(cloth, across, 0, 2, 0, 1, cellX * cellX, firm);
		tighten(cloth, across, 1, 2, 0, 1, cellX * cellX, firm);
		tighten(cloth, down, 0, 1, 0, cols, cellY * cellY, firm);
		if (pass % 2 === 0) {
			tighten(cloth, whole, 0, 1, 0, cols + 1, slant, firm * 0.1);
			for (let first = 0; first < 3; first++) flatten(cloth, across, first, 3, 1);
			flatten(cloth, down, 0, 1, cols);
		} else tighten(cloth, whole, 0, 1, 1, cols - 1, slant, firm * 0.1);
		if (healing > 0) haul(cloth);
	}
	if (healing > 0) mend(cloth);
	shapeCloth(cloth);
	worst[0] = 0;
	const tear = Math.max(1.02, feel.tear);
	load(cloth, down, 0, cols, 1, cellY, tear);
	load(cloth, across, 1, 1, cols, cellX, tear);
	if (cloth.isSafe || healing > 0) {
		cloth.ease = Math.max(1, cloth.ease * 0.97, worst[0] * 1.25);
		return;
	}
	if (worst[0] <= cloth.ease) return;
	cloth.torn[cloth.cuts] = worst[1];
	cloth.cuts++;
	join(cloth, worst[1], 0);
}

export function gripCloth(cloth: Cloth, n: number, x: number, y: number, z: number) {
	const { cols, rows, at, was, loose, held, spots, grip, goal } = cloth;
	const i = n % cols;
	const j = Math.floor(n / cols);
	const reach = Math.ceil(PATCH);
	dropCloth(cloth, false);
	for (let dj = -reach; dj <= reach; dj++) {
		for (let di = -reach; di <= reach; di++) {
			const m = (j + dj) * cols + i + di;
			if (di * di + dj * dj > PATCH * PATCH || i + di < 0 || i + di >= cols || j + dj < 0 || j + dj >= rows) continue;
			if (loose[m] === 0 || cloth.holds === MOST_HELD) continue;
			for (let axis = 0; axis < 3; axis++) {
				spots[cloth.holds * 3 + axis] = (at[m * 3 + axis] - at[n * 3 + axis]) * 0.55;
				was[m * 3 + axis] = at[m * 3 + axis];
			}
			loose[m] = 0;
			held[cloth.holds] = m;
			grip.fill(1, cloth.holds * 3, cloth.holds * 3 + 3);
			cloth.holds++;
		}
	}
	goal[0] = x;
	goal[1] = y;
	goal[2] = z;
}

export function dropCloth(cloth: Cloth, isThrown: boolean) {
	const { at, was, loose, held, grip, pull } = cloth;
	for (let i = 0; i < cloth.holds; i++) {
		loose[held[i]] = 1;
		for (let axis = 0; axis < 3; axis++) was[held[i] * 3 + axis] = at[held[i] * 3 + axis] - (isThrown ? clamp(pull[i * 3 + axis], -4, 4) : 0);
	}
	cloth.holds = 0;
	grip.fill(0);
}

export function dressCloth({ cols, rows, cellX, cellY, at, last, face, across, down, taut, skin, mood, ease }: Cloth, share: number) {
	const row = cols * 3;
	const heat = 1 / ease;
	for (let j = 0, n = 0; j < rows; j++) {
		for (let i = 0; i < cols; i++, n++) {
			const k = n * 3;
			const o = n * 4;
			skin[o] = last[k] + (at[k] - last[k]) * share;
			skin[o + 1] = last[k + 1] + (at[k + 1] - last[k + 1]) * share;
			skin[o + 2] = last[k + 2] + (at[k + 2] - last[k + 2]) * share;
			skin[o + 3] = across[n] + down[n] * 2;
			const hasLeft = i > 0 && across[n - 1] === 1;
			const hasUp = j > 0 && down[n - cols] === 1;
			let bend = 0;
			if (hasLeft && across[n] === 1) bend += ((at[k - 3] + at[k + 3] - 2 * at[k]) * face[k] + (at[k - 2] + at[k + 4] - 2 * at[k + 1]) * face[k + 1] + (at[k - 1] + at[k + 5] - 2 * at[k + 2]) * face[k + 2]) / cellX;
			if (hasUp && down[n] === 1) bend += ((at[k - row] + at[k + row] - 2 * at[k]) * face[k] + (at[k - row + 1] + at[k + row + 1] - 2 * at[k + 1]) * face[k + 1] + (at[k - row + 2] + at[k + row + 2] - 2 * at[k + 2]) * face[k + 2]) / cellY;
			mood[o] = Math.min(1, heat * (hasUp ? Math.max(taut[n * 2], taut[(n - cols) * 2]) : taut[n * 2]));
			mood[o + 1] = Math.min(1, heat * (hasLeft ? Math.max(taut[n * 2 + 1], taut[n * 2 - 1]) : taut[n * 2 + 1]));
			mood[o + 2] = bend;
		}
	}
}
