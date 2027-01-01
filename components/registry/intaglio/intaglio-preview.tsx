"use client";

import { useState, type CSSProperties } from "react";
import type { PreviewProps } from "@/lib/registry/types";
import Intaglio, { type IntaglioProps } from "./intaglio";

const LABEL = "mb-1 block text-xs font-medium";
const FIELD =
	'h-11 w-full min-w-0 border-b border-current/60 bg-(--strip) px-3 font-[Georgia,"Times_New_Roman",serif] text-xl tracking-[0.04em] text-current hover:border-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current forced-colors:focus-visible:-outline-offset-4';

export default function IntaglioPreview({ values, reducedMotion, paused }: PreviewProps) {
	const [serial, setSerial] = useState("0002");
	const [initials, setInitials] = useState("VII");
	const paper = values.paperColor as string;

	return (
		<div className="relative h-full min-h-80 w-full selection:bg-current/20 selection:text-current [container-type:size]">
			<Intaglio
				className="absolute inset-0 on-card:pb-16 on-card:[&_div:has(>div>div>h1)]:hidden"
				serial={serial}
				mark={initials}
				side={values.side as IntaglioProps["side"]}
				size={values.size as number}
				relief={values.relief as number}
				drift={values.drift as number}
				lineWeight={values.lineWeight as number}
				pitch={values.pitch as number}
				underprint={values.underprint as number}
				colorShift={values.colorShift as boolean}
				inkA={values.inkA as string}
				inkB={values.inkB as string}
				paperColor={paper}
				paused={paused}
				reducedMotion={reducedMotion}
			>
				<div className="mt-[clamp(1.25rem,4.5cqh,2.75rem)] flex w-full max-w-80 flex-wrap gap-4 text-start" style={{ "--strip": paper } as CSSProperties}>
					<label className="min-w-0 flex-[1_1_6rem]">
						<span className={LABEL}>Serial</span>
						<input value={serial} maxLength={24} spellCheck={false} autoComplete="off" onChange={(event) => setSerial(event.target.value)} className={FIELD} />
					</label>
					<label className="w-24 flex-none">
						<span className={LABEL}>Initials</span>
						<input value={initials} maxLength={4} spellCheck={false} autoComplete="off" onChange={(event) => setInitials(event.target.value)} className={FIELD} />
					</label>
				</div>
			</Intaglio>
		</div>
	);
}
