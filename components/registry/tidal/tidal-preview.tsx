"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Tidal from "./tidal";

export default function TidalPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="relative h-full min-h-80 w-full">
			<Tidal
				waterColor={values.waterColor as string}
				skyColor={values.skyColor as string}
				sunColor={values.sunColor as string}
				foamColor={values.foamColor as string}
				swellHeight={values.swellHeight as number}
				choppiness={values.choppiness as number}
				speed={values.speed as number}
				sunHeight={values.sunHeight as number}
				clouds={values.clouds as number}
				boat={values.boat as boolean}
				parallax={values.parallax as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
