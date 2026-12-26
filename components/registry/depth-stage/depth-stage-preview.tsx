"use client";

import type { PreviewProps } from "@/lib/registry/types";
import PaperTheater from "./depth-stage-scene";

const SILENT = { title: "", subtitle: "", ctaLabel: "" };

export default function DepthStagePreview({ values, reducedMotion, paused, onDarkSurface }: PreviewProps) {
	return (
		<div className="relative h-full min-h-80 w-full @container-size on-card:h-[114%]">
			<PaperTheater
				{...(onDarkSurface ? SILENT : {})}
				accentColor={values.accentColor as string}
				depth={values.depth as number}
				tiltMax={values.tiltMax as number}
				shadow={values.shadow as number}
				entrance={values.entrance as boolean}
				float={values.float as boolean}
				spotlight={values.spotlight as boolean}
				depthOfField={values.depthOfField as boolean}
				hour={onDarkSurface ? "evening" : (values.hour as "auto" | "morning" | "evening")}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
