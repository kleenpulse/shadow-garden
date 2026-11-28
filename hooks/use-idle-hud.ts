"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

const IDLE_FINE_MS = 2600;
const IDLE_COARSE_MS = 4000;

export function useIdleHud(
	regions: readonly RefObject<HTMLElement | null>[],
	pinned: boolean,
): boolean {
	const [visible, setVisible] = useState(true);
	const keyboard = useRef(false);

	useEffect(() => {
		const delay = window.matchMedia("(pointer: coarse)").matches
			? IDLE_COARSE_MS
			: IDLE_FINE_MS;
		let timer: number | undefined;

		const engaged = () => {
			const active = document.activeElement;
			return regions.some((ref) => {
				const el = ref.current;
				if (!el) return false;
				return (
					el.matches(":hover") ||
					(keyboard.current && !!active && el.contains(active))
				);
			});
		};
		const arm = () => {
			window.clearTimeout(timer);
			timer = window.setTimeout(() => {
				if (pinned || engaged()) arm();
				else setVisible(false);
			}, delay);
		};
		const wake = (e: Event) => {
			if (e.type === "keydown") keyboard.current = true;
			else if (e.type !== "focusin") keyboard.current = false;
			setVisible(true);
			arm();
		};

		const events = ["pointermove", "pointerdown", "keydown", "wheel", "focusin"] as const;
		for (const ev of events)
			window.addEventListener(ev, wake, { passive: true, capture: true });
		arm();
		return () => {
			window.clearTimeout(timer);
			for (const ev of events)
				window.removeEventListener(ev, wake, { capture: true });
		};
	}, [regions, pinned]);

	return visible;
}
