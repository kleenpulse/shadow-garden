"use client";

import type { PreviewProps } from "@/lib/registry/types";
import DiffReview, { type DiffLine, type HunkVerdict } from "./diff-review";
import { Code, PATCH } from "./diff-review-preview-patch";

const MENDED: Record<string, HunkVerdict> = { roster: "accepted" };
const colored = (line: DiffLine) => <Code line={line} />;

export default function DiffReviewPreview({ values, reducedMotion }: PreviewProps) {
	return (
		<div className="absolute inset-0 overflow-y-auto">
			<div className="mx-auto w-full max-w-5xl px-2 pt-6 pb-16 sm:px-5 sm:pt-8">
				<DiffReview
					hunks={PATCH}
					defaultVerdicts={MENDED}
					renderText={colored}
					defaultView={values.defaultView as "unified" | "split"}
					morphDuration={values.morphDuration as number}
					stiffness={values.stiffness as number}
					damping={values.damping as number}
					stagger={values.stagger as number}
					density={values.density as "comfortable" | "compact"}
					showLineNumbers={values.showLineNumbers as boolean}
					contextLines={values.contextLines as number}
					collapseDecided={values.collapseDecided as boolean}
					addColor={values.addColor as string}
					delColor={values.delColor as string}
					seamColor={values.seamColor as string}
					accentColor={values.accentColor as string}
					reducedMotion={reducedMotion}
				/>
			</div>
		</div>
	);
}
