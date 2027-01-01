import type { Size } from "./pack-cards";

export type Shape = "square" | "tall" | "wide" | "large";

export const SHAPES: Record<Shape, Size> = {
	square: { columns: 1, rows: 2 },
	tall: { columns: 1, rows: 3 },
	wide: { columns: 2, rows: 2 },
	large: { columns: 2, rows: 3 },
};

export const COLUMN_COUNTS = [2, 3, 4];

export const CARD_SHAPE: Record<string, Shape> = {
	waves: "large",
	"light-rays": "wide",
	"mask-blur": "tall",
	"side-rays": "tall",
	ribbons: "wide",
	"world-map-ascii": "large",
	constellation: "tall",
	shadowflame: "tall",
	rainglass: "tall",
	prism: "large",
	lissajous: "tall",
	"sakura-tree": "large",
	caustics: "wide",
	"horizon-aurora": "wide",
	anima: "tall",
	"holiday-snowfall": "tall",

	lumen: "tall",
	redact: "wide",
	molten: "wide",
	inscribe: "wide",
	"marquee-velocity": "wide",
	"word-reveal": "wide",
	"stretch-type": "tall",
	annotate: "wide",
	flipdot: "wide",
	reel: "wide",

	"hover-list": "tall",
	preloader: "tall",
	"stagger-menu": "tall",
	torchlight: "tall",
	rift: "wide",
	aperture: "tall",
	reorder: "tall",
	lens: "large",
	refract: "large",
	tear: "tall",
	"flip-card": "large",
	unfold: "tall",
	"focus-grid": "large",
	"intro-animation": "tall",
	"swipe-actions": "tall",
	sheet: "tall",
	"prism-sweep": "tall",

	"black-hole": "large",
	"smoke-field": "tall",
	"parallax-rail": "wide",
	"approval-flow": "tall",
	"diff-review": "tall",
	ledger: "tall",
	mirage: "tall",
	telemetry: "large",
	stream: "tall",
	patchbay: "tall",
	masonry: "tall",
	"rubiks-cube": "tall",
	"timeline-scrubber": "wide",
	"data-grid": "large",
	pathfinder: "tall",
	kanban: "wide",
	treemap: "large",

	monolith: "tall",
	"grid-horizon": "large",
	"depth-stage": "wide",
	"liquid-chrome": "tall",
	"sky-lanterns": "tall",
	kusanagi: "tall",

	"command-palette": "tall",
	dapple: "large",
	intaglio: "large",
	koi: "large",
	lodestone: "large",
	obscura: "wide",
	signal: "wide",
	noctis: "wide",
	stitch: "large",
	topple: "large",
};

export const shapeOf = (slug: string): Shape => CARD_SHAPE[slug] ?? "square";

export function mixShapes<Card extends { slug: string }>(
	cards: Card[],
	shape: (slug: string) => Shape = shapeOf,
): Card[] {
	const squares = cards.filter(({ slug }) => shape(slug) === "square");
	const others = cards.filter(({ slug }) => shape(slug) !== "square");
	const shaped = others.length;
	let dealt = 0;
	let loneTall = false;

	function nextOther() {
		const twin = loneTall
			? others.findIndex(({ slug }) => shape(slug) === "tall")
			: 0;
		const [card] = others.splice(Math.max(0, twin), 1);
		if (shape(card.slug) === "tall") loneTall = !loneTall;
		dealt++;
		return card;
	}

	return cards.map((_, place) =>
		Math.ceil(((place + 1) * shaped) / cards.length) > dealt
			? nextOther()
			: squares[place - dealt],
	);
}
