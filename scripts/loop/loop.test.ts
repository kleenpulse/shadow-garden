import { describe, expect, mock, test } from "bun:test";
import { play, type Act, type Frame, type Phase, type Story } from "./page";
import { react } from "./react";

mock.module("react", () => react);
const { useAnimationLoop } = await import("@/hooks/use-animation-loop");

const LONGEST = 1 / 15;
const PHASES: Phase[] = ["task", "before", "after", "observer"];
const quiet = (count: number, ms = 1000 / 60): Frame[] => Array.from({ length: count }, () => ({ ms }));
const drag = (phase: Phase, count: number, every = 1, ms = 1000 / 60): Frame[] =>
	quiet(count, ms).map((frame, i) => (i % every ? frame : { ...frame, [phase]: [{ do: "width", to: 604 + 4 * i }] }));
const run = (story: Story) => play(useAnimationLoop, story);
type Seen = ReturnType<typeof run>;

const expectEveryStep = ({ draws, begins }: Seen) => {
	const steps = draws.filter(({ dt }) => dt > 0).map(({ now, dt }) => `${now.toFixed(3)} ${dt.toFixed(6)}`);
	const passed = [...begins]
		.slice(-steps.length)
		.map(([begin, ms]) => `${begin.toFixed(3)} ${Math.min(ms / 1000, LONGEST).toFixed(6)}`);
	expect(steps).toEqual(passed);
	expect(steps.length).toBeGreaterThanOrEqual(begins.size - 1);
};

describe("the first frame", () => {
	const starts: [string, Partial<Story>, Act[], number[]][] = [
		["runs", {}, [], [1, 1, 1]],
		["is paused", { isHalted: true }, [], [1, 0, 0]],
		["is done at once", {}, [{ do: "finish" }], [1, 0, 0]],
		["is off screen", { restsAway: true }, [{ do: "away", to: true }], [1, 1, 0]],
		["touches the screen with its edge only", { restsAway: true }, [{ do: "away", to: "edge" }], [1, 1, 0]],
		["watches a second box", { hasOther: true }, [], [1, 1, 1]],
		["gets another size before it", {}, [{ do: "width", to: 640 }], [1, 1, 1]],
	];
	for (const [name, story, task, perFrame] of starts)
		test(`of a piece that ${name} has one onResize, and then one draw`, () => {
			const seen = run({ ...story, frames: [{ ms: 16, task }, ...quiet(20)] });
			expect(seen.perFrame.slice(0, 3)).toEqual(perFrame);
			expect(seen.cuts).toEqual([-1, 0]);
			expect(seen.empty).toEqual([]);
			expect(seen.told).toBe(seen.box);
		});

	test("of a paused piece that paints for itself has no draw, and its first turn later does not measure again", () => {
		const seen = run({
			isHalted: true,
			paintsItself: true,
			frames: [...quiet(10), { ms: 16, task: [{ do: "halt", to: false }] }, ...quiet(9)],
		});
		expect(seen.perFrame).toEqual([...Array(10).fill(0), ...Array(10).fill(1)]);
		expect(seen.cuts).toEqual([-1, 0]);
	});

	for (const [name, inResize] of [
		["stops its loop", "stop"],
		["starts its loop over", "startOver"],
	] as const)
		test(`of a piece that ${name} in onResize has one draw`, () => {
			const seen = run({ inResize, frames: quiet(20) });
			expect(seen.perFrame).toEqual(Array(20).fill(1));
			expect(seen.empty).toEqual([]);
			expect(seen.most).toBe(1);
		});

	test("of a piece with a debounce leaves onResize to the debounce", () => {
		const seen = run({ debounce: 120, frames: quiet(20) });
		expect(seen.perFrame).toEqual(Array(20).fill(1));
		expect(seen.cuts).toEqual([-1, 8]);
		expect(seen.empty).toEqual([]);
	});

	test("in which a hidden piece is shown has its size and is not empty", () => {
		const isShown: Act[] = [
			{ do: "width", to: 600 },
			{ do: "height", to: 400 },
		];
		const seen = run({ isHidden: true, frames: [...quiet(20), { ms: 16, task: isShown }, ...quiet(20)] });
		expect(seen.perFrame).toEqual([...Array(20).fill(1), 2, ...Array(20).fill(1)]);
		expect(seen.empty).toEqual([]);
		expect(seen.told).toBe("600 400");
	});

	for (const phase of PHASES)
		test(`of a loop that is built anew in the phase "${phase}" has one draw of the new loop`, () => {
			const seen = run({ frames: [...quiet(20), { ms: 16, [phase]: [{ do: "rebuild" }] }, ...quiet(20)] });
			expect(seen.draws.filter(({ life }) => life === 1)).toHaveLength(21);
			expect(seen.cuts).toEqual([-1, 0, 20, 20]);
			expect(seen.empty).toEqual([]);
		});
});

describe("a drag", () => {
	for (const fps of [144, 60, 30, 20, 15, 10])
		for (const phase of PHASES)
			for (const every of [1, 2, 3, 40])
				test(`${fps} frames a second, changed in the phase "${phase}", every ${every} frames`, () => {
					const ms = 1000 / fps;
					const seen = run({ frames: [...quiet(20, ms), ...drag(phase, 40, every, ms), ...quiet(20, ms)] });
					expect(seen.empty).toEqual([]);
					expect(seen.old).toEqual([]);
					expect(Math.max(...seen.perFrame)).toBeLessThanOrEqual(2);
					expectEveryStep(seen);
				});

	for (const every of [1, 2, 3, 10])
		test(`by the edge of a window, every ${every} frames, costs one draw a frame, and one more at its first step`, () => {
			const seen = run({ frames: [...quiet(20), ...drag("task", 40, every), ...quiet(20)] });
			expect(seen.perFrame.slice(20)).toEqual([2, ...Array(59).fill(1)]);
			expect(seen.empty).toEqual([]);
		});

	test("by a third of a pixel a frame is painted in the exact size", () => {
		const frames = quiet(40).map((frame, i): Frame => ({
			...frame,
			task: [{ do: "width", to: 600 + (i + 1) / 3 }],
		}));
		const seen = run({ frames: [...quiet(20), ...frames, ...quiet(20)] });
		expect(seen.empty).toEqual([]);
		expect(seen.old).toEqual([]);
		expect(Math.max(...seen.perFrame)).toBe(2);
	});

	test("reads the size of the box once for each step", () => {
		const before = run({ frames: quiet(200) }).measured;
		const seen = run({ frames: [...quiet(200), ...drag("task", 60)] });
		expect(seen.measured - before).toBe(60);
	});

	test("behind the turn of the loop costs one draw a frame from its third step on, and no time is lost at its end", () => {
		const seen = run({ frames: [...quiet(20), ...drag("observer", 40), ...quiet(20)] });
		expect(seen.perFrame.slice(20)).toEqual([2, 2, ...Array(38).fill(1), 0, 2, ...Array(18).fill(1)]);
	});

	test("of both boxes is one new size a frame", () => {
		const frames = drag("task", 40).map((frame, i): Frame => ({
			...frame,
			task: [...(frame.task ?? []), { do: "other", to: 200 + i }],
		}));
		const seen = run({ hasOther: true, frames: [...quiet(20), ...frames, ...quiet(20)] });
		expect(seen.perFrame.slice(20)).toEqual([2, ...Array(59).fill(1)]);
		expect(seen.cuts.filter((frame) => frame >= 20)).toEqual(frames.map((_, i) => 20 + i));
		expect(seen.empty).toEqual([]);
	});

	test("of words that follow the scene ends with the last size of both", () => {
		const seen = run({ hasOther: true, wordsFollow: true, frames: [...quiet(20), ...drag("task", 40), ...quiet(20)] });
		expect(seen.old).toEqual([]);
		expect(seen.empty).toEqual([]);
		expect(seen.told).toBe("760 400 253");
	});

	for (const [name, inResize] of [
		["stops its loop", "stop"],
		["starts its loop over", "startOver"],
	] as const)
		test(`of a piece that ${name} in onResize costs one draw a frame, and the loop goes on`, () => {
			const seen = run({ inResize, frames: [...quiet(20), ...drag("task", 40), ...quiet(20)] });
			expect(seen.perFrame.slice(21)).toEqual(Array(59).fill(1));
			expect(seen.empty).toEqual([]);
			expect(seen.most).toBe(1);
			expect(seen.isRunning).toBe(true);
		});

	for (const phase of PHASES)
		test(`of a piece that builds its loop anew in the phase "${phase}" goes on with one loop`, () => {
			const frames = drag("task", 40);
			frames[20][phase] = [...(frames[20][phase] ?? []), { do: "rebuild" }];
			const seen = run({ frames: [...quiet(20), ...frames, ...quiet(20)] });
			expect(seen.most).toBe(1);
			expect(seen.empty).toEqual([]);
			expect(seen.old).toEqual([]);
			expect(seen.perFrame.slice(-35)).toEqual(Array(35).fill(1));
		});

	test("of a piece with a debounce keeps the old size until it ends", () => {
		const seen = run({ debounce: 120, frames: [...quiet(20), ...drag("task", 40), ...quiet(20)] });
		expect(seen.perFrame.slice(20)).toEqual(Array(60).fill(1));
		expect(seen.cuts.filter((frame) => frame >= 20)).toHaveLength(1);
		expect(seen.empty).toEqual([]);
		expect(seen.told).toBe(seen.box);
	});
});

describe("a size that no observer reports", () => {
	const grow = (from: number, to: number, count: number): Frame[] =>
		quiet(count).map((frame, i) => ({ ...frame, task: [{ do: "scale", to: from + ((to - from) * (i + 1)) / count }] }));

	test("a piece that comes in small gets its full size a moment after it has come to rest", () => {
		const seen = run({ scale: 0.4, frames: [...grow(0.4, 1, 24), ...quiet(60)] });
		expect(seen.told).toBe("600 400");
		expect(seen.cuts.at(-1)! - 24).toBeLessThanOrEqual(18);
		expect(seen.empty).toEqual([]);
	});

	test("a piece that is made smaller for a moment keeps its pixels", () => {
		const seen = run({ frames: [...quiet(20), ...grow(1, 0.9, 12), ...grow(0.9, 1, 12), ...quiet(200)] });
		expect(seen.cuts.filter((frame) => frame > 0)).toEqual([]);
	});
});

describe("a call by hand", () => {
	test("resize() between two frames is drawn by the next frame", () => {
		const seen = run({ frames: [...quiet(20), { ms: 16, task: [{ do: "resize" }] }, ...quiet(20)] });
		expect(seen.perFrame.slice(20)).toEqual(Array(21).fill(1));
		expect(seen.empty).toEqual([]);
	});

	test("resize() right after a drag behind the turn of the loop is drawn by the next frame", () => {
		const seen = run({
			frames: [...quiet(20), ...drag("observer", 10), { ms: 16, task: [{ do: "resize" }] }, ...quiet(20)],
		});
		expect(seen.empty).toEqual([]);
	});

	test("resize() behind the turn of the loop is drawn before the paint when the box has a new size", () => {
		const frames = drag("task", 10).map((frame): Frame => ({ ...frame, after: [{ do: "resize" }] }));
		expect(run({ frames: [...quiet(20), ...frames, ...quiet(20)] }).empty).toEqual([]);
	});

	test("start() after a stop() in the middle of a drag draws in the next frame", () => {
		const seen = run({
			frames: [...quiet(20), ...drag("observer", 10), { ms: 16, task: [{ do: "stop" }, { do: "start" }] }, ...quiet(9)],
		});
		expect(seen.perFrame.slice(30)).toEqual(Array(10).fill(1));
	});

	test("stop() asks for nothing more, and a new size wakes the loop again", () => {
		const seen = run({
			frames: [...quiet(20), { ms: 16, task: [{ do: "stop" }] }, ...quiet(9), ...drag("task", 1), ...quiet(9)],
		});
		expect(seen.perFrame.slice(20)).toEqual([...Array(10).fill(0), ...Array(10).fill(1)]);
		expect(seen.empty).toEqual([]);
	});
});

describe("a piece that waits", () => {
	const waits: [string, Act, Partial<Story>][] = [
		["paused", { do: "halt", to: true }, {}],
		["done", { do: "finish" }, {}],
		["off screen", { do: "away", to: true }, { restsAway: true }],
		["at the edge of the screen", { do: "away", to: "edge" }, { restsAway: true }],
	];
	for (const [name, act, story] of waits)
		for (const phase of PHASES)
			test(`${name}, draws once for each new size, changed in the phase "${phase}"`, () => {
				const seen = run({
					...story,
					frames: [...quiet(20), { ms: 16, task: [act] }, ...quiet(20), ...drag(phase, 10), ...quiet(20)],
				});
				expect(seen.perFrame.slice(-30)).toEqual([...Array(10).fill(1), ...Array(20).fill(0)]);
				expect(seen.empty).toEqual([]);
				expect(seen.told).toBe(seen.box);
				expect(seen.isRunning).toBe(false);
				expect(seen.asked).toBe(0);
			});

	for (const from of [true, "edge"] as const)
		test(`${from === true ? "off screen" : "at the edge of the screen"}, goes on as soon as a part of it is seen`, () => {
			const seen = run({
				restsAway: true,
				frames: [
					{ ms: 16, task: [{ do: "away", to: from }] },
					...quiet(9),
					{ ms: 16, task: [{ do: "away", to: "edge" }] },
					...quiet(9),
					{ ms: 16, task: [{ do: "away", to: false }] },
					...quiet(9),
				],
			});
			expect(seen.perFrame).toEqual([1, 1, ...Array(19).fill(0), ...Array(9).fill(1)]);
			expect(seen.isRunning).toBe(true);
		});

	test("without a size of its own goes on when it gets one, and no observer has to say so", () => {
		const isShown: Act[] = [
			{ do: "width", to: 600 },
			{ do: "height", to: 400 },
		];
		const seen = run({
			isHidden: true,
			restsAway: true,
			frames: [...quiet(10), { ms: 16, task: isShown }, ...quiet(10)],
		});
		expect(seen.perFrame.slice(-10)).toEqual(Array(10).fill(1));
		expect(seen.empty).toEqual([]);
	});

	test("never sees time go back, not even when the browser rounds its clock down", () => {
		const seen = run({
			lag: 1,
			frames: [...quiet(20), { ms: 16, task: [{ do: "finish" }] }, ...drag("task", 10), ...quiet(5)],
		});
		const times = seen.draws.map(({ now }) => now);
		expect(times).toEqual(times.toSorted((a, b) => a - b));
	});

	test("and paints for itself is not drawn for a new size", () => {
		const seen = run({
			paintsItself: true,
			frames: [...quiet(20), { ms: 16, task: [{ do: "halt", to: true }] }, ...drag("task", 10), ...quiet(20)],
		});
		expect(seen.perFrame.slice(20)).toEqual([1, ...Array(30).fill(0)]);
	});

	test("from the frame on whose draw was left out is drawn once more, not twice", () => {
		const seen = run({
			frames: [
				...quiet(20),
				...drag("observer", 10),
				...quiet(1),
				{ ms: 16, task: [{ do: "halt", to: true }] },
				...quiet(9),
			],
		});
		expect(seen.perFrame.slice(29)).toEqual([1, 0, 1, ...Array(9).fill(0)]);
	});
});

test("a piece that leaves inside its own frame asks for nothing more", () => {
	const seen = run({ leavesInDraw: 12, frames: [...quiet(20), ...drag("task", 5)] });
	expect(seen.draws).toHaveLength(12);
	expect(seen.isMounted).toBe(false);
	expect(seen.afterTheEnd).toBe(0);
});

const dice = (seed: number) => () => {
	seed = (seed + 0x6d2b79f5) | 0;
	let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
	t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const makeNight = (seed: number, isCalm: boolean): Story => {
	const roll = dice(seed);
	const pick = <T>(list: T[]) => list[Math.floor(roll() * list.length)];
	const isLucky = (share: number) => roll() < share;
	const pace = pick([1000 / 144, 1000 / 60, 1000 / 60, 1000 / 30, 50, 1000 / 15, 100]);
	const isUneven = isLucky(0.3);
	const story: Story = {
		hasOther: isLucky(0.4),
		isPageFirst: isLucky(0.5),
		restsAway: isLucky(0.6),
		inResize: isCalm || !isLucky(0.2) ? undefined : pick(["stop", "startOver"] as const),
		cost: isLucky(0.3) ? pace * roll() * 1.6 : 0,
		lag: isLucky(0.2) ? 1 : 0,
		frames: [],
	};
	story.wordsFollow = story.hasOther && isLucky(0.2);
	let phase = pick(PHASES);
	let every = 1;
	let isDragging = false;
	for (let i = 0; i < 60; i++) {
		const frame: Frame = { ms: isUneven ? pace * (0.5 + roll() * 1.5) : pace };
		const add = (act: Act, where: Phase) => (frame[where] ??= []).push(act);
		if (isLucky(0.12)) {
			isDragging = !isDragging;
			phase = pick(PHASES);
			every = pick([1, 1, 1, 2, 3]);
		}
		if (isDragging && i % every === 0)
			add({ do: "width", to: isLucky(0.03) ? 0 : 300 + Math.round(roll() * 600) }, phase);
		if (isLucky(0.04)) add({ do: "height", to: 200 + Math.round(roll() * 400) }, phase);
		if (story.hasOther && !story.wordsFollow && isLucky(0.08))
			add({ do: "other", to: 100 + Math.round(roll() * 300) }, pick(PHASES));
		if (!isCalm) {
			if (isLucky(0.05)) add({ do: "halt", to: isLucky(0.5) }, "task");
			if (isLucky(0.05)) add({ do: "away", to: pick([true, "edge", false, false] as const) }, pick(PHASES));
			if (isLucky(0.03)) add({ do: pick(["start", "paint", "finish", "wake", "wake"] as const) }, pick(PHASES));
			if (isLucky(0.01)) add({ do: "rebuild" }, pick(PHASES));
			if (i > 30 && isLucky(0.004)) add({ do: "leave" }, pick(PHASES));
		}
		story.frames.push(frame);
	}
	story.frames.push({ ms: pace, task: [{ do: "width", to: 640 }] }, ...quiet(20, Math.max(pace, 1000 / 30)));
	return story;
};

describe("random nights", () => {
	const seen = Array.from({ length: 3000 }, (_, seed) => {
		const isCalm = seed % 2 === 0;
		const story = makeNight(seed, isCalm);
		return { seed, isCalm, lag: story.lag ?? 0, ...run(story) };
	});
	const nightsWhere = (isBroken: (night: (typeof seen)[number]) => boolean) =>
		seen.filter(isBroken).map(({ seed }) => seed);

	test("put every promise to the test", () => {
		expect(seen.filter(({ isCalm }) => isCalm).length).toBe(1500);
		expect(seen.filter(({ isMounted }) => isMounted).length).toBeGreaterThan(2500);
		expect(seen.filter(({ isMounted, isRunning }) => isMounted && !isRunning).length).toBeGreaterThan(500);
		expect(seen.filter(({ perFrame }) => Math.max(...perFrame) > 1).length).toBeGreaterThan(2500);
	});
	test("a canvas is never painted empty, and never with an old size", () => {
		expect(nightsWhere(({ empty }) => empty.length > 0)).toEqual([]);
		expect(nightsWhere(({ old }) => old.length > 0)).toEqual([]);
	});
	test("a calm night hands on every frame as one step", () => {
		for (const night of seen) if (night.isCalm) expectEveryStep(night);
	});
	test("a step is never longer than its frame or than 1/15 s, and time never goes back", () => {
		expect(
			nightsWhere(({ draws, begins, lag }) =>
				draws.some(({ now, dt }) => dt < 0 || dt > LONGEST || dt * 1000 > (begins.get(now) ?? 0) + lag + 1e-6),
			),
		).toEqual([]);
		expect(
			nightsWhere(({ draws }) =>
				draws.some(({ now, elapsed, life }, i) => {
					const before = draws[i - 1];
					return i > 0 && (now < before.now || (life === before.life && elapsed < before.elapsed));
				}),
			),
		).toEqual([]);
	});
	test("at most one frame is asked for at a time, and none by a piece that waits", () => {
		expect(nightsWhere(({ most }) => most > 1)).toEqual([]);
		expect(nightsWhere(({ isRunning, asked }) => asked !== Number(isRunning))).toEqual([]);
		expect(
			nightsWhere(({ isRunning, isHalted, isDone, isMounted }) => isRunning && (isHalted || isDone || !isMounted)),
		).toEqual([]);
	});
	test("the last size told is the box, and nothing happens after the end", () => {
		expect(nightsWhere(({ told, box, isMounted }) => isMounted && told !== box)).toEqual([]);
		expect(nightsWhere(({ undelivered, afterTheEnd }) => undelivered + afterTheEnd > 0)).toEqual([]);
	});
});
