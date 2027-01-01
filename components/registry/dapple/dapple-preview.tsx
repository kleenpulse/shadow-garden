"use client";

import { useMemo, useState } from "react";
import type { PreviewProps } from "@/lib/registry/types";
import { cn } from "@/lib/utils";
import Dapple, { type DappleProps } from "./dapple";
import { isNight, readColor } from "./dapple-look";

const INKS = { dark: "#15121c", light: "#f4f1ea" };
const NARROW = "[@container(max-aspect-ratio:13/10)]:justify-end";
const PLACE = {
	start: `items-start justify-center ${NARROW}`,
	end: `items-end justify-center text-end ${NARROW}`,
	top: "items-start justify-start",
	bottom: "items-start justify-end",
	center: "items-center justify-center text-center",
	none: "items-start justify-center",
};

export default function DapplePreview({ values, reducedMotion, paused }: PreviewProps) {
	const eclipse = values.eclipse as number;
	const quiet = values.quiet as NonNullable<DappleProps["quiet"]>;
	const shadeColor = values.shadeColor as string;
	const [called, setCalled] = useState<boolean | null>(null);
	const [isHeld, setIsHeld] = useState(false);
	const [tuned, setTuned] = useState(eclipse);
	if (tuned !== eclipse) {
		setTuned(eclipse);
		setCalled(null);
	}
	const hasMoon = isHeld || (called ?? (eclipse > 0 && eclipse < 1));
	const isDark = useMemo(() => isNight(readColor(shadeColor, "#9ea8b6")), [shadeColor]);
	const [ink, paper] = isDark ? [INKS.light, INKS.dark] : [INKS.dark, INKS.light];

	return (
		<div className="relative h-full min-h-80 w-full [container-type:size]">
			<Dapple
				sunSize={values.sunSize as number}
				density={values.density as number}
				foliage={values.foliage as DappleProps["foliage"]}
				branch={values.branch as DappleProps["branch"]}
				quiet={quiet}
				clearing={values.clearing as number}
				wind={values.wind as number}
				eclipse={called === null ? eclipse : called ? 0.41 : 1}
				eclipseOnPress={values.eclipseOnPress as boolean}
				onEclipseChange={setIsHeld}
				relief={values.relief as number}
				litColor={values.litColor as string}
				shadeColor={shadeColor}
				seed={values.seed as number}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
			<div
				data-page-only
				className={cn("pointer-events-none absolute inset-0 flex flex-col gap-5 p-[clamp(1.5rem,5cqi,6rem)] print:text-black!", PLACE[quiet])}
				style={{ color: ink }}
			>
				<h2 className="font-title max-w-[9em] text-[clamp(1.75rem,5.2cqi,4.25rem)] leading-[1.02] font-black tracking-[-0.03em] text-balance">Shade for the whole afternoon</h2>
				<p className="max-w-[24em] text-[clamp(1rem,1.5cqi,1.375rem)] leading-normal text-pretty [@container(max-height:460px)]:hidden">The Garden keeps seven seats under this tree. Bring the plans.</p>
				<button
					type="button"
					onClick={() => setCalled(!hasMoon)}
					className="pointer-events-auto mt-1 min-h-11 min-w-40 cursor-pointer rounded-full px-6 font-medium outline-offset-4 focus-visible:outline-2 forced-colors:-outline-offset-4 print:hidden"
					style={{ backgroundColor: ink, color: paper, outlineColor: ink }}
				>
					{hasMoon ? "Let it pass" : "Call the moon"}
				</button>
			</div>
		</div>
	);
}
