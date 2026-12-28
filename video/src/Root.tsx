import {ALL_FORMATS, Input, UrlSource} from 'mediabunny';
import {Composition, staticFile, type CalculateMetadataFunction} from 'remotion';
import {ProductExplainer, productExplainerSchema, type ProductExplainerProps} from './ProductExplainer';
import {canvas} from './config/theme';
import {END_HOLD_FRAMES, VOICEOVER_FILE} from './config/timeline';

const calculateMetadata: CalculateMetadataFunction<ProductExplainerProps> = async () => {
	const input = new Input({formats: ALL_FORMATS, source: new UrlSource(staticFile(VOICEOVER_FILE))});
	const durationInSeconds = await input.computeDuration();
	return {
		durationInFrames: Math.ceil(durationInSeconds * canvas.fps) + END_HOLD_FRAMES,
	};
};

export const RemotionRoot: React.FC = () => {
	return (
		<Composition
			id="ProductExplainer"
			component={ProductExplainer}
			schema={productExplainerSchema}
			calculateMetadata={calculateMetadata}
			durationInFrames={2088}
			fps={canvas.fps}
			width={canvas.width}
			height={canvas.height}
			defaultProps={{
				showCaptions: true,
				music: true,
				sfx: true,
				musicVolume: 0.5,
				sfxVolume: 0.5,
			}}
		/>
	);
};
