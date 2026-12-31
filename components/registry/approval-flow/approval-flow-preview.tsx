"use client";

import type { PreviewProps } from "@/lib/registry/types";
import ApprovalFlow from "./approval-flow";
import type { ApprovalStep } from "./types";

const STEPS: ApprovalStep[] = [
	{
		id: "scope",
		kind: "single",
		title: "Scope",
		prompt: "How far may the agent reach?",
		options: [
			{ id: "repo", label: "This repo", hint: "Only the files that Git tracks." },
			{ id: "submodules", label: "Repo and submodules", hint: "Follows every pinned version." },
			{ id: "workspace", label: "Whole workspace", hint: "The folders beside it, too." },
			{ id: "scope-other", label: "Other…", freeform: true, placeholder: "Only packages/core" },
		],
	},
	{
		id: "tools",
		kind: "multi",
		title: "Tools",
		prompt: "What may it do without asking you again?",
		options: [
			{ id: "read", label: "Read files" },
			{ id: "write", label: "Write files", hint: "Creates, changes and deletes them." },
			{ id: "shell", label: "Run commands", hint: "Outside of any sandbox." },
			{ id: "tools-other", label: "Other…", freeform: true, placeholder: "Reach the package registry" },
		],
	},
	{
		id: "window",
		kind: "single",
		title: "Valid for",
		prompt: "How long does the approval last?",
		options: [
			{ id: "session", label: "This session" },
			{ id: "day", label: "24 hours" },
			{ id: "revoked", label: "Until I revoke it", hint: "Survives a restart." },
		],
	},
];

export default function ApprovalFlowPreview({ values, reducedMotion }: PreviewProps) {
	return (
		<div className="flex h-full w-full overflow-y-auto p-5 pb-12 text-ink sm:p-8 sm:pb-12 on-card:p-5">
			<div className="m-auto w-full max-w-4xl">
				<ApprovalFlow
					steps={STEPS}
					layout={values.layout as "rail" | "inline"}
					morphDuration={values.morphDuration as number}
					stiffness={values.stiffness as number}
					damping={values.damping as number}
					density={values.density as "comfortable" | "compact"}
					revealStagger={values.revealStagger as number}
					shakeIntensity={values.shakeIntensity as number}
					shakeCycles={values.shakeCycles as number}
					showProgress={values.showProgress as boolean}
					autoAdvance={values.autoAdvance as boolean}
					accentColor={values.accentColor as string}
					dangerColor={values.dangerColor as string}
					reducedMotion={reducedMotion}
				/>
			</div>
		</div>
	);
}
