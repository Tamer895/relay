import {colors, shadow} from '../config/theme';

type SoftCardProps = {
	children?: React.ReactNode;
	style?: React.CSSProperties;
	/** Distance from the surface; drives shadow softness and spread. */
	elevation?: number;
	background?: string;
	rotateX?: number;
	rotateY?: number;
	perspective?: number;
	border?: boolean;
};

/** Matte surface with soft natural shadow and a subtle top light edge. */
export const SoftCard: React.FC<SoftCardProps> = ({
	children,
	style,
	elevation = 24,
	background = colors.white,
	rotateX = 0,
	rotateY = 0,
	perspective = 1800,
	border = true,
}) => {
	const tilt = rotateX !== 0 || rotateY !== 0 ? `perspective(${perspective}px) rotateX(${rotateX}deg) rotateY(${rotateY}deg) ` : '';
	return (
		<div
			style={{
				position: 'absolute',
				background,
				boxShadow: `${shadow(elevation)}${border ? ', inset 0 0 0 1.5px rgba(20,20,20,0.045), inset 0 2px 0 rgba(255,255,255,0.85)' : ''}`,
				overflow: 'hidden',
				...style,
				transform: `${tilt}${style?.transform ?? ''}`,
			}}
		>
			{children}
		</div>
	);
};
