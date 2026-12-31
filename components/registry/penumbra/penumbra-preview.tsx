"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Penumbra, { type PenumbraProps } from "./penumbra";

export default function PenumbraPreview({ values, paused, reducedMotion }: PreviewProps) {
	return (
		<div className="relative h-full min-h-80 w-full">
			<Penumbra
				className="absolute inset-0"
				shardCount={values.shardCount as PenumbraProps["shardCount"]}
				lightColor={values.lightColor as string}
				rimColor={values.rimColor as string}
				shardColor={values.shardColor as string}
				wallColor={values.wallColor as string}
				shardSize={values.shardSize as number}
				scatter={values.scatter as number}
				softness={values.softness as number}
				lightIntensity={values.lightIntensity as number}
				haze={values.haze as number}
				drift={values.drift as number}
				snapBack={values.snapBack as boolean}
				parallax={values.parallax as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
