import { MAX_BEADS, MAX_DROPS, MAX_RINGS } from "./liquid-chrome-physics";

export const MIRRORED_BEADS = 6;

export const STAGE = {
	lens: 1,
	eye: 1,
	ahead: 1,
	right: 1,
	up: 1,
	room: 1,
	base: 1,
	metal: 1,
	card: 3,
	paper: 1,
	ink: 1,
	counts: 1,
	linked: 1,
	pool: 1,
	poolSize: 1,
	lobes: 1,
	rings: MAX_RINGS * 2,
	drops: MAX_DROPS * 3,
	threads: MAX_DROPS * 3,
	beads: MAX_BEADS,
} as const;

const STAGE_BLOCK = `
layout(std140) uniform Stage {
${Object.entries(STAGE)
	.map(([name, rows]) => `	vec4 ${name}${rows > 1 ? `[${rows}]` : ""};`)
	.join("\n")}
} stage;
`;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp samplerCube;
`;

const FULL_SCREEN = `#version 300 es
out vec2 at;
void main() {
	at = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2) * 2.0 - 1.0;
	gl_Position = vec4(at, 0.0, 1.0);
}`;

const TO_SCREEN = `
vec3 toScreen(vec3 light) {
	vec3 over = max(light - 0.78, 0.0);
	light = min(light, 0.78) + 0.22 * (1.0 - exp(-over / 0.22));
	return mix(light * 12.92, 1.055 * pow(max(light, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, light));
}

float grain(vec2 at) {
	return (fract(52.9829189 * fract(dot(at, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
}
`;

const FORM = `
const int POOL = 0;
const int DROP = 1;
const int THREAD = 2;
const int BEAD = 3;
const float THREAD_BLEND = 0.34;
const float REACH = 0.4;

vec4 fuse(vec4 a, vec4 b, float blend) {
	float k = max(blend, 1e-4);
	float gap = a.w - b.w;
	float h = max(1.0 - abs(gap) / k, 0.0);
	float share = 0.5 * h * h;
	return vec4(mix(a.xyz, b.xyz, gap > 0.0 ? 1.0 - share : share), min(a.w, b.w) - h * h * h * k / 6.0);
}

vec2 outlineAt(vec2 u) {
	vec2 two = vec2(u.x * u.x - u.y * u.y, 2.0 * u.x * u.y);
	vec2 three = vec2(u.x * two.x - u.y * two.y, u.y * two.x + u.x * two.y);
	float reach = 1.0 + dot(stage.lobes.xy, two) + dot(stage.lobes.zw, three);
	float turn = 2.0 * (stage.lobes.y * two.x - stage.lobes.x * two.y) + 3.0 * (stage.lobes.w * three.x - stage.lobes.z * three.y);
	return vec2(reach, turn);
}

vec4 poolBody(vec3 p) {
	vec3 q = p - stage.pool.xyz;
	float across = max(length(q.xz), 1e-4);
	vec2 u = q.xz / across;
	vec2 outline = outlineAt(u) * stage.poolSize.x;
	vec2 s = vec2(across / outline.x, q.y / stage.poolSize.y);
	vec2 ss = s * s;
	float m = stage.pool.w;
	float sum = sqrt(ss.x * ss.x + m * ss.x * ss.y + ss.y * ss.y);
	float k = sqrt(sum);
	vec2 g = vec2((2.0 * ss.x + m * ss.y) * s.x, (2.0 * ss.y + m * ss.x) * s.y) / (2.0 * k * sum + 1e-5);
	vec2 out2 = g.x * (u / outline.x - vec2(-u.y, u.x) * outline.y / (outline.x * outline.x));
	vec3 slope = vec3(out2.x, g.y / stage.poolSize.y, out2.y);
	float steep = max(length(slope), 0.2);
	return vec4(slope / steep, (k - 1.0) / steep);
}

vec4 poolField(vec3 p) {
	vec4 body = poolBody(p);
	for (int i = 0; i < int(stage.counts.z); i++) {
		vec4 ring = stage.rings[i * 2];
		vec4 wave = stage.rings[i * 2 + 1];
		vec2 off = p.xz - ring.xy;
		float far = max(length(off), 1e-4);
		float past = far - ring.z;
		float inside = exp(-past * past * wave.y);
		float lift = ring.w * inside * cos(past * wave.x);
		float tilt = -ring.w * inside * (wave.x * sin(past * wave.x) + 2.0 * past * wave.y * cos(past * wave.x));
		body.w -= lift;
		body.xz -= tilt * off / far;
	}
	return body;
}

vec4 dropField(vec3 p, int i) {
	vec4 ball = stage.drops[i * 3];
	vec3 axis = stage.drops[i * 3 + 1].xyz;
	vec3 modes = stage.drops[i * 3 + 2].xyz * ball.w;
	vec3 q = p - ball.xyz;
	float far = max(length(q), 1e-4);
	vec3 u = q / far;
	float c = dot(u, axis);
	float cc = c * c;
	float reach = ball.w + dot(modes, vec3(1.5 * cc - 0.5, (2.5 * cc - 1.5) * c, (4.375 * cc - 3.75) * cc + 0.375));
	float turn = dot(modes, vec3(3.0 * c, 7.5 * cc - 1.5, (17.5 * cc - 7.5) * c));
	return vec4(u - turn * (axis - c * u) / far, far - reach);
}

vec2 threadReach(int i, float left, float ways) {
	float flare = stage.threads[i * 3].w;
	float knob = stage.threads[i * 3 + 2].w;
	float past = (left * ways - (knob < 0.0 ? 0.28 : 0.07)) * 5.0;
	float bump = max(1.0 - past * past, 0.0);
	return vec2(stage.threads[i * 3 + 1].w + flare * left * left * left + knob * bump * bump, 20.0 * knob * bump * past * ways - 3.0 * flare * left * left);
}

vec4 threadField(vec3 p, int i) {
	vec4 foot = stage.threads[i * 3];
	vec4 tip = stage.threads[i * 3 + 1];
	vec4 bend = stage.threads[i * 3 + 2];
	vec3 way = tip.xyz - foot.xyz;
	float along = dot(way, way);
	float s = clamp(dot(p - foot.xyz, way) / along, 0.0, 1.0);
	float left = 1.0 - s;
	vec3 q = p - foot.xyz - way * s - bend.xyz * 4.0 * s * left;
	float far = max(length(q), 1e-4);
	vec2 reach = threadReach(i, left, sqrt(along));
	return vec4(q / far - (left > 0.0 ? reach.y : 0.0) * way / along, far - reach.x);
}

vec4 metalField(vec3 p, int alone) {
	bool whole = alone < 0;
	vec4 all = vec4(0.0, 0.0, 0.0, 1e3);
	if (whole && p.y < stage.pool.y + stage.poolSize.y + REACH) all = poolField(p);
	int threads = whole ? int(stage.counts.y) : 0;
	for (int i = 0; i < threads; i++) all = fuse(all, threadField(p, i), THREAD_BLEND);
	int last = whole ? int(stage.linked.x) : alone + 1;
	for (int i = max(alone, 0); i < last; i++) {
		vec4 ball = stage.drops[i * 3];
		if (abs(p.y - ball.y) < ball.w * 1.4 + REACH) all = fuse(all, dropField(p, i), stage.drops[i * 3 + 1].w);
	}
	return all;
}
`;

const TABLE_LIGHT = `
float glossAt(float steep) {
	float rest = 1.0 - steep;
	return 0.12 + 0.88 * rest * rest * rest * rest;
}

float openSky(vec2 spot, out float covered) {
	vec2 off = spot - stage.pool.xz;
	float far = max(length(off), 1e-4);
	float rim = stage.poolSize.x * outlineAt(off / far).x;
	covered = 1.0 - smoothstep(0.88, 1.0, far / rim);
	float gap = max(far - 0.56 * rim, 0.0) / (1.45 * stage.poolSize.y);
	float open = gap * gap * sqrt(gap);
	float light = open / (1.0 + open);
	for (int i = 0; i < int(stage.counts.x); i++) {
		vec4 drop = stage.drops[i * 3];
		vec3 w = drop.xyz - vec3(spot.x, 0.0, spot.y);
		float dd = max(dot(w, w), 1e-4);
		light *= 1.0 - 0.9 * clamp(w.y * drop.w * drop.w / (dd * sqrt(dd)), 0.0, 1.0);
	}
	return light;
}
`;

const WORLD = `
uniform samplerCube uStudio;
uniform sampler2D uLetters;

const float TABLE_FRONT = 3.6;
const float TABLE_SIDE = 4.6;

float quint(float x) {
	float two = x * x;
	return two * two * x;
}

vec3 worldAt(vec3 p, vec3 d, vec3 dx, vec3 dy) {
	float spread = max(length(dx), length(dy));
	vec3 light = textureGrad(uStudio, d, dx, dy).rgb;
	if (d.y < -0.001) {
		float reach = -p.y / d.y;
		vec2 spot = p.xz + d.xz * reach;
		float soft = 0.012 + 0.7 * spread * reach / max(-d.y, 0.04);
		float on = (1.0 - smoothstep(TABLE_FRONT - soft, TABLE_FRONT + soft, spot.y)) * (1.0 - smoothstep(TABLE_SIDE - soft, TABLE_SIDE + soft, abs(spot.x)));
		if (on > 0.0) {
			float covered;
			float open = openSky(spot, covered);
			covered *= smoothstep(0.85, 1.25, p.y / (stage.pool.y + stage.poolSize.y));
			float gloss = 0.04 + 0.96 * quint(1.0 + d.y);
			vec2 slant = (spot - stage.pool.xz) * covered * 0.55;
			vec3 mirrored = textureGrad(uStudio, reflect(d, normalize(vec3(slant.x, 1.0, slant.y))), dx * 2.0, dy * 2.0).rgb;
			vec3 table = stage.room.rgb * (0.3 + 0.7 / (1.0 + dot(spot, spot) * 0.02));
			light = mix(light, mix(mix(table, mirrored, gloss) * open, mirrored * stage.metal.rgb, covered), on);
		}
	}
	vec3 corner = stage.card[0].xyz;
	vec3 across = stage.card[1].xyz;
	vec3 upward = stage.card[2].xyz;
	vec3 facing = cross(across, upward);
	float into = dot(d, facing);
	float far = dot(corner - p, facing) / (abs(into) < 1e-5 ? 1e-5 : into);
	if (far > 0.0 && into > 0.0) {
		vec3 off = p + d * far - corner;
		vec2 uv = vec2(dot(off, across) / dot(across, across), dot(off, upward) / dot(upward, upward));
		float soft = 0.004 + spread * far * 0.3;
		vec2 in2 = smoothstep(vec2(-soft), vec2(soft), uv) * (1.0 - smoothstep(vec2(1.0 - soft), vec2(1.0 + soft), uv));
		float on = in2.x * in2.y;
		if (on > 0.0) {
			vec2 hot = (uv - vec2(0.42, 0.56)) * vec2(1.25, 1.0);
			float lamp = 0.16 + 0.84 * exp(-3.4 * dot(hot, hot));
			float ink = textureLod(uLetters, uv, log2(max(spread * far * 160.0, 1.0))).a;
			light = mix(light, mix(stage.paper.rgb * lamp, stage.ink.rgb, ink), on);
		}
	}
	return light;
}
`;

const FACES = `
vec3 cubeWay(int face, vec2 at) {
	if (face == 0) return vec3(1.0, -at.y, -at.x);
	if (face == 1) return vec3(-1.0, -at.y, at.x);
	if (face == 2) return vec3(at.x, 1.0, at.y);
	if (face == 3) return vec3(at.x, -1.0, -at.y);
	if (face == 4) return vec3(at.x, -at.y, 1.0);
	return vec3(-at.x, -at.y, -1.0);
}
`;

const STUDIO = `${HEAD}${FACES}
in vec2 at;
uniform int uFace;
uniform vec3 uWall;
uniform vec3 uTube;
out vec4 color;

float edge(float from, float to, float spot, float soft) {
	return smoothstep(from - soft, from + soft, spot) * (1.0 - smoothstep(to - soft, to + soft, spot));
}

vec4 panel(vec3 d, vec3 middle, vec3 across, vec3 up, float soft) {
	vec3 n = cross(across, up);
	float along = dot(d, n);
	float t = dot(middle, n) / (abs(along) < 1e-5 ? 1e-5 : along);
	vec3 off = d * t - middle;
	vec2 spot = vec2(dot(off, across) / dot(across, across), dot(off, up) / dot(up, up));
	float cover = edge(-1.0, 1.0, spot.x, soft) * edge(-1.0, 1.0, spot.y, soft);
	return vec4(spot, t > 0.0 ? cover : 0.0, t);
}

float limb(vec2 p, vec2 a, vec2 b, float ra, float rb) {
	vec2 q = p - a;
	vec2 w = b - a;
	float s = clamp(dot(q, w) / dot(w, w), 0.0, 1.0);
	return length(q - w * s) - mix(ra, rb, s);
}

float photographer(vec2 p) {
	float d = length((p - vec2(0.0, 1.62)) * vec2(1.0, 0.86)) - 0.105;
	d = min(d, limb(p, vec2(0.0, 1.5), vec2(0.0, 1.42), 0.05, 0.06));
	d = min(d, limb(p, vec2(-0.13, 1.36), vec2(0.13, 1.36), 0.07, 0.07));
	d = min(d, limb(p, vec2(0.0, 1.32), vec2(0.0, 0.92), 0.17, 0.14));
	d = min(d, limb(p, vec2(-0.08, 0.9), vec2(-0.12, 0.0), 0.085, 0.05));
	d = min(d, limb(p, vec2(0.08, 0.9), vec2(0.13, 0.0), 0.085, 0.05));
	d = min(d, limb(p, vec2(0.19, 1.36), vec2(0.34, 1.12), 0.055, 0.045));
	d = min(d, limb(p, vec2(0.34, 1.12), vec2(0.52, 1.3), 0.045, 0.035));
	d = min(d, limb(p, vec2(-0.19, 1.36), vec2(-0.25, 1.08), 0.055, 0.045));
	d = min(d, limb(p, vec2(-0.25, 1.08), vec2(-0.2, 0.82), 0.045, 0.035));
	vec2 box = abs(p - vec2(0.62, 1.36)) - vec2(0.12, 0.08);
	d = min(d, max(box.x, box.y));
	d = min(d, limb(p, vec2(0.62, 1.3), vec2(0.62, 1.0), 0.025, 0.025));
	d = min(d, limb(p, vec2(0.62, 1.02), vec2(0.4, 0.0), 0.022, 0.018));
	d = min(d, limb(p, vec2(0.62, 1.02), vec2(0.62, 0.0), 0.022, 0.018));
	return min(d, limb(p, vec2(0.62, 1.02), vec2(0.86, 0.0), 0.022, 0.018));
}

float square(float x) {
	return x * x;
}

float bar(float spot, float middle, float size, float soft) {
	return 1.0 - smoothstep(size - soft, size + soft, abs(spot - middle));
}

void main() {
	vec3 d = normalize(cubeWay(uFace, at));
	float turn = degrees(atan(d.x, -d.z));
	float rise = degrees(asin(clamp(d.y, -1.0, 1.0)));
	float aside = abs(turn);
	float front = 180.0 - aside;

	float wash = exp(-square(front / 46.0) - square((rise + 4.0) / 17.0));
	float spill = exp(-square((turn - 100.0) / 32.0) - square((rise - 10.0) / 34.0));
	vec3 light = vec3(0.0085, 0.0083, 0.008) + vec3(0.05, 0.048, 0.044) * wash + 0.024 * spill;
	light += uWall * 0.05 * exp(-max(rise - 19.0, 0.0) / 11.0) * (1.0 - smoothstep(24.0, 100.0, aside));
	light += 0.05 * bar(rise, 47.0 - front * front * 0.0012, 0.35, 0.18) * step(front, 66.0);
	for (int i = 0; i < 4; i++) {
		float place = 158.0 + 14.0 * float(i);
		vec2 lamp = vec2(turn < 0.0 ? turn + 360.0 - place : turn - place, rise - 43.5);
		light += vec3(2.6, 2.3, 1.9) * (1.0 - smoothstep(0.55, 0.9, length(lamp * vec2(0.72, 1.0)))) + 0.05 * exp(-dot(lamp, lamp) * 0.06);
	}

	float wall = (1.0 - smoothstep(14.0, 17.0, aside)) * (1.0 - smoothstep(17.0, 24.0, rise));
	light = mix(light, uWall * (1.03 - 0.008 * max(rise, 0.0)) * (0.3 + 0.7 * smoothstep(2.0, 16.0, rise)), wall);
	float night = 1.0 - smoothstep(0.03, 0.19, dot(uWall, vec3(0.2126, 0.7152, 0.0722)));
	float strips = 1.3 * bar(aside, 21.0, 5.0, 3.0) * smoothstep(-60.0, -20.0, rise) * (1.0 - smoothstep(18.0, 40.0, rise));
	light += night * vec3(0.92, 0.97, 1.08) * (strips + 0.16 * exp(-aside * aside / 160.0 - square((rise + 2.0) / 12.0)));

	vec4 key = panel(d, vec3(0.7, 5.0, -0.1), vec3(2.9, 0.2, 0.3), vec3(-0.15, 0.3, 1.7), 0.03);
	vec2 hot = (key.xy - vec2(0.25, -0.2)) * vec2(0.85, 0.95);
	light = mix(light, vec3(2.5, 2.43, 2.32) * (0.1 + 0.9 * exp(-1.9 * dot(hot, hot))), key.z);

	vec4 rim = panel(d, vec3(4.4, 1.5, -2.4), vec3(0.22, 0.0, 0.42), vec3(0.0, 3.0, 0.0), 0.05);
	light = mix(light, vec3(0.9, 0.98, 1.1) * (2.4 - 1.5 * rim.y * rim.y), rim.z);
	vec4 wide = panel(d, vec3(4.8, 1.6, 1.5), vec3(0.75, 0.0, -2.0), vec3(0.0, 2.9, 0.0), 0.02);
	float sweep = smoothstep(-1.05, 0.85, wide.x);
	light = mix(light, vec3(3.0, 2.95, 2.85) * (0.012 + sweep * sweep * (1.0 - 0.45 * wide.y * wide.y)), wide.z);
	vec4 kicker = panel(d, vec3(-4.6, 1.6, -2.2), vec3(0.16, 0.0, -0.3), vec3(0.0, 2.8, 0.0), 0.05);
	light = mix(light, vec3(0.9, 0.98, 1.1) * (2.2 - 1.4 * kicker.y * kicker.y), kicker.z);

	vec4 tube = panel(d, vec3(3.0, 1.9, 5.2), vec3(0.045, 0.0, -0.026), vec3(0.0, 3.2, 0.0), 0.4);
	light = mix(light, uTube * 3.2, tube.z);

	vec4 door = panel(d, vec3(-0.6, 0.35, 11.0), vec3(1.5, 0.0, 0.0), vec3(0.0, 2.5, 0.0), 0.012);
	light = mix(light, vec3(1.5, 1.45, 1.35) * (0.8 + 0.2 * door.y), door.z);
	if (d.y < 0.0) {
		vec2 ground = d.xz * (-2.15 / d.y);
		float back = 11.0 - ground.y;
		float path = (1.0 - smoothstep(1.2, 2.6 + 0.12 * back, abs(ground.x + 0.6 + 0.05 * back))) * smoothstep(3.0, 11.0, ground.y) * (1.0 - smoothstep(10.8, 11.2, ground.y));
		light += vec3(0.42, 0.4, 0.36) * path * path;
	}
	vec2 stand = vec2(-d.x, d.y) / max(d.z, 1e-3) * 11.0;
	float person = photographer((stand - vec2(0.75, -2.2)) / 2.55);
	light = mix(light, vec3(0.008), (1.0 - smoothstep(-0.01, 0.01, person)) * step(0.05, d.z));

	color = vec4(light, 1.0);
}`;

const SOFTEN = `${HEAD}${FACES}
in vec2 at;
uniform int uFace;
uniform float uTexel;
uniform samplerCube uStudio;
out vec4 color;
void main() {
	vec3 d = normalize(cubeWay(uFace, at));
	vec3 side = normalize(cross(d, abs(d.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
	vec3 up = cross(side, d);
	vec3 sum = textureLod(uStudio, d, 0.0).rgb * 4.0;
	for (int i = 0; i < 8; i++) {
		float turn = float(i) * 0.7853982;
		float far = (i & 1) == 0 ? 1.1 : 1.5;
		vec3 way = d + (side * cos(turn) + up * sin(turn)) * far * uTexel;
		sum += textureLod(uStudio, way, 0.0).rgb * ((i & 1) == 0 ? 2.0 : 1.0);
	}
	color = vec4(sum / 16.0, 1.0);
}`;

const METAL_VERTEX = `${HEAD}${STAGE_BLOCK}${FORM}
uniform ivec3 uMesh;
uniform float uFlip;
out vec3 point;
out vec3 facing;
flat out ivec2 piece;

const float TAU = 6.2831853;
const float THREAD_CAP = 1.15;

struct Climb {
	vec3 from;
	vec3 way;
	float most;
};

ivec2 pieceOf(int id) {
	int threads = int(stage.counts.y);
	if (uMesh.z >= 0) return ivec2(uMesh.z, id);
	if (id == 0) return ivec2(POOL, 0);
	return id <= threads ? ivec2(THREAD, id - 1) : ivec2(DROP, id - 1 - threads);
}

mat3 around(vec3 axis) {
	vec3 side = normalize(cross(axis, abs(axis.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
	return mat3(side, axis, cross(side, axis));
}

Climb poolClimb(vec2 turn, float up) {
	float tilt = mix(-1.2, 1.5707963, up);
	vec2 s = vec2(max(cos(tilt), 1e-3), sin(tilt));
	vec2 ss = s * s;
	s /= sqrt(sqrt(ss.x * ss.x + stage.pool.w * ss.x * ss.y + ss.y * ss.y));
	ss = s * s;
	vec2 size = stage.poolSize.xy;
	size.x *= outlineAt(turn).x;
	vec2 lean = vec2(2.0 * ss.x + stage.pool.w * ss.y, 2.0 * ss.y + stage.pool.w * ss.x) * s / size;
	return Climb(stage.pool.xyz + vec3(turn.x * s.x * size.x, s.y * size.y, turn.y * s.x * size.x), normalize(vec3(turn.x * lean.x, lean.y, turn.y * lean.x)), 0.4);
}

Climb dropClimb(vec2 turn, float down, int i) {
	vec4 middle = stage.drops[i * 3];
	float tilt = 3.1415927 * pow(down, 1.35);
	vec3 way = around(stage.drops[i * 3 + 1].xyz) * vec3(turn.x * sin(tilt), -cos(tilt), turn.y * sin(tilt));
	return Climb(middle.xyz + way * (middle.w * 0.5 - dropField(middle.xyz + way * middle.w * 0.5, i).w), way, middle.w * 0.9);
}

Climb threadClimb(vec2 turn, float along, int i) {
	vec4 foot = stage.threads[i * 3];
	vec4 tip = stage.threads[i * 3 + 1];
	vec3 bend = stage.threads[i * 3 + 2].xyz * 4.0;
	vec3 way = tip.xyz - foot.xyz;
	float body = min(along * THREAD_CAP, 1.0);
	float cap = max(along * THREAD_CAP - 1.0, 0.0) / (THREAD_CAP - 1.0) * 1.5707963;
	float s = mix(body, body * body * (3.0 - 2.0 * body), 0.7);
	float left = 1.0 - s;
	vec3 axis = normalize(way + bend * (1.0 - 2.0 * s));
	vec3 out3 = around(axis) * vec3(turn.x * cos(cap), sin(cap), turn.y * cos(cap));
	float cubed = left * left * left;
	return Climb(foot.xyz + way * s + bend * s * left + out3 * 0.98 * threadReach(i, left, length(way)).x, normalize(out3 + axis * cubed * cubed * 2.5), 0.4);
}

void beadPoint(vec2 turn, float down) {
	vec4 bead = stage.beads[piece.y];
	float tilt = down * 3.1415927;
	float squash = clamp(bead.y / bead.w, 0.4, 1.0);
	vec3 size = vec3(1.0 / sqrt(squash), squash, 1.0 / sqrt(squash)) * bead.w;
	vec3 way = vec3(turn.x * sin(tilt), -cos(tilt), turn.y * sin(tilt));
	point = bead.xyz + way * size;
	facing = way / size;
}

void climb(Climb path, int alone) {
	float gone = 0.0;
	for (int i = 0; i < 7; i++) {
		point = path.from + path.way * gone;
		vec4 here = metalField(point, alone);
		facing = here.xyz;
		if (abs(here.w) < 2e-4) break;
		gone = clamp(gone - here.w / max(dot(here.xyz, path.way), 0.35), 0.0, path.most);
	}
	facing = normalize(facing);
}

void main() {
	piece = pieceOf(gl_InstanceID);
	int columns = uMesh.x + 1;
	vec2 uv = vec2(gl_VertexID % columns, gl_VertexID / columns) / vec2(uMesh.xy);
	vec2 turn = vec2(cos(uv.x * TAU), sin(uv.x * TAU) * uFlip);
	if (piece.x == BEAD) beadPoint(turn, uv.y);
	else {
		Climb path;
		if (piece.x == POOL) path = poolClimb(turn, uv.y);
		else if (piece.x == DROP) path = dropClimb(turn, uv.y, piece.y);
		else path = threadClimb(turn, uv.y, piece.y);
		climb(path, piece.x == DROP && float(piece.y) >= stage.linked.x ? piece.y : -1);
	}
	point.y = max(point.y, 0.0);
	vec3 off = vec3(point.x, point.y * uFlip, point.z) - stage.eye.xyz;
	float deep = dot(off, stage.ahead.xyz);
	vec2 flat2 = vec2(dot(off, stage.right.xyz), dot(off, stage.up.xyz));
	gl_Position = vec4(flat2 / stage.lens.xy - stage.lens.zw * deep, 1.2 * deep - 9.0, deep);
}`;

const COAT = `
uniform float uFlip;
in vec3 point;
in vec3 facing;
flat in ivec2 piece;
out vec4 color;

vec3 mirrorAt(float glance) {
	float x = glance * 8.0;
	vec3 film = 1.0 + 0.2 * glance * glance * (1.0 - glance) * vec3(cos(x), cos(x + 2.1), cos(x + 4.2));
	return (stage.metal.rgb + (1.0 - stage.metal.rgb) * quint(glance)) * film;
}

vec3 brighten(vec3 light) {
	return light * (1.0 + stage.eye.w * 1.4 + stage.room.w * light);
}

float blurOf(vec3 p) {
	return stage.metal.w + (uFlip > 0.0 ? 0.0 : 0.02 + 0.1 * p.y);
}

vec4 finish(vec3 light, float down) {
	light = min(vec3(64.0), max(vec3(0.0), light));
	if (uFlip > 0.0) return vec4(toScreen(light) + grain(gl_FragCoord.xy), 1.0);
	if (piece.x == BEAD) return vec4(toScreen(light), 1.0) * exp(-point.y * 3.4) * glossAt(down);
	return vec4(light, 1.0) * exp(-point.y * 0.55);
}
`;

const QUICK = `${HEAD}${STAGE_BLOCK}${TO_SCREEN}${FORM}${TABLE_LIGHT}${WORLD}${COAT}
void main() {
	vec3 ray = normalize(point - vec3(stage.eye.x, stage.eye.y * uFlip, stage.eye.z));
	vec3 n = normalize(facing);
	float front = -dot(ray, n);
	if (front < 0.01) n = normalize(n + ray * (front - 0.01));
	vec3 seen = reflect(ray, n);
	float blur = blurOf(point);
	vec3 light = worldAt(point, seen, dFdx(seen) + vec3(blur, 0.0, 0.0), dFdy(seen) + vec3(0.0, blur, 0.0));
	color = finish(brighten(light) * mirrorAt(1.0 - clamp(front, 0.0, 1.0)), ray.y);
}`;

const METAL = `${HEAD}${STAGE_BLOCK}${TO_SCREEN}${FORM}${TABLE_LIGHT}${WORLD}${COAT}
struct Meeting {
	vec3 normal;
	float far;
	float cover;
	float bend;
};

Meeting meetRound(vec3 aside, vec3 d, float along, float size, float pixel) {
	float side = length(aside);
	vec2 rims = clamp((size + vec2(-side, side)) / (pixel * 1.3 + 1e-4) + 0.5, 0.0, 1.0);
	aside *= size / (size + pixel);
	float deep = sqrt(max(size * size - dot(aside, aside), 0.0));
	return Meeting(aside - d * deep, along - deep, rims.x + rims.y - 1.0, size);
}

void meetBall(vec4 ball, vec3 p, vec3 d, float spread, inout Meeting met) {
	vec3 to = ball.xyz - p;
	float along = dot(to, d);
	if (along <= 0.0 || dot(to, to) < ball.w * ball.w * 1.4) return;
	Meeting hit = meetRound(d * along - to, d, along, ball.w, spread * along);
	if (hit.cover > 0.0 && hit.far < met.far) met = hit;
}

void meetThread(int i, vec3 p, vec3 d, float spread, inout Meeting met) {
	vec4 foot = stage.threads[i * 3];
	vec4 tip = stage.threads[i * 3 + 1];
	vec3 bend = stage.threads[i * 3 + 2].xyz * 4.0;
	vec3 way = tip.xyz - foot.xyz;
	vec3 off = p - foot.xyz;
	float ways = dot(way, way);
	float same = dot(d, way);
	vec2 s = clamp(vec2((dot(off, way) - same * dot(off, d)) / max(ways - same * same, 1e-4), dot(off, way) / ways), 0.0, 1.0);
	vec2 left = 1.0 - s;
	vec2 size = tip.w + foot.w * left * left * left;
	vec3 middle = off - way * s.x - bend * s.x * left.x;
	float along = -dot(middle, d);
	bool own = along < 3.0 * size.x && length(off - way * s.y - bend * s.y * left.y) < 1.2 * size.y;
	if (along <= 0.0 || own) return;
	float wide = max(size.x, 1.1 * spread * along);
	Meeting hit = meetRound(middle + d * along, d, along, wide, spread * along);
	hit.cover *= size.x / wide;
	hit.normal += way * (3.0 * foot.w * left.x * left.x * size.x / ways);
	if (hit.cover > 0.0 && hit.far < met.far) met = hit;
}

void meetPool(vec3 p, vec3 d, float spread, inout Meeting met) {
	vec3 to = stage.pool.xyz - p;
	float along = dot(to, d);
	float side = dot(to, to) - along * along;
	if (d.y > -0.02 || along <= 0.0 || side > stage.poolSize.x * stage.poolSize.x * 1.3) return;
	float far = max((p.y - stage.pool.y - stage.poolSize.y) / -d.y, 0.0);
	float start = far;
	vec4 here = vec4(0.0);
	float first = 1.0;
	for (int i = 0; i < 5; i++) {
		here = poolBody(p + d * far);
		if (i == 0) first = here.w;
		far += here.w;
	}
	float cover = clamp(0.5 - here.w / (spread * far + 0.004), 0.0, 1.0);
	bool own = start < 0.01 && first < 0.05;
	if (cover > 0.0 && far < met.far && p.y + d.y * far > 0.0 && !own) met = Meeting(here.xyz, far, cover, 0.5);
}

vec3 metalLight(vec3 p, vec3 d, vec3 dx, vec3 dy) {
	float spread = max(length(dx), length(dy));
	Meeting met = Meeting(vec3(0.0, 1.0, 0.0), 1e3, 0.0, 1.0);
	meetPool(p, d, spread, met);
	for (int i = 0; i < int(stage.counts.y); i++) meetThread(i, p, d, spread, met);
	int balls = int(stage.counts.x);
	for (int i = 0; i < balls + int(stage.linked.y); i++) meetBall(i < balls ? stage.drops[i * 3] : stage.beads[i - balls], p, d, spread, met);
	met.cover *= stage.linked.z;
	vec3 light = vec3(0.0);
	vec3 share = vec3(1.0 - met.cover);
	int last = met.cover > 0.0 ? 2 : 1;
	for (int i = met.cover < 1.0 ? 0 : 1; i < last; i++) {
		if (i == 1) {
			vec3 n = normalize(met.normal);
			float back = dot(-d, n);
			if (back < 0.02) n = normalize(n + d * (back - 0.02));
			float wider = 1.0 + 2.0 * met.far / (met.bend * max(back, 0.12));
			share = met.cover * mirrorAt(1.0 - clamp(back, 0.0, 1.0));
			p += d * met.far;
			d = reflect(d, n);
			dx *= wider;
			dy *= wider;
		}
		light += share * worldAt(p, d, dx, dy);
	}
	return brighten(light);
}

vec4 fieldAt(vec3 p) {
	if (piece.x == BEAD) return vec4(facing, 0.0);
	return metalField(p, piece.x == DROP && float(piece.y) >= stage.linked.x ? piece.y : -1);
}

void main() {
	vec3 eye = vec3(stage.eye.x, stage.eye.y * uFlip, stage.eye.z);
	vec3 ray = normalize(point - eye);
	vec4 first = fieldAt(point);
	vec3 soft = normalize(first.xyz);
	vec3 seen = reflect(ray, soft);
	float front = -dot(ray, soft);
	float edge = front * abs(front);
	vec2 across = normalize(vec2(dFdx(edge), dFdy(edge)) + 1e-7) * 0.33;
	vec3 beside = dFdx(point) * across.x + dFdy(point) * across.y;
	bool thin = piece.x == THREAD && uFlip > 0.0;
	int samples = thin ? 3 : 1;
	float blur = blurOf(point);
	vec3 dx = dFdx(seen) * (thin ? 0.4 : 1.0) + vec3(blur, 0.0, 0.0);
	vec3 dy = dFdy(seen) * (thin ? 0.4 : 1.0) + vec3(0.0, blur, 0.0);
	vec3 light = vec3(0.0);
	float miss = 0.0;
	for (int i = 0; i < samples; i++) {
		vec3 p = point + beside * (float(i) - 0.5 * float(samples - 1));
		ray = normalize(p - eye);
		vec3 n = soft;
		for (int k = 0; k < 4; k++) {
			vec4 here = k == 0 && !thin ? first : fieldAt(p);
			n = normalize(here.xyz);
			front = -dot(ray, n);
			miss = here.w;
			float off = miss / max(front, 0.3);
			if (k == 3 || (k > 0 && abs(off) < 0.004)) break;
			p += ray * clamp(off, -0.08, 0.08);
		}
		p.y = max(p.y, 0.0);
		if (front < 0.01) n = normalize(n + ray * (front - 0.01));
		light += metalLight(p, reflect(ray, n), dx, dy) * mirrorAt(1.0 - clamp(front, 0.0, 1.0)) / float(samples);
	}
	if (abs(miss) > (piece.x == POOL ? 0.04 : 0.018)) discard;
	color = finish(light, ray.y);
}`;

const OUTLINE = FORM.slice(FORM.indexOf("vec2 outlineAt"), FORM.indexOf("vec4 poolBody"));

const TABLE = `${HEAD}${STAGE_BLOCK}${TO_SCREEN}${OUTLINE}${TABLE_LIGHT}
uniform sampler2D uMirror;
in vec2 at;
out vec4 color;

float gapTo(vec2 spot) {
	float gap = max(length(spot - stage.pool.xz) - 0.6 * stage.poolSize.x, 0.0);
	for (int i = 0; i < int(stage.counts.x); i++) {
		vec4 drop = stage.drops[i * 3];
		gap = min(gap, max(length(spot - drop.xz) - 0.5 * drop.w, 0.0) + max(drop.y - drop.w, 0.0));
	}
	return gap;
}

vec4 mirroredAt(vec2 uv, float blur) {
	vec2 texel = exp2(blur) / vec2(textureSize(uMirror, 0));
	vec4 sum = vec4(0.0);
	for (int i = 0; i < 8; i++) sum += textureLod(uMirror, uv + vec2(float(i & 1) - 0.5, (float(i >> 1) - 1.5) * 0.75) * texel, max(blur - 0.6, 0.0));
	return sum * 0.125;
}

void main() {
	vec2 lens = (at + stage.lens.zw) * stage.lens.xy;
	vec3 ray = normalize(stage.ahead.xyz + stage.right.xyz * lens.x + stage.up.xyz * lens.y);
	vec2 aside = (at + stage.lens.zw) * vec2(0.55, 0.75);
	float fall = 1.0 - stage.base.w * (0.10 - 0.10 * exp(-dot(aside, aside) * 0.9) + 0.02 * at.x * at.x + 0.10 * (1.0 - smoothstep(-1.0, 0.1, at.y)));
	vec3 light = stage.room.rgb * fall * (1.0 + 0.45 * stage.eye.w) + 0.03 * stage.eye.w;
	if (ray.y < 0.0) {
		vec2 spot = stage.eye.xz + ray.xz * (stage.eye.y / -ray.y);
		float gloss = glossAt(-ray.y);
		vec4 seen = mirroredAt(at * 0.5 + 0.5, min(gapTo(spot) * 2.2, 4.0));
		float covered;
		light = light * mix(openSky(spot, covered), 1.0, stage.eye.w * 0.45) * (1.0 - gloss * seen.a) + seen.rgb * gloss;
	}
	vec3 want = toScreen(light);
	vec3 base = stage.base.rgb;
	vec3 need = max((base - want) / max(base, 0.004), (want - base) / max(1.0 - base, 0.004));
	float alpha = clamp(max(need.x, max(need.y, need.z)), 0.0, 1.0);
	color = vec4(want - base * (1.0 - alpha), alpha);
}`;

const ROOM = `${HEAD}
uniform sampler2D uTable;
in vec2 at;
out vec4 color;
void main() {
	float noise = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
	color = texture(uTable, at * 0.5 + 0.5) + vec4(vec3(noise), -noise);
}`;

const SHADOW_VERTEX = `${HEAD}${STAGE_BLOCK}
out vec2 at;
flat out vec4 bead;
flat out float reach;
void main() {
	bead = stage.beads[gl_InstanceID];
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
	reach = bead.y < bead.w * 14.0 ? min(bead.w * 3.6 + bead.y, bead.w * 8.0) : 0.0;
	at = corner * reach;
	vec3 off = vec3(bead.x + at.x, 0.0, bead.z - at.y) - stage.eye.xyz;
	float deep = dot(off, stage.ahead.xyz);
	gl_Position = vec4(vec2(dot(off, stage.right.xyz), dot(off, stage.up.xyz)) / stage.lens.xy - stage.lens.zw * deep, 0.0, deep);
}`;

const SHADOW = `${HEAD}
in vec2 at;
flat in vec4 bead;
flat in float reach;
out vec4 color;
void main() {
	float apart = dot(at, at) + bead.y * bead.y;
	float dark = clamp(bead.y * bead.w * bead.w / (apart * sqrt(apart)), 0.0, 1.0);
	float far = length(at) / reach;
	color = vec4(0.0, 0.0, 0.0, dark * (1.0 - smoothstep(0.5, 1.0, far)) * 0.8);
}`;

export const SHADERS = {
	studio: [FULL_SCREEN, STUDIO],
	soften: [FULL_SCREEN, SOFTEN],
	metal: [METAL_VERTEX, METAL],
	quick: [METAL_VERTEX, QUICK],
	table: [FULL_SCREEN, TABLE],
	room: [FULL_SCREEN, ROOM],
	shadow: [SHADOW_VERTEX, SHADOW],
} as const;

export type ProgramName = keyof typeof SHADERS;
