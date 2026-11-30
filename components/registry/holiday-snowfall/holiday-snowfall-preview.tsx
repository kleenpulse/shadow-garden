"use client";

import type { PreviewProps } from "@/lib/registry/types";
import HolidaySnowfall from "./holiday-snowfall";

export default function HolidaySnowfallPreview({
	values,
	reducedMotion,
	paused,
}: PreviewProps) {
	return (
		<div className="relative h-full w-full">
			<HolidaySnowfall
				snow={values.snow as number}
				trinkets={values.trinkets as number}
				trinketSize={values.trinketSize as number}
				speed={values.speed as number}
				wind={values.wind as number}
				bounce={values.bounce as number}
				interactive={values.interactive as boolean}
				snowColor={values.snowColor as string}
				backgroundColor={values.backgroundColor as string}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
