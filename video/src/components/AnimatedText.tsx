import {colors, fontFamily} from '../config/theme';
import {dur, ease, mix, prog} from '../lib/motion';
import {useFrame} from './Scene';

export type TextMode = 'mask' | 'words' | 'tracking' | 'weight';

type AnimatedTextProps = {
	lines: string[];
	start: number;
	mode?: TextMode;
	size: number;
	weight?: number;
	color?: string;
	/** Words rendered in the accent colour (compared without punctuation, case-insensitive). */
	accent?: string[];
	accentColor?: string;
	/** Optional absolute frame per word for word-synced reveals; overrides stagger. */
	wordStarts?: number[];
	lineHeight?: number;
	letterSpacing?: number;
	stagger?: number;
	duration?: number;
	exitAt?: number;
	exitDuration?: number;
	align?: 'left' | 'center';
	style?: React.CSSProperties;
};

const clean = (w: string) => w.toLowerCase().replace(/[.,?!:;—«»]/g, '');

/** Kinetic typography with several reveal grammars; all frame-driven and seek-safe. */
export const AnimatedText: React.FC<AnimatedTextProps> = ({
	lines,
	start,
	mode = 'mask',
	size,
	weight = 800,
	color = colors.ink,
	accent = [],
	accentColor = colors.blue,
	wordStarts,
	lineHeight = 1.02,
	letterSpacing = -0.035,
	stagger = 3,
	duration = dur.text + 4,
	exitAt,
	exitDuration = dur.text,
	align = 'left',
	style,
}) => {
	const frame = useFrame();
	const accentSet = new Set(accent.map(clean));
	const exit = exitAt === undefined ? 0 : prog(frame, exitAt, exitDuration, ease.in);
	let wordIndex = 0;

	return (
		<div
			style={{
				position: 'absolute',
				fontFamily,
				fontSize: size,
				lineHeight,
				color,
				textAlign: align,
				whiteSpace: 'nowrap',
				...style,
			}}
		>
			{lines.map((line, li) => {
				const lineStart = start + li * stagger * 2;
				const lineP = prog(frame, lineStart, duration);
				const words = line.split(' ');
				return (
					<div
						key={li}
						style={{
							overflow: mode === 'mask' ? 'hidden' : 'visible',
							padding: '0.06em 0.04em 0.1em',
							margin: '-0.06em -0.04em -0.1em',
						}}
					>
						<div
							style={{
								display: 'inline-block',
								transform:
									mode === 'mask'
										? `translateY(${(1 - lineP) * 135 - exit * 135}%)`
										: `translateY(${-exit * 24}px)`,
								opacity: mode === 'mask' ? 1 : 1 - exit,
							}}
						>
							{words.map((word, wi) => {
								const idx = wordIndex++;
								const ws = wordStarts?.[idx] ?? start + idx * stagger;
								const p = prog(frame, ws, duration);
								const isAccent = accentSet.has(clean(word));
								const wordStyle: React.CSSProperties = {
									display: 'inline-block',
									color: isAccent ? accentColor : color,
									fontWeight: weight,
									letterSpacing: `${letterSpacing}em`,
									marginRight: wi < words.length - 1 ? '0.24em' : 0,
								};
								if (mode === 'words') {
									wordStyle.opacity = p;
									wordStyle.transform = `translateY(${(1 - p) * 0.45}em)`;
									wordStyle.filter = p < 1 ? `blur(${(1 - p) * 10}px)` : undefined;
								} else if (mode === 'tracking') {
									wordStyle.opacity = Math.min(1, p * 1.6);
									wordStyle.letterSpacing = `${mix(0.32, letterSpacing, p)}em`;
								} else if (mode === 'weight') {
									wordStyle.opacity = Math.min(1, p * 2);
									wordStyle.fontWeight = Math.round(mix(220, weight, p));
									wordStyle.transform = `scale(${mix(0.94, 1, p)})`;
									wordStyle.transformOrigin = 'left bottom';
								} else {
									wordStyle.transform = `translateY(${(1 - prog(frame, ws, duration + 4)) * 18}%)`;
								}
								return (
									<span key={wi} style={wordStyle}>
										{word}
									</span>
								);
							})}
						</div>
					</div>
				);
			})}
		</div>
	);
};
