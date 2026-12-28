import type {Caption} from '@remotion/captions';
import transcriptJson from './transcript.json';
import {canvas} from './theme';

/**
 * Every timing in the video is derived from the word-level transcript of the voiceover
 * (see scripts/transcribe.mjs). Re-transcribing a new voiceover re-times the whole video.
 */
export const transcript = transcriptJson as Caption[];

const FPS = canvas.fps;
/** Visuals land slightly ahead of the spoken word, which reads as "in sync" to viewers. */
const VISUAL_LEAD = 2;

const normalize = (text: string) =>
	text
		.toLowerCase()
		.replace(/[.,?!:;—«»]/g, '')
		.replace(/ё/g, 'е')
		.trim();

const words = transcript.map((c) => ({
	key: normalize(c.text),
	start: Math.floor((c.startMs / 1000) * FPS),
	end: Math.ceil((c.endMs / 1000) * FPS),
}));

const findWord = (text: string, occurrence: number) => {
	const key = normalize(text);
	let seen = 0;
	for (const w of words) {
		if (w.key === key && ++seen === occurrence) return w;
	}
	throw new Error(`timeline: word "${text}" #${occurrence} not found in transcript`);
};

/** Frame at which a spoken word starts (with visual lead). */
export const at = (text: string, occurrence = 1, offset = 0) =>
	Math.max(0, findWord(text, occurrence).start - VISUAL_LEAD + offset);

/** Frame at which a spoken word ends. */
export const after = (text: string, occurrence = 1, offset = 0) => findWord(text, occurrence).end + offset;

export const sec = (s: number) => Math.round(s * FPS);
export const ms = (v: number) => Math.round((v / 1000) * FPS);

export const VOICEOVER_FILE = 'audio/voiceover.mp3';
/** Visual hold after the voiceover ends. */
export const END_HOLD_FRAMES = sec(1);

/** Handoffs: the frame where the next scene takes over the shared element. */
const handoff = (firstWordOfNextScene: string, occurrence = 1) => at(firstWordOfNextScene, occurrence, -4);

export const H1 = handoff('Мы');
export const H2 = handoff('Консультант');
export const H3 = handoff('На', 3);
export const H4 = handoff('А');
export const H5 = handoff('При');
export const H6 = handoff('В');
export const H7 = handoff('Посмотрите');

export const scenes = {
	s1: {from: 0, to: H1 + 2, name: '01 Потеря заявок'},
	s2: {from: H1, to: H2 + 2, name: '02 Единая система'},
	s3: {from: H2, to: H3 + 2, name: '03 Консультация'},
	s4: {from: H3, to: H4 + 2, name: '04 Готовая заявка'},
	s5: {from: H4, to: H5 + 2, name: '05 Контроль и аналитика'},
	s6: {from: H5, to: H6 + 2, name: '06 Без замены CRM'},
	s7: {from: H6, to: H7 + 2, name: '07 Итоговая ценность'},
	// s8 runs until the end of the composition (voiceover + hold).
	s8: {from: H7, name: '08 Финальный кадр'},
} as const;

export const t1 = {
	adIn: 2,
	flowStart: at('заявки'),
	/** Frames between two incoming messages leaving the ad card. */
	spawnGap: 13,
	srcAd: at('рекламы'),
	srcInstagram: at('Инстаграма'),
	srcWhatsapp: at('Ватсапа'),
	question: at('Но'),
	turnRed: at('сколько'),
	drop: at('обращений'),
	vanish: at('действительно'),
	headline: at('сколько', 1, 4),
	headlineAccent: at('продажи'),
	push: H1 - 16,
};

export const t2 = {
	morph: H1,
	headline: at('автоматизируем', 1, 4),
	channels: at('первичную'),
	lines: at('входящими'),
	pulses: at('подключая'),
	aiLabel: at('ИИ-консультантов'),
	messengers: at('мессенджерам'),
	unify: at('вашего'),
	expand: H2 - 16,
};

export const t3 = {
	open: H2,
	knowledge: at('основе'),
	knowledgeRows: [at('информации'), at('вашей'), at('компании', 1, 4)],
	absorb: after('компании', 1, 2),
	headline247: at('круглосуточно'),
	messages: [
		at('Он'),
		at('вопросы', 1, -2),
		at('выявляет'),
		at('клиента', 1, 6),
		at('работает', 2, -4),
		at('возражениями', 1, 2),
		at('подводит'),
		at('этапу'),
	],
	typing: [
		[at('отвечает', 1, 2), at('вопросы', 1, -2)],
		[at('потребности', 1, 10), at('клиента', 1, 6)],
		[at('с', 2, -6), at('возражениями', 1, 2)],
		[at('и', 2, -8), at('подводит')],
	] as Array<[number, number]>,
	facts: {
		need: at('потребности'),
		pref: at('потребности', 1, 12),
		budget: at('работает', 2, 8),
		contacts: at('этапу', 1, 10),
	},
	recede: H3 - 18,
};

export const t4 = {
	build: H3,
	headline: at('система'),
	absorb: at('автоматически'),
	name: at('заявку'),
	fields: {
		contacts: at('контактами'),
		need: at('потребностями'),
		budget: at('бюджетом'),
		pref: at('другими'),
		next: at('важными'),
	},
	ready: at('деталями', 1, 10),
	manager: at('Менеджеру'),
	questions: at('повторно'),
	strike: at('собирать', 1, 4),
	cursor: at('он', 2, -6),
	click: at('продолжить'),
	toRow: H4 - 18,
};

export const t5 = {
	panel: H4,
	eyebrow: at('руководитель'),
	accentAll: at('отслеживать'),
	rowsSweep: at('заявки', 2),
	accentSources: at('источники'),
	sourceChips: at('поступления'),
	accentStatus: at('этапы'),
	statusChange: at('обработки'),
	accentAnalytics: at('результаты'),
	bars: [at('результаты', 1, 6), at('работы'), at('менеджеров')],
	compress: H5 - 18,
};

export const t6 = {
	enter: H5,
	crm: at('При'),
	headline: at('менять'),
	complex: at('осваивать'),
	simplify: at('систему', 1, 2),
	open: at('простая'),
	details: at('интуитивно'),
	statusMenu: at('понятная'),
	statusDone: at('платформа', 1, 4),
	complement: at('дополняет'),
	tools: at('текущие'),
	exit: H6 - 16,
};

export const t7 = {
	eyebrow: at('результате'),
	rows: [at('меньше'), at('Меньше', 2), at('Больше')],
	summary: after('продажами', 1, 4),
	chips: [at('усложнения'), at('рекламного')],
	collapse: H7 - 16,
};

export const t8 = {
	enter: H7,
	cta: at('Посмотрите', 1, 4),
	accent: at('работать'),
	descriptor: at('именно'),
};

/** Moments where the voice is silent for a while — used for music ducking. */
export const speechRanges = (() => {
	const ranges: Array<[number, number]> = [];
	for (const w of words) {
		const last = ranges[ranges.length - 1];
		if (last && w.start - last[1] < sec(0.45)) {
			last[1] = Math.max(last[1], w.end);
		} else {
			ranges.push([w.start, w.end]);
		}
	}
	return ranges;
})();
