"use client";

import type { PreviewProps } from "@/lib/registry/types";
import Ledger, { type LedgerEntry } from "./ledger";

const ENTRIES: LedgerEntry[] = [
	{ id: "1", source: "auth", severity: "ok", text: "scope granted · repo only · until revoked" },
	{ id: "2", source: "fs", severity: "info", text: "read lib/shadow/authority.ts" },
	{ id: "3", source: "fs", severity: "info", text: "read components/shadow/Atomic.tsx" },
	{ id: "4", source: "fs", severity: "info", text: "read scripts/seal.ts" },
	{ id: "5", source: "plan", severity: "info", text: "3 files in scope, 2 edits proposed" },
	{ id: "6", source: "fs", severity: "warn", text: "write lib/shadow/authority.ts · widens grant()" },
	{ id: "7", source: "net", severity: "deny", text: "egress to unknown.host blocked · not in scope" },
	{ id: "8", source: "net", severity: "deny", text: "retry blocked · same destination" },
	{ id: "9", source: "shell", severity: "warn", text: "bun run check:registry" },
	{ id: "10", source: "shell", severity: "ok", text: "71 entries · 0 violations" },
	{ id: "11", source: "plan", severity: "ok", text: "patch ready · awaiting review" },
];

export default function LedgerPreview({ values, reducedMotion, paused }: PreviewProps) {
	return (
		<div className="absolute inset-0 flex justify-center px-3 pt-6 pb-16 sm:px-8">
			<Ledger
				className="max-w-3xl"
				entries={ENTRIES}
				speed={values.speed as number}
				charsPerSecond={values.charsPerSecond as number}
				entryGap={values.entryGap as number}
				jitter={values.jitter as number}
				maxEntries={values.maxEntries as number}
				scrollback={values.scrollback as number}
				group={values.group as boolean}
				showTimestamps={values.showTimestamps as boolean}
				caret={values.caret as boolean}
				loop={values.loop as boolean}
				replay={values.replay as boolean}
				density={values.density as "comfortable" | "compact"}
				accentColor={values.accentColor as string}
				warnColor={values.warnColor as string}
				denyColor={values.denyColor as string}
				barColor={values.barColor as string}
				paused={paused}
				reducedMotion={reducedMotion}
			/>
		</div>
	);
}
