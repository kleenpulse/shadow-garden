export const CLOTH = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
layout(location = 0) in vec2 aSpot;
const vec3 LAMP = vec3(-.5735, -.5735, .585);
uniform sampler2D uSkin;
uniform sampler2D uMood;
uniform ivec2 uGrid;
uniform vec2 uCell;
uniform vec3 uEye;
uniform mat4 uView;
uniform float uFringe;
out vec3 vAt;
out vec3 vEye;
out vec3 vHalf;
out vec3 vAcross;
out vec3 vDown;
out vec4 vMood;
out vec2 vCloth;
out vec2 vLocal;
flat out vec4 vCut;

vec4 skin(ivec2 at) {
	return texelFetch(uSkin, at, 0);
}

bool has(vec4 node, int bit) {
	return (int(node.w) & bit) != 0;
}

mat3 rowAt(ivec2 at) {
	vec4 here = skin(at);
	vec4 before = skin(ivec2(max(at.x - 1, 0), at.y));
	bool isLeft = at.x > 0 && has(before, 1);
	bool isRight = at.x < uGrid.x - 1 && has(here, 1);
	vec3 right = skin(ivec2(min(at.x + 1, uGrid.x - 1), at.y)).xyz;
	vec3 aside = vec3(uCell.x, 0., 0.);
	vec3 l = isLeft ? before.xyz : isRight ? 2. * here.xyz - right : here.xyz - aside;
	vec3 r = isRight ? right : isLeft ? 2. * here.xyz - before.xyz : here.xyz + aside;
	return mat3(l, here.xyz, r);
}

vec4 moodAt(ivec2 at) {
	return texelFetch(uMood, clamp(at, ivec2(0), uGrid - 1), 0);
}

vec3 weights(float t) {
	return vec3(.5 * (.5 - t) * (.5 - t), .75 - t * t, .5 * (.5 + t) * (.5 + t));
}

vec3 slopes(float t) {
	return vec3(t - .5, -2. * t, t + .5);
}

void main() {
	ivec2 home = ivec2(gl_InstanceID % uGrid.x, gl_InstanceID / uGrid.x);
	ivec2 last = uGrid - 1;
	vec4 here = skin(home);
	bool isLeft = home.x > 0 && has(skin(home - ivec2(min(home.x, 1), 0)), 1);
	bool isRight = home.x < last.x && has(here, 1);
	bool isUp = home.y > 0 && has(skin(home - ivec2(0, min(home.y, 1))), 2);
	bool isDown = home.y < last.y && has(here, 2);
	vCut = vec4(home.x > 0 && !isLeft, home.x < last.x && !isRight, home.y > 0 && !isUp, home.y < last.y && !isDown);

	mat3 b = rowAt(home);
	mat3 a = isUp ? rowAt(home - ivec2(0, 1)) : b;
	mat3 c = isDown ? rowAt(home + ivec2(0, 1)) : b;
	if (!isUp && !isDown) {
		vec3 step = vec3(0., uCell.y, 0.);
		a = b - mat3(step, step, step);
		c = b + mat3(step, step, step);
	} else if (!isUp) a = 2. * b - c;
	else if (!isDown) c = 2. * b - a;

	vec2 t = aSpot;
	if (home.x == 0) t.x = max(t.x, 0.);
	if (home.x == last.x) t.x = min(t.x, 0.);
	if (home.y == 0) t.y = max(t.y, 0.);
	if (home.y == last.y) t.y = min(t.y, 0.);
	if (t.x < 0. && vCut.x > .5) t.x *= 1.8;
	if (t.x > 0. && vCut.y > .5) t.x *= 1.8;
	if (t.y < 0. && vCut.z > .5) t.y *= 1.8;
	if (t.y > 0. && vCut.w > .5) t.y *= 1.8;

	vec2 s = clamp(t, -.5, .5);
	vec3 wx = weights(s.x);
	vec3 wy = weights(s.y);
	vec3 dx = slopes(s.x);
	vec3 dy = slopes(s.y);
	vec3 p = a * wx * wy.x + b * wx * wy.y + c * wx * wy.z;
	vAcross = a * dx * wy.x + b * dx * wy.y + c * dx * wy.z;
	vDown = a * wx * dy.x + b * wx * dy.y + c * wx * dy.z;
	p += vAcross * (t.x - s.x) + vDown * (t.y - s.y);

	vMood = vec4(0.);
	for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) vMood += moodAt(home + ivec2(i - 1, j - 1)) * wx[i] * wy[j];
	vAcross /= uCell.x;
	vDown /= uCell.y;
	vAt = p;
	vEye = normalize(uEye - p);
	vHalf = normalize(LAMP + vEye);
	vCloth = vec2(home) + t;
	vLocal = t;
	gl_Position = uFringe > .5 && uFringe < 1.5 && dot(vCut, vCut) < .5 ? vec4(2., 2., 2., 1.) : uView * vec4(p, 1.);
}`;

export const SHADOW = `#version 300 es
precision mediump float;
void main() {
}`;

const LIGHT = `
const vec3 LAMP = vec3(-.5735, -.5735, .585);
const vec3 SUN = vec3(2.5, 2.4, 2.24);

vec3 coded(vec3 c) {
	c = max(c, 0.);
	c = c / (1. + max(max(c.r, c.g), c.b) * .16);
	return sqrt(c);
}`;

export const SILK = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2DShadow;
in vec3 vAt;
in vec3 vEye;
in vec3 vHalf;
in vec3 vAcross;
in vec3 vDown;
in vec4 vMood;
in vec2 vCloth;
in vec2 vLocal;
flat in vec4 vCut;
uniform vec2 uThreads;
uniform vec2 uGrip;
uniform float uUnit;
uniform vec3 uWarp;
uniform vec3 uWeft;
uniform vec3 uHot;
uniform vec4 uLook;
uniform vec4 uSize;
uniform mat4 uCast;
uniform float uFringe;
uniform sampler2DShadow uShade;
out vec4 paint;
${LIGHT}

const float BUMP = .3;
const vec2 DISC[5] = vec2[5](vec2(.32, 0.), vec2(-.42, .37), vec2(.06, -.77), vec2(.52, .74), vec2(-.96, -.17));

float hash(vec2 p) {
	vec3 q = fract(vec3(p.xyx) * .1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

float lit(vec3 n) {
	vec3 at = (uCast * vec4(vAt + n * 5., 1.)).xyz * .5 + .5;
	if (any(greaterThan(abs(at - .5), vec3(.5)))) return 1.;
	float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
	vec2 way = vec2(cos(turn), sin(turn)) * uLook.w;
	float sum = 0.;
	for (int i = 0; i < 5; i++) sum += texture(uShade, vec3(at.xy + vec2(DISC[i].x * way.x - DISC[i].y * way.y, DISC[i].x * way.y + DISC[i].y * way.x), at.z - .0035));
	return sum * .2;
}

float strand(float off, float wide, float blur) {
	return 1. - smoothstep(wide * .5 - blur, wide * .5 + blur, abs(off));
}

float tip(float at, float limit, float blur) {
	return 1. - smoothstep(limit - blur, limit + blur, at);
}

vec2 kept(vec2 id, vec2 soft) {
	vec2 home = floor(vCloth - vLocal + .5) * 7.;
	vec2 lose = vec2(hash(vec2(id.x, home.y + 3.)), hash(vec2(id.y, home.x + 5.)));
	vec2 tail = .16 + .7 * lose * lose;
	vec2 slip = .2 + .16 * vec2(hash(id + 31.), hash(id + 57.));
	vec2 on = vec2(1.);
	if (vCut.z > .5) on *= vec2(tip(-vLocal.y, tail.x, soft.y), tip(-vLocal.y, slip.y, soft.y));
	if (vCut.w > .5) on *= vec2(tip(vLocal.y, tail.x, soft.y), tip(vLocal.y, slip.y, soft.y));
	if (vCut.x > .5) on *= vec2(tip(-vLocal.x, slip.x, soft.x), tip(-vLocal.x, tail.y, soft.x));
	if (vCut.y > .5) on *= vec2(tip(vLocal.x, slip.x, soft.x), tip(vLocal.x, tail.y, soft.x));
	return on;
}

void main() {
	vec2 cell = vCloth * uThreads + .5;
	vec2 blur = clamp(fwidth(cell), 1e-4, 4.);
	if (dot(vCut, vCut) > .5) cell += smoothstep(.2, .6, abs(vLocal.yx)) * sin(vLocal.yx * 13. + cell * 1.9) * .7 * step(.5, vec2(vCut.z + vCut.w, vCut.x + vCut.y));
	vec2 id = floor(cell);
	vec2 f = cell - id - .5;
	vec2 fine = 1. - smoothstep(vec2(.36, .26), vec2(.8, .52), vec2(max(blur.x, blur.y)));

	float state = mod(id.x + id.y, 4.);
	bool isWarp = state < 2.;
	float alpha = 1.;
	float wide = 1.;
	float only = 0.;
	if (uGrip.y > 0. || dot(vCut, vCut) > .5) {
		vec2 on = dot(vCut, vCut) > .5 ? kept(id, blur / uThreads) : vec2(1.);
		wide = mix(.6, 1.04, on.x * on.y) * uGrip.x + uGrip.y;
		vec2 seen = vec2(strand(f.x, wide, blur.x * .7), strand(f.y, wide, blur.y * .7)) * on;
		alpha = max(seen.x, seen.y);
		if (alpha < .02 || (alpha < .99) != (uFringe > .5)) discard;
		if (abs(seen.x - seen.y) > .5) {
			only = seen.x > seen.y ? 1. : -1.;
			isWarp = only > 0.;
		}
	}
	float own = isWarp ? 1. : 0.;
	vec2 next = step(mod(state + sign(f), 4.), vec2(1.5));
	vec2 share = clamp((abs(f) - .5) / blur + .5, 0., .5) * (1. - abs(only));
	float tone = mix(.5, clamp(own + dot(next - own, share), 0., 1.), fine.x * uLook.y);
	float side = (isWarp ? f.x : f.y) / wide * 2.;
	float run = (state + (isWarp ? f.y : f.x - 2.)) * .5 - .25;
	vec2 knit = (isWarp ? vec2(side, run) : vec2(run, side)) * fine.y * BUMP;

	vec3 n = normalize(cross(vAcross, vDown));
	float turned = dot(n, vEye) < 0. ? -1. : 1.;
	n *= turned;
	float shade = lit(n);
	float hollow = clamp(vMood.z * turned * 1.1, -.5, .9);
	float open = 1. - .62 * max(hollow, 0.) + .16 * max(-hollow, 0.);

	vec3 warp = uWarp;
	vec3 weft = uWeft;
	if (turned < 0.) {
		warp = mix(uWarp, uWeft, .55) * .8;
		weft = mix(uWeft, uWarp, .2) * .8;
	}
	vec2 heat = clamp(vMood.xy, 0., 1.) * uLook.x;
	vec2 burn = smoothstep(.02, .85, heat);
	warp = mix(warp, uHot, burn.x);
	weft = mix(weft, uHot, burn.y);

	float lump = 1. + fine.x * .16 * (hash(isWarp ? vec2(id.x, 11.) : vec2(id.y, 17.)) - .5);
	vec3 body = mix(weft, warp, tone) * lump * (1. - .2 * fine.y * side * side);
	vec2 rims = min(vCloth, uSize.xy - vCloth) * uSize.zw;
	float brim = min(rims.x, rims.y);
	if (brim < 12. * uUnit && uGrip.x > .5) {
		float walk = rims.x < rims.y ? vCloth.y * uSize.w : vCloth.x * uSize.z;
		float edge = brim - 9. * uUnit;
		float pixel = fwidth(brim) + .02;
		float hem = 1. - smoothstep(-pixel, pixel, edge);
		float crease = 1. - smoothstep(0., 1.6 * uUnit + pixel, abs(edge));
		float dash = 1. - smoothstep(.5 - pixel / (3.2 * uUnit), .5, abs(fract(walk / (6.4 * uUnit)) - .5) * 1.7);
		float stitch = dash * (1. - smoothstep(.7 * uUnit, .7 * uUnit + pixel, abs(edge + 3. * uUnit)));
		body *= (1. - .3 * crease) * (1. + .1 * hem);
		body = mix(body, mix(warp, vec3(1.), .45), stitch * .7);
	}

	float facing = dot(n, LAMP);
	float sun = (facing + knit.x * dot(vAcross, LAMP) + knit.y * dot(vDown, LAMP)) * inversesqrt(1. + dot(knit, knit));
	float front = clamp((sun + .12) / 1.12, 0., 1.) * shade;
	vec2 lean = vec2(dot(vDown, vHalf), dot(vAcross, vHalf)) - knit.yx * dot(n, vHalf);
	vec2 gleam = clamp(1. - lean * lean, 0., 1.);
	gleam *= gleam;
	gleam *= gleam;
	vec2 glow = gleam * .16;
	gleam *= gleam;
	gleam *= gleam;
	gleam = (gleam * gleam + glow) * smoothstep(-.05, .45, facing) * shade;
	float rim = 1. - clamp(dot(n, vEye), 0., 1.);

	vec3 color = body * (front * SUN * .74 + open * (.2 - .1 * n.y) + max(-facing, 0.) * .34 * body);
	color += (mix(warp, vec3(1.), .28) * gleam.x * tone + mix(weft, vec3(1.), .28) * gleam.y * (1. - tone)) * SUN * uLook.z;
	color += body * rim * rim * rim * .5 * open * (.35 + .65 * shade);
	color += uHot * dot(heat * heat, vec2(tone, 1. - tone)) * 1.1;
	paint = vec4(coded(color), 1.) * alpha;
}`;

export const WALL_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aSpot;
uniform mat4 uView;
uniform mat4 uCast;
uniform vec4 uPlane;
out vec3 vCast;
out vec2 vPool;
void main() {
	vec3 at = vec3(aSpot * 2. * uPlane.xy, uPlane.z);
	vPool = aSpot * 2.;
	vCast = (uCast * vec4(at, 1.)).xyz * .5 + .5;
	gl_Position = uView * vec4(at, 1.);
}`;

export const WALL = `#version 300 es
precision highp float;
in vec3 vCast;
in vec2 vPool;
uniform sampler2D uMask;
uniform vec4 uPlane;
out vec4 paint;
void main() {
	float inside = step(0., min(min(vCast.x, vCast.y), min(1. - vCast.x, 1. - vCast.y)));
	float dark = texture(uMask, vCast.xy).r * inside;
	float pool = max(0., 1. - dot(vPool, vPool));
	if (pool <= 0.) discard;
	pool *= sqrt(pool);
	float glow = pool * uPlane.w * (1. - dark);
	float cover = dark * .44 * smoothstep(0., .2, pool);
	float grain = (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 255.;
	paint = max(vec4(vec3(glow), cover + glow * (1. - cover)) + grain, 0.);
}`;

export const BLUR_VERTEX = `#version 300 es
layout(location = 0) in vec2 aSpot;
out vec2 vSpot;
void main() {
	vSpot = aSpot + .5;
	gl_Position = vec4(aSpot * 2., 0., 1.);
}`;

export const MASK = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec2 vSpot;
uniform sampler2DShadow uShade;
uniform vec2 uReach;
out vec4 paint;
void main() {
	float sum = 0.;
	float all = 0.;
	for (int i = -5; i <= 5; i++) {
		float w = exp(-float(i * i) / 12.);
		sum += w * (1. - texture(uShade, vec3(vSpot + uReach * float(i), .9999)));
		all += w;
	}
	paint = vec4(sum / all);
}`;

export const SOFT = `#version 300 es
precision highp float;
in vec2 vSpot;
uniform sampler2D uMask;
uniform vec2 uReach;
out vec4 paint;
void main() {
	float sum = 0.;
	float all = 0.;
	for (int i = -5; i <= 5; i++) {
		float w = exp(-float(i * i) / 12.);
		sum += w * texture(uMask, vSpot + uReach * float(i)).r;
		all += w;
	}
	paint = vec4(sum / all);
}`;

export const METAL_VERTEX = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aAt;
layout(location = 1) in vec4 aForm;
uniform mat4 uView;
out vec4 vForm;
void main() {
	vForm = aForm;
	gl_Position = uView * vec4(aAt, 1.);
}`;

export const METAL = `#version 300 es
precision highp float;
in vec4 vForm;
uniform vec3 uMetal;
out vec4 paint;
${LIGHT}

vec3 brass(vec3 n) {
	vec3 half_ = normalize(LAMP + vec3(0., 0., 1.));
	float sun = clamp(dot(n, LAMP), 0., 1.);
	float gleam = pow(clamp(dot(n, half_), 0., 1.), 60.);
	float sky = (1. - smoothstep(-.5, .1, n.y)) * .5 + smoothstep(.75, .95, n.y) * .12;
	return uMetal * (sun * 1.1 + .1 + sky) + mix(uMetal, vec3(1.), .6) * gleam * 1.6;
}

void main() {
	vec2 at = vForm.xy;
	float far = length(at);
	float blur = fwidth(vForm.w > .5 ? at.y : far);
	vec3 n;
	float alpha;
	if (vForm.w > .5) {
		float y = clamp(at.y, -1., 1.);
		n = vec3(0., y, sqrt(1. - y * y));
		alpha = 1. - smoothstep(1. - blur, 1. + blur * .2, abs(at.y));
	} else if (vForm.w < -.5) {
		float ring = (far - .72) / .28;
		float dome = min(far / .46, 1.);
		bool isDome = far < .46;
		vec2 out_ = at / max(far, 1e-3);
		n = isDome ? vec3(out_ * dome, sqrt(max(0., 1. - dome * dome)) + .25) : vec3(out_ * clamp(ring, -1., 1.), sqrt(max(0., 1. - ring * ring)) + .12);
		n = normalize(n);
		alpha = 1. - smoothstep(1. - blur, 1. + blur * .2, far);
	} else {
		n = vec3(at, sqrt(max(0., 1. - far * far)));
		alpha = 1. - smoothstep(1. - blur, 1. + blur * .2, far);
	}
	if (alpha < .01) discard;
	paint = vec4(coded(brass(n)), 1.) * alpha;
}`;
