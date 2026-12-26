"use client";

import { createContext, useCallback, useContext, useEffect, useId, useImperativeHandle, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import DepthStage, { afterFirstFrame, paintGlow, useShadowBlur, type DepthSheetProps, type DepthStageHandle, type DepthStageProps } from "./depth-stage";
import {
	BLOSSOMS,
	BRAID,
	BRANCH,
	BUDS,
	BUSH_CUTS,
	BUSH_DOMES,
	CRANES,
	CURTAIN,
	DRAPE,
	FAR_RANGE,
	FLOOR_BOARD,
	GATE,
	HEARTH,
	HEM,
	HILL,
	HOUSES,
	LEFT_FIRS,
	LEFT_GRASS,
	MID_RANGE,
	MIST,
	PAGODA,
	PAGODA_WINDOWS,
	PERFORATION,
	RIGHT_FIRS,
	RIGHT_GRASS,
	SCALE_ROWS,
	SCALE_TILE,
	SCALES,
	SHELL,
	SHELL_FOLDS,
	STARS,
	SUN,
	TERRACES,
	TOP_BOARD,
	cornerBoard,
	round,
	type Shape,
} from "./depth-stage-drawings";
import { cn } from "@/lib/utils";

export interface PaperTheaterProps extends Omit<DepthStageProps, "children"> {
	title?: string;
	subtitle?: string;
	ctaLabel?: string;
	ctaHref?: string;
	onCtaClick?: () => void;
	hour?: "auto" | "morning" | "evening";
}

const MORNING = "scheme-light [--candles:none] [--daylight:inline] [--letter-light:0_0] [--stage-dark:0.22] [--sun-veil:1] [--tooth:1] [--veil:0.84]";

const HOUR = {
	auto: `${MORNING} dark:scheme-dark dark:[--candles:inline] dark:[--daylight:none] dark:[--letter-light:400%_190%] dark:[--stage-dark:0.42] dark:[--sun-veil:0.36] dark:[--tooth:0.6] dark:[--veil:1.14]`,
	morning: MORNING,
	evening: "scheme-dark [--candles:inline] [--daylight:none] [--letter-light:400%_190%] [--stage-dark:0.42] [--sun-veil:0.36] [--tooth:0.6] [--veil:1.14]",
};

const DAYLIGHT = "[display:var(--daylight)]";
const CANDLELIGHT = "[display:var(--candles)]";

const LIGHT_PRINT = "clamp(0, (0.72 - l) * 9999, 1)";
const ticketPaper = (dim: number, headroom: number) => `oklch(from var(--stage-accent) clamp(0.36, l - ${dim} * ${LIGHT_PRINT}, 1 - ${headroom} * ${LIGHT_PRINT}) calc(c * 0.82) h)`;

const APRON = "max(13cqh, 92px)";
const ROW_APRON = `${APRON} + var(--more-row-lines) * max(1.3125rem, 3.22cqh)`;
const STACKED_APRON = "max(25cqh, 9.25rem + var(--more-lines) * 1.4rem)";

const LENGTHS = {
	apron: `calc(max(${APRON}, min((100cqw - 36rem) * 9999, ${ROW_APRON}), min((36rem - 100cqw) * 9999, ${STACKED_APRON})) * var(--copy))`,
	u: "min(0.1cqh, (100cqh - var(--paper-apron)) / 820, (100cqw - 2 * max(14px, 5cqw)) / 600)",
	side: "max(14px, 5cqw, 50cqw - var(--paper-u) * 1000)",
	open: "calc(100cqw - 2 * var(--paper-side))",
	pan: "clamp(var(--paper-u) * -66, (var(--paper-open) - var(--paper-u) * 1100) * 0.155, 0px)",
	drift: "clamp(0px, (var(--paper-u) * 1000 - var(--paper-open)) * 0.6, var(--paper-u) * 232)",
	wing: "max(0px, var(--paper-u) * 150 - 12cqw)",
	room: "calc(var(--paper-open) - var(--paper-u) * 270 + var(--paper-wing) * 1.7)",
	step: "min(var(--paper-u) * 160, (var(--paper-open) - var(--paper-u) * 84) / 6)",
	twig: "min(var(--paper-u), var(--paper-open) / 760)",
};

const PALETTE = {
	"--frame": "light-dark(#f7ead3, #141f38)",
	"--frame-ink": "light-dark(#1a3a42, #f6e6cb)",
	"--mat": "light-dark(#d8a26c, #7a4630)",
	"--sky": "light-dark(#f7c995, #1f4270)",
	"--sun": "light-dark(var(--stage-accent), #fff6df)",
	"--far": "light-dark(#a5cdc6, #365a7d)",
	"--mid": "light-dark(#5fa1a3, #234468)",
	"--mist": "light-dark(#fff6e6, #4c74a0)",
	"--hill": "light-dark(#17596a, #14284f)",
	"--letters": "light-dark(#fffaf0, #fff5e1)",
	"--field": "light-dark(#8cba90, #24506a)",
	"--fir": "light-dark(#174844, #0d1c33)",
	"--bush": "light-dark(#2f7468, #1c3148)",
	"--pierced": "light-dark(#a9cf9c, #ffbf73)",
	"--grass": "light-dark(#0d3036, #081325)",
	"--curtain": "light-dark(var(--stage-accent), color-mix(in oklab, var(--stage-accent), #160d22 30%))",
	"--bird": "light-dark(#fffaf0, #fbecd0)",
	"--shell": "light-dark(#efb458, #e08b3e)",
	"--rib": "light-dark(#a8682a, #a4501f)",
	"--window": "light-dark(#0f4552, #ffd27a)",
	"--twig-ink": "light-dark(#33262b, #4b303a)",
	"--blossom": "color-mix(in oklab, var(--stage-accent), light-dark(#fffaf4, #ffe6d2) 84%)",
	"--blossom-low": "color-mix(in oklab, var(--stage-accent), light-dark(#ffeee4, #f5b99c) 46%)",
	"--heart": "color-mix(in oklab, var(--stage-accent), black 16%)",
	"--ticket": `light-dark(${ticketPaper(0.12, 0.46)}, ${ticketPaper(0.15, 0.49)})`,
	"--ticket-print": `oklch(from var(--stage-accent) calc(0.15 + 0.835 * ${LIGHT_PRINT}) 0.02 85)`,
	"--rim": "light-dark(#ffffff, #ffdcae)",
	"--occlusion": "light-dark(#1c0f06, black)",
} as CSSProperties;

const TILE = 256;
let tile = "";

function dice(seed: number) {
	let state = seed;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 4294967296;
	};
}

const CLOUD = 32;

function pressTooth(context: CanvasRenderingContext2D) {
	const roll = dice(7);
	const last = TILE - 1;
	const bumps = new Float32Array(TILE * TILE);
	for (let at = 0; at < bumps.length; at++) bumps[at] = roll();
	const cloudAt = (x: number, y: number) => bumps[(y & last) * TILE + (x & last)] - 0.5;
	const image = context.createImageData(TILE, TILE);
	const dots = new Uint32Array(image.data.buffer);
	for (let y = 0; y < TILE; y++) {
		const row = y * TILE;
		const below = ((y + 1) & last) * TILE;
		const top = y - (y % CLOUD);
		const down = smooth((y % CLOUD) / CLOUD);
		for (let x = 0; x < TILE; x++) {
			const left = x - (x % CLOUD);
			const across = smooth((x % CLOUD) / CLOUD);
			const upper = cloudAt(left, top) * (1 - across) + cloudAt(left + CLOUD, top) * across;
			const lower = cloudAt(left, top + CLOUD) * (1 - across) + cloudAt(left + CLOUD, top + CLOUD) * across;
			const tooth = bumps[below + ((x + 1) & last)] - bumps[row + x];
			const light = tooth * 26 + (upper * (1 - down) + lower * down) * 7;
			dots[row + x] = (Math.abs(light) << 24) | (light > 0 ? 0xffffff : 0);
		}
	}
	context.putImageData(image, 0, 0);
}

function layFibers(context: CanvasRenderingContext2D) {
	const roll = dice(23);
	const fibers = new Path2D();
	for (let index = 0; index < 90; index++) {
		const x = roll() * TILE;
		const y = roll() * TILE;
		const turn = roll() * Math.PI;
		const length = 12 + roll() ** 2 * 44;
		const across = Math.sin(turn) * length;
		const down = Math.cos(turn) * length;
		const bend = (roll() - 0.5) * length * 0.5;
		fibers.moveTo(x, y + Math.max(0, -down));
		fibers.quadraticCurveTo(x + across / 2 + bend, y + Math.abs(down) / 2 + bend, x + across, y + Math.max(0, down));
	}
	context.lineWidth = 0.6;
	for (const [x, y] of [[0, 0], [-TILE, 0], [0, -TILE], [-TILE, -TILE]]) {
		context.setTransform(1, 0, 0, 1, x + 0.6, y + 0.7);
		context.strokeStyle = "rgb(0 0 0 / 0.08)";
		context.stroke(fibers);
		context.setTransform(1, 0, 0, 1, x, y);
		context.strokeStyle = "rgb(255 255 255 / 0.16)";
		context.stroke(fibers);
	}
}

function pressPaper() {
	const canvas = document.createElement("canvas");
	canvas.width = TILE;
	canvas.height = TILE;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return "";
	pressTooth(context);
	layFibers(context);
	return canvas.toDataURL();
}

const paperTile = () => tile;
const noTile = () => "";
const pressPaperOnce = (tell: () => void) => {
	if (tile) return () => {};
	return afterFirstFrame(() => {
		tile ||= pressPaper();
		tell();
	});
};
const usePaper = () => useSyncExternalStore(pressPaperOnce, paperTile, noTile);
const pictureOf = (address: string) => (address ? `url(${address})` : "none");

const placeOf = ({ x = 0, y = 0, size = 1, flip = false, turn = 0, squash = 1 }: Omit<Shape, "d">) =>
	`translate(${x} ${y}) rotate(${turn}) scale(${flip ? -size : size} ${size * squash})`;

const smooth = (t: number) => t * t * (3 - 2 * t);

const SHELLS = [-3, -2, -1, 0, 1, 2, 3];
const alongSill = (place: number, aside = 0) => `calc(50% + var(--paper-step) * ${place} + var(--paper-u) * ${aside})`;

const TERRACE_LOOKS: { fill: string; crest: [number, number] }[] = [
	{ fill: "var(--field)", crest: [-170, -112] },
	{ fill: "color-mix(in oklab, var(--field), var(--hill) 24%)", crest: [-130, -78] },
	{ fill: "color-mix(in oklab, var(--field), var(--hill) 48%)", crest: [-84, -38] },
];

const ON_WIDE = "[@container(max-aspect-ratio:3/4)]:hidden";
const ON_TALL = "hidden [@container(max-aspect-ratio:3/4)]:block";

type Board = { d: string; x: SpotX; y: SpotY; only?: string };

const BOARDS: { top: Board; left: Board[]; right: Board[]; floor: Board } = {
	top: { d: TOP_BOARD, x: "center", y: "top" },
	left: [
		{ d: cornerBoard(150), x: "left", y: "top", only: ON_WIDE },
		{ d: cornerBoard(84), x: "left", y: "top", only: ON_TALL },
	],
	right: [
		{ d: cornerBoard(-150), x: "right", y: "top", only: ON_WIDE },
		{ d: cornerBoard(-84), x: "right", y: "top", only: ON_TALL },
	],
	floor: { d: FLOOR_BOARD, x: "center", y: "floor" },
};

type Inset = [top: string, right: string, bottom: string, left: string];

const BESIDE = "calc(var(--stage-lean) * -1.7cqw)";
const BEYOND = "calc(var(--stage-lean) * -2cqh)";
const FRAME_TOP: Inset = [BEYOND, BESIDE, "calc(100cqh - var(--paper-u) * 280)", BESIDE];
const startLower = ([top, ...sides]: Inset, by: number): Inset => [`calc(${top} + var(--paper-u) * ${by})`, ...sides];

const FRAME_STRIPS: { key: string; area: Inset; boards: Board[] }[] = [
	{ key: "left", area: ["calc(var(--paper-u) * 270)", "calc(100cqw - var(--paper-side) - var(--paper-u) * 40)", "calc(var(--paper-apron) + var(--paper-u) * 40)", BESIDE], boards: BOARDS.left },
	{ key: "right", area: ["calc(var(--paper-u) * 270)", BESIDE, "calc(var(--paper-apron) + var(--paper-u) * 40)", "calc(100cqw - var(--paper-side) - var(--paper-u) * 40)"], boards: BOARDS.right },
	{ key: "bottom", area: ["calc(100cqh - var(--paper-apron) - var(--paper-u) * 82)", BESIDE, BEYOND, BESIDE], boards: [...BOARDS.left, ...BOARDS.right, BOARDS.floor] },
];

const VOICE = "font-[family-name:var(--font-title,ui-sans-serif,system-ui,sans-serif)]";

const SPOT = {
	corner: "left-0",
	left: "left-(--paper-side)",
	leftWing: "left-[calc(var(--paper-side)-var(--paper-wing))]",
	center: "left-1/2",
	view: "left-[calc(50%+var(--paper-pan))]",
	mist: "left-[calc(50%+var(--paper-pan)+var(--paper-drift))]",
	tower: "left-[calc(50%+var(--paper-pan)+min(0px,var(--paper-open)/2-var(--paper-u)*660))]",
	right: "left-[calc(100%-var(--paper-side))]",
	rightWing: "left-[calc(100%-var(--paper-side)+var(--paper-wing))]",
	top: "top-0",
	floor: "top-[calc(100%-var(--paper-apron))]",
	built: "top-[calc(100%-var(--paper-apron)+max(0px,var(--paper-u)*1040-var(--paper-open))*40)]",
	aloft: "top-[calc(100%-var(--paper-apron)-max(0px,var(--needs)-var(--paper-open))*40)]",
};

type SpotY = "top" | "floor" | "built" | "aloft";
type SpotX = Exclude<keyof typeof SPOT, SpotY>;

const ANCHOR = {
	view: "50cqw + var(--paper-pan)",
	center: "50cqw",
	left: "var(--paper-side)",
	right: "100cqw - var(--paper-side)",
};

type Area = { spot?: keyof typeof ANCHOR; high?: number; low?: number; from?: number; to?: number };

const insetOf = ({ spot = "view", high, low, from, to }: Area): Inset => [
	high === undefined ? "calc(var(--paper-u) * 50 - var(--travel))" : `calc(100cqh - var(--paper-apron) - var(--paper-u) * ${high})`,
	to === undefined ? "calc(var(--paper-side) - var(--travel))" : `calc(100cqw - (${ANCHOR[spot]} + var(--paper-u) * ${to}))`,
	low === undefined ? "calc(var(--paper-apron) - var(--travel))" : `calc(var(--paper-apron) + var(--paper-u) * ${low})`,
	from === undefined ? "calc(var(--paper-side) - var(--travel))" : `calc(${ANCHOR[spot]} + var(--paper-u) * ${from})`,
];

type Box = [left: number, top: number, right: number, bottom: number];
type Cast = { x?: SpotX; y?: SpotY; box: Box; shapes: readonly Shape[]; strength?: number | string; only?: string };

const CASTS = {
	sun: [{ box: [45, -565, 295, -315], shapes: [{ d: SUN }], strength: "var(--sun-veil)" }],
	mist: [{ x: "mist", box: [-780, -620, 1040, -386], shapes: [{ d: MIST, turn: 1.1, x: -9 }] }],
	pagoda: [{ x: "tower", y: "built", box: [518, -578, 602, -380], shapes: [PAGODA] }],
	hill: [
		{ box: [105, -425, 235, -300], shapes: [GATE] },
		{ box: [-530, -398, -325, -290], shapes: HOUSES },
	],
	leftFirs: [{ x: "leftWing", box: [-95, -530, 188, 30], shapes: LEFT_FIRS }],
	rightFirs: [{ x: "rightWing", box: [-170, -437, 90, 30], shapes: RIGHT_FIRS }],
	leftGrass: [{ x: "leftWing", box: [-45, -244, 245, 60], shapes: [LEFT_GRASS] }],
	rightGrass: [{ x: "rightWing", box: [-211, -210, 39, 52], shapes: [RIGHT_GRASS] }],
	curtain: [{ x: "center", y: "top", box: [-1352, 40, 1352, 410], strength: 0.82, shapes: [{ d: HEM[0] }] }],
	frame: [
		{ x: "center", y: "top", box: [-1300, -40, 1300, 300], shapes: [{ d: BOARDS.top.d, x: 9, y: 9 }] },
		{ ...BOARDS.left[0], box: [-40, -40, 160, 1010], shapes: [{ d: BOARDS.left[0].d, x: 9, y: 9 }] },
		{ ...BOARDS.left[1], box: [-40, -40, 94, 1010], shapes: [{ d: BOARDS.left[1].d, x: 9, y: 9 }] },
		{ ...BOARDS.right[0], box: [-160, -40, 40, 1010], shapes: [{ d: BOARDS.right[0].d, x: -9, y: 9 }] },
		{ ...BOARDS.right[1], box: [-94, -40, 40, 1010], shapes: [{ d: BOARDS.right[1].d, x: -9, y: 9 }] },
	],
	branch: [{ x: "corner", y: "top", box: [-905, -12, 410, 275], strength: 0.72, shapes: [{ d: BRANCH }, ...BLOSSOMS.map(({ back }) => back)] }],
} satisfies Record<string, Cast[]>;

const craneCast = ({ x, y, size }: (typeof CRANES)[number]): Cast[] => [
	{ x: "center", y: "aloft", box: [x - 64 * size, y - 64 * size, x + 53 * size, y + 14 * size], shapes: [{ d: CRANES[0].d, x, y, size }] },
];

const WINGS = [
	{ x: "leftWing", firs: LEFT_FIRS, firCasts: CASTS.leftFirs, firArea: { spot: "left", high: 570, to: 190 }, grass: LEFT_GRASS, grassCasts: CASTS.leftGrass, grassArea: { spot: "left", high: 250, to: 250 } },
	{ x: "rightWing", firs: RIGHT_FIRS, firCasts: CASTS.rightFirs, firArea: { spot: "right", high: 570, from: -190 }, grass: RIGHT_GRASS, grassCasts: CASTS.rightGrass, grassArea: { spot: "right", high: 250, from: -250 } },
] as const;

const OFFSTAGE = 4000;
const SHADOW_INK = "#0c0524";
const pictures = new Map<string, string>();

function paintOnce(key: string, paint: () => string) {
	const picture = pictures.get(key) ?? paint();
	pictures.set(key, picture);
	return picture;
}

type Veil = { blur: number; darkness: number };

function shadeGrid([left, top, right, bottom]: Box, veils: Veil[]) {
	const blurs = veils.map(({ blur }) => blur);
	const dot = Math.max(1.5, Math.min(...blurs) * 0.6);
	const margin = Math.max(...blurs) * 3;
	const dots = (length: number) => Math.ceil((length + margin * 2) / dot / 4) * 4;
	return { dot, left: left - margin, top: top - margin, columns: dots(right - left), rows: dots(bottom - top) };
}

type Glint = { ink: string; from: [x: number, y: number]; reach: number; inside?: boolean };

function paintShade(box: Box, shapes: readonly Shape[], veils: Veil[], glint?: Glint) {
	const { dot, left, top, columns, rows } = shadeGrid(box, veils);
	const canvas = document.createElement("canvas");
	canvas.width = columns;
	canvas.height = rows;
	const context = canvas.getContext("2d", { willReadFrequently: true });
	if (!context) return "";
	context.shadowOffsetX = OFFSTAGE;
	context.shadowColor = glint ? glint.ink : SHADOW_INK;
	for (const { blur, darkness } of veils) {
		context.globalAlpha = darkness;
		context.shadowBlur = (blur * 2) / dot;
		for (const { d, x = 0, y = 0, size = 1, flip = false, turn = 0, squash = 1 } of shapes) {
			context.setTransform(1 / dot, 0, 0, 1 / dot, -left / dot - OFFSTAGE, -top / dot);
			context.translate(x, y);
			context.rotate((turn * Math.PI) / 180);
			context.scale(flip ? -size : size, size * squash);
			const outline = new Path2D(d);
			if (glint?.inside) outline.rect(-4000, -4000, 8000, 8000);
			context.fill(outline, "evenodd");
		}
	}
	if (glint) {
		const [x, y] = glint.from;
		context.setTransform(1 / dot, 0, 0, 1 / dot, -left / dot, -top / dot);
		context.shadowColor = "transparent";
		context.globalAlpha = 1;
		context.globalCompositeOperation = "destination-in";
		const fade = context.createRadialGradient(x, y, 0, x, y, glint.reach);
		for (let step = 0; step <= 8; step++) fade.addColorStop(step / 8, `rgb(0 0 0 / ${smooth(1 - step / 8)})`);
		context.fillStyle = fade;
		context.fillRect(left, top, columns * dot, rows * dot);
	}
	return canvas.toDataURL();
}

const never = () => () => {};
const useHydrating = () => useSyncExternalStore(never, () => false, () => true);

const PICTURES_PER_FRAME = 6;
const inLine: (() => void)[] = [];

function paintNext() {
	for (const paint of inLine.splice(-PICTURES_PER_FRAME)) paint();
	if (inLine.length > 0) afterFirstFrame(paintNext);
}

function paintLater(paint: () => void) {
	if (inLine.push(paint) === 1) afterFirstFrame(paintNext);
}

function usePicture(key: string, paint: () => string) {
	const [waits, setWaits] = useState(useHydrating());
	useEffect(() => {
		if (waits) paintLater(() => setWaits(false));
	}, [waits]);
	return waits ? "" : paintOnce(key, paint);
}
const useShadePicture = (box: Box, shapes: readonly Shape[], veils: Veil[], glint?: Glint) =>
	usePicture(`${box} ${veils[0].blur}${glint ? glint.ink + glint.inside : ""}`, () => paintShade(box, shapes, veils, glint));
const units = (amount: number) => `calc(var(--paper-u) * ${round(amount)})`;

const useVeil = () => round(useShadowBlur() / 0.9);

function Shade({ x = "view", y = "floor", box, shapes, strength = 1, only }: Cast) {
	const veils = [{ blur: useVeil(), darkness: 1 }];
	const picture = useShadePicture(box, shapes, veils);
	const { dot, left, top, columns, rows } = shadeGrid(box, veils);
	return (
		<div className={cn("absolute", SPOT[x], SPOT[y], only)}>
			<div
				className="absolute origin-top-left will-change-transform"
				style={{
					left: units(left),
					top: units(top),
					width: columns,
					height: rows,
					transform: `scale(calc(tan(atan2(var(--paper-u), 1px)) * ${dot}))`,
					opacity: `calc(var(--stage-shade) * var(--veil) * ${strength})`,
					backgroundImage: pictureOf(picture),
				}}
			/>
		</div>
	);
}

const Shades = ({ casts, style }: { casts: Cast[]; style?: CSSProperties }) => (
	<div className="contents" style={style}>
		{casts.map((cast) => (
			<Shade key={`${cast.box}`} {...cast} />
		))}
	</div>
);

const SHELL_BOX: Box = [-34, -50, 34, 2];

function FootlightShades() {
	const veils = [{ blur: useVeil(), darkness: 1 }];
	const picture = useShadePicture(SHELL_BOX, [{ d: SHELL }], veils);
	const { dot, left, top, columns, rows } = shadeGrid(SHELL_BOX, veils);
	return (
		<div className={cn("absolute inset-x-(--paper-side) will-change-transform", DAYLIGHT)} style={{ top: `calc(100% - var(--paper-apron) + var(--paper-u) * ${round(top)})`, height: units(rows * dot), opacity: "calc(var(--stage-shade) * var(--veil))" }}>
			{SHELLS.map((place) => (
				<div key={place} className="absolute inset-y-0 bg-[length:100%_100%]" style={{ left: alongSill(place, round(left)), width: units(columns * dot), backgroundImage: pictureOf(picture) }} />
			))}
		</div>
	);
}

const LIGHTS = {
	sun: { center: "#fff2cb", edge: "#ffe2b4", hour: DAYLIGHT },
	lamp: { center: "#ffc878", edge: "#d65a62", hour: CANDLELIGHT },
	leaf: { center: "#4c9a9b", edge: "#4c9a9b", hour: DAYLIGHT },
	blush: { center: "#f2a58f", edge: "#f2a58f", hour: CANDLELIGHT },
	halo: { center: "#ffe9bd", edge: "#ffe9bd", hour: CANDLELIGHT },
	ember: { center: "#ff9345", edge: "#ff9345", hour: CANDLELIGHT },
	flame: { center: "#fff3cc", edge: "#ffdf9c", hour: CANDLELIGHT },
	flare: { center: "#fff0c4", edge: "#ffa04a", hour: "" },
	hearth: { center: "#ffe0a0", edge: "#ff9a4a", hour: CANDLELIGHT },
	dusk: { center: "#ffa95c", edge: "#ffc48a", hour: CANDLELIGHT },
};

const LAMP = { at: [170, -440], reach: [900, 900] } satisfies Partial<LightProps>;
const CREST = { at: [170, -360], reach: [420, 420] } satisfies Partial<LightProps>;

const channels = (hex: string) => [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

function useLight(name: keyof typeof LIGHTS) {
	const center = channels(LIGHTS[name].center);
	const edge = channels(LIGHTS[name].edge);
	const colorAt = (away: number) => {
		const share = smooth(Math.min(1, away * 1.6));
		return `rgb(${center.map((from, at) => Math.round(from + (edge[at] - from) * share)).join(" ")} / ${smooth(1 - away)})`;
	};
	return usePicture(name, () => paintGlow(128, 128, [64, 64, 64], colorAt));
}

type LightProps = { of: keyof typeof LIGHTS; at: [x: number, y: number]; reach: [across: number, down: number]; strength?: number };

function Light({ of, at: [x, y], reach: [across, down], strength = 1 }: LightProps) {
	const picture = useLight(of);
	if (!picture) return null;
	return <image href={picture} x={x - across} y={y - down} width={across * 2} height={down * 2} preserveAspectRatio="none" opacity={strength} className={LIGHTS[of].hour} />;
}

const Lamplight = ({ strength }: { strength: number }) => (
	<>
		<Light of="sun" {...LAMP} strength={strength} />
		<Light of="lamp" {...LAMP} strength={strength} />
	</>
);

const Crestlight = () => (
	<>
		<Light of="leaf" {...CREST} strength={0.5} />
		<Light of="blush" {...CREST} strength={0.5} />
	</>
);

function Within({ outline, children }: { outline: string; children: ReactNode }) {
	const id = useId();
	return (
		<>
			<clipPath id={id}>
				<path d={outline} />
			</clipPath>
			<g clipPath={`url(#${id})`}>{children}</g>
		</>
	);
}

const PaintId = createContext("");

type SheetProps = DepthSheetProps & { children: ReactNode; area?: Area | Inset; style?: CSSProperties };

function Sheet({ children, area = {}, style, "data-depth": away = 0 }: SheetProps) {
	const [top, right, bottom, left] = Array.isArray(area) ? area : insetOf(area);
	const travel = `calc(var(--paper-u) * (${round(Math.abs(away) * 1.6)} * var(--stage-deep) + 10))`;
	return (
		<div className="absolute overflow-clip" style={{ "--travel": travel, ...style, top, right, bottom, left } as CSSProperties}>
			<div className="absolute h-[100cqh] w-[100cqw]" style={{ top: `calc(-1 * ${top})`, left: `calc(-1 * ${left})` }}>
				{children}
			</div>
		</div>
	);
}

type DrawingProps = { children: ReactNode; x?: SpotX; y?: SpotY; className?: string; style?: CSSProperties };

function Drawing({ children, x = "view", y = "floor", className, style }: DrawingProps) {
	return (
		<svg aria-hidden viewBox="0 0 100 100" className={cn("absolute size-[calc(var(--paper-u)*100)] overflow-visible", SPOT[x], SPOT[y], className)} style={style}>
			{children}
		</svg>
	);
}

type CutProps = Shape & {
	fill: string;
	light?: ReactNode;
	edge?: number;
	rim?: number;
};

function Grain({ d }: { d: string }) {
	const id = useContext(PaintId);
	return <path d={d} fill={`url(#${id}-grain)`} className="[fill-opacity:var(--tooth)]" />;
}

const CONTACT: Veil[] = [
	{ blur: 17, darkness: 0.34 },
	{ blur: 5, darkness: 0.36 },
];

const OVERHANG: Veil[] = [{ blur: 8, darkness: 0.94 }];
const PROPPED: Veil[] = [{ blur: 4, darkness: 0.6 }];
const ABOVE_BOARD = "M-1400,-100 H1400 V0 H-1400 Z";

const SPILL: Veil[] = [
	{ blur: 34, darkness: 0.62 },
	{ blur: 9, darkness: 0.5 },
];
const SEEP: Veil[] = [
	{ blur: 22, darkness: 0.7 },
	{ blur: 6, darkness: 0.5 },
];
const SPILLED: Glint = { ink: "#ffb164", from: [170, -380], reach: 760 };
const SEEPED: Glint = { ink: "#ff9d55", from: [170, -380], reach: 900, inside: true };

function SoftUnder({ shape, box, veils, glint }: { shape: Shape; box: Box; veils: Veil[]; glint?: Glint }) {
	const picture = useShadePicture(box, [shape], veils, glint);
	const { dot, left, top, columns, rows } = shadeGrid(box, veils);
	return picture ? <image href={picture} x={left} y={top} width={columns * dot} height={rows * dot} preserveAspectRatio="none" /> : null;
}

const BEND = 0.24;

const Range = ({ crest: [highest, lowest], ...cut }: CutProps & { crest: [highest: number, lowest: number] }) => (
	<>
		<SoftUnder shape={{ ...cut, turn: BEND }} box={[-1200, highest, 1200, lowest]} veils={CONTACT} />
		<g className={CANDLELIGHT}>
			<SoftUnder shape={cut} box={[-1200, highest, 1200, lowest]} veils={SPILL} glint={SPILLED} />
		</g>
		<Cut {...cut} />
		<g className={CANDLELIGHT}>
			<Within outline={cut.d}>
				<SoftUnder shape={cut} box={[-1200, highest, 1200, lowest]} veils={SEEP} glint={SEEPED} />
			</Within>
		</g>
	</>
);

function Cut({ fill, light, edge = 1.3, rim = 50, ...shape }: CutProps) {
	const { d, flip } = shape;
	return (
		<g transform={placeOf(shape)}>
			<g transform={`translate(${flip ? edge : -edge} ${-edge * 1.3}) rotate(${light ? BEND / 5 : 0})`}>
				<path d={d} fill={`color-mix(in oklab, ${fill}, var(--rim) ${rim}%)`} />
				{light ? (
					<Within outline={d}>
						<Lamplight strength={0.8} />
					</Within>
				) : null}
			</g>
			<path d={d} fill={fill} />
			{light ? <Within outline={d}>{light}</Within> : null}
			<Grain d={d} />
		</g>
	);
}

const scaleColor = (row: number) => (row % 2 === 0 ? "color-mix(in oklab, var(--curtain), var(--grass) 20%)" : "var(--curtain)");
const SCALES_BOX: Box = [-104, -10, 208, 40];
const hemBox = (row: number): Box => [-1352, 126 - row * 36, 1352, 426 - row * 36];

const Scales = ({ d, row, box }: { d: string; row: number; box?: Box }) => (
	<>
		{box ? <SoftUnder shape={{ d, x: 2.5, y: 5 }} box={box} veils={OVERHANG} /> : null}
		<path d={d} fill={scaleColor(row)} />
	</>
);

const Thread = ({ x, y, ink }: { x: number; y: number; ink: string }) => <path d={`M${x - 0.55},${y} V-2200 h1.1 V${y} Z`} fill={ink} fillOpacity="0.4" />;

const Bushes = () => (
	<>
		<Cut d={BUSH_DOMES} fill="var(--bush)" rim={30} />
		<path d={BUSH_CUTS} fill="var(--pierced)" />
	</>
);

const Blossom = ({ back, front, heart }: (typeof BLOSSOMS)[number]) => (
	<>
		<Cut {...back} fill="var(--blossom-low)" edge={1.1} rim={70} />
		<g transform={placeOf(back)}>
			<path d={front} transform="translate(1.6 2.8)" fill="var(--occlusion)" fillOpacity="0.34" />
			<Cut d={front} fill="var(--blossom)" edge={0.8} rim={80} />
			<path d={heart} fill="var(--heart)" />
		</g>
	</>
);

type GlowProps = { of: keyof typeof LIGHTS; place: number; sink: number; reach: [across: number, down: number]; strength?: number };

function Glow({ of, place, sink, reach: [across, down], strength = 1 }: GlowProps) {
	const picture = useLight(of);
	return (
		<div
			className={cn("absolute -translate-x-1/2 bg-[length:100%_100%]", LIGHTS[of].hour)}
			style={{
				left: alongSill(place),
				bottom: units(-down - sink),
				width: `calc(var(--paper-step) * ${across / 80})`,
				height: units(down * 2),
				opacity: strength,
				backgroundImage: pictureOf(picture),
			}}
		/>
	);
}

const ON_SILL = "absolute inset-x-(--paper-side) bottom-(--paper-apron)";
const FLICKERS = "will-change-[opacity] [animation:paper-theater-flicker_4.7s_linear_infinite] [animation-play-state:var(--stage-idle)]";

function Footlights() {
	return (
		<>
			<div className={cn(ON_SILL, "h-[calc(var(--paper-u)*9)] overflow-clip")}>
				{SHELLS.map((place) => (
					<Glow key={place} of="ember" place={place} sink={-9} reach={[100, 60]} strength={0.85} />
				))}
			</div>
			<div className={cn(ON_SILL, FLICKERS, "h-[calc(var(--paper-u)*80)] overflow-clip")}>
				{SHELLS.map((place) => (
					<Glow key={place} of="flame" place={place} sink={-22} reach={[70, 54]} strength={0.95} />
				))}
			</div>
			{SHELLS.map((place) => (
				<Drawing key={place} className="left-auto" style={{ left: alongSill(place) }}>
					<g className={DAYLIGHT}>
						<Within outline={ABOVE_BOARD}>
							<SoftUnder shape={{ d: SHELL, x: 3, y: 2 }} box={[-34, -50, 40, 4]} veils={PROPPED} />
						</Within>
					</g>
					<Cut d={SHELL} fill="var(--shell)" />
					<Within outline={SHELL}>
						<Light of="flame" at={[0, -9]} reach={[40, 36]} />
					</Within>
					<path d={SHELL_FOLDS} fill="var(--rib)" fillOpacity="0.42" />
				</Drawing>
			))}
		</>
	);
}

const DRAFT = [1, 0.95, 0.98, 0.88, 0.93, 0.84, 0.97, 0.9, 1, 0.92, 0.96, 0.82, 0.94, 0.99, 0.91, 0.97];
const STYLES = `
${Object.keys(LENGTHS).map((name) => `@property --paper-${name} { syntax: "<length>"; inherits: true; initial-value: 0px; }`).join("\n")}
.paper-theater > [data-stage-box] {
${Object.entries(LENGTHS).map(([name, length]) => `--paper-${name}: ${length};`).join("\n")}
--stage-unit: calc(var(--paper-u) / 0.9);
--stage-floor: calc(100% - var(--paper-apron));
}
@keyframes paper-theater-flicker { ${DRAFT.map((glow, step) => `${round((step / DRAFT.length) * 100)}% { opacity: ${glow}; }`).join(" ")} 100% { opacity: 1; } }
`;

const Lit = () => (
	<div className={cn(ON_SILL, FLICKERS)}>
		{SHELLS.map((place) => (
			<Glow key={place} of="ember" place={place} sink={4} reach={[150, 118]} strength={0.8} />
		))}
	</div>
);

function Curtain() {
	const id = useContext(PaintId);
	return (
		<>
			<path d={DRAPE} fill={`url(#${id}-scales)`} />
			{HEM.map((d, row) => (
				<Scales key={d} d={d} row={row} box={row > 0 ? hemBox(row) : undefined} />
			))}
			<path d={BRAID} fill="none" stroke="var(--occlusion)" strokeOpacity="0.3" strokeWidth="11" />
			<path d={BRAID} fill="none" stroke="var(--shell)" strokeWidth="6" />
			<Grain d={CURTAIN} />
		</>
	);
}

function Frame({ boards, area }: { boards: Board[]; area: Inset }) {
	const paint = (part: string, draw: (d: string) => ReactNode) =>
		boards.map(({ d, x, y, only }) => (
			<Drawing key={part + d} x={x} y={y} className={only}>
				{draw(d)}
			</Drawing>
		));
	return (
		<>
			<Sheet area={startLower(area, 8)}>
				{paint("mat-edge", (d) => (
					<path d={d} transform="translate(-1.1 -1.5)" fill="none" stroke="color-mix(in oklab, var(--mat), var(--rim) 40%)" strokeWidth="18" strokeLinejoin="round" />
				))}
			</Sheet>
			<Sheet area={startLower(area, 4)}>
				{paint("mat", (d) => (
					<g fill="none" strokeLinejoin="round">
						<path d={d} stroke="var(--mat)" strokeWidth="18" />
						<g stroke="var(--occlusion)" strokeOpacity="0.2" transform="translate(1.2 1.6)">
							<path d={d} strokeWidth="11" />
							<path d={d} strokeWidth="7" />
							<path d={d} strokeWidth="3.4" />
						</g>
					</g>
				))}
				{paint("edge", (d) => (
					<path d={d} transform="translate(-0.8 -1.6)" fill="color-mix(in oklab, var(--frame), var(--rim) 42%)" />
				))}
			</Sheet>
			{paint("paper", (d) => (
				<>
					<path d={d} fill="var(--frame)" />
					<Grain d={d} />
				</>
			))}
		</>
	);
}

const linesOnPhone = (subtitle: string, label: string) => Math.ceil(subtitle.length / 40) + Math.ceil(label.length / 28);

const TALLEST = [156, 118, 84, 62];

function linesAt(words: string[], letters: number) {
	let lines = 1;
	let used = -1;
	for (const { length } of words) {
		if (used + 1 + length > letters) {
			lines++;
			used = -1;
		}
		used += 1 + length;
	}
	return lines;
}

const FULL_WIDTH = /[\p{scx=Hani}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}]/gu;

function moreLinesInRow(subtitle: string) {
	const words = subtitle.replace(FULL_WIDTH, "$& ").trim().split(/\s+/);
	return linesAt(words, 68) > 4 ? linesAt(words, 62) - 4 : 0;
}

function typeSize(title: string) {
	const words = title.trim().split(/\s+/);
	const longest = Math.max(1, ...words.map(({ length }) => length));
	const sizes = TALLEST.map((tallest, index) => {
		let letters = longest;
		while (linesAt(words, letters) > index + 1) letters++;
		return `min(var(--paper-u) * ${tallest}, var(--paper-room) / ${round(Math.max(0.66 * letters, 0.68 * longest))})`;
	});
	return `max(1.25rem, ${sizes.join(", ")})`;
}

const REACHES_BELOW: [signs: RegExp, lift: number][] = [
	[/[\p{scx=Hani}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}]/u, 0.13],
	[/[,;]/, 0.2],
	[/[\u0414\u0426\u0429\u0327\u0328]/, 0.26],
	[/[\u0316-\u0319\u031c-\u0326\u0329-\u0333]/, 0.34],
	[/[^\p{scx=Latn}\p{scx=Grek}\p{scx=Cyrl}\p{scx=Hebr}\p{scx=Hani}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}\p{scx=Zyyy}\p{scx=Zinh}]/u, 0.34],
];

function liftOf(title: string) {
	const letters = title.toUpperCase().normalize("NFD");
	return Math.max(0, ...REACHES_BELOW.map(([signs, lift]) => (signs.test(letters) ? lift : 0)));
}

function Title({ children }: { children: string }) {
	const id = useContext(PaintId);
	const blur = useShadowBlur();
	const paper = usePaper();
	const dusk = useLight("dusk");
	const Tag = blur > 0 ? "div" : "h1";
	const shadow: CSSProperties = { color: SHADOW_INK, filter: `blur(calc(var(--stage-px) * ${blur}))` };
	const paint = {
		"--paper": pictureOf(paper),
		"--dusk": pictureOf(dusk),
		filter: `url(#${id}-letters)`,
		textShadow: "0.9px 1.3px color-mix(in oklab, var(--letters), var(--occlusion) 78%), -1px -1.4px var(--rim)",
	} as CSSProperties;
	return (
		<Tag
			className={cn(
				VOICE,
				"absolute bottom-[calc(var(--paper-apron)+var(--paper-u)*124-0.182em+var(--lift))] left-[calc(50%-var(--paper-room)/2)] w-(--paper-room) text-center leading-[0.92] font-black tracking-[-0.01em] text-balance [overflow-wrap:break-word] hyphens-auto uppercase",
				blur > 0
					? "opacity-[calc(var(--stage-shade)*var(--veil))]"
					: "text-(--letters) after:absolute after:inset-0 after:-bottom-(--lift) after:bg-[image:var(--paper),var(--dusk)] after:bg-[length:calc(var(--paper-u)*256),var(--letter-light)] after:bg-[position:0_0,50%_-14%] after:bg-clip-text after:text-transparent after:content-[attr(data-title)_/_''] after:[text-shadow:none]",
			)}
			data-title={children}
			style={{ "--lift": `${liftOf(children)}em`, fontSize: typeSize(children), ...(blur > 0 ? shadow : paint) } as CSSProperties}
		>
			{children}
		</Tag>
	);
}

function Paints() {
	const id = useContext(PaintId);
	const paper = usePaper();
	return (
		<svg aria-hidden width="0" height="0" className="absolute">
			<pattern id={`${id}-grain`} width={TILE} height={TILE} patternUnits="userSpaceOnUse">
				{paper ? <image href={paper} width={TILE} height={TILE} /> : null}
			</pattern>
			<pattern id={`${id}-scales`} {...SCALE_TILE} patternUnits="userSpaceOnUse">
				{SCALE_ROWS.map((place, row) => (
					<g key={place.y} transform={placeOf(place)}>
						<Scales d={SCALES} row={row + 1} box={SCALES_BOX} />
					</g>
				))}
			</pattern>
			<filter id={`${id}-letters`} x="-4%" y="-12%" width="108%" height="124%" colorInterpolationFilters="sRGB">
				<feGaussianBlur in="SourceAlpha" stdDeviation="1.5" />
				<feComponentTransfer result="rounded">
					<feFuncA type="linear" slope="8" intercept="-3.5" />
				</feComponentTransfer>
				<feComposite in="SourceGraphic" in2="rounded" operator="in" />
			</filter>
		</svg>
	);
}

const TICKET_BITE = Array.from({ length: 7 }, (_, step) => {
	const turn = (step / 12) * Math.PI;
	return { along: `${round(Math.sin(turn) * 38) / 100}em`, down: `${round(Math.cos(turn) * 38) / 100}em` };
});
const TICKET_CUT = `polygon(${[
	...TICKET_BITE.map(({ along, down }) => `${along} ${down}`),
	...TICKET_BITE.map(({ along, down }) => `calc(100% - ${along}) ${down}`).reverse(),
	"100% 100%",
	"0 100%",
].join(", ")})`;
const TICKET_BOX: Box = [0, 0, 198, 54];
const TICKET_SHAPES: Shape[] = [{ d: "M0,0 H198 V54 H0 Z" }];
const TICKET_VEILS: Veil[] = [{ blur: 5, darkness: 0.5 }];

type Cues = { bow: () => void; onCtaClick?: () => void };

const TicketCues = createContext<Cues>({ bow: () => {} });

function Ticket({ label, href }: { label: string; href?: string }) {
	const { bow, onCtaClick } = useContext(TicketCues);
	const Action = href ? "a" : "button";
	const paper = usePaper();
	const shadow = useShadePicture(TICKET_BOX, TICKET_SHAPES, TICKET_VEILS);
	const lastPress = useRef(Number.NEGATIVE_INFINITY);
	const press = (at: number) => {
		lastPress.current = at;
		bow();
	};
	return (
		<Action
			{...(href ? { href } : { type: "button" as const })}
			onPointerDown={({ button, pointerType, timeStamp }: PointerEvent) => {
				if (button === 0 && pointerType === "mouse") press(timeStamp);
			}}
			onKeyDown={({ key, repeat, timeStamp }: KeyboardEvent) => {
				if (!repeat && (key === "Enter" || (key === " " && !href))) press(timeStamp);
			}}
			onClick={({ timeStamp }: MouseEvent) => {
				if (timeStamp - lastPress.current > 900) bow();
				lastPress.current = Number.NEGATIVE_INFINITY;
				onCtaClick?.();
			}}
			className={cn(
				VOICE,
				"group/ticket relative ms-auto min-h-11 shrink-0 cursor-pointer rounded-md text-[max(1.0625rem,calc(var(--paper-u)*24))] font-semibold text-(--ticket-print) outline-none before:pointer-events-none before:absolute before:-inset-x-4 before:-top-2 before:-bottom-2 before:rounded-lg before:outline-(--frame-ink) focus-visible:before:outline-2 @max-xl:mx-auto",
			)}
		>
			<svg aria-hidden viewBox="0 0 100 4" preserveAspectRatio="none" className="absolute -inset-x-3 -bottom-0.5 h-1 w-[calc(100%+1.5rem)]">
				<path d="M0,2 L1,1 H99 L100,2 L99,4 H1 Z" fill="rgb(255 255 255 / 0.42)" />
				<path d="M0,2 L1,0 H99 L100,2 L99,3 H1 Z" fill="rgb(20 10 6 / 0.7)" />
			</svg>
			<span className="-mx-8 -mt-8 block overflow-clip px-8 pt-8">
				<span className="block translate-y-[10%] transition-transform duration-300 ease-out will-change-transform group-hover/ticket:translate-y-0 group-active/ticket:translate-y-[22%]">
					<span className="relative block">
						<span
							aria-hidden
							className="absolute -top-[0.46em] -right-[0.88em] -bottom-[0.92em] -left-[0.5em] bg-[length:100%_100%]"
							style={{ backgroundImage: pictureOf(shadow) }}
						/>
						<span
							aria-hidden
							className="absolute inset-0 -translate-x-[calc(var(--paper-u)*1.1)] -translate-y-[calc(var(--paper-u)*1.5)]"
							style={{ clipPath: TICKET_CUT, backgroundColor: "color-mix(in oklab, var(--ticket), var(--rim) 45%)" }}
						/>
						<span
							className="relative block pt-[0.72em] pr-[3.1em] pb-[1em] pl-[1.5em]"
							style={{ clipPath: TICKET_CUT, backgroundColor: "var(--ticket)", backgroundImage: pictureOf(paper), backgroundSize: `calc(var(--paper-u) * ${TILE})` }}
						>
							{label}
							<svg aria-hidden viewBox="0 0 4 100" className="absolute top-0 right-[2.05em] h-[4.6em]">
								<path d={PERFORATION} fill="rgb(30 12 6 / 0.5)" />
							</svg>
						</span>
					</span>
				</span>
			</span>
		</Action>
	);
}

const TWIG = { "--paper-u": "var(--paper-twig)" } as CSSProperties;

type Play = { title: string; subtitle: string; label: string; href?: string };

const setTheStage = ({ title, subtitle, label, href }: Play) => [
	<Sheet key="sky" data-depth={1.5} data-enter="still" data-delay={0.01}>
		<div className="absolute -inset-1/2 bg-(--sky)" />
		<Drawing>
			<Lamplight strength={1} />
			<Light of="halo" at={LAMP.at} reach={[330, 330]} />
			<Grain d="M-1400,-1200 H1400 V200 H-1400 Z" />
		</Drawing>
		<Drawing y="top">
			<path d={STARS} fill="#ffe9c4" className={CANDLELIGHT} />
		</Drawing>
	</Sheet>,

	<Sheet key="sun-string" area={{ low: 325, from: 165, to: 175 }} data-depth={1.38} data-enter="drop" data-delay={1.05}>
		<Drawing>
			<Thread x={170} y={-325} ink="var(--twig-ink)" />
		</Drawing>
	</Sheet>,

	<Sheet key="sun" area={{ high: 575, low: 290, from: 30, to: 310 }} shade={<Shades casts={CASTS.sun} />} data-depth={1.38} data-shadow={0.55} data-enter="lift" data-delay={1.05}>
		<Drawing>
			<Cut d={SUN} fill="var(--sun)" />
		</Drawing>
	</Sheet>,

	<Sheet key="far" area={{ high: 652 }} data-depth={1.25} data-delay={0.45}>
		<Drawing>
			<Range d={FAR_RANGE} crest={[-600, -340]} fill="var(--far)" light={<Lamplight strength={0.7} />} />
		</Drawing>
	</Sheet>,

	<Sheet key="mist" area={{ high: 606, low: 400 }} shade={<Shades casts={CASTS.mist} />} data-depth={1.1} data-shadow={0.7} data-enter="drop" data-delay={0.52} data-swing={3.7}>
		<Drawing x="mist">
			<Cut d={MIST} fill="var(--mist)" light={<Lamplight strength={0.6} />} />
		</Drawing>
	</Sheet>,

	<Sheet key="mid" area={{ high: 590 }} shade={<Shades casts={CASTS.pagoda} />} data-depth={0.98} data-shadow={0.5} data-delay={0.6}>
		<Drawing x="tower" y="built">
			<Cut {...PAGODA} fill="var(--mid)" light={<Lamplight strength={0.5} />} />
			<path d={PAGODA_WINDOWS} fill="var(--window)" />
			<Light of="hearth" at={[560, -440]} reach={[64, 96]} strength={0.4} />
		</Drawing>
		<Drawing>
			<Range d={MID_RANGE} crest={[-454, -314]} fill="var(--mid)" light={<Lamplight strength={0.46} />} />
		</Drawing>
	</Sheet>,

	...CRANES.map((crane) => {
		const { d, x, y, size, depth, swing, turn, needs } = crane;
		const rope = { "--needs": `calc(var(--paper-u) * ${needs})` } as CSSProperties;
		return (
			<Sheet
				key={`crane${x}`}
				area={{ spot: "center", low: -y - 24, from: x - 74 * size, to: x + 64 * size }}
				style={rope}
				shade={<Shades casts={craneCast(crane)} style={rope} />}
				data-depth={depth}
				data-shadow={0.9}
				data-enter="drop"
				data-delay={1.2 - depth * 0.6}
				data-swing={swing}
				data-turn={turn}
				data-pivot={`calc(50% + var(--paper-u) * ${x}) 0%`}
			>
				<Drawing x="center" y="aloft">
					<Thread x={x - 4 * size} y={y - 4} ink="var(--frame-ink)" />
					<Cut d={d} x={x} y={y} size={size} fill="var(--bird)" edge={0.8} />
				</Drawing>
			</Sheet>
		);
	}),

	<Sheet key="hill" area={{ high: 430 }} shade={<Shades casts={CASTS.hill} />} data-depth={0.76} data-shadow={0.6} data-delay={0.75}>
		<Drawing>
			<Cut {...GATE} fill="var(--hill)" />
			{HOUSES.map((house) => (
				<g key={house.x}>
					<path d={HEARTH} transform={placeOf(house)} fill="var(--window)" />
					<Cut {...house} fill="var(--hill)" />
				</g>
			))}
			<Light of="hearth" at={[-470, -326]} reach={[84, 46]} strength={0.62} />
			<Light of="hearth" at={[-374, -320]} reach={[66, 36]} strength={0.62} />
			<Range d={HILL} crest={[-332, -250]} fill="var(--hill)" light={<Crestlight />} />
		</Drawing>
	</Sheet>,

	title ? (
		<Sheet
			key="title"
			shade={<Title>{title}</Title>}
			data-depth={0.62}
			data-shadow={0.75}
			data-delay={0.83}
		>
			<Title>{title}</Title>
		</Sheet>
	) : null,

	<Sheet key="field" area={{ high: 230 }} data-depth={0.48} data-delay={0.9}>
		{TERRACES.map((d, step) => (
			<Drawing key={d} x="center">
				{step === 2 ? <Bushes /> : null}
				<Range d={d} {...TERRACE_LOOKS[step]} />
			</Drawing>
		))}
		<Drawing x="center">
			<Within outline={TERRACES[0]}>
				<Light of="ember" at={[0, 40]} reach={[1700, 240]} strength={0.5} />
			</Within>
		</Drawing>
		<Lit />
	</Sheet>,

	<Sheet key="flare" area={{ high: 420 }} data-depth={0.47} data-enter="flare" data-delay={1.25}>
		<div className={ON_SILL}>
			{SHELLS.map((place) => (
				<Glow key={place} of="flare" place={place} sink={-6} reach={[190, 250]} />
			))}
		</div>
	</Sheet>,

	...WINGS.map(({ x, firs, firCasts, firArea }) => (
		<Sheet key={`firs-${x}`} area={firArea} shade={<Shades casts={firCasts} />} data-depth={0.36} data-shadow={0.7} data-delay={0.86}>
			<Drawing x={x}>
				{firs.map((tree) => (
					<Cut key={tree.d} {...tree} fill="var(--fir)" rim={24} />
				))}
			</Drawing>
		</Sheet>
	)),

	...WINGS.map(({ x, grass, grassCasts, grassArea }) => (
		<Sheet key={`grass-${x}`} area={grassArea} shade={<Shades casts={grassCasts} />} data-depth={0.24} data-shadow={0.6} data-delay={0.94}>
			<Drawing x={x}>
				<Cut {...grass} fill="var(--grass)" rim={14} />
			</Drawing>
		</Sheet>
	)),

	<Sheet
		key="curtain"
		area={["-90cqh", "calc(var(--paper-side) - var(--travel))", "calc(100cqh - var(--paper-u) * 330)", "calc(var(--paper-side) - var(--travel))"]}
		shade={<Shades casts={CASTS.curtain} />}
		data-depth={0.12}
		data-shadow={1.1}
		data-enter="lift"
		data-delay={0}
	>
		<Drawing x="center" y="top">
			<Curtain />
		</Drawing>
	</Sheet>,

	<Sheet
		key="frame-top"
		area={FRAME_TOP}
		shade={
			<>
				<Shades casts={CASTS.frame} />
				<FootlightShades />
			</>
		}
		data-depth={0}
		data-shadow={1.1}
		data-enter="still"
		data-sharp
	>
		<Frame boards={[BOARDS.top, ...BOARDS.left, ...BOARDS.right]} area={FRAME_TOP} />
	</Sheet>,

	...FRAME_STRIPS.map(({ key, area, boards }) => (
		<Sheet key={`frame-${key}`} area={area} data-depth={0} data-enter="still" data-sharp>
			<Frame boards={boards} area={area} />
			{key === "bottom" ? <Footlights /> : null}
		</Sheet>
	)),

	<Sheet
		key="branch"
		area={["calc(var(--paper-u) * -20)", "calc(100cqw - var(--paper-u) * 420)", "calc(100cqh - var(--paper-u) * 280)", BESIDE]}
		style={TWIG}
		shade={<Shades casts={CASTS.branch} style={TWIG} />}
		data-depth={-0.3}
		data-shadow={1.5}
		data-enter="drop"
		data-delay={1.15}
		data-swing={4.6}
		data-pivot="0% 8%"
	>
		<Drawing x="corner" y="top">
			<Cut d={BRANCH} fill="var(--twig-ink)" rim={30} />
			{BUDS.map((bud) => (
				<path key={bud.x} d={bud.d} transform={placeOf(bud)} fill="var(--blossom-low)" />
			))}
			{BLOSSOMS.map((blossom) => (
				<Blossom key={blossom.back.x} {...blossom} />
			))}
		</Drawing>
	</Sheet>,

	<div key="copy" data-depth={0} data-enter="still" data-sharp className="absolute inset-0">
		<Paints />
		<div className="absolute inset-x-[calc(var(--paper-side)+1cqw)] bottom-0 flex min-h-(--paper-apron) items-center justify-between gap-8 text-(--frame-ink) @max-xl:flex-col @max-xl:justify-center @max-xl:gap-4 @max-xl:text-center">
			{subtitle ? <p className={cn(VOICE, "max-w-[46ch] text-[max(0.9375rem,calc(var(--paper-u)*23))] leading-[1.4] font-medium text-balance")}>{subtitle}</p> : null}
			{label ? <Ticket label={label} href={href} /> : null}
		</div>
	</div>,
];

export default function PaperTheater({
	title: anyTitle = "Seven Shades",
	subtitle: anySubtitle = "A play for seven sheets of paper and one lamp. You can see the strings. Curtain at seven.",
	ctaLabel: anyLabel = "Take a seat",
	ctaHref,
	onCtaClick,
	hour = "auto",
	className,
	style,
	ref,
	...stage
}: PaperTheaterProps) {
	const title = `${anyTitle ?? ""}`;
	const subtitle = `${anySubtitle ?? ""}`;
	const label = `${anyLabel ?? ""}`;

	const id = useId();
	const theater = useRef<DepthStageHandle>(null);
	const sheets = useMemo(() => setTheStage({ title, subtitle, label, href: ctaHref }), [title, subtitle, label, ctaHref]);

	const bow = useCallback(() => theater.current?.bow(), []);
	useImperativeHandle(ref, () => ({ bow }), [bow]);

	return (
		<PaintId value={id}>
			<style href="paper-theater" precedence="default">
				{STYLES}
			</style>
			<TicketCues value={{ bow, onCtaClick }}>
				<DepthStage
					{...stage}
					ref={theater}
					className={cn("paper-theater bg-(--frame) print:[print-color-adjust:exact]", HOUR[hour] ?? HOUR.auto, className)}
					style={
						{
							...PALETTE,
							"--copy": subtitle || label ? 1 : 0.4,
							"--more-lines": Math.max(0, linesOnPhone(subtitle, label) - 3),
							"--more-row-lines": moreLinesInRow(subtitle),
							...style,
						} as CSSProperties
					}
				>
					{sheets}
				</DepthStage>
			</TicketCues>
		</PaintId>
	);
}
