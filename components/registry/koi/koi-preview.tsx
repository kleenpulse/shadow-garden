"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Koi from "./koi";

export default function KoiPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="relative h-full min-h-80 w-full">
			<Koi
				className="absolute inset-0"
				count={values.count as number}
				fishSize={values.fishSize as number}
				pace={values.pace as number}
				trust={values.trust as number}
				waterColor={values.waterColor as string}
				floorColor={values.floorColor as string}
				patchColor={values.patchColor as string}
				caustics={values.caustics as number}
				ripple={values.ripple as number}
				clarity={values.clarity as number}
				seed={values.seed as number}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
