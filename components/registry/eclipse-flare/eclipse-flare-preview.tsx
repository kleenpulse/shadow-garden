"use client";

import type { PreviewProps } from "@/lib/registry/types";
import EclipseFlare from "./eclipse-flare";

export default function EclipseFlarePreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="h-full min-h-80 w-full">
			<EclipseFlare
				coreColor={values.coreColor as string}
				rimColor={values.rimColor as string}
				backgroundColor={values.backgroundColor as string}
				discSize={values.discSize as number}
				rayIntensity={values.rayIntensity as number}
				breathe={values.breathe as number}
				speed={values.speed as number}
				parallax={values.parallax as boolean}
				captions={values.captions as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
