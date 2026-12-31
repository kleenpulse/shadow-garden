import { useEffect, useRef, type CSSProperties } from "react";
import { motion, type Transition } from "motion/react";
import { cn } from "@/lib/utils";
import { PRINTED, TAPE } from "./decision-pass";
import type { ApprovalOption } from "./types";

export interface OptionRowProps {
	option: ApprovalOption;
	kind: "single" | "multi";
	name: string;
	digit: number;
	checked: boolean;
	compact: boolean;
	invalid: boolean;
	reducedMotion: boolean;
	transition: Transition;
	labelId?: string;
	other: string;
	placeholder: string;
	onToggle: () => void;
	onOther: (value: string) => void;
}

export default function OptionRow({ option, kind, name, digit, checked, compact, invalid, reducedMotion, transition, labelId, other, placeholder, onToggle, onOther }: OptionRowProps) {
	const field = useRef<HTMLInputElement>(null);
	const wasOpen = useRef(false);
	const before = useRef("");
	const isOpen = Boolean(option.freeform) && checked;

	useEffect(() => {
		if (isOpen && !wasOpen.current) {
			before.current = other;
			field.current?.focus();
		}
		wasOpen.current = isOpen;
	}, [isOpen, other]);

	useEffect(() => {
		if (invalid) field.current?.focus();
	}, [invalid]);

	const tick = checked ? 1 : 0;
	const size = compact ? "text-sm" : "text-base";
	return (
		<div
			style={{ "--mark": invalid ? "var(--danger)" : "var(--tape)" } as CSSProperties}
			className={cn("h-full rounded-xl transition-colors duration-200", checked ? "bg-[color-mix(in_oklab,var(--mark)_16%,transparent)]" : "bg-current/5 hover:bg-current/9")}
		>
			<label className={cn("relative flex cursor-pointer items-start", compact ? "gap-3 px-3 py-2" : "gap-3.5 px-4 py-3")}>
				<input type={kind === "single" ? "radio" : "checkbox"} name={name} checked={checked} onChange={onToggle} className="peer absolute inset-0 size-full cursor-pointer opacity-0" />
				<span className="pointer-events-none absolute inset-0 rounded-xl outline-offset-2 outline-(--tint) peer-focus-visible:outline-2" />
				<svg viewBox="0 0 24 24" aria-hidden="true" className={cn("shrink-0", compact ? "mt-1 size-4.5" : "mt-0.5 size-6")}>
					<rect x="2" y="2" width="20" height="20" rx={kind === "single" ? 10 : 6} className={cn("transition-[fill,fill-opacity] duration-200", checked ? "fill-(--mark)" : "fill-current/15")} />
					<motion.path
						d="M7.2 12.6 10.6 16 16.8 8.6"
						fill="none"
						stroke={invalid ? "#17141d" : "var(--on-tape)"}
						strokeWidth="2.6"
						strokeLinecap="round"
						strokeLinejoin="round"
						initial={false}
						animate={{ pathLength: tick, opacity: tick }}
						transition={reducedMotion ? { duration: 0 } : transition}
					/>
				</svg>
				<span className="min-w-0 flex-1">
					<span dir="auto" data-label={checked ? labelId : undefined} className={cn(TAPE, size, "-ms-[0.5em] align-top transition-colors duration-200", checked && !invalid && PRINTED)}>
						{option.label}
					</span>
					{option.hint ? <span className={cn("block leading-snug opacity-65", compact ? "mt-0.5 text-xs" : "mt-1 text-sm")}>{option.hint}</span> : null}
				</span>
				{digit < 10 ? (
					<span aria-hidden="true" className={cn("hidden min-w-6 shrink-0 rounded-md bg-current/8 px-1.5 py-0.5 text-center text-xs [@media(pointer:fine)]:@md:block", !compact && "mt-0.5")}>
						<span className="opacity-70">{digit}</span>
					</span>
				) : null}
			</label>
			{option.freeform ? (
				<motion.div initial={false} animate={{ gridTemplateRows: isOpen ? "1fr" : "0fr", opacity: isOpen ? 1 : 0 }} transition={reducedMotion ? { duration: 0 } : transition} className="grid">
					<div className="min-h-0 overflow-hidden">
						<div className={compact ? "px-3 pb-3 ps-10.5" : "px-4 pb-4 ps-13.5"}>
							<input
								ref={field}
								type="text"
								value={other}
								placeholder={option.placeholder ?? placeholder}
								aria-label={option.label}
								aria-invalid={invalid || undefined}
								disabled={!isOpen}
								onChange={(event) => onOther(event.target.value)}
								onKeyDown={(event) => {
									if (event.key !== "Escape") return;
									event.stopPropagation();
									onOther(before.current);
								}}
								className={cn("w-full rounded-lg bg-current/8 text-base -outline-offset-2 outline-(--mark) placeholder:text-current placeholder:opacity-70 focus-visible:outline-2 forced-colors:outline", compact ? "h-9 px-2.5 @xl:text-sm" : "h-10 px-3")}
							/>
						</div>
					</div>
				</motion.div>
			) : null}
		</div>
	);
}
