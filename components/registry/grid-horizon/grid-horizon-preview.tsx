"use client";

import type { PreviewProps } from "@/lib/registry/types";
import GridHorizon from "./grid-horizon";

export default function GridHorizonPreview({ values, reducedMotion, paused }: PreviewProps) {
	const noteColor = `color-mix(in oklab, ${values.hazeColor} 22%, oklch(from ${values.backgroundColor} clamp(0.16, (0.62 - l) * 1000, 0.95) 0 0))`;
	const noteEntrance = reducedMotion ? "" : "transition-opacity delay-[1100ms] duration-1000 starting:opacity-0";
	return (
		<div className="@container relative h-full min-h-80 w-full">
			<GridHorizon
				lineColor={values.lineColor as string}
				sunColor={values.sunColor as string}
				hazeColor={values.hazeColor as string}
				backgroundColor={values.backgroundColor as string}
				scrollSpeed={values.scrollSpeed as number}
				gridDensity={values.gridDensity as number}
				sunSize={values.sunSize as number}
				mirage={values.mirage as number}
				horizonGlow={values.horizonGlow as number}
				wetness={values.wetness as number}
				walkers={values.walkers as number}
				enableMouseInteraction={values.enableMouseInteraction as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
			<div
				data-page-only
				style={{ color: noteColor }}
				className={`pointer-events-none absolute inset-x-[max(20px,4.4cqi)] top-[max(20px,3.2cqi)] flex justify-between text-[max(13px,1.1cqi)] leading-snug opacity-85 select-none ${noteEntrance}`}
			>
				<span>The Long Square</span>
				<span className="text-right">Open until dark</span>
			</div>
		</div>
	);
}
