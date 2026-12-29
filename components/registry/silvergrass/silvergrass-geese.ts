import { dice } from "./silvergrass-field";

const LINE = 9;
const LONG_ARM = 6;
const PACE = 0.34;
const GONE = 5.2;
const OFF_THE_MOON = 1.8;
const AWAY = 99;
const FIRST_LINE = 3.4;
const ON_THE_MOON = 12;
const PAUSE = 34;
const TAKE_OFF = 0.35;
const ELBOW_ROOM = 0.21;
const SHOVE = 90;
const BRAKE = 12;
const HIDDEN_FLOCKS = 3;
export const GEESE = (1 + HIDDEN_FLOCKS) * LINE;

const placeInLine = (i: number) => (i < LONG_ARM ? { back: 0.21 * i, up: -0.115 * i } : { back: 0.2 * (i - LONG_ARM + 1), up: 0.07 * (i - LONG_ARM + 1) });
const crossing = { fromX: -3.6, heightAt: (x: number) => 0.34 + 0.1 * x, climbAt: () => 0 };
const takingOff = { fromX: -0.4, heightAt: (_: number, age: number) => 0.72 - 1.55 * Math.exp(-0.85 * age), climbAt: (age: number) => 0.5 * Math.exp(-0.85 * age) };

const createGoose = (i: number, random: () => number) => ({ ...placeInLine(i % LINE), x: 0, y: 0, speedX: 0, speedY: 0, beat: 6.283 * random(), waver: 6.283 * random() });
type Goose = ReturnType<typeof createGoose>;

function createFlock(route: typeof takingOff, geese: Goose[], spots: Float32Array, random: () => number) {
	const flight = { wait: Infinity, age: 0, alarm: 0 };
	const leaderAt = () => route.fromX + PACE * flight.age;

	return {
		isAloft: () => flight.wait < Infinity,
		isOnTheMoon: () => flight.wait < Infinity && leaderAt() < OFF_THE_MOON,
		scatter(wide: number, high: number) {
			flight.alarm = 1;
			for (const goose of geese) {
				goose.speedX += wide * (random() - 0.5);
				goose.speedY += high * (random() - 0.4);
			}
		},
		start(wait: number, age: number, mess = 0) {
			Object.assign(flight, { wait, age, alarm: 0 });
			for (const goose of geese) {
				goose.x = mess * (goose.back - 0.1 + 1.5 * (random() - 0.5));
				goose.y = mess * (-goose.up - 0.6 * random());
				goose.speedX = goose.speedY = 0;
			}
		},
		step(dt: number) {
			flight.wait -= dt;
			if (flight.wait > 0) return true;
			flight.age += dt;
			flight.alarm *= Math.exp(-0.7 * dt);
			const x = leaderAt();
			const y = route.heightAt(x, flight.age);
			const climb = 0.12 + route.climbAt(flight.age);
			const order = 1.5 - 1.2 * flight.alarm;
			for (let i = 0; i < LINE; i++) {
				const goose = geese[i];
				goose.speedX -= (goose.x * order + goose.speedX * 1.6) * dt;
				goose.speedY -= (goose.y * order + goose.speedY * 1.6) * dt;
				goose.x += goose.speedX * dt;
				goose.y += goose.speedY * dt;
				goose.beat = (goose.beat + (13 + 9 * flight.alarm) * dt) % (2 * Math.PI);
				spots[i * 4] = x - goose.back + goose.x;
				spots[i * 4 + 1] = y + goose.up + goose.y + 0.018 * Math.sin(flight.age * 1.1 + goose.waver);
				spots[i * 4 + 2] = goose.beat;
				spots[i * 4 + 3] = climb + 0.35 * goose.speedY;
			}
			if (x < GONE) return true;
			spots.fill(AWAY);
			flight.wait = Infinity;
			return false;
		},
	};
}

export function createGeese() {
	const random = dice(1451);
	const spots = new Float32Array(GEESE * 4).fill(AWAY);
	const geese = Array.from({ length: GEESE }, (_, i) => createGoose(i, random));
	const [line, ...hidden] = [crossing, ...Array<typeof takingOff>(HIDDEN_FLOCKS).fill(takingOff)].map((route, i) =>
		createFlock(route, geese.slice(i * LINE, (i + 1) * LINE), spots.subarray(i * LINE * 4, (i + 1) * LINE * 4), random),
	);
	line.start(0, FIRST_LINE);

	const keepApart = (dt: number) => {
		for (let i = 1; i < GEESE; i++) {
			if (spots[i * 4] === AWAY) continue;
			for (let j = 0; j < i; j++) {
				const offX = spots[i * 4] - spots[j * 4];
				const offY = spots[i * 4 + 1] - spots[j * 4 + 1];
				const gap = Math.hypot(offX, offY);
				if (gap > ELBOW_ROOM || !gap) continue;
				const nearing = Math.min(((geese[i].speedX - geese[j].speedX) * offX + (geese[i].speedY - geese[j].speedY) * offY) / gap, 0);
				const shove = (((ELBOW_ROOM - gap) * SHOVE - nearing * BRAKE) / gap) * dt;
				geese[i].speedX += offX * shove;
				geese[i].speedY += offY * shove;
				geese[j].speedX -= offX * shove;
				geese[j].speedY -= offY * shove;
			}
		}
	};

	return {
		spots,
		areAloft: () => line.isAloft() || hidden.some((flock) => flock.isAloft()),
		pose() {
			line.start(0, ON_THE_MOON);
			line.step(0);
		},
		step(dt: number) {
			if (!line.step(dt)) line.start(PAUSE, 0);
			for (const flock of hidden) flock.step(dt);
			if (hidden.some((flock) => flock.isAloft())) keepApart(dt);
		},
		startle() {
			if (line.isOnTheMoon()) line.scatter(2.6, 2.4);
			const risen = hidden.find((flock) => flock.isOnTheMoon());
			if (risen) return risen.scatter(2, 2);
			const waiting = hidden.find((flock) => !flock.isAloft());
			waiting?.start(TAKE_OFF, 0, 1);
			waiting?.scatter(1.6, 1.4);
		},
	};
}
