"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import type { Recipe, Sheet } from "./lodestone-filings";
import type { Look, Rgb } from "./lodestone-iron";
import { clamp, readLettering, sizeUnder, tiltOf, toSheet, zoomUnder, type Lettering, type Tilt } from "./lodestone-letters";
import { createScene, type Feel, type Scene } from "./lodestone-scene";

export interface LodestoneProps {
	text: string;
	as?: "h1" | "h2" | "h3" | "p";
	paper?: string;
	iron?: string;
	glint?: string;
	density?: number;
	needle?: number;
	axis?: number;
	magnet?: number;
	friction?: number;
	carry?: number;
	heal?: number;
	wander?: number;
	entrance?: boolean;
	knockLabel?: string;
	children?: ReactNode;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

type Kit = { canvas: HTMLCanvasElement; scene: Scene; tilt: Tilt; span: number; heardAt: number; placed: string; isShown: boolean };
type Act = (scene: Scene, x: number, y: number) => void;

const COLORS = { paper: "#e6e8e8", iron: "#1b1b20", glint: "#ffffff" };
const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const SWIPE = 8;
const LOOK_AGAIN = 100;
const LOOK_AGAIN_SLOWLY = 1000;
const AWAY = 200;
const PRESSABLE = "a, button, input, select, textarea, label, summary, [contenteditable], [role=button], [tabindex]";
const NOBODY = { id: -1, x: 0, y: 0, plays: false };
const WAYS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const limit = (value: number, low: number, high: number, usual: number) => clamp(Number.isFinite(value) ? value : usual, low, high);

const toHex = (color: string, fallback: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits) console.warn(`Lodestone needs a hex color, not "${color}". It uses ${fallback}.`);
	const given = digits ?? fallback.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};
const toRgb = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16) / 255) as Rgb;

const sheetOf = (node: HTMLElement, tilt: Tilt, dpr: number): Sheet => ({
	width: node.offsetWidth,
	height: node.offsetHeight,
	ratio: dpr * Math.max(1, zoomUnder(tilt, node, node.getBoundingClientRect().width) * sizeUnder(tilt) || 1),
});
const signature = ({ pen, lines }: Lettering, sheet: Sheet, recipe: Recipe) => {
	const words = lines.map((line) => line.text).join("");
	const places = lines.map((line) => `${line.text}|${line.left.toFixed(1)}|${line.right.toFixed(1)}|${line.baseline.toFixed(1)}`);
	return [...Object.values(sheet), ...Object.values(recipe), ...Object.values(pen), document.fonts.check(pen.font, words), ...places].join("~");
};

const isPressable = ({ target, currentTarget }: PointerEvent) => {
	const control = (target as Element).closest(PRESSABLE);
	return control !== null && currentTarget.contains(control);
};

const neverChanges = () => () => {};
const useIsHydrating = () =>
	useSyncExternalStore(
		neverChanges,
		() => false,
		() => true,
	);

export default function Lodestone({
	text,
	as: Tag = "h2",
	paper = COLORS.paper,
	iron = COLORS.iron,
	glint = COLORS.glint,
	density = 1,
	needle = 1,
	axis = 90,
	magnet = 1,
	friction = 0.5,
	carry = 0.16,
	heal = 1.2,
	wander = 6,
	entrance = true,
	knockLabel = "Knock the paper",
	children,
	paused = false,
	reducedMotion = false,
	className,
}: LodestoneProps) {
	const stage = useRef<HTMLDivElement>(null);
	const word = useRef<HTMLSpanElement>(null);
	const kit = useRef<Kit | null | undefined>(undefined);
	const dpr = useRef(1);
	const stale = useRef(true);
	const hasEntered = useRef(false);
	const timer = useRef(0);
	const passAt = useRef(0);
	const lookAgain = useRef(LOOK_AGAIN);
	const held = useRef(NOBODY);
	const cursor = useRef<{ x: number; y: number } | null>(null);
	const [phase, setPhase] = useState<"starting" | "laying" | "running" | "failed">("starting");
	const [wordFrom, setWordFrom] = useState<"server" | "browser" | "before">(useIsHydrating() ? "server" : "browser");
	const [epoch, setEpoch] = useState(0);

	const ground = useMemo(() => toHex(paper, COLORS.paper), [paper]);
	const ink = useMemo(() => toHex(iron, COLORS.iron), [iron]);
	const shine = useMemo(() => toHex(glint, COLORS.glint), [glint]);
	const look = useMemo<Look>(() => ({ paper: toRgb(ground), iron: toRgb(ink), glint: toRgb(shine) }), [ground, ink, shine]);
	const recipe = useMemo<Recipe>(() => ({ axis: limit(axis, -360, 360, 90), density: limit(density, 0.2, 2.5, 1), needle: limit(needle, 0.3, 3, 1) }), [axis, density, needle]);
	const feel = useMemo<Feel>(
		() => ({ magnet: limit(magnet, 0, 4, 1), friction: limit(friction, 0, 2, 0.5), carry: limit(carry, 0, 1, 0.16), heal: limit(heal, 0.1, 10, 1.2) }),
		[magnet, friction, carry, heal],
	);
	const wait = limit(wander, 0, 3600, 6);
	const tuned = useRef({ feel, wait });
	const wanders = wait > 0 && !paused && !reducedMotion;
	const awake = !paused && (phase === "laying" || phase === "running");
	const hasButton = Boolean(knockLabel) && phase !== "failed";

	const arrange = (current: Kit) => {
		current.tilt = tiltOf(current.canvas);
		const sheet = sheetOf(current.canvas, current.tilt, dpr.current);
		if (!word.current || sheet.width < 2 || sheet.height < 2) {
			current.scene.leave();
			return true;
		}
		const lettering = readLettering(word.current, current.canvas, current.tilt);
		if (!lettering) return false;
		const next = signature(lettering, sheet, recipe);
		if (next === current.placed) return true;
		current.placed = next;
		const opening = entrance && !hasEntered.current ? "poured" : "settled";
		current.scene.lay({ lettering, sheet, recipe, opening, isStill: paused || reducedMotion });
		return true;
	};

	const show = (current: Kit, isMoving: boolean) => {
		current.scene.draw(look, isMoving);
		if (current.isShown) return;
		if (reducedMotion) current.canvas.style.transition = "none";
		current.canvas.style.opacity = "1";
		current.isShown = true;
		hasEntered.current = true;
	};

	const fail = () => {
		if (kit.current) Object.assign(kit.current.canvas.style, { transition: "none", opacity: "0" });
		kit.current = null;
		setPhase("failed");
		return false as const;
	};

	const play = (current: Kit, dt: number, now: number) => {
		const { scene } = current;
		if (stale.current) stale.current = !arrange(current);
		if (!stale.current) lookAgain.current = LOOK_AGAIN;
		const moves = scene.advance(paused ? 0 : dt, feel, reducedMotion);
		if (moves) passAt.current = now + (wait - scene.quiet()) * 1000;
		const canPass = wanders && scene.canPass();
		if (scene.state() === "failed") return fail();
		if (scene.isLaid()) show(current, moves && !paused);
		if (current.isShown) setPhase(scene.isBusy() ? "laying" : "running");
		if (canPass && now >= passAt.current) return scene.wander();
		if (moves) return;
		if (stale.current) {
			timer.current = window.setTimeout(loop.start, lookAgain.current);
			lookAgain.current = Math.min(LOOK_AGAIN_SLOWLY, 2 * lookAgain.current);
		} else if (canPass) timer.current = window.setTimeout(loop.start, passAt.current - now);
		return false;
	};

	const loop = useAnimationLoop({
		target: stage,
		halted: paused && phase === "running",
		haltOffscreen: true,
		dpr: 2,
		onResize: (metrics) => {
			dpr.current = metrics.dpr;
			stale.current = true;
			lookAgain.current = LOOK_AGAIN;
		},
		onFrame: ({ dt, now }) => {
			const current = kit.current;
			window.clearTimeout(timer.current);
			if (current === undefined) return false;
			if (current === null) return fail();
			try {
				return play(current, dt, now);
			} catch (error) {
				console.error("Lodestone shows the plain words, because its picture failed.", error);
				return fail();
			}
		},
		gl: () => kit.current?.scene.gl,
	});

	const layAgain = useCallback(() => {
		stale.current = true;
		loop.paint();
	}, [loop]);

	useEffect(() => {
		const holder = stage.current;
		if (!holder) return;
		const canvas = document.createElement("canvas");
		canvas.className = "absolute inset-0 size-full object-cover opacity-0 transition-opacity duration-500 motion-reduce:transition-none";
		const scene = createScene(canvas, sheetOf(holder, tiltOf(holder), dpr.current));
		kit.current = null;
		loop.start();
		if (!scene) return;
		holder.append(canvas);
		kit.current = { canvas, scene, tilt: tiltOf(canvas), span: 0, heardAt: 0, placed: "", isShown: false };
		stale.current = true;

		const onLost = (event: Event) => {
			event.preventDefault();
			Object.assign(canvas.style, { transition: "none", opacity: "0" });
			kit.current = null;
			setPhase("failed");
		};
		const onRestored = () => setEpoch((count) => count + 1);
		document.fonts.addEventListener("loadingdone", layAgain);
		canvas.addEventListener("webglcontextlost", onLost);
		canvas.addEventListener("webglcontextrestored", onRestored);
		return () => {
			window.clearTimeout(timer.current);
			document.fonts.removeEventListener("loadingdone", layAgain);
			canvas.removeEventListener("webglcontextlost", onLost);
			canvas.removeEventListener("webglcontextrestored", onRestored);
			kit.current = undefined;
			scene.dispose();
			canvas.remove();
			setPhase("starting");
			setWordFrom((from) => (hasEntered.current ? "before" : from));
		};
	}, [epoch, layAgain, loop]);

	useLayoutEffect(() => {
		loop.paint();
	}, [look, loop]);

	useLayoutEffect(layAgain, [text, Tag, className, children, recipe, layAgain]);

	useLayoutEffect(() => {
		if (!paused && !reducedMotion) return;
		window.clearTimeout(timer.current);
		held.current = NOBODY;
		kit.current?.scene.finish(reducedMotion);
		loop.paint();
	}, [paused, reducedMotion, loop]);

	useEffect(() => {
		const isTuned = tuned.current.feel !== feel || tuned.current.wait !== wait;
		tuned.current = { feel, wait };
		if (isTuned && wanders) kit.current?.scene.wander();
		loop.start();
	}, [feel, wait, wanders, loop]);

	useEffect(() => {
		if (hasButton) return;
		cursor.current = null;
		kit.current?.scene.leave();
		loop.start();
	}, [hasButton, loop]);

	const ask = (act: (scene: Scene) => void) => {
		if (kit.current) act(kit.current.scene);
		loop.start();
	};
	const reach = (event: PointerEvent, act: Act) => {
		const current = kit.current;
		if (!current) return;
		const box = current.canvas.getBoundingClientRect();
		const span = box.width + box.height;
		if (span !== current.span || event.timeStamp - current.heardAt > AWAY) current.tilt = tiltOf(current.canvas);
		current.span = span;
		current.heardAt = event.timeStamp;
		const { x, y } = toSheet(current.canvas, current.tilt, event.clientX, event.clientY, box);
		if (!Number.isFinite(x + y)) return;
		act(current.scene, x, y);
		loop.start();
	};
	const aim: Act = (scene, x, y) => scene.point(x, y);
	const press: Act = (scene, x, y) => {
		scene.point(x, y);
		scene.press(true);
	};
	const knock: Act = (scene, x, y) => {
		if (reducedMotion) scene.tidy();
		else scene.knock(x, y);
	};
	const strike: Act = (scene, x, y) => {
		press(scene, x, y);
		knock(scene, x, y);
	};

	const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
		const { pointerId: id, clientX: x, clientY: y } = event;
		if (!awake || !event.isPrimary || event.button !== 0 || isPressable(event)) return;
		const isMouse = event.pointerType === "mouse";
		held.current = { id, x, y, plays: isMouse };
		if (isMouse) reach(event, strike);
	};
	const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
		const hand = held.current;
		if (!awake) return;
		if (hand.id !== event.pointerId) {
			if (event.pointerType === "mouse") reach(event, aim);
			return;
		}
		if (!(event.buttons & 1)) return letGo(event);
		const across = Math.abs(event.clientX - hand.x);
		const along = Math.abs(event.clientY - hand.y);
		if (!hand.plays) {
			if (across < SWIPE || across < 1.5 * along) return;
			hand.plays = true;
		}
		if (event.pointerType === "mouse" && across + along > SWIPE) event.currentTarget.setPointerCapture(event.pointerId);
		reach(event, press);
	};
	const letGo = (event: PointerEvent) => {
		const hand = held.current;
		if (hand.id !== event.pointerId) return;
		held.current = NOBODY;
		const strayed = Math.hypot(event.clientX - hand.x, event.clientY - hand.y);
		if (!hand.plays && event.type === "pointerup" && strayed < SWIPE) reach(event, knock);
		if (hand.plays) ask((scene) => (event.pointerType === "mouse" ? scene.press(false) : scene.leave()));
	};
	const onPointerLeave = (event: PointerEvent<HTMLDivElement>) => {
		if (event.pointerType !== "mouse") return;
		if (held.current.id === -1) return ask((scene) => scene.leave());
		event.currentTarget.setPointerCapture(event.pointerId);
		reach(event, press);
	};

	const steer = (event: KeyboardEvent) => {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (event.repeat && event.key === "Enter") event.preventDefault();
		const way = WAYS[event.key];
		const canvas = kit.current?.canvas;
		if (!awake || !way || !canvas) return;
		event.preventDefault();
		const { offsetWidth: width, offsetHeight: height } = canvas;
		const from = cursor.current ?? { x: width / 2, y: height / 2 };
		const far = width / (event.repeat ? 60 : 24);
		const x = clamp(from.x + way[0] * far, 0, width);
		const y = clamp(from.y + way[1] * far, 0, height);
		cursor.current = { x, y };
		ask((scene) => scene.point(x, y));
	};
	const knockByKey = () => {
		const canvas = kit.current?.canvas;
		if (!awake || !canvas) return;
		const { x, y } = cursor.current ?? { x: canvas.offsetWidth / 2, y: canvas.offsetHeight / 2 };
		ask((scene) => knock(scene, x, y));
	};
	const dropCursor = () => {
		if (cursor.current) ask((scene) => scene.leave());
		cursor.current = null;
	};

	const isPlain = phase === "failed" || (phase === "starting" && (wordFrom !== "browser" || paused || reducedMotion || !entrance));
	const staysForKnock = wordFrom === "server" && entrance && !paused && !reducedMotion;

	return (
		<div
			onPointerDown={onPointerDown}
			onPointerMove={onPointerMove}
			onPointerUp={letGo}
			onPointerCancel={letGo}
			onLostPointerCapture={letGo}
			onPointerLeave={onPointerLeave}
			onTransitionEnd={layAgain}
			className={cn(
				"isolate grid touch-pan-y place-items-center overflow-hidden text-center select-none print:bg-white! [:where(&)]:relative [:where(&)]:h-full [:where(&)]:w-full",
				className,
			)}
			style={{ backgroundColor: ground }}
		>
			<div ref={stage} aria-hidden className="pointer-events-none absolute inset-0 print:hidden forced-colors:hidden [&:dir(rtl)]:p-px" />
			<div className="isolate max-w-full min-w-0">
				<Tag
					className={cn(
						"[overflow-wrap:anywhere] [text-wrap-style:balance] print:text-black! forced-colors:text-[CanvasText]!",
						phase !== "failed" && !reducedMotion && "transition-colors motion-reduce:transition-none print:transition-none",
						phase !== "failed" && !reducedMotion && (staysForKnock ? "delay-[760ms] duration-[260ms]" : "duration-500"),
					)}
					style={isPlain ? { color: ink } : { color: "transparent", WebkitTextStrokeColor: "transparent", textShadow: "none" }}
				>
					<span ref={word} className="pointer-events-none">
						{text}
					</span>
				</Tag>
				{children}
			</div>
			{hasButton && (
				<button
					type="button"
					aria-label={knockLabel}
					aria-keyshortcuts="ArrowLeft ArrowRight ArrowUp ArrowDown"
					aria-disabled={!awake}
					tabIndex={awake ? 0 : -1}
					onClick={knockByKey}
					onKeyDown={steer}
					onBlur={dropCursor}
					className="pointer-events-none absolute inset-0 outline-offset-[-6px] focus-visible:outline-2"
					style={{ outlineColor: ink }}
				/>
			)}
		</div>
	);
}
