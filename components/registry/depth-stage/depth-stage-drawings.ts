export type Shape = { d: string; x?: number; y?: number; size?: number; flip?: boolean; turn?: number; squash?: number };

export const round = (value: number) => Math.round(value * 10) / 10;

const dot = ([x, y, r]: number[]) => `M${x - r},${y} a${r},${r} 0 1 0 ${2 * r},0 a${r},${r} 0 1 0 ${-2 * r},0 Z`;

const BRANCH_REACH = [0.14, 0.27, 0.38, 0.5, 0.6, 0.72, 0.82, 0.92, 1];
const LEFT_SHARE = [1, 0.86, 1.1, 0.92, 1.05, 0.9, 1.06, 0.95, 1];
const RIGHT_SHARE = [0.9, 1.08, 0.93, 1.06, 0.92, 1.08, 0.94, 1.04, 0.95];

function fir(x: number, foot: number, height: number, spread: number) {
	const top = foot - height;
	const half = (sign: 1 | -1, shares: number[]) => {
		const branches = BRANCH_REACH.map((reach, tier) => {
			const width = spread * reach * shares[tier];
			const y = top + height * (0.07 + tier * 0.094);
			const drop = height * 0.03 + width * 0.2;
			const at = (share: number, fall: number) => `${round(x + sign * width * share)},${round(y + drop * fall)}`;
			return `Q${at(0.5, 0.3)} ${at(1, 1)} L${at(0.82, 0.78)} ${at(0.74, 1.14)} ${at(0.56, 0.7)} ${at(0.46, 1.04)} ${at(0.22, 0.62)}`;
		});
		const trunk = sign * Math.max(3, height * 0.018);
		return `M${x},${round(top - height * 0.03)} ${branches.join(" ")} L${round(x + trunk)},${round(foot - height * 0.1)} ${round(x + trunk * 1.3)},${foot} H${x} Z`;
	};
	return `${half(1, RIGHT_SHARE)} ${half(-1, LEFT_SHARE)}`;
}

const blade = ([x, height, bend, width]: number[]) =>
	`M${x - width / 2},60 Q${round(x - width / 2 + bend * 0.1)},${round(-height * 0.62)} ${round(x + bend)},${-height} Q${round(x + width / 2 + bend * 0.24)},${round(-height * 0.5)} ${x + width / 2},60 Z`;

const CROWN = 58;
const BOW = 7200;
const archAt = (x: number) => CROWN + (x * x) / BOW;
const archLine = (offset: number) => {
	const bend = (1300 * 1300) / BOW;
	return `M-1300,${round(CROWN + offset + bend)} Q0,${round(CROWN + offset - bend)} 1300,${round(CROWN + offset + bend)}`;
};

const SEAM = -42;
const SCALE = { width: 104, reach: 40, step: 36 };
export const SCALE_TILE = { width: SCALE.width, height: SCALE.step * 2 };

function hemRow(row: number) {
	const { width, reach, step } = SCALE;
	const start = -13 * width + (row % 2 === 0 ? width / 2 : 0);
	const hang = 74 - row * step;
	const cusps = Array.from({ length: 26 }, (_, index) => start + (index + 1) * width);
	const end = cusps[25];
	const lid = round(CROWN + (start * end) / BOW + SEAM);
	const drops = cusps.map((x) => `A${width / 2},${reach} 0 0 0 ${x},${round(archAt(x) + hang)}`);
	return `M${start},${round(archAt(start) + SEAM)} V${round(archAt(start) + hang)} ${drops.join(" ")} V${round(archAt(end) + SEAM)} Q${(start + end) / 2},${lid} ${start},${round(archAt(start) + SEAM)} Z`;
}

const scale = (x: number) => `M${x},-80 V0 A${SCALE.width / 2},${SCALE.reach} 0 0 0 ${x + SCALE.width},0 V-80 Z`;

export const HEM = [0, 1, 2].map(hemRow);
export const SCALES = [-SCALE.width, 0, SCALE.width].map(scale).join(" ");
export const SCALE_ROWS = [0, 1, 2, 3, 4].map((row) => ({ x: row % 2 === 0 ? 0 : -SCALE.width / 2, y: 108 - row * SCALE.step }));
export const BRAID = archLine(SEAM);
export const DRAPE = `${BRAID} V-1000 H-1300 Z`;
export const CURTAIN = `${DRAPE} ${HEM[0]}`;

function pagoda(x: number, foot: number, size: number) {
	const half = (sign: 1 | -1) => {
		const at = (across: number, up: number) => `${round(x + sign * size * across)},${round(foot - size * up)}`;
		const tiers = Array.from({ length: 5 }, (_, tier) => {
			const eave = 0.2 + tier * 0.35;
			const reach = 0.52 - tier * 0.055;
			const wall = 0.25 - tier * 0.026;
			return `L${at(wall, tier * 0.35 - 0.02)} ${at(wall, eave)} ${at(reach * 0.88, eave - 0.025)} ${at(reach, eave + 0.05)} Q${at(reach * 0.62, eave + 0.02)} ${at(wall * 0.96, eave + 0.16)}`;
		});
		return `M${at(0, -0.42)} L${at(0.25, -0.42)} ${tiers.join(" ")} L${at(0.024, 1.78)} ${at(0.01, 2.45)} ${at(0, 2.45)} Z`;
	};
	return `${half(1)} ${half(-1)}`;
}

const SHELL_LOBES = 7;
const LOBE_ROUND = 7;
const onRim = (lobe: number): [x: number, y: number] => {
	const angle = Math.PI * (0.07 + (0.86 * lobe) / SHELL_LOBES);
	return [-Math.cos(angle) * 31, -12 - Math.sin(angle) * 34];
};
const topOfLobe = (lobe: number): [x: number, y: number] => {
	const [fromX, fromY] = onRim(lobe);
	const [toX, toY] = onRim(lobe + 1);
	const width = Math.hypot(toX - fromX, toY - fromY);
	const rise = LOBE_ROUND - Math.sqrt(LOBE_ROUND ** 2 - (width / 2) ** 2);
	return [(fromX + toX) / 2 + ((toY - fromY) / width) * rise, (fromY + toY) / 2 - ((toX - fromX) / width) * rise];
};
const rimAt = (point: number[]) => point.map(round).join(",");
const lobes = Array.from({ length: SHELL_LOBES }, (_, lobe) => lobe);

export const SHELL = `M-9,0 L${rimAt(onRim(0))} ${lobes.map((lobe) => `A${LOBE_ROUND},${LOBE_ROUND} 0 0 1 ${rimAt(onRim(lobe + 1))}`).join(" ")} L9,0 Z`;
export const SHELL_FOLDS = lobes.map((lobe) => `M0,-4 L${rimAt(topOfLobe(lobe))} A${LOBE_ROUND},${LOBE_ROUND} 0 0 1 ${rimAt(onRim(lobe + 1))} Z`).join(" ");

const TORII =
	"M-62,-97 Q0,-83 62,-97 L58,-84 Q46,-80 35,-78 L36.4,-65 H48 V-57 H37.3 L41,4 H29 L26.6,-57 H-26.6 L-29,4 H-41 L-37.3,-57 H-48 V-65 H-36.4 L-35,-78 Q-46,-80 -58,-84 Z M4,-75.5 V-65 H26.2 L25,-77 Z M-4,-75.5 L-25,-77 L-26.2,-65 H-4 Z";

export const HEARTH = "M-29,-20 H29 V-5 H-29 Z M-6,-51 H6 V-40 H-6 Z";

const FARMHOUSE =
	"M-40,20 V-26 L-57,-20 C-38,-39 -24,-59 -15,-75 L-20,-81 L-12,-79 H12 L20,-81 L15,-75 C24,-59 38,-39 57,-20 L40,-26 V20 Z M-28,-19 V-6 H-13 V-19 Z M-7,-19 V-6 H7 V-19 Z M13,-19 V-6 H28 V-19 Z M-5,-50 V-41 H5 V-50 Z";

const CRANE =
	"M-62,7 L-48,0 C-45,-4 -39,-4 -36,0 C-30,4 -26,2 -19,0 C-28,-14 -34,-28 -33,-48 L-30,-52 L-28,-43 L-22,-47 L-20,-34 C-19,-22 -17,-10 -14,-4 C-16,-22 -8,-41 10,-60 L15,-62 L14,-52 L22,-55 L19,-45 L27,-47 L22,-37 C24,-24 22,-12 17,1 L20,2 L50,-4 L51,-2 L22,7 C10,12 -6,11 -18,6 C-26,5 -32,8 -39,5 C-43,6 -48,5 -62,7 Z";

export const SUN = "M45,-440 a125,125 0 1 0 250,0 a125,125 0 1 0 -250,0 Z";

export const FAR_RANGE =
	"M-1400,120 V-400 Q-1180,-410 -1060,-520 L-1048,-524 Q-960,-410 -800,-384 Q-600,-410 -478,-592 L-452,-600 Q-330,-430 -110,-378 Q40,-344 160,-342 Q330,-352 462,-478 L478,-482 Q560,-402 690,-390 Q860,-420 976,-566 L992,-570 Q1090,-420 1400,-384 V120 Z";

export const MID_RANGE =
	"M-1400,120 V-330 C-1200,-340 -1120,-420 -980,-424 C-900,-426 -840,-372 -760,-376 C-690,-380 -640,-436 -560,-430 C-470,-424 -420,-366 -330,-352 C-220,-336 -120,-330 -20,-322 C90,-316 230,-318 330,-334 C420,-350 470,-392 560,-400 C650,-406 700,-450 790,-452 C900,-454 980,-380 1100,-366 C1200,-356 1300,-350 1400,-340 V120 Z";

export const HILL =
	"M-1400,120 V-290 C-1200,-320 -1040,-252 -860,-258 C-700,-264 -600,-320 -440,-320 C-300,-320 -220,-282 -90,-290 C20,-296 90,-330 170,-330 C270,-330 340,-286 470,-282 C620,-278 720,-334 880,-330 C1060,-326 1200,-280 1400,-290 V120 Z";

const BUSH_LOBES = 9;

function bush([x, foot, reach]: number[]) {
	const rim = Array.from({ length: BUSH_LOBES + 1 }, (_, lobe) => {
		const angle = (Math.PI * lobe) / BUSH_LOBES;
		return `${round(x - Math.cos(angle) * reach)},${round(foot - Math.sin(angle) * reach * 0.88)}`;
	});
	return `M${rim[0]} ${rim.slice(1).map((point) => `A${round(reach * 0.2)},${round(reach * 0.2)} 0 0 1 ${point}`).join(" ")} V${foot + 60} H${x - reach} Z`;
}

function leafCuts([x, foot, reach]: number[]) {
	return [0.36, 0.6, 0.83]
		.flatMap((share, ring) => {
			const count = 4 + ring * 3;
			return Array.from({ length: count }, (_, leaf) => {
				const angle = Math.PI * (0.08 + (0.84 * (leaf + 0.5)) / count);
				const at = (out: number, aside: number) =>
					`${round(x - (Math.cos(angle) * out + Math.sin(angle) * aside) * reach)},${round(foot - (Math.sin(angle) * out - Math.cos(angle) * aside) * reach * 0.88)}`;
				return `M${at(share - 0.09, 0)} Q${at(share, 0.055)} ${at(share + 0.1, 0)} Q${at(share, -0.055)} ${at(share - 0.09, 0)} Z`;
			});
		})
		.join(" ");
}

export const TERRACES = [
	"M-1400,120 V-150 C-1200,-170 -1060,-168 -900,-144 C-790,-127 -700,-121 -590,-119 C-430,-116 -330,-112 -190,-113 C-60,-114 40,-119 170,-118 C310,-117 420,-112 590,-118 C710,-122 800,-130 900,-147 C1060,-170 1200,-170 1400,-150 V120 Z",
	"M-1400,120 V-100 C-1100,-130 -900,-120 -700,-112 C-520,-104 -400,-78 -180,-82 C20,-86 160,-92 340,-84 C540,-74 700,-104 900,-116 C1100,-126 1260,-116 1400,-100 V120 Z",
	"M-1400,120 V-60 C-1100,-84 -900,-74 -640,-62 C-420,-52 -260,-38 -60,-44 C160,-50 300,-54 520,-44 C760,-34 960,-74 1400,-60 V120 Z",
];

const BUSHES = [
	[-452, -48, 50],
	[-378, -46, 32],
	[-76, -40, 30],
	[196, -44, 44],
	[262, -46, 28],
	[486, -44, 38],
];
export const BUSH_DOMES = BUSHES.map(bush).join(" ");
export const BUSH_CUTS = BUSHES.map(leafCuts).join(" ");

export const MIST =
	"M-760,-408 a17,17 0 0 1 0,-34 H-560 a14,14 0 0 0 0,-28 H-610 a13,13 0 0 1 0,-26 H-330 a13,13 0 0 1 0,26 H-380 a14,14 0 0 0 0,28 H-190 a17,17 0 0 1 0,34 Z M330,-520 a15,15 0 0 1 0,-30 H470 a12,12 0 0 0 0,-24 H440 a12,12 0 0 1 0,-24 H690 a12,12 0 0 1 0,24 H640 a12,12 0 0 0 0,24 H1020 a15,15 0 0 1 0,30 Z";

function limb(points: number[][]) {
	const sides = points.map(([x, y, thick], index) => {
		const [fromX, fromY] = points[Math.max(0, index - 1)];
		const [toX, toY] = points[Math.min(points.length - 1, index + 1)];
		const length = Math.hypot(toX - fromX, toY - fromY);
		const acrossX = (-(toY - fromY) / length) * (thick / 2);
		const acrossY = ((toX - fromX) / length) * (thick / 2);
		return { upper: `${round(x - acrossX)},${round(y - acrossY)}`, lower: `${round(x + acrossX)},${round(y + acrossY)}` };
	});
	return `M${sides.map(({ upper }) => upper).join(" L")} L${sides.map(({ lower }) => lower).reverse().join(" ")} Z`;
}

export const BRANCH = [
	[[-900, 42, 62], [-770, 20, 60], [-640, 48, 58], [-520, 22, 56], [-420, 46, 54], [-340, 26, 52], [-268, 54, 49], [-210, 50, 46], [-140, 78, 42], [-70, 70, 38], [-20, 84, 33], [24, 74, 31], [66, 98, 27], [118, 94, 23], [160, 116, 20], [212, 108, 16], [262, 130, 12], [312, 126, 9], [356, 146, 6], [404, 142, 2.5]],
	[[104, 96, 15], [128, 70, 11], [164, 56, 8], [186, 24, 5], [214, 12, 2.5]],
	[[172, 116, 13], [196, 146, 10], [198, 186, 8], [226, 222, 5], [230, 262, 2.5]],
	[[262, 130, 8], [290, 162, 6], [322, 180, 4], [334, 208, 2]],
]
	.map(limb)
	.join(" ");

function petals(reach: number) {
	return Array.from({ length: 5 }, (_, petal) => {
		const angle = (petal * Math.PI * 2) / 5;
		const at = (across: number, out: number) =>
			`${round((across * Math.cos(angle) + out * Math.sin(angle)) * reach)},${round((across * Math.sin(angle) - out * Math.cos(angle)) * reach)}`;
		return `M0,0 C${at(-0.28, 0.16)} ${at(-0.6, 0.64)} ${at(-0.17, 1)} L${at(0, 0.86)} ${at(0.17, 1)} C${at(0.6, 0.64)} ${at(0.28, 0.16)} 0,0 Z`;
	}).join(" ");
}

function stamens(reach: number) {
	const threads = Array.from({ length: 10 }, (_, thread) => {
		const angle = (thread / 10) * Math.PI * 2;
		const length = reach * (thread % 2 === 0 ? 0.44 : 0.32);
		const at = (along: number, aside: number) => `${round(Math.sin(angle) * along + Math.cos(angle) * aside)},${round(Math.sin(angle) * aside - Math.cos(angle) * along)}`;
		return `M${at(0, -0.8)} L${at(length, -0.5)} ${at(length, 0.5)} ${at(0, 0.8)} Z`;
	});
	return `${dot([0, 0, round(reach * 0.1)])} ${threads.join(" ")}`;
}

export const BLOSSOMS = [
	{ x: 46, y: 66, size: 45, turn: 12, squash: 1 },
	{ x: 112, y: 118, size: 33, turn: 50, squash: 0.86 },
	{ x: 180, y: 46, size: 31, turn: -20, squash: 0.92 },
	{ x: 208, y: 184, size: 36, turn: 28, squash: 1 },
	{ x: 262, y: 118, size: 24, turn: 64, squash: 0.8 },
	{ x: 318, y: 140, size: 31, turn: -8, squash: 0.94 },
	{ x: 332, y: 204, size: 20, turn: 40, squash: 0.76 },
].map(({ size, ...place }) => ({
	back: { ...place, d: petals(size) },
	front: petals(size * 0.7),
	heart: stamens(size),
}));

const BUD = "M0,10 C-10,6 -9,-7 0,-12.5 C9,-7 10,6 0,10 Z";

export const BUDS = [
	{ d: BUD, x: 218, y: 8, size: 0.9, turn: 60 },
	{ d: BUD, x: 154, y: 58, size: 0.75, turn: -30 },
	{ d: BUD, x: 232, y: 268, size: 0.95, turn: 170 },
	{ d: BUD, x: 410, y: 141, size: 0.9, turn: 84 },
	{ d: BUD, x: 362, y: 138, size: 0.75, turn: 20 },
];

const GRASS = [
	[10, 150, 70, 13],
	[26, 214, 34, 14],
	[44, 118, 86, 12],
	[58, 178, -22, 13],
	[74, 96, 60, 12],
	[92, 138, 46, 12],
	[112, 74, 66, 11],
	[130, 104, -26, 11],
	[150, 58, 48, 10],
	[176, 72, 30, 10],
	[204, 42, 34, 9],
	[-14, 190, 58, 14],
	[-34, 240, 40, 15],
]
	.map(blade)
	.join(" ");

export const STARS = [
	[-610, 210, 2.2],
	[-520, 300, 1.5],
	[-388, 226, 2.6],
	[-300, 330, 1.4],
	[-196, 246, 1.8],
	[-60, 218, 1.4],
	[384, 236, 1.6],
	[560, 214, 1.5],
	[660, 296, 2],
	[-700, 350, 1.6],
	[740, 226, 2.4],
	[-460, 392, 1.3],
]
	.map(dot)
	.join(" ");

export const PERFORATION = Array.from({ length: 14 }, (_, hole) => dot([2, 5 + hole * 7, 1.3])).join(" ");

export const CRANES = [
	{ d: CRANE, x: -396, y: -556, size: 0.72, depth: 0.94, swing: 3.4, turn: 34, needs: 1200 },
	{ d: CRANE, x: -120, y: -560, size: 0.86, depth: 0.89, swing: 2.9, turn: 46, needs: 0 },
	{ d: CRANE, x: -256, y: -498, size: 1.15, depth: 0.84, swing: 4.1, turn: 40, needs: 960 },
];

export const PAGODA = { d: pagoda(560, -394, 74) };
export const PAGODA_WINDOWS = Array.from({ length: 5 }, (_, tier) => `M557,${-398 - tier * 25.9} V${-406 - tier * 25.9} a3,3 0 0 1 6,0 V${-398 - tier * 25.9} Z`).join(" ");
export const GATE = { d: TORII, x: 170, y: -326 };
export const HOUSES = [
	{ d: FARMHOUSE, x: -470, y: -314 },
	{ d: FARMHOUSE, x: -374, y: -310, size: 0.8 },
];

export const LEFT_FIRS = [{ d: fir(26, 30, 540, 108) }, { d: fir(112, 30, 330, 66) }];
export const RIGHT_FIRS = [{ d: fir(-20, 30, 450, 96) }, { d: fir(-100, 30, 280, 60) }];
export const LEFT_GRASS = { d: GRASS };
export const RIGHT_GRASS = { d: GRASS, flip: true, size: 0.86 };

export const TOP_BOARD = `${archLine(0)} V-460 H-1300 Z`;
export const cornerBoard = (reach: number) => {
	const x = (share: number) => round(share * reach);
	const outside = reach > 0 ? -1600 : 1600;
	return `M${outside},-460 H${reach} V104 C${reach},136 ${x(0.84)},150 ${x(0.67)},152 C${x(0.4)},156 ${x(0.24)},188 ${x(0.23)},226 C${x(0.22)},250 ${x(0.13)},264 0,268 V1400 H${outside} Z`;
};
export const FLOOR_BOARD = "M-1400,0 H1400 V1400 H-1400 Z";
