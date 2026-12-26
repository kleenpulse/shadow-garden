"use client";

import { useState } from "react";
import type { PreviewProps } from "@/lib/registry/types";
import LiquidChrome from "./liquid-chrome";

export default function LiquidChromePreview({ values, reducedMotion, paused }: PreviewProps) {
	const [attempt, setAttempt] = useState(412);
	return (
		<div className="h-full min-h-80 w-full">
			<LiquidChrome
				title="Hold still"
				subtitle={`Eta wants one sharp portrait of twenty kilos of mercury. This is attempt ${attempt}.`}
				ctaLabel="Let go"
				onCtaClick={() => setAttempt((count) => count + 1)}
				chromeColor={values.chromeColor as string}
				accentColor={values.accentColor as string}
				backgroundColor={values.backgroundColor as string}
				blobCount={values.blobCount as string}
				morphSpeed={values.morphSpeed as number}
				smoothness={values.smoothness as number}
				gloss={values.gloss as number}
				parallax={values.parallax as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
