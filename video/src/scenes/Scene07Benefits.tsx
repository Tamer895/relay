import {AbsoluteFill} from 'remotion';
import {AnimatedText} from '../components/AnimatedText';
import {CheckBadge, CopyGlyph, NoteGlyph, PhoneGlyph, Spark} from '../components/Icons';
import {useFrame} from '../components/Scene';
import {SoftCard} from '../components/SoftCard';
import {scene7} from '../config/content';
import {colors, fontFamily, layout, safe, type} from '../config/theme';
import {H6, H7, t7} from '../config/timeline';
import {ease, mix, mixColor, prog, seeded, spr, springs} from '../lib/motion';

const TILE = layout.benefitTile.w;
const ROW_Y = [0, 300, 600].map((dy) => layout.benefitTile.y + dy);
const TEXT_X = layout.benefitTile.x + TILE + 48;

/** Меньше потерь: the message that used to vanish now stays and becomes a lead. */
const SavedMessage: React.FC<{frame: number; start: number}> = ({frame, start}) => {
	const solid = prog(frame, start + 4, 12, ease.inOut);
	const toLead = prog(frame, start + 16, 16, ease.inOut);
	const w = mix(160, 150, toLead);
	const h = mix(56, 124, toLead);
	return (
		<>
			<div
				style={{
					position: 'absolute',
					left: TILE / 2 - w / 2,
					top: TILE / 2 - h / 2,
					width: w,
					height: h,
					borderRadius: mix(28, 24, toLead),
					background: mixColor('#F5F2EC', '#FFFFFF', solid),
					border: `3px ${solid < 0.5 ? 'dashed' : 'solid'} ${solid < 0.5 ? 'rgba(20,20,20,0.25)' : 'rgba(40,69,245,0.18)'}`,
					boxShadow: `0 ${8 * solid}px ${18 * solid}px rgba(20,20,20,0.1)`,
					opacity: mix(0.45, 1, solid),
					padding: '14px 16px',
					boxSizing: 'border-box',
				}}
			>
				<div style={{width: mix(70, 60, toLead), height: 12, borderRadius: 6, background: mixColor('#D8D2C7', '#2845F5', toLead)}} />
				<div style={{width: 90, height: 10, borderRadius: 5, background: '#E3DED5', marginTop: 12, opacity: toLead}} />
				<div style={{width: 70, height: 10, borderRadius: 5, background: '#E3DED5', marginTop: 10, opacity: toLead}} />
			</div>
			<CheckBadge size={52} progress={prog(frame, start + 24, 12)} style={{position: 'absolute', left: TILE / 2 + 48, top: TILE / 2 - 86}} />
		</>
	);
};

/** Меньше рутины: three manual actions merge into one automated step. */
const MergedActions: React.FC<{frame: number; start: number}> = ({frame, start}) => {
	const merge = prog(frame, start + 6, 16, ease.inOut);
	const auto = spr(frame, start + 18, springs.accent);
	const icons = [PhoneGlyph, NoteGlyph, CopyGlyph];
	const from = [
		{x: 52, y: 62},
		{x: 110, y: 150},
		{x: 168, y: 62},
	];
	return (
		<>
			{icons.map((Icon, i) => (
				<div
					key={i}
					style={{
						position: 'absolute',
						left: mix(from[i].x, TILE / 2, merge) - 34,
						top: mix(from[i].y, TILE / 2, merge) - 34,
						width: 68,
						height: 68,
						borderRadius: 34,
						background: '#F1EDE6',
						display: 'grid',
						placeItems: 'center',
						opacity: 1 - prog(frame, start + 18, 6),
						transform: `scale(${1 - merge * 0.3})`,
					}}
				>
					<Icon size={36} color={colors.muted} />
				</div>
			))}
			<div
				style={{
					position: 'absolute',
					left: TILE / 2 - 50,
					top: TILE / 2 - 50,
					width: 100,
					height: 100,
					borderRadius: 50,
					background: colors.lime,
					display: 'grid',
					placeItems: 'center',
					opacity: auto,
					transform: `scale(${auto})`,
					boxShadow: '0 12px 26px rgba(140,190,40,0.35)',
				}}
			>
				<Spark size={52} color={colors.ink} />
			</div>
		</>
	);
};

/** Больше контроля: scattered cards line up into a structured chart. */
const AssembledChart: React.FC<{frame: number; start: number}> = ({frame, start}) => {
	const bars = [70, 110, 90, 140];
	return (
		<>
			{bars.map((h, i) => {
				const p = spr(frame, start + 4 + i * 2, springs.card);
				const sx = 30 + seeded(i + 11) * 140;
				const sy = 30 + seeded(i + 21) * 120;
				const tx = 40 + i * 38;
				const ty = 180 - h;
				return (
					<div
						key={i}
						style={{
							position: 'absolute',
							left: mix(sx, tx, p),
							top: mix(sy, ty, p),
							width: 28,
							height: mix(40, h, p),
							borderRadius: 10,
							background: i === 3 ? colors.blue : mixColor('#D8D2C7', '#9AA8FF', p),
							transform: `rotate(${(1 - p) * (seeded(i) - 0.5) * 60}deg)`,
						}}
					/>
				);
			})}
			<div style={{position: 'absolute', left: 30, right: 30, top: 186, height: 4, borderRadius: 2, background: colors.ink, opacity: prog(frame, start + 12, 10), transformOrigin: 'left', transform: `scaleX(${prog(frame, start + 12, 12)})`}} />
		</>
	);
};

const metaphors = [SavedMessage, MergedActions, AssembledChart];

export const Scene07Benefits: React.FC = () => {
	const f = useFrame();
	const collapse = prog(f, t7.collapse, H7 - t7.collapse, ease.inOut);
	const summary = prog(f, t7.summary, 14);

	return (
		<AbsoluteFill>
			<AnimatedText
				lines={[scene7.eyebrow]}
				start={t7.eyebrow}
				mode="tracking"
				size={type.label + 4}
				weight={700}
				color={colors.muted}
				letterSpacing={-0.01}
				exitAt={t7.collapse}
				style={{left: safe.x, top: 186}}
			/>

			{scene7.rows.map((row, i) => {
				const start = t7.rows[i];
				// The first tile is already in place: the lead module from scene 06 landed in it.
				const tileIn = i === 0 ? 1 : spr(f, start - 2, springs.card);
				const tileFrom = i === 0 ? H6 : start - 2;
				const next = t7.rows[i + 1];
				const dim = next === undefined ? 0 : prog(f, next, 10) * (1 - summary);
				const Metaphor = metaphors[i];
				const toCenter = {x: 540 - (safe.x + TILE / 2), y: 640 - (ROW_Y[i] + TILE / 2)};
				return (
					<div key={i} style={{position: 'absolute', inset: 0, opacity: 1 - dim * 0.55}}>
						{f >= tileFrom ? (
							<SoftCard
								elevation={26}
								style={{
									left: layout.benefitTile.x,
									top: ROW_Y[i],
									width: TILE,
									height: TILE,
									borderRadius: layout.benefitTile.r,
									opacity: Math.min(1, tileIn * 2) * (1 - prog(f, t7.collapse + 6, 10)),
									transform: `translate(${toCenter.x * collapse}px, ${toCenter.y * collapse}px) scale(${mix(0.7, 1, tileIn) * mix(1, 0.6, collapse)}) rotate(${(1 - tileIn) * -8}deg)`,
								}}
							>
								<div style={{position: 'absolute', inset: 0, opacity: prog(f, start - 4, 8)}}>
									<Metaphor frame={f} start={start} />
								</div>
							</SoftCard>
						) : null}
						<AnimatedText
							lines={[row.lead, row.accent]}
							start={start}
							mode="mask"
							size={type.h2 + 4}
							accent={[row.accent]}
							stagger={2}
							duration={14}
							lineHeight={1}
							exitAt={t7.collapse - 8}
							exitDuration={8}
							style={{left: TEXT_X, top: ROW_Y[i] + 10}}
						/>
					</div>
				);
			})}

			{scene7.chips.map((chip, i) => {
				const a = spr(f, t7.chips[i], springs.card);
				return (
					<div
						key={chip}
						style={{
							position: 'absolute',
							left: safe.x,
							top: 1222 + i * 96,
							display: 'flex',
							alignItems: 'center',
							gap: 16,
							padding: '12px 30px 12px 14px',
							borderRadius: 40,
							background: colors.white,
							boxShadow: '0 10px 26px rgba(20,20,20,0.07)',
							fontFamily,
							fontSize: 34,
							fontWeight: 700,
							color: colors.ink,
							opacity: a * (1 - prog(f, t7.collapse, 10)),
							transform: `translateX(${(1 - a) * -30}px)`,
						}}
					>
						<CheckBadge size={48} progress={prog(f, t7.chips[i] + 4, 12)} />
						{chip}
					</div>
				);
			})}
		</AbsoluteFill>
	);
};
