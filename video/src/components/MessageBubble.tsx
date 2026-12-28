import type {Channel} from '../config/content';
import {colors, fontFamily, shadow} from '../config/theme';
import {ChannelDot} from './Icons';

export const BUBBLE_FONT = 36;
export const BUBBLE_LINE = 1.32;
export const BUBBLE_PAD_Y = 22;
export const BUBBLE_PAD_X = 30;

export const bubbleHeight = (lineCount: number) => lineCount * BUBBLE_FONT * BUBBLE_LINE + BUBBLE_PAD_Y * 2;

type MessageBubbleProps = {
	from: 'client' | 'ai';
	lines: string[];
	/** Phrases with 0..1 width of the lime marker behind them. */
	highlights?: Array<{text: string; progress: number}>;
	style?: React.CSSProperties;
};

const renderLine = (line: string, highlights: Array<{text: string; progress: number}>) => {
	const match = highlights.find((h) => line.includes(h.text));
	if (!match) return line;
	const highlight = match.text;
	const progress = match.progress;
	const [before, after] = line.split(highlight);
	return (
		<>
			{before}
			<span
				style={{
					backgroundImage: `linear-gradient(${colors.lime}, ${colors.lime})`,
					backgroundSize: `${progress * 100}% 100%`,
					backgroundRepeat: 'no-repeat',
					borderRadius: 8,
					padding: '0 6px',
					margin: '0 -6px',
					fontWeight: progress > 0.5 ? 700 : 500,
				}}
			>
				{highlight}
			</span>
			{after}
		</>
	);
};

/** Chat bubble in the consultant interface. */
export const MessageBubble: React.FC<MessageBubbleProps> = ({from, lines, highlights = [], style}) => {
	const isAi = from === 'ai';
	return (
		<div
			style={{
				position: 'absolute',
				fontFamily,
				fontSize: BUBBLE_FONT,
				lineHeight: BUBBLE_LINE,
				fontWeight: 500,
				letterSpacing: '-0.01em',
				padding: `${BUBBLE_PAD_Y}px ${BUBBLE_PAD_X}px`,
				borderRadius: 34,
				borderBottomLeftRadius: isAi ? 34 : 10,
				borderBottomRightRadius: isAi ? 10 : 34,
				background: isAi ? colors.blue : colors.clientBubble,
				color: isAi ? colors.white : colors.ink,
				whiteSpace: 'nowrap',
				boxShadow: isAi ? '0 10px 24px rgba(40,69,245,0.22)' : 'none',
				...style,
			}}
		>
			{lines.map((line, i) => (
				<div key={i}>{renderLine(line, highlights)}</div>
			))}
		</div>
	);
};

/** Compact incoming-message pill: the earliest form of a lead. */
export const MessagePill: React.FC<{
	channel: Channel;
	text: string;
	fontSize?: number;
	dotSize?: number;
	background?: string;
	color?: string;
	contentOpacity?: number;
	elevation?: number;
	style?: React.CSSProperties;
	children?: React.ReactNode;
}> = ({channel, text, fontSize = 30, dotSize = 48, background = colors.white, color = colors.ink, contentOpacity = 1, elevation = 14, style, children}) => (
	<div
		style={{
			position: 'absolute',
			display: 'flex',
			alignItems: 'center',
			gap: fontSize * 0.45,
			padding: `0 ${fontSize * 0.9}px 0 ${fontSize * 0.5}px`,
			height: fontSize * 2.55,
			borderRadius: fontSize * 1.3,
			background,
			boxShadow: shadow(elevation),
			fontFamily,
			fontSize,
			fontWeight: 600,
			letterSpacing: '-0.01em',
			color,
			whiteSpace: 'nowrap',
			overflow: 'hidden',
			...style,
		}}
	>
		<div style={{display: 'flex', alignItems: 'center', gap: fontSize * 0.45, opacity: contentOpacity}}>
			<ChannelDot channel={channel} size={dotSize} />
			<span>{text}</span>
		</div>
		{children}
	</div>
);

/** Three-dot typing indicator; deterministic bounce driven by frame. */
export const TypingIndicator: React.FC<{frame: number; style?: React.CSSProperties}> = ({frame, style}) => (
	<div
		style={{
			position: 'absolute',
			display: 'flex',
			gap: 10,
			padding: '26px 30px',
			borderRadius: 34,
			borderBottomRightRadius: 10,
			background: colors.blueSoft,
			...style,
		}}
	>
		{[0, 1, 2].map((i) => {
			const phase = Math.sin(frame / 3.2 - i * 0.9);
			return (
				<div
					key={i}
					style={{
						width: 14,
						height: 14,
						borderRadius: 7,
						background: colors.blue,
						opacity: 0.45 + 0.55 * Math.max(0, phase),
						transform: `translateY(${-Math.max(0, phase) * 6}px)`,
					}}
				/>
			);
		})}
	</div>
);
