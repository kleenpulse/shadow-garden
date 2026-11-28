"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const SETTLE_TIMEOUT_MS = 1500;

export function useScrollSpy(ids: string[], offset = 88) {
	const [active, setActive] = useState<string | null>(ids[0] ?? null);
	const activeRef = useRef<string | null>(active);
	const pinnedRef = useRef<string | null>(null);
	const releaseRef = useRef<() => void>(() => {});

	const idsRef = useRef(ids);
	idsRef.current = ids;
	const key = ids.join("|");

	const commit = useCallback((next: string | null) => {
		if (activeRef.current === next) return;
		activeRef.current = next;
		setActive(next);
	}, []);

	const jumpTo = useCallback(
		(id: string) => {
			pinnedRef.current = id;
			commit(id);
			releaseRef.current();
		},
		[commit],
	);

	useEffect(() => {
		if (idsRef.current.length === 0) {
			pinnedRef.current = null;
			commit(null);
			return;
		}

		let frame = 0;
		let timer: ReturnType<typeof setTimeout> | undefined;

		const unpin = () => {
			pinnedRef.current = null;
			if (timer) clearTimeout(timer);
			timer = undefined;
		};

		const compute = () => {
			const list = idsRef.current;
			if (list.length === 0) return;

			const doc = document.documentElement;
			const atBottom =
				window.scrollY + window.innerHeight >= doc.scrollHeight - 2;

			let next: string | null = null;
			if (atBottom) {
				for (let i = list.length - 1; i >= 0; i--) {
					if (document.getElementById(list[i])) {
						next = list[i];
						break;
					}
				}
			} else {
				for (const id of list) {
					const el = document.getElementById(id);
					if (!el) continue;
					if (el.getBoundingClientRect().top - offset > 1) break;
					next = id;
				}
				if (!next) next = list.find((id) => document.getElementById(id)) ?? null;
			}

			if (pinnedRef.current) {
				if (next === pinnedRef.current) unpin();
				return;
			}
			commit(next);
		};

		const schedule = () => {
			if (frame) return;
			frame = requestAnimationFrame(() => {
				frame = 0;
				compute();
			});
		};

		releaseRef.current = () => {
			if (timer) clearTimeout(timer);
			timer = setTimeout(() => {
				unpin();
				compute();
			}, SETTLE_TIMEOUT_MS);
		};

		const surrender = () => {
			if (!pinnedRef.current) return;
			unpin();
			schedule();
		};

		const current = activeRef.current;
		if (current && !idsRef.current.includes(current)) {
			pinnedRef.current = null;
			commit(idsRef.current[0] ?? null);
		}
		compute();

		window.addEventListener("scroll", schedule, { passive: true });
		window.addEventListener("resize", schedule);
		window.addEventListener("wheel", surrender, { passive: true });
		window.addEventListener("touchmove", surrender, { passive: true });
		window.addEventListener("keydown", surrender);

		const observer = new ResizeObserver(schedule);
		observer.observe(document.body);

		return () => {
			observer.disconnect();
			window.removeEventListener("scroll", schedule);
			window.removeEventListener("resize", schedule);
			window.removeEventListener("wheel", surrender);
			window.removeEventListener("touchmove", surrender);
			window.removeEventListener("keydown", surrender);
			if (frame) cancelAnimationFrame(frame);
			if (timer) clearTimeout(timer);
			releaseRef.current = () => {};
		};
	}, [key, offset, commit]);

	return { active, jumpTo };
}
