import type { Demo, DemoStep } from "@/lib/card-live";
import type { TunedValues } from "@/lib/registry/types";

type Apply = (values: TunedValues) => void;

const FIRST_BEAT_MS = 300;
const FLICK_MS = 160;
const NEXT_FRAME = 0;

const ease = (t: number) => t * t * (3 - 2 * t);

function sendKey(target: Element, type: "keydown" | "keyup", key: string) {
	target.dispatchEvent(
		new KeyboardEvent(type, {
			key,
			code: key === " " ? "Space" : key,
			bubbles: true,
			cancelable: true,
		}),
	);
}

function fill(field: Element, text: string) {
	Object.getOwnPropertyDescriptor(
		HTMLInputElement.prototype,
		"value",
	)?.set?.call(field, text);
	field.dispatchEvent(new InputEvent("input", { bubbles: true }));
}

function* glide(
	over: number,
	move: (share: number) => void,
): Generator<number, void> {
	const start = performance.now();
	for (let t = 0; t < 1; ) {
		yield NEXT_FRAME;
		t = Math.min(1, (performance.now() - start) / Math.max(1, over));
		move(t);
	}
}

function* act(
	step: DemoStep,
	find: (selector: string) => HTMLElement,
	apply: Apply,
): Generator<number, void> {
	if ("wait" in step) {
		yield step.wait;
	} else if ("set" in step) {
		apply(step.set);
	} else if ("click" in step) {
		find(step.click).click();
	} else if ("type" in step) {
		for (let end = 1; end <= step.text.length; end++) {
			fill(find(step.type), step.text.slice(0, end));
			yield step.every;
		}
	} else if ("key" in step) {
		for (let i = 0; i < (step.times ?? 1); i++) {
			const target = find(step.on);
			sendKey(target, "keydown", step.key);
			yield step.hold ?? NEXT_FRAME;
			sendKey(target, "keyup", step.key);
			yield step.every ?? NEXT_FRAME;
		}
	} else if ("scroll" in step) {
		const box = find(step.scroll);
		const from = box.scrollTop;
		const distance = step.to * (box.scrollHeight - box.clientHeight) - from;
		yield* glide(step.over, (t) => {
			box.scrollTop = from + distance * ease(t);
		});
	} else {
		const target = find(step.press);
		const [atX, atY] = step.at ?? [0.5, 0.5];
		const [byX, byY] = step.by ?? [0, 0];
		const box = target.getBoundingClientRect();
		const send = (type: string, share: number) =>
			target.dispatchEvent(
				new PointerEvent(type, {
					clientX: box.x + box.width * atX + byX * share,
					clientY: box.y + box.height * atY + byY * share,
					pointerId: 1,
					pointerType: "mouse",
					buttons: type === "pointerup" ? 0 : 1,
					isPrimary: true,
					bubbles: true,
					cancelable: true,
				}),
			);
		send("pointerdown", 0);
		if (step.hold) yield step.hold;
		if (step.by)
			yield* glide(step.over ?? FLICK_MS, (t) =>
				send("pointermove", step.over ? ease(t) : t),
			);
		if (step.hold) yield step.hold;
		send("pointerup", 1);
	}
	yield NEXT_FRAME;
}

function* perform(
	{ once = [], loop = [] }: Demo,
	find: (selector: string) => HTMLElement,
	apply: Apply,
	onRound: () => void,
): Generator<number, void> {
	for (const step of once) yield* act(step, find, apply);
	yield FIRST_BEAT_MS;
	do {
		for (const step of loop) yield* act(step, find, apply);
		onRound();
	} while (loop.length > 0);
}

export function playDemo(
	stage: HTMLElement,
	demo: Demo,
	apply: Apply,
): () => void {
	const find = (selector: string) => {
		const target = stage.querySelector<HTMLElement>(`:scope ${selector}`);
		if (!target || target.closest("a[href]"))
			throw new Error(`nothing to use at ${selector}`);
		return target;
	};
	const show = perform(demo, find, apply, () => {
		stage.dataset.demo = "played";
	});
	let timer = 0;
	let frame = 0;

	const next = () => {
		try {
			const { value, done } = show.next();
			if (done) return;
			if (value) timer = window.setTimeout(next, value);
			else frame = requestAnimationFrame(next);
		} catch (error) {
			stage.dataset.demo = String(error);
		}
	};

	next();
	return () => {
		window.clearTimeout(timer);
		cancelAnimationFrame(frame);
	};
}
