import type { Category, TunedValues } from "./registry/types";

type DemoKey =
	| "ArrowDown"
	| "ArrowLeft"
	| "ArrowRight"
	| "ArrowUp"
	| "End"
	| "Enter"
	| "Home"
	| " ";

type Point = [number, number];

export type DemoStep =
	| { wait: number }
	| { set: TunedValues }
	| { click: string }
	| { type: string; text: string; every: number }
	| { key: DemoKey; on: string; times?: number; every?: number; hold?: number }
	| { scroll: string; to: number; over: number }
	| { press: string; at?: Point; by?: Point; hold?: number; over?: number };

export type Demo = { once?: DemoStep[]; loop?: DemoStep[] };

type Mode =
	| { still: true; pointer?: never; stage?: never; demo?: never }
	| {
			still?: never;
			pointer: "only" | "also";
			stage?: never;
			demo?: never;
	  }
	| { still?: never; pointer?: never; stage?: number; demo?: Demo };

export type CardLive = {
	values?: TunedValues;
	waitFor?: string;
	fill?: true;
} & Mode;

export const isBackdrop = (category?: Category) =>
	category === "Backgrounds" || category === "Hero Templates";

export const fillsCard = (slug: string, category?: Category) =>
	isBackdrop(category) || Boolean(CARD_LIVE[slug]?.fill);

const wait = (ms: number): DemoStep => ({ wait: ms });

const click = (selector: string, then: number): DemoStep[] => [
	{ click: selector },
	wait(then),
];

const key = (
	name: DemoKey,
	on: string,
	then: number,
	times = 1,
	every = 0,
): DemoStep[] => [{ key: name, on, times, every }, wait(then)];

const set = (values: TunedValues, then: number): DemoStep[] => [
	{ set: values },
	wait(then),
];

const type = (selector: string, text: string, then: number): DemoStep[] => [
	{ type: selector, text, every: 70 },
	wait(then),
];

const press = (selector: string, at: Point, then: number): DemoStep[] => [
	{ press: selector, at },
	wait(then),
];

const flick = (selector: string, by: Point, then: number): DemoStep[] => [
	{ press: selector, by },
	wait(then),
];

const drag = (
	selector: string,
	at: Point,
	by: Point,
	over: number,
	then: number,
): DemoStep[] => [{ press: selector, at, by, over }, wait(then)];

const replay = (every: number): Demo => ({
	loop: [wait(every), { click: "button[data-page-only]" }],
});

const SCROLLER = ".overflow-y-auto";

const thereAndBack = (
	over: number,
	rest: number,
	from = 0,
	to = 1,
): DemoStep[] =>
	[to, from].flatMap((stop) => [
		{ scroll: SCROLLER, to: stop, over },
		wait(rest),
	]);

const SUN_ARC = Array.from({ length: 90 }, (_, i) =>
	Math.round(90 + 75 * Math.sin((i / 90) * 2 * Math.PI)),
);

const NEXT = "section:not([inert]) button[aria-disabled]";
const HELD = '[aria-pressed="true"]';
const SLIDER = "[role=slider]";
const SWITCH = "[role=switch]";
const PRESSABLE = "[role=button]";
const ROW = "li:first-child [role=group]";

export const CARD_LIVE: Record<string, CardLive> = {
	"command-palette": {
		fill: true,
		stage: 400,
		demo: {
			loop: [
				{ key: "ArrowDown", on: "input", times: 1 },
				{ wait: 1000 },
				{ key: "ArrowUp", on: "input", times: 3, every: 240 },
				{ wait: 900 },
				{ type: "input", text: "lan", every: 90 },
				{ wait: 900 },
				{ key: "Enter", on: "input" },
				{ wait: 1300 },
				{ click: "button" },
				{ wait: 900 },
			],
		},
	},
	"flip-card": { still: true },
	"grow-dialog": { still: true },
	"morph-dialog": { still: true },
	"umbral-orrery": { still: true },
	"black-hole": { still: true },
	"sakura-tree": { values: { cameraDistance: 10 } },

	"ripple-field": { fill: true },
	"smoke-field": { fill: true },

	approach: { pointer: "only", values: { overlayOpacity: 1 } },
	"border-glow": {
		pointer: "only",
		values: { glowRadius: 26, glowIntensity: 1.8, edgeSensitivity: 10 },
	},
	"hover-list": { pointer: "only", values: { textSize: "sm" } },
	"magnetic-button": { pointer: "only" },
	"magnetic-dock": {
		pointer: "only",
		values: { baseSize: 28, gap: 4, magnification: 1.7, falloff: 90 },
	},
	"pixel-transition": { pointer: "only" },
	"shadow-cursor": { pointer: "only" },
	"spotlight-shell": { pointer: "only", values: { accentColor: "#c084fc" } },
	submerge: {
		pointer: "only",
		values: { waterColor: "#4c6ef5", deepColor: "#1b2a6b" },
	},
	tilt: { pointer: "only" },
	torchlight: { pointer: "only" },
	unfold: { pointer: "only" },
	"variable-proximity": { pointer: "only", values: { radius: 120 } },

	flipdot: { pointer: "also" },
	inlay: { pointer: "also", values: { glow: 1.2, flowSpeed: 0.8 } },
	koi: { pointer: "also" },
	swarm: { pointer: "also", values: { zoom: 1.35 } },
	telemetry: { pointer: "also", values: { columns: "2", tiles: 6 } },
	treemap: { pointer: "also", values: { speed: 2.5 } },

	"animated-hamburger": {
		demo: { once: [wait(150)], loop: click("button", 900) },
	},
	"animated-number": {
		demo: {
			once: [wait(700)],
			loop: [482, 7306, 1950, 999].flatMap((value) => set({ value }, 1300)),
		},
	},
	aperture: {
		values: { autoOpen: false },
		demo: {
			loop: [
				...set({ openness: 0 }, 1300),
				...set({ openness: 1 }, 1500),
				...set({ openness: 0.4 }, 900),
			],
		},
	},
	"approval-flow": {
		stage: 420,
		values: { density: "compact", layout: "inline" },
		demo: {
			once: [
				wait(350),
				...click("[role=radiogroup] > :nth-child(1) input", 450),
				...click(NEXT, 900),
				...click("[role=group] > :nth-child(1) input", 250),
				...click("[role=group] > :nth-child(2) input", 450),
				...click(NEXT, 900),
				...click("[role=radiogroup] > :nth-child(1) input", 450),
				...click(NEXT, 1500),
			],
			loop: [
				...click("[data-step-live] button", 900),
				...click(NEXT, 900),
				...click(NEXT, 900),
				...click(NEXT, 1500),
			],
		},
	},
	"blueprint-card": { stage: 440, demo: replay(2800) },
	"corner-letters": {
		values: { size: 44, offset: 32 },
		demo: {
			loop: [
				wait(1300),
				...set({ visible: false }, 800),
				...set({ visible: true }, 900),
			],
		},
	},
	crossing: {
		stage: 420,
		values: { viewTransition: false },
		demo: {
			loop: ["north", "basin", "shelf"].flatMap((id) => [
				...click(`[data-card=${id}]`, 1300),
				...click("button", 900),
			]),
		},
	},
	dapple: {
		values: { eclipse: 0.41, quiet: "bottom", seed: 11 },
		demo: {
			loop: [{ wait: 3600 }, { set: { eclipse: 1 } }, { wait: 4600 }, { set: { eclipse: 0.41 } }],
		},
	},
	"data-grid": {
		demo: {
			loop: [
				...click("[role=columnheader]:nth-of-type(2) button", 700),
				{ scroll: "[role=grid]", to: 0.006, over: 1200 },
				{ scroll: "[role=grid]", to: 0, over: 1000 },
				wait(300),
				...key("ArrowDown", "[role=grid]", 300, 4, 140),
				...key("ArrowUp", "[role=grid]", 500, 4, 140),
			],
		},
	},
	dial: {
		demo: {
			loop: [
				...key("ArrowRight", SLIDER, 500, 7, 110),
				...key("End", SLIDER, 800),
				...key("Home", SLIDER, 900),
			],
		},
	},
	"diff-review": {
		stage: 560,
		demo: {
			loop: [
				...click("section:nth-of-type(2) [data-verb=reject]", 1500),
				...click("section:nth-of-type(3) [data-verb=accept]", 1700),
				...click("section:nth-of-type(3) [data-verb=undo]", 800),
				...click("section:nth-of-type(2) [data-verb=undo]", 1000),
				...click("[role=group] button:last-of-type", 1500),
				...click("[role=group] button:first-of-type", 1300),
			],
		},
	},
	dismiss: { demo: { loop: click('[aria-label^="Dismiss"]', 1100) } },
	dissolve: {
		demo: {
			loop: [...set({ dismissed: true }, 1500), ...set({ dismissed: false }, 2800)],
		},
	},
	elastic: {
		demo: {
			loop: [
				...flick(".cursor-grab", [130, -50], 1300),
				...flick(".cursor-grab", [-130, -40], 1300),
			],
		},
	},
	"file-explorer": {
		stage: 560,
		waitFor: "[role=option]",
		demo: {
			loop: [
				...click("[role=option]:last-of-type", 900),
				...click('[aria-label="List view"]', 1100),
				...click("[role=option]", 900),
				...click('[aria-label="Grid view"]', 1100),
			],
		},
	},
	"focus-grid": {
		demo: {
			once: [wait(600)],
			loop: [3, 5, 2, 1].flatMap((n) =>
				click(`button:nth-of-type(${n})`, 1700),
			),
		},
	},
	hold: {
		demo: { loop: [{ key: " ", on: "button", hold: 1250 }, wait(2000)] },
	},
	"infinite-canvas": {
		stage: 640,
		demo: {
			loop: [
				...press(".bottom-3", [0.55, 0.3], 1300),
				...press(".bottom-3", [0.2, 0.5], 1300),
				...press(".bottom-3", [0.4, 0.55], 1300),
			],
		},
	},
	"inline-edit": {
		demo: {
			loop: ["Winter rollout", "Quarterly rollout"].flatMap((name) => [
				...click("dd button", 450),
				...type("dd input", name, 350),
				...key("Enter", "dd input", 1200),
			]),
		},
	},
	kanban: {
		stage: 480,
		demo: {
			loop: [
				...key(" ", "section:nth-of-type(1) button[aria-pressed]", 400),
				...key("ArrowRight", HELD, 500),
				...key("ArrowDown", HELD, 500),
				...key(" ", HELD, 1100),
				...key(
					" ",
					"section:nth-of-type(2) [role=listitem]:nth-of-type(2) button",
					400,
				),
				...key("ArrowLeft", HELD, 500),
				...key(" ", HELD, 900),
			],
		},
	},
	keycast: {
		values: { capSize: 46, maxVisible: 2 },
	},
	lens: {
		values: { bounded: true },
		demo: {
			loop: [
				...drag("h2", [0.5, 0.5], [-80, -70], 700, 250),
				...drag("h2", [0.2, 0.2], [160, 20], 1100, 250),
				...drag("h2", [0.8, 0.5], [-80, 70], 900, 500),
			],
		},
	},
	"letters-pull": { stage: 460, demo: replay(2600) },
	lever: { demo: { loop: key(" ", SWITCH, 1000) } },
	"live-activity": {
		values: { activity: "media" },
		demo: {
			once: [{ click: "button[aria-expanded]" }],
			loop: ["media", "delivery", "download", "timer", "agent"].flatMap(
				(activity) => set({ activity }, 1900),
			),
		},
	},
	"long-shadow": {
		stage: 480,
		values: { angleStart: 90, angleSweep: 2, shadowColor: "#5b21b6" },
		demo: { loop: SUN_ARC.flatMap((angleStart) => set({ angleStart }, 40)) },
	},
	lumen: {
		values: { startOffset: 0.3, endOffset: 0.9 },
		demo: {
			once: [{ scroll: SCROLLER, to: 0.45, over: 0 }],
			loop: thereAndBack(3500, 500, 0.45, 0.78),
		},
	},
	"mask-blur": { demo: { loop: thereAndBack(4000, 300) } },
	masonry: {
		values: { minColumnWidth: 120, gap: 10 },
		demo: { once: [wait(700)], loop: thereAndBack(4500, 600) },
	},
	"parallax-rail": { fill: true, demo: { loop: thereAndBack(5200, 900) } },
	passcode: {
		stage: 400,
		demo: {
			loop: [...type("input", "424242", 1900), ...type("input", "123456", 1300)],
		},
	},
	preloader: { stage: 300, values: { duration: 2 }, demo: replay(4200) },
	"prism-sweep": {
		waitFor: "li",
		demo: { once: [{ click: "header button" }] },
	},
	"radial-menu": {
		values: { radius: 80 },
		demo: {
			loop: [
				{ press: PRESSABLE, at: [0.5, 0.66], by: [-25, -76], hold: 700 },
				wait(900),
				{ press: PRESSABLE, at: [0.5, 0.66], by: [65, -47], hold: 700 },
				wait(900),
			],
		},
	},
	refract: {
		fill: true,
		demo: {
			loop: [
				...drag("canvas", [0.5, 0.5], [-80, -85], 1000, 300),
				...drag("canvas", [0.25, 0.23], [150, 10], 1300, 300),
				...drag("canvas", [0.72, 0.27], [-70, 75], 1000, 500),
			],
		},
	},
	reorder: {
		demo: {
			loop: [
				...key(" ", "button[aria-pressed]", 350),
				...key("ArrowDown", HELD, 200, 2, 400),
				...key(" ", HELD, 800),
			],
		},
	},
	rewind: {
		values: { showLabels: false, branchDepth: 1 },
		demo: {
			once: [{ wait: 3400 }],
			loop: [
				{ press: "[role=slider]", at: [0.5, 0.5], by: [-170, 0], over: 900, hold: 200 },
				{ wait: 500 },
				{ key: "End", on: "[role=slider]" },
				{ wait: 900 },
				{ key: "ArrowDown", on: "[role=slider]" },
				{ wait: 1300 },
				{ key: "ArrowUp", on: "[role=slider]" },
				{ wait: 1300 },
			],
		},
	},
	rift: {
		stage: 420,
		demo: {
			loop: [
				...key("ArrowLeft", SLIDER, 500, 16, 16),
				...key("ArrowRight", SLIDER, 500, 32, 16),
				...key("ArrowLeft", SLIDER, 400, 16, 16),
			],
		},
	},
	"scramble-text": {
		stage: 580,
		values: { stagger: 90, duration: 1400 },
		demo: {
			loop: ["binary", "alphanumeric", "blocks", "symbols"].flatMap((charset) => [
				wait(2100),
				...set({ charset }, 0),
			]),
		},
	},
	scratch: {
		demo: {
			loop: [
				...drag("[role=button]", [0.1, 0.16], [215, 14], 420, 90),
				...drag("[role=button]", [0.92, 0.4], [-215, 6], 420, 90),
				...drag("[role=button]", [0.1, 0.62], [215, 10], 420, 90),
				...drag("[role=button]", [0.92, 0.86], [-215, 0], 420, 3600),
			],
		},
	},
	segmented: {
		values: { density: "compact" },
		demo: {
			loop: [3, 4, 1, 2].flatMap((n) =>
				click(`label:nth-of-type(${n}) input`, 850),
			),
		},
	},
	sheet: {
		demo: {
			loop: [
				...key("ArrowUp", SLIDER, 1100),
				...key("Home", SLIDER, 1000),
				...key("ArrowUp", SLIDER, 1100),
			],
		},
	},
	sigil: { stage: 420, values: { duration: 1100 }, demo: replay(3800) },
	"stagger-menu": {
		stage: 330,
		values: { overlayColor: "#101215" },
		demo: { loop: [...click("ul + button", 2400), ...click("ul + button", 900)] },
	},
	"stretch-type": { demo: { loop: thereAndBack(1100, 700) } },
	"swipe-actions": {
		demo: {
			loop: [
				...key("ArrowLeft", ROW, 900),
				...click(`${ROW} + div button:last-child`, 1000),
				...key("ArrowRight", ROW, 900),
				...click("li:first-child button", 900),
			],
		},
	},
	tear: {
		values: { resetDelay: 700 },
		demo: { loop: key("Enter", PRESSABLE, 3300) },
	},
	tether: {
		stage: 460,
		demo: {
			loop: [
				...click("[aria-haspopup]", 1700),
				...click("[aria-haspopup]", 600),
			],
		},
	},
	"timeline-scrubber": {
		values: { duration: 12, showRuler: false, showMarkers: false },
		demo: {
			once: [{ wait: 3000 }],
			loop: [
				{ press: "[role=slider]", at: [0.62, 0.45], by: [180, 0], over: 1100, hold: 200 },
				{ wait: 3600 },
			],
		},
	},
	topple: {
		demo: { loop: [{ click: "button" }, { wait: 8600 }] },
	},
	"warp-run": {
		demo: { loop: [{ wait: 3000 }, { click: "button" }, { wait: 4600 }] },
	},
	"word-reveal": {
		demo: {
			once: [{ scroll: SCROLLER, to: 0.09, over: 0 }],
			loop: thereAndBack(5000, 300, 0.09, 0.85),
		},
	},

	anaglyph: { stage: 460 },
	holofoil: { stage: 540 },
	"metallic-text": {
		stage: 760,
		values: { sweepSpeed: 1.6, sweepWidth: 0.5 },
	},
	"morphing-text": { stage: 480 },
	rotunda: {
		stage: 460,
		values: { radius: 240, snap: false, autoSpin: 1, depthDim: 0.4 },
	},
	specter: { stage: 540 },
	"split-flap": { stage: 460 },
	visualizer: {
		stage: 900,
		values: { showPeriods: false, showLegend: false, sparkSpeed: 2 },
	},

	"ascii-engine": { values: { zoom: 1.05, cellSize: 8 } },
	barcode: { values: { restOpacity: 0.55, color: "#ddd6fe", speed: 1.5 } },
	constellation: { values: { density: 2.5, lineOpacity: 0.9 } },
	circuit: { values: { boardColor: "#14101f", traceColor: "#40365e" } },
	contour: {
		values: { lineWidth: 1.5, lineColor: "#8b84ab", background: "#14141c" },
	},
	dither: { values: { fieldSpeed: 1 } },
	"dot-field": {
		values: { dotRadius: 2.5, dotSpacing: 18, waveAmplitude: 8 },
	},
	"horizon-aurora": {
		values: { horizon: 0.42, reach: 1.3, intensity: 1.2, pull: 0.2 },
	},
	intaglio: { values: { side: "below" } },
	kusanagi: { values: { intro: false } },
	ledger: { values: { replay: false } },
	"light-rays": {
		waitFor: "canvas",
		values: {
			raysColor: "#f3e8ff",
			lightSpread: 2,
			rayLength: 4,
			fadeDistance: 2,
		},
	},
	"liquid-chrome": { waitFor: "canvas" },
	lissajous: {
		values: {
			beamWidth: 2.4,
			glow: 18,
			persistence: 0.85,
			backgroundColor: "#14101f",
		},
	},
	lodestone: {
		waitFor: "canvas",
		pointer: "only",
		values: { entrance: false },
	},
	marbling: { values: { dropInterval: 0.4 } },
	"marquee-text": { stage: 240, values: { pause: 0.5 } },
	neon: { values: { cycle: 4 } },
	"physics-engine": { values: { showEnergy: false } },
	patchbay: {
		demo: {
			once: [wait(700)],
			loop: [
				["NOISE", "OUT"],
				["NOISE", "DELAY"],
				["OSC B", "OUT"],
				["OSC B", "DELAY"],
			].flatMap(([from, to]) => [
				...click(`[aria-label^="${from} output"]`, 650),
				...click(`[aria-label^="${to} input"]`, 1700),
			]),
		},
	},
	pathfinder: { values: { boardColor: "#110f17" } },
	"plus-grid": { values: { baseOpacity: 1, gapX: 32, gapY: 32 } },
	rainglass: { values: { intensity: 1, fog: 0.3, tintTop: "#4a2a78" } },
	redact: { values: { loop: true, interval: 1.5 } },
	reel: { values: { interval: 1.2 } },
	ribbons: { values: { horizontalSpeed: 260, ribbonCount: 9 } },
	reflow: { values: { interval: 1400 } },
	"rubiks-cube": { values: { background: "#11131c" } },
	shadowflame: { values: { height: 1.5 } },
	"shard-orbit": { waitFor: "canvas" },
	"side-rays": {
		values: { intensity: 3, falloff: 0.5, spread: 1.6, opacity: 1 },
	},
	starfield: {
		values: { density: 3, glow: 24, driftSpeed: 1.5, shootingStars: 1 },
	},
	stitch: { pointer: "also", waitFor: "canvas", values: { duration: 2.4 } },
	turing: { values: { colorLow: "#11111c", steps: 32 } },
	weave: {
		values: { tearThreshold: 4 },
		demo: {
			once: [wait(1300)],
			loop: [
				{
					press: "[role=application]",
					at: [0.6, 0.55],
					by: [34, 26],
					over: 420,
					hold: 260,
				},
				wait(2400),
			],
		},
	},
	"world-map-ascii": { values: { particleSize: 1.5, density: 9 } },
};
