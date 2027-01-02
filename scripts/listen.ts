/** Listening test: Gemini listens to a file's sound and says what it hears. An opinion, not a measurement; your own ears decide.
 *  npm run listen -- <slug | audio or video file> ["question"]      (sends the sound to Google)
 *  The model was chosen by a blind test on music already judged by a person, January 2027: gemini-4-helium heard the real sounds at the right
 *  second; gemini-3.6-flash and gemini-3.5-flash-lite invented instruments. Repeat such a test before you change it. */
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {api, jsonFrom, retry} from './lib/gemini';

const MOODS = ['scary', 'tense', 'heroic_triumphant', 'cute_spooky_cartoon', 'funny', 'sad', 'happy'] as const;
const ASK = `Listen to the whole recording. You have not been told what it is for, and you must not guess what answer is wanted.
Return only JSON: {"first_impression": "one plain sentence: what scene would this music or sound belong to", "scores": {${MOODS.map((m) => `"${m}": 0-10`).join(', ')}}, "sounds_like_country": "...", "instruments": ["..."], "moments": [{"at": "M:SS", "heard": "...", "feels": "..."}], "problems": [{"at": "M:SS", "what": "a word that is unclear or swallowed, music fighting the voice, a harsh, silly or broken sound, a sudden gap"}]}
Give at most 8 moments. List a problem only if you really hear it; an empty list is a good answer.`;

export const listen = async (file: string, question = '', model = process.env.LISTEN_MODEL || 'gemini-4-helium') => {
  const mp3 = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'listen-')), 'a.mp3');
  try {
    execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-map_metadata', '-1', '-ac', '1', '-b:a', '96k', mp3]);
    const data = fs.readFileSync(mp3);
    if (data.length > 14e6) throw new Error('too long to send in one piece (about 19 minutes at most)');
    const text = ASK + (question ? `\nAlso add "answer": your answer to this question: ${question}` : '');
    const j = await retry('listen', () => api('POST', '/interactions', {model, input: [{type: 'user_input', content: [{type: 'text', text}, {type: 'audio', data: data.toString('base64'), mime_type: 'audio/mp3'}]}]}));
    return jsonFrom(j.output_text ?? (j.steps ?? j.outputs ?? []).flatMap((s: any) => s.content ?? [s]).map((c: any) => c.text ?? '').join(''));
  } finally { fs.rmSync(path.dirname(mp3), {recursive: true, force: true}); }
};

if (process.argv[1]?.endsWith('listen.ts')) {
  const [what, question] = process.argv.slice(2), out = `episodes/${what}/out`;
  const file = what && fs.existsSync(what) && fs.statSync(what).isFile() ? what : ['short', 'short-draft', 'wide', 'wide-draft'].map((k) => `${out}/${what}-${k}.mp4`).find((f) => fs.existsSync(f));
  if (!file) throw new Error('usage: npm run listen -- <slug | file> ["question"]');
  listen(file, question).then((r) => console.log(JSON.stringify(r, null, 1)));
}
