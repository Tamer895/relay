import {useId} from 'react';
import type {Channel} from '../config/content';
import {colors, shadow} from '../config/theme';
import {instagramPath, telegramPath, whatsappPath} from './brandPaths';

type IconProps = {size: number; color?: string; style?: React.CSSProperties};

/** Official brand glyph in its brand colour. */
export const BrandGlyph: React.FC<{channel: Exclude<Channel, 'ad'>; size: number; mono?: string}> = ({
	channel,
	size,
	mono,
}) => {
	const id = useId().replace(/:/g, '');
	if (channel === 'instagram') {
		return (
			<svg width={size} height={size} viewBox="0 0 24 24">
				<defs>
					<radialGradient id={`ig${id}`} cx="0.3" cy="1.07" r="1.2">
						<stop offset="0" stopColor={colors.instagram[0]} />
						<stop offset="0.25" stopColor={colors.instagram[1]} />
						<stop offset="0.5" stopColor={colors.instagram[2]} />
						<stop offset="0.75" stopColor={colors.instagram[3]} />
						<stop offset="1" stopColor={colors.instagram[4]} />
					</radialGradient>
				</defs>
				<path d={instagramPath} fill={mono ?? `url(#ig${id})`} />
			</svg>
		);
	}
	return (
		<svg width={size} height={size} viewBox="0 0 24 24">
			{channel === 'telegram' && !mono ? <circle cx="12" cy="12" r="10" fill="#fff" /> : null}
			<path
				d={channel === 'whatsapp' ? whatsappPath : telegramPath}
				fill={mono ?? (channel === 'whatsapp' ? colors.whatsapp : colors.telegram)}
			/>
		</svg>
	);
};

export const MegaphoneGlyph: React.FC<IconProps> = ({size, color = '#fff', style}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
		<path d="M4 10.2v3.6c0 .6.4 1 1 1h1.6l6.4 4.2V5L6.6 9.2H5c-.6 0-1 .4-1 1Z" fill={color} />
		<path d="M16 9a4 4 0 0 1 0 6M18.4 6.6a7.4 7.4 0 0 1 0 10.8" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
	</svg>
);

/** Small round source marker used on message pills. */
export const ChannelDot: React.FC<{channel: Channel; size: number}> = ({channel, size}) => {
	if (channel === 'ad') {
		return (
			<div
				style={{
					width: size,
					height: size,
					borderRadius: size / 2,
					background: colors.blue,
					display: 'grid',
					placeItems: 'center',
					flexShrink: 0,
				}}
			>
				<MegaphoneGlyph size={size * 0.62} />
			</div>
		);
	}
	return (
		<div style={{width: size, height: size, flexShrink: 0, display: 'grid', placeItems: 'center'}}>
			<BrandGlyph channel={channel} size={size} />
		</div>
	);
};

/** Matte tactile tile holding a brand logo. */
export const ChannelTile: React.FC<{channel: Exclude<Channel, 'ad'>; size: number; elevation?: number; style?: React.CSSProperties}> = ({
	channel,
	size,
	elevation = 18,
	style,
}) => (
	<div
		style={{
			width: size,
			height: size,
			borderRadius: size * 0.3,
			background: `linear-gradient(160deg, #FFFFFF 0%, #F7F4EF 100%)`,
			boxShadow: `${shadow(elevation)}, inset 0 2px 0 rgba(255,255,255,0.9), inset 0 -3px 6px rgba(20,20,20,0.04)`,
			display: 'grid',
			placeItems: 'center',
			...style,
		}}
	>
		<BrandGlyph channel={channel} size={size * 0.54} />
	</div>
);

/** Four-point spark — a neutral, non-anthropomorphic mark for the AI consultant. */
export const Spark: React.FC<IconProps> = ({size, color = '#fff', style}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" style={style}>
		<path
			d="M11 2.5c.5 4.6 3.4 7.5 8 8-4.6.5-7.5 3.4-8 8-.5-4.6-3.4-7.5-8-8 4.6-.5 7.5-3.4 8-8Z"
			fill={color}
		/>
		<path d="M19 15.5c.2 1.6 1.2 2.6 2.8 2.8-1.6.2-2.6 1.2-2.8 2.8-.2-1.6-1.2-2.6-2.8-2.8 1.6-.2 2.6-1.2 2.8-2.8Z" fill={color} opacity={0.75} />
	</svg>
);

/** Check mark with draw-on progress (0..1). */
export const Check: React.FC<IconProps & {progress?: number; strokeWidth?: number}> = ({
	size,
	color = colors.ink,
	progress = 1,
	strokeWidth = 2.6,
	style,
}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
		<path
			d="M5.5 12.5l4.2 4.2L18.5 7.8"
			stroke={color}
			strokeWidth={strokeWidth}
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeDasharray={20}
			strokeDashoffset={20 * (1 - progress)}
		/>
	</svg>
);

/** Lime confirmation badge. */
export const CheckBadge: React.FC<{size: number; progress: number; style?: React.CSSProperties}> = ({size, progress, style}) => (
	<div
		style={{
			width: size,
			height: size,
			borderRadius: size / 2,
			background: colors.lime,
			display: 'grid',
			placeItems: 'center',
			transform: `scale(${0.4 + 0.6 * Math.min(1, progress * 1.4)})`,
			opacity: Math.min(1, progress * 3),
			flexShrink: 0,
			...style,
		}}
	>
		<Check size={size * 0.72} progress={Math.max(0, progress * 1.3 - 0.3)} strokeWidth={3} />
	</div>
);

export const Bell: React.FC<IconProps> = ({size, color = colors.ink, style}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
		<path d="M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15L6 16Z" stroke={color} strokeWidth="1.8" strokeLinejoin="round" />
		<path d="M10 20.5a2.2 2.2 0 0 0 4 0" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
	</svg>
);

export const Plus: React.FC<IconProps> = ({size, color = colors.ink, style}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
		<path d="M12 5v14M5 12h14" stroke={color} strokeWidth="2.4" strokeLinecap="round" />
	</svg>
);

export const PhoneGlyph: React.FC<IconProps> = ({size, color = colors.ink, style}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
		<path
			d="M6.6 3.5h2.6l1.4 4-1.9 1.3a10.5 10.5 0 0 0 6.5 6.5l1.3-1.9 4 1.4v2.6a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.6 5.7a2 2 0 0 1 2-2.2Z"
			stroke={color}
			strokeWidth="1.8"
			strokeLinejoin="round"
		/>
	</svg>
);

export const NoteGlyph: React.FC<IconProps> = ({size, color = colors.ink, style}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
		<rect x="5" y="3.5" width="14" height="17" rx="3" stroke={color} strokeWidth="1.8" />
		<path d="M8.5 9h7M8.5 12.5h7M8.5 16h4" stroke={color} strokeWidth="1.8" strokeLinecap="round" />
	</svg>
);

export const CopyGlyph: React.FC<IconProps> = ({size, color = colors.ink, style}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
		<rect x="8.5" y="8.5" width="11" height="11" rx="2.6" stroke={color} strokeWidth="1.8" />
		<path d="M15.5 8.5V6.6a2 2 0 0 0-2-2H6.6a2 2 0 0 0-2 2v6.9a2 2 0 0 0 2 2h1.9" stroke={color} strokeWidth="1.8" />
	</svg>
);

export const ChevronDown: React.FC<IconProps> = ({size, color = colors.ink, style}) => (
	<svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
		<path d="M7 10l5 5 5-5" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
	</svg>
);

/** Pointer cursor for UI micro-interactions. */
export const Cursor: React.FC<{x: number; y: number; press: number; opacity: number}> = ({x, y, press, opacity}) => (
	<div
		style={{
			position: 'absolute',
			left: x,
			top: y,
			opacity,
			transform: `scale(${1 - press * 0.12})`,
			transformOrigin: '6px 4px',
			filter: 'drop-shadow(0 6px 10px rgba(20,20,20,0.22))',
			pointerEvents: 'none',
		}}
	>
		<div
			style={{
				position: 'absolute',
				left: -34 + 6,
				top: -34 + 4,
				width: 68,
				height: 68,
				borderRadius: 34,
				background: colors.blue,
				opacity: press * 0.18,
				transform: `scale(${0.6 + press * 0.6})`,
			}}
		/>
		<svg width={56} height={56} viewBox="0 0 24 24">
			<path
				d="M5.2 3.6 18.6 12l-6.1 1.3 3.4 6.4-2.6 1.4-3.4-6.4-4.3 4.4Z"
				fill={colors.ink}
				stroke="#fff"
				strokeWidth="1.4"
				strokeLinejoin="round"
			/>
		</svg>
	</div>
);

/** Matte 3D megaphone for the advertising card. */
export const Megaphone3D: React.FC<{size: number}> = ({size}) => {
	const id = useId().replace(/:/g, '');
	return (
		<svg width={size} height={size} viewBox="0 0 120 120">
			<defs>
				<linearGradient id={`body${id}`} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#FFFFFF" />
					<stop offset="0.55" stopColor="#EEF0FF" />
					<stop offset="1" stopColor="#C9D0FB" />
				</linearGradient>
				<linearGradient id={`mouth${id}`} x1="0" y1="0" x2="1" y2="1">
					<stop offset="0" stopColor="#DCE1FF" />
					<stop offset="1" stopColor="#A9B4F7" />
				</linearGradient>
				<linearGradient id={`cap${id}`} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0" stopColor="#F2F4FF" />
					<stop offset="1" stopColor="#B7C0F8" />
				</linearGradient>
				<filter id={`sh${id}`} x="-30%" y="-30%" width="160%" height="160%">
					<feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#0B1A8C" floodOpacity="0.28" />
				</filter>
			</defs>
			<g filter={`url(#sh${id})`} transform="rotate(-14 60 60)">
				<path d="M44 74 L50 96 Q52 102 58 100 L62 98 Q67 96 65 90 L60 75 Z" fill={`url(#cap${id})`} />
				<rect x="18" y="47" width="18" height="28" rx="8" fill={`url(#cap${id})`} />
				<path d="M32 48 L84 24 Q96 19 96 32 L96 90 Q96 103 84 98 L32 74 Z" fill={`url(#body${id})`} />
				<ellipse cx="94" cy="61" rx="9" ry="36" fill={`url(#mouth${id})`} />
				<ellipse cx="95.5" cy="61" rx="5" ry="27" fill="#8E9BF2" opacity="0.55" />
				<path d="M40 50 L82 31" stroke="#fff" strokeWidth="3" strokeLinecap="round" opacity="0.9" />
			</g>
			<path d="M104 40 Q112 46 112 56" stroke={colors.lime} strokeWidth="5" strokeLinecap="round" fill="none" />
			<path d="M106 26 Q120 36 119 54" stroke={colors.lime} strokeWidth="5" strokeLinecap="round" fill="none" opacity="0.7" />
		</svg>
	);
};
