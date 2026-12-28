import {colors, fontFamily, layout, shadow} from '../config/theme';
import {CheckBadge} from './Icons';

type Grid = {x: number; y: number; colW: number; rowH: number; gapX: number; gapY: number};

export const gridCell = (grid: Grid, index: number) => ({
	x: grid.x + (index % 2) * (grid.colW + grid.gapX),
	y: grid.y + Math.floor(index / 2) * (grid.rowH + grid.gapY),
	w: grid.colW,
	h: grid.rowH,
});

export const factGridCell = (i: number) => gridCell(layout.factGrid, i);
export const factTrayCell = (i: number) => gridCell(layout.factTray, i);

/** Small structured data card extracted from the conversation. */
export const FactChip: React.FC<{
	label: string;
	value: string;
	check?: number;
	style?: React.CSSProperties;
}> = ({label, value, check = 1, style}) => (
	<div
		style={{
			position: 'absolute',
			display: 'flex',
			alignItems: 'center',
			gap: 16,
			padding: '0 22px 0 18px',
			borderRadius: 26,
			background: colors.white,
			boxShadow: `${shadow(18)}, inset 0 0 0 1.5px rgba(20,20,20,0.05)`,
			fontFamily,
			whiteSpace: 'nowrap',
			...style,
		}}
	>
		<CheckBadge size={40} progress={check} />
		<div style={{lineHeight: 1.1}}>
			<div style={{fontSize: 24, fontWeight: 600, color: colors.muted}}>{label}</div>
			<div style={{fontSize: 32, fontWeight: 800, color: colors.ink, letterSpacing: '-0.02em', marginTop: 4}}>{value}</div>
		</div>
	</div>
);
