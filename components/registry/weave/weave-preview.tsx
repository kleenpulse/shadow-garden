"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Weave, { type WeavePin, type WeaveShading } from "./weave";

export default function WeavePreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<Weave
			cols={values.cols as number}
			rows={values.rows as number}
			iterations={values.iterations as number}
			gravity={values.gravity as number}
			wind={values.wind as number}
			stiffness={values.stiffness as number}
			damping={values.damping as number}
			tearThreshold={values.tearThreshold as number}
			mendAfter={values.mendAfter as number}
			pinMode={values.pinMode as WeavePin}
			shading={values.shading as WeaveShading}
			tint={values.tint as string}
			strainColor={values.strainColor as string}
			paused={paused}
			reducedMotion={reducedMotion}
			className="on-card:h-[87%] on-card:min-h-0"
		/>
	);
}
