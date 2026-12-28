import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {
	downloadWhisperModel,
	installWhisperCpp,
	toCaptions,
	transcribe,
} from '@remotion/install-whisper-cpp';

const root = process.cwd();
const whisperPath = path.join(root, 'whisper.cpp');
const whisperCppVersion = '1.9.6';
const model = 'large-v3-turbo';
const input = path.join(root, 'public/audio/voiceover.mp3');
const wav = path.join(root, '.cache/voiceover-16k.wav');
const output = path.join(root, 'src/config/transcript.raw.json');

fs.mkdirSync(path.dirname(wav), {recursive: true});
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', input, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', wav]);

await installWhisperCpp({to: whisperPath, version: whisperCppVersion});
const modelFolder = path.join(whisperPath, 'models');
await downloadWhisperModel({model, folder: modelFolder, printOutput: false});

const whisperOutput = await transcribe({
	inputPath: wav,
	whisperPath,
	whisperCppVersion,
	model,
	modelFolder,
	language: 'ru',
	tokenLevelTimestamps: true,
	// whisper.cpp >= 1.9 enables flash attention by default, which silently disables DTW timestamps.
	additionalArgs: ['--no-flash-attn'],
	printOutput: false,
});

const {captions} = toCaptions({whisperCppOutput: whisperOutput});
fs.writeFileSync(output, JSON.stringify(captions, null, '\t'));
console.log(`Saved ${captions.length} captions to ${path.relative(root, output)}`);
console.log(captions.map((c) => `${(c.startMs / 1000).toFixed(2)} ${c.text}`).join('\n'));
