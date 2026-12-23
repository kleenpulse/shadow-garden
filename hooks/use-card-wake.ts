"use client";

import {
	useEffect,
	useMemo,
	useRef,
	useState,
	type FocusEvent,
	type PointerEvent,
} from "react";

export type CardPhase = "asleep" | "awake" | "leaving";
export type PointerSpot = { x: number; y: number };

const REST_MS = 120;
const FADE_MS = 200;

let sleepOther: (() => void) | null = null;

function createSleeper(report: (phase: CardPhase) => void) {
	let phase: CardPhase = "asleep";
	let timer = 0;

	function go(next: CardPhase) {
		phase = next;
		report(next);
	}

	function sleep() {
		window.clearTimeout(timer);
		if (sleepOther === sleep) sleepOther = null;
		go("asleep");
	}

	function wake() {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		if (sleepOther !== sleep) sleepOther?.();
		sleepOther = sleep;
		go("awake");
	}

	function wakeAtRest() {
		const top = window.scrollY;
		timer = window.setTimeout(() => {
			if (window.scrollY === top) wake();
			else wakeAtRest();
		}, REST_MS);
	}

	function want(wanted: boolean) {
		window.clearTimeout(timer);
		if (wanted) {
			if (phase === "asleep") wakeAtRest();
			else go("awake");
		} else if (phase !== "asleep") {
			go("leaving");
			timer = window.setTimeout(sleep, FADE_MS);
		}
	}

	return { sleep, want };
}

export function useCardWake({
	still,
	focusWakes,
}: {
	still: boolean;
	focusWakes: boolean;
}) {
	const [phase, setPhase] = useState<CardPhase>("asleep");
	const [sleeper] = useState(() => createSleeper(setPhase));
	const pointed = useRef(false);
	const focused = useRef(false);
	const spot = useRef<PointerSpot | null>(null);

	useEffect(() => sleeper.sleep, [sleeper]);

	useEffect(() => {
		if (phase === "asleep") return;
		const onHide = () => {
			if (document.hidden) sleeper.sleep();
		};
		document.addEventListener("visibilitychange", onHide);
		return () => document.removeEventListener("visibilitychange", onHide);
	}, [phase, sleeper]);

	const handlers = useMemo(() => {
		if (still) return {};
		const update = () => sleeper.want(pointed.current || focused.current);
		const point = (event: PointerEvent) => {
			if (!event.isTrusted || event.pointerType === "touch") return;
			spot.current = { x: event.clientX, y: event.clientY };
			if (pointed.current || event.buttons) return;
			pointed.current = true;
			update();
		};
		return {
			onPointerEnter: point,
			onPointerMove: point,
			onPointerLeave: () => {
				spot.current = null;
				pointed.current = false;
				update();
			},
			onFocus: (event: FocusEvent) => {
				if (!focusWakes || !event.target.matches(":focus-visible")) return;
				focused.current = true;
				update();
			},
			onBlur: (event: FocusEvent) => {
				if (event.currentTarget.contains(event.relatedTarget)) return;
				focused.current = false;
				update();
			},
		};
	}, [focusWakes, sleeper, still]);

	return { phase, handlers, spot };
}
