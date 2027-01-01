"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Dapple, { type DappleProps } from "./dapple";

export default function DapplePreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="relative h-full min-h-80 w-full">
			<Dapple
				className="absolute inset-0"
				sunSize={values.sunSize as number}
				density={values.density as number}
				foliage={values.foliage as DappleProps["foliage"]}
				branch={values.branch as DappleProps["branch"]}
				quiet={values.quiet as DappleProps["quiet"]}
				clearing={values.clearing as number}
				wind={values.wind as number}
				eclipse={values.eclipse as number}
				eclipseOnPress={values.eclipseOnPress as boolean}
				relief={values.relief as number}
				litColor={values.litColor as string}
				shadeColor={values.shadeColor as string}
				seed={values.seed as number}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
