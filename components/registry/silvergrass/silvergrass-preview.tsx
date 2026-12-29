"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Silvergrass, { type SilvergrassDensity } from "./silvergrass";

export default function SilvergrassPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="relative h-full min-h-80 w-full">
			<Silvergrass
				density={values.density as SilvergrassDensity}
				tipColor={values.tipColor as string}
				bladeColor={values.bladeColor as string}
				glowColor={values.glowColor as string}
				skyColor={values.skyColor as string}
				windSpeed={values.windSpeed as number}
				windStrength={values.windStrength as number}
				bladeHeight={values.bladeHeight as number}
				partRadius={values.partRadius as number}
				gust={values.gust as boolean}
				moon={values.moon as boolean}
				motes={values.motes as boolean}
				geese={values.geese as boolean}
				zoom={values.zoom as number}
				autoSpin={values.autoSpin as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
