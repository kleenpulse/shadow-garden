export type Size = { columns: number; rows: number };
export type Spot = Size & { column: number; row: number };

type Step = { card: number; spot: Spot; before: Step | null };

type Draft = {
	bottoms: number[];
	waiting: number[];
	last: Step | null;
	lastWide: number;
	cost: number;
};

const LOOK_AHEAD = 8;
const ATTEMPTS = [
	{ spareRows: 0, drafts: 32 },
	{ spareRows: 0, drafts: 400 },
	{ spareRows: 1, drafts: 32 },
	{ spareRows: 2, drafts: 32 },
	{ spareRows: Infinity, drafts: 32 },
];

const OPEN_CELL = 12;
const UPHILL_END = 4;
const SAME_SIDE = 2;
const TWINS = 1.5;

function lowestPlace(bottoms: number[]) {
	const row = Math.min(...bottoms);
	const column = bottoms.indexOf(row);
	const after = bottoms.findIndex((b, c) => c > column && b !== row);
	const columns = (after < 0 ? bottoms.length : after) - column;
	return { row, column, columns };
}

const raise = (bottoms: number[], from: number, count: number, to: number) =>
	bottoms.map((b, column) =>
		column >= from && column < from + count ? to : b,
	);

function addCard(
	draft: Draft,
	nth: number,
	size: Size,
	limit: number,
): Draft | null {
	let { bottoms, cost } = draft;
	let place = lowestPlace(bottoms);
	while (place.columns < size.columns) {
		const level = Math.min(
			bottoms[place.column - 1] ?? Infinity,
			bottoms[place.column + place.columns] ?? Infinity,
		);
		cost += OPEN_CELL * place.columns * (level - place.row);
		bottoms = raise(bottoms, place.column, place.columns, level);
		place = lowestPlace(bottoms);
	}

	const spot = { ...size, column: place.column, row: place.row };
	const bottom = spot.row + spot.rows;
	if (bottom > limit) return null;

	const beside = draft.last?.spot;
	const twins =
		size.rows % 2 === 1 &&
		beside?.row === spot.row &&
		beside.rows === spot.rows &&
		beside.columns === spot.columns;
	const wide = size.columns > 1 && size.columns < bottoms.length;

	return {
		bottoms: raise(bottoms, spot.column, spot.columns, bottom),
		waiting: draft.waiting.toSpliced(nth, 1),
		last: { card: draft.waiting[nth], spot, before: draft.last },
		lastWide: wide ? spot.column : draft.lastWide,
		cost:
			cost +
			nth +
			(twins ? TWINS : 0) +
			(wide && draft.lastWide === spot.column ? SAME_SIDE : 0),
	};
}

const uphill = (bottoms: number[]) =>
	bottoms.reduce(
		(sum, b, column) => sum + Math.max(0, b - (bottoms[column - 1] ?? b)),
		0,
	);

const byCost = (a: Draft, b: Draft) => a.cost - b.cost;

function bestDraft(
	sizes: Size[],
	columns: number,
	limit: number,
	keep: number,
) {
	let drafts: Draft[] = [
		{
			bottoms: Array.from({ length: columns }, () => 0),
			waiting: sizes.map((_, card) => card),
			last: null,
			lastWide: -1,
			cost: 0,
		},
	];
	for (let left = sizes.length; left > 0; left--) {
		const next = new Map<string, Draft>();
		for (const draft of drafts)
			for (const [nth, card] of draft.waiting.slice(0, LOOK_AHEAD).entries()) {
				const added = addCard(draft, nth, sizes[card], limit);
				if (!added) continue;
				const key = `${added.bottoms} ${added.waiting.slice(0, 2 * LOOK_AHEAD)}`;
				const known = next.get(key);
				if (!known || known.cost > added.cost) next.set(key, added);
			}
		drafts = [...next.values()].toSorted(byCost).slice(0, keep);
	}
	return drafts
		.map((draft) => ({
			...draft,
			cost: draft.cost + UPHILL_END * uphill(draft.bottoms),
		}))
		.toSorted(byCost)
		.at(0);
}

export function packCards(wanted: Size[], columns: number): Spot[] {
	const sizes = wanted.map((size) => ({
		...size,
		columns: Math.min(size.columns, columns),
	}));
	const cells = sizes.reduce((sum, size) => sum + size.columns * size.rows, 0);
	const rows = Math.ceil(cells / columns);
	let first: Spot[] | null = null;
	for (const { spareRows, drafts } of ATTEMPTS) {
		const draft = bestDraft(sizes, columns, rows + spareRows, drafts);
		if (!draft) continue;
		const spots: Spot[] = [];
		for (let step = draft.last; step; step = step.before)
			spots[step.card] = step.spot;
		if (openCells(spots, columns).inside === 0) return spots;
		first ??= spots;
	}
	return first ?? [];
}

export function openCells(spots: Spot[], columns: number) {
	const bottomOf = (some: Spot[]) =>
		Math.max(0, ...some.map((spot) => spot.row + spot.rows));
	const bottom = bottomOf(spots);
	const tallest = Math.max(0, ...spots.map((spot) => spot.rows));
	let inside = 0;
	let atEnd = 0;
	for (let column = 0; column < columns; column++) {
		const stack = spots.filter(
			(spot) => spot.column <= column && column < spot.column + spot.columns,
		);
		const end = bottom - bottomOf(stack);
		const open = bottom - stack.reduce((sum, spot) => sum + spot.rows, 0);
		if (open === end && end <= tallest) atEnd += end;
		else inside += open;
	}
	return { inside, atEnd };
}

export const gridArea = ({ row, column, rows, columns }: Spot) =>
	`${row + 1} / ${column + 1} / span ${rows} / span ${columns}`;
