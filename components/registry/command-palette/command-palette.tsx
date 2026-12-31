"use client";

import { Command } from "cmdk";
import { ChevronLeft, ChevronRight, CornerDownLeft } from "lucide-react";
import { type CSSProperties, type KeyboardEvent as ReactKeyboardEvent, memo, type UIEvent, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";
import { aim, type Before, deskOf, face, fade, fly, POWER, type Reason, remember, room, settle, survey, turnPage } from "./command-lens";
import { type CommandDef, type CommandGroupDef, cutAt, type Hit, type HitGroup, runsOf, search } from "./command-search";

export type { CommandDef, CommandGroupDef } from "./command-search";

export type Hotkey = "cmd+k" | "ctrl+k" | "/";

export interface CommandStrings {
	label: string;
	results: (count: number) => string;
	empty: string;
	search: string;
	back: string;
	close: string;
}

export interface CommandPaletteProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	groups: CommandGroupDef[];
	onSelect?: (command: CommandDef) => void;
	onValueChange?: (search: string) => void;
	onHighlight?: (command: CommandDef | null) => void;
	onItemHover?: (command: CommandDef) => void;
	hotkey?: Hotkey | Hotkey[];
	loop?: boolean;
	glass?: boolean;
	placeholder?: string;
	fixed?: boolean;
	initialValue?: string | null;
	autoFocus?: boolean;
	accentColor?: string;
	strings?: Partial<CommandStrings>;
	reducedMotion?: boolean;
	className?: string;
}

const WORDS: CommandStrings = {
	label: "Command palette",
	results: (count) => (count === 1 ? "1 result" : `${count} results`),
	empty: "Nothing found",
	search: "Search…",
	back: "Back",
	close: "Close",
};
const NOTHING = "\u0000";
const LATER = "\u0001";
const CLOSED: CommandGroupDef[] = [];
const FIRST = 24;
const AHEAD = 12;
const useBeforePaint = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function isMacPlatform(): boolean {
	return /mac/i.test(navigator.platform || navigator.userAgent);
}

export function isEditableTarget(): boolean {
	const node = document.activeElement as HTMLElement | null;
	return node !== null && (["INPUT", "TEXTAREA", "SELECT"].includes(node.tagName) || node.isContentEditable);
}

function matchesHotkey(event: KeyboardEvent, hotkey: Hotkey): boolean {
	if (hotkey === "/") return event.key === "/" && !isEditableTarget();
	const isHeld = hotkey === "cmd+k" ? event.metaKey || (!isMacPlatform() && event.ctrlKey) : event.ctrlKey;
	return isHeld && !event.altKey && event.key.toLowerCase() === "k";
}

const TILE = "outline-offset-2 outline-(--accent) focus-visible:outline-2";

function pageOf(groups: CommandGroupDef[], path: string[]): CommandDef | null {
	let level = groups.flatMap((group) => group.commands);
	let page: CommandDef | null = null;
	for (const id of path) {
		page = level.find((command) => command.id === id) ?? null;
		if (!page?.commands) return null;
		level = page.commands;
	}
	return page;
}

function seedOf(groups: CommandGroupDef[], wanted?: string | null) {
	if (wanted === null) return NOTHING;
	const commands = search(groups, "").flatMap((group) => group.hits.map((hit) => hit.command));
	const seed = wanted === undefined ? commands[0] : (commands.find(({ id }) => id === wanted) ?? commands.find(({ label }) => label === wanted));
	return seed?.id ?? LATER;
}

export default function CommandPalette({
	open,
	onOpenChange,
	groups,
	onSelect,
	onValueChange,
	onHighlight,
	onItemHover,
	hotkey = "cmd+k",
	loop = true,
	glass = false,
	placeholder = "Type a command or search…",
	fixed = false,
	initialValue,
	autoFocus = true,
	accentColor = "#a855f7",
	strings,
	reducedMotion = false,
	className,
}: CommandPaletteProps) {
	const root = useRef<HTMLDivElement>(null);
	const input = useRef<HTMLInputElement>(null);
	const before = useRef<Before | null>(null);
	const reason = useRef<Reason>("fresh");
	const scrolled = useRef(0);
	const isByKey = useRef(false);
	const heldKey = useRef("");
	const told = useRef("");
	const [isShown, setIsShown] = useState(open);
	const [wasOpen, setWasOpen] = useState(open);
	const [query, setQuery] = useState("");
	const [path, setPath] = useState<string[]>([]);
	const [made, setMade] = useState(FIRST);
	const [value, setValue] = useState(() => (open ? seedOf(groups, initialValue) : NOTHING));
	const last = useRef(value);
	if (open !== wasOpen) {
		setWasOpen(open);
		if (open) {
			setIsShown(true);
			setQuery("");
			setPath([]);
			setMade(FIRST);
			setValue(seedOf(groups, initialValue));
		}
	}

	const words = useMemo(() => ({ ...WORDS, ...strings }), [strings]);
	const all = isShown ? groups : CLOSED;
	const page = pageOf(all, path);
	const level = useMemo<CommandGroupDef[]>(() => (page ? [{ id: page.id, heading: "", commands: page.commands ?? [] }] : all), [page, all]);
	const found = useMemo(() => search(level, query), [level, query]);
	const hits = useMemo(() => found.flatMap((group) => group.hits), [found]);
	const count = hits.length;
	const at = hits.findIndex((hit) => hit.command.id === value);
	const find = (id: string) => hits.find((hit) => hit.command.id === id)?.command;
	const first = (hits.find((hit) => page && !query && hit.command.active) ?? hits[0])?.command.id;
	const next = value === LATER && !page && !query ? seedOf(all, initialValue) : first;
	if (value !== NOTHING && at < 0 && next && next !== value) setValue(next);
	if (made < Math.min(count, at + AHEAD)) setMade(at + FIRST);
	const standing = page ? [] : all.filter((group) => group.pinned).flatMap((group) => group.commands);

	const change = (why: Reason, update: () => void) => {
		const desk = deskOf(root.current);
		if (desk && !reducedMotion) before.current = remember(desk);
		reason.current = why;
		update();
	};

	useBeforePaint(() => {
		if (open) reason.current = "fresh";
	}, [open]);

	useBeforePaint(() => {
		const desk = deskOf(root.current);
		if (!desk) return;
		const hasCome = last.current === LATER && value !== LATER;
		const [past, why] = [before.current, reason.current ?? (hasCome ? "fresh" : null)];
		last.current = value;
		before.current = null;
		reason.current = null;
		if (fixed && why === "fresh") room(desk);
		const plan = survey(desk, value);
		face(desk, plan.ahead);
		const top = settle(desk, plan, why);
		fade(desk.scroller, plan.long);
		const shifts = past && !reducedMotion ? fly(desk, plan, past, top, why === "typed") : new Map<string, number>();
		const isStill = reducedMotion || why === "fresh" || why === "in" || why === "out";
		aim(desk, plan, why === null || why === "moved" || why === "pointed" ? top - scrolled.current : 0, shifts, isStill);
		scrolled.current = top;
		if (!reducedMotion && (why === "in" || why === "out")) turnPage(desk, plan, why === "in" ? 1 : -1);
		queueMicrotask(() => input.current?.setAttribute("aria-activedescendant", desk.sheet.querySelector("[aria-selected=true]")?.id ?? ""));
	}, [found, value, isShown, reducedMotion, fixed]);

	const tell = (command: CommandDef | null) => {
		if (told.current === (command?.id ?? "")) return;
		told.current = command?.id ?? "";
		onHighlight?.(command);
	};

	const choose = (id: string) => {
		tell(find(id) ?? null);
		if (!id) return;
		reason.current = isByKey.current ? "moved" : "pointed";
		setValue(id);
	};

	const type = (text: string) => {
		const first = search(level, text)[0]?.hits[0]?.command;
		change("typed", () => {
			setMade(FIRST);
			setQuery(text);
			setValue(first?.id ?? LATER);
		});
		onValueChange?.(text);
		tell(first ?? null);
	};

	const turn = (why: "in" | "out", next: string[]) => {
		const goal = pageOf(groups, next);
		const commands = goal?.commands ?? search(groups, "").flatMap((group) => group.hits.map((hit) => hit.command));
		const cameFrom = why === "out" ? commands.find(({ id }) => id === path.at(-1)) : undefined;
		const start = cameFrom ?? commands.find(({ active }) => active) ?? commands[0];
		flushSync(() => setValue(NOTHING));
		change(why, () => {
			setMade(FIRST);
			setPath(next);
			setQuery("");
			setValue(start?.id ?? LATER);
		});
		tell(start ?? null);
		input.current?.focus({ preventScroll: true });
	};

	const run = (command: CommandDef) => {
		if (command.commands) {
			turn("in", [...path, command.id]);
			return;
		}
		const desk = deskOf(root.current);
		if (desk) desk.rod.dataset.ran = "";
		onSelect?.(command);
		command.onRun?.();
		onOpenChange(false);
	};

	const live = useRef({ find, run, tell, onItemHover });
	useBeforePaint(() => {
		live.current = { find, run, tell, onItemHover };
	});
	const pick = useCallback((id: string) => {
		const command = live.current.find(id);
		if (command) live.current.run(command);
	}, []);
	const hover = useCallback((id: string) => {
		const command = live.current.find(id);
		if (command) live.current.onItemHover?.(command);
	}, []);

	useEffect(() => {
		if ((told.current || query) && told.current !== value) live.current.tell(live.current.find(value) ?? null);
	}, [value, query]);

	const keys = Array.isArray(hotkey) ? hotkey.join(",") : hotkey;
	useEffect(() => {
		const hotkeys = keys ? (keys.split(",") as Hotkey[]) : [];
		const onKey = (event: KeyboardEvent) => {
			if (!(event instanceof KeyboardEvent) || !event.key) return;
			if (hotkeys.some((one) => matchesHotkey(event, one))) {
				event.preventDefault();
				if (event.repeat) return;
				heldKey.current = event.key;
				onOpenChange(!open);
			} else if (event.key === "Escape" && open && !event.isComposing && event.keyCode !== 229) onOpenChange(false);
		};
		const onKeyUp = () => {
			heldKey.current = "";
		};
		window.addEventListener("keydown", onKey);
		window.addEventListener("keyup", onKeyUp);
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("keyup", onKeyUp);
		};
	}, [open, keys, onOpenChange]);

	useEffect(() => {
		const desk = deskOf(root.current);
		if (!isShown || !desk) return;
		const view = fixed ? window.visualViewport : null;
		const onView = () => room(desk);
		const watcher = new ResizeObserver(() => {
			face(desk);
			fade(desk.scroller);
		});
		watcher.observe(desk.veil);
		watcher.observe(desk.scroller);
		view?.addEventListener("resize", onView);
		return () => {
			watcher.disconnect();
			view?.removeEventListener("resize", onView);
		};
	}, [isShown, fixed]);

	useEffect(() => {
		if (!fixed || !open) return;
		const { body, documentElement } = document;
		const bar = window.innerWidth - documentElement.clientWidth;
		const { overflow, paddingRight } = body.style;
		body.style.overflow = "hidden";
		if (bar > 0) body.style.paddingRight = `${bar}px`;
		return () => {
			Object.assign(body.style, { overflow, paddingRight });
		};
	}, [fixed, open]);

	useEffect(() => {
		if (!open) return;
		const from = document.activeElement;
		const box = root.current;
		if (autoFocus) input.current?.focus({ preventScroll: true });
		return () => {
			const isInside = document.activeElement === document.body || box?.contains(document.activeElement);
			if (isInside && from instanceof HTMLElement && from !== document.body) from.focus({ preventScroll: true });
		};
	}, [open, autoFocus]);

	useEffect(() => {
		if (open || !isShown) return;
		live.current.tell(null);
		let isLeaving = true;
		const running = root.current?.getAnimations({ subtree: true }) ?? [];
		Promise.allSettled(running.map((one) => one.finished)).then(() => {
			if (isLeaving) setIsShown(false);
		});
		return () => {
			isLeaving = false;
		};
	}, [open, isShown]);

	const onScroll = (event: UIEvent<HTMLElement>) => {
		const box = event.currentTarget;
		scrolled.current = box.scrollTop;
		fade(box);
		const gap = box.querySelector<HTMLElement>("[data-gap]");
		const short = gap ? box.scrollTop + box.clientHeight * 2 - gap.offsetTop : 0;
		if (gap && short > 0) setMade(made + FIRST * 2 + Math.ceil((short / gap.offsetHeight) * (count - made)));
	};

	const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
		isByKey.current = true;
		const isUp = event.key === "ArrowUp" || (event.ctrlKey && /^[kp]$/.test(event.key));
		const isFar = event.key === "End" || (isUp && at <= 0) || (event.key === "ArrowDown" && (event.altKey || event.metaKey));
		if (isFar && made < count) flushSync(() => setMade(count));
		if (event.repeat && (event.key === heldKey.current || event.key === "Enter")) event.preventDefault();
		if (event.key === "Enter" && event.target !== input.current) event.stopPropagation();
		if (event.key === "Backspace" && query === "" && path.length > 0 && !event.repeat && event.target === input.current) turn("out", path.slice(0, -1));
		if (event.key !== "Tab" || !fixed) return;
		const stops = [...(root.current?.querySelectorAll<HTMLElement>("input, button") ?? [])];
		const [first, last] = [stops[0], stops.at(-1)];
		if (event.target !== (event.shiftKey ? first : last)) return;
		event.preventDefault();
		(event.shiftKey ? last : first)?.focus();
	};

	if (!isShown) return null;
	const style = { "--accent": accentColor } as CSSProperties;
	return (
		<div
			ref={root}
			role="dialog"
			aria-modal={fixed || undefined}
			aria-label={words.label}
			inert={!open}
			style={style}
			onKeyDownCapture={onKeyDown}
			onPointerMoveCapture={() => { isByKey.current = false; }}
			className={cn(
				"inset-0 z-50 flex items-start justify-center overflow-clip px-3 text-(--ink) transition-opacity duration-150 [container-type:size] starting:opacity-0",
				"[--dim:color-mix(in_oklab,var(--ink)_68%,var(--panel))] [--ink:#1b1c24] [--lit:color-mix(in_oklab,var(--accent)_80%,black)] [--panel:#fdfdfe] [--veil:#e9eaf073]",
				"[--bend:linear-gradient(#fff,#fff0_46%,#1b1c2414_84%,#fff9)] [--edge:color-mix(in_oklab,var(--panel)_80%,var(--ink))] [--pane:#fff] [--rim:color-mix(in_oklab,var(--panel)_86%,var(--ink))] [--rod:color-mix(in_oklab,var(--panel)_93%,var(--ink))] [--shade:#1a1c2a40]",
				"dark:[--ink:#f1f2f7] dark:[--lit:color-mix(in_oklab,var(--accent)_62%,white)] dark:[--panel:#16171c] dark:[--veil:#08090c80]",
				"dark:[--bend:linear-gradient(#ffffff1c,#fff0_46%,#00000047_84%,#ffffff12)] dark:[--edge:color-mix(in_oklab,var(--panel)_76%,var(--ink))] dark:[--pane:#ffffff1f] dark:[--rim:color-mix(in_oklab,var(--panel)_38%,var(--ink))] dark:[--rod:color-mix(in_oklab,var(--panel)_89%,var(--ink))] dark:[--shade:#000000b3]",
				glass && "[--dim:color-mix(in_oklab,var(--ink)_82%,var(--panel))]",
				fixed ? "fixed" : "absolute",
				!open && "pointer-events-none opacity-0",
				className,
			)}
		>
			<div data-veil aria-hidden onClick={() => onOpenChange(false)} className="absolute inset-0 bg-(--veil) [&:dir(rtl)]:pb-px" />
			<div data-panel className={cn("relative mt-[10cqh] flex max-h-[calc(var(--room,100cqh)-10cqh-2rem)] w-full max-w-xl flex-col transition-[scale,translate] duration-150 ease-out starting:-translate-y-2 starting:scale-[0.98]", !open && "-translate-y-2 scale-[0.98]")}>
				<div data-slab aria-hidden className={cn("absolute inset-x-0 top-0 h-full rounded-2xl shadow-[0_28px_64px_-16px_var(--shade)] outline outline-(--ink)/12", glass ? "bg-[color-mix(in_oklab,var(--panel)_72%,transparent)] backdrop-blur-xl backdrop-saturate-150" : "bg-(--panel)")} />
				<Command label={words.label} shouldFilter={false} value={value} onValueChange={choose} loop={loop} className="relative flex min-h-0 flex-col outline-none">
					<div className="flex h-14 shrink-0 items-center gap-2 ps-5 pe-3.5">
						{page ? (
							<button type="button" aria-label={`${words.back}: ${page.label}`} onClick={() => turn("out", path.slice(0, -1))} className={cn("flex h-7 shrink-0 items-center gap-1.5 rounded-lg bg-(--ink)/8 px-2.5 text-[0.8125rem] font-medium", TILE)}>
								<ChevronLeft aria-hidden className="-ms-1 size-3.5 opacity-60 [scale:var(--ahead,1)_1]" />
								{page.label}
							</button>
						) : null}
						<Command.Input ref={input} value={query} onValueChange={type} placeholder={page ? words.search : placeholder} className="-ms-2 h-full min-w-0 flex-1 bg-transparent ps-2 not-forced-colors:placeholder-shown:[mask-image:linear-gradient(90deg,transparent,#000_0.5rem_calc(100%-0.5rem),transparent)] text-[1.0625rem] caret-(--accent) focus-visible:outline-hidden placeholder:text-(--dim) forced-colors:focus-visible:-outline-offset-4" />
						<button type="button" aria-label={words.close} onClick={() => onOpenChange(false)} className={cn("shrink-0 rounded-md bg-(--ink)/8 px-2 py-1 text-[0.6875rem] leading-none text-(--dim) hover:text-(--ink)", TILE)}>
							esc
						</button>
					</div>
					<Command.List label={words.label} className="relative flex min-h-0 flex-col *:flex *:min-h-0 *:flex-col">
						<div data-scroller tabIndex={-1} onMouseDown={(event) => event.preventDefault()} onScroll={onScroll} className="max-h-84 overflow-x-clip overflow-y-auto overscroll-contain px-2 outline-hidden [scrollbar-width:none]">
							<div data-sheet className="relative overflow-clip pt-1 pb-3.5 text-(--ink)/80">
								<Rows found={found} most={made} count={count} onPick={pick} onHover={hover} />
								<Rod />
								{count === 0 ? <p className="px-3 py-9 text-center text-sm text-(--dim)">{words.empty}</p> : null}
							</div>
						</div>
					</Command.List>
				</Command>
				<span role="status" className="sr-only">
					{query ? words.results(count) : ""}
				</span>
				{standing.length > 0 ? (
					<div data-foot className="relative shrink-0 px-2 pb-2">
						<div className="rounded-lg bg-(--ink)/4">
							<div className="flex max-h-[calc(var(--room,100cqh)*0.4)] flex-wrap gap-1 overflow-y-auto p-1 [scrollbar-width:none]">
								{standing.map((command) => (
									<button
										key={command.id}
										type="button"
										aria-current={command.active ? "page" : undefined}
										onClick={() => run(command)}
										onMouseEnter={() => onItemHover?.(command)}
										className={cn("flex h-8 min-w-0 grow items-center gap-2 rounded-md px-2.5 text-xs text-(--dim) transition-[background-color,color] duration-100 hover:bg-(--ink)/8 hover:text-(--ink)", command.active && "text-(--lit)", TILE)}
									>
										{command.icon ? <command.icon className="size-3.5 shrink-0" /> : null}
										<span className="truncate">{command.label}</span>
										<Caps hint={command.hint} />
									</button>
								))}
							</div>
						</div>
					</div>
				) : null}
			</div>
		</div>
	);
}

interface Handlers {
	onPick: (id: string) => void;
	onHover: (id: string) => void;
}

const Rows = memo(function Rows({ found, most, count, ...handlers }: Handlers & { found: HitGroup[]; most: number; count: number }) {
	const { made, rows, heads } = cutAt(found, most);
	return (
		<>
			{made.map((group) => (
				<Command.Group key={group.id} heading={group.heading ? <span className="flex h-8 items-end px-3 pb-1.5 text-xs text-(--dim)">{group.heading}</span> : undefined}>
					{group.hits.map((hit, i) => (
						<Row key={hit.command.id} hit={hit} place={group.from + i} count={count} {...handlers} />
					))}
				</Command.Group>
			))}
			{rows > 0 ? <div data-gap aria-hidden className="h-[calc(--spacing(10)*var(--rows)+--spacing(8)*var(--heads))]" style={{ "--rows": rows, "--heads": heads } as CSSProperties} /> : null}
		</>
	);
});

const Row = memo(function Row({ hit, place, count, onPick, onHover }: Handlers & { hit: Hit; place: number; count: number }) {
	const { command, marks, via } = hit;
	const Icon = command.icon;
	return (
		<Command.Item value={command.id} data-row={command.id} aria-posinset={place} aria-setsize={count} aria-current={command.active ? "page" : undefined} onSelect={onPick} onMouseEnter={() => onHover(command.id)} className="scroll-my-10 cursor-pointer rounded-lg">
			<div className="flex h-10 items-center gap-3 px-3 text-sm">
				{Icon ? <Icon className={cn("size-4 shrink-0", command.active ? "text-(--lit)" : "text-(--dim)")} /> : null}
				<span className="truncate">
					{marks.length > 0 ? runsOf(command.label, marks).map((run, i) => (run.isLit ? <span key={i} className="text-(--lit)">{run.text}</span> : run.text)) : command.label}
				</span>
				{command.active ? <span className="size-1.5 shrink-0 rounded-full bg-(--accent)" /> : null}
				<span data-end className="ms-auto flex shrink-0 items-center gap-1.5 ps-3 text-xs text-(--dim)">
					{via ? <span>{via}</span> : null}
					{command.commands ? <ChevronRight aria-hidden className="size-4 [scale:var(--ahead,1)_1]" /> : <Caps hint={command.hint} />}
					{via || command.commands || command.hint ? null : <CornerDownLeft aria-hidden className="hidden size-3.5 in-data-print:block" />}
				</span>
			</div>
		</Command.Item>
	);
});

function Caps({ hint }: { hint?: string }) {
	return hint
		? hint.split(/\s+/).map((key, i) => (
				<kbd key={key + i} className="inline-flex h-5 min-w-5 items-center justify-center rounded-[0.3125rem] bg-(--ink)/8 px-1.5 font-sans text-[0.6875rem] leading-none">
					{key}
				</kbd>
			))
		: null;
}

function Rod() {
	return (
		<div data-rod aria-hidden className="group/rod pointer-events-none absolute inset-x-0 top-0 z-1 h-11.5 transition-opacity duration-100 not-data-at:opacity-0">
			<span className="absolute inset-x-8 -bottom-2.5 h-4 bg-[radial-gradient(50%_50%_at_50%_50%,var(--accent),transparent)] opacity-75" />
			<span className="absolute inset-0 rounded-xl bg-[linear-gradient(var(--rim),var(--edge)_40%)]" />
			<span className="absolute inset-px rounded-[11px] bg-(--rod) bg-(image:--bend) forced-colors:outline-2 forced-colors:-outline-offset-1 forced-colors:outline-[Highlight]" />
			<span className="absolute inset-x-4 top-[12%] h-[12%] rounded-full bg-[linear-gradient(90deg,transparent,var(--pane)_9%,var(--pane)_52%,transparent_84%)]" />
			<div className="absolute inset-0 overflow-clip">
				<div className="absolute inset-0 origin-top-left" style={{ scale: POWER }}>
					<div data-print className="absolute inset-0 font-medium text-(--ink)" />
				</div>
			</div>
			<span className="absolute inset-0 rounded-xl bg-(--accent)/30 opacity-0 transition-opacity duration-75 group-data-ran/rod:opacity-100" />
		</div>
	);
}
