import {AbsoluteFill} from 'remotion';
import {AIModule} from '../components/AIModule';
import {AnimatedText} from '../components/AnimatedText';
import {useFrame} from '../components/Scene';
import {StatusChip} from '../components/StatusChip';
import {lead, scene8} from '../config/content';
import {colors, fontFamily, type} from '../config/theme';
import {t8} from '../config/timeline';
import {drift, mix, prog, spr, springs} from '../lib/motion';

const TILE = 168;

export const Scene08CTA: React.FC = () => {
	const f = useFrame();
	const tileIn = spr(f, t8.enter, springs.layout);
	const chipIn = spr(f, t8.descriptor, springs.accent);
	const underline = prog(f, t8.accent, 16);
	const size = TILE * mix(0.5, 1, tileIn);

	return (
		<AbsoluteFill>
			<AIModule
				rect={{x: 540 - size / 2, y: 640 - size / 2 + drift(f, 1, 4, 120), w: size, h: size, r: size * 0.3}}
				glow={0.4}
				rotateX={drift(f, 2, 3, 140)}
				rotateY={drift(f, 3, 4, 170)}
			/>
			<div
				style={{
					position: 'absolute',
					left: 556,
					top: 528 + drift(f, 4, 5, 110),
					opacity: chipIn,
					transform: `scale(${mix(0.6, 1, chipIn)}) rotate(${mix(-14, -5, chipIn)}deg)`,
					transformOrigin: 'left center',
					filter: 'drop-shadow(0 10px 18px rgba(20,20,20,0.12))',
				}}
			>
				<StatusChip from={{label: lead.statusReady, tone: 'ready'}} size={28} />
			</div>

			<div
				style={{
					position: 'absolute',
					left: 0,
					right: 0,
					top: 790,
					textAlign: 'center',
					fontFamily,
					fontSize: type.label,
					fontWeight: 600,
					color: colors.muted,
					opacity: prog(f, t8.enter + 10, 14),
					transform: `translateY(${(1 - prog(f, t8.enter + 10, 16)) * 16}px)`,
				}}
			>
				{scene8.descriptor}
			</div>

			<div style={{position: 'absolute', left: 0, right: 0, top: 880, display: 'flex', justifyContent: 'center'}}>
				<div style={{position: 'relative', width: 820, height: 300}}>
					<AnimatedText
						lines={scene8.cta}
						start={t8.cta}
						mode="mask"
						size={type.display + 12}
						align="center"
						accent={['демо']}
						stagger={4}
						duration={16}
						lineHeight={1}
						style={{left: 0, right: 0, top: 0}}
					/>
					<div
						style={{
							position: 'absolute',
							left: 410 - 150,
							top: 300,
							width: 300,
							height: 14,
							borderRadius: 7,
							background: colors.lime,
							transformOrigin: 'left center',
							transform: `scaleX(${underline})`,
						}}
					/>
				</div>
			</div>
		</AbsoluteFill>
	);
};
