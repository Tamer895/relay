import {Audio} from '@remotion/media';
import {interpolate, Sequence, staticFile, useVideoConfig} from 'remotion';
import {music, pauseAmount, sfxCues, sfxFiles} from '../config/sound';

export const MusicBed: React.FC<{volume: number}> = ({volume}) => {
	const {durationInFrames} = useVideoConfig();
	return (
		<Audio
			src={staticFile(music.src)}
			trimBefore={music.trimBefore}
			volume={(f) => {
				const level = interpolate(pauseAmount(f), [0, 1], [music.underSpeech, music.inPause]);
				const fade = interpolate(f, [0, music.fadeIn, durationInFrames - music.fadeOut, durationInFrames - 1], [0, 1, 1, 0], {
					extrapolateLeft: 'clamp',
					extrapolateRight: 'clamp',
				});
				return level * fade * volume * 2;
			}}
		/>
	);
};

export const SfxLayer: React.FC<{volume: number}> = ({volume}) => (
	<>
		{sfxCues.map((c, i) => {
			const file = sfxFiles[c.sfx];
			return (
				<Sequence key={i} from={Math.max(0, c.at - file.peak)} name={`SFX ${c.sfx}`} layout="none">
					<Audio src={staticFile(file.src)} volume={c.gain * volume * 2} />
				</Sequence>
			);
		})}
	</>
);
