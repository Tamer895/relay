import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';
import {fontFamily} from '../config/theme';

loadFont({
	family: fontFamily,
	url: staticFile('fonts/Manrope-Variable.ttf'),
	weight: '200 800',
	format: 'truetype',
});
