"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties, type FocusEvent, type PointerEvent, type ReactNode, type RefObject, type UIEvent } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";

export interface ParallaxRailProps {
	layers?: ReactNode[];
	near?: ReactNode;
	planes?: number;
	travel?: number;
	depthSpread?: number;
	damping?: number;
	fadeEdges?: number;
	railGap?: number;
	pinHeight?: string;
	scrollContainerRef?: RefObject<HTMLElement | null>;
	onTravel?: (share: number, speed: number) => void;
	label?: string;
	reducedMotion?: boolean;
	className?: string;
}

interface Swipe {
	id: number;
	x: number;
	time: number;
	speed: number;
	isSideways: boolean;
}

const NONE: never[] = [];
const PLANE = "absolute start-0 will-change-transform";
const ROW = "flex w-max min-w-full items-center";

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const sideOf = (node: HTMLElement | null) => (node && getComputedStyle(node).direction === "rtl" ? 1 : -1);

export default function ParallaxRail({
	layers = NONE,
	near,
	planes = 5,
	travel = 1,
	depthSpread = 0.9,
	damping = 30,
	fadeEdges = 0,
	railGap = 0,
	pinHeight = "100svh",
	scrollContainerRef,
	onTravel,
	label,
	reducedMotion = false,
	className,
}: ParallaxRailProps) {
	const track = useRef<HTMLDivElement>(null);
	const port = useRef<HTMLDivElement>(null);
	const content = useRef<HTMLDivElement>(null);
	const rail = useRef<HTMLDivElement>(null);
	const nodes = useRef<(HTMLDivElement | null)[]>([]);
	const scene = useRef({ at: -1, goal: 0, told: -1, way: 0, room: 0, side: -1, rest: 0, fling: 0, isAway: false, swipe: null as Swipe | null });

	const shown = layers.slice(-Math.max(1, planes));
	const behind = shown.slice(0, -1);
	const rates = [...behind.map((_, i) => 1 - (depthSpread * (behind.length - i)) / behind.length), 1 + depthSpread * 0.7];
	const mask = fadeEdges > 0 ? `linear-gradient(to right, transparent, #000 ${fadeEdges * 100}%, #000 ${100 - fadeEdges * 100}%, transparent)` : undefined;

	const shareNow = () => {
		if (!track.current || !port.current) return 0;
		const { top, height } = track.current.getBoundingClientRect();
		const room = height - port.current.getBoundingClientRect().height;
		const above = scrollContainerRef?.current?.getBoundingClientRect().top ?? 0;
		return room > 1 ? clamp((above - top) / room, 0, 1) : 0;
	};

	const isOutOfView = () => {
		const view = port.current?.getBoundingClientRect();
		const { top, bottom } = scrollContainerRef?.current?.getBoundingClientRect() ?? { top: 0, bottom: window.innerHeight };
		return !view || view.bottom <= top || view.top >= bottom;
	};

	const measure = () => {
		const now = scene.current;
		if (!track.current || !port.current || !rail.current) return;
		const { style } = track.current;
		const scroller = scrollContainerRef?.current;
		style.setProperty("--pin", scroller ? `${scroller.clientHeight}px` : pinHeight);
		const way = reducedMotion ? 0 : Math.max(0, rail.current.offsetWidth - port.current.clientWidth) * travel;
		style.setProperty("--way", `${way}px`);
		const room = Math.max(0, track.current.offsetHeight - port.current.offsetHeight);
		if (room !== now.room) now.at = -1;
		Object.assign(now, { way, room, goal: shareNow(), isAway: now.isAway || isOutOfView(), side: sideOf(port.current) });
		place(now.at < 0 ? now.goal : now.at);
	};

	const place = (at: number) => {
		const { way, side } = scene.current;
		const slide = (node: HTMLElement | null, rate: number) => {
			if (node) node.style.transform = `translate3d(${(side * at * way * rate).toFixed(2)}px,0,0)`;
		};
		slide(rail.current, 1);
		for (let i = 0; i < rates.length; i++) slide(nodes.current[i], rates[i]);
		scene.current.at = at;
	};

	const push = (pixels: number) => {
		const now = scene.current;
		if (now.way === 0) return;
		now.rest += (pixels * now.room) / now.way;
		const wanted = Math.trunc(now.rest);
		const share = shareNow();
		const whole = clamp(wanted, -share * now.room, (1 - share) * now.room);
		now.rest = whole === wanted ? now.rest - whole : 0;
		if (whole !== wanted) now.fling = 0;
		(scrollContainerRef?.current ?? window).scrollBy({ top: whole, behavior: "instant" });
	};

	const loop = useAnimationLoop({
		target: port,
		resizesWith: content,
		haltOffscreen: true,
		onResize: () => measure(),
		onFrame: ({ dt }) => {
			const now = scene.current;
			if (now.fling !== 0) {
				push(now.fling * dt);
				now.fling *= Math.exp(-3.2 * dt);
				if (Math.abs(now.fling) < 12) now.fling = 0;
			}
			const { goal } = now;
			const last = now.at < 0 ? goal : now.at;
			const next = last + (goal - last) * (1 - Math.exp(-damping * 0.4 * dt));
			const isThere = now.at < 0 || Math.abs(goal - next) * Math.max(1, now.way) < 0.2;
			const at = isThere ? goal : next;
			if (at !== now.at) place(at);
			if (at !== now.told) {
				if (now.told >= 0) onTravel?.(at, dt > 0 ? ((at - last) * now.way) / dt : 0);
				now.told = at;
			}
			return isThere && now.fling === 0 ? false : undefined;
		},
	});

	useLayoutEffect(() => measure());

	const look = useRef(() => {});
	useLayoutEffect(() => {
		look.current = () => {
			const now = scene.current;
			const isAway = isOutOfView();
			const side = sideOf(port.current);
			if (isAway || now.isAway || side !== now.side) now.at = -1;
			Object.assign(now, { isAway, goal: shareNow(), side });
		};
	});
	useEffect(() => {
		const scroller: HTMLElement | Window = scrollContainerRef?.current ?? window;
		const onScroll = () => {
			look.current();
			loop.start();
		};
		const observer = new ResizeObserver(() => loop.resize());
		for (const node of [rail.current, track.current, scrollContainerRef?.current]) if (node) observer.observe(node);
		scroller.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			observer.disconnect();
			scroller.removeEventListener("scroll", onScroll);
		};
	}, [scrollContainerRef, loop]);

	const wheel = useRef<(event: WheelEvent) => void>(() => {});
	useLayoutEffect(() => {
		wheel.current = (event) => {
			const by = -event.deltaX * scene.current.side;
			if (event.ctrlKey || scene.current.way === 0 || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
			const share = shareNow();
			if (by > 0 ? share >= 1 : share <= 0) return;
			event.preventDefault();
			push(by);
		};
	});
	useEffect(() => {
		const node = port.current;
		const onWheel = (event: WheelEvent) => wheel.current(event);
		node?.addEventListener("wheel", onWheel, { passive: false });
		return () => node?.removeEventListener("wheel", onWheel);
	}, []);

	const onPointerDown = (event: PointerEvent) => {
		if (!event.isPrimary) return;
		scene.current.fling = 0;
		if (event.pointerType === "mouse" || scene.current.way === 0) return;
		scene.current.swipe = { id: event.pointerId, x: event.clientX, time: event.timeStamp, speed: 0, isSideways: false };
	};
	const onPointerMove = (event: PointerEvent) => {
		const { swipe, side } = scene.current;
		if (!swipe || swipe.id !== event.pointerId) return;
		const by = (event.clientX - swipe.x) * side;
		if (!swipe.isSideways && Math.abs(by) < 8) return;
		const time = event.timeStamp - swipe.time;
		if (swipe.isSideways) {
			push(by);
			if (time > 0) swipe.speed = swipe.speed * 0.4 + (by / time) * 600;
		}
		Object.assign(swipe, { x: event.clientX, time: event.timeStamp, isSideways: true });
	};
	const onPointerUp = (event: PointerEvent) => {
		const { swipe } = scene.current;
		if (!swipe || swipe.id !== event.pointerId) return;
		scene.current.swipe = null;
		if (event.type === "pointercancel" || !swipe.isSideways || event.timeStamp - swipe.time > 80) return;
		scene.current.fling = swipe.speed;
		loop.start();
	};

	const onFocus = (event: FocusEvent) => {
		const { at, way, room, side } = scene.current;
		const box = event.target.getBoundingClientRect();
		const view = port.current?.getBoundingClientRect();
		if (!view || way === 0 || !event.target.matches(":focus-visible") || (box.left >= view.left && box.right <= view.right)) return;
		const goal = clamp(at - (side * (box.left + box.width / 2 - view.left - view.width / 2)) / way, 0, 1);
		(scrollContainerRef?.current ?? window).scrollBy({ top: (goal - shareNow()) * room, behavior: "instant" });
	};

	const onRow = ({ currentTarget: row }: UIEvent<HTMLElement>) => onTravel?.(clamp(Math.abs(row.scrollLeft) / Math.max(1, row.scrollWidth - row.clientWidth), 0, 1), 0);

	const scenery = (i: number, layer: ReactNode, lift: number) => (
		<div
			key={layers.length - shown.length + i}
			ref={(node) => {
				nodes.current[i] = node;
			}}
			aria-hidden="true"
			className={cn(PLANE, "pointer-events-none overflow-x-clip")}
			style={{ width: `calc(100% + var(--way, 0px) * ${rates[i]})`, top: -lift, bottom: lift }}
		>
			<div className={cn(ROW, "h-full")}>{layer}</div>
		</div>
	);

	return (
		<div
			ref={track}
			className={cn("relative h-[calc(var(--pin)+var(--way,0px))]", className)}
			style={{ "--pin": pinHeight, ...(reducedMotion && { height: "auto", minHeight: 0 }) } as CSSProperties}
		>
			<div
				ref={port}
				onPointerDown={onPointerDown}
				onPointerMove={onPointerMove}
				onPointerUp={onPointerUp}
				onPointerCancel={onPointerUp}
				className={cn("h-(--pin) overflow-clip", reducedMotion ? "relative" : "sticky top-0 touch-pan-y")}
			>
				{behind.map((layer, i) => scenery(i, layer, railGap * (behind.length - i)))}
				<div
					ref={content}
					role="group"
					aria-label={label}
					tabIndex={reducedMotion ? 0 : undefined}
					onFocus={onFocus}
					onScroll={reducedMotion ? onRow : undefined}
					className={cn("h-full", reducedMotion ? "relative overflow-x-auto contain-inline-size -outline-offset-2" : "[&:dir(rtl)]:pb-px")}
					style={{ maskImage: mask }}
				>
					<div ref={rail} className={cn(ROW, reducedMotion ? "relative h-full" : cn(PLANE, "inset-y-0"))}>
						{shown[shown.length - 1]}
					</div>
				</div>
				{near && !reducedMotion ? scenery(behind.length, near, 0) : null}
			</div>
		</div>
	);
}
