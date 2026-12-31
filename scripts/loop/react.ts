type Slot = { value?: unknown; deps?: unknown[]; clean?: () => void };
type Effect = { slot: Slot; run: () => (() => void) | void };

export type Root = { slots: Slot[]; at: number; layout: Effect[]; passive: Effect[] };

let root: Root;

const areSame = (a?: unknown[], b?: unknown[]) =>
	!!a && !!b && a.length === b.length && a.every((one, i) => Object.is(one, b[i]));

const slotOf = (make: () => Slot) => (root.slots[root.at++] ??= make());

const memo = (make: () => unknown, deps: unknown[]) => {
	const slot = slotOf(() => ({}));
	if (!areSame(slot.deps, deps)) Object.assign(slot, { value: make(), deps });
	return slot.value;
};

const effect = (list: "layout" | "passive") => (run: Effect["run"], deps?: unknown[]) => {
	const slot = slotOf(() => ({}));
	if (deps && areSame(slot.deps, deps)) return;
	slot.deps = deps;
	root[list].push({ slot, run });
};

export const react = {
	useRef: (value: unknown) => slotOf(() => ({ current: value }) as Slot),
	useMemo: memo,
	useCallback: (call: unknown, deps: unknown[]) => memo(() => call, deps),
	useLayoutEffect: effect("layout"),
	useEffect: effect("passive"),
};

const clean = (slot: Slot) => {
	slot.clean?.();
	slot.clean = undefined;
};

export const createRoot = (): Root => ({ slots: [], at: 0, layout: [], passive: [] });

export function render<T>(into: Root, component: () => T): T {
	root = into;
	root.at = 0;
	const given = component();
	for (const list of [root.layout, root.passive]) {
		for (const { slot } of list) clean(slot);
		for (const { slot, run } of list) slot.clean = run() ?? undefined;
		list.length = 0;
	}
	return given;
}

export const unmount = (from: Root) => from.slots.forEach(clean);
