export const canvas = {width: 1080, height: 1920, fps: 30} as const;

export const colors = {
	bg: '#F5F2EC',
	ink: '#141414',
	blue: '#2845F5',
	lime: '#D3F879',
	red: '#EE8585',
	white: '#FFFFFF',
	muted: '#7A756C',
	faint: '#A9A398',
	line: '#E6E0D5',
	surface: '#FBFAF7',
	clientBubble: '#F1EDE6',
	blueSoft: '#E8EBFE',
	blueDeep: '#1B33C9',
	limeDeep: '#5F7F12',
	limeSoft: '#EEFBCF',
	redSoft: '#FBE3E3',
	whatsapp: '#25D366',
	telegram: '#2AABEE',
	instagram: ['#FEDA75', '#FA7E1E', '#D62976', '#962FBF', '#4F5BD5'],
} as const;

export const fontFamily = 'Manrope';

export const type = {
	display: 132,
	h1: 112,
	h2: 92,
	title: 64,
	body: 48,
	label: 40,
	ui: 36,
	small: 30,
	caption: 46,
} as const;

export const weight = {
	regular: 400,
	medium: 500,
	semibold: 600,
	bold: 700,
	extrabold: 800,
} as const;

export const safe = {
	x: 80,
	top: 160,
	bottom: 300,
	right: 120,
	contentBottom: 1420,
} as const;

export const radius = {
	card: 48,
	panel: 56,
	bubble: 36,
	tile: 40,
	pill: 999,
} as const;

/** Soft layered shadow; elevation roughly maps to distance from the surface in px. */
export const shadow = (elevation: number, tint = '20, 20, 20') => {
	const e = Math.max(0, elevation);
	return [
		`0 ${0.5 + e * 0.04}px ${1 + e * 0.08}px rgba(${tint}, 0.05)`,
		`0 ${e * 0.35}px ${e * 0.9}px rgba(${tint}, 0.07)`,
		`0 ${e * 0.9}px ${e * 2.6}px rgba(${tint}, 0.07)`,
	].join(', ');
};

export type Rect = {x: number; y: number; w: number; h: number; r: number};

/** Geometry shared between neighbouring scenes so handoffs line up pixel-perfectly. */
export const layout = {
	heroPill: {x: 540 - 350, y: 798 - 55, w: 700, h: 110, r: 55} satisfies Rect,
	aiModule: {x: 540 - 150, y: 1040 - 150, w: 300, h: 300, r: 84} satisfies Rect,
	chat: {x: 90, y: 340, w: 900, h: 860, r: 56} satisfies Rect,
	chatHeader: 136,
	factGrid: {x: 90, y: 1236, colW: 440, rowH: 84, gapX: 20, gapY: 16},
	factTray: {x: 90, y: 330, colW: 440, rowH: 84, gapX: 20, gapY: 16},
	leadCard: {x: 90, y: 548, w: 900, h: 852, r: 52} satisfies Rect,
	panel: {x: 80, y: 420, w: 920, h: 980, r: 52} satisfies Rect,
	panelRow0: {x: 104, y: 680, w: 872, h: 124, r: 32} satisfies Rect,
	/** Camera zoom on the first panel row when the lead card lands in it (scene 04 → 05). */
	panelRowZoom: 1.16,
	module: {x: 140, y: 930, w: 800, h: 380, r: 48} satisfies Rect,
	/** First outcome tile of scene 07; the lead module lands here at the end of scene 06. */
	benefitTile: {x: 80, y: 330, w: 220, h: 220, r: 52} satisfies Rect,
} as const;

export const zoomRect = (r: Rect, z: number): Rect => ({
	x: r.x - (r.w * (z - 1)) / 2,
	y: r.y - (r.h * (z - 1)) / 2,
	w: r.w * z,
	h: r.h * z,
	r: r.r * z,
});
