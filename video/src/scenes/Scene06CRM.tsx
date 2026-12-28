import {AbsoluteFill, Easing} from 'remotion';
import {AnimatedText} from '../components/AnimatedText';
import {BrandGlyph, Cursor, Plus, Spark} from '../components/Icons';
import {useFrame} from '../components/Scene';
import {SoftCard} from '../components/SoftCard';
import {StatusChip} from '../components/StatusChip';
import {lead, scene6, statuses} from '../config/content';
import {colors, fontFamily, layout, safe, shadow, type} from '../config/theme';
import {H6, t6} from '../config/timeline';
import {ease, mix, mixRect, prog, seeded, spr, springs} from '../lib/motion';

const CRM = {x: 80, y: 340, w: 920, h: 500, r: 48};
const moduleBase = layout.module;
const moduleOpen = {...moduleBase, y: 904, h: 486};
const COMPLEX = {x: 96, y: 900, w: 888, h: 470};

const CrmCard: React.FC<{frame: number}> = ({frame}) => {
	const a = spr(frame, t6.crm, springs.layout);
	return (
		<SoftCard
			elevation={18}
			background={colors.surface}
			style={{left: CRM.x, top: CRM.y, width: CRM.w, height: CRM.h, borderRadius: CRM.r, fontFamily, opacity: a, transform: `translateY(${(1 - a) * -40}px)`}}
		>
			<div style={{position: 'absolute', left: 36, top: 30, right: 36, display: 'flex', alignItems: 'baseline', justifyContent: 'space-between'}}>
				<div style={{fontSize: 40, fontWeight: 800, color: colors.ink, letterSpacing: '-0.02em'}}>{scene6.crmTitle}</div>
				<div style={{fontSize: 28, fontWeight: 600, color: colors.muted}}>{scene6.crmNote}</div>
			</div>
			<div style={{position: 'absolute', left: 36, right: 36, top: 104, display: 'flex', gap: 18}}>
				{scene6.crmColumns.map((col, ci) => (
					<div key={col} style={{flex: 1, borderRadius: 26, background: '#F1EDE6', padding: '18px 16px', height: 264}}>
						<div style={{fontSize: 26, fontWeight: 700, color: colors.muted, marginBottom: 14}}>{col}</div>
						{Array.from({length: 3 - (ci === 2 ? 1 : 0)}, (_, k) => (
							<div key={k} style={{height: 56, borderRadius: 16, background: colors.white, marginBottom: 12, padding: '12px 14px'}}>
								<div style={{width: `${50 + seeded(ci * 5 + k) * 40}%`, height: 12, borderRadius: 6, background: '#DDD7CC'}} />
								<div style={{width: `${30 + seeded(ci * 7 + k) * 30}%`, height: 10, borderRadius: 5, background: '#ECE7DF', marginTop: 8}} />
							</div>
						))}
					</div>
				))}
			</div>
			<div style={{position: 'absolute', left: 36, right: 36, bottom: 30, display: 'flex', gap: 14}}>
				{scene6.tools.map((tool, i) => {
					const s = spr(frame, t6.tools + i * 3, springs.accent);
					return (
						<div
							key={tool}
							style={{
								padding: '12px 22px',
								borderRadius: 24,
								background: colors.white,
								boxShadow: '0 4px 12px rgba(20,20,20,0.06)',
								fontSize: 28,
								fontWeight: 700,
								color: colors.ink,
								opacity: s,
								transform: `translateY(${(1 - s) * 16}px)`,
							}}
						>
							{tool}
						</div>
					);
				})}
			</div>
		</SoftCard>
	);
};

const ComplexSystem: React.FC<{frame: number}> = ({frame}) => {
	const a = spr(frame, t6.complex, springs.card);
	const strike = prog(frame, t6.simplify - 10, 10, ease.inOut);
	const collapse = prog(frame, t6.simplify + 2, 16, ease.in);
	if (frame < t6.complex || collapse >= 1) return null;
	return (
		<div
			style={{
				position: 'absolute',
				left: COMPLEX.x,
				top: COMPLEX.y,
				width: COMPLEX.w,
				height: COMPLEX.h,
				borderRadius: 30,
				background: '#ECE8E1',
				boxShadow: shadow(30),
				overflow: 'hidden',
				opacity: Math.min(1, a * 2) * (1 - collapse),
				transform: `scale(${mix(0.92, 1, a) * mix(1, 0.6, collapse)}) rotate(${mix(-3, 0, a)}deg)`,
				fontFamily,
				zIndex: 3,
			}}
		>
			<div style={{height: 54, background: '#D9D3C8', display: 'flex', alignItems: 'center', gap: 10, padding: '0 20px'}}>
				{Array.from({length: 9}, (_, i) => (
					<div key={i} style={{width: 30 + seeded(i) * 50, height: 14, borderRadius: 7, background: '#BFB8AB'}} />
				))}
			</div>
			<div style={{display: 'flex', height: COMPLEX.h - 54}}>
				<div style={{width: 150, background: '#E2DDD4', padding: 16}}>
					{Array.from({length: 11}, (_, i) => (
						<div key={i} style={{height: 12, width: `${50 + seeded(i + 30) * 50}%`, borderRadius: 6, background: '#C9C2B5', marginBottom: 20}} />
					))}
				</div>
				<div style={{flex: 1, padding: 16, display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10}}>
					{Array.from({length: 36}, (_, i) => {
						const tile = prog(frame, t6.complex + 2 + (i % 12), 8);
						return <div key={i} style={{height: 50, borderRadius: 10, background: i % 5 === 0 ? '#CFC7BA' : '#DEDAD2', opacity: tile}} />;
					})}
				</div>
			</div>
			<div
				style={{
					position: 'absolute',
					left: 60,
					right: 60,
					top: '50%',
					height: 6,
					borderRadius: 3,
					background: colors.ink,
					transformOrigin: 'left center',
					transform: `rotate(-12deg) scaleX(${strike})`,
				}}
			/>
		</div>
	);
};

export const Scene06CRM: React.FC = () => {
	const f = useFrame();
	const exit = prog(f, t6.exit, H6 - t6.exit, ease.inOut);
	const clear = prog(f, t6.exit, 12, ease.in);
	const reveal = spr(f, t6.simplify + 4, springs.card);
	const openT = prog(f, t6.open + 4, 16, ease.inOut);
	const statusT = prog(f, t6.statusDone, 12, ease.inOut);
	const complement = spr(f, t6.complement, springs.card);
	const moduleRect = mixRect(moduleBase, moduleOpen, openT);
	const cardRect = mixRect(moduleRect, layout.benefitTile, exit);
	const hideModule = (1 - prog(f, t6.complex, 10)) + reveal;

	const clickOpen = Math.sin(Math.PI * prog(f, t6.open, 8, Easing.linear));
	const clickStatus = Math.sin(Math.PI * prog(f, t6.statusMenu + 6, 8, Easing.linear));
	const cursorA = {x: moduleRect.x + 520, y: moduleRect.y + 160};
	const cursorB = {x: moduleRect.x + 668, y: moduleRect.y + 166};
	const toB = prog(f, t6.details + 4, t6.statusMenu - t6.details + 2, ease.camera);
	const cursorIn = prog(f, t6.open - 14, 14, ease.out);
	const cursorX = mix(mix(980, cursorA.x, cursorIn), cursorB.x, toB);
	const cursorY = mix(mix(1460, cursorA.y, cursorIn), cursorB.y, toB);

	return (
		<AbsoluteFill>
			<AbsoluteFill style={{opacity: 1 - clear, transform: `translateY(${-50 * clear}px)`}}>
				<AnimatedText lines={[scene6.headline.join(' ')]} start={t6.headline} mode="words" size={type.h1 - 8} accent={['CRM']} stagger={3} style={{left: safe.x, top: 180}} />
				<CrmCard frame={f} />
				<ComplexSystem frame={f} />
			</AbsoluteFill>

			{/* Complement, not replacement */}
			<div
				style={{
					position: 'absolute',
					left: 540 - 36,
					top: (CRM.y + CRM.h + moduleRect.y) / 2 - 36,
					width: 72,
					height: 72,
					borderRadius: 36,
					background: colors.lime,
					display: 'grid',
					placeItems: 'center',
					boxShadow: '0 10px 24px rgba(140,190,40,0.35)',
					opacity: complement * (1 - clear),
					transform: `scale(${complement * (1 - clear * 0.5)}) rotate(${(1 - complement) * -90}deg)`,
					zIndex: 2,
				}}
			>
				<Plus size={40} />
			</div>

			<SoftCard
				elevation={30 + complement * 10 - exit * 14}
				style={{
					left: cardRect.x,
					top: cardRect.y,
					width: cardRect.w,
					height: cardRect.h,
					borderRadius: cardRect.r,
					fontFamily,
					opacity: Math.min(1, hideModule),
					transform: `scale(${mix(0.96, 1, Math.min(1, hideModule))})`,
					boxShadow: complement > 0 ? `0 0 0 ${3 * complement * (1 - clear)}px rgba(211,248,121,0.9), ${shadow(40 - exit * 14)}` : undefined,
				}}
			>
				<div style={{position: 'absolute', inset: 0, opacity: prog(f, t6.enter, 6) * (1 - prog(f, t6.exit, 8))}}>
					<div style={{position: 'absolute', left: 32, top: 28, right: 32, display: 'flex', alignItems: 'center', gap: 18}}>
						<div style={{width: 64, height: 64, borderRadius: 20, background: colors.blue, display: 'grid', placeItems: 'center'}}>
							<Spark size={36} />
						</div>
						<div style={{fontSize: 34, fontWeight: 800, color: colors.ink, letterSpacing: '-0.02em'}}>{scene6.moduleTitle}</div>
					</div>
					{/* Row: the lead from the story */}
					<div
						style={{
							position: 'absolute',
							left: 24,
							right: 24,
							top: 116,
							height: mix(96, 206, openT),
							borderRadius: 28,
							background: colors.surface,
							boxShadow: `inset 0 0 0 ${2 + clickOpen * 3}px rgba(40,69,245,${0.08 + clickOpen * 0.35})`,
							overflow: 'hidden',
						}}
					>
						<div style={{display: 'flex', alignItems: 'center', gap: 18, height: 96, padding: '0 20px'}}>
							<div style={{width: 60, height: 60, borderRadius: 30, background: colors.blueSoft, color: colors.blue, display: 'grid', placeItems: 'center', fontSize: 28, fontWeight: 800}}>
								{lead.initials}
							</div>
							<div style={{fontSize: 34, fontWeight: 800, color: colors.ink, flex: 1}}>{lead.name}</div>
							<BrandGlyph channel="whatsapp" size={38} />
							<StatusChip
								from={{label: statuses.inWork, tone: 'inWork'}}
								to={{label: statuses.success, tone: 'success'}}
								t={statusT}
								size={26}
								style={{transform: `scale(${1 - clickStatus * 0.06})`}}
							/>
						</div>
						<div style={{display: 'flex', gap: 16, padding: '6px 20px 0', opacity: prog(f, t6.details, 12)}}>
							{lead.fields.slice(2, 4).map((field) => (
								<div key={field.key} style={{flex: 1, borderRadius: 20, background: colors.white, padding: '14px 18px'}}>
									<div style={{fontSize: 24, fontWeight: 600, color: colors.muted}}>{field.label}</div>
									<div style={{fontSize: 30, fontWeight: 800, color: colors.ink}}>{field.value}</div>
								</div>
							))}
						</div>
					</div>
					<div style={{position: 'absolute', left: 24, right: 24, top: 116 + mix(96, 206, openT) + 14, height: 96, borderRadius: 28, display: 'flex', alignItems: 'center', gap: 18, padding: '0 20px'}}>
						<div style={{width: 60, height: 60, borderRadius: 30, background: colors.blueSoft, color: colors.blue, display: 'grid', placeItems: 'center', fontSize: 28, fontWeight: 800}}>М</div>
						<div style={{fontSize: 34, fontWeight: 800, color: colors.ink, flex: 1}}>Марат</div>
						<BrandGlyph channel="instagram" size={38} />
						<StatusChip from={{label: statuses.inWork, tone: 'inWork'}} size={26} />
					</div>
				</div>
			</SoftCard>

			{f >= t6.open - 14 && f < t6.complement + 10 ? (
				<Cursor x={cursorX} y={cursorY} press={Math.max(clickOpen, clickStatus)} opacity={cursorIn * (1 - prog(f, t6.complement, 10))} />
			) : null}
		</AbsoluteFill>
	);
};
