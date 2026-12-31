"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { useAnimationLoop } from "@/hooks/use-animation-loop";
import { cn } from "@/lib/utils";
import { createPainter, createPlainPainter, rgbOf, shadesOf, sizeCanvas, tailOf, type Box, type Painter, type Shades, type Strand, type Trace, type View, type Wave } from "./patchbay-paint";
import { flipRope, hang, layRope, makeRope, moveRope, nudgeRope, seeRope, STEP, swingRope, traceRope, type End } from "./patchbay-rope";
import { openPanel, paintPanel } from "./patchbay-panel";

export interface PatchbayOutput {
	label: string;
	wave?: Wave;
}

export type Patch = [output: number, input: number][];

export interface PatchbayProps {
	outputs?: PatchbayOutput[];
	inputs?: string[];
	defaultPatch?: Patch;
	onPatchChange?: (patch: Patch) => void;
	droop?: number;
	wobble?: number;
	pulseSpeed?: number;
	pulseCount?: number;
	cableWidth?: number;
	showLabels?: boolean;
	cableColor?: string;
	colorSpread?: number;
	pulseColor?: string;
	paused?: boolean;
	reducedMotion?: boolean;
	className?: string;
}

type Side = "out" | "in";
type Way = 0 | 1;
type Spot = { side: Side; index: number };
type Point = { x: number; y: number };
type Cable = Strand & {
	id: number;
	tint: number;
	slack: number;
	seats: [number, number];
	tails: [End, End];
	push: [number, number];
	calm: number;
	isStale: boolean;
	isDropped: boolean;
};
type Hand = Point & { cable: Cable; loose: Way; home: number; target: number; isDragging: boolean };

const OUTPUTS: PatchbayOutput[] = [
	{ label: "OSC A", wave: "sine" },
	{ label: "OSC B", wave: "saw" },
	{ label: "NOISE", wave: "noise" },
	{ label: "LFO", wave: "triangle" },
];
const INPUTS = ["FILTER", "VCA", "DELAY", "OUT"];
const PATCH: Patch = [
	[0, 0],
	[1, 2],
	[3, 1],
];
const CABLE = "#a78bfa";
const PULSE = "#e9e6ff";
const HEX = /^#?([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const SIDES: Side[] = ["out", "in"];
const WAYS: Way[] = [0, 1];
const NOWHERE = -1;
const FULL_JACK = 64;
const DRAG = 4;
const REACH = 46;
const HELD_AT = 58;
const HELD_AXIS = { ax: 0.24, ay: 0.6, az: 0.763 };
const LEAN = 0.24;
const SETS = [-0.13, 0.11, 0.15, -0.09, 0.07, -0.16];
const COLLAR = 5;
const BRUSH = 34;
const CALM = 24;
const REEL = 6;
const GLYPHS: Record<Wave, string> = {
	sine: "M1 6C4-1 7-1 10 6s6 7 9 0",
	saw: "M1 10V2l9 8V2l9 8",
	square: "M1 10V2h5v8h5V2h5v8h3",
	triangle: "M1 10 5.5 2l4.5 8 4.5-8L19 10",
	noise: "M1 6h1l1-4 2 8 1.5-6L8 8l1.5-7 2 10L13 4l1.5 5L16 3l1.5 5 1.5-2",
};
const SLACKS = [1, 1.28, 0.86, 1.14, 0.94, 1.36];

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const limit = (value: number, low: number, high: number, usual: number) => clamp(Number.isFinite(value) ? value : usual, low, high);
const other = (way: Way): Way => (way ? 0 : 1);
const newEnd = (): End => ({ x: 0, y: 0, z: 0, ax: 0, ay: 0, az: 1 });
const seated = (patch: Patch, outputs: PatchbayOutput[], inputs: string[]) => {
	const kept: Patch = [];
	for (const [out, into] of patch) if (outputs[out] && inputs[into] !== undefined && !kept.some((pair) => pair[0] === out || pair[1] === into)) kept.push([out, into]);
	return kept;
};
const isWhole = ({ seats, isDropped }: Cable) => !isDropped && seats[0] !== NOWHERE && seats[1] !== NOWHERE;
const feedOf = (cables: Cable[], way: Way, index: number) => {
	for (let i = 0; i < cables.length; i++) if (cables[i].seats[way] === index && isWhole(cables[i])) return cables[i];
	return null;
};
const drift = (from: number, to: number, share: number) => from + (to - from) * share;
const sharpness = () => Math.min(window.devicePixelRatio || 1, 2);
const toHex = (color: string, usual: string) => {
	const digits = HEX.exec(String(color).trim())?.[1];
	if (!digits) console.warn(`Patchbay needs a hex color, not "${color}". It uses ${usual}.`);
	const given = digits ?? usual.slice(1);
	return `#${(given.length < 5 ? given.replace(/./g, "$&$&") : given).slice(0, 6)}`;
};

const ignoreLongPress = (event: MouseEvent) => {
	if ((event.nativeEvent as globalThis.PointerEvent).pointerType === "touch") event.preventDefault();
};

export default function Patchbay({
	outputs = OUTPUTS,
	inputs = INPUTS,
	defaultPatch = PATCH,
	onPatchChange,
	droop = 90,
	wobble = 0.6,
	pulseSpeed = 1,
	pulseCount = 3,
	cableWidth = 11,
	showLabels = true,
	cableColor = CABLE,
	colorSpread = 1,
	pulseColor = PULSE,
	paused = false,
	reducedMotion = false,
	className,
}: PatchbayProps) {
	const root = useRef<HTMLDivElement>(null);
	const plate = useRef<HTMLDivElement>(null);
	const metal = useRef<HTMLCanvasElement>(null);
	const film = useRef<HTMLDivElement>(null);
	const jacks = useRef<Record<Side, (HTMLButtonElement | null)[]>>({ out: [], in: [] });
	const glass = useRef<(HTMLElement | null)[]>([]);
	const lights = useRef<(HTMLElement | null)[]>([]);
	const painter = useRef<Painter | null>(null);
	const press = useRef<(Point & { spot: Spot; pointer: number }) | null>(null);
	const isAfterDrag = useRef(false);
	const bench = useRef({
		width: 0,
		height: 0,
		unit: 1,
		spots: [[], []] as [Point[], Point[]],
		plate: { x: 0, y: 0, width: 0, height: 0 } as Box,
		screens: [] as Box[],
		leds: [] as Point[],
		cables: [] as Cable[],
		traces: [] as Trace[],
		hand: null as Hand | null,
		eye: { x: 0, y: 0 },
		pointer: null as Point | null,
		brushed: { x: 0, y: 0 },
		hasBrushed: false,
		axis: { ax: 0, ay: 0, az: 1 },
		view: { eyeX: 0, eyeY: 0, lampX: 0, lampY: 0, unit: 1, gauge: 1, clock: 0, plate: { x: 0, y: 0, width: 0, height: 0 }, pulse: [1, 1, 1] } as View,
		dpr: 1,
		isBare: true,
		layout: "",
		sag: 0,
		gauge: 0,
		nextId: 0,
		owed: 0,
		clock: 0,
	});

	const [patch, setPatch] = useState(() => seated(defaultPatch, outputs, inputs));
	const [armed, setArmed] = useState<Spot | null>(null);
	const [said, setSaid] = useState("");
	const [isLit, setIsLit] = useState(false);

	const isStill = paused || reducedMotion;
	const spread = limit(colorSpread, 0, 1, 1);
	const cable = useMemo(() => toHex(cableColor, CABLE), [cableColor]);
	const shades = useMemo<Shades[]>(() => Array.from({ length: 6 }, (_, tint) => shadesOf(cable, tint, spread)), [cable, spread]);
	const pulse = useMemo(() => rgbOf(toHex(pulseColor, PULSE)), [pulseColor]);
	const feel = {
		droop: limit(droop, 0, 400, 90),
		wobble: limit(wobble, 0, 1, 0.6),
		speed: limit(pulseSpeed, 0, 10, 1),
		count: Math.round(limit(pulseCount, 0, 24, 3)),
		gauge: limit(cableWidth, 1, 30, 11),
		hasPulses: !reducedMotion,
		isStill,
		pulse,
		shades,
		outputs,
	};
	const tuned = useRef(feel);
	useLayoutEffect(() => {
		tuned.current = feel;
	});

	const toLocal = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => {
		const box = root.current;
		if (!box) return { x: 0, y: 0 };
		const rect = box.getBoundingClientRect();
		return { x: ((clientX - rect.left) * box.offsetWidth) / (rect.width || 1), y: ((clientY - rect.top) * box.offsetHeight) / (rect.height || 1) };
	};

	const aimTails = ({ feet, tails }: Cable) => {
		tailOf(feet[0], bench.current.unit, tails[0]);
		tailOf(feet[1], bench.current.unit, tails[1]);
	};

	const lengthOf = ({ tails, slack }: Cable) => {
		const { unit } = bench.current;
		const dx = tails[0].x - tails[1].x;
		const dy = tails[0].y - tails[1].y;
		const dz = tails[0].z - tails[1].z;
		return hang(Math.sqrt(dx * dx + dy * dy + dz * dz), tuned.current.droop * slack * Math.max(0.6, unit)) + 14 * unit;
	};

	const axisOf = ({ feet, id }: Cable, way: Way) => {
		const { axis } = bench.current;
		const dx = feet[other(way)].x - feet[way].x;
		const dy = feet[other(way)].y - feet[way].y;
		const long = Math.sqrt(dx * dx + dy * dy) || 1;
		const ax = (dx / long) * LEAN + SETS[id % SETS.length];
		const ay = (dy / long) * LEAN + 0.08;
		const all = Math.sqrt(ax * ax + ay * ay + 1);
		axis.ax = ax / all;
		axis.ay = ay / all;
		axis.az = 1 / all;
		return axis;
	};

	const placeFeet = (line: Cable) => {
		const { hand, spots, unit } = bench.current;
		for (const way of WAYS) {
			const isInHand = hand?.cable === line && hand.loose === way;
			const spot = spots[way][isInHand ? hand.target : line.seats[way]];
			line.push[way] = 0;
			if (isInHand) Object.assign(line.feet[way], { x: spot?.x ?? hand.x, y: spot?.y ?? hand.y, z: HELD_AT * unit });
			else if (spot) Object.assign(line.feet[way], { x: spot.x, y: spot.y, z: COLLAR * unit });
		}
		for (const way of WAYS) Object.assign(line.feet[way], hand?.cable === line && hand.loose === way && hand.target === NOWHERE ? HELD_AXIS : axisOf(line, way));
		aimTails(line);
	};

	const settle = (line: Cable, rounds: number) => {
		placeFeet(line);
		line.rope.length = lengthOf(line);
		line.rope.damping = 14;
		line.rope.floor = tuned.current.gauge / 2;
		for (let i = 0; i < rounds; i++) swingRope(line.rope, line.tails[0], line.tails[1]);
		seeRope(line.rope, 1, line.tails[0], line.tails[1]);
		line.calm = 0;
		line.isStale = false;
	};

	const makeCable = (seats: [number, number]): Cable => {
		const state = bench.current;
		const used = state.cables.filter((line) => !line.isDropped).map((line) => line.tint);
		const id = state.nextId++;
		const line: Cable = {
			id,
			tint: [0, 1, 2, 3, 4, 5].find((tint) => !used.includes(tint)) ?? id % 6,
			slack: SLACKS[id % SLACKS.length],
			shades: tuned.current.shades[0],
			pulses: 0,
			phase: (id * 0.37) % 1,
			veil: 1,
			seats,
			feet: [newEnd(), newEnd()],
			tails: [newEnd(), newEnd()],
			push: [0, 0],
			rope: makeRope(),
			calm: 0,
			isStale: true,
			isDropped: false,
		};
		state.cables.push(line);
		return line;
	};

	const report = () => {
		const next = bench.current.cables
			.filter(isWhole)
			.map((line): [number, number] => [...line.seats])
			.sort((a, b) => a[0] - b[0]);
		setPatch(next);
		onPatchChange?.(next);
	};

	const tell = (sentence: string) => {
		setSaid(sentence);
		report();
	};

	const letGo = (line: Cable, way: Way) => {
		line.seats[way] = NOWHERE;
		line.isDropped = true;
		if (way === 0) flipRope(line.rope);
	};

	const take = ({ side, index }: Spot, at: Point, isDragging: boolean) => {
		const state = bench.current;
		const here: Way = side === "out" ? 0 : 1;
		const plugged = isDragging && state.cables.find((line) => !line.isDropped && line.seats[here] === index);
		if (plugged) {
			const [out, into] = plugged.seats;
			plugged.seats[here] = NOWHERE;
			state.cables = [...state.cables.filter((line) => line !== plugged), plugged];
			state.hand = { cable: plugged, loose: here, home: index, target: index, isDragging, ...at };
			tell(`${outputs[out]?.label} unplugged from ${inputs[into]}`);
			return;
		}
		const line = makeCable(here ? [NOWHERE, index] : [index, NOWHERE]);
		const spot = state.spots[here][index];
		for (const way of WAYS) Object.assign(line.feet[way], { x: spot.x, y: spot.y, z: COLLAR * state.unit });
		aimTails(line);
		line.rope.length = lengthOf(line);
		layRope(line.rope, line.tails[0], line.tails[1]);
		state.hand = { cable: line, loose: other(here), home: NOWHERE, target: NOWHERE, isDragging, ...at };
	};

	const point = (at: Point) => {
		const { hand, spots, unit } = bench.current;
		if (!hand) return;
		hand.x = at.x;
		hand.y = at.y;
		hand.target = NOWHERE;
		let closest = REACH * unit;
		spots[hand.loose].forEach((spot, i) => {
			const away = Math.hypot(spot.x - at.x, spot.y - at.y);
			if (away >= closest) return;
			closest = away;
			hand.target = i;
		});
		hand.cable.isStale = true;
		jacks.current[SIDES[hand.loose]].forEach((jack, i) => jack?.toggleAttribute("data-near", i === hand.target));
	};

	const release = (target: number) => {
		const state = bench.current;
		const { hand } = state;
		if (!hand) return;
		state.hand = null;
		for (const side of SIDES) for (const jack of jacks.current[side]) jack?.removeAttribute("data-near");
		const { cable: line, loose } = hand;
		if (target === NOWHERE) {
			letGo(line, loose);
			return;
		}
		line.seats[loose] = target;
		line.isStale = true;
		line.push[loose] = -520;
		const news = [`${outputs[line.seats[0]]?.label} patched into ${inputs[line.seats[1]]}`];
		for (const rival of state.cables) {
			const clash = rival !== line && !rival.isDropped ? WAYS.find((way) => rival.seats[way] === line.seats[way]) : undefined;
			if (clash === undefined) continue;
			news.push(`${outputs[rival.seats[0]]?.label} unplugged from ${inputs[rival.seats[1]]}`);
			letGo(rival, clash);
		}
		tell(news.join(", "));
	};

	const disarm = () => {
		if (!armed) return;
		release(NOWHERE);
		setArmed(null);
	};

	const putAway = () => {
		disarm();
		setSaid("Cable put away");
		loop.paint();
	};

	const carry = (line: Cable, way: Way, dt: number) => {
		const { hand, spots, unit } = bench.current;
		const foot = line.feet[way];
		const isInHand = hand?.cable === line && hand.loose === way;
		const spot = spots[way][isInHand ? hand.target : line.seats[way]];
		const aim = spot ?? (isInHand ? hand : foot);
		const rest = (isInHand ? HELD_AT * (spot ? 0.7 : 1) : COLLAR) * unit;
		const reach = 1 - Math.exp(-(isInHand && hand.isDragging ? 42 : 16) * dt);
		const turn = 1 - Math.exp(-18 * dt);
		const axis = spot ? axisOf(line, way) : HELD_AXIS;
		const way0 = Math.abs(aim.x - foot.x) + Math.abs(aim.y - foot.y) + Math.abs(rest - foot.z);
		foot.x += (aim.x - foot.x) * reach;
		foot.y += (aim.y - foot.y) * reach;
		for (let left = dt; left > 0; left -= STEP) {
			const beat = Math.min(left, STEP);
			line.push[way] += (-1500 * (foot.z - rest) - 44 * line.push[way]) * beat;
			foot.z = Math.max(COLLAR * unit * 0.4, foot.z + line.push[way] * beat);
		}
		foot.ax += (axis.ax - foot.ax) * turn;
		foot.ay += (axis.ay - foot.ay) * turn;
		foot.az += (axis.az - foot.az) * turn;
		const long = Math.sqrt(foot.ax * foot.ax + foot.ay * foot.ay + foot.az * foot.az) || 1;
		foot.ax /= long;
		foot.ay /= long;
		foot.az /= long;
		if (way0 > 0.2 || Math.abs(line.push[way]) > 2) line.calm = 0;
	};

	const brush = ({ rope, isDropped }: Cable, from: Point, to: Point) => {
		const { at, from: last } = rope;
		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const way = dx * dx + dy * dy;
		let isTouched = false;
		if (way < 0.01 || isDropped) return isTouched;
		for (let k = 6; k < at.length - 6; k += 3) {
			const t = clamp(((at[k] - from.x) * dx + (at[k + 1] - from.y) * dy) / way, 0, 1);
			const px = from.x + dx * t - at[k];
			const py = from.y + dy * t - at[k + 1];
			const away = Math.sqrt(px * px + py * py);
			if (away > BRUSH) continue;
			const grip = (1 - away / BRUSH) ** 2 * 0.3;
			for (const points of [at, last]) {
				points[k] += clamp(dx, -30, 30) * grip;
				points[k + 1] += clamp(dy, -30, 30) * grip;
			}
			isTouched = true;
		}
		return isTouched;
	};

	const trail = (line: Cable) => {
		const { seen: at } = line.rope;
		const reach = 41 * bench.current.unit;
		const k = at.length - 3;
		const foot = line.feet[line.seats[0] === NOWHERE ? 0 : 1];
		const dx = at[k - 6] - at[k];
		const dy = at[k - 5] - at[k + 1];
		const dz = at[k - 4] - at[k + 2];
		const long = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
		foot.ax = dx / long;
		foot.ay = dy / long;
		foot.az = dz / long;
		foot.x = at[k] - foot.ax * reach;
		foot.y = at[k + 1] - foot.ay * reach;
		foot.z = Math.max(0, at[k + 2] - foot.az * reach);
	};

	const advance = (dt: number) => {
		const state = bench.current;
		const { wobble: sway, speed, gauge, droop: sag, isStill: isFrozen } = tuned.current;
		const { unit, pointer, brushed, eye } = state;
		const isRetuned = state.sag !== sag || state.gauge !== gauge;
		state.sag = sag;
		state.gauge = gauge;
		if (isRetuned) for (const line of state.cables) line.isStale = true;

		if (isFrozen) {
			state.hasBrushed = false;
			state.cables = state.cables.filter((line) => !line.isDropped);
			for (const line of state.cables) if (line.isStale) settle(line, state.hand?.cable === line ? 70 : 280);
			return true;
		}

		const lookX = pointer ? drift(state.width / 2, pointer.x, 0.55) : state.width / 2;
		const lookY = pointer ? drift(state.height / 2, pointer.y, 0.55) : state.height / 2;
		const follow = 1 - Math.exp(-5 * dt);
		eye.x = drift(eye.x, lookX, follow);
		eye.y = drift(eye.y, lookY, follow);
		let isQuiet = Math.abs(lookX - eye.x) + Math.abs(lookY - eye.y) < 0.3;

		if (pointer && state.hasBrushed && !state.hand) for (const line of state.cables) if (brush(line, brushed, pointer)) line.calm = 0;
		state.hasBrushed = pointer !== null;
		if (pointer) {
			brushed.x = pointer.x;
			brushed.y = pointer.y;
		}
		state.owed = Math.min(state.owed + dt, STEP * 10);
		const steps = Math.floor(state.owed / STEP);
		state.owed -= steps * STEP;
		const share = state.owed / STEP;

		const damping = 9.5 - sway * 8.4;
		const radius = gauge / 2;
		const reach = 1 - Math.exp(-12 * dt);
		const turn = dt * speed * 0.45;
		let isGone = false;
		for (const line of state.cables) {
			const { rope, seats, tails } = line;
			if (line.isStale) line.calm = 0;
			line.isStale = false;
			rope.damping = line.isDropped ? 7 : damping;
			rope.floor = radius;
			if (line.isDropped) {
				const anchor = tails[seats[0] === NOWHERE ? 1 : 0];
				isQuiet = false;
				rope.length *= Math.exp(-REEL * dt);
				for (let i = 0; i < steps; i++) swingRope(rope, anchor, null);
				seeRope(rope, share, anchor, null);
				trail(line);
				isGone ||= rope.length < 14 * unit;
				continue;
			}
			carry(line, 0, dt);
			carry(line, 1, dt);
			aimTails(line);
			rope.length = drift(rope.length, lengthOf(line), reach);
			line.phase = (line.phase + turn) % 1;
			if (line.calm > CALM) continue;
			isQuiet = false;
			for (let i = 0; i < steps; i++) swingRope(rope, tails[0], tails[1]);
			seeRope(rope, share, tails[0], tails[1]);
			if (steps > 0) line.calm = rope.speed < 3 ? line.calm + steps : 0;
		}
		if (isGone) state.cables = state.cables.filter((line) => !line.isDropped || line.rope.length > 14 * unit);
		state.clock += dt * speed * 0.55;
		return isQuiet;
	};

	const isOut = ({ seats, feet }: Cable, way: Way) => seats[way] === NOWHERE || feet[way].z > COLLAR * bench.current.unit * 3;

	const paint = (pen: Painter, dt: number) => {
		const state = bench.current;
		const { count, speed, shades, outputs: sources, gauge, isStill: isFrozen, hasPulses, pulse: spot } = tuned.current;
		const { unit, cables, traces, screens, leds, view } = state;
		const isLive = count > 0 && hasPulses;

		view.eyeX = state.eye.x;
		view.eyeY = state.eye.y;
		view.lampX = state.width * 0.24;
		view.lampY = state.height * -0.35;
		view.unit = unit;
		view.gauge = gauge * Math.min(1, unit);
		view.clock = state.clock;
		view.plate = state.plate;
		view.pulse = spot;
		pen.begin(view);
		for (const line of cables) {
			traceRope(line.rope);
			line.shades = shades[line.tint];
			line.pulses = isLive && isWhole(line) ? count : 0;
			line.veil = line.isDropped ? clamp(line.rope.length / (70 * unit), 0, 1) : 1;
			pen.shadow(line);
		}
		pen.shine();
		for (const line of cables) pen.light(line);
		for (let i = 0; i < screens.length; i++) {
			const line = feedOf(cables, 1, i);
			const goal = line ? 1 : 0;
			const trace = (traces[i] ??= { wave: "sine", level: goal, shade: shades[0].trace });
			if (line) {
				trace.wave = sources[line.seats[0]]?.wave ?? "sine";
				trace.shade = line.shades.trace;
			}
			trace.level = isFrozen ? goal : drift(trace.level, goal, 1 - Math.exp(-7 * dt));
			pen.screen(screens[i], trace);
		}
		for (let i = 0; i < leds.length; i++) {
			const line = feedOf(cables, 0, i);
			const beat = line && isLive && speed > 0 ? 0.3 + 0.7 * Math.exp(-4.5 * ((line.phase * count) % 1)) : 0.6;
			pen.led(leds[i], (line?.shades ?? shades[0]).glow, line ? beat : 0);
		}
		for (const line of cables) {
			pen.plug(line, 0, isOut(line, 0));
			pen.plug(line, 1, isOut(line, 1));
			pen.cable(line);
		}
		pen.end();
	};

	const paintMetal = () => {
		const { plate: box, unit, dpr, spots, leds, screens } = bench.current;
		const inPanel = ({ x, y }: Point) => ({ x: x - box.x, y: y - box.y });
		if (!metal.current) return;
		paintPanel(
			metal.current,
			{
				width: box.width,
				height: box.height,
				unit,
				jacks: spots.flatMap((bank, way) => bank.map((spot, i) => ({ ...inPanel(spot), turn: (i * 23 + (way ? 41 : 7)) % 60 }))),
				leds: leds.map(inPanel),
				screens: screens.map((screen) => ({ ...screen, ...inPanel(screen) })),
			},
			dpr,
		);
	};

	const open = (make: (canvas: HTMLCanvasElement) => Painter | null) => {
		const canvas = document.createElement("canvas");
		const { offsetWidth = 1, offsetHeight = 1 } = root.current ?? {};
		sizeCanvas(canvas, offsetWidth, offsetHeight, sharpness());
		canvas.className = "absolute inset-0 size-full opacity-0 transition-opacity duration-300 motion-reduce:transition-none";
		canvas.addEventListener("webglcontextlost", (event) => {
			if (painter.current?.canvas !== canvas) return;
			event.preventDefault();
			painter.current = null;
			Object.assign(canvas.style, { transition: "none", opacity: "0" });
		});
		canvas.addEventListener("webglcontextrestored", () => {
			if (painter.current || !canvas.isConnected) return;
			painter.current = createPainter(canvas);
			setIsLit(false);
			loop.resize();
		});
		painter.current?.canvas.remove();
		painter.current?.close();
		film.current?.append(canvas);
		painter.current = make(canvas);
	};

	const measure = (dpr: number) => {
		const box = root.current;
		const panel = plate.current;
		const state = bench.current;
		if (!box || !panel || box.offsetWidth < 2 || box.offsetHeight < 2) return;
		const placeOf = (node: HTMLElement | null): Box => {
			let x = 0;
			let y = 0;
			for (let step = node; step && step !== box; step = step.offsetParent as HTMLElement | null) {
				x += step.offsetLeft;
				y += step.offsetTop;
			}
			return { x, y, width: node?.offsetWidth ?? 0, height: node?.offsetHeight ?? 0 };
		};
		const middleOf = (node: HTMLElement | null) => {
			const { x, y, width, height } = placeOf(node);
			return { x: x + width / 2, y: y + height / 2 };
		};
		const isFirst = state.width === 0;
		state.eye.x = isFirst ? box.offsetWidth / 2 : (state.eye.x * box.offsetWidth) / state.width;
		state.eye.y = isFirst ? box.offsetHeight / 2 : (state.eye.y * box.offsetHeight) / state.height;
		state.width = box.offsetWidth;
		state.height = box.offsetHeight;
		state.unit = (jacks.current.out[0]?.offsetWidth ?? FULL_JACK) / FULL_JACK;
		state.spots = [outputs.map((_, i) => middleOf(jacks.current.out[i])), inputs.map((_, i) => middleOf(jacks.current.in[i]))];
		state.plate = placeOf(panel);
		state.screens = showLabels ? inputs.map((_, i) => placeOf(glass.current[i])) : [];
		state.leds = outputs.map((_, i) => middleOf(lights.current[i]));
		painter.current?.resize(state.width, state.height, dpr);
		const layout = JSON.stringify([state.width, state.height, dpr, state.spots, state.screens, state.leds]);
		if (layout === state.layout) return;
		state.layout = layout;
		state.dpr = dpr;
		if (!state.isBare) paintMetal();

		if (isFirst) for (const [out, into] of patch) makeCable([out, into]);
		let isShort = false;
		for (const line of state.cables) {
			const missing = WAYS.find((way) => line.seats[way] !== NOWHERE && !state.spots[way][line.seats[way]]);
			if (line.isDropped) continue;
			if (missing !== undefined) {
				letGo(line, missing);
				isShort = true;
				continue;
			}
			const [a, b] = line.tails;
			const before: [End, End] = [{ ...a }, { ...b }];
			placeFeet(line);
			if (isFirst || tuned.current.isStill) {
				line.rope.length = lengthOf(line);
				layRope(line.rope, a, b);
				settle(line, 50);
			} else moveRope(line.rope, before, line.tails);
			if (!tuned.current.isStill) nudgeRope(line.rope, isFirst ? 1.6 : 0.7);
			line.isStale = true;
		}
		if (isShort) report();
	};

	const loop = useAnimationLoop({
		target: root,
		halted: isStill && isLit,
		haltOffscreen: true,
		onResize: ({ dpr }) => measure(dpr),
		onFrame: ({ dt }) => {
			const { cables, traces, width } = bench.current;
			const { count, speed } = tuned.current;
			const pen = painter.current;
			if (width < 2) return false;
			if (bench.current.isBare) {
				bench.current.isBare = false;
				paintMetal();
				return;
			}
			if (!pen) return false;
			const phase = pen.state();
			if (phase === "waiting") return;
			if (phase === "failed") {
				open(createPlainPainter);
				loop.resize();
				return;
			}
			const isQuiet = advance(dt);
			paint(pen, dt);
			if (!isLit) {
				pen.canvas.style.opacity = "1";
				setIsLit(true);
			}
			const isPlaying = count > 0 && speed > 0 && cables.some(isWhole);
			const isFading = traces.some(({ level }) => level > 0.01 && level < 0.99);
			return isQuiet && !isPlaying && !isFading ? false : undefined;
		},
	});

	const look = (event: globalThis.PointerEvent) => {
		if (event.pointerType !== "mouse") return;
		const { hand } = bench.current;
		const at = event.type === "pointerleave" ? null : toLocal(event);
		bench.current.pointer = at;
		if (at && hand && !hand.isDragging) point(at);
		if (!isStill || (at && hand)) loop.paint();
	};

	const start = () => {
		const { offsetWidth = 1, offsetHeight = 1 } = plate.current ?? {};
		open(createPainter);
		if (!painter.current) open(createPlainPainter);
		if (metal.current) openPanel(metal.current, offsetWidth, offsetHeight, sharpness());
		bench.current.isBare = true;
	};

	const latest = useRef({ start, look });
	useLayoutEffect(() => {
		latest.current = { start, look };
	});

	useLayoutEffect(() => {
		const state = bench.current;
		const box = root.current;
		const onLook = (event: globalThis.PointerEvent) => latest.current.look(event);
		box?.addEventListener("pointermove", onLook);
		box?.addEventListener("pointerleave", onLook);
		latest.current.start();
		return () => {
			box?.removeEventListener("pointermove", onLook);
			box?.removeEventListener("pointerleave", onLook);
			const pen = painter.current;
			painter.current = null;
			press.current = null;
			pen?.canvas.remove();
			pen?.close();
			setIsLit(false);
			if (state.hand) letGo(state.hand.cable, state.hand.loose);
			state.hand = null;
		};
	}, [loop]);

	useEffect(() => {
		loop.paint();
	}, [feel.droop, feel.gauge, feel.wobble, feel.speed, feel.count, pulse, shades, reducedMotion, loop]);

	const contents = JSON.stringify([outputs, inputs, showLabels]);
	useEffect(() => {
		loop.resize();
	}, [contents, loop]);

	const onJackDown = (spot: Spot) => (event: PointerEvent<HTMLButtonElement>) => {
		if (!event.isPrimary || event.button !== 0) return;
		isAfterDrag.current = false;
		if (event.isTrusted) event.currentTarget.setPointerCapture(event.pointerId);
		press.current = { spot, pointer: event.pointerId, ...toLocal(event) };
	};

	const onJackMove = (event: PointerEvent<HTMLButtonElement>) => {
		const held = press.current;
		if (held?.pointer !== event.pointerId) return;
		const at = toLocal(event);
		if (!isAfterDrag.current) {
			if (Math.hypot(at.x - held.x, at.y - held.y) < DRAG) return;
			isAfterDrag.current = true;
			disarm();
			take(held.spot, at, true);
		}
		point(at);
		loop.paint();
	};

	const onJackUp = (event: PointerEvent<HTMLButtonElement>) => {
		const { hand } = bench.current;
		if (press.current?.pointer !== event.pointerId) return;
		press.current = null;
		if (!isAfterDrag.current || !hand) return;
		isAfterDrag.current = event.type === "pointerup";
		release(isAfterDrag.current ? hand.target : hand.home);
		loop.paint();
	};

	const onJackClick = (spot: Spot) => (event: MouseEvent<HTMLButtonElement>) => {
		const isEcho = isAfterDrag.current && event.detail > 0;
		isAfterDrag.current = false;
		if (isEcho) return;
		const way: Way = spot.side === "out" ? 0 : 1;
		const at = bench.current.spots[way][spot.index];
		if (!at) return;
		if (armed && armed.side !== spot.side) {
			release(spot.index);
			setArmed(null);
		} else {
			disarm();
			if (armed?.index !== spot.index) {
				take(spot, { x: at.x, y: at.y + (way ? -90 : 90) * bench.current.unit }, false);
				setArmed(spot);
				setSaid(`Cable in hand from ${way ? inputs[spot.index] : outputs[spot.index].label}`);
			}
		}
		loop.paint();
	};

	const onJackFocus = ({ side, index }: Spot) => () => {
		if (!armed || armed.side === side) return;
		point(bench.current.spots[side === "out" ? 0 : 1][index]);
		loop.paint();
	};

	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
		if (event.repeat && event.key === "Enter") event.preventDefault();
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if (event.key === "Escape" && armed) {
			event.preventDefault();
			putAway();
			return;
		}
		const way = WAYS.find((candidate) => jacks.current[SIDES[candidate]].includes(event.target as HTMLButtonElement));
		if (way === undefined) return;
		const index = jacks.current[SIDES[way]].indexOf(event.target as HTMLButtonElement);
		if (event.key === "Delete" || event.key === "Backspace") {
			const line = bench.current.cables.find((candidate) => isWhole(candidate) && candidate.seats[way] === index);
			if (!line) return;
			event.preventDefault();
			const [out, into] = line.seats;
			letGo(line, way);
			tell(`${outputs[out]?.label} unplugged from ${inputs[into]}`);
			loop.paint();
			return;
		}
		const ahead = getComputedStyle(event.currentTarget).direction === "rtl" ? -1 : 1;
		const step = { ArrowLeft: -ahead, ArrowRight: ahead }[event.key];
		const row = { ArrowUp: 0, ArrowDown: 1 }[event.key];
		const bank = jacks.current[SIDES[row ?? way]].filter(Boolean);
		const next = step ? bank[index + step] : row !== undefined && row !== way ? bank[Math.min(index, bank.length - 1)] : null;
		if (!next) return;
		event.preventDefault();
		next.focus();
	};

	const onBlur = (event: FocusEvent<HTMLDivElement>) => {
		if (!armed || !event.relatedTarget || event.currentTarget.contains(event.relatedTarget)) return;
		disarm();
		loop.paint();
	};

	const onPanelClick = ({ target }: MouseEvent<HTMLDivElement>) => {
		if (armed && !(target as HTMLElement).closest("button")) putAway();
	};

	const describe = ({ side, index }: Spot) => {
		const wire = patch.find((pair) => pair[side === "out" ? 0 : 1] === index);
		if (side === "out") return `${outputs[index].label} output, ${wire ? `patched into ${inputs[wire[1]]}` : "free"}`;
		return `${inputs[index]} input, ${wire ? `fed by ${outputs[wire[0]]?.label}` : "free"}`;
	};

	const jack = (spot: Spot) => (
		<button
			type="button"
			ref={(node) => {
				jacks.current[spot.side][spot.index] = node;
			}}
			aria-label={describe(spot)}
			aria-pressed={armed?.side === spot.side && armed.index === spot.index}
			className={cn(
				"relative size-(--jack) shrink-0 cursor-grab touch-none rounded-full outline-0 outline-offset-2 active:cursor-grabbing forced-colors:focus-visible:outline-2 forced-colors:aria-pressed:outline-2",
				"before:absolute before:-inset-[9%] before:rounded-full before:opacity-0 before:transition-opacity before:duration-150",
				"before:shadow-[0_0_0_2px_var(--color-accent),0_0_22px_2px_color-mix(in_oklab,var(--color-accent)_55%,transparent)]",
				"focus-visible:before:opacity-100 aria-pressed:before:opacity-100 data-near:before:opacity-100",
			)}
			onPointerDown={onJackDown(spot)}
			onPointerMove={onJackMove}
			onPointerUp={onJackUp}
			onPointerCancel={onJackUp}
			onClick={onJackClick(spot)}
			onFocus={onJackFocus(spot)}
		/>
	);

	const jackSize = `clamp(30px, min(12.5cqw, 12.5cqh, ${(62 / Math.max(outputs.length, inputs.length, 1)).toFixed(2)}cqw), 76px)`;
	const bank = "relative flex justify-around px-[max(0.75rem,3cqw)]";
	const strip = "flex w-0 flex-1 flex-col items-center gap-[clamp(5px,1.5cqh,10px)]";
	const print = "font-sans text-[clamp(8px,1.5cqmin,11px)] leading-none font-semibold tracking-[0.14em] whitespace-nowrap uppercase";

	return (
		<div
			ref={root}
			role="group"
			aria-label="Patch bay"
			className={cn("relative h-full min-h-64 w-full overflow-hidden select-none [&:dir(rtl)]:p-px", className)}
			onClick={onPanelClick}
			onKeyDown={onKeyDown}
			onBlur={onBlur}
			onContextMenu={ignoreLongPress}
		>
			<div className="absolute inset-0 [container-type:size]">
				<div className="flex size-full items-center justify-center p-[clamp(0.5rem,3cqmin,2.25rem)]" style={{ "--jack": jackSize } as CSSProperties}>
					<div
						ref={plate}
						className="relative flex size-full max-h-150 max-w-272 flex-col justify-between rounded-lg bg-raised py-[clamp(0.6rem,4cqh,1.9rem)] shadow-[0_28px_44px_-22px_rgb(0_0_0/0.6)]"
					>
						<canvas ref={metal} aria-hidden className="pointer-events-none absolute inset-0 size-full rounded-lg" />

						<div role="group" aria-label="Outputs" className={bank}>
							{outputs.map(({ label, wave = "sine" }, index) => (
								<div key={index} className={strip}>
									<span aria-hidden className="flex items-center gap-2 text-ink-mute">
										<svg viewBox="0 0 20 12" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="h-[clamp(8px,1.9cqmin,13px)] w-auto">
											<path d={GLYPHS[wave]} />
										</svg>
										<span
											ref={(node) => {
												lights.current[index] = node;
											}}
											className="size-[clamp(6px,1.2cqmin,9px)]"
										/>
									</span>
									{showLabels && (
										<span aria-hidden className={cn(print, "rounded-[3px] bg-ink px-1.5 py-1 text-surface")}>
											{label}
										</span>
									)}
									{jack({ side: "out", index })}
								</div>
							))}
						</div>

						<div role="group" aria-label="Inputs" className={bank}>
							{inputs.map((label, index) => (
								<div key={index} className={strip}>
									{jack({ side: "in", index })}
									{showLabels && (
										<>
											<span aria-hidden className={cn(print, "text-ink dark:text-ink-dim")}>
												{label}
											</span>
											<span
												aria-hidden
												ref={(node) => {
													glass.current[index] = node;
												}}
												className="h-[calc(var(--jack)*0.52)] w-[calc(var(--jack)*1.5)] max-w-[88%]"
											/>
										</>
									)}
								</div>
							))}
						</div>
					</div>
				</div>
			</div>
			<div ref={film} aria-hidden className="pointer-events-none absolute inset-0" />
			<p aria-live="polite" className="sr-only">
				{said}
			</p>
		</div>
	);
}
