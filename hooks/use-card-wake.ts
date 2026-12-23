"use client";

import {
	useEffect,
	useState,
	type FocusEvent,
	type PointerEvent,
} from "react";

export type CardPhase = "asleep" | "awake" | "leaving";
export type PointerSpot = { x: number; y: number };

const REST_MS = 120;
const FADE_MS = 200;
const NUDGE_PX = 8;
const HURRY_PX_PER_MS = 0.7;

let sleepOther: (() => void) | null = null;

function inView(box: Element) {
	const { top, bottom } = box.getBoundingClientRect();
	const middle = (top + bottom) / 2;
	return middle > 0 && middle < window.innerHeight;
}

function createWaker(
	report: (phase: CardPhase) => void,
	focusWakes: boolean,
) {
	const spot: { current: PointerSpot | null } = { current: null };
	let phase: CardPhase = "asleep";
	let pointed = false;
	let focused = false;
	let travel = 0;
	let movedAt = 0;
	let waking = 0;
	let fading = 0;
	let box: Element | null = null;

	function go(next: CardPhase) {
		if (next === phase) return;
		phase = next;
		report(next);
	}

	function settle() {
		if (sleepOther === sleep) sleepOther = null;
		go("asleep");
	}

	function sleep() {
		window.clearTimeout(waking);
		window.clearTimeout(fading);
		travel = 0;
		settle();
	}

	function wake() {
		if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		if (box && !inView(box)) return;
		window.clearTimeout(fading);
		if (sleepOther !== sleep) sleepOther?.();
		sleepOther = sleep;
		go("awake");
	}

	function wakeSoon() {
		window.clearTimeout(waking);
		if (phase !== "awake") waking = window.setTimeout(wake, REST_MS);
	}

	function doze() {
		window.clearTimeout(waking);
		if (phase !== "awake") return;
		go("leaving");
		fading = window.setTimeout(settle, FADE_MS);
	}

	function onScroll() {
		travel = 0;
		doze();
		if (focused) wakeSoon();
	}

	function watchScroll() {
		window.addEventListener("scroll", onScroll, { passive: true });
	}

	function stop() {
		window.removeEventListener("scroll", onScroll);
		sleep();
	}

	function letGo() {
		if (pointed || focused) return;
		window.removeEventListener("scroll", onScroll);
		doze();
	}

	const handlers = {
		onPointerMove: (event: PointerEvent) => {
			if (!event.isTrusted || event.pointerType === "touch") return;
			const { clientX: x, clientY: y, timeStamp } = event;
			const from = spot.current ?? { x, y };
			const step = Math.hypot(x - from.x, y - from.y);
			const hurries = step > HURRY_PX_PER_MS * (timeStamp - movedAt);
			spot.current = { x, y };
			movedAt = timeStamp;
			if (event.buttons) return;
			if (!pointed) {
				pointed = true;
				travel = 0;
				watchScroll();
			}
			const nudged = travel < NUDGE_PX && travel + step >= NUDGE_PX;
			travel += step;
			if (nudged || (travel >= NUDGE_PX && hurries)) wakeSoon();
		},
		onPointerLeave: () => {
			spot.current = null;
			pointed = false;
			letGo();
		},
		onFocus: (event: FocusEvent) => {
			if (!focusWakes || !event.target.matches(":focus-visible")) return;
			focused = true;
			box = event.currentTarget;
			watchScroll();
			wakeSoon();
		},
		onBlur: (event: FocusEvent) => {
			if (event.currentTarget.contains(event.relatedTarget)) return;
			focused = false;
			box = null;
			letGo();
		},
	};

	return { handlers, sleep, spot, stop };
}

export function useCardWake({
	still,
	focusWakes,
}: {
	still: boolean;
	focusWakes: boolean;
}) {
	const [phase, setPhase] = useState<CardPhase>("asleep");
	const [waker] = useState(() => createWaker(setPhase, focusWakes));

	useEffect(() => waker.stop, [waker]);

	useEffect(() => {
		if (phase === "asleep") return;
		const onHide = () => {
			if (document.hidden) waker.sleep();
		};
		document.addEventListener("visibilitychange", onHide);
		return () => document.removeEventListener("visibilitychange", onHide);
	}, [phase, waker]);

	return {
		phase,
		handlers: still ? undefined : waker.handlers,
		spot: waker.spot,
	};
}
