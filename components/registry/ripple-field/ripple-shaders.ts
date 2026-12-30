const HEAD = `#version 300 es
precision highp float;
precision highp int;
uniform vec4 uAll[24];
#define STAGE uAll[0].xy
#define SPAN uAll[0].zw
#define RATIO uAll[1].x
#define TILE uAll[1].y
#define UNIT uAll[1].z
#define REACH uAll[1].w
#define RING uAll[2]
#define SHADE uAll[3].xy
#define BLOCKS uAll[3].zw
#define SHARE uAll[4].x
#define TURN uAll[4].y
#define TIDE uAll[4].zw
#define DEEP uAll[5].xyz
#define GRAIN uAll[5].w
#define TINT uAll[6].xyz
#define SEED uAll[6].w
#define FLOAT uAll[7].xyz
#define BENDS uAll[7].w
#define MIRROR uAll[8].x
#define GLOSS uAll[8].y
#define GLOW uAll[8].z
#define WAVES 9
#define LAW uAll[19]
`;

export const COVER = `${HEAD}
void main() {
	vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
	gl_Position = vec4(at, 0.0, 1.0);
}`;

export const STEP = `${HEAD}
uniform sampler2D uWater;
out vec2 outWater;
#define AT(x, y) textureLodOffset(uWater, at, 0.0, ivec2(x, y)).rg
void main() {
	vec2 at = gl_FragCoord.xy / vec2(textureSize(uWater, 0));
	vec2 me = textureLod(uWater, at, 0.0).rg;
	vec2 side = AT(-1, 0) + AT(1, 0) + AT(0, -1) + AT(0, 1);
	vec2 corner = AT(-1, -1) + AT(1, -1) + AT(-1, 1) + AT(1, 1);
	vec2 bend = (side * 4.0 + corner - me * 20.0) / 6.0;
	outWater = vec2(me.r + (me.r - me.g) * LAW.y + bend.r * LAW.x + (bend.r - bend.g) * LAW.z, me.r);
}`;

export const PUSH_VERTEX = `${HEAD}
uniform vec4 uPush[24];
out vec2 vAt;
flat out float vForce;
void main() {
	vec4 push = uPush[gl_InstanceID];
	vAt = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0) * 2.6;
	vForce = push.w;
	gl_Position = vec4((push.xy + vAt * push.z) / SPAN * 2.0, 0.0, 1.0);
}`;

export const PUSH = `${HEAD}
in vec2 vAt;
flat in float vForce;
out vec2 outWater;
void main() {
	float far = dot(vAt, vAt);
	outWater = vec2(vForce * (1.0 - far) * exp(-far), 0.0);
}`;

export const FIELD = `${HEAD}
uniform sampler2D uWater;
layout(location = 0) out vec2 outSlope;
layout(location = 1) out float outFocus;
#define AT(x, y) dot(textureLodOffset(uWater, at, 0.0, ivec2(x, y)).rg, part)
void main() {
	vec2 grid = vec2(textureSize(uWater, 0));
	vec2 at = gl_FragCoord.xy / grid;
	vec2 part = vec2(SHARE, 1.0 - SHARE);
	vec2 cell = grid / SPAN;
	float me = dot(textureLod(uWater, at, 0.0).rg, part);
	float w = AT(-1, 0), e = AT(1, 0), s = AT(0, -1), n = AT(0, 1);
	float sw = AT(-1, -1), se = AT(1, -1), nw = AT(-1, 1), ne = AT(1, 1);
	vec2 slope = vec2((e - w) * 2.0 + ne + se - nw - sw, (n - s) * 2.0 + ne + nw - se - sw) * cell / 8.0;
	vec3 bend = vec3((e + w - 2.0 * me) * cell.x * cell.x, (n + s - 2.0 * me) * cell.y * cell.y, (ne + sw - nw - se) * cell.x * cell.y * 0.25);

	vec2 p = (at - 0.5) * SPAN;
	vec2 q = p + 26.0 * UNIT * sin(p.yx * vec2(0.0093, 0.0117) / UNIT + TIDE);
	for (int i = WAVES; i < WAVES + 10; i++) {
		vec4 wave = uAll[i];
		float turn = dot(q, wave.xy) + wave.z;
		slope += wave.xy * (cos(turn) * wave.w);
		bend -= vec3(wave.xy * wave.xy, wave.x * wave.y) * (sin(turn) * wave.w);
	}

	vec2 rel = p - RING.xy;
	float far = max(length(rel), 0.001);
	vec2 way = rel / far;
	float edge = far - RING.z;
	float off = max(abs(edge) - RING.w * 0.86, 0.0) / (13.0 * UNIT);
	float dent = -1.5 * UNIT * exp(-off) * step(0.5, RING.w) * step(0.0001, off);
	slope -= way * (dent / (13.0 * UNIT) * sign(edge));
	bend += vec3(way.x * way.x, way.y * way.y, way.x * way.y) * (dent / (169.0 * UNIT * UNIT));

	outSlope = slope;
	outFocus = (1.0 + REACH * bend.x) * (1.0 + REACH * bend.y) - REACH * REACH * bend.z * bend.z;
}`;

export const LIGHT_VERTEX = `${HEAD}
uniform sampler2D uSlope, uFocus;
out float vFocus;
out float vOpen;
void main() {
	ivec2 blocks = ivec2(BLOCKS);
	ivec2 cell = ivec2(gl_InstanceID % blocks.x, gl_InstanceID / blocks.x) * 32 + ivec2(gl_VertexID % 33, gl_VertexID / 33);
	vec2 at = vec2(cell) / vec2(blocks * 32);
	vec2 from = (at - 0.5) * SPAN;
	float edge = abs(length(from - RING.xy - SHADE) - RING.z) - RING.w;
	float soft = RING.w * 0.2;
	vOpen = mix(1.0, smoothstep(-soft, soft, edge), step(0.5, RING.w));
	vFocus = textureLod(uFocus, at, 0.0).r;
	gl_Position = vec4((from + textureLod(uSlope, at, 0.0).rg * REACH) / SPAN * 2.0, 0.0, 1.0);
}`;

export const LIGHT = `${HEAD}
in float vFocus;
in float vOpen;
out vec4 outLight;
void main() {
	outLight = vec4(vOpen / max(abs(vFocus), 0.09), 0.0, 0.0, 1.0);
}`;

export const SOFTEN = `${HEAD}
uniform sampler2D uLight;
out vec4 outLight;
void main() {
	vec2 texel = 1.0 / vec2(textureSize(uLight, 0));
	vec2 at = gl_FragCoord.xy * 2.0 * texel;
	float sum = textureLod(uLight, at - texel, 0.0).r + textureLod(uLight, at + texel, 0.0).r;
	sum += textureLod(uLight, at + vec2(texel.x, -texel.y), 0.0).r + textureLod(uLight, at + vec2(-texel.x, texel.y), 0.0).r;
	outLight = vec4(sum * 0.25, 0.0, 0.0, 1.0);
}`;

export const POOL_VERTEX = `${HEAD}
uniform sampler2D uSlope;
flat out vec2 vTilt;
flat out vec3 vThin;
flat out vec3 vPass;
void main() {
	vec2 at = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4.0 - 1.0;
	vec2 tilt = vec2(0.0);
	for (int i = 0; i < 8; i++) {
		float turn = float(i) * 0.7853982;
		tilt += textureLod(uSlope, (RING.xy + vec2(cos(turn), sin(turn)) * (RING.z + RING.w * 2.2)) / SPAN + 0.5, 0.0).rg;
	}
	vTilt = tilt / 8.0;
	vThin = 1.0 - DEEP / max(max(DEEP.r, DEEP.g), max(DEEP.b, 0.02));
	vPass = exp(-0.42 * vThin);
	gl_Position = vec4(at, 0.0, 1.0);
}`;

export const POOL = `${HEAD}
uniform sampler2D uSlope, uLight, uTiles;
flat in vec2 vTilt;
flat in vec3 vThin;
flat in vec3 vPass;
out vec4 outColor;

const vec3 SUN = vec3(-0.336, 0.403, 0.851);
const vec2 FACET = vec2(0.08, -0.096);
const vec3 MILK = vec3(0.34, 0.72, 0.86);

vec2 smoothSlope(vec2 uv) {
	vec2 size = vec2(textureSize(uSlope, 0));
	vec2 at = uv * size - 0.5;
	vec2 f = fract(at);
	at -= f;
	vec2 f2 = f * f, f3 = f2 * f;
	vec2 w0 = (1.0 - 3.0 * f + 3.0 * f2 - f3) / 6.0;
	vec2 w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0;
	vec2 w3 = f3 / 6.0;
	vec2 b = 1.0 - w0 - w1, a = w0 + w1;
	vec2 low = (at - 0.5 + w1 / a) / size, high = (at + 1.5 + w3 / b) / size;
	return (textureLod(uSlope, low, 0.0).rg * a.x + textureLod(uSlope, vec2(high.x, low.y), 0.0).rg * b.x) * a.y
		+ (textureLod(uSlope, vec2(low.x, high.y), 0.0).rg * a.x + textureLod(uSlope, high, 0.0).rg * b.x) * b.y;
}

vec3 tiles(vec2 q, float soft) {
	vec2 grid = q / TILE;
	vec2 id = floor(grid);
	vec2 u = grid - id - 0.5;
	vec4 r = textureLod(uTiles, (id + 0.5) / vec2(textureSize(uTiles, 0)) + 0.5, 0.0);
	vec3 blue = mix(DEEP, MILK, 0.05 + 0.13 * r.x * r.x + 0.2 * step(0.93, r.y)) * (0.72 + 0.5 * r.z);
	vec3 pearl = vec3(0.82, 0.93, 0.95) * (0.78 + 0.26 * r.z);
	vec3 glaze = mix(blue, pearl, smoothstep(0.38, 0.62, r.a));
	vec2 d = abs(u + (r.yx - 0.5) * 0.04) - 0.375;
	float edge = length(max(d, 0.0)) - 0.06;
	float body = 1.0 - smoothstep(-soft, soft, edge);
	vec2 rim = max(d + 0.05, 0.0) * sign(u);
	glaze *= 1.0 + dot(rim, SUN.xy) * 2.6 + dot(r.xy - 0.5, SUN.xy) * 0.22;
	return mix(mix(DEEP, MILK, 0.42) * 0.62, glaze, body);
}

float grainAt(vec2 at) {
	uvec2 v = uvec2(at) * uvec2(1664525u, 22695477u) + uint(SEED) * 2891336453u;
	v.x ^= v.y >> 7u;
	uint h = v.x * 2654435769u + v.y;
	return float((h ^ (h >> 15u)) >> 8u) / 16777215.0 - 0.5;
}

vec4 buoy(vec2 rel, float far, vec3 pass) {
	vec2 way = rel / max(far, 0.001);
	float across = (far - RING.z) / RING.w;
	float soft = 0.8 / (RING.w * RATIO);
	float body = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, abs(across));
	float up = sqrt(max(1.0 - across * across, 0.0));
	vec3 m = normalize(vec3(way * across - vTilt * 1.6, up + 0.02));
	float turn = (atan(rel.y, rel.x) + TURN) * 0.9549297;
	float seam = abs(fract(turn) - 0.5) - 0.25;
	vec3 skin = mix(FLOAT, vec3(0.93, 0.94, 0.95), smoothstep(-1.0, 1.0, seam * far * 1.0472 * RATIO * 1.4));
	vec3 bounce = pass * DEEP * 0.9 + 0.05;
	vec3 look = skin * (max(dot(m, SUN), 0.0) * 1.25 + 0.34 * (0.5 + 0.5 * m.z)) + skin * bounce * (1.0 - m.z) * 1.4;
	look += skin * skin * (1.0 - up) * (1.0 - up) * 0.5;
	vec3 gloss = vec3(2.0 * m.z * m.xy, 2.0 * m.z * m.z - 1.0);
	float hot = max(dot(gloss, SUN), 0.0);
	look += pow(hot, 90.0) * 3.4 + pow(hot, 9.0) * 0.16;
	float dim = (1.0 - m.z) * (1.0 - m.z);
	look += (0.04 + 0.7 * dim * dim) * mix(vec3(0.5, 0.74, 1.0), vec3(1.0), 0.5 + 0.5 * gloss.y) * 0.6;
	return vec4(look * (1.0 - (1.0 - smoothstep(0.0, 0.05, abs(across + 0.62))) * 0.2), body);
}

void main() {
	vec2 p = gl_FragCoord.xy / RATIO - STAGE * 0.5;
	vec2 slope = smoothSlope(p / SPAN + 0.5);
	vec2 q = p + slope * BENDS;

	vec2 at = q / SPAN + 0.5;
	vec2 split = (slope * 5.0 + vec2(0.7, -0.6)) * UNIT / SPAN;
	vec3 sun = vec3(textureLod(uLight, at - split, 0.0).r, textureLod(uLight, at, 0.0).r, textureLod(uLight, at + split, 0.0).r);
	sun = max(1.0 + (sun - 1.0) * GLOW, 0.0);

	vec2 v = p / STAGE;
	vec3 deeper = vThin * dot(v, vec2(-0.18, 0.31));
	vec3 pass = vPass * (1.0 + deeper * (1.0 + deeper * 0.5));
	vec3 color = tiles(q, 0.62 / (TILE * RATIO)) * pass * (0.34 + TINT * sun * 0.92) + DEEP * 0.05;

	float up = inversesqrt(1.0 + dot(slope, slope));
	vec3 back = vec3(-2.0 * up * up * slope, 2.0 * up * up - 1.0);
	float dim = 1.0 - up;
	float fresnel = 0.022 + 0.978 * dim * dim * dim * dim * dim;
	vec3 sky = mix(vec3(0.5, 0.74, 1.0), vec3(1.0), clamp(0.5 + back.y, 0.0, 1.0)) * (1.6 - 5.0 * dot(slope, SUN.xy));
	color += max(sky, 0.0) * fresnel * (0.6 + MIRROR * 2.4);
	vec2 miss = slope - FACET;
	color += TINT * exp(-dot(miss, miss) * GLOSS) * GLOSS * MIRROR * 0.0048;

	vec2 rel = p - RING.xy;
	float far = length(rel);
	if (RING.w > 0.5 && far < RING.z + RING.w + 32.0 * UNIT) {
		color *= 1.0 - 0.42 * exp(-max(abs(far - RING.z) - RING.w, 0.0) / (5.0 * UNIT));
		vec4 raft = buoy(rel, far, pass);
		color = mix(color, raft.rgb, raft.a);
	}

	color *= 1.06 - dot(v, v) * 0.5;
	color = 1.0 - exp(-color * 1.18);
	color = mix(color * 12.92, 1.055 * pow(max(color, 0.0001), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, color));
	float dust = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	if (GRAIN > 0.0) dust += grainAt(gl_FragCoord.xy) * GRAIN * 255.0;
	outColor = vec4(color + dust / 255.0, 1.0);
}`;
