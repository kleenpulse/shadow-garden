"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Topple, { type ToppleProps } from "./topple";

export default function TopplePreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="relative h-full min-h-80 w-full">
			<Topple
				className="absolute inset-0"
				knock={values.knock as ToppleProps["knock"]}
				count={values.count as number}
				tallest={values.tallest as number}
				spacing={values.spacing as number}
				realHeight={values.realHeight as number}
				first={values.first as string}
				middle={values.middle as string}
				last={values.last as string}
				bone={values.bone as string}
				floor={values.floor as string}
				sunAngle={values.sunAngle as number}
				shadowSoftness={values.shadowSoftness as number}
				gloss={values.gloss as number}
				windowLight={values.windowLight as boolean}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
