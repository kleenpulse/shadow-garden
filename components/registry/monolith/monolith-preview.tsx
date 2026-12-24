"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Monolith from "./monolith";

export default function MonolithPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="h-full min-h-80 w-full">
			<Monolith
				slabColor={values.slabColor as string}
				rimColor={values.rimColor as string}
				sun={values.sun as boolean}
				sunColor={values.sunColor as string}
				backgroundColor={values.backgroundColor as string}
				spinSpeed={values.spinSpeed as number}
				floatAmp={values.floatAmp as number}
				scale={values.scale as number}
				zoom={values.zoom as number}
				autoSpin={values.autoSpin as boolean}
				parallax={values.parallax as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
