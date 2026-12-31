import { useEffect, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { animate, motion, useIsPresent, useMotionValue, type Transition } from "motion/react";
import { cn } from "@/lib/utils";
import OptionRow from "./option-row";
import { freeformActive, freeformOption, labelId, type ApprovalAnswer, type ApprovalStep, type ApprovalStrings } from "./types";

export interface StepPanelProps {
	ref?: Ref<HTMLElement>;
	step: ApprovalStep;
	answer: ApprovalAnswer;
	index: number;
	total: number;
	slide: number;
	error: string | null;
	rejected: number;
	passes: boolean;
	last: boolean;
	isArrival: boolean;
	compact: boolean;
	isWide: boolean;
	shakeIntensity: number;
	shakeCycles: number;
	revealStagger: number;
	morphDuration: number;
	spring: Transition;
	reducedMotion: boolean;
	uid: string;
	words: ApprovalStrings;
	onChoose: (optionId: string, isFinal: boolean) => void;
	onOther: (value: string) => void;
	onNext: () => void;
	onBack: () => void;
}

export const SLIDE = 44;
const LAST_DELAY = 7;
export const EASE = [0.22, 1, 0.36, 1] as const;

export const BUTTON = "rounded-full font-medium outline-offset-2 outline-(--tint) transition-[background-color,opacity,scale] duration-150 active:scale-97 focus-visible:outline-2 motion-reduce:transition-none forced-colors:outline forced-colors:not-focus-visible:outline-offset-0";
export const sizeOf = (compact: boolean) => (compact ? "h-9 px-4 text-sm" : "h-11 px-6 text-base");

function swings(intensity: number, cycles: number) {
	const out = [0];
	for (let i = 0; i < cycles; i++) {
		const left = intensity * (1 - i / (cycles + 1));
		out.push(-left, left);
	}
	return [...out, 0];
}

export default function StepPanel({
	ref,
	step,
	answer,
	index,
	total,
	slide,
	error,
	rejected,
	passes,
	last,
	isArrival,
	compact,
	isWide,
	shakeIntensity,
	shakeCycles,
	revealStagger,
	morphDuration,
	spring,
	reducedMotion,
	uid,
	words,
	onChoose,
	onOther,
	onNext,
	onBack,
}: StepPanelProps) {
	const heading = useRef<HTMLHeadingElement>(null);
	const seen = useRef(rejected);
	const isByArrow = useRef(false);
	const shake = useMotionValue(0);
	const isPresent = useIsPresent();

	const [takesFocus] = useState(isArrival);
	useEffect(() => {
		if (takesFocus) heading.current?.focus({ preventScroll: true });
	}, [takesFocus]);

	useEffect(() => {
		if (rejected === seen.current) return;
		seen.current = rejected;
		if (reducedMotion || shakeIntensity <= 0 || shakeCycles <= 0) return;
		const run = animate(shake, swings(shakeIntensity, shakeCycles), { duration: 0.09 * shakeCycles + 0.12, ease: "easeInOut" });
		return () => run.stop();
	}, [rejected, reducedMotion, shakeIntensity, shakeCycles, shake]);

	const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
		const target = event.target as HTMLElement;
		isByArrow.current = event.key.startsWith("Arrow");
		if (event.altKey || event.ctrlKey || event.metaKey || event.nativeEvent.isComposing || target.closest("button")) return;
		if (event.key === "Enter") {
			event.preventDefault();
			if (!event.repeat) onNext();
			return;
		}
		if (target instanceof HTMLInputElement && target.type === "text") return;
		const option = step.options[Number(event.key) - 1];
		if (!option) return;
		event.preventDefault();
		if (event.repeat) return;
		if (step.kind === "multi" || !answer.optionIds.includes(option.id)) onChoose(option.id, true);
	};

	const titleId = `${uid}-title-${index}`;
	const errorId = `${uid}-error-${index}`;
	const isBlank = freeformActive(step, answer) && !(answer.other ?? "").trim();
	const wrongId = error && isBlank ? freeformOption(step)?.id : undefined;
	const seconds = morphDuration / 1000;

	return (
		<motion.section
			ref={ref}
			initial={reducedMotion ? false : { x: SLIDE * slide }}
			animate={{ x: 0 }}
			exit={{ opacity: 0, transition: { duration: reducedMotion ? 0 : seconds * 0.24 } }}
			transition={reducedMotion ? { duration: 0 } : { duration: seconds, ease: EASE }}
			aria-labelledby={titleId}
			inert={!isPresent}
			data-step-id={step.id}
			onKeyDown={onKeyDown}
			onKeyUp={() => {
				isByArrow.current = false;
			}}
			className={cn("flex min-w-0 flex-col", compact ? "gap-3" : "gap-5")}
		>
			<motion.header
				initial={reducedMotion ? false : { opacity: 0 }}
				animate={{ opacity: 1 }}
				transition={reducedMotion ? { duration: 0 } : { duration: seconds * 0.4, delay: seconds * 0.16 }}
				className={cn("flex flex-col", compact ? "gap-1" : "gap-1.5")}
			>
				<p className="flex gap-3 text-sm">
					{step.prompt ? <span className="font-medium">{step.title}</span> : null}
					<span className="opacity-60">{words.step(index + 1, total)}</span>
				</p>
				<h3 id={titleId} ref={heading} tabIndex={-1} className={cn("leading-tight font-semibold tracking-tight text-balance outline-none", compact ? "text-lg" : "text-2xl @3xl:text-3xl")}>
					{step.prompt ?? step.title}
				</h3>
			</motion.header>

			<motion.div style={{ x: shake }}>
				<div role={step.kind === "single" ? "radiogroup" : "group"} aria-labelledby={titleId} aria-describedby={error ? errorId : undefined} className={cn("grid", compact ? "gap-1.5" : "gap-2", isWide && "@2xl:grid-cols-2")}>
					{step.options.map((option, i) => (
						<motion.div
							key={option.id}
							initial={reducedMotion ? false : { opacity: 0, x: SLIDE * 0.4 * Math.sign(slide) }}
							animate={{ opacity: 1, x: 0 }}
							transition={reducedMotion ? { duration: 0 } : { duration: seconds * 0.5, delay: seconds * 0.12 + (Math.min(i, LAST_DELAY) * revealStagger) / 1000, ease: EASE }}
						>
							<OptionRow
								option={option}
								kind={step.kind}
								name={`${uid}-${step.id}`}
								digit={i + 1}
								checked={answer.optionIds.includes(option.id)}
								compact={compact}
								invalid={wrongId === option.id}
								reducedMotion={reducedMotion}
								transition={spring}
								labelId={option.freeform ? undefined : labelId(step.id, option.id)}
								other={answer.other ?? ""}
								placeholder={words.other}
								onToggle={() => onChoose(option.id, !isByArrow.current)}
								onOther={onOther}
							/>
						</motion.div>
					))}
				</div>
				<p id={errorId} role="alert" className={cn("flex min-h-5 items-center gap-2 text-sm font-medium", compact ? "mt-2 -mb-1" : "mt-3 -mb-1")}>
					{error ? (
						<>
							<svg viewBox="0 0 16 16" aria-hidden="true" className="size-4 shrink-0">
								<circle cx="8" cy="8" r="8" fill="var(--danger)" />
								<path d="M8 4v5M8 11.6v.1" stroke="#17141d" strokeWidth="2" strokeLinecap="round" />
							</svg>
							{error}
						</>
					) : null}
				</p>
			</motion.div>

			<div className="flex items-center justify-between gap-3">
				<button type="button" onClick={onBack} disabled={index === 0} className={cn(BUTTON, sizeOf(compact), "bg-current/8 hover:bg-current/12 disabled:invisible")}>
					{words.back}
				</button>
				<button type="button" onClick={onNext} aria-disabled={!passes} className={cn(BUTTON, sizeOf(compact), passes ? "bg-(--tape) text-(--on-tape) hover:opacity-90" : "bg-current/8 text-current/60")}>
					{last ? words.approve : words.next}
				</button>
			</div>
		</motion.section>
	);
}
