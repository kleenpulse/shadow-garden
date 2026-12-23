import type { PointerSpot } from "@/hooks/use-card-wake";

function deepestAt(root: Element, { x, y }: PointerSpot): Element | null {
	for (let i = root.children.length - 1; i >= 0; i--) {
		const child = root.children[i];
		if (getComputedStyle(child).pointerEvents === "none") continue;
		const box = child.getBoundingClientRect();
		const inside =
			x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
		const found = deepestAt(child, { x, y });
		if (found) return found;
		if (inside) return child;
	}
	return null;
}

function send(
	kind: "move" | "out" | "over",
	target: Element,
	{ x, y }: PointerSpot,
	relatedTarget: Element | null = null,
) {
	const init = {
		bubbles: true,
		cancelable: true,
		composed: true,
		clientX: x,
		clientY: y,
		relatedTarget,
	};
	target.dispatchEvent(
		new PointerEvent(`pointer${kind}`, {
			...init,
			pointerId: 1,
			pointerType: "mouse",
			isPrimary: true,
		}),
	);
	target.dispatchEvent(new MouseEvent(`mouse${kind}`, init));
}

export function forwardPointer(
	card: HTMLElement,
	layer: HTMLElement,
	start: PointerSpot | null,
): () => void {
	let over: Element | null = null;

	const point = (spot: PointerSpot) => {
		const target = deepestAt(layer, spot) ?? layer;
		if (target !== over) {
			const from = over?.isConnected ? over : card;
			send("out", from, spot, target);
			send("over", target, spot, from);
			over = target;
		}
		send("move", target, spot);
	};

	const onMove = (event: PointerEvent) => {
		if (event.isTrusted) point({ x: event.clientX, y: event.clientY });
	};

	card.addEventListener("pointermove", onMove);
	if (start) point(start);
	return () => card.removeEventListener("pointermove", onMove);
}
