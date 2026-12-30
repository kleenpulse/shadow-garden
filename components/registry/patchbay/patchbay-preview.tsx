"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Patchbay from "./patchbay";

export default function PatchbayPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="h-full min-h-80 w-full">
			<Patchbay
				droop={values.droop as number}
				wobble={values.wobble as number}
				pulseSpeed={values.pulseSpeed as number}
				pulseCount={values.pulseCount as number}
				cableWidth={values.cableWidth as number}
				showLabels={values.showLabels as boolean}
				cableColor={values.cableColor as string}
				colorSpread={values.colorSpread as number}
				pulseColor={values.pulseColor as string}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
