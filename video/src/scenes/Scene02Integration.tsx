import {AbsoluteFill, Easing} from 'remotion';
import {AIModule} from '../components/AIModule';
import {AnimatedText} from '../components/AnimatedText';
import {Camera} from '../components/Camera';
import {ConnectionLine} from '../components/ConnectionLine';
import {ChannelTile, Spark} from '../components/Icons';
import {MessagePill} from '../components/MessageBubble';
import {useFrame} from '../components/Scene';
import {scene1, scene2} from '../config/content';
import {colors, fontFamily, layout, safe, type} from '../config/theme';
import {H2, t2} from '../config/timeline';
import {drift, ease, mix, mixColor, mixRect, prog, spr, springs, type Point} from '../lib/motion';

const TILE = 150;
const tiles = [
	{x: 230, y: 560},
	{x: 540, y: 515},
	{x: 850, y: 560},
];
const ai = layout.aiModule;
const aiTop = ai.y;
const PULSES = 4;
const PULSE_GAP = 15;
const PULSE_TRAVEL = 22;

const linePoints = (i: number): [Point, Point, Point, Point] => {
	const t = tiles[i];
	const endX = 540 + (i - 1) * 70;
	return [
		{x: t.x, y: t.y + TILE / 2 + 52},
		{x: t.x, y: t.y + 230},
		{x: endX, y: aiTop - 170},
		{x: endX, y: aiTop - 4},
	];
};

const pulseStart = (line: number, j: number) => t2.pulses + line * 5 + j * PULSE_GAP;

export const Scene02Integration: React.FC = () => {
	const f = useFrame();
	const heroMessage = scene1.messages.find((m) => m.fate === 'hero')!;

	const morph = prog(f, t2.morph, 22, ease.inOut);
	const expand = prog(f, t2.expand, H2 - t2.expand, ease.inOut);
	const exitOthers = prog(f, t2.expand - 2, 14, ease.in);

	let arrivals = 0;
	for (let i = 0; i < 3; i++) {
		for (let j = 0; j < PULSES; j++) {
			arrivals += Math.sin(Math.PI * prog(f, pulseStart(i, j) + PULSE_TRAVEL - 3, 9, Easing.linear));
		}
	}
	const unify = spr(f, t2.unify, springs.layout);
	const labelIn = spr(f, t2.aiLabel, springs.card);

	const baseRect = mixRect(layout.heroPill, ai, morph);
	const moduleRect = mixRect(baseRect, layout.chat, expand);
	const bump = 1 + Math.min(1, arrivals) * 0.035;
	const bumped = {
		...moduleRect,
		x: moduleRect.x - (moduleRect.w * (bump - 1)) / 2,
		y: moduleRect.y - (moduleRect.h * (bump - 1)) / 2,
		w: moduleRect.w * bump,
		h: moduleRect.h * bump,
	};

	return (
		<AbsoluteFill>
			<Camera scale={mix(1, 1.22, exitOthers)} originX={540} originY={ai.y + ai.h / 2} opacity={1 - exitOthers}>
				{/* Unifying surface: everything becomes one system */}
				<div
					style={{
						position: 'absolute',
						left: 64,
						top: 400,
						width: 952,
						height: 1010,
						borderRadius: 72,
						background: 'rgba(255,255,255,0.55)',
						boxShadow: `inset 0 0 0 2px rgba(40,69,245,${0.16 * unify}), 0 40px 90px rgba(20,20,20,${0.06 * unify})`,
						opacity: unify,
						transform: `scale(${mix(0.94, 1, unify)})`,
					}}
				/>

				<AnimatedText
					lines={[scene2.headline]}
					start={t2.headline}
					mode="tracking"
					size={type.h1}
					duration={20}
					stagger={2}
					accent={['система']}
					style={{left: safe.x, top: 214}}
				/>

				{[0, 1, 2].map((i) => (
					<ConnectionLine
						key={i}
						points={linePoints(i)}
						progress={prog(f, t2.lines + i * 3, 24, ease.inOut)}
						width={5}
						pulses={Array.from({length: PULSES}, (_, j) => (f - pulseStart(i, j)) / PULSE_TRAVEL)}
					/>
				))}

				{scene2.channels.map((c, i) => {
					const s = spr(f, t2.channels + i * 3, springs.accent);
					const accent = Math.sin(Math.PI * prog(f, t2.messengers + i * 3, 12, Easing.linear));
					const t = tiles[i];
					const channel = c.id as 'instagram' | 'whatsapp' | 'telegram';
					return (
						<div key={c.id} style={{position: 'absolute', left: t.x - TILE / 2, top: t.y - TILE / 2 + drift(f, i, 4, 120), width: TILE}}>
							<ChannelTile
								channel={channel}
								size={TILE}
								elevation={24 + accent * 14}
								style={{
									opacity: Math.min(1, s * 2),
									transform: `translateY(${(1 - s) * 60}px) scale(${mix(0.6, 1, s) + accent * 0.08})`,
								}}
							/>
							<div
								style={{
									marginTop: 18,
									textAlign: 'center',
									fontFamily,
									fontSize: 32,
									fontWeight: 600,
									color: colors.muted,
									opacity: prog(f, t2.channels + 6 + i * 3, 12),
								}}
							>
								{c.label}
							</div>
						</div>
					);
				})}

				<div
					style={{
						position: 'absolute',
						left: 540,
						top: ai.y + ai.h + 54,
						transform: `translateX(-50%) translateY(${(1 - labelIn) * 24}px)`,
						opacity: labelIn,
						display: 'flex',
						alignItems: 'center',
						gap: 14,
						padding: '16px 30px',
						borderRadius: 40,
						background: colors.white,
						boxShadow: '0 12px 30px rgba(20,20,20,0.08)',
						fontFamily,
						fontSize: 38,
						fontWeight: 700,
						color: colors.ink,
						whiteSpace: 'nowrap',
					}}
				>
					<Spark size={36} color={colors.blue} />
					{scene2.aiLabel}
				</div>
			</Camera>

			{/* Shared element: the surviving message becomes the AI module, which then opens into the chat */}
			<AIModule
				rect={bumped}
				open={expand}
				headerHeight={layout.chatHeader}
				glow={Math.min(1, arrivals) * 0.8 + unify * 0.2}
				sparkOpacity={prog(f, t2.morph + 8, 12) * (1 - prog(f, t2.expand, 10))}
				rotateX={mix(0, 8, morph) * (1 - expand) + drift(f, 5, 1.2, 160) * (1 - expand)}
				rotateY={mix(0, -6, morph) * (1 - expand)}
			/>
			{morph < 1 ? (
				<MessagePill
					channel={heroMessage.channel}
					text={heroMessage.text}
					fontSize={34}
					dotSize={56}
					elevation={30 * (1 - morph)}
					background={mixColor('#FFFFFF', colors.blue, morph * 1.6)}
					contentOpacity={1 - prog(f, t2.morph, 8)}
					style={{
						left: baseRect.x,
						top: baseRect.y,
						width: baseRect.w,
						height: baseRect.h,
						borderRadius: baseRect.r,
						justifyContent: 'center',
						padding: 0,
						opacity: 1 - prog(f, t2.morph + 6, 10),
					}}
				/>
			) : null}
		</AbsoluteFill>
	);
};
