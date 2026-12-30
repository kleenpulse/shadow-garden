export interface RewindNode {
	id: string;
	label: string;
}

export interface RewindBranch<N extends RewindNode = RewindNode> {
	at: number;
	nodes: N[];
	from?: string;
}

export interface Spot extends RewindNode {
	parent: number;
	depth: number;
	track: number;
	branch: number;
}

export interface Track {
	id: string;
	parent: number;
	fork: number;
	chain: number[];
	lane: number;
}

export interface Yard {
	spots: Spot[];
	where: Map<string, number>;
	tracks: Track[];
	ends: Map<number, number>;
	span: number;
	lanes: number;
}

type Order = ReadonlyMap<string, number>;

const ROOM = 2;

const smooth = (t: number) => t * t * (3 - 2 * t);

export function remember(order: Order, nodes: RewindNode[], branches: RewindBranch[]) {
	const lines = [nodes, ...branches.map((branch) => branch.nodes).reverse()];
	const fresh = lines.flat().filter(({ id }) => !order.has(id));
	if (fresh.length === 0) return order;
	const next = new Map(order);
	for (const { id } of fresh) next.set(id, next.size);
	return next;
}

export function layTracks(nodes: RewindNode[], branches: RewindBranch[], order: Order, most: number): Yard {
	const spots: Spot[] = [];
	const where = new Map<string, number>();
	const ends = new Map<number, number>();
	const add = (list: RewindNode[], first: number, branch: number) => {
		let parent = first;
		for (const { id, label } of list) {
			if (!where.has(id)) where.set(id, spots.length);
			spots.push({ id, label, parent, depth: parent < 0 ? 0 : spots[parent].depth + 1, track: 0, branch });
			parent = spots.length - 1;
		}
		ends.set(branch, parent);
	};
	add(nodes, -1, -1);
	let left = branches.map((branch, index) => ({ branch, index })).filter(({ branch }) => branch.nodes.length > 0 && nodes.length > 0);
	for (let before = left.length + 1; left.length < before; ) {
		before = left.length;
		left = left.filter(({ branch, index }) => {
			const parent = branch.from === undefined ? Math.min(Math.max(0, branch.at), nodes.length - 1) : where.get(branch.from);
			if (parent === undefined || ends.size > most) return true;
			add(branch.nodes, parent, index);
			return false;
		});
	}

	const kids = spots.map((): number[] => []);
	for (const [i, { parent }] of spots.entries()) if (parent >= 0) kids[parent].push(i);
	const rank = (i: number) => order.get(spots[i].id) ?? order.size + i;
	const tracks: Track[] = [];
	const run = (first: number, parent: number, fork: number) => {
		const chain = parent < 0 ? [] : tracks[parent].chain.slice(0, fork + 1);
		const track = tracks.length;
		tracks.push({ id: spots[first].id, parent, fork, chain, lane: 0 });
		for (let at = first; at !== undefined; ) {
			chain.push(at);
			spots[at].track = track;
			const [next, ...others] = kids[at].sort((a, b) => rank(a) - rank(b));
			for (const other of others) run(other, track, spots[at].depth);
			at = next;
		}
		const { branch } = spots[chain[chain.length - 1]];
		for (const i of chain) if (spots[i].track === track && spots[i].branch >= 0) spots[i].branch = branch;
	};
	if (spots.length > 0) run(0, -1, 0);

	const rows: [number, number][][] = [];
	const settle = (index: number, above: number) => {
		const track = tracks[index];
		const end = track.chain.length + ROOM;
		let lane = above + 1;
		while (rows[lane]?.some(([from, to]) => from < end && to > track.fork)) lane++;
		track.lane = lane;
		(rows[lane] ??= []).push([track.fork, end]);
		const below = tracks.flatMap(({ parent }, i) => (parent === index ? [i] : []));
		for (const i of below.sort((a, b) => tracks[b].fork - tracks[a].fork)) settle(i, lane);
	};
	if (tracks.length > 0) settle(0, -1);
	return { spots, where, tracks, ends, span: Math.max(1, ...spots.map(({ depth }) => depth)), lanes: Math.max(1, rows.length) };
}

export function chainTo({ spots }: Yard, last: number) {
	const chain: number[] = [];
	for (let at = last; at >= 0; at = spots[at].parent) chain[spots[at].depth] = at;
	return chain;
}

export function meetOf(a: number[], b: number[]) {
	let depth = Math.min(a.length, b.length) - 1;
	while (depth > 0 && a[depth] !== b[depth]) depth--;
	return Math.max(0, depth);
}

export function laneAt(lanes: number[], chain: number[], along: number) {
	const low = Math.max(0, Math.min(chain.length - 1, Math.floor(along)));
	const from = lanes[chain[low]];
	const to = lanes[chain[Math.min(chain.length - 1, low + 1)]];
	return from + (to - from) * smooth(Math.max(0, Math.min(1, along - low)));
}

export function trace(lanes: number[], chain: number[], from: number, until: number, put: (along: number, lane: number) => string) {
	const end = Math.min(until, chain.length - 1);
	let path = "";
	for (let i = Math.floor(from); i < end; i++) {
		const a = Math.max(from - i, 0);
		const b = Math.min(until - i, 1);
		const start = lanes[chain[i]];
		const rise = lanes[chain[i + 1]] - start;
		const third = (b - a) / 3;
		const tilt = (t: number) => 6 * rise * t * (1 - t) * third;
		const first = start + rise * smooth(a);
		const last = start + rise * smooth(b);
		if (path === "") path = `M${put(i + a, first)}`;
		if (rise === 0 && i + 1 < end && lanes[chain[i + 2]] === start) continue;
		path += rise === 0 ? `L${put(i + b, start)}` : `C${put(i + a + third, first + tilt(a))} ${put(i + b - third, last - tilt(b))} ${put(i + b, last)}`;
	}
	return path;
}

export function nearest({ tracks }: Yard, chain: number[], along: number, lane: number, step: number, gap: number, pull: number) {
	let near = Number.POSITIVE_INFINITY;
	let spot = 0;
	let depth = 0;
	for (const { parent, fork, chain: own, lane: to } of tracks) {
		if (parent >= 0 && along < fork) continue;
		const at = Math.max(0, Math.min(along, own.length - 1));
		const from = parent < 0 ? to : tracks[parent].lane;
		const across = from + (to - from) * smooth(Math.min(1, at - fork));
		const next = own[Math.ceil(at)];
		const far = Math.hypot((along - at) * step, (across - lane) * gap) - (chain[Math.ceil(at)] === next ? pull : 0);
		if (far >= near) continue;
		near = far;
		depth = at;
		spot = next;
	}
	return { spot, depth, far: near };
}
