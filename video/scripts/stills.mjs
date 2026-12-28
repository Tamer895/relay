// QC helper: renders a list of frames from one bundle and tiles them into a contact sheet.
// Usage: node scripts/stills.mjs <name> <frame> [frame...]
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {bundle} from '@remotion/bundler';
import {renderStill, selectComposition} from '@remotion/renderer';

const [name = 'sheet', ...frameArgs] = process.argv.slice(2);
const frames = frameArgs.map(Number);
const outDir = path.join(process.cwd(), 'out/stills', name);
fs.mkdirSync(outDir, {recursive: true});

const serveUrl = await bundle({entryPoint: path.join(process.cwd(), 'src/index.ts')});
const composition = await selectComposition({serveUrl, id: 'ProductExplainer', inputProps: {}});
console.log(`duration ${composition.durationInFrames} frames`);

const files = [];
for (const frame of frames) {
	const output = path.join(outDir, `f${String(frame).padStart(4, '0')}.png`);
	await renderStill({composition, serveUrl, frame, output, scale: 0.4, inputProps: {}});
	files.push(output);
}

const cols = Math.min(4, files.length);
const sheet = path.join(process.cwd(), 'out/stills', `${name}.jpg`);
const inputs = files.flatMap((f) => ['-i', f]);
const labels = files.map((_, i) => `[${i}:v]pad=iw+8:ih+8:4:4:color=red[v${i}]`).join(';');
const layoutStr = files.map((_, i) => `${(i % cols) * 440}_${Math.floor(i / cols) * 776}`).join('|');
execFileSync('ffmpeg', [
	'-y',
	'-loglevel',
	'error',
	...inputs,
	'-filter_complex',
	`${labels};${files.map((_, i) => `[v${i}]`).join('')}xstack=inputs=${files.length}:layout=${layoutStr}:fill=white`,
	'-q:v',
	'3',
	sheet,
]);
console.log(sheet);
