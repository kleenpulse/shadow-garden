"use client";

import { RotateCcw, Square } from "lucide-react";
import { type CSSProperties, type KeyboardEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cool, fade, glide, hold, leave, mend, newPage, type Page, put, shine, slideUp, wipe } from "./stream-ink";
import { newPen, write } from "./stream-pen";
import { endsSentence, newScript, read, sentences } from "./stream-words";

export type StreamChunking = "word" | "character";
export type StreamCaret = "bar" | "block" | "none";

export interface StreamStrings {
	label: string;
	stop: string;
	again: string;
	thinking: string;
	writing: string;
	done: string;
	stopped: string;
}

export interface StreamProps {
	text?: string;
	isLive?: boolean;
	tokensPerSecond?: number;
	jitter?: number;
	chunking?: StreamChunking;
	coolMs?: number;
	blurAmount?: number;
	thinkingMs?: number;
	caret?: StreamCaret;
	caretColor?: string;
	autoReplay?: boolean;
	onStop?: () => void;
	onRegenerate?: () => void;
	onDone?: () => void;
	strings?: Partial<StreamStrings>;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

type Phase = "thinking" | "writing" | "done" | "stopped";

const WORDS: StreamStrings = { label: "Answer", stop: "Stop", again: "Write it again", thinking: "Thinking", writing: "Writing", done: "Done", stopped: "Stopped" };
const REST = 2.8;
const LEAVE = 0.4;
const limit = (value: number, low: number, high: number, usual: number) => Math.min(high, Math.max(low, Number.isFinite(value) ? value : usual));
const NEAR = 48;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export default function Stream({
	text = "",
	isLive = false,
	tokensPerSecond = 18,
	jitter = 0.35,
	chunking = "word",
	coolMs = 1500,
	blurAmount = 4,
	thinkingMs = 1200,
	caret = "bar",
	caretColor = "#a78bfa",
	autoReplay = true,
	onStop,
	onRegenerate,
	onDone,
	strings,
	paused = false,
	reducedMotion = false,
	className,
}: StreamProps) {
	const root = useRef<HTMLDivElement>(null);
	const scroller = useRef<HTMLDivElement>(null);
	const sheet = useRef<HTMLDivElement>(null);
	const nib = useRef<HTMLSpanElement>(null);
	const light = useRef<HTMLDivElement>(null);
	const page = useRef<Page | null>(null);
	const script = useRef(newScript());
	const pen = useRef(newPen());
	const clock = useRef({ thinking: 0, resting: 0 });
	const isPinned = useRef(true);
	const [phase, setPhase] = useState<Phase>("thinking");
	const [spoken, setSpoken] = useState<string[]>([]);
	const words = useMemo(() => ({ ...WORDS, ...strings }), [strings]);
	const pace = { tokensPerSecond: limit(tokensPerSecond, 0.2, 2000, 18), jitter: limit(jitter, 0, 1, 0.35), coolMs: limit(coolMs, 0, 60000, 1500), blurAmount: limit(blurAmount, 0, 60, 4), thinkingMs: limit(thinkingMs, 0, 600000, 1200) };
	const isHalted = paused || reducedMotion;
	const isIdle = !isLive && !text.trim();
	const live = useRef({ ...pace, phase, isLive, isIdle, autoReplay, isHalted, onDone });
	useBeforePaint(() => {
		Object.assign(live.current, { ...pace, isLive, isIdle, autoReplay, isHalted, onDone });
	});

	const move = (next: Phase) => {
		if (live.current.phase === next) return;
		live.current.phase = next;
		setPhase(next);
	};

	const glow = (isStill: boolean) => {
		if (page.current && light.current && scroller.current) shine(page.current, light.current, scroller.current, isStill || live.current.isHalted);
	};

	const follow = (isStill: boolean) => {
		const [box, paper] = [scroller.current, page.current];
		if (!box || !paper) return;
		const [was, high] = [box.scrollTop, box.clientHeight];
		if (isPinned.current) box.scrollTop = paper.sheet.offsetTop + paper.sheet.offsetHeight - high;
		const now = box.scrollTop;
		glow(isStill);
		if (now - was >= 0.5 && !isStill) slideUp(paper, now - was, high);
		fade(box, now);
	};

	const say = () => {
		const said = sentences(script.current.words.slice(0, pen.current.at), live.current.phase !== "writing");
		setSpoken((was) => (was.join("") === said.join("") ? was : said));
	};

	const start = () => {
		if (page.current) wipe(page.current);
		pen.current = newPen();
		clock.current = { thinking: 0, resting: 0 };
		isPinned.current = true;
		setSpoken([]);
		move("thinking");
	};

	const onFrame = ({ dt }: { dt: number }) => {
		const [now, paper, time] = [live.current, page.current, clock.current];
		const { words: all, blocks, ready } = script.current;
		if (!paper || now.isHalted || now.isIdle) return false;
		if (now.phase === "thinking") {
			time.thinking += dt;
			if (now.isLive ? ready === 0 : time.thinking * 1000 < now.thinkingMs) return now.isLive ? false : undefined;
			move("writing");
		}
		const isWriting = now.phase === "writing";
		const from = pen.current.at;
		const count = isWriting ? write(pen.current, ready, now, dt) : 0;
		if (count > 0) put(paper, all.slice(from, from + count), blocks, { coolMs: now.coolMs, blur: now.blurAmount, isStill: false });
		const isCold = cool(paper, dt, now.coolMs, count > 0);
		if (count > 0) {
			follow(false);
			if (endsSentence(all, from, pen.current.at)) say();
		}
		const isThere = !light.current || glide(paper, light.current, dt);
		const isAtRest = isCold && isThere;
		if (isWriting) {
			if (pen.current.at < all.length || now.isLive) return isAtRest && pen.current.at >= ready ? false : undefined;
			move("done");
			time.resting = 0;
			say();
			now.onDone?.();
			return;
		}
		if (now.phase !== "done" || !now.autoReplay) return isAtRest ? false : undefined;
		time.resting += dt;
		leave(paper, (time.resting - REST) / LEAVE);
		if (time.resting > REST + LEAVE) start();
	};

	const loop = useAnimationLoop({ target: root, resizesWith: light, halted: isHalted, haltOffscreen: autoReplay, onResize: () => follow(true), onFrame: (info) => onFrame(info) });

	const layDown = () => {
		if (!page.current) return;
		const { words: all, blocks, ready } = script.current;
		const was = live.current.phase;
		const from = pen.current.at;
		const to = was === "stopped" ? from : Math.max(from, ready);
		put(page.current, all.slice(from, to), blocks, { coolMs: 0, blur: 0, isStill: true });
		if (was === "stopped") return;
		pen.current.at = to;
		move(!isLive && !isIdle ? "done" : to === 0 ? "thinking" : "writing");
		follow(true);
		say();
		if (was !== "done" && live.current.phase === "done") live.current.onDone?.();
	};

	const again = () => {
		start();
		if (reducedMotion) layDown();
		else loop.start();
	};

	const seen = useRef({ text, chunking, isLive });
	useBeforePaint(() => {
		if (!sheet.current || !nib.current) return;
		page.current ??= newPage(sheet.current, nib.current);
		const was = seen.current;
		const [old, now] = [was.text.trim(), text.trim()];
		const whole = old === now && text.length < was.text.length ? was.text : text;
		seen.current = { text: whole, chunking, isLive };
		if (was.chunking !== chunking || !whole.startsWith(was.text)) {
			const isSame = was.chunking === chunking && old !== "" && now !== "" && (old.startsWith(now) || now.startsWith(old));
			script.current = newScript();
			if (!isSame) start();
		}
		const isLoose = !was.isLive || pen.current.at > script.current.ready;
		read(script.current, whole, isLive, chunking === "character");
		const { words: all, blocks } = script.current;
		if (isLive) clock.current.thinking = Number.POSITIVE_INFINITY;
		const isHeld = live.current.phase === "stopped" && (was.isLive || !isLive);
		if (!isHeld || now.length < old.length) {
			if (isLoose) pen.current.at = Math.min(pen.current.at, all.length);
			if (!isHeld && (isLive || pen.current.at < all.length)) move(pen.current.at === 0 ? "thinking" : "writing");
			if (isLoose && mend(page.current, all.slice(0, pen.current.at), blocks)) {
				follow(true);
				say();
			}
		}
		if (reducedMotion || !autoReplay || live.current.phase !== "done") leave(page.current, 0);
		if (reducedMotion) layDown();
		else if (!paused) loop.start();
	}, [text, chunking, isLive, reducedMotion, paused, autoReplay, loop]);

	useEffect(() => {
		if (page.current) hold(page.current, paused);
	}, [paused]);

	useBeforePaint(() => {
		glow(phase === "thinking");
		loop.start();
	}, [phase, caret]);

	const onScroll = () => {
		const box = scroller.current;
		if (!box) return;
		isPinned.current = (sheet.current?.offsetHeight ?? 0) - box.scrollTop - box.clientHeight < NEAR;
		fade(box, box.scrollTop);
		glow(!isPinned.current);
	};

	const isBusy = phase === "thinking" || phase === "writing";
	const onKeyDown = (event: KeyboardEvent) => {
		if (event.repeat && event.key === "Enter") event.preventDefault();
	};
	const press = () => {
		if (isBusy) {
			move("stopped");
			say();
			loop.start();
			onStop?.();
			return;
		}
		if (!onRegenerate || pen.current.at === 0) again();
		onRegenerate?.();
	};

	return (
		<div
			ref={root}
			style={{ "--hot": caretColor } as CSSProperties}
			className={cn(
				"relative isolate flex h-full w-full flex-col gap-4 text-[1.0625rem] text-(--ink) print:h-auto! print:bg-white! print:text-black! print:**:text-black! print:**:opacity-100! print:**:filter-none! [--ink:#24252c] [--white-hot:oklch(from_var(--hot)_min(l,0.4)_calc(c+0.02)_h)] [--red-hot:oklch(from_var(--hot)_min(l,0.5)_c_h)] [--warm:color-mix(in_oklab,var(--red-hot)_45%,var(--ink))] [--glow:color-mix(in_oklab,var(--hot)_35%,transparent)] dark:[--ink:#dfe1e8] dark:[--white-hot:color-mix(in_oklab,var(--hot)_25%,white)] dark:[--red-hot:oklch(from_var(--hot)_max(l,0.7)_c_h)] dark:[--glow:var(--hot)]",
				className,
			)}
		>
			<div aria-hidden className={cn("pointer-events-none absolute top-0 left-0 -z-1 transition-opacity duration-500 print:hidden", !isBusy && "opacity-0")}>
				<div ref={light} className={cn("transition-opacity duration-150 [&:dir(rtl)]:h-px", isBusy && "will-change-transform", reducedMotion && "transition-none")}>
					<div className="absolute -top-[9em] -left-[14em] h-[18em] w-[28em] bg-[radial-gradient(closest-side_in_srgb,var(--hot),color-mix(in_srgb,var(--hot)_60%,transparent)_28%,color-mix(in_srgb,var(--hot)_22%,transparent)_56%,color-mix(in_srgb,var(--hot)_5%,transparent)_80%,transparent)] opacity-14 dark:opacity-20" />
				</div>
			</div>
			<div ref={scroller} role="region" aria-label={words.label} tabIndex={0} onScroll={onScroll} className="relative -my-[0.4em] -ms-[0.75em] min-h-0 flex-1 overflow-x-clip overflow-y-auto rounded-sm print:overflow-visible print:[mask-image:none]! outline-(--hot) focus-visible:outline-2 leading-[1.7] [scrollbar-color:color-mix(in_oklab,currentColor_25%,transparent)_transparent] [scrollbar-width:thin]">
				<p aria-live="polite" className="sr-only select-none">
					{spoken.map((one, i) => (
						<span key={i} className="block">
							{one}{" "}
						</span>
					))}
				</p>
				<div ref={sheet} dir={phase === "thinking" ? undefined : "auto"} aria-hidden className="px-[0.75em] py-[0.4em] [overflow-wrap:anywhere] print:transform-none!">
					<span
						ref={nib}
						className={cn(
							"relative inline-block align-baseline before:absolute before:-inset-[0.7em] before:-z-1 before:bg-[radial-gradient(closest-side,var(--glow),transparent)] before:opacity-50 print:hidden after:absolute after:inset-0 after:rounded-[1px] after:bg-(--white-hot) forced-colors:before:hidden forced-colors:after:bg-[CanvasText]",
							phase === "thinking" ? "size-[0.55em] animate-pulse after:rounded-full" : caret === "block" ? "ms-[0.1em] -mb-[0.2em] h-[1.1em] w-[0.5em]" : "ms-[0.1em] -mb-[0.2em] h-[1.1em] w-[2px]",
							(isIdle || !isBusy || (caret === "none" && phase !== "thinking")) && "hidden",
							isHalted && "[animation:none]",
						)}
					/>
				</div>
			</div>
			<div className={cn("flex items-center gap-3 text-[0.8125rem] print:hidden", isIdle && "invisible")}>
				<button type="button" onClick={press} onKeyDown={onKeyDown} className="flex items-center gap-2 rounded-full bg-current/8 py-1.5 ps-2.5 pe-3.5 font-medium transition-[background-color] hover:bg-current/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--hot) forced-colors:not-focus-visible:outline">
					{isBusy ? <Square aria-hidden className="size-3" fill="currentColor" /> : <RotateCcw aria-hidden className="size-3.5" />}
					{isBusy ? words.stop : words.again}
				</button>
				<span role="status" className="opacity-70">
					{words[phase]}
				</span>
			</div>
		</div>
	);
}
