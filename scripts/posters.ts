import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { CARD_LIVE, fillsCard } from "../lib/card-live";
import { SHAPES, shapeOf, type Shape } from "../lib/card-shape";
import { getEntry, registry } from "../lib/registry/index";
import { openChrome, type ChromePage } from "./posters/chrome";
import {
	CAPTURE_CSS,
	centreOf,
	changedShare,
	countFrames,
	demoState,
	frameOf,
	fullscreenCss,
	isHydrated,
	leftovers,
	liftOffText,
	liveState,
	putOnStage,
	STAGED_PIECE,
	type Frame,
} from "./posters/page-scripts";
import { COLUMN, DENSITY } from "./posters/frame";
import { DEFAULT_PATH, SETTLED_AFTER_MS, TAKES } from "./posters/takes";
import { withoutProfile } from "./posters/webp";

const ORIGIN = process.env.POSTERS_ORIGIN ?? "http://localhost:3000";
const POSTERS = join(import.meta.dir, "..", "public", "posters");
const TRIALS = join(tmpdir(), "motion-garden-shapes");
const WINDOWS = 4;
const MAX_BYTES = 60_000;
const QUALITIES = [86, 78, 70, 60, 50, 40];
const READY_MS = 45_000;
const SETTLE_MS = 45_000;
const WARM_UP_MS = 500;
const DEMO_MS = 30_000;
const DEMO_SHOT_MS = 300;
const MIN_FRAMES = 25;
const MIN_PICTURE = 0.002;
const MIN_MOTION = 0.0005;
const CHECK_AT_MS = [0, 250, 600, 1200, 2200];
const CATALOG = { path: "/components", width: 1280, height: 900, scale: DENSITY };
const FULLSCREEN_WIDTH = 480;
const CARD_MIDDLE: [number, number] = [0.5, 0.5];

const { values: flags, positionals } = parseArgs({
	options: {
		all: { type: "boolean", default: false },
		check: { type: "boolean", default: false },
		slow: { type: "boolean", default: false },
		try: { type: "string" },
	},
	allowPositionals: true,
});

const known = registry
	.filter((entry) => entry.kind !== "template")
	.map((entry) => entry.slug);
const unknown = positionals.filter((slug) => !known.includes(slug));
const queue = flags.all ? [...known] : [...new Set(positionals)];

const trials = (flags.try?.split(",") ?? []) as Shape[];
const shapesKnown = trials.every((shape) => shape in SHAPES);

if (unknown.length > 0 || queue.length === 0 || !shapesKnown) {
	if (unknown.length > 0) console.error(`No such card: ${unknown.join(", ")}`);
	if (!shapesKnown) console.error(`No such shape: ${flags.try}`);
	console.error(
		`usage: bun run posters [--check] [--slow] [--try ${Object.keys(SHAPES).join(",")}] <slug...> | --all`,
	);
	process.exit(2);
}

const shapesOf = (slug: string) =>
	trials.length > 0 ? trials : [shapeOf(slug)];

const call = <A extends unknown[], R>(
	page: ChromePage,
	run: (...args: A) => R,
	...args: A
) =>
	page.evaluate<Awaited<R>>(
		`(${run.toString()})(${args.map((arg) => JSON.stringify(arg)).join(",")})`,
	);

const shoot = async (
	page: ChromePage,
	format: "png" | "webp",
	frame: Frame,
	quality?: number,
) => {
	const { data } = await page.send<{ data: string }>("Page.captureScreenshot", {
		format,
		quality,
		clip: { ...frame, scale: 1 },
	});
	return Buffer.from(data, "base64");
};

const dataUrl = (picture: Buffer, format: "png" | "webp") =>
	`data:image/${format};base64,${picture.toString("base64")}`;

const mouse = (
	page: ChromePage,
	type: "mouseMoved" | "mousePressed" | "mouseReleased",
	x: number,
	y: number,
) =>
	page.send("Input.dispatchMouseEvent", {
		type,
		x,
		y,
		pointerType: "mouse",
		...(type === "mouseMoved" ? {} : { button: "left", clickCount: 1 }),
	});

const moveMouse = (page: ChromePage, x: number, y: number) =>
	mouse(page, "mouseMoved", x, y);

const pointAt = (page: ChromePage, frame: Frame, [x, y]: [number, number]) =>
	moveMouse(page, frame.x + x * frame.width, frame.y + y * frame.height);

async function followPath(
	page: ChromePage,
	frame: Frame,
	path: [number, number][],
) {
	const steps = 14;
	for (let leg = 1; leg < path.length; leg++) {
		const [fromX, fromY] = path[leg - 1];
		const [toX, toY] = path[leg];
		for (let i = 1; i <= steps; i++) {
			const t = i / steps;
			await pointAt(page, frame, [
				fromX + (toX - fromX) * t,
				fromY + (toY - fromY) * t,
			]);
			await Bun.sleep(16);
		}
	}
}

async function until(done: () => Promise<boolean>, ms: number) {
	const end = Date.now() + ms;
	while (Date.now() < end) {
		if (await done()) return true;
		await Bun.sleep(40);
	}
	return false;
}

async function steady(page: ChromePage) {
	const smooth = await until(
		async () => (await call(page, countFrames, 500)) >= MIN_FRAMES,
		SETTLE_MS,
	);
	if (!smooth) throw new Error("the frame loop is throttled");
}

async function openSite(
	chrome: Awaited<ReturnType<typeof openChrome>>,
	{ path, width, height, scale }: typeof CATALOG,
	landmark: string,
	css: string,
) {
	const page = await chrome.openPage(width, height);
	await page.send("Emulation.setDeviceMetricsOverride", {
		width,
		height,
		deviceScaleFactor: scale,
		mobile: false,
	});
	await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
	await page.send("Page.addScriptToEvaluateOnNewDocument", {
		source:
			'try{sessionStorage.setItem("sg-intro-v1","1");localStorage.setItem("sg-rename-v1","seen")}catch{}',
	});
	await page.send("Page.navigate", { url: `${ORIGIN}${path}` });
	const loaded = await until(
		() => call(page, isHydrated, landmark),
		READY_MS,
	);
	if (!loaded) throw new Error(`${ORIGIN}${path} did not load`);
	await page.evaluate(
		`document.head.append(Object.assign(document.createElement("style"), { textContent: ${JSON.stringify(css)} }))`,
	);
	await steady(page);
	return page;
}

async function openCatalog(chrome: Awaited<ReturnType<typeof openChrome>>) {
	const page = await openSite(
		chrome,
		CATALOG,
		"[data-catalog-card]",
		CAPTURE_CSS,
	);
	if (flags.slow) {
		await page.send("Emulation.setCPUThrottlingRate", { rate: 4 });
		await page.send("Network.setCacheDisabled", { cacheDisabled: true });
		await page.send("Network.emulateNetworkConditions", {
			offline: false,
			latency: 150,
			downloadThroughput: 1_500_000,
			uploadThroughput: 700_000,
		});
	}
	return page;
}

async function wake(page: ChromePage, slug: string, shape: Shape) {
	await moveMouse(page, 5, 5);
	await until(async () => (await call(page, leftovers)) === 0, 2000);
	const frame = frameOf(shape);
	if (!(await call(page, putOnStage, slug, frame.width, frame.height)))
		throw new Error("no card on the page");
	const path = TAKES[slug]?.path ?? DEFAULT_PATH;
	const start = Date.now();
	await pointAt(page, frame, CARD_MIDDLE);
	await pointAt(page, frame, path[0]);
	const ready = await until(
		async () => (await call(page, liveState)) === "ready",
		READY_MS,
	);
	if (!ready) throw new Error("never became ready");
	return { frame, path, ms: Date.now() - start };
}

async function warmUp(page: ChromePage, slug: string, shape: Shape) {
	const { frame, ms } = await wake(page, slug, shape);
	const opening = await shoot(page, "png", frame);
	await call(page, countFrames, WARM_UP_MS);
	return { ms, opening };
}

async function save(
	page: ChromePage,
	lab: ChromePage,
	slug: string,
	shape: Shape,
	frame: Frame,
) {
	const { width, height } = frameOf(shape);
	const limit = (MAX_BYTES * width * height) / COLUMN ** 2;
	for (const quality of QUALITIES) {
		const picture = withoutProfile(await shoot(page, "webp", frame, quality));
		const last = quality === QUALITIES.at(-1);
		if (picture.length > limit && !last) continue;
		const share = await call(
			lab,
			changedShare,
			dataUrl(picture, "webp"),
			null,
		);
		if (share < MIN_PICTURE)
			throw new Error(`blank picture (${(share * 100).toFixed(2)}% drawn)`);
		await Bun.write(
			trials.length > 0
				? join(TRIALS, `${slug}-${shape}.webp`)
				: join(POSTERS, `${slug}.webp`),
			picture,
		);
		return `${Math.round(picture.length / 1000)}KB at quality ${quality}`;
	}
}

async function captureCard(
	page: ChromePage,
	lab: ChromePage,
	slug: string,
	shape: Shape,
) {
	const { frame, path } = await wake(page, slug, shape);
	const follows = CARD_LIVE[slug]?.pointer === "only";
	if (follows) await followPath(page, frame, path);
	await Bun.sleep(TAKES[slug]?.after ?? (follows ? SETTLED_AFTER_MS : 0));
	return save(page, lab, slug, shape, frame);
}

async function captureFullscreen(
	chrome: Awaited<ReturnType<typeof openChrome>>,
	lab: ChromePage,
	slug: string,
	shape: Shape,
) {
	const {
		click,
		after = SETTLED_AFTER_MS,
		width: column = FULLSCREEN_WIDTH,
	} = TAKES[slug] ?? {};
	const frame = frameOf(shape);
	const zoom = column / COLUMN;
	const width = Math.round(frame.width * zoom);
	const height = Math.round(frame.height * zoom);
	const scale = CATALOG.scale / zoom;
	const target = click ? `${STAGED_PIECE} ${click}` : STAGED_PIECE;
	const page = await openSite(
		chrome,
		{ path: `/components/${slug}/full`, width, height, scale },
		target,
		fullscreenCss(column),
	);
	if (!fillsCard(slug, getEntry(slug)?.category)) await call(page, liftOffText);
	if (click) {
		const { x, y } = await call(page, centreOf, target);
		await moveMouse(page, x, y);
		await mouse(page, "mousePressed", x, y);
		await mouse(page, "mouseReleased", x, y);
	}
	await Bun.sleep(after);
	await steady(page);
	return save(page, lab, slug, shape, { x: 0, y: 0, width, height });
}

async function capture(page: ChromePage, lab: ChromePage, slug: string) {
	const still = CARD_LIVE[slug]?.still;
	const shapes = shapesOf(slug);
	const notes: string[] = [];
	if (!still) await warmUp(page, slug, shapes[0]);
	for (const shape of shapes) {
		const note = still
			? await captureFullscreen(chrome, lab, slug, shape)
			: await captureCard(page, lab, slug, shape);
		notes.push(`${shape} ${note}`);
	}
	return notes.join(", ");
}

async function check(page: ChromePage, lab: ChromePage, slug: string) {
	const errors: string[] = [];
	const forget = [
		page.on("Runtime.exceptionThrown", (event: never) => {
			const { exceptionDetails } = event as {
				exceptionDetails: {
					text: string;
					exception?: { description?: string };
				};
			};
			errors.push(
				exceptionDetails.exception?.description ?? exceptionDetails.text,
			);
		}),
		page.on("Runtime.consoleAPICalled", (event: never) => {
			const { type, args } = event as {
				type: string;
				args: { value?: unknown; description?: string }[];
			};
			if (type === "error")
				errors.push(
					args.map((arg) => arg.value ?? arg.description).join(" "),
				);
		}),
	];
	try {
		if (CARD_LIVE[slug]?.still) return "still on purpose";
		const shape = shapeOf(slug);
		const { ms, opening } = await warmUp(page, slug, shape);
		const { frame, path } = await wake(page, slug, shape);
		const start = Date.now();
		const shots: Buffer[] = [];
		for (const at of CHECK_AT_MS) {
			await Bun.sleep(Math.max(0, start + at - Date.now()));
			shots.push(await shoot(page, "png", frame));
			if (shots.length > 1) continue;
			await followPath(page, frame, path);
			shots.push(await shoot(page, "png", frame));
			await followPath(page, frame, [path[path.length - 1], ...DEFAULT_PATH]);
		}
		const { demo } = CARD_LIVE[slug] ?? {};
		let played: string | null = demo ? null : "played";
		const giveUpAt = Date.now() + DEMO_MS;
		while (!played && Date.now() < giveUpAt) {
			await Bun.sleep(DEMO_SHOT_MS);
			shots.push(await shoot(page, "png", frame));
			played = await call(page, demoState);
		}
		const urls = shots.map((shot) => dataUrl(shot, "png"));
		const drawn = await call(
			lab,
			changedShare,
			dataUrl(opening, "png"),
			null,
		);
		const motion = await Promise.all(
			urls.slice(1).map((url, i) => call(lab, changedShare, urls[i], url)),
		);
		await moveMouse(page, 5, 5);
		const clean = await until(
			async () => (await call(page, leftovers)) === 0,
			2000,
		);
		const notes = [`ready in ${ms}ms`];
		if (drawn < MIN_PICTURE) notes.push("opens empty");
		const faults = [
			Math.max(...motion) < MIN_MOTION && "does not move",
			played !== "played" && `demo: ${played ?? "never ends"}`,
			!clean && "left something mounted",
			errors.length > 0 && `logged: ${errors[0].slice(0, 200)}`,
		].filter(Boolean);
		if (faults.length > 0) throw new Error(faults.join("; "));
		return notes.join(", ");
	} finally {
		for (const stop of forget) stop();
	}
}

mkdirSync(trials.length > 0 ? TRIALS : POSTERS, { recursive: true });
if (trials.length > 0) console.log(`Writing to ${TRIALS}`);
const chrome = await openChrome();
const failures: string[] = [];

try {
	const windows = Math.min(WINDOWS, queue.length);
	await Promise.all(
		Array.from({ length: windows }, async () => {
			const page = await openCatalog(chrome);
			const lab = await chrome.openPage(400, 400);
			for (let slug = queue.shift(); slug; slug = queue.shift()) {
				try {
					const note = flags.check
						? await check(page, lab, slug)
						: await capture(page, lab, slug);
					console.log(`ok    ${slug.padEnd(24)} ${note}`);
				} catch (error) {
					failures.push(slug);
					console.log(`FAIL  ${slug.padEnd(24)} ${(error as Error).message}`);
				}
			}
		}),
	);
} finally {
	await chrome.close();
}

if (failures.length > 0) {
	console.log(`\n${failures.length} failed: ${failures.join(" ")}`);
	process.exit(1);
}
