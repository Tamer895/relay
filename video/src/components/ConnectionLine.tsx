import {colors} from '../config/theme';
import {cubic, cubicPath, type Point} from '../lib/motion';

type ConnectionLineProps = {
	points: [Point, Point, Point, Point];
	/** 0..1 drawn length. */
	progress: number;
	color?: string;
	width?: number;
	/** Positions (0..1) of travelling impulses along the line. */
	pulses?: number[];
	pulseColor?: string;
	pulseSize?: number;
	opacity?: number;
};

const approxLength = (pts: [Point, Point, Point, Point]) => {
	let len = 0;
	let prev = pts[0];
	for (let i = 1; i <= 48; i++) {
		const p = cubic(...pts, i / 48);
		len += Math.hypot(p.x - prev.x, p.y - prev.y);
		prev = p;
	}
	return len;
};

/** Curved connector that draws itself and carries small impulses. */
export const ConnectionLine: React.FC<ConnectionLineProps> = ({
	points,
	progress,
	color = colors.blue,
	width = 5,
	pulses = [],
	pulseColor = colors.blue,
	pulseSize = 13,
	opacity = 1,
}) => {
	const length = approxLength(points);
	return (
		<svg width={1080} height={1920} style={{position: 'absolute', inset: 0, overflow: 'visible', opacity}}>
			<path
				d={cubicPath(...points)}
				fill="none"
				stroke={color}
				strokeOpacity={0.16}
				strokeWidth={width + 8}
				strokeLinecap="round"
				strokeDasharray={length}
				strokeDashoffset={length * (1 - progress)}
			/>
			<path
				d={cubicPath(...points)}
				fill="none"
				stroke={color}
				strokeWidth={width}
				strokeLinecap="round"
				strokeDasharray={length}
				strokeDashoffset={length * (1 - progress)}
			/>
			{pulses
				.filter((t) => t > 0 && t < 1 && t <= progress)
				.map((t, i) => {
					const p = cubic(...points, t);
					const fade = Math.min(1, t * 8, (1 - t) * 8);
					return (
						<g key={i} opacity={fade}>
							<circle cx={p.x} cy={p.y} r={pulseSize * 1.9} fill={pulseColor} opacity={0.16} />
							<circle cx={p.x} cy={p.y} r={pulseSize} fill={pulseColor} stroke="#fff" strokeWidth={3} />
						</g>
					);
				})}
		</svg>
	);
};
