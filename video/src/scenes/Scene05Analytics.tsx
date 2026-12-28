import {AbsoluteFill, Easing} from 'remotion';
import {BrandGlyph} from '../components/Icons';
import {LeadRowContent} from '../components/LeadRow';
import {useFrame} from '../components/Scene';
import {SoftCard} from '../components/SoftCard';
import {type ChipTone} from '../components/StatusChip';
import {scene5, statuses, type StatusKind} from '../config/content';
import {colors, fontFamily, layout, safe, type} from '../config/theme';
import {H5, t5} from '../config/timeline';
import {ease, mix, mixRect, prog, spr, springs} from '../lib/motion';

const panel = layout.panel;
const row0 = layout.panelRow0;
const ROW_STEP = row0.h + 10;
const channelOrder = ['instagram', 'whatsapp', 'telegram'] as const;

const accentTimes = [t5.accentAll, t5.accentSources, t5.accentStatus, t5.accentAnalytics];

/** Big kinetic accent word; each swap rolls the previous word up through a mask. */
const AccentSlot: React.FC<{frame: number}> = ({frame}) => (
	<div style={{position: 'absolute', left: safe.x, top: 232, height: 118, width: 920, overflow: 'hidden'}}>
		{scene5.accents.map((word, i) => {
			const inP = i === 0 ? prog(frame, accentTimes[i], 14, ease.out) : prog(frame, accentTimes[i], 12, ease.inOut);
			const next = accentTimes[i + 1];
			const outP = next === undefined ? prog(frame, t5.compress, 12, ease.in) : prog(frame, next, 12, ease.inOut);
			if (inP <= 0 || outP >= 1) return null;
			return (
				<div
					key={word}
					style={{
						position: 'absolute',
						left: 0,
						top: 0,
						fontFamily,
						fontSize: type.h1 - 8,
						fontWeight: 800,
						letterSpacing: '-0.04em',
						lineHeight: '118px',
						color: i === 3 ? colors.blue : colors.ink,
						transform: `translateY(${(1 - inP) * 100 - outP * 100}%)`,
						whiteSpace: 'nowrap',
					}}
				>
					{word}
				</div>
			);
		})}
	</div>
);

const toneOf = (s: StatusKind): ChipTone => s;

export const Scene05Analytics: React.FC = () => {
	const f = useFrame();
	const pull = prog(f, t5.panel, 30, ease.camera);
	const compress = prog(f, t5.compress, H5 - t5.compress, ease.inOut);
	const toAnalytics = prog(f, t5.accentAnalytics - 2, 18, ease.inOut);
	const sourcesFocus = prog(f, t5.accentSources, 10) * (1 - prog(f, t5.accentStatus, 10));
	const statusFocus = prog(f, t5.accentStatus, 10) * (1 - prog(f, t5.accentAnalytics, 10));
	const sweep = prog(f, t5.rowsSweep - 4, 26, Easing.linear);

	const grow = prog(f, t5.panel, 24, ease.camera);
	const panelRect = mixRect(mixRect(row0, panel, grow), layout.module, compress);
	const contentOut = prog(f, t5.compress + 4, H5 - t5.compress - 4, ease.in);
	const chromeIn = prog(f, t5.panel + 12, 12);

	return (
		<AbsoluteFill>
			<div
				style={{
					position: 'absolute',
					left: safe.x,
					top: 176,
					fontFamily,
					fontSize: type.label,
					fontWeight: 700,
					color: colors.muted,
					letterSpacing: '-0.01em',
					opacity: prog(f, t5.eyebrow, 12) * (1 - contentOut),
					transform: `translateY(${(1 - prog(f, t5.eyebrow, 14)) * 16}px)`,
				}}
			>
				{scene5.eyebrow}
			</div>
			<AccentSlot frame={f} />

			<div
				style={{
					position: 'absolute',
					inset: 0,
					transformOrigin: `${row0.x + row0.w / 2}px ${row0.y + row0.h / 2}px`,
					transform: `scale(${mix(layout.panelRowZoom, 1, pull)})`,
				}}
			>
				<SoftCard
					elevation={30}
					style={{
						left: panelRect.x,
						top: panelRect.y,
						width: panelRect.w,
						height: panelRect.h,
						borderRadius: panelRect.r,
						fontFamily,
					}}
				>
					<div style={{position: 'absolute', inset: 0, opacity: 1 - contentOut}}>
						{/* Panel header */}
						<div style={{position: 'absolute', left: 36, top: 34, right: 36, display: 'flex', alignItems: 'center', justifyContent: 'space-between', opacity: chromeIn}}>
							<div style={{fontSize: 48, fontWeight: 800, letterSpacing: '-0.03em', color: colors.ink}}>{scene5.panelTitle}</div>
							<div style={{display: 'flex', gap: 12}}>
								{channelOrder.map((c, i) => {
									const a = spr(f, t5.sourceChips + i * 3, springs.accent);
									return (
										<div
											key={c}
											style={{
												width: 64,
												height: 64,
												borderRadius: 20,
												background: colors.surface,
												boxShadow: 'inset 0 0 0 2px rgba(20,20,20,0.06)',
												display: 'grid',
												placeItems: 'center',
												opacity: a,
												transform: `scale(${mix(0.5, 1, a)})`,
											}}
										>
											<BrandGlyph channel={c} size={36} />
										</div>
									);
								})}
							</div>
						</div>
						<div style={{position: 'absolute', left: 36, top: 122, display: 'flex', gap: 12, opacity: prog(f, t5.panel + 8, 12) * (1 - toAnalytics)}}>
							{scene5.tabs.map((tab, i) => (
								<div
									key={tab}
									style={{
										padding: '12px 26px',
										borderRadius: 26,
										fontSize: 30,
										fontWeight: 700,
										background: i === 0 ? colors.ink : '#F1EDE6',
										color: i === 0 ? colors.white : colors.muted,
									}}
								>
									{tab}
								</div>
							))}
						</div>

						{/* Leads list */}
						<div style={{position: 'absolute', inset: 0, opacity: 1 - toAnalytics, transform: `translateX(${-toAnalytics * 80}px)`}}>
							{scene5.rows.map((row, i) => {
								const a = i === 0 ? 1 : spr(f, t5.panel + 8 + i * 3, springs.card);
								const top = row0.y - panelRect.y + i * ROW_STEP;
								const sweepHit = Math.sin(Math.PI * Math.min(1, Math.max(0, sweep * 6 - i)));
								const change = i === scene5.statusChangeRow ? prog(f, t5.statusChange, 12, ease.inOut) : 0;
								const dim = 1 - 0.55 * Math.max(sourcesFocus, statusFocus);
								return (
									<div
										key={row.name}
										style={{
											position: 'absolute',
											left: row0.x - panelRect.x,
											top,
											width: row0.w,
											height: row0.h,
											borderRadius: row0.r,
											background: i === 0 ? colors.surface : 'transparent',
											boxShadow: `inset 0 0 0 ${2 + sweepHit * 2}px rgba(40,69,245,${0.05 + sweepHit * 0.3})`,
											display: 'flex',
											alignItems: 'center',
											padding: '0 24px',
											gap: 22,
											opacity: a,
											transform: `translateY(${(1 - a) * 30}px)`,
										}}
									>
										<LeadRowContent
											initials={row.initials}
											name={row.name}
											manager={row.manager}
											channel={row.channel}
											status={{label: statuses[row.status], tone: toneOf(row.status)}}
											statusTo={change > 0 ? {label: statuses.inWork, tone: 'inWork'} : undefined}
											statusT={change}
											dim={dim}
											channelFocus={sourcesFocus}
											statusFocus={statusFocus}
										/>
									</div>
								);
							})}
						</div>

						{/* Analytics view */}
						<div style={{position: 'absolute', left: 36, right: 36, top: 130, bottom: 36, opacity: toAnalytics, transform: `translateX(${(1 - toAnalytics) * 80}px)`}}>
							<AnalyticsCard title={scene5.analytics.sources} top={0} height={300}>
								{channelOrder.map((c, i) => {
									const w = [0.64, 0.88, 0.42][i] * prog(f, t5.bars[0] + i * 3, 20, ease.out);
									return (
										<div key={c} style={{display: 'flex', alignItems: 'center', gap: 18, marginTop: 20}}>
											<BrandGlyph channel={c} size={40} />
											<div style={{flex: 1, height: 30, borderRadius: 15, background: '#F1EDE6'}}>
												<div style={{width: `${w * 100}%`, height: '100%', borderRadius: 15, background: i === 1 ? colors.blue : '#9AA8FF'}} />
											</div>
										</div>
									);
								})}
							</AnalyticsCard>
							<AnalyticsCard title={scene5.analytics.stages} top={322} height={190}>
								<div style={{display: 'flex', height: 36, borderRadius: 18, overflow: 'hidden', marginTop: 22, background: '#F1EDE6'}}>
									{[colors.blueSoft, colors.blue, colors.lime].map((c, i) => (
										<div key={c} style={{width: `${[34, 38, 28][i] * prog(f, t5.bars[1] + i * 3, 18, ease.out)}%`, background: c}} />
									))}
								</div>
								<div style={{display: 'flex', gap: 26, marginTop: 16, fontSize: 26, fontWeight: 600, color: colors.muted}}>
									{scene5.analytics.stageLabels.map((l, i) => (
										<div key={l} style={{display: 'flex', alignItems: 'center', gap: 8}}>
											<div style={{width: 16, height: 16, borderRadius: 8, background: [colors.blueSoft, colors.blue, colors.lime][i]}} />
											{l}
										</div>
									))}
								</div>
							</AnalyticsCard>
							<AnalyticsCard title={scene5.analytics.managers} top={534} height={278}>
								<div style={{display: 'flex', alignItems: 'flex-end', gap: 40, height: 150, marginTop: 14, paddingLeft: 8}}>
									{scene5.analytics.managerNames.map((name, i) => (
										<div key={name} style={{display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10, width: 150}}>
											<div style={{height: 110, display: 'flex', alignItems: 'flex-end'}}>
												<div
													style={{
														width: 64,
														height: [96, 74, 58][i] * prog(f, t5.bars[2] + i * 3, 18, ease.out) + 6,
														borderRadius: 16,
														background: i === 0 ? colors.ink : '#CFC8BC',
													}}
												/>
											</div>
											<div style={{fontSize: 26, fontWeight: 600, color: colors.muted}}>{name}</div>
										</div>
									))}
								</div>
							</AnalyticsCard>
						</div>
					</div>
				</SoftCard>
			</div>
		</AbsoluteFill>
	);
};

const AnalyticsCard: React.FC<{title: string; top: number; height: number; children: React.ReactNode}> = ({title, top, height, children}) => (
	<div
		style={{
			position: 'absolute',
			left: 0,
			right: 0,
			top,
			height,
			borderRadius: 34,
			background: colors.surface,
			boxShadow: 'inset 0 0 0 2px rgba(20,20,20,0.05)',
			padding: '26px 30px',
		}}
	>
		<div style={{fontSize: 32, fontWeight: 800, color: colors.ink, letterSpacing: '-0.02em'}}>{title}</div>
		{children}
	</div>
);
