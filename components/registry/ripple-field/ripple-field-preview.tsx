"use client";

import type { PreviewProps } from "@/lib/registry/types";
import RippleField, { type RippleQuality } from "./ripple-field";

export default function RippleFieldPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<RippleField
			text="DEEP END"
			waterColor={values.waterColor as string}
			deepColor={values.deepColor as string}
			quality={values.quality as RippleQuality}
			tension={values.tension as number}
			damping={values.damping as number}
			splatForce={values.splatForce as number}
			splatRadius={values.splatRadius as number}
			refraction={values.refraction as number}
			specular={values.specular as number}
			glossiness={values.glossiness as number}
			caustics={values.caustics as number}
			autoRipple={values.autoRipple as boolean}
			swell={values.swell as number}
			ring={values.ring as boolean}
			ringColor={values.ringColor as string}
			grain={values.grain as number}
			paused={paused}
			reducedMotion={reducedMotion}
			className="min-h-80 font-sans font-bold"
		/>
	);
}
