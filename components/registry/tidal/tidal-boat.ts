import { BLOCK, DEVELOP, HEAD } from "./tidal-shaders";

export const HULL = { length: 14.5, beam: 4.6 };
export const PRINT = { width: 512, height: 384 };
export const PRINT_SPAN = 19.5;
export const DRAFT = 0.42;

const LAMP = [3.05, 9.3, 0.01];

type Point = [number, number, number];

const TONES = ["hull", "rust", "strake", "house", "deck", "wood", "sail", "window", "oilskin", "buoy", "skin", "iron"] as const;
type Tone = (typeof TONES)[number];

const PAINT: Record<Tone, Point> = {
	hull: [0.012, 0.03, 0.04],
	rust: [0.11, 0.022, 0.012],
	strake: [0.42, 0.4, 0.34],
	house: [0.5, 0.48, 0.42],
	deck: [0.1, 0.075, 0.05],
	wood: [0.16, 0.085, 0.035],
	sail: [0.3, 0.052, 0.02],
	window: [1.7, 0.78, 0.2],
	oilskin: [0.62, 0.36, 0.02],
	buoy: [0.75, 0.13, 0.02],
	skin: [0.3, 0.16, 0.1],
	iron: [0.05, 0.05, 0.05],
};

const HALVES = [
	[0, 0],
	[1, 0],
	[1, 1],
	[0, 0],
	[1, 1],
	[0, 1],
];

const minus = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (from: number, to: number, share: number) => from + (to - from) * share;

const sheer = (along: number) => 1.12 + 1.75 * along ** 2.8 + 0.4 * (1 - along) ** 2;

function plank(along: number, up: number, side: number): Point {
	const taper = along < 0.45 ? 1 - 0.36 * ((0.45 - along) / 0.45) ** 2 : 1 - Math.min(1, (along - 0.45) / 0.55) ** 2.4;
	const flare = along < 0.45 ? 0.4 : 1.6;
	const half = (HULL.beam / 2) * Math.max(taper, 0.004) ** (1 + flare * (1 - up)) * Math.min(1, (up / 0.52) ** 0.62);
	return [(along - 0.5) * HULL.length + 1.7 * along ** 6 * up, mix(-1.35, sheer(along), up), half * side];
}

export function createYard() {
	const faces: number[] = [];
	const lines: number[] = [];

	const corner = (at: Point, normal: Point, tone: Tone) => faces.push(...at, ...normal, TONES.indexOf(tone));
	const quad = (a: Point, b: Point, c: Point, d: Point, tone: Tone) => {
		const normal = cross(minus(b, a), minus(d, a));
		for (const at of [a, b, c, a, c, d]) corner(at, normal, tone);
	};
	const box = (from: Point, to: Point, tone: Tone, lean = 0) => {
		const at = (x: number, y: number, z: number): Point => [(x ? to[0] : from[0]) + (y && x ? lean : 0), y ? to[1] : from[1], z ? to[2] : from[2]];
		quad(at(1, 0, 0), at(1, 1, 0), at(1, 1, 1), at(1, 0, 1), tone);
		quad(at(0, 0, 1), at(0, 1, 1), at(0, 1, 0), at(0, 0, 0), tone);
		quad(at(0, 0, 0), at(0, 1, 0), at(1, 1, 0), at(1, 0, 0), tone);
		quad(at(1, 0, 1), at(1, 1, 1), at(0, 1, 1), at(0, 0, 1), tone);
		quad(at(0, 1, 0), at(0, 1, 1), at(1, 1, 1), at(1, 1, 0), tone);
	};
	const pole = (from: Point, to: Point, thick: number, thin: number, tone: Tone) => {
		const sides = 6;
		const axis = minus(to, from);
		const wide = cross(axis, Math.abs(axis[1]) > Math.abs(axis[0]) ? [1, 0, 0] : [0, 1, 0]);
		const size = Math.hypot(...wide);
		const first = wide.map((part) => part / size) as Point;
		const second = cross(axis, first).map((part) => part / Math.hypot(...axis)) as Point;
		const ring = (end: Point, radius: number, i: number): Point => {
			const turn = (i / sides) * Math.PI * 2;
			return end.map((part, k) => part + radius * (first[k] * Math.cos(turn) + second[k] * Math.sin(turn))) as Point;
		};
		for (let i = 0; i < sides; i++) quad(ring(from, thick, i), ring(from, thick, i + 1), ring(to, thin, i + 1), ring(to, thin, i), tone);
	};
	const ball = ([x, y, z]: Point, radius: number, tone: Tone) => {
		const at = (i: number, j: number): Point => {
			const [turn, tip] = [(i / 8) * Math.PI * 2, (j / 5 - 0.5) * Math.PI];
			return [x + radius * Math.cos(turn) * Math.cos(tip), y + radius * Math.sin(tip), z + radius * Math.sin(turn) * Math.cos(tip)];
		};
		for (let i = 0; i < 8; i++) for (let j = 0; j < 5; j++) quad(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), tone);
	};
	const rope = (...points: Point[]) => {
		for (let i = 1; i < points.length; i++) lines.push(...points[i - 1], ...points[i]);
	};
	const sailor = (x: number, y: number, z: number, lean: number) => {
		pole([x, y, z - 0.13], [x + lean * 0.4, y + 0.8, z - 0.1], 0.12, 0.13, "oilskin");
		pole([x, y, z + 0.13], [x + lean * 0.4, y + 0.8, z + 0.1], 0.12, 0.13, "oilskin");
		pole([x + lean * 0.4, y + 0.72, z], [x + lean, y + 1.45, z], 0.27, 0.2, "oilskin");
		ball([x + lean * 1.15, y + 1.62, z], 0.15, "skin");
		pole([x + lean * 1.15, y + 1.64, z], [x + lean * 1.15, y + 1.82, z], 0.26, 0.09, "oilskin");
	};

	const stations = Array.from({ length: 23 }, (_, i) => (i / 22) ** 0.8);
	const levels = [0, 0.3, 0.5, 0.58, 0.72, 0.86, 1];
	const tones: Tone[] = ["rust", "rust", "rust", "hull", "hull", "strake"];

	const layHull = (side: number) => {
		const shell = stations.map((along) => levels.map((up) => plank(along, up, side)));
		const at = (i: number, j: number) => shell[Math.min(Math.max(i, 0), 22)][Math.min(Math.max(j, 0), 6)];
		const normals = shell.map((rib, i) =>
			rib.map((_, j) => {
				const across = minus(at(i + 1, j), at(i - 1, j));
				const upward = minus(at(i, j + 1), at(i, j - 1));
				return side > 0 ? cross(across, upward) : cross(upward, across);
			}),
		);
		const deck = stations.map((along): Point => {
			const [x, y, z] = plank(along, (sheer(along) + 0.63) / (sheer(along) + 1.35), side);
			return [x, y, z * 0.96];
		});
		tones.forEach((tone, j) => {
			for (let i = 0; i < 22; i++) for (const [a, b] of HALVES) corner(shell[i + a][j + b], normals[i + a][j + b], tone);
			quad(plank(0, levels[j], 0), shell[0][j], shell[0][j + 1], plank(0, levels[j + 1], 0), tone);
		});
		for (let i = 0; i < 22; i++) quad(deck[i], deck[i + 1], [deck[i + 1][0], deck[i + 1][1], 0], [deck[i][0], deck[i][1], 0], "deck");
	};

	const fitOut = () => {
		box([-4.3, 0.5, -1.25], [-1.1, 3.1, 1.25], "house", 0.22);
		box([-4.6, 3.1, -1.45], [-0.6, 3.24, 1.45], "strake");
		for (const z of [-0.8, 0, 0.8]) quad([-0.93, 2.1, z - 0.3], [-0.87, 2.8, z - 0.3], [-0.87, 2.8, z + 0.3], [-0.93, 2.1, z + 0.3], "window");
		for (const side of [-1.27, 1.27]) {
			quad([-1.4, 2.1, side], [-1.4, 2.8, side], [-2.1, 2.8, side], [-2.1, 2.1, side], "window");
			quad([-2.5, 2.1, side], [-2.5, 2.8, side], [-3.2, 2.8, side], [-3.2, 2.1, side], "window");
		}
		box([0.9, 0.5, -0.8], [2.5, 1.15, 0.8], "wood");
		box([4.1, 0.9, -0.5], [4.8, 1.7, 0.5], "iron");
		pole([-3.9, 3.2, 0.7], [-3.9, 4.4, 0.7], 0.16, 0.14, "iron");

		pole([3.2, 0.6, 0], [3.05, 9.1, 0], 0.14, 0.07, "wood");
		pole([3.1, 2.1, 0], [-0.7, 5.3, 0.3], 0.08, 0.05, "wood");
		pole([-5, 0.6, 0], [-5.1, 6.7, 0], 0.11, 0.06, "wood");
		pole([-5, 2.1, 0], [-8.1, 2.5, 0.35], 0.06, 0.05, "wood");
		const cloth = (up: number, out: number): Point => {
			const reach = 2.85 * (1 - up) * out;
			return [-5.15 - reach, mix(2.25 + 0.13 * reach, 6.3, up), 0.1 * reach + 0.5 * Math.sin(Math.PI * out) * Math.sin(Math.PI * Math.min(1, up + 0.15)) * (1 - up)];
		};
		for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) quad(cloth(i / 6, j / 4), cloth(i / 6, (j + 1) / 4), cloth((i + 1) / 6, (j + 1) / 4), cloth((i + 1) / 6, j / 4), "sail");
		for (const x of [-6.1, 4.9]) {
			for (const z of [1.35, 1.95]) pole([x + (z - 1.65) * 1.6, 0.7, 1.7], [x, 3.05, 1.95], 0.07, 0.07, "iron");
		}
		sailor(1.6, 0.62, -1.35, 0.1);
		sailor(-6.4, 0.85, -0.9, -0.05);
	};

	const rig = () => {
		const [top, stern]: Point[] = [
			[3.05, 8.9, 0],
			[-5.1, 6.6, 0],
		];
		rope([8.6, 2.85, 0], top, stern, [-7.4, 1.5, 0]);
		rope([2.2, 1.35, -2.25], top, [2.2, 1.35, 2.25]);
		rope([3.6, 1.5, -2.15], top, [3.6, 1.5, 2.15]);
		rope([-0.7, 5.3, 0.3], top);
		rope([-4.5, 1.2, -2], stern, [-4.5, 1.2, 2]);
		rope([-8.1, 2.5, 0.35], stern);
		for (const side of [-1, 1]) {
			const rail = [0.62, 0.72, 0.82, 0.92, 0.985].map((along): Point => {
				const [x, y, z] = plank(along, 1, side);
				return [x, y + 0.42, z];
			});
			rope(...rail);
			for (const post of rail) rope(post, [post[0], post[1] - 0.42, post[2]]);
		}
		for (const x of [-0.4, 0.5, 5.7]) ball([x, sheer(x / HULL.length + 0.5) + 0.02, x > 5 ? -1.1 : -2.2], 0.27, "buoy");
	};

	return { faces, lines, stages: [() => layHull(-1), () => layHull(1), fitOut, rig] };
}

const vec = (parts: readonly number[]) => `vec3(${parts.map((part) => (Number.isInteger(part) ? part.toFixed(1) : String(part))).join(", ")})`;

const AFLOAT = `
vec4 printAt(vec3 world) {
	vec3 from = world - uEye;
	float depth = dot(from, uAhead);
	vec2 pixel = (onScreen(lensOf(from, depth)) * 0.5 + 0.5 * depth) * uFrame - uPrint.xy * depth;
	return vec4(pixel / uPrint.zw * 2.0 - depth, 0.6 - depth, depth);
}
`;

export const BOAT_VERTEX = `${HEAD}${BLOCK}${AFLOAT}
layout(location = 0) in vec3 at;
layout(location = 1) in vec3 facing;
layout(location = 2) in float tone;
uniform sampler2D uMirror;
out vec3 normal;
out vec3 world;
out float high;
out float paint;
out vec3 dusk;
void main() {
	world = uAfloat.xyz + aboard() * at;
	normal = aboard() * facing;
	high = at.y;
	paint = tone;
	dusk = textureLod(uMirror, vec2(0.5, 0.42), 6.0).rgb;
	gl_Position = printAt(world);
}`;

export const BOAT_FRAGMENT = `${HEAD}${BLOCK}${DEVELOP}
in vec3 normal;
in vec3 world;
in float high;
in float paint;
in vec3 dusk;
out vec4 color;

const vec3 PAINT[${TONES.length}] = vec3[](${TONES.map((tone) => vec(PAINT[tone])).join(", ")});

void main() {
	vec3 way = normalize(world - uEye);
	vec3 up = normalize(normal);
	if (dot(up, way) > 0.0) up = -up;
	int tone = int(paint + 0.5);
	vec3 paintwork = PAINT[tone];
	float sunny = dot(up, uSun.xyz);
	float edge = pow(1.0 - clamp(dot(up, -way), 0.0, 1.0), 4.0);
	float around = 0.5 + 0.5 * dot(up.xz, normalize(uSun.xz));
	vec3 light = paintwork * (dusk * (0.14 + 0.3 * max(up.y, 0.0) + 0.5 * around * around) + uBeam * (0.9 * max(sunny, 0.0) + 0.16 * around * around));
	light += (dusk * 0.3 + uBeam * 0.6 * smoothstep(0.3, 0.8, around)) * edge * 1.2;
	if (tone == ${TONES.indexOf("sail")}) {
		vec2 seams = smoothstep(vec2(0.02), vec2(0.09), abs(high - vec2(3.35, 4.45)));
		light += uBeam * paintwork * mix(0.7, 2.6, smoothstep(2.2, 6.2, high)) * (0.55 + 0.45 * seams.x * seams.y) * max(-sunny, 0.0);
	}
	if (tone == ${TONES.indexOf("window")}) light = paintwork * 0.85;
	if (tone == ${TONES.indexOf("house")}) light *= 0.72 + 0.28 * smoothstep(0.6, 1.9, high) * (1.0 - smoothstep(2.75, 3.1, high));
	light *= mix(0.5, 1.0, smoothstep(-0.4, 1.8, high));
	color = vec4(develop(light), 1.0);
}`;

export const ROPE_VERTEX = `${HEAD}${BLOCK}${AFLOAT}
layout(location = 0) in vec3 at;
void main() {
	gl_Position = printAt(uAfloat.xyz + aboard() * at);
}`;

export const ROPE_FRAGMENT = `${HEAD}
out vec4 color;
void main() {
	color = vec4(vec3(0.09, 0.085, 0.08), 1.0) * 0.46;
}`;

export const PRINT_VERTEX = `${HEAD}${BLOCK}${AFLOAT}
uniform sampler2D uMirror;
uniform sampler2D uPlaces;
out vec3 dusk;
out vec3 lamp;
out vec4 anchor;

vec2 pixelAt(vec4 print) {
	return (print.xy / print.w * 0.5 + 0.5) * uPrint.zw + uPrint.xy;
}

void main() {
	dusk = textureLod(uMirror, vec2(0.5, 0.42), 6.0).rgb;
	vec4 top = printAt(uAfloat.xyz + aboard() * vec3(${LAMP.join(", ")}));
	lamp.xy = pixelAt(top);
	float water = texelFetch(uPlaces, ivec2(clamp(lamp.xy, vec2(0.0), uFrame - 1.0)), 0).z;
	lamp.z = water > 0.0 && water < top.w - 2.0 ? 0.0 : uLamp;
	vec4 middle = printAt(uAfloat.xyz + vec3(0.0, ${DRAFT}, 0.0));
	float receding = clamp(dot(HEADING, uAhead.xz) / dot(HEADING, rightOf(uAhead.xz)), -1.5, 1.5);
	anchor = vec4(pixelAt(middle), middle.w - 1.6, receding * uPrint.z * uPixel * middle.w);
	gl_Position = vec4(vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0, 0.0, 1.0);
}`;

export const PRINT_FRAGMENT = `${HEAD}${BLOCK}${DEVELOP}
uniform sampler2D uPlaces;
uniform sampler2D uBoat;
uniform sampler2D uLace;
uniform sampler2DArray uSlope;
in vec3 dusk;
in vec3 lamp;
in vec4 anchor;
out vec4 color;

const float SPAN = ${PRINT_SPAN.toFixed(1)};

vec4 boatAt(vec2 pixel) {
	vec2 at = pixel - uPrint.xy;
	vec4 seen = textureLod(uBoat, at / vec2(${PRINT.width}.0, ${PRINT.height}.0), 0.0);
	return any(lessThan(at, vec2(0.0))) || any(greaterThan(at, uPrint.zw)) ? vec4(0.0) : seen;
}

vec4 burstAt(float along, float up) {
	float force = smoothstep(0.62, 0.82, uAfloat.w);
	if (force == 0.0) return vec4(0.0);
	vec2 spot = vec2(along * SPAN - 7.0 * abs(dot(HEADING, rightOf(uAhead.xz))), up * SPAN - 7.0 * uRocking.x);
	float far = length(spot * vec2(spot.x > 0.0 ? 1.1 : 0.65, 1.0));
	float jets = textureLod(uLace, vec2(0.1 * atan(spot.x, spot.y), 0.03 * far - 90.0 * uClock), 1.0).w;
	float share = min(3.0 * force, 1.0) * smoothstep(0.5, 0.95, jets + 0.5 - far / (0.5 + 3.4 * force));
	return vec4(develop(uFoam * (dusk * (0.8 + 1.6 * jets) + uBeam * 0.3 * (1.0 - share))), 1.0) * share;
}

void main() {
	vec2 pixel = gl_FragCoord.xy;
	vec4 place = texelFetch(uPlaces, ivec2(pixel), 0);
	float below = texelFetch(uPlaces, ivec2(pixel) - ivec2(0, 1), 0).z;
	float across = (pixel.x - anchor.x) / uPrint.z;
	float depth = anchor.z + anchor.w * across;
	float behind = place.z <= 0.0 ? 99.0 : place.z - depth;
	float dry = clamp(0.5 + behind / max(place.z - below, 0.7), 0.0, 1.0);
	float along = dot(HEADING, rightOf(uAhead.xz)) > 0.0 ? across : -across;
	vec4 boat = boatAt(pixel) * dry;
	if (behind < 9.0) {
		vec3 ray = rayThrough(pixel / uFrame * 2.0 - 1.0);
		vec2 flatly = (uEye + ray * place.z).xz - place.xy;
		vec2 slope = uHeights.y * textureLod(uSlope, vec3(ASKEW * flatly / TILES.y, 1.0), 1.0).xy * ASKEW;
		float under = anchor.y - pixel.y;
		float shade = 0.0;
		for (int i = 0; i < 6; i++) {
			float lift = (float(i) + 0.7) * 0.3;
			float sway = (float(i * 2 % 5) - 2.0) * 0.05 * under;
			shade += boatAt(vec2(pixel.x + slope.x * under * 1.4 + sway, anchor.y + under * lift + slope.y * 60.0)).a / 6.0;
		}
		float left = 1.0 - boat.a;
		float hull = boatAt(pixel + vec2(0.0, 0.05 * uPrint.w)).a;
		float bow = smoothstep(0.02, 0.36, along);
		float churn = textureLod(uLace, flatly / 23.0 + uClock * 40.0, 3.5).x;
		float trail = behind / (1.6 + 2.6 * bow);
		float wash = hull * exp(-trail * trail) * smoothstep(0.26 - 0.13 * bow - 0.15 * uAfloat.w, 0.56, churn);
		boat += vec4(develop(uFoam * dusk * 1.3), 1.0) * wash * left * 0.85;
		boat.a += (1.0 - boat.a) * (1.0 - dry) * shade * 0.7 * exp(-max(under, 0.0) / uPrint.w * 2.6 + min(behind, 0.0) / 24.0);
	}
	vec4 burst = burstAt(along, (pixel.y - anchor.y) / uPrint.z) * smoothstep(-1.5, 2.0, behind);
	boat = burst + boat * (1.0 - burst.a);
	float off = distance(pixel, lamp.xy) * SPAN / uPrint.z;
	boat.rgb += vec3(1.0, 0.84, 0.6) * lamp.z * (0.9 * exp(-9.0 * off * off) + 0.13 * exp(-2.0 * off) * (1.0 - smoothstep(0.6, 2.6, off)));
	color = boat;
}`;
