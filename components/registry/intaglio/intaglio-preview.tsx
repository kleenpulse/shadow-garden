"use client";

import { useState } from "react";
import type { PreviewProps } from "@/lib/registry/types";
import Intaglio, { type IntaglioProps } from "./intaglio";

const SERIF = 'font-[Georgia,"Times_New_Roman",serif]';
const LABEL = "mb-1 block text-xs font-medium opacity-75";
const FIELD = `h-11 w-full min-w-0 border-b border-current/60 bg-(--strip) px-3 text-xl tracking-[0.04em] text-current hover:border-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current forced-colors:focus-visible:-outline-offset-4 ${SERIF}`;
const COLUMN = "flex h-full flex-col justify-center gap-[clamp(0.875rem,4.5cqh,2.25rem)] py-[clamp(0.75rem,3cqh,2rem)]";
const BESIDE = "text-[clamp(1.875rem,min(12.5cqi,15cqh),4.5rem)]/[1.06] [@container_stage_(max-width:36rem)_and_(max-height:30rem)]:text-3xl/[1.06]";
const STAGES = {
	start: { words: `${COLUMN} ps-[clamp(1rem,5cqi,3rem)] pe-[clamp(1.25rem,9cqi,5rem)]`, title: BESIDE },
	end: { words: `${COLUMN} ps-[clamp(1.25rem,9cqi,5rem)] pe-[clamp(1rem,5cqi,3rem)]`, title: BESIDE },
	below: { words: `${COLUMN} items-center px-5 text-center`, title: "text-[clamp(1.875rem,min(9cqi,9cqh),4.5rem)]/[1.06]" },
};

export default function IntaglioPreview({ values, reducedMotion, paused }: PreviewProps) {
	const [serial, setSerial] = useState("0002");
	const [initials, setInitials] = useState("VII");
	const side = values.side as NonNullable<IntaglioProps["side"]>;
	const paper = values.paperColor as string;
	const stage = side === "center" ? null : STAGES[side];

	const fields = (
		<div className="flex w-full max-w-80 flex-wrap gap-4 text-start" style={{ "--strip": paper } as React.CSSProperties}>
			<label className="min-w-0 flex-[1_1_6rem]">
				<span className={LABEL}>Serial</span>
				<input value={serial} maxLength={24} spellCheck={false} autoComplete="off" onChange={(event) => setSerial(event.target.value)} className={FIELD} />
			</label>
			<label className="w-24 flex-none">
				<span className={LABEL}>Initials</span>
				<input value={initials} maxLength={4} spellCheck={false} autoComplete="off" onChange={(event) => setInitials(event.target.value)} className={FIELD} />
			</label>
		</div>
	);

	return (
		<div className="relative h-full min-h-80 w-full selection:bg-current/20 selection:text-current [container:stage/size]">
			<Intaglio
				className="absolute inset-0 on-card:pb-16"
				serial={serial}
				mark={initials}
				side={side}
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
				{stage ? (
					<div data-page-only className="h-full [container-type:inline-size]">
						<div className={stage.words}>
							<div>
								<h2 className={`${SERIF} font-normal tracking-[-0.01em] text-balance ${stage.title}`}>Issued to the seventh seat</h2>
								<p className="mt-[clamp(0.625rem,2.4cqh,1.25rem)] max-w-[34ch] text-[clamp(1rem,3.4cqi,1.25rem)] leading-normal text-pretty opacity-85 in-[.text-center]:mx-auto [@container_stage_(max-height:19rem)]:hidden [@container_stage_(max-width:36rem)_and_(max-height:40rem)]:hidden">
									Every member of the council holds a note with its own engraving, cut from the serial.
								</p>
							</div>
							{fields}
						</div>
					</div>
				) : (
					<div data-page-only className="absolute start-0 bottom-0 w-72 max-w-full p-5">
						{fields}
					</div>
				)}
			</Intaglio>
		</div>
	);
}
