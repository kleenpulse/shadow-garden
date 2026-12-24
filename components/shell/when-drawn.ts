const PROBE = 512;
const GIVE_UP_MS = 8000;

function hasPicture(canvas: HTMLCanvasElement, probe: CanvasRenderingContext2D) {
	const width = Math.min(canvas.width, PROBE);
	const height = Math.min(canvas.height, PROBE);
	if (!width || !height) return false;
	probe.clearRect(0, 0, width, height);
	try {
		probe.drawImage(
			canvas,
			(width - canvas.width) / 2,
			(height - canvas.height) / 2,
		);
		const { data } = probe.getImageData(0, 0, width, height);
		const pixels = new Uint32Array(data.buffer);
		return pixels.some((pixel) => pixel !== pixels[0]);
	} catch {
		return true;
	}
}

const eagerImages = (host: Element) =>
	[...host.querySelectorAll("img")].filter((image) => image.loading !== "lazy");

function endFade(canvas: HTMLCanvasElement) {
	for (const animation of canvas.getAnimations())
		if (animation instanceof CSSTransition) animation.finish();
}

function isDrawn(
	host: Element,
	probe: CanvasRenderingContext2D,
	sign: string | undefined,
) {
	if (!host.querySelector(sign ?? "*") || document.fonts.status !== "loaded")
		return false;
	if (eagerImages(host).some((image) => !image.complete)) return false;
	const canvases = [...host.querySelectorAll(sign ?? "canvas")].filter(
		(node) =>
			node instanceof HTMLCanvasElement && node.getClientRects().length > 0,
	) as HTMLCanvasElement[];
	const shown = canvases.filter((canvas) => {
		if (!hasPicture(canvas, probe)) return false;
		endFade(canvas);
		return getComputedStyle(canvas).opacity !== "0";
	});
	return canvases.length === 0 || shown.length > 0;
}

export function whenDrawn(
	host: Element,
	sign: string | undefined,
	done: () => void,
): () => void {
	const probe = Object.assign(document.createElement("canvas"), {
		width: PROBE,
		height: PROBE,
	}).getContext("2d", { willReadFrequently: true });
	const giveUpAt = performance.now() + GIVE_UP_MS;
	let timer = 0;
	let frame = 0;
	let left = false;

	const look = () => {
		if (!probe || isDrawn(host, probe, sign))
			Promise.allSettled(eagerImages(host).map((image) => image.decode())).then(
				() => {
					if (!left) done();
				},
			);
		else if (performance.now() < giveUpAt) next();
	};
	const next = () => {
		timer = window.setTimeout(() => {
			frame = requestAnimationFrame(look);
		});
	};

	next();
	return () => {
		left = true;
		window.clearTimeout(timer);
		cancelAnimationFrame(frame);
	};
}
