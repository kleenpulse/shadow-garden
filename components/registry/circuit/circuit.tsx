"use client";

import {
	useEffect,
	useLayoutEffect,
	useRef,
	useSyncExternalStore,
} from "react";
import { useAnimationLoop, type Metrics } from "@/hooks/use-animation-loop";

// A circuit board that routes itself. Chips are placed first, then every pin
// grows a trace across a grid, and the gaps are filled with loose traces that
// end in vias. Pulses of light run along the copper.
//
// THE ROUTING. A trace walks the grid in eight directions but thinks in four:
// it has a base axis and may leave it by 45 degrees for a few steps, the way a
// real board jogs around an obstacle. A node belongs to one trace only, and a
// diagonal step claims its cell so that two diagonals can never cross inside
// it. The pins on one side of a chip share the opening moves of their walk, so
// they leave as a bus of parallel lines and only fan out later. Shared moves
// never turn 90 degrees: a bundle that turned together would land on itself.
//
// THE DRAW. The board never changes between rebuilds, so it is painted once
// into a cached layer and a frame is one blit of that layer plus the light on
// top. A second cached layer holds the same copper in the pulse color. The
// pointer shows a soft-edged disc of it, which reads as the copper nearby
// waking up, for the price of one small masked blit.
//
// THE LIGHT. A pulse is a distance along one trace. Its tail is drawn as a few
// chunks of the trace at rising opacity. A
// pulse that reaches a chip may leave again from another pin, which is what
// makes the board look like it is passing a signal along.

export interface CircuitProps {
	/** Grid pitch in px. Smaller cells give a finer, busier board. */
	cellSize?: number;
	/** How much of the board is filled, from 0 to 1. */
	density?: number;
	/** How often a new pulse starts. 0 leaves the board dark. */
	pulseRate?: number;
	/** How fast the pulses travel. 0 holds them where they are. */
	speed?: number;
	/** Length of the tail behind each pulse, in px. */
	trail?: number;
	/** How strong the glow around the light is. */
	glow?: number;
	/** The pointer lights the copper near it and starts pulses there. */
	interactive?: boolean;
	/** The copper at rest. */
	traceColor?: string;
	/** The light that runs along the copper. */
	pulseColor?: string;
	/** The board under the copper. */
	boardColor?: string;
	/** Picks the layout. The same seed and size always give the same board. */
	seed?: number;
	/** Halt the pulses where they are. */
	paused?: boolean;
	/** Show a still board with some of the copper lit. */
	reducedMotion?: boolean;
	className?: string;
}

type RGB = [number, number, number];

interface Trace {
	/** Vertices in CSS px: x0, y0, x1, y1, ... */
	pts: number[];
	/** Distance from the start to each vertex. */
	cum: number[];
	dirs: number[];
	len: number;
	padA: number;
	padB: number;
	/** The chip this trace leaves from, at its start. -1 for a loose trace. */
	chip: number;
}

interface Pad {
	x: number;
	y: number;
}

interface Chip {
	x: number;
	y: number;
	w: number;
	h: number;
	/** Traces that leave from this chip's pins. */
	pins: number[];
}

interface Board {
	cell: number;
	cols: number;
	rows: number;
	ox: number;
	oy: number;
	traces: Trace[];
	pads: Pad[];
	chips: Chip[];
	/** Trace index + 1 for every grid node, 0 where there is no copper. */
	owner: Int32Array;
}

interface Pulse {
	tr: number;
	/** Where on the trace it started, and which way it runs. */
	origin: number;
	dir: 1 | -1;
	/** Distance travelled from the origin. */
	s: number;
	/** Speed in px per second. */
	v: number;
	landed: boolean;
	/** How many more chips it may pass through. */
	hops: number;
}

interface Rows {
	count: number;
	data: Float32Array;
}

interface TrailChunk {
	straight: Rows;
	diagonal: Rows;
	bends: Rows;
}

interface Trails {
	chunks: TrailChunk[];
	count: number;
	backAndFront: Float64Array;
	runs: Float64Array;
}

const DX = [1, 1, 0, -1, -1, -1, 0, 1];
const DY = [0, 1, 1, 1, 0, -1, -1, -1];

const MAX_PULSES = 260;
/** Tail chunks. Opacity steps up from the tail end to the head. */
const CHUNKS = 5;
/** How far the body of a chip reaches past its outer nodes, in cells. */
const BODY = 0.45;
const GLOW_WIDTH = 4;
const CORE_WIDTH = 1.3;
const ROW = 8;
const TURNS = [-2, -1, 1, 2];
const BEND_COLUMNS = 8;
const BEND_ROWS = 4;

export default function Circuit({
	cellSize = 22,
	density = 0.7,
	pulseRate = 1,
	speed = 1,
	trail = 70,
	glow = 1,
	interactive = true,
	traceColor = "#2b2440",
	pulseColor = "#b57bff",
	boardColor = "#0a0810",
	seed = 7,
	paused = false,
	reducedMotion = false,
	className = "",
}: CircuitProps) {
	const rootRef = useRef<HTMLDivElement>(null);
	const canvasRef = useRef<HTMLCanvasElement>(null);
	const drawRef = useRef<((dt: number) => void | false) | null>(null);
	const resizeRef = useRef<((m: Metrics) => void) | null>(null);

	const systemStill = useSyncExternalStore(
		subscribeMotion,
		readMotion,
		readMotionOnServer,
	);
	const still = reducedMotion || systemStill;

	// The frame body reads props through this mirror, so tuning never rebuilds
	// the runtime. Written after commit, never during render.
	const latest = {
		cellSize,
		density,
		pulseRate,
		speed,
		trail,
		glow,
		interactive,
		traceColor,
		pulseColor,
		boardColor,
		seed,
		paused,
		still,
	};
	const live = useRef(latest);
	useLayoutEffect(() => {
		live.current = latest;
	});

	const loop = useAnimationLoop({
		target: rootRef,
		halted: paused || still,
		haltOffscreen: true,
		dpr: "auto",
		// A new size is a new board. Waiting for the drag to settle keeps the
		// layout from reshuffling on every pixel of it.
		resizeDebounceMs: 120,
		onResize: (m) => resizeRef.current?.(m),
		onFrame: ({ dt }) => (drawRef.current ? drawRef.current(dt) : false),
	});

	useEffect(() => {
		const root = rootRef.current;
		const canvas = canvasRef.current;
		if (!root || !canvas) return;
		const ctx = canvas.getContext("2d");
		const base = document.createElement("canvas");
		const bctx = base.getContext("2d");
		const lit = document.createElement("canvas");
		const lctx = lit.getContext("2d");
		const scratch = document.createElement("canvas");
		const sctx = scratch.getContext("2d");
		const spark = document.createElement("canvas");
		spark.width = 64;
		spark.height = 64;
		const kctx = spark.getContext("2d");
		const bends = document.createElement("canvas");
		const ectx = bends.getContext("2d");
		const probe = document.createElement("canvas");
		probe.width = 1;
		probe.height = 1;
		const pctx = probe.getContext("2d", { willReadFrequently: true });
		if (!ctx || !bctx || !lctx || !sctx || !kctx || !ectx || !pctx) return;

		let width = 0;
		let height = 0;
		let dpr = 1;
		let bw = 0;
		let bh = 0;

		let board: Board | null = null;
		const built = { cell: -1, density: -1, seed: -1, w: -1, h: -1 };
		const painted = { trace: "", pulse: "", board: "", stale: true };
		let padHeat = new Float32Array(0);
		let chipHeat = new Float32Array(0);
		const pulses: Pulse[] = [];
		const spares: Pulse[] = [];
		const trails = createTrails();
		const head = { x: 0, y: 0 };
		const relays: { at: number; tr: number; hops: number }[] = [];
		let clock = 0;
		let spawnDebt = 0;
		let wakeDebt = 0;
		let traceW = 1;
		let pulseCss = "#b57bff";

		const pointer = { x: 0, y: 0, inside: false, amt: 0, fresh: 0 };
		let fade: CanvasGradient | null = null;

		const launch = (
			tr: number,
			origin: number,
			dir: 1 | -1,
			hops: number,
		) => {
			if (!board || pulses.length >= MAX_PULSES) return;
			const pulse = spares.pop() ?? ({} as Pulse);
			pulse.tr = tr;
			pulse.origin = origin;
			pulse.dir = dir;
			pulse.s = 0;
			pulse.v = board.cell * (7 + Math.random() * 5);
			pulse.landed = false;
			pulse.hops = hops;
			pulses.push(pulse);
		};

		const launchFromEnd = (tr: number, hops: number) => {
			if (!board) return;
			const t = board.traces[tr];
			// A chip trace usually fires from the chip; a loose one from either end.
			const fromStart = t.chip >= 0 ? Math.random() < 0.75 : Math.random() < 0.5;
			if (fromStart) {
				if (t.padA >= 0) padHeat[t.padA] = 1;
				if (t.chip >= 0) chipHeat[t.chip] = Math.max(chipHeat[t.chip], 0.7);
				launch(tr, 0, 1, hops);
			} else {
				if (t.padB >= 0) padHeat[t.padB] = 1;
				launch(tr, t.len, -1, hops);
			}
		};

		const rebuild = () => {
			const l = live.current;
			board = buildBoard(width, height, l.cellSize, l.density, l.seed);
			built.cell = l.cellSize;
			built.density = l.density;
			built.seed = l.seed;
			built.w = width;
			built.h = height;
			padHeat = new Float32Array(board.pads.length);
			chipHeat = new Float32Array(board.chips.length);
			pulses.length = 0;
			relays.length = 0;
			spawnDebt = 0;
			wakeDebt = 0;
			painted.stale = true;
			// Start mid-flight, so the first frame is not an empty board.
			const n = board.traces.length;
			const warm = Math.min(40, Math.round(n * 0.06 * Math.max(0, l.pulseRate)));
			for (let i = 0; i < warm && n > 0; i++) {
				const tr = (Math.random() * n) | 0;
				launchFromEnd(tr, 2);
				const p = pulses[pulses.length - 1];
				if (p) p.s = Math.random() * board.traces[tr].len;
			}
			padHeat.fill(0);
			chipHeat.fill(0);
		};

		// The copper, into either cached layer. `glowing` paints it in the pulse
		// color on a clear ground; otherwise it is the board at rest.
		const paintCopper = (
			g: CanvasRenderingContext2D,
			b: Board,
			color: string,
			ground: RGB,
			copper: RGB,
			glowing: boolean,
		) => {
			const c = b.cell;
			g.setTransform(1, 0, 0, 1, 0, 0);
			g.globalAlpha = 1;
			g.globalCompositeOperation = "source-over";
			if (glowing) {
				g.clearRect(0, 0, bw, bh);
			} else {
				g.fillStyle = css(ground);
				g.fillRect(0, 0, bw, bh);
			}
			g.setTransform(dpr, 0, 0, dpr, 0, 0);
			g.lineCap = "round";
			g.lineJoin = "round";
			g.strokeStyle = color;
			g.fillStyle = color;

			g.lineWidth = traceW;
			g.beginPath();
			for (const t of b.traces) {
				g.moveTo(t.pts[0], t.pts[1]);
				for (let i = 2; i < t.pts.length; i += 2) g.lineTo(t.pts[i], t.pts[i + 1]);
			}
			g.stroke();

			// Pin legs: a short, thicker stub where each trace leaves its chip.
			g.lineCap = "butt";
			g.lineWidth = traceW * 2.4;
			g.beginPath();
			for (const t of b.traces) {
				if (t.chip < 0 || t.pts.length < 4) continue;
				const dx = t.pts[2] - t.pts[0];
				const dy = t.pts[3] - t.pts[1];
				const d = Math.hypot(dx, dy) || 1;
				const reach = Math.min(d, c * 0.32);
				g.moveTo(t.pts[0], t.pts[1]);
				g.lineTo(t.pts[0] + (dx / d) * reach, t.pts[1] + (dy / d) * reach);
			}
			g.stroke();
			g.lineCap = "round";

			const r = Math.max(2, c * 0.07);
			for (const chip of b.chips) {
				roundedRect(g, chip.x, chip.y, chip.w, chip.h, r);
				if (glowing) {
					g.globalCompositeOperation = "destination-out";
					g.fill();
					g.globalCompositeOperation = "source-over";
				} else {
					g.fillStyle = css(mix(ground, copper, 0.3));
					g.fill();
				}
				g.lineWidth = traceW;
				g.stroke();
				if (glowing) continue;
				// What makes a rectangle read as a part: a pin-one dot and a
				// couple of lines of marking.
				g.fillStyle = color;
				g.beginPath();
				g.arc(chip.x + c * 0.3, chip.y + c * 0.3, Math.max(1, c * 0.07), 0, Math.PI * 2);
				g.fill();
				g.globalAlpha = 0.55;
				g.lineWidth = Math.max(1, traceW * 0.8);
				const mx = chip.x + chip.w * 0.3;
				const my = chip.y + chip.h * 0.5;
				g.beginPath();
				g.moveTo(mx, my - c * 0.12);
				g.lineTo(mx + chip.w * 0.4, my - c * 0.12);
				g.moveTo(mx, my + c * 0.12);
				g.lineTo(mx + chip.w * 0.26, my + c * 0.12);
				g.stroke();
				g.globalAlpha = 1;
			}

			// Vias: a ring with the board showing through the hole.
			const pr = c * 0.2;
			g.lineWidth = traceW;
			for (const pad of b.pads) {
				g.beginPath();
				g.arc(pad.x, pad.y, pr, 0, Math.PI * 2);
				if (glowing) {
					g.globalCompositeOperation = "destination-out";
					g.fill();
					g.globalCompositeOperation = "source-over";
				} else {
					g.fillStyle = css(ground);
					g.fill();
				}
				g.stroke();
			}
		};

		const paintLayers = () => {
			const l = live.current;
			if (!board) return;
			const ground = readColor(pctx, l.boardColor, "#0a0810");
			const copper = readColor(pctx, l.traceColor, "#2b2440");
			const light = readColor(pctx, l.pulseColor, "#b57bff");
			pulseCss = css(light);
			traceW = Math.max(1, Math.min(3, board.cell * 0.085));
			if (base.width !== bw || base.height !== bh) {
				base.width = bw;
				base.height = bh;
				lit.width = bw;
				lit.height = bh;
			}
			paintCopper(bctx, board, css(copper), ground, copper, false);
			paintCopper(lctx, board, pulseCss, ground, light, true);

			// The head of a pulse: a hot core that falls off into the pulse color.
			const hot = mix(light, [255, 255, 255], 0.75);
			kctx.clearRect(0, 0, 64, 64);
			const grad = kctx.createRadialGradient(32, 32, 0, 32, 32, 32);
			grad.addColorStop(0, `rgba(${hot[0]},${hot[1]},${hot[2]},1)`);
			grad.addColorStop(0.16, `rgba(${light[0]},${light[1]},${light[2]},0.85)`);
			grad.addColorStop(0.45, `rgba(${light[0]},${light[1]},${light[2]},0.22)`);
			grad.addColorStop(1, `rgba(${light[0]},${light[1]},${light[2]},0)`);
			kctx.fillStyle = grad;
			kctx.fillRect(0, 0, 64, 64);
			paintBends(ectx, traceW * dpr, pulseCss);

			painted.trace = l.traceColor;
			painted.pulse = l.pulseColor;
			painted.board = l.boardColor;
			painted.stale = false;
		};

		// Start a pair of pulses on the copper nearest the pointer, running away
		// from it in both directions.
		const wake = (b: Board) => {
			for (let tries = 0; tries < 8; tries++) {
				const a = Math.random() * Math.PI * 2;
				const d = Math.sqrt(Math.random()) * b.cell * 2.4;
				const gx = Math.round((pointer.x + Math.cos(a) * d - b.ox) / b.cell);
				const gy = Math.round((pointer.y + Math.sin(a) * d - b.oy) / b.cell);
				if (gx < 0 || gy < 0 || gx >= b.cols || gy >= b.rows) continue;
				const own = b.owner[gy * b.cols + gx];
				if (own === 0) continue;
				const t = b.traces[own - 1];
				const at = nearestOn(t, pointer.x, pointer.y);
				launch(own - 1, at, 1, 1);
				launch(own - 1, at, -1, 1);
				return;
			}
		};

		const draw = (dt: number): void | false => {
			const l = live.current;
			if (width < 2 || height < 2) return;
			if (
				!board ||
				!Object.is(built.cell, l.cellSize) ||
				!Object.is(built.density, l.density) ||
				!Object.is(built.seed, l.seed) ||
				built.w !== width ||
				built.h !== height
			) {
				rebuild();
			}
			if (
				painted.stale ||
				painted.trace !== l.traceColor ||
				painted.pulse !== l.pulseColor ||
				painted.board !== l.boardColor
			) {
				paintLayers();
			}
			const b = board;
			if (!b) return;

			const frozen = l.paused || l.still;
			const step = frozen ? 0 : dt * Math.max(0, l.speed);
			const trailLen = Math.max(1, l.trail);
			const glowAmt = Math.max(0, l.glow);
			clock += step;

			const awake = l.interactive && !frozen && pointer.inside;
			pointer.amt += ((awake ? 1 : 0) - pointer.amt) * (1 - Math.exp(-dt * 8));
			pointer.fresh = Math.max(0, pointer.fresh - dt);

			if (!frozen) {
				const n = b.traces.length;
				if (n > 0) {
					spawnDebt += step * Math.max(0, l.pulseRate) * (0.25 + n * 0.07);
					while (spawnDebt >= 1) {
						spawnDebt -= 1;
						launchFromEnd((Math.random() * n) | 0, 2);
					}
					if (awake) {
						// A moving pointer stirs up far more than a resting one.
						wakeDebt += dt * (pointer.fresh > 0 ? 12 : 2);
						while (wakeDebt >= 1) {
							wakeDebt -= 1;
							wake(b);
						}
					}
				}

				for (let i = relays.length - 1; i >= 0; i--) {
					if (relays[i].at > clock) continue;
					const relay = relays[i];
					relays[i] = relays[relays.length - 1];
					relays.pop();
					launch(relay.tr, 0, 1, relay.hops);
				}

				for (let i = pulses.length - 1; i >= 0; i--) {
					const p = pulses[i];
					const t = b.traces[p.tr];
					p.s += p.v * step;
					const head = p.origin + p.dir * p.s;
					if (!p.landed && (p.dir > 0 ? head >= t.len : head <= 0)) {
						p.landed = true;
						const pad = p.dir > 0 ? t.padB : t.padA;
						if (pad >= 0) padHeat[pad] = 1;
						if (p.dir < 0 && t.chip >= 0) {
							chipHeat[t.chip] = 1;
							const pins = b.chips[t.chip].pins;
							if (p.hops > 0 && pins.length > 1 && Math.random() < 0.6) {
								let next = pins[(Math.random() * pins.length) | 0];
								if (next === p.tr) next = pins[(pins.indexOf(next) + 1) % pins.length];
								relays.push({
									at: clock + 0.08 + Math.random() * 0.22,
									tr: next,
									hops: p.hops - 1,
								});
							}
						}
					}
					const tail = p.origin + p.dir * Math.max(0, p.s - trailLen);
					if (p.dir > 0 ? tail >= t.len : tail <= 0) {
						pulses[i] = pulses[pulses.length - 1];
						pulses.pop();
						spares.push(p);
					}
				}

				const cool = Math.exp(-dt * 3.2);
				for (let i = 0; i < padHeat.length; i++) padHeat[i] *= cool;
				for (let i = 0; i < chipHeat.length; i++) chipHeat[i] *= cool;
			}

			ctx.setTransform(1, 0, 0, 1, 0, 0);
			ctx.globalCompositeOperation = "source-over";
			ctx.globalAlpha = 1;
			ctx.drawImage(base, 0, 0);

			if (l.still) {
				// No motion to show, so show the state instead: one trace in six
				// is simply lit.
				ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
				ctx.globalCompositeOperation = "lighter";
				ctx.lineCap = "round";
				ctx.lineJoin = "round";
				ctx.strokeStyle = pulseCss;
				ctx.beginPath();
				for (let i = 0; i < b.traces.length; i += 6) {
					tracePath(ctx, b.traces[i], 0, b.traces[i].len);
				}
				if (glowAmt > 0) {
					ctx.globalAlpha = Math.min(1, 0.14 * glowAmt);
					ctx.lineWidth = traceW * 4;
					ctx.stroke();
				}
				ctx.globalAlpha = 0.7;
				ctx.lineWidth = traceW * 1.2;
				ctx.stroke();
				ctx.globalAlpha = 1;
				ctx.globalCompositeOperation = "source-over";
				return;
			}

			if (pointer.amt > 0.01) {
				const reach = Math.min(260, b.cell * 5);
				const size = Math.max(2, Math.ceil(reach * 2 * dpr));
				if (scratch.width !== size || !fade) {
					scratch.width = size;
					scratch.height = size;
					fade = sctx.createRadialGradient(
						size / 2,
						size / 2,
						0,
						size / 2,
						size / 2,
						size / 2,
					);
					fade.addColorStop(0, "rgba(0,0,0,1)");
					fade.addColorStop(0.4, "rgba(0,0,0,0.55)");
					fade.addColorStop(1, "rgba(0,0,0,0)");
				}
				const sx = Math.round(pointer.x * dpr - size / 2);
				const sy = Math.round(pointer.y * dpr - size / 2);
				sctx.setTransform(1, 0, 0, 1, 0, 0);
				sctx.globalCompositeOperation = "source-over";
				sctx.clearRect(0, 0, size, size);
				sctx.drawImage(lit, -sx, -sy);
				sctx.globalCompositeOperation = "destination-in";
				sctx.fillStyle = fade;
				sctx.fillRect(0, 0, size, size);
				ctx.globalCompositeOperation = "lighter";
				ctx.globalAlpha = 0.6 * pointer.amt;
				ctx.drawImage(scratch, sx, sy);
			}

			ctx.globalCompositeOperation = "lighter";
			ctx.fillStyle = pulseCss;
			ctx.strokeStyle = pulseCss;
			collectTrails(trails, b.traces, pulses, trailLen, traceW);
			paintTrails(ctx, trails.chunks, bends, dpr, glowAmt);

			const headR = traceW * 2.2 + b.cell * 0.38 * glowAmt;
			for (let i = 0; i < pulses.length; i++) {
				const p = pulses[i];
				const t = b.traces[p.tr];
				const raw = p.origin + p.dir * p.s;
				const over = p.dir > 0 ? raw - t.len : -raw;
				const alpha = over > 0 ? 1 - over / trailLen : 1;
				if (alpha <= 0) continue;
				pointAt(t, clamp(raw, 0, t.len), head);
				ctx.globalAlpha = alpha;
				ctx.drawImage(spark, head.x - headR, head.y - headR, headR * 2, headR * 2);
			}
			if (glowAmt > 0) {
				const glowR = b.cell * 0.7;
				for (let i = 0; i < padHeat.length; i++) {
					const heat = padHeat[i];
					if (heat < 0.02) continue;
					const pad = b.pads[i];
					ctx.globalAlpha = Math.min(1, heat * 0.5 * glowAmt);
					ctx.drawImage(spark, pad.x - glowR, pad.y - glowR, glowR * 2, glowR * 2);
				}
			}

			const padR = b.cell * 0.2;
			ctx.lineWidth = traceW * 1.2;
			for (let i = 0; i < padHeat.length; i++) {
				const heat = padHeat[i];
				if (heat < 0.02) continue;
				const pad = b.pads[i];
				ctx.globalAlpha = heat;
				ctx.beginPath();
				ctx.arc(pad.x, pad.y, padR, 0, Math.PI * 2);
				ctx.stroke();
			}

			const chipR = Math.max(2, b.cell * 0.07);
			for (let i = 0; i < chipHeat.length; i++) {
				const heat = chipHeat[i];
				if (heat < 0.02) continue;
				const chip = b.chips[i];
				roundedRect(ctx, chip.x, chip.y, chip.w, chip.h, chipR);
				ctx.globalAlpha = heat * 0.1;
				ctx.fill();
				ctx.globalAlpha = heat * 0.9;
				ctx.stroke();
			}

			ctx.globalAlpha = 1;
			ctx.globalCompositeOperation = "source-over";
		};

		const resize = (m: Metrics) => {
			width = m.width;
			height = m.height;
			dpr = m.dpr;
			bw = m.bufferWidth;
			bh = m.bufferHeight;
			canvas.width = bw;
			canvas.height = bh;
			painted.stale = true;
		};

		drawRef.current = draw;
		resizeRef.current = resize;

		// A background usually sits behind other content, which would swallow
		// pointer events bound to the canvas. So the pointer is read from the
		// window and placed against the canvas's own box.
		const onMove = (e: PointerEvent) => {
			const rect = root.getBoundingClientRect();
			const x = e.clientX - rect.left;
			const y = e.clientY - rect.top;
			const inside = x >= 0 && y >= 0 && x <= rect.width && y <= rect.height;
			pointer.inside = inside;
			if (!inside) return;
			pointer.x = x;
			pointer.y = y;
			pointer.fresh = 0.25;
		};
		const onGone = () => {
			pointer.inside = false;
		};
		const onUp = (e: PointerEvent) => {
			// A finger that lifts has no hover to leave behind.
			if (e.pointerType !== "mouse") pointer.inside = false;
		};
		const doc = document.documentElement;
		window.addEventListener("pointermove", onMove, { passive: true });
		window.addEventListener("pointerup", onUp, { passive: true });
		window.addEventListener("pointercancel", onGone, { passive: true });
		window.addEventListener("blur", onGone);
		doc.addEventListener("pointerleave", onGone);

		// The host's own setup ran before this effect and found the refs empty.
		loop.resize();
		loop.start();

		return () => {
			drawRef.current = null;
			resizeRef.current = null;
			window.removeEventListener("pointermove", onMove);
			window.removeEventListener("pointerup", onUp);
			window.removeEventListener("pointercancel", onGone);
			window.removeEventListener("blur", onGone);
			doc.removeEventListener("pointerleave", onGone);
			// Hand the offscreen memory back now rather than at the next GC:
			// Safari caps total canvas memory per page, and previews come and go.
			for (const c of [base, lit, scratch, spark, bends, probe]) {
				c.width = 0;
				c.height = 0;
			}
		};
	}, [loop]);

	// Tuning while halted still repaints: a paused board shows a new color or a
	// new layout at once.
	useEffect(() => {
		loop.paint();
	}, [
		loop,
		cellSize,
		density,
		pulseRate,
		speed,
		trail,
		glow,
		interactive,
		traceColor,
		pulseColor,
		boardColor,
		seed,
		paused,
		still,
	]);

	return (
		<div
			ref={rootRef}
			aria-hidden="true"
			className={`relative h-full w-full overflow-hidden ${className}`.trim()}
		>
			<canvas ref={canvasRef} className="absolute inset-0 block size-full" />
		</div>
	);
}

/** Lay out a board for a box of the given size, in CSS px. */
function buildBoard(
	width: number,
	height: number,
	cellIn: number,
	densityIn: number,
	seed: number,
): Board {
	const cell = clamp(Number.isFinite(cellIn) ? cellIn : 22, 8, 96);
	const density = clamp(Number.isFinite(densityIn) ? densityIn : 0.7, 0, 1);
	// One node of bleed on every side, so copper runs off the edge instead of
	// stopping short of it.
	const cols = Math.ceil(width / cell) + 3;
	const rows = Math.ceil(height / cell) + 3;
	const ox = (width - (cols - 1) * cell) / 2;
	const oy = (height - (rows - 1) * cell) / 2;
	const rand = mulberry32(Math.round(seed) * 7919 + cols * 131 + rows);

	const occ = new Uint8Array(cols * rows);
	const diag = new Uint8Array(cols * rows);
	const owner = new Int32Array(cols * rows);
	const traces: Trace[] = [];
	const pads: Pad[] = [];
	const chips: Chip[] = [];
	const reach = Math.max(cols, rows) * 0.5;

	const free = (x: number, y: number, d: number): boolean => {
		const nx = x + DX[d];
		const ny = y + DY[d];
		if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) return false;
		if (occ[ny * cols + nx]) return false;
		if (d & 1 && diag[Math.min(y, ny) * cols + Math.min(x, nx)]) return false;
		return true;
	};

	// Walk from a node and claim every node on the way. `script` is the shared
	// opening of a pin bundle: offsets from the base direction, one per step.
	const route = (
		sx: number,
		sy: number,
		baseIn: number,
		script: number[] | null,
		steps: number,
	): number[] => {
		const path = [sx, sy];
		occ[sy * cols + sx] = 1;
		let x = sx;
		let y = sy;
		let base = baseIn;
		let cur = baseIn;
		let side = 0;
		let jog = 0;
		for (let i = 0; i < steps; i++) {
			if (script && i < script.length) {
				if (script[i] !== 0) side = script[i];
				cur = (base + script[i] + 8) & 7;
			} else if (cur === base) {
				if (rand() < 0.2) {
					side = rand() < 0.5 ? 1 : -1;
					cur = (base + side + 8) & 7;
					jog = 1 + ((rand() * 3) | 0);
				}
			} else if (--jog <= 0) {
				// Coming off a jog: either back to the old axis, or on round to
				// the next one, which makes the jog half of a 90 degree turn.
				if (rand() < 0.3) base = (base + side * 2 + 8) & 7;
				cur = base;
			}
			let d = cur;
			if (!free(x, y, d)) {
				const a = (cur + 1) & 7;
				const b = (cur + 7) & 7;
				const first = rand() < 0.5 ? a : b;
				const second = first === a ? b : a;
				if (free(x, y, first)) d = first;
				else if (free(x, y, second)) d = second;
				else break;
				if ((d & 1) === 0) {
					base = d;
					jog = 0;
				} else {
					if (((base + 1) & 7) !== d && ((base + 7) & 7) !== d) {
						base = (d + (rand() < 0.5 ? 1 : 7)) & 7;
					}
					side = ((base + 1) & 7) === d ? 1 : -1;
					jog = 1 + ((rand() * 2) | 0);
				}
				cur = d;
			}
			const nx = x + DX[d];
			const ny = y + DY[d];
			if (d & 1) diag[Math.min(y, ny) * cols + Math.min(x, nx)] = 1;
			occ[ny * cols + nx] = 1;
			x = nx;
			y = ny;
			path.push(x, y);
		}
		return path;
	};

	const addPad = (gx: number, gy: number): number => {
		pads.push({ x: ox + gx * cell, y: oy + gy * cell });
		return pads.length - 1;
	};

	// Turn a walk into a trace. `lead` is an extra first vertex, used to start a
	// pin's trace on the edge of its chip instead of one node out.
	const commit = (
		path: number[],
		chip: number,
		lead: [number, number] | null,
	): number => {
		const n = path.length / 2;
		const index = traces.length;
		const pts: number[] = lead ? [lead[0], lead[1]] : [];
		for (let i = 0; i < n; i++) {
			const x = path[i * 2];
			const y = path[i * 2 + 1];
			owner[y * cols + x] = index + 1;
			if (i > 0 && i < n - 1) {
				// Keep only the corners.
				const ax = x - path[i * 2 - 2];
				const ay = y - path[i * 2 - 1];
				const bx = path[i * 2 + 2] - x;
				const by = path[i * 2 + 3] - y;
				if (ax === bx && ay === by) continue;
			}
			pts.push(ox + x * cell, oy + y * cell);
		}
		const cum = [0];
		for (let i = 2; i < pts.length; i += 2) {
			cum.push(
				cum[cum.length - 1] +
					Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]),
			);
		}
		const dirs: number[] = [];
		for (let i = 2; i < pts.length; i += 2) {
			const angle = Math.atan2(pts[i + 1] - pts[i - 1], pts[i] - pts[i - 2]);
			dirs.push((Math.round((angle * 4) / Math.PI) + 8) & 7);
		}
		traces.push({
			pts,
			cum,
			dirs,
			len: cum[cum.length - 1],
			padA: chip < 0 ? addPad(path[0], path[1]) : -1,
			padB: n > 1 || chip < 0 ? addPad(path[path.length - 2], path[path.length - 1]) : -1,
			chip,
		});
		return index;
	};

	const area = cols * rows;

	const wanted = Math.round((area / 420) * (0.35 + density));
	for (let c = 0; c < wanted; c++) {
		for (let attempt = 0; attempt < 12; attempt++) {
			const flat = rand() < 0.6;
			const long = 3 + ((rand() * 4) | 0);
			const short = 2 + ((rand() * 2) | 0);
			const w = flat ? long : short;
			const h = flat ? short : long;
			if (cols - w - 5 <= 0 || rows - h - 5 <= 0) break;
			const x0 = 3 + ((rand() * (cols - w - 5)) | 0);
			const y0 = 3 + ((rand() * (rows - h - 5)) | 0);
			const x1 = x0 + w - 1;
			const y1 = y0 + h - 1;
			let clear = true;
			for (let y = y0 - 2; y <= y1 + 2 && clear; y++) {
				for (let x = x0 - 2; x <= x1 + 2; x++) {
					if (occ[y * cols + x]) {
						clear = false;
						break;
					}
				}
			}
			if (!clear) continue;

			// The body, and the two sides without pins, so nothing hugs them.
			for (let y = y0; y <= y1; y++) {
				for (let x = x0; x <= x1; x++) occ[y * cols + x] = 1;
			}
			if (flat) {
				for (let y = y0; y <= y1; y++) {
					occ[y * cols + x0 - 1] = 1;
					occ[y * cols + x1 + 1] = 1;
				}
			} else {
				for (let x = x0; x <= x1; x++) {
					occ[(y0 - 1) * cols + x] = 1;
					occ[(y1 + 1) * cols + x] = 1;
				}
			}

			const chip: Chip = {
				x: ox + (x0 - BODY) * cell,
				y: oy + (y0 - BODY) * cell,
				w: (w - 1 + BODY * 2) * cell,
				h: (h - 1 + BODY * 2) * cell,
				pins: [],
			};
			const chipIndex = chips.length;
			chips.push(chip);

			// Each side: [first pin x, first pin y, step x, step y, direction out].
			const sides: [number, number, number, number, number][] = flat
				? [
						[x0, y0 - 1, 1, 0, 6],
						[x0, y1 + 1, 1, 0, 2],
					]
				: [
						[x0 - 1, y0, 0, 1, 4],
						[x1 + 1, y0, 0, 1, 0],
					];
			// Claim every pin first, so one pin's trace cannot run through the
			// next pin's node.
			for (const [px, py, sx, sy] of sides) {
				for (let i = 0; i < long; i++) occ[(py + sy * i) * cols + px + sx * i] = 1;
			}
			for (const [px, py, sx, sy, out] of sides) {
				const opening = 2 + ((rand() * 5) | 0);
				const script: number[] = [];
				if (rand() < 0.7) {
					const turn = rand() < 0.5 ? 1 : -1;
					const at = 1 + ((rand() * opening) | 0);
					const run = 1 + ((rand() * 2) | 0);
					for (let i = 0; i < opening + run; i++) {
						script.push(i >= at && i < at + run ? turn : 0);
					}
				} else {
					for (let i = 0; i < opening; i++) script.push(0);
				}
				for (let i = 0; i < long; i++) {
					if (rand() < 0.15) continue;
					const gx = px + sx * i;
					const gy = py + sy * i;
					const steps = script.length + ((rand() * reach) | 0);
					const path = route(gx, gy, out, script, steps);
					const lead: [number, number] = [
						ox + (gx - DX[out] * (1 - BODY)) * cell,
						oy + (gy - DY[out] * (1 - BODY)) * cell,
					];
					chip.pins.push(commit(path, chipIndex, lead));
				}
			}
			break;
		}
	}

	const loose = Math.round(area * density * 0.09);
	for (let i = 0; i < loose; i++) {
		const x = (rand() * cols) | 0;
		const y = (rand() * rows) | 0;
		if (occ[y * cols + x]) continue;
		const base = ((rand() * 4) | 0) * 2;
		const steps = 3 + ((rand() * rand() * reach) | 0);
		const path = route(x, y, base, null, steps);
		// A walk that went nowhere is left as a bare via now and then.
		if (path.length < 4) {
			if (rand() < 0.25) addPad(x, y);
			continue;
		}
		commit(path, -1, null);
	}

	return { cell, cols, rows, ox, oy, traces, pads, chips, owner };
}

/** Add the part of a trace between two distances to the current path. */
function tracePath(
	g: CanvasRenderingContext2D,
	t: Trace,
	from: number,
	to: number,
) {
	const { pts, cum } = t;
	const last = cum.length - 1;
	let i = 0;
	while (i < last - 1 && cum[i + 1] <= from) i++;
	const span = cum[i + 1] - cum[i] || 1;
	const k = (from - cum[i]) / span;
	g.moveTo(
		pts[i * 2] + (pts[i * 2 + 2] - pts[i * 2]) * k,
		pts[i * 2 + 1] + (pts[i * 2 + 3] - pts[i * 2 + 1]) * k,
	);
	while (i < last && cum[i + 1] < to) {
		i++;
		g.lineTo(pts[i * 2], pts[i * 2 + 1]);
	}
	if (i >= last) return;
	const tail = cum[i + 1] - cum[i] || 1;
	const j = (to - cum[i]) / tail;
	g.lineTo(
		pts[i * 2] + (pts[i * 2 + 2] - pts[i * 2]) * j,
		pts[i * 2 + 1] + (pts[i * 2 + 3] - pts[i * 2 + 1]) * j,
	);
}

/** The point at a distance along a trace. */
function pointAt(t: Trace, at: number, out: { x: number; y: number }) {
	const { pts, cum } = t;
	const last = cum.length - 1;
	if (last < 1) {
		out.x = pts[0];
		out.y = pts[1];
		return;
	}
	let i = 0;
	while (i < last - 1 && cum[i + 1] <= at) i++;
	const span = cum[i + 1] - cum[i] || 1;
	const k = clamp((at - cum[i]) / span, 0, 1);
	out.x = pts[i * 2] + (pts[i * 2 + 2] - pts[i * 2]) * k;
	out.y = pts[i * 2 + 1] + (pts[i * 2 + 3] - pts[i * 2 + 1]) * k;
}

function createRows(): Rows {
	return { count: 0, data: new Float32Array(ROW * 64) };
}

function createTrails(): Trails {
	return {
		chunks: Array.from({ length: CHUNKS }, () => ({
			straight: createRows(),
			diagonal: createRows(),
			bends: createRows(),
		})),
		count: 0,
		backAndFront: new Float64Array(MAX_PULSES * 2),
		runs: new Float64Array(MAX_PULSES * 2),
	};
}

function addRow(rows: Rows): number {
	const at = rows.count * ROW;
	if (at === rows.data.length) {
		const grown = new Float32Array(at * 2);
		grown.set(rows.data);
		rows.data = grown;
	}
	rows.count++;
	return at;
}

function collectTrails(
	trails: Trails,
	traces: Trace[],
	pulses: Pulse[],
	trailLen: number,
	traceW: number,
) {
	for (const { straight, diagonal, bends } of trails.chunks) {
		straight.count = 0;
		diagonal.count = 0;
		bends.count = 0;
	}
	for (let i = 0; i < pulses.length; i++) {
		if (!isFirstOnItsTrace(pulses, i)) continue;
		const t = traces[pulses[i].tr];
		gatherTrails(trails, t, pulses, i, trailLen);
		for (let n = 0; n < CHUNKS; n++) {
			const runs = mergeRuns(trails, n);
			for (let run = 0; run < runs; run++) collectRun(trails, n, t, run, traceW);
		}
	}
}

function isFirstOnItsTrace(pulses: Pulse[], i: number): boolean {
	for (let k = 0; k < i; k++) if (pulses[k].tr === pulses[i].tr) return false;
	return true;
}

function gatherTrails(
	trails: Trails,
	t: Trace,
	pulses: Pulse[],
	first: number,
	trailLen: number,
) {
	const { backAndFront } = trails;
	trails.count = 0;
	for (let i = first; i < pulses.length; i++) {
		const p = pulses[i];
		if (p.tr !== pulses[first].tr) continue;
		const front = clamp(p.origin + p.dir * p.s, 0, t.len);
		const back = clamp(p.origin + p.dir * Math.max(0, p.s - trailLen), 0, t.len);
		if (Math.abs(front - back) < 0.05) continue;
		backAndFront[trails.count * 2] = back;
		backAndFront[trails.count * 2 + 1] = front;
		trails.count++;
	}
}

function mergeRuns({ backAndFront, runs, count }: Trails, n: number): number {
	for (let i = 0; i < count; i++) {
		const back = backAndFront[i * 2];
		const size = (backAndFront[i * 2 + 1] - back) / CHUNKS;
		const a = back + size * n;
		const b = back + size * (n + 1);
		const from = Math.min(a, b);
		let k = i * 2;
		for (; k > 0 && runs[k - 2] > from; k -= 2) {
			runs[k] = runs[k - 2];
			runs[k + 1] = runs[k - 1];
		}
		runs[k] = from;
		runs[k + 1] = Math.max(a, b);
	}
	let merged = 0;
	for (let i = 0; i < count; i++) {
		const from = runs[i * 2];
		const to = runs[i * 2 + 1];
		if (merged > 0 && from <= runs[merged * 2 - 1]) {
			runs[merged * 2 - 1] = Math.max(runs[merged * 2 - 1], to);
			continue;
		}
		runs[merged * 2] = from;
		runs[merged * 2 + 1] = to;
		merged++;
	}
	return merged;
}

function collectRun(trails: Trails, n: number, t: Trace, run: number, traceW: number) {
	const { pts, cum, dirs } = t;
	const { straight, diagonal, bends } = trails.chunks[n];
	const last = dirs.length - 1;
	const to = trails.runs[run * 2 + 1];
	let at = trails.runs[run * 2];
	let i = 0;
	while (i < last && cum[i + 1] <= at) i++;
	while (at < to) {
		const end = i < last ? Math.min(to, cum[i + 1]) : to;
		const turn = litTurn(trails, t, i + 1);
		const bars = dirs[i] & 1 ? diagonal : straight;
		const row = addRow(bars);
		bars.data[row] = at;
		bars.data[row + 1] = end;
		placeBar(bars.data, row, t, i, litTurn(trails, t, i), turn, traceW);
		at = end;
		if (at < cum[i + 1]) continue;
		if (turn !== 0) {
			const k = addRow(bends);
			bends.data[k] = pts[i * 2 + 2];
			bends.data[k + 1] = pts[i * 2 + 3];
			bends.data[k + 2] = dirs[i] * 4 + (turn < 0 ? turn + 2 : turn + 1);
		}
		i++;
	}
}

function litTurn({ backAndFront, count }: Trails, { cum, dirs }: Trace, corner: number): number {
	if (corner < 1 || corner >= dirs.length) return 0;
	for (let k = 0; k < count * 2; k += 2) {
		const back = backAndFront[k] - cum[corner];
		const front = backAndFront[k + 1] - cum[corner];
		if (back * front < 0) return ((dirs[corner] - dirs[corner - 1] + 12) & 7) - 4;
	}
	return 0;
}

function placeBar(
	data: Float32Array,
	row: number,
	t: Trace,
	i: number,
	before: number,
	after: number,
	traceW: number,
) {
	const from = data[row];
	const to = data[row + 1];
	const d = t.dirs[i];
	const x = t.pts[i * 2];
	const y = t.pts[i * 2 + 1];
	const diagonal = (d & 1) === 1;
	const flat = (d & 2) === 0;
	const u = diagonal ? (x + y) * Math.SQRT1_2 : x;
	const v = diagonal ? (y - x) * Math.SQRT1_2 : y;
	for (let layer = 0; layer < 2; layer++) {
		const half = (traceW * (layer === 0 ? GLOW_WIDTH : CORE_WIDTH)) / 2;
		const low = Math.max(from, t.cum[i] + cutOfTurn(before) * half);
		const high = Math.min(to, t.cum[i + 1] - cutOfTurn(after) * half);
		const run = Math.max(0, high - low);
		const reach = d < 4 ? low - t.cum[i] : t.cum[i] - high;
		const k = row + layer * 4;
		data[k] = flat ? u + reach : u - half;
		data[k + 1] = flat ? v - half : v + reach;
		data[k + 2] = flat ? run : half * 2;
		data[k + 3] = flat ? half * 2 : run;
	}
}

function cutOfTurn(turn: number): number {
	if (turn === 0) return 0;
	return Math.abs(turn) === 1 ? Math.SQRT2 - 1 : 1;
}

function paintTrails(
	g: CanvasRenderingContext2D,
	chunks: TrailChunk[],
	bends: HTMLCanvasElement,
	dpr: number,
	glow: number,
) {
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	for (let n = 0; n < CHUNKS; n++) fillTrail(g, chunks[n].straight, n, glow);
	const turned = dpr * Math.SQRT1_2;
	g.setTransform(turned, turned, -turned, turned, 0, 0);
	for (let n = 0; n < CHUNKS; n++) fillTrail(g, chunks[n].diagonal, n, glow);
	g.setTransform(dpr, 0, 0, dpr, 0, 0);
	for (let n = 0; n < CHUNKS; n++) stampBends(g, chunks[n].bends, bends, n, dpr, glow);
}

function coreAlpha(n: number): number {
	const f = (n + 1) / CHUNKS;
	return f * f;
}

function glowAlpha(n: number, glow: number): number {
	return Math.min(1, 0.16 * coreAlpha(n) * glow);
}

function fillTrail(g: CanvasRenderingContext2D, bars: Rows, n: number, glow: number) {
	if (bars.count === 0) return;
	if (glow > 0) {
		g.globalAlpha = glowAlpha(n, glow);
		fillBars(g, bars, 0);
	}
	g.globalAlpha = coreAlpha(n);
	fillBars(g, bars, 4);
}

function fillBars(g: CanvasRenderingContext2D, bars: Rows, layer: number) {
	const { data, count } = bars;
	for (let k = layer; k < count * ROW; k += ROW) {
		g.fillRect(data[k], data[k + 1], data[k + 2], data[k + 3]);
	}
}

function stampBends(
	g: CanvasRenderingContext2D,
	spots: Rows,
	sheet: HTMLCanvasElement,
	n: number,
	dpr: number,
	glow: number,
) {
	if (spots.count === 0) return;
	if (glow > 0) {
		g.globalAlpha = glowAlpha(n, glow);
		stampSpots(g, spots, sheet, 0, dpr);
	}
	g.globalAlpha = coreAlpha(n);
	stampSpots(g, spots, sheet, BEND_ROWS, dpr);
}

function stampSpots(
	g: CanvasRenderingContext2D,
	spots: Rows,
	sheet: HTMLCanvasElement,
	firstRow: number,
	dpr: number,
) {
	const { data, count } = spots;
	const tile = sheet.width / BEND_COLUMNS;
	const size = tile / dpr;
	for (let k = 0; k < count * ROW; k += ROW) {
		const shape = data[k + 2];
		const sx = (shape % BEND_COLUMNS) * tile;
		const sy = (Math.floor(shape / BEND_COLUMNS) + firstRow) * tile;
		g.drawImage(sheet, sx, sy, tile, tile, data[k] - size / 2, data[k + 1] - size / 2, size, size);
	}
}

function paintBends(g: CanvasRenderingContext2D, traceW: number, color: string) {
	const tile = 2 * Math.ceil(traceW * GLOW_WIDTH * 0.75 + 2);
	g.canvas.width = tile * BEND_COLUMNS;
	g.canvas.height = tile * BEND_ROWS * 2;
	g.fillStyle = color;
	for (let shape = 0; shape < BEND_COLUMNS * BEND_ROWS; shape++) {
		const x = ((shape % BEND_COLUMNS) + 0.5) * tile;
		const y = (Math.floor(shape / BEND_COLUMNS) + 0.5) * tile;
		paintBend(g, x, y, shape, (traceW * GLOW_WIDTH) / 2);
		paintBend(g, x, y + tile * BEND_ROWS, shape, (traceW * CORE_WIDTH) / 2);
	}
}

function paintBend(
	g: CanvasRenderingContext2D,
	x: number,
	y: number,
	shape: number,
	half: number,
) {
	const turn = TURNS[shape & 3];
	const enter = ((shape >> 2) * Math.PI) / 4;
	const leave = enter + (turn * Math.PI) / 4;
	const outward = turn > 0 ? -Math.PI / 2 : Math.PI / 2;
	const cut = cutOfTurn(turn) * half;
	const inX = x - Math.cos(enter) * cut;
	const inY = y - Math.sin(enter) * cut;
	const outX = x + Math.cos(leave) * cut;
	const outY = y + Math.sin(leave) * cut;
	g.beginPath();
	g.moveTo(inX - Math.cos(enter + outward) * half, inY - Math.sin(enter + outward) * half);
	g.lineTo(inX + Math.cos(enter + outward) * half, inY + Math.sin(enter + outward) * half);
	g.arc(x, y, half, enter + outward, leave + outward, turn < 0);
	g.lineTo(outX + Math.cos(leave + outward) * half, outY + Math.sin(leave + outward) * half);
	g.fill();
}

/** The distance along a trace that is closest to a point. */
function nearestOn(t: Trace, x: number, y: number): number {
	const { pts, cum } = t;
	let best = 0;
	let bestD = Infinity;
	for (let i = 0; i < cum.length - 1; i++) {
		const ax = pts[i * 2];
		const ay = pts[i * 2 + 1];
		const bx = pts[i * 2 + 2] - ax;
		const by = pts[i * 2 + 3] - ay;
		const l2 = bx * bx + by * by || 1;
		const k = clamp(((x - ax) * bx + (y - ay) * by) / l2, 0, 1);
		const dx = ax + bx * k - x;
		const dy = ay + by * k - y;
		const d = dx * dx + dy * dy;
		if (d < bestD) {
			bestD = d;
			best = cum[i] + (cum[i + 1] - cum[i]) * k;
		}
	}
	return best;
}

function roundedRect(
	g: CanvasRenderingContext2D,
	x: number,
	y: number,
	w: number,
	h: number,
	r: number,
) {
	const k = Math.min(r, w / 2, h / 2);
	g.beginPath();
	g.moveTo(x + k, y);
	g.arcTo(x + w, y, x + w, y + h, k);
	g.arcTo(x + w, y + h, x, y + h, k);
	g.arcTo(x, y + h, x, y, k);
	g.arcTo(x, y, x + w, y, k);
	g.closePath();
}

function clamp(v: number, lo: number, hi: number): number {
	return v < lo ? lo : v > hi ? hi : v;
}

function subscribeMotion(onChange: () => void): () => void {
	if (typeof window === "undefined" || !window.matchMedia) return () => {};
	const query = window.matchMedia("(prefers-reduced-motion: reduce)");
	query.addEventListener("change", onChange);
	return () => query.removeEventListener("change", onChange);
}

function readMotion(): boolean {
	return (
		typeof window !== "undefined" &&
		!!window.matchMedia &&
		window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

function readMotionOnServer(): boolean {
	return false;
}

/** Deterministic PRNG: the same seed always gives the same board. */
function mulberry32(seed: number): () => number {
	let a = seed | 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Any CSS color to RGB, by letting the canvas parse it. */
function readColor(
	probe: CanvasRenderingContext2D,
	value: string,
	fallback: string,
): RGB {
	probe.fillStyle = fallback;
	probe.fillStyle = value;
	probe.clearRect(0, 0, 1, 1);
	probe.fillRect(0, 0, 1, 1);
	const d = probe.getImageData(0, 0, 1, 1).data;
	return [d[0], d[1], d[2]];
}

function css(c: RGB): string {
	return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
}

function mix(a: RGB, b: RGB, k: number): RGB {
	return [
		Math.round(a[0] + (b[0] - a[0]) * k),
		Math.round(a[1] + (b[1] - a[1]) * k),
		Math.round(a[2] + (b[2] - a[2]) * k),
	];
}
