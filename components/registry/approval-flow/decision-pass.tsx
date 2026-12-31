import { useEffect, useRef } from "react";
import { animate, AnimatePresence, motion, useMotionValue, type AnimationPlaybackControls, type Transition } from "motion/react";
import { cn } from "@/lib/utils";
import Seal from "./seal";
import Stamp from "./stamp";
import { answerFor, labelId, summarise, tapesOf, type ApprovalAnswers, type ApprovalStep, type ApprovalStrings } from "./types";

export interface DecisionPassProps {
	steps: ApprovalStep[];
	answers: ApprovalAnswers;
	decided: number;
	submitted: boolean;
	isBadge: boolean;
	isOnBar: boolean;
	compact: boolean;
	spring: Transition;
	reducedMotion: boolean;
	words: ApprovalStrings;
	onEdit: (index: number) => void;
}

export const TAPE = "inline-block max-w-full origin-top-left truncate rounded-[0.2em] px-[0.5em] py-[0.12em] leading-[1.4] font-medium";
export const PRINTED = "bg-(--tape) text-(--on-tape) shadow-[0_1px_0_rgb(0_0_0/0.24),inset_0_1px_0_rgb(255_255_255/0.22)]";

const LANDING = 0.2;

export default function DecisionPass({ steps, answers, decided, submitted, isBadge, isOnBar, compact, spring, reducedMotion, words, onEdit }: DecisionPassProps) {
	const swing = useMotionValue(0);
	const layer = useMotionValue("auto");
	const before = useRef(decided);
	const run = useRef<AnimationPlaybackControls | null>(null);
	const strap = useRef<HTMLSpanElement>(null);

	useEffect(() => {
		const isMore = decided > before.current;
		before.current = decided;
		if (!isMore || reducedMotion || !strap.current?.offsetWidth) return;
		layer.set("transform");
		run.current = animate(swing, 0, { type: "spring", stiffness: 60, damping: 3.6, velocity: submitted ? -16 : -9, restDelta: 0.02, restSpeed: 0.1, delay: submitted ? 0.42 : LANDING, onComplete: () => layer.set("auto") });
	}, [decided, submitted, reducedMotion, swing, layer]);

	useEffect(() => () => {
		run.current?.stop();
		swing.jump(0);
		layer.jump("auto");
	}, [reducedMotion, isBadge, swing, layer]);

	const marks = steps.map((step, i) => (i < decided ? `${step.id}:${summarise(step, answerFor(answers, step.id), words)}` : null));

	return (
		<motion.div style={{ rotate: swing, willChange: layer }} className={cn("relative origin-top", isBadge && "@xl:pt-10")}>
			<div className="relative rounded-2xl bg-[linear-gradient(155deg,#fdfbf6,#e9e4d8)] text-[#1b1820] shadow-[0_1px_0_rgb(0_0_0/0.14),0_20px_44px_-16px_rgb(0_0_0/0.45)]">
				{isBadge ? <span aria-hidden="true" className="absolute top-3.5 left-1/2 hidden h-2.5 w-14 -translate-x-1/2 rounded-full bg-[#15131a] @xl:block" /> : null}
				<div className={cn("grid grid-cols-[minmax(0,1fr)_auto] gap-x-4", isBadge ? "gap-y-3 p-4 @xl:gap-y-4 @xl:p-5 @xl:pt-10 @3xl:gap-y-5 @3xl:p-6 @3xl:pt-10" : "gap-y-3 p-4 @xl:gap-x-8 @xl:px-6 @xl:py-5")}>
					<p className={cn("self-center text-xl leading-none font-bold tracking-tight text-balance", isBadge ? "@xl:self-end @3xl:text-[1.7rem]" : "@xl:text-2xl")}>{words.pass}</p>
					<div className={cn("relative -my-1 size-14 text-(--tape)", isBadge ? "@xl:my-0 @xl:size-20 @3xl:size-28" : "@xl:row-span-2 @xl:my-0 @xl:size-32")}>
						<Seal marks={marks} isStill={reducedMotion} className="size-full" />
						<AnimatePresence>
							{submitted ? <Stamp key="stamp" text={words.stamp} isBadge={isBadge} isStill={reducedMotion} /> : null}
						</AnimatePresence>
					</div>
					<ol className={cn("grid grid-cols-[repeat(auto-fit,minmax(min(100%,5.5rem),1fr))] gap-3", isBadge ? "col-span-2 @xl:grid-cols-1 @3xl:gap-4" : "col-span-2 @xl:col-span-1 @xl:gap-5")}>
						{steps.map((step, i) => {
							const answer = answerFor(answers, step.id);
							const isDecided = i < decided;
							const isNow = !submitted && i === decided;
							const tapes = isDecided ? tapesOf(step, answer) : [];
							return (
								<li key={step.id} className="group relative min-w-0">
									<p className="flex justify-between gap-2 text-xs @3xl:text-sm">
										<span dir="auto" className="truncate opacity-65">{step.title}</span>
										{isDecided ? <span aria-hidden="true" className="hidden opacity-0 transition-opacity group-focus-within:opacity-65 group-hover:opacity-65 @xl:inline [@media(hover:none)]:opacity-65">{words.change}</span> : null}
									</p>
									<div
										className={cn(
											"mt-1 flex flex-wrap content-start gap-1 rounded-md p-1 text-xs transition-colors duration-300 @xl:text-sm",
											!compact && "@3xl:text-base",
											step.kind === "multi" ? "min-h-[calc(3.28em+0.75rem)]" : "min-h-[calc(1.64em+0.5rem)]",
											isNow ? "bg-[color-mix(in_oklab,var(--tape)_20%,transparent)]" : "bg-[#1b1820]/7",
										)}
									>
										{tapes.map((tape) =>
											tape.isTyped ? (
												<motion.span key={tape.id} dir="auto" initial={reducedMotion ? false : { opacity: 0, scale: 0.7 }} animate={{ opacity: 1, scale: 1 }} transition={spring} className={cn(TAPE, PRINTED)}>
													{tape.text}
												</motion.span>
											) : (
												<span key={tape.id} dir="auto" data-label={labelId(step.id, tape.id)} className={cn(TAPE, PRINTED)}>
													{tape.text}
												</span>
											),
										)}
										{isDecided && tapes.length === 0 ? <span className="px-[0.5em] py-[0.12em] leading-[1.4] opacity-60">{words.skipped}</span> : null}
									</div>
									{isDecided ? (
										<button
											type="button"
											onClick={() => onEdit(i)}
											aria-label={words.edit(step.title, summarise(step, answer, words))}
											className="absolute -inset-1.5 cursor-pointer rounded-lg outline-(--tape) transition-colors hover:bg-[#1b1820]/6 focus-visible:outline-2"
										/>
									) : null}
								</li>
							);
						})}
					</ol>
				</div>
			</div>
			{isBadge ? (
				<span
					ref={strap}
					aria-hidden="true"
					className={cn(
						"absolute left-1/2 hidden w-7 -translate-x-1/2 rounded-xs bg-(--tape) bg-[repeating-linear-gradient(0deg,rgb(255_255_255/0.13)_0_1px,transparent_1px_3px),linear-gradient(90deg,rgb(0_0_0/0.22),transparent_18%_82%,rgb(0_0_0/0.22))] @xl:block",
						isOnBar ? "-top-2 h-17" : "top-0 h-15 [mask-image:linear-gradient(transparent,#000_65%)]",
					)}
				/>
			) : null}
		</motion.div>
	);
}
