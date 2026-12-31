"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import type { PreviewProps } from "@/lib/registry/types";
import ParallaxRail from "./parallax-rail";
import { Lamp, LampPaints, Post } from "./parallax-rail-preview-lamp";
import { Hills, Mountains, Sky, Thicket, Woods } from "./parallax-rail-preview-woods";

const LAMPS = [
	["I", "Alpha", "Strategy"],
	["II", "Beta", "The author"],
	["III", "Gamma", "Logistics"],
	["IV", "Delta", "Raw power"],
	["V", "Epsilon", "Perfection"],
	["VI", "Zeta", "Espionage"],
	["VII", "Eta", "Research"],
];
const HOURS =
	"[--sky-a:#8fb9e3] [--sky-b:#cfe0ee] [--sky-c:#ffe0c0] [--stars:0] [--halo:rgb(255_247_224/0.85)] [--moon:#fff3cf] [--far-a:#9db4d3] [--far-b:#f1e2d2] [--mid-a:#8aa5c6] [--hill-a:#6d8cad] [--hill-b:#dcd6cd] [--wood-a:#3f5f80] [--wood-b:#a9b8c0] [--near:#1c2e45] [--bark:#33496a] [--post:#3a4a5e] [--post-lit:#6b5f58] [--lamp:#ffd38a] [--paper-a:#fffaf0] [--paper-b:#fbe3b4] [--paper-c:#eeb46a] [--paper-off:#e4ddd3] [--word-off:#3a2a22] [--glow:rgb(255_196_118/0.5)] [--glow-out:rgb(255_196_118/0.18)] [--pool:rgb(255_190_110/0.3)] dark:[--sky-a:#060a1e] dark:[--sky-b:#1b2356] dark:[--sky-c:#6a5596] dark:[--stars:1] dark:[--halo:rgb(214_214_255/0.34)] dark:[--moon:#f3ead2] dark:[--far-a:#2f3870] dark:[--far-b:#6d5b9b] dark:[--mid-a:#232b5c] dark:[--hill-a:#171d42] dark:[--hill-b:#4b4580] dark:[--wood-a:#0c1029] dark:[--wood-b:#2a2c56] dark:[--near:#04050d] dark:[--bark:#161a33] dark:[--post:#0a0c1c] dark:[--post-lit:#5a3423] dark:[--lamp:#ffc66b] dark:[--paper-a:#fff4d6] dark:[--paper-b:#ffcb7a] dark:[--paper-c:#dd7f2c] dark:[--paper-off:#453f63] dark:[--word-off:#cfc8e6] dark:[--glow:rgb(255_158_66/0.5)] dark:[--glow-out:rgb(255_158_66/0.18)] dark:[--pool:rgb(255_168_76/0.42)]";

const PLANES = 6;
const BEAT = 1 / 120;

const clamp = (value: number, most: number) => Math.min(most, Math.max(-most, value));

export default function ParallaxRailPreview({ values, reducedMotion }: PreviewProps) {
	const box = useRef<HTMLDivElement>(null);
	const list = useRef<HTMLUListElement>(null);
	const swing = useRef({ pace: 0, last: 0, turns: new Float64Array(LAMPS.length), speeds: new Float64Array(LAMPS.length) });
	const [set, setSet] = useState(1);
	const travel = values.travel as number;
	const depth = values.depthSpread as number;
	const inTurn = (plane: ReactNode, i: number) => (
		<div key={i} className={set > i ? "contents" : "invisible contents"}>
			{plane}
		</div>
	);

	const loop = useAnimationLoop({
		target: box,
		haltOffscreen: true,
		onFrame: ({ dt }) => {
			if (set < PLANES) {
				setSet(set + 1);
				return;
			}
			const now = swing.current;
			const jolt = clamp((now.pace - now.last) * 0.03, 60);
			const { pace } = now;
			now.last = pace;
			now.pace *= Math.exp(-14 * dt);
			let isStill = Math.abs(pace) < 1;
			for (let i = 0; i < LAMPS.length; i++) {
				const stiffness = 40 + ((i * 5) % 7) * 3;
				const goal = -clamp(pace * 0.006, 8);
				now.speeds[i] -= jolt;
				for (let left = dt; left > 0; left -= BEAT) {
					const beat = Math.min(BEAT, left);
					now.speeds[i] += (stiffness * (goal - now.turns[i]) - 2.1 * now.speeds[i]) * beat;
					now.turns[i] = clamp(now.turns[i] + now.speeds[i] * beat, 22);
				}
				if (Math.abs(now.turns[i]) + Math.abs(now.speeds[i]) * 0.1 > 0.03) isStill = false;
			}
			const lamps = list.current?.querySelectorAll<HTMLElement>("[data-lamp]") ?? [];
			for (const [i, lamp] of lamps.entries()) lamp.style.transform = isStill ? "" : `rotate(${now.turns[i].toFixed(2)}deg)`;
			if (!isStill) return;
			now.turns.fill(0);
			now.speeds.fill(0);
			return false;
		},
	});

	const isSet = set === PLANES;
	useEffect(() => {
		if (reducedMotion || !isSet) return;
		const watcher = new IntersectionObserver(
			(entries) => {
				let delay = 0;
				for (const { target, intersectionRatio } of entries) {
					if (intersectionRatio < 0.6 || !(target instanceof HTMLElement)) continue;
					watcher.unobserve(target);
					target.style.setProperty("--wait", `${delay}ms`);
					target.setAttribute("data-lit", "");
					for (const flame of target.querySelectorAll("[data-flame]")) flame.animate({ opacity: [0, 0.8, 0.35, 1] }, { duration: 650, delay, fill: "backwards" });
					delay += 140;
				}
			},
			{ root: box.current, threshold: 0.6 },
		);
		for (const lamp of list.current?.querySelectorAll("li:not([aria-hidden], [data-lit])") ?? []) watcher.observe(lamp);
		return () => watcher.disconnect();
	}, [reducedMotion, isSet]);

	return (
		<div className="relative h-full w-full">
			<div
				ref={box}
				tabIndex={reducedMotion ? undefined : 0}
				className={cn("peer relative h-full w-full overflow-y-auto outline-none [container-type:size]", (values.railGap as number) > 0 && "[&_svg]:overflow-visible", HOURS)}
			>
				<LampPaints />
				<ParallaxRail
					layers={[
						<Sky key="sky" />,
						<Mountains key="mountains" />,
						<Hills key="hills" />,
						<Woods key="woods" />,
						<ul key="lamps" ref={list} className="flex h-full items-stretch px-[8cqw]">
							{LAMPS.map(([sign, name, work]) => (
								<Lamp key={name} sign={sign} name={name} work={work} isLit={reducedMotion} />
							))}
							<li aria-hidden="true" className="relative h-full w-0 shrink-0">
								<Post />
							</li>
						</ul>,
					].map(inTurn)}
					near={inTurn(<Thicket rate={1 + depth * 0.7} meadows={travel > 2 ? 2 : 1} />, PLANES - 1)}
					onTravel={(_, speed) => {
						if (reducedMotion) return;
						swing.current.pace = speed;
						loop.start();
					}}
					label="The Seven Shades"
					planes={values.planes as number}
					travel={travel}
					depthSpread={depth}
					damping={values.damping as number}
					fadeEdges={values.fadeEdges as number}
					railGap={values.railGap as number}
					scrollContainerRef={box}
					reducedMotion={reducedMotion}
					className="h-[420%]"
				/>
			</div>
			<span className="pointer-events-none absolute inset-0 -outline-offset-2 outline-accent peer-focus-visible:outline-2" />
		</div>
	);
}
