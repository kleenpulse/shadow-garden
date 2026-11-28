"use client";

import { useEffect, useRef } from "react";

export const GRAPH_POINTS = 60;
const WINDOW = 120;
const GAP_MS = 1000;
const HITCH_FLOOR_MS = 50;
const HITCH_FACTOR = 3;
const JANK_FACTOR = 1.5;

export interface FrameStats {
	fps: number;
	ms: number;
	minMs: number;
	maxMs: number;
	jank: number;
	frames: number;
	elapsed: number;
	history: readonly number[];
	hitch: number | null;
}

interface SamplerState {
	dts: Float64Array;
	count: number;
	head: number;
	frames: number;
	elapsed: number;
	tickFrames: number;
	tickTime: number;
	tickMax: number;
	history: number[];
}

function freshState(): SamplerState {
	return {
		dts: new Float64Array(WINDOW),
		count: 0,
		head: 0,
		frames: 0,
		elapsed: 0,
		tickFrames: 0,
		tickTime: 0,
		tickMax: 0,
		history: [],
	};
}

function summarize(s: SamplerState): FrameStats {
	const sorted = Array.from(s.dts.subarray(0, s.count)).sort((a, b) => a - b);
	const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
	const janky = sorted.filter((dt) => dt > median * JANK_FACTOR).length;
	const fps = s.tickTime > 0 ? (s.tickFrames * 1000) / s.tickTime : 0;
	s.history.push(fps);
	if (s.history.length > GRAPH_POINTS) s.history.shift();
	const hitchAt = Math.max(HITCH_FLOOR_MS, median * HITCH_FACTOR);
	return {
		fps,
		ms: s.tickFrames > 0 ? s.tickTime / s.tickFrames : 0,
		minMs: sorted[0] ?? 0,
		maxMs: sorted[sorted.length - 1] ?? 0,
		jank: sorted.length > 0 ? janky / sorted.length : 0,
		frames: s.frames,
		elapsed: s.elapsed,
		history: s.history,
		hitch: s.tickMax > hitchAt ? s.tickMax : null,
	};
}

export function useFrameSampler({
	active,
	epoch,
	interval,
	onTick,
	onClear,
}: {
	active: boolean;
	epoch: string;
	interval: number;
	onTick: (stats: FrameStats) => void;
	onClear: () => void;
}) {
	const state = useRef<SamplerState | null>(null);
	const tickRef = useRef(onTick);
	const clearRef = useRef(onClear);
	const seenEpoch = useRef<string | null>(null);

	useEffect(() => {
		tickRef.current = onTick;
		clearRef.current = onClear;
	});

	useEffect(() => {
		state.current = freshState();
		const first = seenEpoch.current === null;
		seenEpoch.current = epoch;
		if (!first) clearRef.current();
	}, [epoch]);

	useEffect(() => {
		if (!active) return;
		let raf = 0;
		let last = 0;
		const frame = (now: number) => {
			raf = requestAnimationFrame(frame);
			const s = state.current ?? (state.current = freshState());
			const dt = now - last;
			last = now;
			if (dt <= 0 || dt > GAP_MS) return;
			s.dts[s.head] = dt;
			s.head = (s.head + 1) % WINDOW;
			s.count = Math.min(WINDOW, s.count + 1);
			s.frames += 1;
			s.elapsed += dt;
			s.tickFrames += 1;
			s.tickTime += dt;
			s.tickMax = Math.max(s.tickMax, dt);
			if (s.tickTime < interval) return;
			const stats = summarize(s);
			s.tickFrames = 0;
			s.tickTime = 0;
			s.tickMax = 0;
			tickRef.current(stats);
		};
		raf = requestAnimationFrame((now) => {
			last = now;
			raf = requestAnimationFrame(frame);
		});
		return () => cancelAnimationFrame(raf);
	}, [active, interval]);
}
