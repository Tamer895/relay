import {AbsoluteFill, Easing} from 'remotion';
import {AnimatedText} from '../components/AnimatedText';
import {Camera} from '../components/Camera';
import {CheckBadge, ChannelTile, Megaphone3D} from '../components/Icons';
import {MessagePill} from '../components/MessageBubble';
import {useFrame} from '../components/Scene';
import {SoftCard} from '../components/SoftCard';
import {scene1} from '../config/content';
import {colors, fontFamily, layout, safe, type} from '../config/theme';
import {H1, t1} from '../config/timeline';
import {arcCurve, drift, ease, mix, mixColor, mixRect, prog, spr, springs, type Point} from '../lib/motion';

const routePoints: [Point, Point, Point, Point] = [
	{x: 540, y: 600},
	{x: 820, y: 700},
	{x: 260, y: 940},
	{x: 540, y: 1060},
];
const route = arcCurve(routePoints);
const SPEED = 11;
const SLOT_GAP = 104;
const travelEase = Easing.bezier(0.35, 0, 0.15, 1);

const AD = {x: 220, y: 196, w: 640, h: 370};

/** Where each message travels: the first all the way to the sale, the rest to waiting slots. */
const plan = scene1.messages.map((m, i) => {
	const distance = i === 0 ? route.length : route.length - 116 - (i - 1) * SLOT_GAP;
	const spawn = t1.flowStart + i * t1.spawnGap;
	return {...m, spawn, distance, travel: Math.round(distance / SPEED) + 10};
});
const heroPlan = plan.find((p) => p.fate === 'hero')!;
const heroRest = route.at(heroPlan.distance);
const lostOrder = plan.filter((p) => p.fate === 'lost');

const AdCard: React.FC<{frame: number}> = ({frame}) => {
	const p = spr(frame, t1.adIn, springs.layout);
	const megaphonePulse = Math.sin(Math.PI * prog(frame, t1.srcAd, 12, Easing.linear));
	const emit = plan.reduce((acc, m) => acc + Math.sin(Math.PI * prog(frame, m.spawn - 2, 10, Easing.linear)), 0);
	return (
		<SoftCard
			elevation={mix(10, 46, p) + emit * 6}
			rotateX={mix(26, 7, p) + drift(frame, 1, 1.2, 180)}
			rotateY={mix(-20, -6, p) + drift(frame, 2, 1.5, 210)}
			style={{
				left: AD.x,
				top: AD.y,
				width: AD.w,
				height: AD.h,
				borderRadius: 48,
				opacity: Math.min(1, p * 2),
				transform: `translateY(${(1 - p) * 140 - emit * 4}px) scale(${mix(0.9, 1, p)})`,
				fontFamily,
			}}
		>
			<div style={{position: 'absolute', left: 32, top: 30, right: 32, display: 'flex', alignItems: 'center', gap: 18}}>
				<div style={{width: 54, height: 54, borderRadius: 27, background: `linear-gradient(135deg, ${colors.blue}, #7C8CFF)`}} />
				<div style={{flex: 1}}>
					<div style={{width: 200, height: 18, borderRadius: 9, background: '#E9E4DB'}} />
					<div style={{width: 120, height: 14, borderRadius: 7, background: '#F0ECE5', marginTop: 10}} />
				</div>
				<div style={{padding: '8px 18px', borderRadius: 20, background: colors.blueSoft, color: colors.blue, fontSize: 24, fontWeight: 700}}>
					{scene1.adLabel}
				</div>
			</div>
			<div
				style={{
					position: 'absolute',
					left: 32,
					right: 32,
					top: 108,
					height: 170,
					borderRadius: 30,
					background: `linear-gradient(120deg, ${colors.blue} 0%, #4E66FF 60%, #7D90FF 100%)`,
					overflow: 'hidden',
				}}
			>
				<div style={{position: 'absolute', right: -40, top: -60, width: 220, height: 220, borderRadius: 110, background: colors.lime, opacity: 0.9}} />
				<div style={{position: 'absolute', right: 70, bottom: -70, width: 140, height: 140, borderRadius: 70, background: 'rgba(255,255,255,0.18)'}} />
				<div style={{position: 'absolute', left: 30, top: -18, transform: `scale(${1 + megaphonePulse * 0.08}) rotate(${megaphonePulse * -4}deg)`}}>
					<Megaphone3D size={206} />
				</div>
			</div>
			<div style={{position: 'absolute', left: 32, right: 32, bottom: 28, display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
				<div>
					<div style={{width: 240, height: 18, borderRadius: 9, background: '#E9E4DB'}} />
					<div style={{width: 160, height: 14, borderRadius: 7, background: '#F0ECE5', marginTop: 10}} />
				</div>
				<div style={{padding: '14px 28px', borderRadius: 26, background: colors.ink, color: colors.white, fontSize: 26, fontWeight: 700}}>
					{scene1.adCta}
				</div>
			</div>
		</SoftCard>
	);
};

const routeDots = Array.from({length: 30}, (_, i) => (i + 0.5) / 30);

export const Scene01Problem: React.FC = () => {
	const f = useFrame();
	const pushT = prog(f, t1.push, H1 - t1.push, ease.camera);
	const routeDraw = prog(f, t1.flowStart - 10, 30, ease.out);

	const arrival = plan[0].spawn + plan[0].travel;
	const targetIn = spr(f, t1.flowStart + 10, springs.card);
	const targetPulse = Math.sin(Math.PI * prog(f, arrival - 3, 14, Easing.linear));
	const targetDone = prog(f, arrival - 2, 12);

	const instagramIn = spr(f, t1.srcInstagram, springs.accent);
	const whatsappIn = spr(f, t1.srcWhatsapp, springs.accent);

	const heroProgress = travelEase(Math.min(1, Math.max(0, (f - heroPlan.spawn) / heroPlan.travel)));
	const heroPos = route.at(heroPlan.distance * heroProgress);
	const heroFocus = prog(f, t1.vanish + 14, 18);

	return (
		<AbsoluteFill>
			<Camera
				scale={mix(1, 1.5, pushT)}
				originX={heroRest.x}
				originY={heroRest.y}
				blur={pushT * 14}
				opacity={1 - prog(f, t1.push + 2, 13, ease.in)}
			>
				{/* Visual route from advertising to sale */}
				<svg width={1080} height={1920} style={{position: 'absolute', inset: 0}}>
					{routeDots.map((t) => {
						const p = route.at(route.length * t);
						const visible = prog(routeDraw, t - 0.05, 0.05, Easing.linear);
						return <circle key={t} cx={p.x} cy={p.y} r={4.5} fill={colors.ink} opacity={0.14 * visible} />;
					})}
				</svg>

				<div
					style={{
						position: 'absolute',
						left: routePoints[3].x - 150,
						top: routePoints[3].y - 46,
						width: 300,
						height: 92,
						borderRadius: 46,
						background: mixColor('#FFFFFF', '#F6FDE3', targetDone),
						boxShadow: `0 0 0 ${2 + targetPulse * 8}px rgba(211,248,121,${0.45 + targetPulse * 0.45}), 0 18px 40px rgba(20,20,20,0.08)`,
						display: 'flex',
						alignItems: 'center',
						justifyContent: 'center',
						gap: 16,
						fontFamily,
						fontSize: 34,
						fontWeight: 700,
						color: colors.ink,
						opacity: targetIn,
						transform: `scale(${mix(0.8, 1, targetIn) + targetPulse * 0.06})`,
					}}
				>
					<CheckBadge size={46} progress={0.3 + 0.7 * targetDone} />
					{scene1.destination}
				</div>

				{plan.map((m, i) => {
					if (m.fate === 'hero' || f < m.spawn) return null;
					const k = lostOrder.indexOf(m);
					const progress = travelEase(Math.min(1, (f - m.spawn) / m.travel));
					const pos = route.at(m.distance * progress);
					const ahead = route.at(m.distance * progress + 12);
					const appear = prog(f, m.spawn, 12);
					const red = m.fate === 'lost' ? prog(f, t1.turnRed + k * 4, 9) : 0;
					const fall = m.fate === 'lost' ? prog(f, t1.drop + k * 5, 30, ease.in) : 0;
					const dir = k % 2 === 0 ? -1 : 1;
					const vanish = m.fate === 'vanish' ? prog(f, t1.vanish, 30, Easing.bezier(0.4, 0, 0.6, 1)) : 0;
					const absorb = m.fate === 'arrive' ? prog(f, m.spawn + m.travel - 4, 10, ease.in) : 0;
					const waiting = progress >= 1 && m.fate !== 'arrive' ? drift(f, i, 2.5, 70) : 0;
					const tilt = (ahead.x - pos.x) * 0.25 * (1 - progress);
					return (
						<MessagePill
							key={i}
							channel={m.channel}
							text={m.text}
							fontSize={32}
							dotSize={50}
							background={vanish > 0 ? `rgba(255,255,255,${1 - vanish})` : mixColor('#FFFFFF', colors.redSoft, red)}
							color={mixColor(colors.ink, '#B04545', red)}
							elevation={14 * (1 - vanish) * (1 - heroFocus * 0.6)}
							style={{
								left: pos.x,
								top: pos.y + waiting,
								opacity: appear * (1 - fall * fall) * (1 - vanish) * (1 - absorb) * (1 - heroFocus * 0.35),
								border: vanish > 0 ? `2px dashed rgba(20,20,20,${0.35 * (1 - vanish)})` : `2px solid rgba(238,133,133,${red})`,
								filter: vanish > 0 ? `blur(${vanish * 6}px)` : undefined,
								transform: `translate(-50%, -50%) translate(${dir * 420 * fall}px, ${260 * fall * fall}px) rotate(${tilt + dir * 30 * fall}deg) scale(${mix(0.7, 1, appear) * (1 - 0.45 * absorb)})`,
							}}
						/>
					);
				})}

				<AdCard frame={f} />

				<ChannelTile
					channel="instagram"
					size={118}
					elevation={22}
					style={{
						position: 'absolute',
						left: 812,
						top: 168,
						opacity: Math.min(1, instagramIn * 2),
						transform: `scale(${instagramIn}) rotate(${mix(-18, 8, instagramIn)}deg)`,
					}}
				/>
				<ChannelTile
					channel="whatsapp"
					size={118}
					elevation={22}
					style={{
						position: 'absolute',
						left: 150,
						top: 466,
						opacity: Math.min(1, whatsappIn * 2),
						transform: `scale(${whatsappIn}) rotate(${mix(18, -7, whatsappIn)}deg)`,
					}}
				/>

				<AnimatedText
					lines={scene1.headline}
					start={t1.headline}
					mode="mask"
					size={type.display - 8}
					accent={['заявки?']}
					stagger={4}
					style={{left: safe.x, top: 1150}}
				/>
			</Camera>

			{f >= heroPlan.spawn
				? (() => {
						const appear = prog(f, heroPlan.spawn, 12);
						const natural = {x: heroPos.x - 330, y: heroPos.y - 41, w: 660, h: 82, r: 41};
						const rect = mixRect(natural, layout.heroPill, pushT);
						return (
							<MessagePill
								channel={heroPlan.channel}
								text={heroPlan.text}
								fontSize={mix(32, 34, pushT)}
								dotSize={mix(50, 56, pushT)}
								elevation={mix(14, 30, Math.max(heroFocus, pushT))}
								style={{
									left: rect.x,
									top: rect.y + (1 - pushT) * drift(f, 3, 2.5, 70) * (1 - heroFocus),
									width: rect.w,
									height: rect.h,
									borderRadius: rect.r,
									justifyContent: 'center',
									padding: 0,
									opacity: appear,
									border: `3px solid rgba(40,69,245,${0.6 * heroFocus})`,
									transform: `scale(${mix(0.7, 1, appear) * (1 + heroFocus * 0.04 * (1 - pushT))})`,
								}}
							/>
						);
					})()
				: null}
		</AbsoluteFill>
	);
};
