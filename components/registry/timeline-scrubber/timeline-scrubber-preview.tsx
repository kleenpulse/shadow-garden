"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import type { PreviewProps } from "@/lib/registry/types";
import TimelineScrubber, { type FollowMode, type TimelineMarker } from "./timeline-scrubber";
import { humOfADay, openDay, type Day } from "./timeline-scrubber-preview-day";

const START = 4.7 / 24;
const MOST_PIXELS = 2_300_000;
const CORNER = 20;
const FIRST_COATS = 2;
const HOURS: [hour: number, label: string, color: string][] = [
	[6.05, "Sunrise", "#fb923c"],
	[12.2, "Noon", "#38bdf8"],
	[17.7, "Golden hour", "#fbbf24"],
	[20.9, "First stars", "#818cf8"],
	[24, "Midnight", "#94a3b8"],
];
const HUM = humOfADay(1400, START);

const markersFor = (duration: number): TimelineMarker[] => HOURS.map(([hour, label, color]) => ({ id: label, label, color, time: (hour / 24 - START) * duration }));

export default function TimelineScrubberPreview({ values, reducedMotion, paused }: PreviewProps) {
	const stage = useRef<HTMLDivElement>(null);
	const desk = useRef<HTMLDivElement>(null);
	const shore = useRef<HTMLDivElement>(null);
	const panel = useRef<HTMLDivElement>(null);
	const lid = useRef<HTMLDivElement>(null);
	const duration = values.duration as number;
	const markers = useMemo(() => markersFor(duration), [duration]);
	const [still] = useState(() => (reducedMotion ? markersFor(duration)[2].time : 0));
	const scene = useRef({ day: null as Day | null, small: null as Day | null, open: null as (() => void) | null, coats: 0, time: still, width: 0, height: 0, ratio: 1, isSeen: true, isLit: false, hidden: { x: 0, y: 0, wide: 0, high: 0 } });

	const loop = useAnimationLoop({
		target: stage,
		haltOffscreen: true,
		onResize: ({ width, height, dpr }) => {
			Object.assign(scene.current, { width, height, ratio: Math.min(dpr, Math.sqrt(MOST_PIXELS / Math.max(1, width * height))) });
		},
		onFrame: () => {
			const now = scene.current;
			if (now.open && now.coats++ < FIRST_COATS) return;
			now.open?.();
			now.open = null;
			const { day, width, height, ratio } = now;
			if (!day || width < 2 || height < 2 || day.hasFailed()) return false;
			const wide = Math.round(width * ratio);
			const high = Math.round(height * ratio);
			if (day.canvas.width !== wide) day.canvas.width = wide;
			if (day.canvas.height !== high) day.canvas.height = high;
			const { offsetWidth: broad = wide, offsetHeight: deep = high } = stage.current ?? {};
			const scale = wide / broad;
			const top = desk.current?.offsetTop ?? 0;
			const foot = Math.min(deep * 0.72, deep - top - (shore.current?.offsetTop ?? 0)) * scale;
			const { offsetWidth: across = 0, offsetHeight: tall = 0 } = lid.current ?? {};
			const { hidden } = now;
			hidden.x = Math.ceil((panel.current?.offsetLeft ?? 0) * scale) + 1;
			hidden.y = Math.ceil((deep - top - (panel.current?.offsetTop ?? 0) - tall + CORNER) * scale);
			hidden.wide = Math.floor(across * scale) - 2;
			hidden.high = Math.floor((tall - CORNER * 2) * scale);
			if (!day.draw(START + now.time / duration, wide, high, foot, across ? hidden : undefined)) return;
			if (!now.isLit) {
				now.isLit = true;
				day.canvas.style.opacity = "1";
			}
			return false;
		},
	});

	useEffect(() => {
		const now = scene.current;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-500 motion-reduce:transition-none";
		stage.current?.prepend(canvas);
		const open = () => {
			now.day = openDay(canvas);
			now.isLit = false;
		};
		const comeBack = () => {
			open();
			loop.paint();
		};
		canvas.addEventListener("webglcontextlost", (event) => {
			if (now.day?.canvas !== canvas) return;
			event.preventDefault();
			now.day = null;
			canvas.style.opacity = "0";
		});
		canvas.addEventListener("webglcontextrestored", comeBack);
		now.open = open;
		loop.paint();
		const watch = new IntersectionObserver((entries) => {
			now.isSeen = entries[entries.length - 1].isIntersecting;
			if (now.isSeen) loop.paint();
		});
		watch.observe(canvas);
		return () => {
			watch.disconnect();
			now.day?.close();
			now.small?.close();
			now.day = now.small = now.open = null;
			canvas.remove();
		};
	}, [loop]);

	useEffect(() => {
		loop.paint();
	}, [duration, values.trackHeight, values.showRuler, values.showMarkers, loop]);

	const paintFrame = (context: CanvasRenderingContext2D, time: number, width: number, height: number) => {
		const now = scene.current;
		if (now.open) return false;
		if (now.small?.isLost()) now.small = null;
		now.small ??= openDay(document.createElement("canvas"));
		if (!now.small) return;
		const { a: ratio } = context.getTransform();
		const { canvas } = now.small;
		const wide = Math.round(width * ratio);
		const high = Math.round(height * ratio);
		if (canvas.width < wide) canvas.width = wide;
		if (canvas.height < high) canvas.height = high;
		if (!now.small.draw(START + time / duration, wide, high, 0)) return false;
		context.drawImage(canvas, 0, canvas.height - high, wide, high, 0, 0, width, height);
	};

	return (
		<div ref={stage} className="relative h-full w-full overflow-hidden bg-linear-to-b/srgb from-[#14225a] via-[#6a5a93] to-[#e88f7c] text-ink">
			<div ref={desk} className="absolute inset-x-0 bottom-0 p-3 pb-12 on-card:-bottom-1.5 on-card:px-4 on-card:pb-3">
				<div ref={shore} className="absolute -top-1 on-card:top-24" />
				<div ref={panel} className="relative mx-auto max-w-5xl">
					<div ref={lid} className="pointer-events-none absolute inset-0 on-card:hidden" />
					<TimelineScrubber
						autoPlay
						defaultTime={still}
						duration={duration}
						markers={markers}
						paintFrame={paintFrame}
						wave={HUM}
						onTimeChange={(time) => {
							scene.current.time = time;
							if (scene.current.isSeen) loop.paint();
						}}
						label="Time of day"
						fps={values.fps as number}
						zoom={values.zoom as number}
						snapThreshold={values.snapThreshold as number}
						showRuler={values.showRuler as boolean}
						showMarkers={values.showMarkers as boolean}
						loop={values.loop as boolean}
						playbackRate={values.playbackRate as number}
						follow={values.follow as FollowMode}
						trackHeight={values.trackHeight as number}
						accent={values.accent as string}
						paused={paused}
						reducedMotion={reducedMotion}
						className="bg-panel ring-1 ring-hairline on-card:bg-transparent on-card:p-0 on-card:ring-0 on-card:[&>:first-child]:hidden"
					/>
				</div>
			</div>
		</div>
	);
}
