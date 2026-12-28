import {Audio} from '@remotion/media';
import {AbsoluteFill, staticFile, useVideoConfig} from 'remotion';
import {z} from 'zod';
import {Background} from './components/Background';
import {Captions} from './components/Captions';
import {Scene} from './components/Scene';
import {MusicBed, SfxLayer} from './components/SoundLayer';
import {colors} from './config/theme';
import {scenes, VOICEOVER_FILE} from './config/timeline';
import './lib/fonts';
import {Scene01Problem} from './scenes/Scene01Problem';
import {Scene02Integration} from './scenes/Scene02Integration';
import {Scene03Conversation} from './scenes/Scene03Conversation';
import {Scene04Lead} from './scenes/Scene04Lead';
import {Scene05Analytics} from './scenes/Scene05Analytics';
import {Scene06CRM} from './scenes/Scene06CRM';
import {Scene07Benefits} from './scenes/Scene07Benefits';
import {Scene08CTA} from './scenes/Scene08CTA';

export const productExplainerSchema = z.object({
	showCaptions: z.boolean().describe('Субтитры'),
	music: z.boolean().describe('Фоновая музыка'),
	sfx: z.boolean().describe('Звуковые эффекты'),
	musicVolume: z.number().min(0).max(1).step(0.05).describe('Громкость музыки'),
	sfxVolume: z.number().min(0).max(1).step(0.05).describe('Громкость эффектов'),
});

export type ProductExplainerProps = z.infer<typeof productExplainerSchema>;

export const ProductExplainer: React.FC<ProductExplainerProps> = ({showCaptions, music, sfx, musicVolume, sfxVolume}) => {
	const {durationInFrames} = useVideoConfig();
	return (
		<AbsoluteFill style={{backgroundColor: colors.bg}}>
			<Background />
			<Scene {...scenes.s1}>
				<Scene01Problem />
			</Scene>
			<Scene {...scenes.s2}>
				<Scene02Integration />
			</Scene>
			<Scene {...scenes.s3}>
				<Scene03Conversation />
			</Scene>
			<Scene {...scenes.s4}>
				<Scene04Lead />
			</Scene>
			<Scene {...scenes.s5}>
				<Scene05Analytics />
			</Scene>
			<Scene {...scenes.s6}>
				<Scene06CRM />
			</Scene>
			<Scene {...scenes.s7}>
				<Scene07Benefits />
			</Scene>
			<Scene {...scenes.s8} to={durationInFrames}>
				<Scene08CTA />
			</Scene>
			{showCaptions ? <Captions /> : null}
			<Audio src={staticFile(VOICEOVER_FILE)} />
			{music ? <MusicBed volume={musicVolume} /> : null}
			{sfx ? <SfxLayer volume={sfxVolume} /> : null}
		</AbsoluteFill>
	);
};
