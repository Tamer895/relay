import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const raw = JSON.parse(fs.readFileSync(path.join(root, 'src/config/transcript.raw.json'), 'utf8'));
const output = path.join(root, 'src/config/transcript.json');

// Spelling fixes against the approved voiceover script. Timings are never changed.
const corrections = {
	'инстаграма': 'Инстаграма',
	'ватсапа.': 'Ватсапа.',
	'еще': 'ещё',
	'информацию,': 'информацию —',
	'результате': 'результате —',
	'клиентов,': 'клиентов.',
	'работы,': 'работы.',
	'продажами,': 'продажами.',
};

const isPunctuation = (text) => /^[\s,.?!:;—-]+$/.test(text);

const words = [];
for (const token of raw) {
	const startsWord = token.text.startsWith(' ') || words.length === 0;
	if (startsWord && !isPunctuation(token.text)) {
		words.push({
			text: token.text.trim(),
			startMs: token.startMs,
			endMs: token.endMs,
			timestampMs: token.timestampMs,
			confidence: token.confidence,
		});
		continue;
	}
	const last = words[words.length - 1];
	last.text += token.text;
	if (!isPunctuation(token.text)) {
		last.endMs = token.endMs;
		last.confidence = Math.min(last.confidence, token.confidence);
	}
}

for (let i = 0; i < words.length; i++) {
	const fixed = corrections[words[i].text];
	if (fixed) words[i].text = fixed;
	if (i > 0 && /[.?!]$/.test(words[i - 1].text)) {
		words[i].text = words[i].text[0].toUpperCase() + words[i].text.slice(1);
	}
	const next = words[i + 1];
	// A word lasts until the next one starts, so captions never flicker between words.
	if (next && next.startMs > words[i].endMs && next.startMs - words[i].endMs < 250) {
		words[i].endMs = next.startMs;
	}
}

const captions = words.map((w, i) => ({
	text: i === 0 ? w.text : ` ${w.text}`,
	startMs: w.startMs,
	endMs: w.endMs,
	timestampMs: w.timestampMs,
	confidence: w.confidence,
}));

fs.writeFileSync(output, JSON.stringify(captions, null, '\t'));
console.log(`Saved ${captions.length} words`);
console.log(captions.map((c, i) => `${i}\t${(c.startMs / 1000).toFixed(2)}-${(c.endMs / 1000).toFixed(2)}\t${c.text.trim()}`).join('\n'));
