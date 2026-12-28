import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {captionKeywords} from '../config/content';
import {canvas, colors, fontFamily, safe, type} from '../config/theme';
import {transcript} from '../config/timeline';
import {ease, prog} from '../lib/motion';

const FPS = canvas.fps;

/** Caption layout settings. */
export const captionConfig = {
	fontSize: type.caption,
	/** Above the bottom safe zone for critical text. */
	bottom: safe.bottom + 24,
	left: safe.x + 20,
	right: safe.right + 40,
	maxChars: 54,
	softBreakChars: 24,
	maxGapMs: 650,
};

type Word = {text: string; start: number; end: number; key: string};
type Page = {words: Word[]; start: number; end: number};

const keywordSet = new Set(captionKeywords);
const toKey = (t: string) => t.toLowerCase().replace(/[.,?!:;—«»]/g, '').trim();

const buildPages = (): Page[] => {
	const words: Word[] = transcript.map((c) => ({
		text: c.text.trim(),
		start: Math.floor((c.startMs / 1000) * FPS),
		end: Math.ceil((c.endMs / 1000) * FPS),
		key: toKey(c.text),
	}));
	const pages: Page[] = [];
	let current: Word[] = [];
	const flush = () => {
		if (current.length) pages.push({words: current, start: current[0].start, end: current[current.length - 1].end});
		current = [];
	};
	words.forEach((w, i) => {
		const length = current.map((c) => c.text).join(' ').length;
		const prev = current[current.length - 1];
		if (prev && (length + w.text.length + 1 > captionConfig.maxChars || ((w.start - prev.end) * 1000) / FPS > captionConfig.maxGapMs)) {
			flush();
		}
		current.push(w);
		const newLength = length + w.text.length + 1;
		const sentenceEnd = /[.?!]$/.test(w.text);
		const clauseEnd = /[,—]$/.test(w.text) && newLength > captionConfig.softBreakChars;
		const next = words[i + 1];
		// Avoid orphaning a single short word on the next page.
		const nextIsTail = next && /[.?!]$/.test(next.text) && next.text.length <= 4;
		if ((sentenceEnd || clauseEnd) && !nextIsTail) flush();
	});
	flush();
	return pages;
};

const pages = buildPages();

/** Accurate, phrase-based subtitles with spoken-word progression and keyword emphasis. */
export const Captions: React.FC = () => {
	const frame = useCurrentFrame();
	const index = pages.findIndex((p, i) => {
		const next = pages[i + 1];
		const visibleUntil = next ? Math.min(next.start - 1, p.end + 24) : p.end + 30;
		return frame >= p.start - 3 && frame <= visibleUntil;
	});
	if (index === -1) return null;
	const page = pages[index];
	const next = pages[index + 1];
	const visibleUntil = next ? Math.min(next.start - 1, page.end + 24) : page.end + 30;
	const enter = prog(frame, page.start - 3, 6, ease.out);
	const exit = next && next.start - 1 <= page.end + 24 ? 0 : prog(frame, visibleUntil - 5, 5, ease.in);

	return (
		<AbsoluteFill style={{pointerEvents: 'none'}}>
			<div
				style={{
					position: 'absolute',
					left: captionConfig.left,
					right: captionConfig.right,
					bottom: captionConfig.bottom,
					display: 'flex',
					justifyContent: 'center',
				}}
			>
				<div
					style={{
						fontFamily,
						fontSize: captionConfig.fontSize,
						lineHeight: 1.22,
						fontWeight: 600,
						letterSpacing: '-0.015em',
						textAlign: 'center',
						textWrap: 'balance',
						color: colors.ink,
						opacity: enter * (1 - exit),
						transform: `translateY(${(1 - enter) * 14}px)`,
						padding: '14px 26px 16px',
						borderRadius: 28,
						background: 'rgba(245, 242, 236, 0.82)',
						boxShadow: '0 0 40px 18px rgba(245, 242, 236, 0.75)',
					}}
				>
					{page.words.map((w, i) => {
						const spoken = frame >= w.start - 1;
						const isKey = keywordSet.has(w.key);
						return (
							<span
								key={i}
								style={{
									color: isKey ? colors.blue : colors.ink,
									fontWeight: isKey ? 800 : 600,
									opacity: spoken ? 1 : 0.34,
								}}
							>
								{w.text}
								{i < page.words.length - 1 ? ' ' : ''}
							</span>
						);
					})}
				</div>
			</div>
		</AbsoluteFill>
	);
};
