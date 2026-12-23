const SMOOTH_MAX = 1.4;
const APPROACH = 0.55;

export function scrollToAnchor(target: HTMLElement, instant: boolean) {
	if (instant) {
		target.scrollIntoView({ block: "start", behavior: "instant" });
		return;
	}
	const screen = window.innerHeight;
	const distance = target.getBoundingClientRect().top;
	if (Math.abs(distance) > screen * SMOOTH_MAX) {
		window.scrollBy({
			top: distance - Math.sign(distance) * screen * APPROACH,
			behavior: "instant",
		});
	}
	target.scrollIntoView({ block: "start", behavior: "smooth" });
}
