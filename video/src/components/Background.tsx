import {AbsoluteFill, useCurrentFrame} from 'remotion';
import {colors} from '../config/theme';
import {scenes} from '../config/timeline';
import {drift, range} from '../lib/motion';

/**
 * Warm ivory field with slow organic light shapes and fine grain.
 * Shape positions glide between scenes so the space feels continuous.
 */
export const Background: React.FC = () => {
	const frame = useCurrentFrame();
	const stops = [0, scenes.s2.from, scenes.s3.from, scenes.s4.from, scenes.s5.from, scenes.s6.from, scenes.s7.from, scenes.s8.from];
	const blueX = range(frame, stops, [780, 540, 820, 260, 760, 300, 820, 540]);
	const blueY = range(frame, stops, [420, 1000, 600, 760, 520, 1100, 380, 760]);
	const limeX = range(frame, stops, [240, 860, 220, 820, 260, 780, 260, 540]);
	const limeY = range(frame, stops, [1340, 520, 1380, 420, 1300, 480, 1400, 1220]);

	return (
		<AbsoluteFill style={{background: colors.bg, overflow: 'hidden'}}>
			<div
				style={{
					position: 'absolute',
					left: blueX - 520 + drift(frame, 1, 24, 240),
					top: blueY - 520 + drift(frame, 2, 30, 300),
					width: 1040,
					height: 1040,
					borderRadius: '50%',
					background: 'radial-gradient(circle, rgba(40,69,245,0.085) 0%, rgba(40,69,245,0.03) 45%, rgba(40,69,245,0) 70%)',
				}}
			/>
			<div
				style={{
					position: 'absolute',
					left: limeX - 460 + drift(frame, 3, 26, 270),
					top: limeY - 460 + drift(frame, 4, 22, 220),
					width: 920,
					height: 920,
					borderRadius: '50%',
					background: 'radial-gradient(circle, rgba(211,248,121,0.42) 0%, rgba(211,248,121,0.14) 45%, rgba(211,248,121,0) 70%)',
				}}
			/>
			<svg width="100%" height="100%" style={{position: 'absolute', inset: 0, opacity: 0.32, mixBlendMode: 'multiply'}}>
				<filter id="grain">
					<feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch" />
					<feColorMatrix type="matrix" values="0 0 0 0 0.45  0 0 0 0 0.42  0 0 0 0 0.38  0 0 0 0.09 0" />
				</filter>
				<rect width="100%" height="100%" filter="url(#grain)" />
			</svg>
		</AbsoluteFill>
	);
};
