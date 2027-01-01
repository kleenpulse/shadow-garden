"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Stream from "./stream";

const QUESTION = "Beta, what happened at the north gate last night?";
const ANSWER = `Three visitors came at **two in the morning**. They wore the coats of the city guard, but their boots were from Oriana.

- Delta heard them before the dogs did.
- Zeta followed them to the old mill and found \`seven crates\`, all empty.
- Nobody was hurt. One door needs a new hinge.

I think they came to count us, not to fight us. So I let them count **wrong**: we lit every second window and kept the kitchen loud. By noon their report will say that the garden is half asleep.

I have written it all down for the archive. Shall I leave out the part with the soup?`;

export default function StreamPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="absolute inset-0 flex justify-center px-5 pt-6 pb-16 sm:px-8 sm:pt-10">
			<div className="flex h-full w-full max-w-2xl flex-col gap-5">
				<p className="max-w-[85%] self-end rounded-2xl rounded-ee-md bg-raised px-4 py-2.5 text-[0.9375rem] text-ink md:text-base">{QUESTION}</p>
				<Stream
					text={ANSWER}
					tokensPerSecond={values.tokensPerSecond as number}
					jitter={values.jitter as number}
					chunking={values.chunking as "word" | "character"}
					coolMs={values.coolMs as number}
					blurAmount={values.blurAmount as number}
					thinkingMs={values.thinkingMs as number}
					caret={values.caret as "bar" | "block" | "none"}
					caretColor={values.caretColor as string}
					autoReplay={values.autoReplay as boolean}
					paused={paused}
					reducedMotion={reducedMotion}
					className="min-h-0 flex-1 md:text-xl"
				/>
			</div>
		</div>
	);
}
