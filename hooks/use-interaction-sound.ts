"use client";

import { useCallback, useRef } from "react";
import { getEngine, type Voice } from "@/lib/audio/engine";

export function useInteractionSound() {
	const lastHover = useRef(0);
	const lastType = useRef(0);

	const play = useCallback((voice: Voice) => {
		getEngine()?.play(voice);
	}, []);

	const typeKey = useCallback(() => {
		const now = typeof performance !== "undefined" ? performance.now() : 0;
		if (now - lastType.current < 45) return;
		lastType.current = now;
		getEngine()?.play("type");
	}, []);

	const hoverProps = useCallback(
		() => ({
			onPointerEnter: () => {
				const now =
					typeof performance !== "undefined" ? performance.now() : 0;
				if (now - lastHover.current < 55) return;
				lastHover.current = now;
				play("hover");
			},
		}),
		[play],
	);

	const selectProps = useCallback(
		() => ({ onClick: () => play("select") }),
		[play],
	);

	return { play, typeKey, hoverProps, selectProps };
}
