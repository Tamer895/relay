import {Easing, interpolate, spring, type SpringConfig} from 'remotion';
import {canvas, type Rect} from '../config/theme';

const FPS = canvas.fps;

export const ease = {
	/** Entrances: fast start, long soft settle. */
	out: Easing.bezier(0.16, 1, 0.3, 1),
	/** Exits: gentle start, decisive finish. */
	in: Easing.bezier(0.6, 0, 0.84, 0.2),
	inOut: Easing.bezier(0.65, 0, 0.35, 1),
	/** Camera moves: slow in, slow out with natural inertia. */
	camera: Easing.bezier(0.45, 0, 0.15, 1),
	soft: Easing.bezier(0.33, 1, 0.68, 1),
};

/** Durations in frames, following the motion spec. */
export const dur = {
	micro: 6,
	text: 12,
	card: 16,
	major: 20,
	camera: 28,
	stagger: 2,
} as const;

export const springs = {
	/** Cards and objects: firm, almost no overshoot. */
	card: {damping: 20, stiffness: 140, mass: 0.9, overshootClamping: false},
	/** Small accents: controlled overshoot. */
	accent: {damping: 13, stiffness: 190, mass: 0.6, overshootClamping: false},
	/** Large surfaces and layout changes. */
	layout: {damping: 26, stiffness: 110, mass: 1, overshootClamping: false},
	/** Micro-interactions. */
	snappy: {damping: 22, stiffness: 260, mass: 0.5, overshootClamping: false},
} satisfies Record<string, Partial<SpringConfig>>;

const clampOpts = {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'} as const;

/** 0→1 progress between start and start+duration with easing. */
export const prog = (frame: number, start: number, duration: number, easing = ease.out) =>
	interpolate(frame, [start, start + Math.max(1, duration)], [0, 1], {...clampOpts, easing});

/** Spring progress starting at an absolute frame. */
export const spr = (frame: number, start: number, config: Partial<SpringConfig> = springs.card) =>
	spring({frame: frame - start, fps: FPS, config});

export const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export const range = (frame: number, input: number[], output: number[], easing = ease.inOut) =>
	interpolate(frame, input, output, {...clampOpts, easing});

export const mixRect = (a: Rect, b: Rect, t: number): Rect => ({
	x: mix(a.x, b.x, t),
	y: mix(a.y, b.y, t),
	w: mix(a.w, b.w, t),
	h: mix(a.h, b.h, t),
	r: mix(a.r, b.r, t),
});

export const rectStyle = (r: Rect): React.CSSProperties => ({
	position: 'absolute',
	left: r.x,
	top: r.y,
	width: r.w,
	height: r.h,
	borderRadius: r.r,
});

const hexToRgb = (hex: string) => {
	const v = parseInt(hex.slice(1), 16);
	return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
};

export const mixColor = (a: string, b: string, t: number) => {
	const ca = hexToRgb(a);
	const cb = hexToRgb(b);
	const c = ca.map((v, i) => Math.round(mix(v, cb[i], Math.min(1, Math.max(0, t)))));
	return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
};

/** Deterministic pseudo-random in [0, 1) for a given seed. */
export const seeded = (seed: number) => {
	const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
	return x - Math.floor(x);
};

/** Slow ambient float, deterministic. */
export const drift = (frame: number, seed: number, amplitude = 6, period = 150) =>
	Math.sin((frame / period) * Math.PI * 2 + seed * 1.7) * amplitude;

export type Point = {x: number; y: number};

export const cubic = (p0: Point, p1: Point, p2: Point, p3: Point, t: number): Point => {
	const u = 1 - t;
	return {
		x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
		y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
	};
};

/** Arc-length parametrisation of a cubic curve, for evenly spaced motion along it. */
export const arcCurve = (pts: [Point, Point, Point, Point], samples = 240) => {
	const lut: Array<{d: number; p: Point}> = [{d: 0, p: pts[0]}];
	for (let i = 1; i <= samples; i++) {
		const p = cubic(...pts, i / samples);
		const prev = lut[i - 1];
		lut.push({d: prev.d + Math.hypot(p.x - prev.p.x, p.y - prev.p.y), p});
	}
	const length = lut[lut.length - 1].d;
	const at = (d: number): Point => {
		const target = Math.min(length, Math.max(0, d));
		let lo = 0;
		let hi = lut.length - 1;
		while (hi - lo > 1) {
			const mid = (lo + hi) >> 1;
			if (lut[mid].d < target) lo = mid;
			else hi = mid;
		}
		const a = lut[lo];
		const b = lut[hi];
		const k = b.d === a.d ? 0 : (target - a.d) / (b.d - a.d);
		return {x: mix(a.p.x, b.p.x, k), y: mix(a.p.y, b.p.y, k)};
	};
	return {length, at};
};

export const cubicPath = (p0: Point, p1: Point, p2: Point, p3: Point) =>
	`M ${p0.x} ${p0.y} C ${p1.x} ${p1.y}, ${p2.x} ${p2.y}, ${p3.x} ${p3.y}`;
