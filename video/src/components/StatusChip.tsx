import {colors, fontFamily} from '../config/theme';
import {mix} from '../lib/motion';
import {Check} from './Icons';

export type ChipTone = 'new' | 'inWork' | 'followUp' | 'success' | 'ready' | 'neutral';

const tones: Record<ChipTone, {bg: string; fg: string; check?: boolean}> = {
	new: {bg: colors.blueSoft, fg: colors.blue},
	inWork: {bg: colors.blue, fg: colors.white},
	followUp: {bg: '#EFE9DF', fg: '#5C564C'},
	success: {bg: colors.lime, fg: colors.ink, check: true},
	ready: {bg: colors.lime, fg: colors.ink, check: true},
	neutral: {bg: '#EFEBE4', fg: colors.muted},
};

/** Rough text width for Manrope; good enough to size animated pills. */
export const textWidth = (text: string, size: number, weightFactor = 0.64) => text.length * size * weightFactor;

type State = {label: string; tone: ChipTone};

/** Status pill that morphs between two states (width, colour, label). */
export const StatusChip: React.FC<{
	from: State;
	to?: State;
	t?: number;
	size?: number;
	style?: React.CSSProperties;
}> = ({from, to, t = 0, size = 30, style}) => {
	const target = to ?? from;
	const padX = size * 0.75;
	const widthOf = (s: State) => textWidth(s.label, size) + padX * 2 + (tones[s.tone].check ? size * 1.1 : 0);
	const w = mix(widthOf(from), widthOf(target), t);
	const a = tones[from.tone];
	const b = tones[target.tone];
	const layer = (s: State, opacity: number, offset: number) => (
		<div
			style={{
				position: 'absolute',
				inset: 0,
				display: 'flex',
				alignItems: 'center',
				justifyContent: 'center',
				gap: size * 0.2,
				color: tones[s.tone].fg,
				opacity,
				transform: `translateY(${offset}px)`,
			}}
		>
			{tones[s.tone].check ? <Check size={size * 0.95} strokeWidth={3} color={tones[s.tone].fg} /> : null}
			<span>{s.label}</span>
		</div>
	);
	return (
		<div
			style={{
				position: 'relative',
				width: w,
				height: size * 1.9,
				borderRadius: size,
				fontFamily,
				fontSize: size,
				fontWeight: 700,
				letterSpacing: '-0.01em',
				background: t < 0.5 ? a.bg : b.bg,
				overflow: 'hidden',
				flexShrink: 0,
				...style,
			}}
		>
			<div style={{position: 'absolute', inset: 0, background: b.bg, opacity: t}} />
			<div style={{position: 'absolute', inset: 0, background: a.bg, opacity: 1 - t}} />
			{layer(from, Math.max(0, 1 - t / 0.55), -t * size)}
			{to ? layer(target, Math.min(1, Math.max(0, (t - 0.35) / 0.65)), (1 - t) * size) : null}
		</div>
	);
};
