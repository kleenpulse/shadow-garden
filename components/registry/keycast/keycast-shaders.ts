export const CAP_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aBox;
layout(location = 1) in vec4 aCap;
layout(location = 2) in vec4 aSign;
layout(location = 3) in vec4 aTint;
uniform vec2 uStage;
uniform float uUnit;
out vec2 vAt;
flat out vec4 vCap;
flat out vec4 vSign;
flat out vec4 vTint;
flat out float vScale;
void main() {
	vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2.0 - 1.0;
	vec2 at = aBox.xy + corner * aBox.zw;
	vAt = corner * aBox.zw / (uUnit * aCap.w);
	vAt.y = -vAt.y;
	vCap = aCap;
	vSign = aSign;
	vTint = aTint;
	vScale = uUnit * aCap.w;
	gl_Position = vec4(at / uStage * 2.0 - 1.0, 0.0, 1.0);
	gl_Position.y = -gl_Position.y;
}`;

export const CAP = `#version 300 es
precision highp float;
precision highp int;
in vec2 vAt;
flat in vec4 vCap;
flat in vec4 vSign;
flat in vec4 vTint;
flat in float vScale;
uniform sampler2D uSigns;
uniform float uRatio;
uniform vec3 uLed;
out vec4 outColor;

const float HIGH = 0.5;
const float TRAVEL = 0.27;
const float LIFT = 1.8;
const vec3 EYE = vec3(0.0, -0.545, 0.8384);
const vec3 UP = vec3(0.0, 0.8384, 0.545);
const vec3 SUN = vec3(-0.41, 0.5, 0.763);

float smax(float a, float b, float k) {
	float h = max(k - abs(a - b), 0.0) / k;
	return max(a, b) + h * h * k * 0.25;
}
float slab(vec2 p, vec2 size, float r) {
	vec2 q = abs(p) - size + r;
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
float cap(vec3 p) {
	float k = clamp(p.z / HIGH, 0.0, 1.0);
	float lean = k * (1.6 - 0.6 * k);
	vec2 size = vec2(vCap.x * 0.5, 0.5) - mix(0.035, 0.155, lean);
	float side = slab(p.xy - vec2(0.0, 0.035 * lean), size, mix(0.075, 0.12, k)) * 0.94;
	float x = p.x / (vCap.x * 0.5 - 0.15);
	float dish = vCap.x > 2.6 ? -0.022 * (1.0 - 4.0 * p.y * p.y) : 0.052 * (1.0 - min(x * x, 1.4));
	return smax(side, p.z - HIGH + dish, 0.05);
}

float grain(vec2 p) {
	uvec2 v = uvec2(ivec2(floor(p)) + 4096) * uvec2(1664525u, 22695477u);
	uint h = (v.x ^ v.y) * 2891336453u;
	return float((h ^ (h >> 15u)) >> 8u) / 16777215.0 - 0.5;
}

void main() {
	float press = vCap.y;
	float rise = vTint.a;
	float down = press * TRAVEL - rise * LIFT;
	vec3 from = vec3(vAt.x, 0.0, 0.0) + UP * vAt.y;
	float toFloor = from.z / EYE.z;
	vec3 floorAt = from - EYE * toFloor;
	float start = toFloor - (HIGH + 0.03 - down) / EYE.z;
	vec3 way = -EYE;

	float t = start;
	float near = 1e3;
	float best = start;
	bool isHit = false;
	for (int i = 0; i < 40; i++) {
		float d = cap(from + way * t + vec3(0.0, 0.0, down));
		if (d < near) { near = d; best = t; }
		if (d < 0.0012) { isHit = true; break; }
		if (t >= toFloor) break;
		t = min(t + max(d * 0.96, 0.002), toFloor);
	}
	t = best;

	float open = clamp(1.0 - rise * 1.9, 0.0, 1.0);
	vec2 reach = vec2(vCap.x * 0.5, 0.5);
	float well = slab(floorAt.xy, max((reach - 0.004) * open, 0.09), 0.09) + 0.2 * step(open, 0.001);
	float px = 1.0 / (vScale * uRatio);
	float inWell = 1.0 - smoothstep(-px, px, well);
	float skirt = slab(floorAt.xy, reach - 0.035 - 0.12 * press * 0.5, 0.075);
	float shade = exp(-max(skirt, 0.0) * 26.0) * open;
	float led = open;
	vec3 pit = vec3(0.006, 0.006, 0.008) + uLed * led * (0.12 + 1.5 * shade) * (0.35 + 0.65 * press);
	float fallen = 1.0 - smoothstep(-0.05 - rise * 0.5, 0.2 - 0.12 * press + rise * 0.5, slab(floorAt.xy - vec2(0.09, -0.11) * (1.0 - 0.7 * press + rise * 4.0), reach - 0.06, 0.12));
	fallen *= 1.0 - rise * 0.9;
	float spill = exp(-max(well, 0.0) * 5.5) * led * (0.18 + 0.5 * press);
	vec4 ground = vec4(uLed * spill * 0.5, fallen * 0.5);
	ground.rgb = mix(ground.rgb, pit, inWell);
	ground.a = mix(ground.a, 1.0, inWell);

	vec4 result = ground;
	if (isHit || near < px * 1.2) {
		vec3 p = from + way * t + vec3(0.0, 0.0, down);
		vec2 e = vec2(0.004, -0.004);
		vec3 n = normalize(e.xyy * cap(p + e.xyy) + e.yyx * cap(p + e.yyx) + e.yxy * cap(p + e.yxy) + e.xxx * cap(p + e.xxx));
		float flatness = smoothstep(0.86, 0.97, n.z);
		vec2 spot = (p.xy - vec2(0.0, 0.035)) / vec2(vCap.x - 0.31, 0.69) + 0.5;
		spot.y = 1.0 - spot.y;
		vec4 sign = textureLod(uSigns, mix(vSign.xy, vSign.zw, clamp(spot, 0.0, 1.0)), 0.0);
		float ink = sign.a * flatness * step(0.0, spot.x) * step(spot.x, 1.0) * step(0.0, spot.y) * step(spot.y, 1.0);
		vec3 skin = vTint.rgb;
		float glow = dot(skin, vec3(0.3, 0.6, 0.1));
		vec3 letter = glow > 0.32 ? skin * 0.09 : mix(vec3(0.86, 0.87, 0.9), uLed + 0.25, led * press * 0.7);
		skin = mix(skin, letter, ink);
		skin *= 1.0 + grain((p.xy + p.z) * vScale * 1.3) * 0.12 * (1.0 - ink);

		float day = max(dot(n, SUN), 0.0);
		float height = p.z - down;
		float air = 0.35 + 0.65 * smoothstep(-0.02, 0.34, height);
		vec3 sky = mix(vec3(0.2, 0.2, 0.24), vec3(0.75, 0.8, 0.95), 0.5 + 0.5 * n.z);
		vec3 look = skin * (day * 1.5 * mix(0.55, 1.0, air) + sky * 0.42 * air);
		vec3 back = reflect(way, n);
		float box = smoothstep(0.3, 0.62, back.y) * (1.0 - smoothstep(0.86, 1.0, back.y)) * smoothstep(-0.85, -0.35, back.x) * (1.0 - smoothstep(0.35, 0.85, back.x));
		float fresnel = 0.045 + 0.55 * pow(1.0 - clamp(dot(n, EYE), 0.0, 1.0), 4.0);
		look += box * fresnel * 1.3 * air * (1.0 - 0.72 * smoothstep(0.1, 0.75, n.x));
		look += pow(max(dot(back, SUN), 0.0), 26.0) * 0.16;
		look += uLed * led * (1.0 - n.z) * exp(-max(height, 0.0) * 9.0) * (0.25 + 0.75 * press);
		look += uLed * led * ink * press * 0.9 * (1.0 - step(0.32, glow));
		float cover = isHit ? 1.0 : 1.0 - smoothstep(0.0, px * 1.2, near);
		result = mix(ground, vec4(look, 1.0), cover);
	}
	vec3 c = result.rgb;
	c = 1.0 - exp(-c * 1.35);
	c = mix(c * 12.92, 1.055 * pow(max(c, 0.0001), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
	outColor = vec4(c * mix(1.0, result.a, 1.0 - inWell), result.a) * vCap.z;
}`;

export const PLATE = `#version 300 es
precision highp float;
in vec2 vAt;
flat in vec4 vCap;
flat in vec4 vSign;
flat in vec4 vTint;
flat in float vScale;
uniform float uRatio;
uniform vec3 uLed;
out vec4 outColor;

float slab(vec2 p, vec2 size, float r) {
	vec2 q = abs(p) - size + r;
	return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}

void main() {
	vec2 size = vec2(vCap.x * 0.5, 0.42) + vec2(0.17, 0.15);
	float px = 1.0 / (vScale * uRatio);
	vec2 at = vAt;
	float top = slab(at, size, 0.2);
	float base = min(top, slab(at + vec2(0.0, 0.11), size, 0.2));
	float body = 1.0 - smoothstep(-px, px, base);
	float face = 1.0 - smoothstep(-px, px, top);
	vec3 metal = vTint.rgb;
	float rim = smoothstep(-0.055, -0.01, top);
	float light = 0.62 + 0.38 * smoothstep(-size.y, size.y, at.y);
	vec3 look = metal * light * (1.0 - 0.35 * rim);
	vec2 q = abs(at) - size + 0.2;
	vec2 edge = sign(at) * (min(q.x, q.y) > 0.0 ? normalize(q) : q.x > q.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
	look += rim * face * smoothstep(-0.1, 0.7, dot(edge, vec2(-0.55, 0.83))) * mix(0.4, 0.14, smoothstep(-size.x, size.x, at.x));
	look += smoothstep(-0.034, -0.012, top) * face * smoothstep(0.2, 1.0, -edge.y) * 0.16;
	vec3 lip = metal * mix(0.2, 0.42, smoothstep(-0.12, 0.0, -top)) ;
	look = mix(lip, look, face);
	float soft = max(1.0 - max(slab(at + vec2(-0.03, 0.2), size - 0.04, 0.24), 0.0) / 0.43, 0.0);
	float shadow = soft * soft * soft * 0.5 * smoothstep(0.0, 18.0 * uRatio, gl_FragCoord.y);
	vec3 c = 1.0 - exp(-look * 1.35);
	c = mix(c * 12.92, 1.055 * pow(max(c, 0.0001), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
	outColor = mix(vec4(0.0, 0.0, 0.0, shadow), vec4(c, 1.0), body) * vCap.z;
}`;
