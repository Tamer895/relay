import {AbsoluteFill} from 'remotion';
import {AIModule} from '../components/AIModule';
import {AnimatedText} from '../components/AnimatedText';
import {FactChip, factGridCell, factTrayCell} from '../components/FactChip';
import {Check, Spark} from '../components/Icons';
import {bubbleHeight, MessageBubble, TypingIndicator} from '../components/MessageBubble';
import {useFrame} from '../components/Scene';
import {SoftCard} from '../components/SoftCard';
import {facts, scene3} from '../config/content';
import {colors, fontFamily, layout, safe, type} from '../config/theme';
import {H3, t3} from '../config/timeline';
import {ease, mix, prog, spr, springs} from '../lib/motion';

const chat = layout.chat;
const header = layout.chatHeader;
const VIEW_TOP = chat.y + header + 30;
const VIEW_BOTTOM = chat.y + chat.h - 30;
const GAP = 18;
const TYPING_H = 66;
const SIDE = 34;

const heights = scene3.messages.map((m) => bubbleHeight(m.lines.length));
const offsets = heights.map((_, i) => heights.slice(0, i).reduce((a, h) => a + h + GAP, 0));

/** Scroll keyframes: whenever content (typing indicator or message) would overflow, shift it up. */
const scrollEvents = (() => {
	const events: Array<{frame: number; target: number}> = [];
	scene3.messages.forEach((_, i) => {
		const typing = t3.typing.find(([, end]) => end === t3.messages[i]);
		if (typing) events.push({frame: typing[0], target: Math.max(0, VIEW_TOP + offsets[i] + TYPING_H - VIEW_BOTTOM)});
		events.push({frame: t3.messages[i], target: Math.max(0, VIEW_TOP + offsets[i] + heights[i] - VIEW_BOTTOM)});
	});
	events.sort((a, b) => a.frame - b.frame);
	let max = 0;
	return events.map((e) => {
		max = Math.max(max, e.target);
		return {frame: e.frame, target: max};
	});
})();

const scrollAt = (f: number) => {
	let value = 0;
	let prev = 0;
	for (const e of scrollEvents) {
		value += (e.target - prev) * spr(f, e.frame, springs.layout);
		prev = e.target;
	}
	return value;
};

export const Scene03Conversation: React.FC = () => {
	const f = useFrame();
	const scroll = scrollAt(f);
	const recede = prog(f, t3.recede, H3 - t3.recede, ease.inOut);
	const headerIn = prog(f, t3.open, 14);

	const knowledgeIn = spr(f, t3.knowledge, springs.card);
	const absorb = prog(f, t3.absorb, 16, ease.inOut);
	const avatarPulse = Math.sin(Math.PI * prog(f, t3.absorb + 12, 12));

	const factFrame = (key: string) => t3.facts[key as keyof typeof t3.facts];

	return (
		<AbsoluteFill>
			<AnimatedText
				lines={[scene3.headline]}
				start={t3.headline247}
				mode="weight"
				size={type.display}
				duration={18}
				letterSpacing={-0.04}
				exitAt={t3.recede - 4}
				style={{left: safe.x, top: 172}}
			/>
			<div
				style={{
					position: 'absolute',
					left: 420,
					top: 238,
					fontFamily,
					fontSize: 40,
					fontWeight: 600,
					color: colors.muted,
					opacity: prog(f, t3.headline247 + 8, 12) * (1 - prog(f, t3.recede - 4, 10)),
					transform: `translateX(${(1 - prog(f, t3.headline247 + 8, 14)) * -16}px)`,
				}}
			>
				{scene3.headlineNote}
			</div>

			<div
				style={{
					position: 'absolute',
					inset: 0,
					transformOrigin: `540px ${chat.y + chat.h / 2}px`,
					transform: `scale(${mix(1, 0.8, recede)}) translateY(${-recede * 60}px)`,
					opacity: 1 - prog(f, t3.recede + 2, H3 - t3.recede - 2, ease.in),
					filter: recede > 0.02 ? `blur(${recede * 10}px)` : undefined,
				}}
			>
				<AIModule rect={chat} open={1} headerHeight={header} sparkOpacity={0}>
					{/* Header */}
					<div style={{position: 'absolute', left: 36, top: 28, height: 80, display: 'flex', alignItems: 'center', gap: 22, opacity: headerIn}}>
						<div
							style={{
								width: 80,
								height: 80,
								borderRadius: 40,
								background: colors.white,
								display: 'grid',
								placeItems: 'center',
								transform: `scale(${1 + avatarPulse * 0.12})`,
								boxShadow: `0 0 0 ${avatarPulse * 10}px rgba(211,248,121,0.6)`,
							}}
						>
							<Spark size={44} color={colors.blue} />
						</div>
						<div style={{fontFamily, color: colors.white}}>
							<div style={{fontSize: 38, fontWeight: 800, letterSpacing: '-0.02em'}}>{scene3.header}</div>
							<div style={{display: 'flex', alignItems: 'center', gap: 10, fontSize: 28, fontWeight: 600, opacity: 0.85}}>
								<div style={{width: 14, height: 14, borderRadius: 7, background: colors.lime}} />
								{scene3.status}
							</div>
						</div>
					</div>

					{/* Conversation viewport */}
					<div style={{position: 'absolute', left: 0, right: 0, top: header, bottom: 0, overflow: 'hidden'}}>
						{scene3.messages.map((m, i) => {
							const start = t3.messages[i];
							if (f < start) return null;
							const s = spr(f, start, springs.card);
							const isAi = m.from === 'ai';
							const highlights = facts
								.filter((fact) => fact.fromMessage === i)
								.map((fact) => ({text: fact.phrase, progress: prog(f, factFrame(fact.key) - 8, 10)}));
							return (
								<MessageBubble
									key={i}
									from={m.from}
									lines={m.lines}
									highlights={highlights}
									style={{
										top: 30 + offsets[i] - scroll,
										left: isAi ? undefined : SIDE,
										right: isAi ? SIDE : undefined,
										opacity: Math.min(1, s * 1.6),
										transformOrigin: isAi ? 'right bottom' : 'left bottom',
										transform: `translateY(${(1 - s) * 36}px) scale(${mix(0.88, 1, s)})`,
									}}
								/>
							);
						})}
						{t3.typing.map(([start, end], k) => {
							if (f < start || f >= end) return null;
							const idx = t3.messages.indexOf(end);
							const s = spr(f, start, springs.snappy);
							return (
								<TypingIndicator
									key={k}
									frame={f}
									style={{top: 30 + offsets[idx] - scroll, right: SIDE, opacity: s, transform: `scale(${mix(0.7, 1, s)})`, transformOrigin: 'right bottom'}}
								/>
							);
						})}
					</div>

					{/* Company knowledge feeding the consultant */}
					{f >= t3.knowledge && absorb < 1 ? (
						<SoftCard
							elevation={36}
							style={{
								left: 100,
								top: 220,
								width: 700,
								height: 380,
								borderRadius: 40,
								padding: '36px 40px',
								fontFamily,
								opacity: Math.min(1, knowledgeIn * 2) * (1 - absorb),
								transformOrigin: '-24px -152px',
								transform: `translateY(${(1 - knowledgeIn) * 40}px) scale(${mix(0.92, 1, knowledgeIn) * mix(1, 0.08, absorb)})`,
							}}
						>
							<div style={{fontSize: 36, fontWeight: 800, color: colors.ink, letterSpacing: '-0.02em', marginBottom: 26}}>{scene3.knowledgeTitle}</div>
							{scene3.knowledgeRows.map((row, i) => {
								const r = spr(f, t3.knowledgeRows[i], springs.card);
								return (
									<div
										key={row}
										style={{
											display: 'flex',
											alignItems: 'center',
											gap: 20,
											height: 86,
											borderTop: i === 0 ? 'none' : `2px solid ${colors.line}`,
											opacity: r,
											transform: `translateX(${(1 - r) * 30}px)`,
										}}
									>
										<div style={{width: 52, height: 52, borderRadius: 16, background: colors.blueSoft, display: 'grid', placeItems: 'center'}}>
											<Check size={34} color={colors.blue} progress={prog(f, t3.knowledgeRows[i] + 4, 10)} strokeWidth={3} />
										</div>
										<div style={{fontSize: 34, fontWeight: 600, color: colors.ink}}>{row}</div>
									</div>
								);
							})}
						</SoftCard>
					) : null}
				</AIModule>
			</div>

			{/* Extracted facts: fly out of the conversation, then move to the centre tray */}
			{facts.map((fact, i) => {
				const start = factFrame(fact.key);
				if (f < start - 2) return null;
				const p = spr(f, start, springs.card);
				const msgIdx = fact.fromMessage;
				const origin = {
					x: (scene3.messages[msgIdx].from === 'ai' ? chat.x + chat.w - 500 : chat.x + SIDE) + 10,
					y: chat.y + header + 30 + offsets[msgIdx] - scroll + heights[msgIdx] / 2 - 42,
				};
				const cell = factGridCell(i);
				const tray = factTrayCell(i);
				const toTray = prog(f, t3.recede + i * 2, H3 - t3.recede - 6, ease.inOut);
				const x = mix(mix(origin.x, cell.x, p), tray.x, toTray);
				const y = mix(mix(origin.y, cell.y, p), tray.y, toTray) - Math.sin(Math.PI * Math.min(1, p)) * 70;
				return (
					<FactChip
						key={fact.key}
						label={fact.label}
						value={fact.value}
						check={prog(f, start + 8, 12)}
						style={{
							left: x,
							top: y,
							width: cell.w,
							height: cell.h,
							opacity: Math.min(1, p * 2.5),
							transform: `scale(${mix(0.55, 1, Math.min(1, p))})`,
							transformOrigin: 'left center',
						}}
					/>
				);
			})}
		</AbsoluteFill>
	);
};
