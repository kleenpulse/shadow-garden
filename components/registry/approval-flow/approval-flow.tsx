"use client";

import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { animate, AnimatePresence, motion, type Transition } from "motion/react";
import { cn } from "@/lib/utils";
import DecisionPass from "./decision-pass";
import StepPanel, { BUTTON, EASE, sizeOf, SLIDE } from "./step-panel";
import { useApprovalFlow } from "./use-approval-flow";
import { EMPTY_ANSWER, answerFor, freeformOption, printColors, summarise, WORDS, type ApprovalAnswers, type ApprovalStep, type ApprovalStrings } from "./types";

export type { ApprovalAnswer, ApprovalAnswers, ApprovalOption, ApprovalStep, ApprovalStrings } from "./types";

export interface ApprovalFlowProps {
	steps?: ApprovalStep[];
	onSubmit?: (answers: ApprovalAnswers) => void;
	layout?: "rail" | "inline";
	morphDuration?: number;
	stiffness?: number;
	damping?: number;
	density?: "comfortable" | "compact";
	revealStagger?: number;
	shakeIntensity?: number;
	shakeCycles?: number;
	showProgress?: boolean;
	autoAdvance?: boolean;
	accentColor?: string;
	dangerColor?: string;
	strings?: Partial<ApprovalStrings>;
	reducedMotion?: boolean;
	className?: string;
}

const RECEIPT = "receipt/";
const OPEN_SIDES = "inset(-100vh -100vw 0 -100vw)";
const NO_STEPS: ApprovalStep[] = [];

interface Place {
	el: HTMLElement;
	box: DOMRect;
	isOnPass: boolean;
}

function placesOf(root: HTMLElement | null) {
	const out = new Map<string, Place>();
	for (const el of root?.querySelectorAll<HTMLElement>("[data-label]") ?? []) {
		if (!el.closest("[inert]")) out.set(el.dataset.label ?? "", { el, box: el.getBoundingClientRect(), isOnPass: !el.closest("[data-step-id]") });
	}
	return out;
}

export default function ApprovalFlow({
	steps = NO_STEPS,
	onSubmit,
	layout = "rail",
	morphDuration = 420,
	stiffness = 380,
	damping = 34,
	density = "comfortable",
	revealStagger = 45,
	shakeIntensity = 6,
	shakeCycles = 3,
	showProgress = true,
	autoAdvance = false,
	accentColor = "#a855f7",
	dangerColor = "#f87171",
	strings,
	reducedMotion = false,
	className,
}: ApprovalFlowProps) {
	const uid = useId();
	const words = useMemo(() => ({ ...WORDS, ...strings }), [strings]);
	const spring = useMemo<Transition>(() => (reducedMotion ? { duration: 0 } : { type: "spring", stiffness, damping }), [reducedMotion, stiffness, damping]);
	const flow = useApprovalFlow(steps, words);
	const { index, step, answers, submitted, direction } = flow;
	const [turn, setTurn] = useState(0);
	const root = useRef<HTMLDivElement>(null);
	const box = useRef<HTMLDivElement>(null);
	const receipt = useRef<HTMLHeadingElement>(null);
	const from = useRef<number | null>(null);
	const places = useRef<Map<string, Place> | null>(null);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const panel = submitted ? RECEIPT : step?.id;

	const go = (run: () => void) => {
		clearTimeout(timer.current);
		from.current = box.current?.offsetHeight ?? null;
		places.current = placesOf(root.current);
		setTurn(box.current && getComputedStyle(box.current).direction === "rtl" ? -1 : 1);
		run();
	};

	const latest = useRef({ next: () => {}, onSubmit, answers });
	useLayoutEffect(() => {
		latest.current = { next: () => go(flow.next), onSubmit, answers };
	});

	useEffect(() => () => clearTimeout(timer.current), []);

	useEffect(() => {
		if (!submitted) return;
		receipt.current?.focus({ preventScroll: true });
		latest.current.onSubmit?.(latest.current.answers);
	}, [submitted]);

	useLayoutEffect(() => {
		const el = box.current;
		const start = from.current;
		from.current = null;
		if (!el || start === null || reducedMotion) return;
		const live = Array.from(el.querySelectorAll<HTMLElement>("[data-step-id]")).find((node) => node.dataset.stepId === panel);
		const end = live?.offsetHeight ?? start;
		if (end === start) return;
		el.style.height = `${start}px`;
		if (end > start) el.style.clipPath = OPEN_SIDES;
		const release = () => {
			el.style.height = "";
			el.style.clipPath = "";
		};
		const run = animate(start, end, {
			...spring,
			onUpdate: (now) => {
				el.style.height = `${now}px`;
			},
			onComplete: release,
		});
		return () => {
			run.stop();
			release();
		};
	}, [panel, spring, reducedMotion]);

	useLayoutEffect(() => {
		const before = places.current;
		const el = root.current;
		if (!before || !el || reducedMotion) return;
		const zoom = el.getBoundingClientRect().width / el.offsetWidth || 1;
		for (const [id, now] of placesOf(el)) {
			const last = before.get(id);
			now.el.style.visibility = "";
			if (!last || last.isOnPass === now.isOnPass) continue;
			if (last.el !== now.el) last.el.style.visibility = "hidden";
			const start = `translate(${(last.box.left - now.box.left) / zoom}px, ${(last.box.top - now.box.top) / zoom}px) scale(${last.box.height / now.box.height})`;
			now.el.style.transform = start;
			animate(now.el, { transform: [start, "translate(0px, 0px) scale(1)"] }, spring);
		}
	}, [panel, spring, reducedMotion]);

	useLayoutEffect(() => {
		from.current = null;
		places.current = null;
	});

	if (!step) return null;

	const choose = (optionId: string, isFinal: boolean) => {
		flow.toggleOption(optionId);
		clearTimeout(timer.current);
		if (!autoAdvance || !isFinal || reducedMotion || flow.last || step.kind !== "single" || freeformOption(step)?.id === optionId) return;
		timer.current = setTimeout(() => latest.current.next(), Math.max(180, morphDuration * 0.6));
	};

	const compact = density === "compact";
	const isRail = layout === "rail";
	const decided = submitted ? steps.length : index;
	const { tape, ink } = printColors(accentColor);
	const slide = direction * (turn || 1);
	const pass = (
		<div className={cn("relative min-w-0", direction > 0 && "z-1", isRail && "@xl:self-start")}>
			<DecisionPass
				steps={steps}
				answers={answers}
				decided={decided}
				submitted={submitted}
				isBadge={isRail}
				isOnBar={showProgress}
				compact={compact}
				spring={spring}
				reducedMotion={reducedMotion}
				words={words}
				onEdit={(to) => go(() => flow.edit(to))}
			/>
		</div>
	);

	return (
		<div
			ref={root}
			style={{ "--tint": accentColor, "--tape": tape, "--on-tape": ink, "--stamp": `color-mix(in oklab, ${tape} 82%, black)`, "--danger": dangerColor } as CSSProperties}
			className={cn("@container w-full", className)}
		>
			{showProgress ? (
				<div role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={decided} aria-label={words.progress} className={cn("flex gap-1.5", compact ? "mb-4" : "mb-6", isRail && "@xl:mb-0")}>
					{steps.map((each, i) => (
						<span key={each.id} className="h-1.5 flex-1 rounded-full bg-current/12">
							<motion.span initial={false} animate={{ width: i < decided ? "100%" : "0%" }} transition={spring} className="block h-full max-w-full rounded-full bg-(--tint)" />
						</span>
					))}
				</div>
			) : null}
			<div className={cn("grid gap-6", compact ? "@3xl:gap-x-10" : "@3xl:gap-x-14", isRail && "@xl:grid-cols-[minmax(0,1fr)_15rem] @xl:items-center @3xl:grid-cols-[minmax(0,1fr)_20rem]")}>
				{isRail ? null : pass}
				<div className={cn("relative min-w-0", direction < 0 && "z-1", isRail && "@xl:py-6")}>
					<div ref={box} className="relative">
						<AnimatePresence mode="popLayout" initial={false}>
							{submitted ? (
								<motion.div
									key={RECEIPT}
									data-step-id={RECEIPT}
									data-step-live="true"
									initial={reducedMotion ? false : { opacity: 0, x: SLIDE * slide }}
									animate={{ opacity: 1, x: 0 }}
									exit={{ opacity: 0, transition: { duration: reducedMotion ? 0 : (morphDuration / 1000) * 0.24 } }}
									transition={reducedMotion ? { duration: 0 } : { duration: morphDuration / 1000, ease: EASE }}
									className={cn("flex flex-col items-start", compact ? "gap-3" : "gap-4")}
								>
									<h3 ref={receipt} tabIndex={-1} className={cn("leading-tight font-semibold tracking-tight text-balance outline-none", compact ? "text-2xl" : "text-3xl @3xl:text-4xl")}>
										{words.granted}
									</h3>
									<p className={cn("text-pretty opacity-75", compact ? "text-sm" : "text-base")}>{words.recorded(steps.filter((each) => answerFor(answers, each.id).optionIds.length > 0).length)}</p>
									<ul className="sr-only">
										{steps.map((each) => (
											<li key={each.id}>{`${each.title}: ${summarise(each, answerFor(answers, each.id), words)}`}</li>
										))}
									</ul>
									<button type="button" onClick={() => go(() => flow.edit(0))} className={cn(BUTTON, sizeOf(compact), "bg-current/8 hover:bg-current/12")}>
										{words.revise}
									</button>
								</motion.div>
							) : (
								<StepPanel
									key={step.id}
									step={step}
									answer={flow.answer ?? EMPTY_ANSWER}
									index={index}
									total={steps.length}
									slide={slide}
									error={flow.error}
									rejected={flow.rejected}
									passes={flow.passes}
									last={flow.last}
									isArrival={turn !== 0}
									compact={compact}
									isWide={!isRail}
									shakeIntensity={shakeIntensity}
									shakeCycles={shakeCycles}
									revealStagger={revealStagger}
									morphDuration={morphDuration}
									spring={spring}
									reducedMotion={reducedMotion}
									uid={uid}
									words={words}
									onChoose={choose}
									onOther={flow.setOther}
									onNext={() => go(flow.next)}
									onBack={() => go(flow.back)}
								/>
							)}
						</AnimatePresence>
					</div>
				</div>
				{isRail ? pass : null}
			</div>
		</div>
	);
}
