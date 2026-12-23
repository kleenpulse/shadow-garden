"use client";

import {
	memo,
	useCallback,
	useEffect,
	useRef,
	useState,
	type FocusEvent,
	type MouseEvent,
} from "react";
import { motion } from "motion/react";
import {
	Tooltip,
	TooltipContent,
	TooltipProvider,
	TooltipTrigger,
} from "@/components/ui/tooltip";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { useScramble } from "@/hooks/use-scramble";
import { useScrollSpy } from "@/hooks/use-scroll-spy";
import { scrollToAnchor } from "@/lib/scroll-to-anchor";
import { cn } from "@/lib/utils";

export interface RailSection {
	id: string;
	label: string;
}

interface SectionRailProps {
	label: string;
	sections: RailSection[];
	className: string;
	glide?: (target: HTMLElement) => void;
}

const RAIL_MEDIA = "(min-width: 64rem) and (hover: hover) and (pointer: fine)";
const READING_LINE = 120;
const HOLD_MS = 600;
const TICK_MS = 550;
const TICK_EASE = "cubic-bezier(0.45, 0.05, 0.2, 1)";
const TICK_STAGGER_MS = 25;
const EASE = [0.22, 1, 0.36, 1] as const;

export default function SectionRail(props: SectionRailProps) {
	const fits = useMediaQuery(RAIL_MEDIA);
	if (!fits || props.sections.length === 0) return null;
	return <Rail {...props} />;
}

function takeFocus(target: HTMLElement) {
	target.tabIndex = -1;
	target.style.outline = "none";
	target.focus({ preventScroll: true });
	target.addEventListener(
		"blur",
		() => {
			target.removeAttribute("tabindex");
			target.style.outline = "";
		},
		{ once: true },
	);
}

function useExpanded() {
	const [expanded, setExpanded] = useState(false);
	const pointed = useRef(false);
	const focused = useRef(false);
	const timer = useRef(0);

	const settle = useCallback(() => {
		window.clearTimeout(timer.current);
		timer.current = window.setTimeout(() => {
			if (!pointed.current && !focused.current) setExpanded(false);
		}, HOLD_MS);
	}, []);

	useEffect(() => {
		const onScroll = () => {
			setExpanded(true);
			settle();
		};
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => {
			window.removeEventListener("scroll", onScroll);
			window.clearTimeout(timer.current);
		};
	}, [settle]);

	const handlers = {
		onPointerEnter: () => {
			pointed.current = true;
			setExpanded(true);
		},
		onPointerLeave: () => {
			pointed.current = false;
			settle();
		},
		onFocus: (event: FocusEvent) => {
			focused.current = event.target.matches(":focus-visible");
			if (focused.current) setExpanded(true);
		},
		onBlur: (event: FocusEvent) => {
			if (event.currentTarget.contains(event.relatedTarget)) return;
			focused.current = false;
			settle();
		},
	};

	return { expanded, handlers };
}

function Rail({ label, sections, className, glide }: SectionRailProps) {
	const { active, jumpTo } = useScrollSpy(
		sections.map(({ id }) => id),
		READING_LINE,
	);
	const reduced = usePrefersReducedMotion();
	const { expanded, handlers } = useExpanded();
	const current = sections.findIndex(({ id }) => id === active);

	const onJump = useCallback(
		(id: string, event: MouseEvent) => {
			const target = document.getElementById(id);
			if (!target || event.ctrlKey || event.metaKey || event.shiftKey) return;
			event.preventDefault();
			history.pushState(null, "", `#${id}`);
			if (glide) glide(target);
			else {
				jumpTo(id);
				scrollToAnchor(target, reduced);
			}
			takeFocus(target);
		},
		[glide, jumpTo, reduced],
	);

	return (
		<motion.div
			initial={{ opacity: 0 }}
			animate={{ opacity: 1 }}
			transition={{ duration: 0.5, ease: EASE }}
			data-section-rail
			data-expanded={expanded || undefined}
			className={cn("group/rail fixed end-0", className)}
			{...handlers}
		>
			<TooltipProvider delay={0}>
				<nav
					aria-label={label}
					className="absolute inset-x-0 top-1/2 -translate-y-1/2"
				>
					<ol className="flex flex-col gap-3">
						{sections.map((section, i) => (
							<li key={section.id}>
								<RailTick
									id={section.id}
									label={section.label}
									isActive={section.id === active}
									delay={Math.abs(i - Math.max(0, current)) * TICK_STAGGER_MS}
									onJump={onJump}
								/>
							</li>
						))}
					</ol>
				</nav>
			</TooltipProvider>
		</motion.div>
	);
}

const RailTick = memo(function RailTick({
	id,
	label,
	isActive,
	delay,
	onJump,
}: {
	id: string;
	label: string;
	isActive: boolean;
	delay: number;
	onJump: (id: string, event: MouseEvent) => void;
}) {
	const [open, setOpen] = useState(false);

	return (
		<Tooltip onOpenChange={setOpen}>
			<TooltipTrigger
				className="group/tick flex cursor-pointer items-center justify-end py-1.5 pe-2 outline-none"
				render={
					<a
						href={`#${id}`}
						aria-label={label}
						aria-current={isActive ? "true" : undefined}
						onClick={(event) => onJump(id, event)}
					/>
				}
			>
				<span
					aria-hidden
					style={{
						transition: `width ${TICK_MS}ms ${TICK_EASE} ${delay}ms, background-color 300ms ease`,
					}}
					className={cn(
						"block shrink-0 rounded-full outline-offset-2 outline-accent group-focus-visible/tick:outline-2",
						isActive
							? "h-1.5 w-1.5 bg-accent group-data-expanded/rail:w-(--rail-line)"
							: "h-1 w-1 bg-ink-mute/50 group-hover/tick:bg-ink group-focus-visible/tick:bg-ink group-data-expanded/rail:w-[calc(var(--rail-line)*4/7)] group-data-expanded/rail:group-hover/tick:w-[calc(var(--rail-line)*5/7)] group-data-expanded/rail:group-focus-visible/tick:w-[calc(var(--rail-line)*5/7)]",
					)}
				/>
			</TooltipTrigger>
			<TooltipContent side="inline-start" sideOffset={8}>
				<TickLabel target={label} active={open} />
			</TooltipContent>
		</Tooltip>
	);
});

function TickLabel({ target, active }: { target: string; active: boolean }) {
	const reduced = usePrefersReducedMotion();
	const text = useScramble(target, active, { reduced });

	return (
		<span className="block whitespace-nowrap">
			<span className="sr-only">{target}</span>
			<span aria-hidden>{text}</span>
		</span>
	);
}
