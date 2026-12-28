import {AbsoluteFill} from 'remotion';

type CameraProps = {
	children: React.ReactNode;
	scale?: number;
	x?: number;
	y?: number;
	/** Focus point in canvas coordinates; scaling happens around it. */
	originX?: number;
	originY?: number;
	rotateX?: number;
	blur?: number;
	opacity?: number;
};

/** Virtual camera: moves and zooms a whole layer around a focus point. */
export const Camera: React.FC<CameraProps> = ({
	children,
	scale = 1,
	x = 0,
	y = 0,
	originX = 540,
	originY = 960,
	rotateX = 0,
	blur = 0,
	opacity = 1,
}) => {
	return (
		<AbsoluteFill
			style={{
				transformOrigin: `${originX}px ${originY}px`,
				transform: `translate(${x}px, ${y}px) perspective(2400px) rotateX(${rotateX}deg) scale(${scale})`,
				filter: blur > 0.05 ? `blur(${blur}px)` : undefined,
				opacity,
			}}
		>
			{children}
		</AbsoluteFill>
	);
};
