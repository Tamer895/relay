import {scene1} from './content';
import {H1, H2, H3, H4, H5, H6, H7, sec, speechRanges, t1, t2, t3, t4, t5, t6, t7, t8} from './timeline';

/**
 * Sound design. Files and licences are listed in public/audio/LICENSES.md.
 * `peak` is the frame offset of the loudest moment inside the file, so a cue lands its peak on the event.
 */
export const sfxFiles = {
	whoosh: {src: 'audio/sfx/whoosh.wav', peak: 8},
	air: {src: 'audio/sfx/air.wav', peak: 19},
	pop: {src: 'audio/sfx/pop.wav', peak: 1},
	click: {src: 'audio/sfx/click.wav', peak: 0},
	tick: {src: 'audio/sfx/tick.wav', peak: 0},
	confirm: {src: 'audio/sfx/confirm.wav', peak: 7},
	notify: {src: 'audio/sfx/notify.wav', peak: 5},
	lost: {src: 'audio/sfx/lost.wav', peak: 2},
} as const;

export type SfxName = keyof typeof sfxFiles;
export type Cue = {sfx: SfxName; at: number; gain: number};

const cue = (sfx: SfxName, at: number, gain: number): Cue => ({sfx, at, gain});

export const sfxCues: Cue[] = [
	// 01 — requests arrive, some are lost
	...scene1.messages.map((_, i) => cue('pop', t1.flowStart + i * t1.spawnGap, i === 0 ? 0.3 : 0.2)),
	cue('lost', t1.drop, 0.22),
	cue('air', t1.vanish + 6, 0.16),
	cue('air', H1, 0.24),
	// 02 — one system for every channel
	cue('pop', t2.channels, 0.22),
	cue('tick', t2.pulses + 4, 0.2),
	cue('air', t2.unify, 0.14),
	cue('whoosh', H2, 0.24),
	// 03 — the consultation
	...t3.messages.map((m) => cue('pop', m, 0.16)),
	...Object.values(t3.facts).map((f) => cue('tick', f + 6, 0.18)),
	cue('whoosh', H3, 0.22),
	// 04 — the ready lead
	cue('air', t4.absorb + 6, 0.2),
	...Object.values(t4.fields).map((f) => cue('tick', f + 4, 0.26)),
	cue('confirm', t4.ready, 0.26),
	cue('notify', t4.manager, 0.22),
	cue('click', t4.click, 0.4),
	cue('whoosh', H4, 0.22),
	// 05 — control and analytics
	cue('tick', t5.accentSources, 0.16),
	cue('tick', t5.accentStatus, 0.16),
	cue('click', t5.statusChange + 2, 0.3),
	cue('tick', t5.accentAnalytics, 0.16),
	cue('whoosh', H5, 0.2),
	// 06 — no CRM replacement
	cue('air', t6.simplify, 0.18),
	cue('click', t6.open, 0.34),
	cue('click', t6.statusMenu + 6, 0.34),
	cue('confirm', t6.statusDone, 0.2),
	cue('pop', t6.complement, 0.22),
	cue('whoosh', H6, 0.2),
	// 07 — outcomes
	...t7.rows.map((r) => cue('tick', r + 2, 0.24)),
	...t7.chips.map((c) => cue('tick', c + 4, 0.2)),
	cue('air', H7, 0.2),
	// 08 — call to action
	cue('pop', t8.descriptor, 0.2),
	cue('tick', t8.accent + 6, 0.2),
];

export const music = {
	src: 'audio/music/coffee-or-tea.mp3',
	/** Skips the intro so the first downbeat lands on the switch from problem to solution (scene 02). */
	trimBefore: sec(1.3),
	/** Relative levels, multiplied by the `musicVolume` prop (0.5 = as designed). */
	underSpeech: 0.16,
	inPause: 0.36,
	duckFrames: 8,
	fadeIn: sec(0.6),
	fadeOut: sec(2.2),
};

/** 0 while the voice is speaking, ramping to 1 inside longer pauses. */
export const pauseAmount = (frame: number) => {
	let nearest = Infinity;
	for (const [start, end] of speechRanges) {
		if (frame >= start && frame <= end) return 0;
		nearest = Math.min(nearest, Math.abs(frame - start), Math.abs(frame - end));
	}
	return Math.min(1, nearest / music.duckFrames);
};
