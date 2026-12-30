import { useMemo, useState } from "react";
import type { RewindBranch, RewindNode } from "./rewind-tracks";

export interface RewindStep<T> extends RewindNode {
	state: T;
	parent: number;
}

export interface RewindHistory<T> {
	steps: RewindStep<T>[];
	path: number[];
	index: number;
}

export function plant<T>(state: T, label = "Start"): RewindHistory<T> {
	return { steps: [{ id: "step-0", label, state, parent: -1 }], path: [0], index: 0 };
}

export function grow<T>({ steps, path, index }: RewindHistory<T>, state: T, label: string): RewindHistory<T> {
	const next = steps.length;
	return { steps: [...steps, { id: `step-${next}`, label, state, parent: path[index] }], path: [...path.slice(0, index + 1), next], index: index + 1 };
}

export function walk<T>(history: RewindHistory<T>, to: number): RewindHistory<T> {
	const index = Math.max(0, Math.min(history.path.length - 1, to));
	return index === history.index ? history : { ...history, index };
}

function futures<T>({ steps, path }: RewindHistory<T>) {
	const newest = new Map<number, number>();
	for (const [i, { parent }] of steps.entries()) newest.set(parent, i);
	const isTaken = new Set(path);
	const found: number[][] = [];
	for (let i = steps.length - 1; i > 0; i--) {
		const { parent } = steps[i];
		if (isTaken.has(i) || (!isTaken.has(parent) && newest.get(parent) === i)) continue;
		const line: number[] = [];
		for (let at: number | undefined = i; at !== undefined; at = newest.get(at)) line.push(at);
		found.push(line);
	}
	return found.sort((a, b) => b[b.length - 1] - a[a.length - 1]);
}

export function enter<T>(history: RewindHistory<T>, branch: number, to = Number.POSITIVE_INFINITY): RewindHistory<T> {
	const line = futures(history)[branch];
	if (!line) return history;
	const path: number[] = [];
	for (let at = line[line.length - 1]; at >= 0; at = history.steps[at].parent) path.push(at);
	return walk({ ...history, path: path.reverse() }, to);
}

export function useRewind<T>(first: () => RewindHistory<T>) {
	const [history, setHistory] = useState(first);
	const { steps, path, index } = history;
	const nodes = useMemo(() => path.map((i) => steps[i]), [steps, path]);
	const branches = useMemo(() => {
		const depthOf = (from: number) => {
			let depth = 0;
			for (let at = from; at > 0; at = steps[at].parent) depth++;
			return depth;
		};
		return futures({ steps, path, index: 0 }).map((line): RewindBranch<RewindStep<T>> => {
			const from = steps[line[0]].parent;
			return { at: depthOf(from), from: steps[from].id, nodes: line.map((i) => steps[i]) };
		});
	}, [steps, path]);
	const [act] = useState(() => ({
		push: (state: T, label: string) => setHistory((now) => grow(now, state, label)),
		go: (to: number) => setHistory((now) => walk(now, to)),
		enter: (branch: number, to?: number) => setHistory((now) => enter(now, branch, to)),
		undo: () => setHistory((now) => walk(now, now.index - 1)),
		redo: () => setHistory((now) => walk(now, now.index + 1)),
	}));
	return { ...act, nodes, branches, index, state: nodes[index].state };
}
