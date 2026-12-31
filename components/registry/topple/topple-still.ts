import { develop, shadedFloor, type Look, type Rgb } from "./topple-engine";
import { project, spot, THICK, WIDE, type Camera } from "./topple-layout";
import type { Run } from "./topple-run";

export interface Shape {
	path: string;
	fill: string;
	shadow: boolean;
}

type Point = [number, number];

const PIP = 0.047;
const PITCH = 0.137;
const GROOVE = { half: 0.2, thin: 0.0065 };
const PIN = 0.026;
const BRASS: Rgb = [0.52, 0.33, 0.13];
const SHEEN = { gain: 1.32, lift: 0.007 };
const PIPS: Point[][] = [
	[],
	[[0, 0]],
	[[-1, 1], [1, -1]],
	[[-1, 1], [0, 0], [1, -1]],
	[[-1, 1], [1, 1], [-1, -1], [1, -1]],
	[[-1, 1], [1, 1], [0, 0], [-1, -1], [1, -1]],
	[[-1, 1], [1, 1], [-1, 0], [1, 0], [-1, -1], [1, -1]],
];

const outline = (points: Point[]) =>
	`M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z`;

function hullOf(points: Point[]) {
	const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const hull: Point[] = [];
	for (const side of [sorted, [...sorted].reverse()]) {
		const from = hull.length;
		for (const point of side) {
			while (hull.length >= from + 2) {
				const [a, b] = hull.slice(-2);
				if ((b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]) > 0) break;
				hull.pop();
			}
			hull.push(point);
		}
		hull.pop();
	}
	return hull;
}

function shadeAround(panes: Float32Array, camera: Camera, shade: string): Shape {
	const [aX, aZ, bX, bZ, left, right, far, near, bar, rail] = panes;
	const turn = aX * bZ - aZ * bX;
	const at = (a: number, b: number): Point => {
		project(camera, (a * bZ - b * aZ) / turn, 0, (b * aX - a * bX) / turn);
		return [spot[0], spot[1]];
	};
	const pane = (from: number, to: number, top: number, foot: number) =>
		outline([at(from, top), at(to, top), at(to, foot), at(from, foot)]);
	const half = 0.05;
	const glass = [
		pane(left, bar - half, far, rail - half),
		pane(bar + half, right, far, rail - half),
		pane(left, bar - half, rail + half, near),
		pane(bar + half, right, rail + half, near),
	];
	const { width, height } = camera;
	const room = outline([[-99, -99], [width + 99, -99], [width + 99, height + 99], [-99, height + 99]]);
	return { path: room + glass.join(""), fill: shade, shadow: true };
}

type Solid = [number, number, number];

const HALVES = [
	{ from: -1, to: 0, inked: true },
	{ from: 0, to: 1, inked: false },
];

function poseOf(run: Run, i: number) {
	const size = run.height[i];
	const wayX = run.wayX[i];
	const wayZ = run.wayZ[i];
	const sin = Math.sin(run.angle[i]);
	const cos = Math.cos(run.angle[i]);
	const half = 0.5 * THICK * size;
	const hinge = sin < 0 ? -half : half;
	const turn = ([across, up, along]: Solid): Solid => {
		const ahead = along * cos + up * sin;
		return [across * wayZ + ahead * wayX, up * cos - along * sin, ahead * wayZ - across * wayX];
	};
	const place = (across: number, up: number, along: number): Solid => {
		const [x, y, z] = turn([across * 0.5 * WIDE * size, up * size, along * half - hinge]);
		return [run.x[i] + wayX * hinge + x, y, run.z[i] + wayZ * hinge + z];
	};
	return { turn, place };
}

function shadowOf(run: Run, camera: Camera, sun: number[], shade: string, i: number): Shape {
	const { place } = poseOf(run, i);
	const corners = Array.from({ length: 8 }, (_, k): Point => {
		const [x, y, z] = place(k & 1 ? 1 : -1, k >> 2, k & 2 ? 1 : -1);
		project(camera, x - (sun[0] / sun[1]) * y, 0, z - (sun[2] / sun[1]) * y);
		return [spot[0], spot[1]];
	});
	return { path: outline(hullOf(corners)), fill: shade, shadow: true };
}

function blockOf(run: Run, camera: Camera, { inks, bones, sun }: Look, i: number): Shape[] {
	const ink = Array.from(inks.subarray(i * 4, i * 4 + 3), (value) => value * SHEEN.gain + SHEEN.lift);
	const bone = i ? Array.from(bones.subarray(i * 4, i * 4 + 3)) : ink;
	const { turn, place } = poseOf(run, i);
	const at = (across: number, up: number, along: number): Point => {
		project(camera, ...place(across, up, along));
		return [spot[0], spot[1]];
	};
	const lightOn = (normal: Solid) => {
		const [x, y, z] = turn(normal);
		return 0.56 + 0.12 * y + 0.62 * Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]);
	};
	const isSeen = (normal: Solid, on: Solid) => {
		const facing = turn(normal);
		return on.reduce((sum, value, k) => sum + (camera.eye[k] - value) * facing[k], 0) > 0;
	};
	const paint = (color: Rgb, light: number, path: string): Shape => ({
		path,
		fill: develop(color.map((value) => value * light)),
		shadow: false,
	});

	const shapes: Shape[] = [];
	for (const side of [-1, 1]) {
		if (isSeen([side, 0, 0], place(side, 0.5, 0)))
			for (const { from, to, inked } of HALVES)
				shapes.push(paint(inked ? ink : bone, lightOn([side, 0, 0]), outline([at(side, 0, from), at(side, 0, to), at(side, 1, to), at(side, 1, from)])));
		const end = (side + 1) / 2;
		if (isSeen([0, side, 0], place(0, end, 0)))
			for (const { from, to, inked } of HALVES)
				shapes.push(paint(inked ? ink : bone, lightOn([0, side, 0]), outline([at(-1, end, from), at(1, end, from), at(1, end, to), at(-1, end, to)])));
	}
	const front = isSeen([0, 0, 1], place(0, 0.5, 1)) ? 1 : -1;
	const light = lightOn([0, 0, front]);
	shapes.push(paint(front > 0 ? bone : ink, light, outline([at(-1, 0, front), at(1, 0, front), at(1, 1, front), at(-1, 1, front)])));

	const code = inks[i * 4 + 3];
	const high = Math.floor(code / 8);
	const pips = [...PIPS[high].map(([x, y]) => [x, y, 0.75]), ...PIPS[code - high * 8].map(([x, y]) => [x, y, 0.25])];
	const corners = Math.ceil(10 + 7 * run.height[i]);
	const onFace = (x: number, y: number) => at((x / WIDE) * 2, y, front);
	const disc = (x: number, y: number, radius: number) =>
		outline(
			Array.from({ length: corners }, (_, k) => {
				const turned = (k * 2 * Math.PI) / corners;
				return onFace(x + radius * Math.cos(turned), y + radius * Math.sin(turned));
			}),
		);
	const { half, thin } = GROOVE;
	const groove = outline([onFace(-half, 0.5 - thin), onFace(half, 0.5 - thin), onFace(half, 0.5 + thin), onFace(-half, 0.5 + thin)]);
	const carved = [groove, ...pips.map(([x, y, middle]) => disc(x * PITCH, middle + y * PITCH, PIP))];
	const pipInk = front > 0 && i ? ink.map((value, k) => 0.65 * bone[k] * 0.1 + 0.35 * value * 0.32) : bone;
	shapes.push(paint(pipInk, light, carved.join("")), paint(BRASS, light, disc(0, 0.5, PIN)));
	return shapes;
}

export function drawStill(run: Run, camera: Camera, look: Look, panes: Float32Array | null) {
	const hasFallen = run.angle[0] > 0.5;
	const farFirst = Array.from({ length: run.count }, (_, i) => i).sort((a, b) => (hasFallen ? b - a : run.z[a] - run.z[b]));
	const shade = shadedFloor(look.floor);
	return [
		...(panes ? [shadeAround(panes, camera, shade)] : []),
		...farFirst.map((i) => shadowOf(run, camera, look.sun, shade, i)),
		...farFirst.flatMap((i) => blockOf(run, camera, look, i)),
	];
}
