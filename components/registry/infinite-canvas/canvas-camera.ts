export interface Point {
	x: number;
	y: number;
}

export interface Box {
	left: number;
	top: number;
	right: number;
	bottom: number;
}

export interface Camera {
	x: number;
	y: number;
	zoom: number;
	vx: number;
	vy: number;
	goal: { x: number; y: number; zoom: number } | null;
	zoomGoal: number;
	anchor: Point;
}

export const newCamera = (): Camera => ({ x: 0, y: 0, zoom: 1, vx: 0, vy: 0, goal: null, zoomGoal: 1, anchor: { x: 0, y: 0 } });

const QUICK = 14;
const STILL = 4;
const PAD = { px: 56, percent: 6 };

export const toWorld = (camera: Camera, at: Point): Point => ({ x: (at.x - camera.x) / camera.zoom, y: (at.y - camera.y) / camera.zoom });

export function zoomAround(camera: Camera, anchor: Point, zoom: number) {
	const ratio = zoom / camera.zoom;
	Object.assign(camera, { x: anchor.x - (anchor.x - camera.x) * ratio, y: anchor.y - (anchor.y - camera.y) * ratio, zoom });
}

export function showBox(box: Box, view: { width: number; height: number }, most: number, least: number) {
	const pad = Math.min(PAD.px, (view.width * PAD.percent) / 100);
	const [wide, high] = [Math.max(1, box.right - box.left), Math.max(1, box.bottom - box.top)];
	const zoom = Math.max(least, Math.min(most, (view.width - pad * 2) / wide, (view.height - pad * 2) / high));
	return { x: view.width / 2 - ((box.left + box.right) / 2) * zoom, y: view.height / 2 - ((box.top + box.bottom) / 2) * zoom, zoom };
}

export function firstView({ left, top, right, bottom }: Box, most: number, least: number, drawn = 1) {
	const share = (side: string, size: number) => `tan(atan2(${side} - 2 * min(${PAD.px}px, ${PAD.percent}cqw), ${Math.max(1, size)}px))`;
	return {
		"--first": `max(${least}, min(${most}, ${share("100cqw", right - left)}, ${share("100cqh", bottom - top)}))`,
		"--shown": `translate(calc(50cqw - var(--first) * ${(left + right) / 2}px), calc(50cqh - var(--first) * ${(top + bottom) / 2}px)) scale(calc(var(--first) / ${drawn}))`,
	};
}

export function move(camera: Camera, seconds: number, friction: number, isHeld: boolean) {
	const near = 1 - Math.exp(-QUICK * 0.55 * seconds);
	if (camera.goal) {
		const { goal } = camera;
		const zoom = camera.zoom * (goal.zoom / camera.zoom) ** near;
		const view = Math.abs(goal.zoom - camera.zoom) < 1e-6 ? null : { x: (goal.x * camera.zoom - camera.x * goal.zoom) / (camera.zoom - goal.zoom), y: (goal.y * camera.zoom - camera.y * goal.zoom) / (camera.zoom - goal.zoom) };
		if (view) zoomAround(camera, view, zoom);
		else Object.assign(camera, { x: camera.x + (goal.x - camera.x) * near, y: camera.y + (goal.y - camera.y) * near });
		if (Math.hypot(goal.x - camera.x, goal.y - camera.y) > 0.3 || Math.abs(goal.zoom / camera.zoom - 1) > 0.0005) return true;
		Object.assign(camera, { ...goal, zoomGoal: goal.zoom, goal: null, vx: 0, vy: 0 });
		return false;
	}
	let isMoving = false;
	if (!isHeld && (camera.vx !== 0 || camera.vy !== 0)) {
		const time = -1 / (60 * Math.log(Math.min(0.999, Math.max(0.01, friction))));
		const left = Math.exp(-seconds / time);
		Object.assign(camera, { x: camera.x + camera.vx * time * (1 - left), y: camera.y + camera.vy * time * (1 - left), vx: camera.vx * left, vy: camera.vy * left });
		if (Math.hypot(camera.vx, camera.vy) < STILL) Object.assign(camera, { vx: 0, vy: 0 });
		isMoving = true;
	}
	if (camera.zoom !== camera.zoomGoal) {
		const next = camera.zoom * (camera.zoomGoal / camera.zoom) ** (1 - Math.exp(-QUICK * seconds));
		zoomAround(camera, camera.anchor, Math.abs(next / camera.zoomGoal - 1) < 0.0005 ? camera.zoomGoal : next);
		isMoving = true;
	}
	return isMoving;
}
