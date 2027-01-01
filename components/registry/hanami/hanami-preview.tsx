"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Hanami, { type HanamiWeather } from "./hanami";

export default function HanamiPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="relative h-full min-h-80 w-full @container-size">
			<Hanami
				weather={values.weather as HanamiWeather}
				windSpeed={values.windSpeed as number}
				windDirection={values.windDirection as number}
				fallingPetals={values.fallingPetals as number}
				bloomAmount={values.bloomAmount as number}
				leafAmount={values.leafAmount as number}
				blossomColor={values.blossomColor as string}
				leafColor={values.leafColor as string}
				skyColor={values.skyColor as string}
				cameraDistance={values.cameraDistance as number}
				parallax={values.parallax as boolean}
				parallaxStrength={values.parallaxStrength as number}
				seed={values.seed as number}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
