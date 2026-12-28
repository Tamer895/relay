import type {Channel} from '../config/content';
import {colors} from '../config/theme';
import {BrandGlyph} from './Icons';
import {StatusChip, type ChipTone} from './StatusChip';

type ChipState = {label: string; tone: ChipTone};

/** Content of one row in the leads list: who, where from, which status. */
export const LeadRowContent: React.FC<{
	initials: string;
	name: string;
	manager: string;
	channel: Channel;
	status: ChipState;
	statusTo?: ChipState;
	statusT?: number;
	/** Opacity of everything except the emphasised column. */
	dim?: number;
	channelFocus?: number;
	statusFocus?: number;
}> = ({initials, name, manager, channel, status, statusTo, statusT = 0, dim = 1, channelFocus = 0, statusFocus = 0}) => (
	<>
		<div style={{opacity: dim, display: 'flex', alignItems: 'center', gap: 22, flex: 1}}>
			<div style={{width: 76, height: 76, borderRadius: 38, background: colors.blueSoft, color: colors.blue, display: 'grid', placeItems: 'center', fontSize: 34, fontWeight: 800}}>
				{initials}
			</div>
			<div>
				<div style={{fontSize: 36, fontWeight: 800, color: colors.ink, letterSpacing: '-0.02em'}}>{name}</div>
				<div style={{fontSize: 26, fontWeight: 600, color: colors.muted}}>{manager}</div>
			</div>
		</div>
		<div
			style={{
				width: 70,
				height: 70,
				borderRadius: 22,
				display: 'grid',
				placeItems: 'center',
				background: colors.white,
				boxShadow: `0 0 0 ${channelFocus * 4}px rgba(40,69,245,0.25), 0 6px 14px rgba(20,20,20,${0.06 + channelFocus * 0.08})`,
				transform: `scale(${1 + channelFocus * 0.1})`,
				opacity: channel === 'ad' ? 0 : 1,
			}}
		>
			{channel !== 'ad' ? <BrandGlyph channel={channel} size={40} /> : null}
		</div>
		<div style={{width: 380, flexShrink: 0, display: 'flex', justifyContent: 'flex-end', transform: `scale(${1 + statusFocus * 0.06})`, transformOrigin: 'right center', opacity: Math.max(dim, statusFocus)}}>
			<StatusChip from={status} to={statusTo} t={statusT} size={28} />
		</div>
	</>
);
