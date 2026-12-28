import {lead} from '../config/content';
import {colors, fontFamily, type Rect} from '../config/theme';
import {mix} from '../lib/motion';
import {BrandGlyph, CheckBadge} from './Icons';
import {SoftCard} from './SoftCard';
import {StatusChip, type ChipTone} from './StatusChip';

export const LEAD_PAD = 44;
export const LEAD_HEADER = 184;
export const LEAD_ROW = 104;

/** Canvas-space rectangle of a field row's value, used to fly data into place. */
export const leadFieldAnchor = (card: Rect, index: number) => ({
	x: card.x + LEAD_PAD,
	y: card.y + LEAD_HEADER + index * LEAD_ROW + 30,
});

type LeadCardProps = {
	rect: Rect;
	elevation?: number;
	/** Per-field 0..1: value reveal. */
	fill: number[];
	/** Per-field 0..1: check badge. */
	checks: number[];
	/** Per-field 0..1: lime flash on the row (e.g. "already collected"). */
	flash?: number[];
	nameReveal: number;
	status: {from: {label: string; tone: ChipTone}; to?: {label: string; tone: ChipTone}; t: number};
	buttonPress?: number;
	buttonReveal?: number;
	glow?: number;
	contentOpacity?: number;
	skeletonReveal?: number;
	rotateX?: number;
	style?: React.CSSProperties;
};

/** The hero object: a structured lead assembled from the conversation. */
export const LeadCard: React.FC<LeadCardProps> = ({
	rect,
	elevation = 40,
	fill,
	checks,
	flash = [],
	nameReveal,
	status,
	buttonPress = 0,
	buttonReveal = 1,
	glow = 0,
	contentOpacity = 1,
	skeletonReveal = 1,
	rotateX = 0,
	style,
}) => {
	return (
		<SoftCard
			elevation={elevation}
			rotateX={rotateX}
			style={{
				left: rect.x,
				top: rect.y,
				width: rect.w,
				height: rect.h,
				borderRadius: rect.r,
				fontFamily,
				boxShadow: glow > 0 ? `0 0 0 ${4 * glow}px rgba(211,248,121,${0.9 * glow}), 0 30px 80px rgba(140,190,40,${0.25 * glow})` : undefined,
				...style,
			}}
		>
			<div style={{position: 'absolute', inset: 0, opacity: contentOpacity}}>
				{/* Header */}
				<div style={{position: 'absolute', left: LEAD_PAD, top: LEAD_PAD, right: LEAD_PAD, height: 100, display: 'flex', alignItems: 'center', gap: 26}}>
					<div
						style={{
							width: 96,
							height: 96,
							borderRadius: 48,
							background: colors.blueSoft,
							color: colors.blue,
							display: 'grid',
							placeItems: 'center',
							fontSize: 42,
							fontWeight: 800,
							transform: `scale(${mix(0.6, 1, nameReveal)})`,
							opacity: nameReveal,
						}}
					>
						{lead.initials}
					</div>
					<div style={{flex: 1, opacity: nameReveal, transform: `translateX(${(1 - nameReveal) * 20}px)`}}>
						<div style={{fontSize: 52, fontWeight: 800, letterSpacing: '-0.03em', color: colors.ink, lineHeight: 1.05}}>{lead.name}</div>
						<div style={{display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, fontSize: 30, fontWeight: 600, color: colors.muted}}>
							<BrandGlyph channel="whatsapp" size={30} />
							{lead.channelLabel}
						</div>
					</div>
					<StatusChip from={status.from} to={status.to} t={status.t} size={30} />
				</div>
				<div style={{position: 'absolute', left: LEAD_PAD, right: LEAD_PAD, top: LEAD_HEADER - 22, height: 2, background: colors.line}} />
				{/* Fields */}
				{lead.fields.map((field, i) => {
					const f = fill[i] ?? 0;
					const fl = flash[i] ?? 0;
					return (
						<div
							key={field.key}
							style={{
								position: 'absolute',
								left: LEAD_PAD - 18,
								right: LEAD_PAD - 18,
								top: LEAD_HEADER + i * LEAD_ROW - 6,
								height: LEAD_ROW - 8,
								borderRadius: 24,
								background: `rgba(211,248,121,${0.55 * fl})`,
								padding: '0 18px',
								display: 'flex',
								alignItems: 'center',
							}}
						>
							<div style={{flex: 1}}>
								<div style={{fontSize: 26, fontWeight: 600, color: colors.muted, letterSpacing: '0.01em', opacity: skeletonReveal}}>
									{field.label}
								</div>
								<div style={{position: 'relative', height: 50, marginTop: 4}}>
									<div
										style={{
											position: 'absolute',
											top: 12,
											left: 0,
											width: 220 + ((i * 97) % 180),
											height: 26,
											borderRadius: 13,
											background: '#EEEAE3',
											opacity: skeletonReveal * (1 - Math.min(1, f * 2)),
										}}
									/>
									<div
										style={{
											position: 'absolute',
											top: 0,
											left: 0,
											fontSize: 40,
											fontWeight: 700,
											letterSpacing: '-0.02em',
											color: colors.ink,
											whiteSpace: 'nowrap',
											clipPath: `inset(-10% ${(1 - f) * 100}% -10% 0)`,
											transform: `translateX(${(1 - f) * 12}px)`,
										}}
									>
										{field.value}
									</div>
								</div>
							</div>
							<CheckBadge size={50} progress={checks[i] ?? 0} />
						</div>
					);
				})}
				{/* Action */}
				<div
					style={{
						position: 'absolute',
						left: LEAD_PAD,
						right: LEAD_PAD,
						bottom: LEAD_PAD - 4,
						height: 96,
						borderRadius: 30,
						background: colors.ink,
						color: colors.white,
						display: 'grid',
						placeItems: 'center',
						fontSize: 36,
						fontWeight: 700,
						letterSpacing: '-0.01em',
						opacity: buttonReveal,
						transform: `translateY(${(1 - buttonReveal) * 24}px) scale(${1 - buttonPress * 0.035})`,
						boxShadow: `0 ${14 - buttonPress * 10}px ${30 - buttonPress * 16}px rgba(20,20,20,0.22)`,
					}}
				>
					{lead.takeAction}
				</div>
			</div>
		</SoftCard>
	);
};
