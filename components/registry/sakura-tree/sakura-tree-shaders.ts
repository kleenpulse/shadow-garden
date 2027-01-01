import { ATLAS, ATLAS_CELLS, ATLAS_SIZE, CLOUD, CLOUD_REACH, FILL, GRAIN, NOISE, real } from "./sakura-tree-bakes";
import { PANELS, PANEL_WIDE, SCREEN_HIGH, SCREEN_LONG } from "./sakura-tree-painting";

export const FOLD = (22 * Math.PI) / 180;
export const DICE_SIZE = 32;
const SQUARE = 0.109;
const REACH_OF_CARD = [
	[80, 86, 84, 84, 83, 73],
	[86, 80, 83, 79, 85, 82],
	[87, 79, 81, 75, 80, 78],
	[79, 76, 77, 82, 79, 80],
	[83, 79, 77, 82, 82, 81],
	[81, 84, 80, 78, 79, 82],
	[86, 79, 86, 85, 75, 80],
	[79, 76, 78, 87, 81, 80],
	[49, 47, 51, 53, 93, 49],
	[50, 47, 55, 57, 93, 48],
	[50, 49, 57, 55, 93, 50],
	[50, 58, 46, 45, 94, 55],
	[78, 11, 86, 86, 38, 78],
	[78, 36, 86, 86, 18, 78],
	[78, 35, 86, 86, 19, 78],
	[78, 36, 86, 86, 19, 78],
].flat();
export const CARD_CORNERS = 6;

export const SLOT = {
	view: 0,
	eye: 16,
	lamp: 20,
	flame: 24,
	door: 28,
	metal: 32,
	worn: 36,
	wind: 40,
	breath: 44,
	blossom: 48,
	leaf: 52,
	share: 56,
} as const;
export const ROOM_FLOATS = 60;

const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(std140) uniform Room {
	mat4 uView;
	vec4 uEye;
	vec4 uLamp;
	vec4 uFlame;
	vec4 uDoor;
	vec4 uMetal;
	vec4 uWorn;
	vec4 uWind;
	vec4 uBreath;
	vec4 uBlossom;
	vec4 uLeaf;
	vec4 uShare;
};
const float WIDE = ${real(PANEL_WIDE)};
const float HIGH = ${real(SCREEN_HIGH)};
const float LONG = ${real(SCREEN_LONG)};
const float FOLD_C = ${real(Math.cos(FOLD))};
const float FOLD_S = ${real(Math.sin(FOLD))};
const float DEEP = ${real((PANEL_WIDE * Math.sin(FOLD)) / 2)};
const float MIDDLE = ${real((SCREEN_LONG * Math.cos(FOLD)) / 2)};
const float LAST = ${real(PANELS - 1)};
const float PI = 3.14159265;
const float FRAME = 0.013;
const float SILK = 0.041;
float falls(float low, float high, float x) {
	return 1.0 - smoothstep(low, high, x);
}
float wipe(float x, float pixel) {
	return smoothstep(-pixel, pixel, x);
}
float bell(float x) {
	return exp(-x * x);
}
float fifth(float x) {
	return x * x * x * x * x;
}
vec2 cornerOf(int i) {
	return vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0;
}
vec2 turned(vec2 p, vec2 turn) {
	return vec2(p.x * turn.x - p.y * turn.y, p.x * turn.y + p.y * turn.x);
}
float rimOf(vec2 p) {
	return min(min(p.x, LONG - p.x), min(p.y, HIGH - p.y));
}
float wayOf(float panel) {
	return mod(panel, 2.0) * 2.0 - 1.0;
}
vec3 alongOf(float way) {
	return vec3(FOLD_C, 0.0, -way * FOLD_S);
}
vec3 faceOf(float way) {
	return vec3(way * FOLD_S, 0.0, FOLD_C);
}
vec3 tilted(float way, vec2 slope) {
	return normalize(faceOf(way) + alongOf(way) * slope.x + vec3(0.0, slope.y, 0.0));
}
vec3 hang(vec2 p, float panel) {
	float way = wayOf(panel);
	return vec3(panel * WIDE * FOLD_C - MIDDLE, p.y, way * DEEP) + alongOf(way) * (p.x - panel * WIDE);
}
float hingeOf(float x, float panel) {
	return min(x - panel * WIDE, (panel + 1.0) * WIDE - x);
}
`;

const SWAY = `
vec2 sway(vec2 p, float flex) {
	float t = uWind.x;
	vec2 wave = vec2(sin(t * 1.1 - p.x * 2.1 + p.y * 1.3), sin(t * 1.73 - p.x * 3.7 - p.y * 2.9));
	vec2 from = p - uBreath.xy;
	float near = length(from);
	vec2 push = from / (near + 0.08) * uBreath.z * exp(-near * near * 14.0);
	return flex * (uWind.zw * (0.55 + 0.45 * wave.x) + uWind.y * wave.yx * vec2(0.25, 0.6) + push);
}
`;

const LIGHT = `
float lobe(float nh, float rough) {
	float a = rough * rough;
	float k = nh * nh * (a - 1.0) + 1.0;
	return a / (PI * k * k);
}
vec3 roomSeen(vec3 way) {
	float door = bell((way.x - 0.62) / 0.3) * smoothstep(-0.3, 0.08, way.y) * falls(0.3, 0.8, way.y);
	return uDoor.rgb * (door * uDoor.a + 0.01) + uFlame.rgb * (0.016 + 0.07 * falls(-0.5, 0.1, way.y));
}
vec3 metalLight(vec3 at, vec3 n, float rough) {
	vec3 look = normalize(uEye.xyz - at);
	vec3 toLamp = uLamp.xyz - at;
	float far2 = dot(toLamp, toLamp);
	toLamp *= inversesqrt(far2);
	float nh = max(dot(n, normalize(look + toLamp)), 0.0);
	float nl = max(dot(n, toLamp), 0.0);
	float nv = max(dot(n, look), 0.08);
	float glow = 0.55 * lobe(nh, rough) + 0.45 * lobe(nh, 0.5);
	return uFlame.rgb * (uLamp.w / far2 * glow * nl / (4.0 * mix(nl * nv, 1.0, 0.3))) + roomSeen(reflect(-look, n));
}
vec3 dullLight(vec3 at, vec3 n) {
	vec3 toLamp = uLamp.xyz - at;
	float far2 = dot(toLamp, toLamp);
	float nl = max(dot(n, toLamp) * inversesqrt(far2), 0.0);
	return uFlame.rgb * (uLamp.w / far2 * nl * 0.62 + 0.03) + uDoor.rgb * (0.02 + 0.6 * uDoor.a * max(0.0, n.x * 0.55 + n.z * 0.45));
}
vec3 sheen(vec3 at, vec3 n, float rough) {
	vec3 look = normalize(uEye.xyz - at);
	vec3 toLamp = normalize(uLamp.xyz - at);
	return uFlame.rgb * uLamp.w * lobe(max(dot(n, normalize(look + toLamp)), 0.0), rough);
}
vec3 show(vec3 light) {
	vec3 seen = 1.0 - exp(-light * uEye.w);
	float speck = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
	return pow(seen, vec3(1.0 / 2.2)) + speck / 255.0;
}
`;

const CLOUDED = `
uniform sampler2D uCloud;
float cloudAt(vec2 p) {
	return (texture(uCloud, p / vec2(LONG, HIGH)).r - 0.5) * ${real(CLOUD_REACH)};
}
`;

const PANEL_BOX = `${HEAD}
out vec2 vPaint;
out vec3 vAt;
flat out float vPanel;
void main() {
	vPanel = float(gl_InstanceID);
	vec2 corner = cornerOf(gl_VertexID);
	float outward = corner.x < 0.0 ? -step(vPanel, 0.0) : step(LAST, vPanel);
	vPaint = vec2(vPanel + 0.5 + 0.5 * corner.x, 0.5 + 0.5 * corner.y) * vec2(WIDE, HIGH) + 0.006 * vec2(outward, corner.y);
	vAt = hang(vPaint, vPanel);
	gl_Position = uView * vec4(vAt, 1.0);
}`;

const PANEL_PAINT = `${HEAD}
uniform sampler2D uGrain;
uniform sampler2D uCloud;
uniform sampler2D uDice;
in vec2 vPaint;
in vec3 vAt;
flat in float vPanel;
out vec4 paint;
${LIGHT}
vec3 borderAt(float rim, float pixel, float hinge, vec3 n, vec3 face) {
	vec2 weave = vPaint * 82.0;
	float flower = smoothstep(0.62, 0.8, cos(weave.x) * cos(weave.y)) + smoothstep(0.86, 0.95, sin(weave.x * 0.5) * sin(weave.y * 0.5));
	vec3 silk = mix(vec3(0.022, 0.012, 0.016), vec3(0.3, 0.19, 0.08), 0.55 * flower * falls(0.004, 0.012, pixel)) * dullLight(vAt, n);
	vec3 lacquer = vec3(0.006, 0.0045, 0.004) * dullLight(vAt, face) + 0.045 * metalLight(vAt, normalize(face + vec3(0.0, 0.25, 0.0)), 0.3);
	float gap = falls(0.0, 0.0016 + pixel, abs(rim - SILK)) + falls(0.0, 0.0012 + pixel, abs(rim - FRAME));
	return mix(lacquer, silk, wipe(rim - FRAME, 0.5 * pixel)) * (1.0 - 0.7 * min(gap, 1.0)) * mix(0.35, 1.0, smoothstep(0.0006, 0.003 + pixel, hinge));
}
void main() {
	float way = wayOf(vPanel);
	vec3 face = faceOf(way);
	float pixel = length(dFdy(vPaint)) + 1e-5;
	vec4 cloud = texture(uCloud, vPaint / vec2(LONG, HIGH));
	float inside = (cloud.r - 0.5) * ${real(CLOUD_REACH)};
	float over = wipe(inside, pixel);
	bool isCloud = inside > 0.0;
	vec2 laid = (vPaint + (isCloud ? vec2(0.041, 0.067) : vec2(0.0))) / ${real(SQUARE)};
	vec2 cell = floor(laid);
	vec4 lot = texelFetch(uDice, ivec2(cell + (isCloud ? vec2(11.0, 7.0) : vec2(0.0))) & ${DICE_SIZE - 1}, 0);
	vec2 lap = (laid - cell) * ${real(SQUARE)} - 0.0025 - 0.0035 * lot.zw;
	const float FINE = 3.1;
	vec4 grain = textureGrad(uGrain, vPaint * FINE + lot.xy * 7.0, dFdx(vPaint) * FINE, dFdy(vPaint) * FINE);
	float lapped = 1.0 - wipe(min(lap.x, lap.y), pixel);
	float seam = bell(min(abs(lap.x), abs(lap.y)) / (0.0007 + 0.5 * pixel)) * min(1.0, 0.0016 / pixel);
	float hinge = hingeOf(vPaint.x, vPanel);
	float fold = abs(vPaint.x - (vPanel + 0.5 + 0.5 * way) * WIDE);
	float rubbed = exp(-hinge / 0.005);
	float raised = bell(inside / 0.0045) * min(1.0, 0.0045 / pixel);
	vec2 slope = (grain.rg - 0.5) * 0.3 + (lot.xy - 0.5) * 0.085 - (cloud.gb - 0.5) * 1.7 * raised;
	vec3 n = tilted(way, slope);
	vec3 metal = uMetal.rgb * (0.9 + 0.16 * lot.z) * mix(1.0, 0.86, lapped) * (1.0 - 0.3 * seam);
	float stain = uMetal.a * smoothstep(0.3, 0.95, 0.62 * texture(uGrain, vPaint * 0.9 + 0.13).a + 0.3 * grain.b + 0.24 * (lot.w - 0.5) + 0.2 * seam);
	metal *= mix(mix(vec3(1.0), vec3(0.78, 0.6, 0.42), smoothstep(0.0, 0.45, stain)), vec3(0.2, 0.235, 0.32), smoothstep(0.35, 1.0, stain));
	vec3 light = metalLight(vAt, n, mix(0.34, 0.5, grain.b) - 0.05 * over);
	vec3 toLamp = uLamp.xyz - vAt;
	float far2 = dot(toLamp, toLamp);
	float beyond = max(dot(vec3(-face.x, 0.0, face.z), toLamp) * inversesqrt(far2), 0.0) * uLamp.w / far2;
	light += uFlame.rgb * uMetal.rgb * (0.16 * beyond * exp(-fold / 0.16));
	float worn = smoothstep(0.95, 1.0, grain.b + 0.16 * seam + 0.34 * rubbed + 0.2 * (lot.w - 0.5) - 0.12 * over) * uWorn.a;
	vec3 lit = mix(metal * light, uWorn.rgb * dullLight(vAt, n), worn);
	lit *= mix(0.16, 1.0, smoothstep(0.0006, 0.0022 + pixel, hinge));
	lit *= 1.0 - 0.5 * exp(min(inside, 0.0) / 0.009) * (1.0 - over);
	float rim = rimOf(vPaint);
	if (rim < SILK + 2.0 * pixel) lit = mix(borderAt(rim, pixel, hinge, n, face), lit, wipe(rim - SILK, 0.5 * pixel));
	float cover = wipe(rim, 0.5 * pixel);
	paint = vec4(show(lit) * cover, cover);
}`;

const STEM_BOX = `${HEAD}${SWAY}
layout(location = 0) in vec4 aPlace;
layout(location = 1) in vec4 aBody;
layout(location = 2) in float aAlong;
out vec2 vPaint;
out vec3 vAt;
out vec3 vBody;
flat out float vPanel;
void main() {
	vPanel = aBody.w;
	vPaint = aPlace.xy + aPlace.zw;
	vBody = vec3(aBody.xy, aAlong);
	vAt = hang(vPaint + sway(aPlace.xy, aBody.z), vPanel);
	gl_Position = uView * vec4(vAt, 1.0);
}`;

const STEM_PAINT = `${HEAD}
uniform sampler2D uGrain;
in vec2 vPaint;
in vec3 vAt;
in vec3 vBody;
flat in float vPanel;
out vec4 paint;
${LIGHT}${CLOUDED}${NOISE}
vec2 mossAt(vec2 p, float share) {
	vec2 best = vec2(0.0);
	ivec2 cell = ivec2(floor(p));
	for (int y = -1; y <= 1; y++)
		for (int x = -1; x <= 1; x++) {
			ivec2 c = cell + ivec2(x, y);
			if (die(c, 4) > share * 1.25) continue;
			float far = length(vec2(c) + vec2(die(c, 1), die(c, 2)) - p) / mix(0.2, 0.62, die(c, 3));
			float inside = falls(0.86, 1.0, far);
			best = mix(best, vec2(inside, 0.25 + 0.5 * die(c, 5) + 0.5 * smoothstep(0.55, 0.9, far)), inside);
		}
	return best;
}
void main() {
	vec2 spot = vec2((vAt.x + MIDDLE) / FOLD_C, vAt.y);
	float hinge = hingeOf(spot.x, vPanel);
	if (hinge < 0.0) discard;
	float pixel = length(dFdy(vPaint)) + 1e-5;
	float radius = vBody.y;
	float d = radius - abs(vBody.x) + (texture(uGrain, vPaint * 0.62 + 0.19).b - 0.5) * min(radius * 0.5, 0.012);
	float cloud = cloudAt(spot);
	float cover = wipe(d, 0.75 * pixel) * (1.0 - wipe(cloud, pixel)) * wipe(rimOf(spot) - SILK, 0.5 * pixel);
	if (cover < 0.004) discard;
	gl_FragDepth = clamp(0.9 - d * 3.0, 0.0, 1.0);
	vec4 fine = texture(uGrain, vPaint * 4.3);
	float wet = texture(uGrain, vPaint * vec2(1.7, 1.2) + 0.37).a + 0.14 * (fine.a - 0.5);
	float rim = exp(-max(d, 0.0) / (0.0016 + 0.07 * radius));
	float body = smoothstep(0.012, 0.045, radius);
	vec3 ink = mix(vec3(0.046, 0.028, 0.019), vec3(0.0115, 0.0085, 0.008), min(0.85 * rim + 0.72 * smoothstep(0.34, 0.5, wet) + 0.45 * bell((wet - 0.42) / 0.035), 1.0));
	float round = vBody.x / radius;
	vec2 bark = vec2(vBody.x * 2.6, vBody.z * 11.0 + 1.3 * round * round);
	ink = mix(ink, vec3(0.12, 0.078, 0.052), 0.55 * smoothstep(0.66, 0.8, texture(uGrain, bark).b) * body * (1.0 - rim));
	ink *= 1.0 - 0.5 * body * smoothstep(0.7, 0.84, texture(uGrain, bark * vec2(0.8, 1.7) + 0.43).b);
	float share = smoothstep(0.5, 0.78, texture(uGrain, vPaint * vec2(1.9, 1.4) + 0.71).a) * body * smoothstep(0.004, 0.02, d);
	vec2 moss = share > 0.0 ? mossAt(vPaint / 0.0235, share) : vec2(0.0);
	float green = max(moss.x, 0.55 * smoothstep(0.62, 0.95, share));
	ink = mix(ink, mix(vec3(0.022, 0.085, 0.055), vec3(0.1, 0.235, 0.15), moss.y), green * 0.94);
	vec3 n = tilted(wayOf(vPanel), (fine.rg - 0.5) * 0.35);
	vec3 lit = ink * dullLight(vAt, n) + 0.012 * sheen(vAt, n, 0.5) * (1.0 - green);
	lit *= 1.0 - 0.4 * exp(min(cloud, 0.0) / 0.014);
	lit *= mix(0.3, 1.0, smoothstep(0.0006, 0.0022 + pixel, hinge));
	paint = vec4(show(lit) * cover, cover);
}`;

const DAB_BOX = `${HEAD}${SWAY}
layout(location = 0) in vec4 aSpot;
layout(location = 1) in vec4 aKind;
layout(location = 2) in float aLost;
out vec2 vCard;
out vec3 vAt;
out vec2 vPaint;
flat out vec2 vCell;
flat out vec3 vLot;
flat out vec2 vLost;
flat out vec2 vTurn;
flat out vec2 vCast;
const float REACH[${REACH_OF_CARD.length}] = float[](${REACH_OF_CARD.map((reach) => real(reach / 100)).join(", ")});
float reachOf(int side, float pixel) {
	float turn = (float(side) + 0.5) * PI / 3.0;
	return REACH[int(aKind.x) * 6 + side] + max(0.01 + pixel, dot(vec2(cos(turn), sin(turn)), vCast) + min(4.5 * pixel, 0.4));
}
vec2 cutAt(int i, float pixel) {
	int side = (i & 1) == 0 ? i / 2 : 5 - i / 2;
	float turn = (float(side) + 0.5) * PI / 3.0;
	float reach = reachOf(side, pixel);
	vec2 way = vec2(cos(turn), sin(turn));
	return way * reach + vec2(-way.y, way.x) * (reachOf((side + 1) % 6, pixel) - 0.5 * reach) * 1.1547005;
}
void main() {
	float isLeaf = step(11.5, aKind.x);
	float panel = min(floor(aSpot.x / WIDE), LAST);
	float way = wayOf(panel);
	float grown = smoothstep(0.0, 0.06, mix(uShare.x, uShare.y, isLeaf) * 1.06 - aKind.w);
	float nod = (uWind.y * 2.2 + length(uWind.zw)) * (0.5 + aKind.y) * sin(uWind.x * (1.9 + 1.3 * aKind.z) + 40.0 * aKind.z);
	vTurn = vec2(cos(aSpot.w + nod), sin(aSpot.w + nod));
	vec3 middle = hang(aSpot.xy, panel);
	vec3 toLamp = normalize(uLamp.xyz - middle);
	vec2 away = -vec2(dot(toLamp, alongOf(way)), toLamp.y) / max(dot(toLamp, faceOf(way)), 0.25);
	vCast = turned(away / max(1.0, length(away)) * 0.17, vec2(vTurn.x, -vTurn.y));
	float size = aSpot.z * 0.5 * grown;
	vCard = cutAt(gl_VertexID, uBreath.w * (uView * vec4(middle, 1.0)).w / max(size, 1e-5));
	vPaint = aSpot.xy + sway(aSpot.xy, aKind.y) + turned(vCard * size, vTurn);
	vAt = hang(vPaint, panel);
	vCell = vec2(mod(aKind.x, 4.0), floor(aKind.x / 4.0));
	vLost = vec2(floor(aLost), fract(aLost));
	vLot = vec3(panel, aKind.z, isLeaf);
	gl_Position = grown > 0.0 ? uView * vec4(vAt, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
}`;

const DAB_PAINT = `${HEAD}
uniform sampler2D uShape;
uniform sampler2D uTint;
in vec2 vCard;
in vec3 vAt;
in vec2 vPaint;
flat in vec2 vCell;
flat in vec3 vLot;
flat in vec2 vLost;
flat in vec2 vTurn;
flat in vec2 vCast;
out vec4 paint;
${LIGHT}${CLOUDED}
const float CELL = 0.496 / ${real(ATLAS_CELLS)};
vec2 cellAt(vec2 card) {
	return (vCell + 0.5) / ${real(ATLAS_CELLS)} + clamp(card, -1.0, 1.0) * CELL;
}
void main() {
	if (hingeOf(vPaint.x, vLot.x) < 0.0) discard;
	vec2 dx = dFdx(vCard) * CELL;
	vec2 dy = dFdy(vCard) * CELL;
	vec2 here = cellAt(vCard);
	vec4 shape = textureGrad(uShape, here, dx, dy);
	vec4 tint = textureGrad(uTint, here, dx, dy);
	float cover = shape.a * step(max(abs(vCard.x), abs(vCard.y)), 1.0);
	if (vLost.x > 0.5) cover *= mix(vLost.y, 1.0, step(0.5, abs(texelFetch(uTint, ivec2(here * ${real(ATLAS_SIZE)}), 0).b * 6.0 - vLost.x)));
	vec2 edge = 1.0 - smoothstep(vec2(1.04), vec2(1.24), abs(vCard));
	float shadow = 0.5 * textureGrad(uShape, cellAt(vCard - vCast), dx * 3.0, dy * 3.0).a * edge.x * edge.y * (1.0 - cover);
	if (cover + shadow < 0.002) discard;
	float way = wayOf(vLot.x);
	vec3 n = tilted(way, turned((shape.rg - 0.5) * 4.0, vTurn));
	float isLeaf = vLot.z;
	vec3 shell = uBlossom.rgb * mix(vec3(1.0), vec3(0.93, 0.42, 0.47), min(tint.r * (0.55 + 0.5 * vLot.y), 1.0));
	shell = mix(shell, vec3(0.3, 0.07, 0.05), step(0.9, tint.b));
	vec3 green = mix(uLeaf.rgb * (0.75 + 0.5 * vLot.y), vec3(0.32, 0.1, 0.045), max(smoothstep(0.52, 0.72, vLot.y), tint.r * 0.35));
	float gilt = tint.g * 0.82;
	vec3 lit = mix(shell, green, isLeaf) * dullLight(vAt, n) * shape.b;
	lit = mix(lit, mix(uMetal.rgb, vec3(0.9, 0.62, 0.2), 0.3) * metalLight(vAt, n, 0.4), gilt) + 0.02 * sheen(vAt, n, 0.45) * (1.0 - gilt);
	float pixel = length(dFdy(vPaint)) + 1e-5;
	float open = (1.0 - wipe(cloudAt(vPaint), pixel)) * wipe(rimOf(vPaint) - SILK, 0.5 * pixel);
	paint = vec4(show(lit) * cover, cover + shadow) * open;
}`;

const SHADE_BOX = `${HEAD}
layout(location = 0) in vec4 aShade;
out vec2 vCard;
flat out float vDark;
void main() {
	vCard = cornerOf(gl_VertexID);
	vDark = aShade.w;
	gl_Position = uView * vec4(hang(aShade.xy + vCard * aShade.z, clamp(floor(aShade.x / WIDE), 0.0, LAST)), 1.0);
}`;

const SHADE_PAINT = `${HEAD}
in vec2 vCard;
flat in float vDark;
out vec4 paint;
void main() {
	float near = max(1.0 - dot(vCard, vCard), 0.0);
	paint = vec4(0.0, 0.0, 0.0, vDark * near * near);
}`;

const PETAL_BOX = `${HEAD}
layout(location = 0) in vec4 aPlace;
layout(location = 1) in vec4 aPose;
out vec2 vCard;
out vec3 vAt;
flat out vec3 vLong;
flat out vec3 vWide;
flat out vec2 vSoft;
void main() {
	bool isLying = aPose.w > 0.0;
	float loose = isLying ? 0.0 : aPose.z;
	float tip = sin(aPose.x) * 0.95 * loose;
	float roll = (0.5 + 0.6 * cos(aPose.x * 0.7)) * loose;
	vec2 turn = vec2(cos(aPose.y), sin(aPose.y));
	vec3 airLong = vec3(turn.x * cos(tip), sin(tip), turn.y * cos(tip));
	vec3 airWide = vec3(-turn.y * cos(roll), sin(roll), turn.x * cos(roll));
	vLong = isLying ? airLong : normalize(mix(vec3(turn, 0.0), airLong, loose));
	vec3 wide = isLying ? airWide : mix(vec3(-turn.y, turn.x, 0.0), airWide, loose);
	vWide = normalize(wide - vLong * dot(wide, vLong));
	float blur = isLying ? 0.0 : abs(aPlace.z) * 0.011;
	vSoft = vec2(clamp(blur / (aPlace.w * 0.5), 0.02, 1.4), isLying ? aPose.w : smoothstep(0.35, 0.8, distance(uEye.xyz, aPlace.xyz)));
	vCard = cornerOf(gl_VertexID) * (1.06 + vSoft.x);
	vAt = aPlace.xyz + (vLong * vCard.x + vWide * vCard.y) * aPlace.w * 0.5;
	gl_Position = uView * vec4(vAt, 1.0);
}`;

const PETAL_PAINT = `${HEAD}
in vec2 vCard;
in vec3 vAt;
flat in vec3 vLong;
flat in vec3 vWide;
flat in vec2 vSoft;
out vec4 paint;
${LIGHT}
void main() {
	float u = (vCard.x + 1.0) * 0.5;
	float v = vCard.y * 0.5;
	float along = clamp(u, 0.0, 1.0);
	float reach = 0.4 * pow(along, 0.55) * sqrt(max(0.0, 1.0 - pow(along, 4.5)));
	float end = 1.0 - 0.13 * exp(-v * v / 0.006) - u;
	float soft = max(fwidth(vCard.y) * 0.5, vSoft.x * 0.3);
	float cover = wipe(min(reach - abs(v), min(end * 0.8, u)), soft) * vSoft.y / (1.0 + vSoft.x * 0.9);
	if (cover < 0.004) discard;
	vec3 n = normalize(cross(vLong, vWide) + vWide * v * 1.3 - vLong * (u - 0.45) * 0.7);
	vec3 toLamp = uLamp.xyz - vAt;
	float far2 = dot(toLamp, toLamp);
	float nl = dot(n, toLamp) * inversesqrt(far2) * sign(dot(n, uEye.xyz - vAt));
	float glow = uLamp.w / max(far2, 0.06) * (0.62 * max(nl, 0.0) + 0.4 * max(-nl, 0.0) + 0.05) + 0.03;
	vec3 shell = uBlossom.rgb * mix(vec3(1.0), vec3(0.95, 0.5, 0.54), 0.75 * exp(-max(u, 0.0) * 4.0) + 0.1);
	paint = vec4(show(shell * (uFlame.rgb * glow + uDoor.rgb * (0.02 + 0.35 * uDoor.a))) * cover, cover);
}`;

const ROOM_BOX = `${HEAD}
uniform vec4 uHole;
void main() {
	vec4 box = vec4(-1.0, uHole.y, uHole.x, uHole.w);
	if (gl_InstanceID == 1) box = vec4(uHole.z, uHole.y, 1.0, uHole.w);
	if (gl_InstanceID == 2) box = vec4(-1.0, -1.0, 1.0, uHole.y);
	if (gl_InstanceID == 3) box = vec4(-1.0, uHole.w, 1.0, 1.0);
	gl_Position = vec4(mix(box.xy, box.zw, cornerOf(gl_VertexID) * 0.5 + 0.5), 0.0, 1.0);
}`;

const ROOM_PAINT = `${HEAD}
uniform vec4 uLens;
uniform mat3 uTurn;
uniform sampler2D uGrain;
out vec4 paint;
${LIGHT}
vec3 mirrored(vec3 way, vec3 at, float folds, float foot, float beside, vec2 waves) {
	vec3 up = reflect(way, normalize(vec3(waves.x * 0.02, 1.0, waves.y * 0.03)));
	float meet = (foot - at.z) / up.z;
	float high = at.y + up.y * meet;
	if (meet < 0.0 || high > HIGH) return vec3(0.0);
	float apart = 0.06 + 0.5 * meet;
	vec3 gold = vec3(0.0);
	for (int i = -1; i <= 1; i++) {
		float fold = clamp(folds + float(i) * apart, 0.0, LAST + 0.999);
		vec3 spot = vec3(fold * WIDE * FOLD_C - MIDDLE, high, 0.0);
		gold += mix(metalLight(spot, faceOf(-1.0), 0.6), metalLight(spot, faceOf(1.0), 0.6), smoothstep(-apart, apart, sin((fold - 1.0) * PI) * 0.33));
	}
	float shine = 0.018 + 0.3 * fifth(1.0 - max(-way.y, 0.0));
	return uMetal.rgb * gold / 3.0 * shine * falls(HIGH - 0.7, HIGH, high) * bell(beside / (0.06 + 0.45 * apart));
}
void main() {
	vec3 way = normalize(uTurn * vec3((gl_FragCoord.xy * uLens.xy - 1.0) * uLens.zw, -1.0));
	float down = way.y < -1e-4 ? -uEye.y / way.y : 1e3;
	float back = (-1.1 - uEye.z) / way.z;
	vec3 lit = uDoor.rgb * uDoor.a * uDoor.a * (down < back ? 0.012 : 0.03) + uFlame.rgb * 0.0011;
	if (down < back) {
		vec3 at = uEye.xyz + way * down;
		float folds = clamp((at.x + MIDDLE) / (WIDE * FOLD_C), 0.0, LAST + 0.999);
		float panel = floor(folds);
		float foot = wayOf(panel) * DEEP * (1.0 - 2.0 * (folds - panel));
		float before = at.z - foot;
		float beside = max(abs(at.x) - MIDDLE, 0.0);
		vec3 toLamp = uLamp.xyz - at;
		float far2 = dot(toLamp, toLamp);
		float board = at.x / 0.19 + 0.31;
		float joint = min(fract(board), 1.0 - fract(board));
		vec4 wood = texture(uGrain, vec2(at.x * 2.4 + floor(board) * 0.37, at.z * 0.22));
		float open = max(smoothstep(-0.004, 0.02, before), smoothstep(0.0, 0.3, beside)) * (1.0 - 0.75 * exp(-max(before, 0.0) / 0.05));
		vec3 stuff = vec3(0.052, 0.027, 0.0155) * (0.6 + 0.8 * wood.a) * smoothstep(0.0, 0.012, joint);
		lit += stuff * uFlame.rgb * (uLamp.w / far2 * toLamp.y * inversesqrt(far2)) * open;
		lit += mirrored(way, at, folds, foot, beside, wood.rg - 0.5);
	}
	paint = vec4(show(lit), 1.0);
}`;

const LANTERN_BOX = `${HEAD}
out vec2 vSpot;
void main() {
	vSpot = cornerOf(gl_VertexID) * 0.62 + vec2(0.0, 0.12);
	gl_Position = uView * vec4(uLamp.x + vSpot.x, vSpot.y, uLamp.z, 1.0);
}`;

const LANTERN_PAINT = `${HEAD}
in vec2 vSpot;
out vec4 paint;
${LIGHT}
void main() {
	float isMirrored = step(vSpot.y, 0.0);
	float blur = length(dFdy(vSpot)) + 1e-5 + isMirrored * 0.02;
	vec2 p = abs(vSpot);
	float reach = 0.066 + 0.008 * smoothstep(0.03, 0.25, p.y);
	float side = p.x / reach;
	float flame = bell((p.y - 0.115) / 0.078) * bell(p.x / 0.047);
	vec3 paper = vec3(1.0, 0.8, 0.58) * (0.26 + 1.75 * flame) * (0.4 + 0.6 * sqrt(max(0.0, 1.0 - side * side)));
	paper *= 1.0 - 0.5 * falls(0.0, 0.0022 + blur, abs(side - 0.44) * reach);
	float rings = falls(0.005, 0.007 + blur, min(abs(p.y - 0.25), abs(p.y - 0.04))) * (1.0 - wipe(p.x - reach - 0.004, blur));
	float posts = falls(0.002, 0.0032 + blur, abs(p.x - reach + 0.002)) * (1.0 - wipe(p.y - 0.262, blur));
	float wood = max(rings, posts);
	float body = 1.0 - wipe(max(p.x - reach, abs(p.y - 0.145) - 0.11), blur);
	float cover = max(body, wood) * mix(1.0, 0.14 * falls(0.0, 0.34, p.y), isMirrored);
	vec2 from = vSpot - vec2(0.0, 0.13);
	float halo = 0.12 * exp(-dot(from, from) / 0.045) * falls(0.3, 0.6, length(from));
	paint = vec4(show(mix(uFlame.rgb * paper, vec3(0.012, 0.007, 0.005), wood) * uFlame.a) * cover + uFlame.rgb * uFlame.a * halo * (1.0 - cover), cover);
}`;

const RAIN_BOX = `${HEAD}${NOISE}
out vec2 vCard;
flat out float vThin;
void main() {
	float fall = die(ivec2(gl_InstanceID, 0), 1) + uWind.x * (0.62 + 0.3 * die(ivec2(gl_InstanceID, 0), 2));
	ivec2 drop = ivec2(gl_InstanceID, int(floor(fall)));
	float stretch = 0.32 + 0.3 * die(drop, 3);
	vCard = cornerOf(gl_VertexID) * 0.5 + 0.5;
	vThin = (0.35 + 0.65 * die(drop, 4)) * uShare.w;
	float high = 2.5 - 3.1 * fract(fall) + vCard.y * stretch;
	gl_Position = uView * vec4((die(drop, 5) - 0.5) * 4.6 + uWind.z * 6.0 * vCard.y * stretch, high, 0.2 + 0.9 * die(drop, 6), 1.0);
	gl_Position.x += (vCard.x * 2.0 - 1.0) * uShare.z * gl_Position.w;
}`;

const RAIN_PAINT = `${HEAD}
in vec2 vCard;
flat in float vThin;
out vec4 paint;
void main() {
	float cover = 0.34 * vThin * sin(vCard.x * PI) * smoothstep(0.0, 0.25, vCard.y) * falls(0.6, 1.0, vCard.y);
	paint = vec4(vec3(0.82, 0.86, 0.92) * cover, cover);
}`;

export const SHADERS = {
	atlas: [FILL, ATLAS],
	grain: [FILL, GRAIN],
	panel: [PANEL_BOX, PANEL_PAINT],
	stem: [STEM_BOX, STEM_PAINT],
	room: [ROOM_BOX, ROOM_PAINT],
	dab: [DAB_BOX, DAB_PAINT],
	cloud: [FILL, CLOUD],
	lantern: [LANTERN_BOX, LANTERN_PAINT],
	petal: [PETAL_BOX, PETAL_PAINT],
	shade: [SHADE_BOX, SHADE_PAINT],
	rain: [RAIN_BOX, RAIN_PAINT],
} as const;
export type ProgramName = keyof typeof SHADERS;
