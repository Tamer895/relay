import {colors, shadow, type Rect} from '../config/theme';
import {mix} from '../lib/motion';
import {Spark} from './Icons';

type AIModuleProps = {
	rect: Rect;
	/** 0..1 — white body rising from the bottom, turning the tile into a chat window. */
	open?: number;
	headerHeight?: number;
	glow?: number;
	sparkOpacity?: number;
	rotateX?: number;
	rotateY?: number;
	children?: React.ReactNode;
};

/** The AI consultant: a matte, softly lit blue tile. */
export const AIModule: React.FC<AIModuleProps> = ({
	rect,
	open = 0,
	headerHeight = 136,
	glow = 0,
	sparkOpacity = 1,
	rotateX = 0,
	rotateY = 0,
	children,
}) => {
	const bodyTop = mix(rect.h, headerHeight, open);
	const spark = Math.min(rect.w, rect.h) * 0.42;
	return (
		<div
			style={{
				position: 'absolute',
				left: rect.x,
				top: rect.y,
				width: rect.w,
				height: rect.h,
				borderRadius: rect.r,
				overflow: 'hidden',
				background: `linear-gradient(155deg, #5770FF 0%, ${colors.blue} 48%, ${colors.blueDeep} 100%)`,
				boxShadow: `${shadow(46 + glow * 20, '27, 51, 201')}, 0 0 ${glow * 70}px rgba(40,69,245,${glow * 0.45}), inset 0 3px 0 rgba(255,255,255,0.32), inset 0 -14px 30px rgba(5,15,90,0.28)`,
				transform: rotateX || rotateY ? `perspective(1600px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)` : undefined,
			}}
		>
			<div
				style={{
					position: 'absolute',
					left: '-20%',
					top: '-45%',
					width: '90%',
					height: '90%',
					borderRadius: '50%',
					background: 'radial-gradient(circle, rgba(255,255,255,0.28) 0%, rgba(255,255,255,0) 70%)',
				}}
			/>
			{sparkOpacity > 0 ? (
				<div
					style={{
						position: 'absolute',
						left: rect.w / 2 - spark / 2,
						top: Math.min(rect.h, bodyTop) / 2 - spark / 2,
						opacity: sparkOpacity,
						filter: 'drop-shadow(0 6px 12px rgba(5,15,90,0.35))',
					}}
				>
					<Spark size={spark} />
				</div>
			) : null}
			{open > 0 ? (
				<div style={{position: 'absolute', left: 0, right: 0, top: bodyTop, bottom: 0, background: colors.white}} />
			) : null}
			{children}
		</div>
	);
};
