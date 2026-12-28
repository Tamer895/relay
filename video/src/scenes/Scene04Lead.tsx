import {AbsoluteFill, Easing} from 'remotion';
import {AnimatedText} from '../components/AnimatedText';
import {FactChip, factTrayCell} from '../components/FactChip';
import {Bell, CheckBadge, Cursor} from '../components/Icons';
import {LEAD_PAD, LeadCard, leadFieldAnchor} from '../components/LeadCard';
import {LeadRowContent} from '../components/LeadRow';
import {useFrame} from '../components/Scene';
import {facts, lead, scene4, scene5, statuses} from '../config/content';
import {colors, fontFamily, layout, safe, shadow, type, zoomRect} from '../config/theme';
import {H4, t4} from '../config/timeline';
import {drift, ease, mix, mixRect, prog, seeded, spr, springs} from '../lib/motion';

const card = layout.leadCard;
const heroRow = scene5.rows[0];

const fragments = [
	{text: 'Сколько стоит?', x: 150, y: 640},
	{text: 'под ключ', x: 660, y: 700},
	{text: 'к концу месяца', x: 120, y: 900},
	{text: 'До 500 тысяч', x: 620, y: 960},
	{text: 'у других дешевле…', x: 200, y: 1150},
	{text: 'Да, Алина', x: 700, y: 1220},
	{text: '+7 701 123 45 67', x: 330, y: 1320},
];

const fieldStart = (key: string) => t4.fields[key as keyof typeof t4.fields];

/** Rows that the manager would otherwise have to ask about again. */
const questionRows = [2, 3, 0];

export const Scene04Lead: React.FC = () => {
	const f = useFrame();
	const cardIn = spr(f, t4.absorb + 6, springs.layout);
	const ready = prog(f, t4.ready, 14, ease.inOut);
	const readyPulse = Math.sin(Math.PI * prog(f, t4.ready, 24, Easing.linear));
	const received = Math.sin(Math.PI * prog(f, t4.manager + 4, 16, Easing.linear));
	const toRow = prog(f, t4.toRow, H4 - t4.toRow, ease.inOut);
	const press = Math.sin(Math.PI * prog(f, t4.click - 2, 9, Easing.linear));
	const inWork = prog(f, t4.click + 3, 12, ease.inOut);

	const fill = lead.fields.map((field) => prog(f, fieldStart(field.key) + 2, 14, ease.out));
	const checks = lead.fields.map((field) => prog(f, fieldStart(field.key) + 10, 12));
	const flash = lead.fields.map((_, i) => {
		const q = questionRows.indexOf(i);
		return q === -1 ? 0 : Math.sin(Math.PI * prog(f, t4.strike + q * 4, 18, Easing.linear));
	});

	const status =
		f < t4.click
			? {from: {label: lead.statusNew, tone: 'new' as const}, to: {label: lead.statusReady, tone: 'ready' as const}, t: ready}
			: {from: {label: lead.statusReady, tone: 'ready' as const}, to: {label: lead.statusInWork, tone: 'inWork' as const}, t: inWork};

	const rowTarget = zoomRect(layout.panelRow0, layout.panelRowZoom);
	const rect = mixRect(card, rowTarget, toRow);
	const rowScale = rect.w / layout.panelRow0.w;
	const rowContent = prog(f, t4.toRow + 3, 9);
	const cardScale = mix(0.86, 1, cardIn) * (1 - received * 0.02) * (1 + readyPulse * 0.015);
	const managerIn = spr(f, t4.manager, springs.card);
	const othersOut = prog(f, t4.toRow - 4, 12, ease.in);

	const buttonCenter = {x: card.x + card.w / 2, y: card.y + card.h - LEAD_PAD - 48};
	const cursorIn = prog(f, t4.cursor, t4.click - t4.cursor, ease.camera);
	const cursorX = mix(940, buttonCenter.x + 40, cursorIn);
	const cursorY = mix(1500, buttonCenter.y - 6, cursorIn);

	return (
		<AbsoluteFill>
			<AnimatedText
				lines={[scene4.headline.join(' ')]}
				start={t4.headline}
				mode="mask"
				size={type.h1 - 6}
				accent={['заявка']}
				accentColor={colors.blue}
				exitAt={t4.manager - 6}
				style={{left: safe.x, top: 176}}
			/>

			{/* Unstructured conversation fragments */}
			{fragments.map((fr, i) => {
				const appear = prog(f, t4.build + i * 2, 12);
				const pull = prog(f, t4.absorb - 6 + i * 1.5, 18, ease.in);
				const cx = card.x + card.w / 2;
				const cy = card.y + card.h / 2;
				const x = mix(fr.x + drift(f, i, 10, 90), cx - 120, pull);
				const y = mix(fr.y + drift(f, i + 3, 8, 110), cy - 30, pull);
				return (
					<div
						key={i}
						style={{
							position: 'absolute',
							left: x,
							top: y,
							padding: '14px 24px',
							borderRadius: 26,
							borderBottomLeftRadius: 8,
							background: i % 3 === 1 ? colors.blueSoft : colors.white,
							color: colors.muted,
							fontFamily,
							fontSize: 30,
							fontWeight: 600,
							whiteSpace: 'nowrap',
							boxShadow: shadow(10),
							opacity: appear * (1 - pull) * 0.95,
							transform: `rotate(${(seeded(i) - 0.5) * 16 * (1 - pull)}deg) scale(${mix(1, 0.4, pull)})`,
						}}
					>
						{fr.text}
					</div>
				);
			})}

			{/* Manager workspace header */}
			<div
				style={{
					position: 'absolute',
					left: safe.x,
					top: 186,
					width: 1080 - safe.x * 2,
					height: 120,
					borderRadius: 40,
					background: colors.white,
					boxShadow: shadow(20),
					display: 'flex',
					alignItems: 'center',
					padding: '0 30px',
					gap: 22,
					fontFamily,
					opacity: Math.min(1, managerIn * 2) * (1 - othersOut),
					transform: `translateY(${(1 - managerIn) * -40}px)`,
				}}
			>
				<div style={{width: 72, height: 72, borderRadius: 36, background: colors.ink, color: colors.white, display: 'grid', placeItems: 'center', fontSize: 32, fontWeight: 800}}>
					{scene4.managerName[0]}
				</div>
				<div style={{flex: 1}}>
					<div style={{fontSize: 26, fontWeight: 600, color: colors.muted}}>{scene4.managerTitle}</div>
					<div style={{fontSize: 36, fontWeight: 800, color: colors.ink, letterSpacing: '-0.02em'}}>{scene4.managerName}</div>
				</div>
				<div
					style={{
						display: 'flex',
						alignItems: 'center',
						gap: 12,
						padding: '12px 22px',
						borderRadius: 30,
						background: colors.lime,
						fontSize: 30,
						fontWeight: 700,
						color: colors.ink,
						opacity: prog(f, t4.manager + 6, 10),
						transform: `translateX(${(1 - prog(f, t4.manager + 6, 14)) * 40}px)`,
					}}
				>
					{scene4.notification}
				</div>
				<div style={{position: 'relative', transform: `rotate(${Math.sin(f / 1.6) * 14 * received}deg)`, transformOrigin: '50% 10%'}}>
					<Bell size={52} />
					<div style={{position: 'absolute', right: 2, top: 2, width: 16, height: 16, borderRadius: 8, background: colors.blue, opacity: prog(f, t4.manager + 4, 6)}} />
				</div>
			</div>

			{/* Questions the manager no longer needs to ask */}
			{f >= t4.questions
				? (() => {
						const done = prog(f, t4.strike + 14, 12, ease.inOut);
						return (
							<>
								<div style={{position: 'absolute', left: safe.x, right: safe.x, top: 360, display: 'flex', gap: 16, justifyContent: 'center', opacity: 1 - done}}>
									{scene4.questions.map((q, i) => {
										const a = spr(f, t4.questions + i * 3, springs.card);
										const strike = prog(f, t4.strike + i * 4, 9);
										return (
											<div
												key={q}
												style={{
													position: 'relative',
													padding: '16px 24px',
													borderRadius: 28,
													border: '2px dashed rgba(20,20,20,0.22)',
													fontFamily,
													fontSize: 30,
													fontWeight: 600,
													color: colors.muted,
													whiteSpace: 'nowrap',
													opacity: a,
													transform: `translateY(${(1 - a) * 20}px) scale(${1 - done * 0.2})`,
												}}
											>
												{q}
												<div style={{position: 'absolute', left: 18, right: 18, top: '50%', height: 3, borderRadius: 2, background: colors.ink, transformOrigin: 'left', transform: `scaleX(${strike})`}} />
											</div>
										);
									})}
								</div>
								<div
									style={{
										position: 'absolute',
										left: 540,
										top: 356,
										display: 'flex',
										alignItems: 'center',
										gap: 14,
										padding: '14px 30px 14px 16px',
										borderRadius: 40,
										background: colors.limeSoft,
										fontFamily,
										fontSize: 34,
										fontWeight: 700,
										color: colors.ink,
										opacity: done * (1 - othersOut),
										transform: `translateX(-50%) scale(${mix(0.8, 1, done)})`,
									}}
								>
									<CheckBadge size={48} progress={done} />
									{scene4.questionsDone}
								</div>
							</>
						);
					})()
				: null}

			{f >= t4.absorb - 4 ? (
				<LeadCard
					rect={rect}
					elevation={mix(44, 12, toRow) + readyPulse * 12}
					fill={fill}
					checks={checks}
					flash={flash}
					nameReveal={prog(f, t4.name, 14)}
					status={status}
					buttonPress={press}
					buttonReveal={prog(f, t4.ready + 6, 14)}
					glow={readyPulse}
					contentOpacity={1 - prog(f, t4.toRow, 8)}
					skeletonReveal={prog(f, t4.absorb + 8, 14)}
					style={{
						opacity: Math.min(1, cardIn * 2.5),
						transform: `scale(${toRow > 0 ? 1 : cardScale})`,
						transformOrigin: '50% 40%',
					}}
				/>
			) : null}

			{/* The card becomes the first row of the manager's list */}
			{rowContent > 0 ? (
				<div
					style={{
						position: 'absolute',
						left: rect.x,
						top: rect.y + (rect.h - layout.panelRow0.h * rowScale) / 2,
						width: layout.panelRow0.w,
						height: layout.panelRow0.h,
						display: 'flex',
						alignItems: 'center',
						padding: '0 24px',
						gap: 22,
						boxSizing: 'border-box',
						fontFamily,
						opacity: rowContent,
						transform: `scale(${rowScale})`,
						transformOrigin: '0 0',
					}}
				>
					<LeadRowContent
						initials={heroRow.initials}
						name={heroRow.name}
						manager={heroRow.manager}
						channel={heroRow.channel}
						status={{label: statuses[heroRow.status], tone: heroRow.status}}
					/>
				</div>
			) : null}

			{/* Data chips fly from the tray into their fields */}
			{facts.map((fact, i) => {
				const fieldIndex = lead.fields.findIndex((fl) => fl.key === fact.key);
				const start = fieldStart(fact.key);
				const travel = prog(f, start - 10, 14, ease.inOut);
				if (travel >= 1) return null;
				const tray = factTrayCell(i);
				const anchor = leadFieldAnchor(card, fieldIndex);
				const lift = Math.sin(Math.PI * travel) * 40;
				return (
					<FactChip
						key={fact.key}
						label={fact.label}
						value={fact.value}
						style={{
							left: mix(tray.x, anchor.x - 18, travel),
							top: mix(tray.y, anchor.y - 30, travel) - lift,
							width: tray.w,
							height: tray.h,
							opacity: 1 - prog(f, start - 2, 6),
							transform: `scale(${1 - travel * 0.08})`,
							zIndex: 2,
						}}
					/>
				);
			})}

			{f >= t4.cursor && toRow < 0.4 ? (
				<Cursor x={cursorX} y={cursorY} press={press} opacity={prog(f, t4.cursor, 8) * (1 - prog(f, t4.toRow - 6, 6))} />
			) : null}
		</AbsoluteFill>
	);
};
