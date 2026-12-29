export type Take = {
	after?: number;
	path?: [number, number][];
	click?: string;
	width?: number;
};

export const SETTLED_AFTER_MS = 1600;

export const DEFAULT_PATH: [number, number][] = [
	[0.2, 0.2],
	[0.5, 0.36],
];

export const TAKES: Record<string, Take> = {
	"command-palette": { click: "button", width: 640 },
	"grow-dialog": { click: "button" },
	"morph-dialog": { click: "button" },
	"sakura-tree": { after: 6000 },
	hanami: { after: 6400 },

	approach: {
		path: [
			[0.02, 0.22],
			[0.27, 0.24],
		],
	},
	"border-glow": {
		path: [
			[0.5, 0.35],
			[0.87, 0.2],
		],
	},
	"pixel-transition": { path: [[0.5, 0.4]], after: 0 },
	"shadow-cursor": {
		path: [
			[0.5, 0.1],
			[0.33, 0.49],
		],
	},
	"spotlight-shell": { path: [[0.45, 0.36]] },
	"variable-proximity": {
		path: [
			[0.2, 0.15],
			[0.42, 0.28],
		],
	},

	anaglyph: { after: 1600 },
	anima: { after: 400 },
	"animated-hamburger": { after: 700 },
	"animated-number": { after: 700 },
	annotate: { after: 2600 },
	"approval-flow": { after: 2050 },
	"blueprint-card": { after: 1600 },
	"corner-letters": { after: 1100 },
	"depth-stage": { path: [[0.97, 0.5]], after: 4200 },
	dissolve: { after: 650 },
	"eclipse-flare": { after: 1700 },
	elastic: { after: 750 },
	flipdot: { after: 1600 },
	"flock-field": { after: 1500 },
	"focus-grid": { after: 800 },
	"grid-horizon": { after: 9500 },
	hold: { after: 1900 },
	inlay: { after: 3500 },
	"inline-edit": { after: 1950 },
	inscribe: { after: 1600 },
	"intro-animation": { after: 2900 },
	kanban: { after: 900 },
	keycast: { after: 2700 },
	ledger: { after: 6000 },
	"letters-pull": { after: 1600 },
	lever: { after: 1000 },
	"liquid-chrome": { after: 10300 },
	lissajous: { after: 1600 },
	"live-activity": { after: 1600 },
	lodestone: { path: [[0.1, 0.52], [0.5, 0.44], [0.86, 0.3]] },
	masonry: { after: 800 },
	molten: { after: 1700 },
	monolith: { after: 3200 },
	"metallic-text": { after: 750 },
	"morphing-text": { after: 1550 },
	mycelium: { after: 1600 },
	neon: { after: 1500 },
	passcode: { after: 480 },
	pathfinder: { after: 1600 },
	penumbra: { after: 4200 },
	"physics-engine": { after: 4000 },
	preloader: { after: 1200 },
	"prism-sweep": { after: 350 },
	"radial-menu": { after: 1600 },
	redact: { after: 1600 },
	reorder: { after: 1150 },
	rewind: { after: 1600 },
	ribbons: { after: 1500 },
	rime: { after: 2200 },
	"ripple-field": { after: 1600 },
	"rubiks-cube": { after: 1600 },
	"scramble-text": { after: 550 },
	scratch: { after: 1350 },
	"shard-orbit": { after: 7400 },
	sheet: { after: 1100 },
	sigil: { after: 3300 },
	silvergrass: { after: 8200 },
	"smoke-field": { after: 1600 },
	"split-flap": { after: 3000 },
	"stagger-menu": { after: 2100 },
	starfield: { after: 1600 },
	stitch: { after: 1550 },
	stream: { after: 6000 },
	"stretch-type": { after: 900 },
	swarm: { after: 1600 },
	"swipe-actions": { after: 900 },
	tear: { after: 1200 },
	teletype: { after: 2600 },
	tether: { after: 1600 },
	tidal: { after: 3200 },
	"timeline-scrubber": { after: 1600 },
	turing: { after: 2400 },
	visualizer: { after: 2200 },
	"warp-run": { after: 1000 },
	"word-reveal": { after: 900 },
};
