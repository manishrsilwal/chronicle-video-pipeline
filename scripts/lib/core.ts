import fs from 'node:fs';
import path from 'node:path';
import {execFileSync, spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {LEAD, beatWindows} from '../../src/timeline';
import type {Beat, CaptionGroup, Episode, Timings, Word} from '../../src/types';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const channel = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/channel.json'), 'utf8'));
/** sent to Wikipedia, Commons and source sites, which ask automated clients to say who they are */
export const userAgent = `chronicle/1.0 (${channel.contact ?? channel.name ?? 'video pipeline'})`;
/** a prompt file with {{name}} and {{handle}} filled from config/channel.json */
export const readPrompt = (file: string) =>
  fs.readFileSync(path.join(ROOT, 'prompts', file), 'utf8').replaceAll('{{name}}', channel.name).replaceAll('{{handle}}', channel.handle).replaceAll('{{endCard}}', channel.brand?.endCard ?? 'the logo end card');
export const epDir = (slug: string) => path.join(ROOT, 'episodes', slug);
export const outDir = (slug: string) => path.join(epDir(slug), 'out');

export const readJson = <T>(p: string): T => JSON.parse(fs.readFileSync(p, 'utf8'));
export const writeJson = (p: string, v: unknown) => {
  fs.mkdirSync(path.dirname(p), {recursive: true});
  fs.writeFileSync(p, JSON.stringify(v, null, 2) + '\n');
};
export const readEpisode = (slug: string): Episode => {
  const p = path.join(epDir(slug), 'episode.json');
  if (!fs.existsSync(p)) throw new Error(`No episode.json in episodes/${slug}. Write one (Claude Code or "npm run script -- ${slug}") first.`);
  return readJson<Episode>(p);
};

export const log = (...a: unknown[]) => console.log('\x1b[33m▸\x1b[0m', ...a);
export const warn = (...a: unknown[]) => console.log('\x1b[31m!\x1b[0m', ...a);

/** load GEMINI_API_KEY etc. from .env without a dependency */
export const loadEnv = () => {
  const p = path.join(ROOT, '.env');
  if (!fs.existsSync(p)) return;
  for (const line of fs.readFileSync(p, 'utf8').split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
};

/** Remotion ships its own ffmpeg, so nothing extra to install */
export const ffmpeg = (args: string[]) => execFileSync('npx', ['remotion', 'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', ...args], {cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit']});

/* ---------------- words ---------------- */

/** split narration into display words; dashes and stray punctuation stick to the previous word */
export const splitWords = (say: string) => {
  const raw = say.replace(/\s+—\s+/g, '— ').replace(/\s+/g, ' ').trim().split(' ');
  const out: string[] = [];
  for (const w of raw) {
    if (!w) continue; // a silent beat (chapter card) has no words
    if (!/[A-Za-z0-9]/.test(w) && out.length) out[out.length - 1] += w;
    else out.push(w);
  }
  return out;
};
export const scriptWords = (ep: Episode) => ep.beats.flatMap((b, i) => splitWords(b.say).map((w) => ({w, beat: i})));
export const fullScript = (ep: Episode) => ep.beats.map((b) => b.say.trim()).filter(Boolean).join('\n\n');
export const wordCount = (ep: Episode) => scriptWords(ep).length;
/** `tts` is `say` plus <tags>: strip the tags and the words must be identical, or the voice reads `say` */
export const untag = (s: string) => s.replace(/<[^<>]*>/g, ' ').replace(/\s+/g, ' ').trim();
export const ttsMismatch = (b: {say: string; tts?: string}) => b.tts !== undefined && splitWords(untag(b.tts)).join(' ') !== splitWords(b.say).join(' ');
export const spokenText = (b: {say: string; tts?: string}) => (b.tts && !ttsMismatch(b) ? b.tts : b.say);
/** the whole narration in one piece, tags included: what the voice reads in one go, for a Short and a long video alike */
export const narrationText = (ep: Episode) => ep.beats.map((b) => spokenText(b).trim()).filter(Boolean).join('\n\n');
/** a recording much shorter than the script means the voice stopped before the end */
export const stoppedEarly = (words: number, wpm: number, seconds: number) => seconds < (words / wpm) * 60 * 0.7;
export const nrm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

/* ---------------- wav ---------------- */

export const wavFromPcm16 = (pcm: Buffer, rate = 24000, ch = 1) => {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVE', 8);
  h.write('fmt ', 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(ch, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * ch * 2, 28);
  h.writeUInt16LE(ch * 2, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
};

const readWav = (p: string) => {
  const b = fs.readFileSync(p);
  let off = 12, rate = 0, block = 0;
  while (off < b.length - 8) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'fmt ') {
      rate = b.readUInt32LE(off + 12);
      block = b.readUInt16LE(off + 20);
    }
    if (id === 'data') return {rate, block, data: b.subarray(off + 8, off + 8 + Math.min(size, b.length - off - 8))};
    off += 8 + size + (size % 2);
  }
  throw new Error('not a PCM wav: ' + p);
};
/** duration of a PCM wav, read from its header */
export const wavDuration = (p: string) => {
  const {rate, block, data} = readWav(p);
  return data.length / (rate * block);
};
/** put silence into a 16-bit wav: `add` seconds at each `at` (seconds in the file as it is now, in order) */
export const padWav = (p: string, pauses: {at: number; add: number}[]) => {
  const {rate, block, data} = readWav(p);
  const byte = (s: number) => Math.round(s * rate) * block;
  // never open a pause inside a word: word times can be a little off, so each cut moves to the quietest 60 ms within 0.45 s of it
  const level = (from: number, to: number) => {
    let sum = 0;
    for (let i = Math.max(0, from); i < Math.min(data.length - 1, to); i += block) sum += data.readInt16LE(i) ** 2;
    return sum;
  };
  const quietest = (s: number) => {
    let best = s, low = level(byte(s - 0.03), byte(s + 0.03));
    for (let d = 0.01; d <= 0.45; d += 0.01)
      for (const x of [s - d, s + d]) {
        const l = x < 0.03 || byte(x + 0.03) > data.length ? Infinity : level(byte(x - 0.03), byte(x + 0.03));
        if (l < low * 0.5) (best = x), (low = l);
      }
    return best;
  };
  const cuts = [0, ...pauses.map((x) => (x.at < 0.05 ? 0 : byte(quietest(x.at)))), data.length];
  const pcm = cuts.slice(1).flatMap((end, i) => [data.subarray(cuts[i], end), Buffer.alloc(pauses[i] ? byte(pauses[i].add) : 0)]);
  fs.writeFileSync(p, wavFromPcm16(Buffer.concat(pcm), rate, block / 2));
};

/* ---------------- timings ---------------- */

const PAUSE = (w: string) => (/[.!?]["”’]?$/.test(w) ? 0.42 : /[,;:—–]$/.test(w) ? 0.2 : 0);

/** spread the script over a duration by word length and punctuation; used before real alignment */
export const estimateWords = (ep: Episode, dur: number): Word[] => {
  const sw = scriptWords(ep);
  const weight = sw.map(({w}) => 0.12 + 0.055 * w.replace(/[^A-Za-z0-9]/g, '').length + (/\d/.test(w) ? 0.25 : 0));
  const pauses = sw.map(({w}, i) => PAUSE(w) + (i < sw.length - 1 && sw[i + 1].beat !== sw[i].beat ? 0.25 : 0));
  const total = weight.reduce((a, b) => a + b, 0) + pauses.reduce((a, b) => a + b, 0);
  const s = (dur - 0.2) / total;
  let t = 0.1;
  return sw.map(({w, beat}, i) => {
    const a = t, b = t + weight[i] * s;
    t = b + pauses[i] * s;
    return {w, a: +a.toFixed(3), b: +b.toFixed(3), beat};
  });
};

const NUMBER = /^(a|and|oh|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|(thir|four|fif|six|seven|eigh|nine)teen|(twen|thir|for|fif|six|seven|eigh|nine)ty|hundred|thousand|million|billion)$/;
const isNumber = (w: string) => w.toLowerCase().split(/[-–]/).every((p) => NUMBER.test(p.replace(/[^a-z]/g, '')));

/** a voice tag read aloud ("long pause") instead of obeyed: when it was said, or null */
export const spokenTag = (ep: Episode, rec: {text: string; a: number}[]) => {
  const said = new Set(scriptWords(ep).map((x) => nrm(x.w)));
  const i = rec.findIndex((r, k) => nrm(r.text) === 'pause' && !said.has('pause') && ['short', 'medium', 'long'].includes(nrm(rec[k - 1]?.text ?? '')));
  return i < 0 ? null : {text: `${rec[i - 1].text} ${rec[i].text}`, at: rec[i - 1].a};
};

/** align recognised words (with times) to the script words; unmatched script words are interpolated */
export const alignWords = (ep: Episode, rec: {text: string; a: number; b: number}[], dur: number): Word[] => {
  const sw = scriptWords(ep);
  const S = sw.map((x) => nrm(x.w)), R = rec.map((x) => nrm(x.text));
  const n = S.length, m = R.length;
  const num = sw.map((x) => isNumber(x.w));
  const sim = (a: string, b: string, i: number) => (a === b ? 2 : a && b && (a.startsWith(b) || b.startsWith(a)) ? 1 : (/^\d+$/.test(a) && /[a-z]/.test(b)) || (/^\d+$/.test(b) && num[i]) ? 0 : -1);
  const G = -0.6;
  const D = Array.from({length: n + 1}, () => new Float32Array(m + 1));
  const P = Array.from({length: n + 1}, () => new Uint8Array(m + 1));
  for (let i = 1; i <= n; i++) (D[i][0] = i * G), (P[i][0] = 1);
  for (let j = 1; j <= m; j++) (D[0][j] = j * G), (P[0][j] = 2);
  for (let i = 1; i <= n; i++)
    for (let j = 1; j <= m; j++) {
      const d = D[i - 1][j - 1] + sim(S[i - 1], R[j - 1], i - 1), u = D[i - 1][j] + G, l = D[i][j - 1] + G;
      if (d >= u && d >= l) (D[i][j] = d), (P[i][j] = 0);
      else if (u >= l) (D[i][j] = u), (P[i][j] = 1);
      else (D[i][j] = l), (P[i][j] = 2);
    }
  const match: (number | null)[] = new Array(n).fill(null);
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const p = P[i][j];
    if (i > 0 && j > 0 && p === 0) {
      if (sim(S[i - 1], R[j - 1], i - 1) >= 0) match[i - 1] = j - 1;
      i--, j--;
    } else if (i > 0 && (j === 0 || p === 1)) i--;
    else j--;
  }
  const out: Word[] = sw.map(({w, beat}, i) => ({w, beat, a: match[i] !== null ? rec[match[i]!].a : NaN, b: match[i] !== null ? rec[match[i]!].b : NaN}));
  // whisper hears "seven twenty-five" as one word, "7.25": share its time out over the script's words
  for (let i = 0; i < n; i++) {
    if (match[i] === null || !/^\d+$/.test(R[match[i]!]) || !isNumber(sw[i].w)) continue;
    let lo = i, hi = i;
    const free = (k: number) => k >= 0 && k < n && match[k] === null && sw[k].beat === sw[i].beat && isNumber(sw[k].w);
    while (free(lo - 1)) lo--;
    while (free(hi + 1)) hi++;
    const {a, b} = rec[match[i]!], len = (k: number) => S[k].length, all = S.slice(lo, hi + 1).join('').length;
    for (let k = lo, t = a; k <= hi; k++) (out[k].a = t), (t += ((b - a) * len(k)) / all), (out[k].b = t);
    i = hi;
  }
  // fill gaps by interpolating between known neighbours
  for (let i = 0; i < n; i++) {
    if (!isNaN(out[i].a)) continue;
    let j = i;
    while (j < n && isNaN(out[j].a)) j++;
    const left = i > 0 ? out[i - 1].b : 0.05, right = j < n ? out[j].a : dur - 0.05, k = j - i;
    for (let q = 0; q < k; q++) {
      out[i + q].a = left + ((right - left) * q) / k;
      out[i + q].b = left + ((right - left) * (q + 1)) / k;
    }
  }
  return out.map((x) => ({...x, a: +x.a.toFixed(3), b: +Math.max(x.a + 0.05, x.b).toFixed(3)}));
};

/** pauses in a recording, from ffmpeg's silencedetect (Remotion's ffmpeg has it) */
export const silences = (wav: string, noiseDb = -40, minDur = 0.2) => {
  const r = spawnSync('npx', ['remotion', 'ffmpeg', '-hide_banner', '-nostats', '-i', wav, '-af', `silencedetect=noise=${noiseDb}dB:d=${minDur}`, '-f', 'null', '-'], {cwd: ROOT, encoding: 'utf8'});
  const out: [number, number][] = [];
  let start: number | null = null;
  for (const m of (r.stderr ?? '').matchAll(/silence_(start|end): ([\d.]+)/g)) {
    if (m[1] === 'start') start = +m[2];
    else if (start !== null) out.push([start, +m[2]]), (start = null);
  }
  return joinPauses(out);
};
/** a click or breath inside a pause splits it in two; no word is that short, so it is one pause */
export const joinPauses = (sil: [number, number][], maxClick = 0.1) => {
  const out: [number, number][] = [];
  for (const [a, b] of sil) {
    const last = out.at(-1);
    if (last && a - last[1] < maxClick) last[1] = b;
    else out.push([a, b]);
  }
  return out;
};

/** whisper gives good word starts but poor ends: pull starts out of pauses, end each word where the next begins or a pause starts */
export const snapToSilences = (words: Word[], sil: [number, number][], dur: number): Word[] => {
  const w = words.map((x) => ({...x}));
  for (const x of w) {
    const s = sil.find(([a, b]) => x.a >= a - 0.02 && x.a < b);
    if (s) x.a = s[1];
  }
  // a line's first word timed on the tail of the line before it: it really starts after the pause between them
  for (let i = 1; i < w.length - 1; i++) {
    const p = w[i].beat !== w[i - 1].beat && !sil.some(([, b]) => Math.abs(b - w[i].a) < 0.1) && sil.find(([a, b]) => a > w[i].a && a < w[i].a + 0.5 && b - a > 0.35 && w[i + 1].a > b - 0.05);
    if (p) w[i].a = p[1];
  }
  // the first word after a pause starts when the pause ends
  for (let i = 1; i < w.length; i++) {
    const p = sil.find(([a, b]) => a > w[i - 1].a && b < w[i].a && w[i].a - b < 1.5);
    if (p) w[i].a = p[1];
  }
  for (let i = 1; i < w.length; i++) if (w[i].a < w[i - 1].a + 0.04) w[i].a = w[i - 1].a + 0.04;
  for (let i = 0; i < w.length; i++) {
    const next = w[i + 1]?.a ?? dur;
    const pause = sil.find(([a]) => a > w[i].a + 0.05 && a < next);
    w[i].b = +Math.max(w[i].a + 0.05, pause ? pause[0] : next - 0.02).toFixed(3);
    w[i].a = +w[i].a.toFixed(3);
  }
  return w;
};

/** caption chunks: at most 3 words and ~17 characters, broken after punctuation */
export const captionGroups = (words: Word[], maxChars = 17): CaptionGroup[] => {
  const out: CaptionGroup[] = [];
  let cur: number[] = [];
  const flush = () => {
    if (cur.length) out.push({words: cur, a: words[cur[0]].a, b: 0});
    cur = [];
  };
  words.forEach((w, i) => {
    const len = [...cur.map((k) => words[k].w), w.w].join(' ').length;
    if (cur.length && (cur.length >= 3 || len > maxChars || words[cur[0]].beat !== w.beat)) flush();
    cur.push(i);
    if (/[.,;?!:—]["”’]?$/.test(w.w)) flush();
  });
  flush();
  out.forEach((g, i) => {
    const last = words[g.words[g.words.length - 1]];
    const next = out[i + 1]?.a ?? last.b + 0.6;
    g.b = +Math.min(next, last.b + 0.35).toFixed(3);
  });
  return out;
};

/** a chapter card is silent (say: ""). The pause between the lines around it holds the whole break: the last picture stays and
 *  fades out (CHAPTER_TAIL), the card, then the next picture is up CHAPTER_LEAD before its first word. The fades are in src/timeline.ts */
export const CHAPTER_PAUSE = 6;
const CHAPTER_TAIL = 1.3, CHAPTER_LEAD = 0.9;
const isChapter = (b?: Beat) => b?.scene.type === 'title' && isSilent(b);
export const isSilent = (b: {say: string}) => !splitWords(b.say).length;
/** how long a silent beat lasts: a clip heard with its own sound (`hold`) sets its own length */
export const pauseOf = (b: Beat) => (b.scene.type === 'broll' && b.scene.hold ? b.scene.hold + 0.5 : CHAPTER_PAUSE);
/** silent beats in a row (the opening title, then a chapter card) share one pause: the length of the run up to and including beat i */
const runTo = (ep: Episode, i: number): number => (ep.beats[i] && isSilent(ep.beats[i]) ? pauseOf(ep.beats[i]) + runTo(ep, i - 1) : 0);
/** widen the recording's own pause at every silent beat to pauseOf(beat); later words move along. A second run finds the pause there and adds nothing */
export const openPauses = (ep: Episode, words: Word[], dur: number, sil: [number, number][] = []) => {
  const out = words.map((w) => ({...w}));
  const pauses: {at: number; add: number}[] = [];
  let shift = 0;
  ep.beats.forEach((b, i) => {
    const last = isSilent(b) && !(ep.beats[i + 1] && isSilent(ep.beats[i + 1])), room = runTo(ep, i);
    const j = last ? out.findIndex((w) => w.beat > i) : -1;
    // opening on a clip's own sound: the room goes in front of the first word
    if (j === 0) {
      const to = Math.max(out[0].a, sil.find(([a]) => a < 0.1)?.[1] ?? 0), add = room - to;
      out[0].a = +to.toFixed(3), out[0].b = +Math.max(out[0].b, to + 0.05).toFixed(3);
      if (add < 0.05) return;
      pauses.push({at: 0, add});
      shift += add;
      for (const w of out) (w.a = +(w.a + add).toFixed(3)), (w.b = +(w.b + add).toFixed(3));
      return;
    }
    if (j < 1) return;
    // trust the recording's silence over word times, which whisper can put on the wrong side of a long pause
    const len = ([a, b]: [number, number]) => b - a, gap = ([a, b]: [number, number]) => Math.min(Math.abs(a - out[j].a), Math.abs(b - out[j].a));
    const within = (n: number) => sil.map(([a, b]): [number, number] => [a + shift, b + shift]).filter(([a, b]) => a > (out[j - n]?.a ?? -1) && b < (out[j + n]?.a ?? Infinity) + 0.05);
    // a break opened by an earlier run is longer than any pause in speech, so look for it a few words either way
    const opened = within(4).filter((x) => len(x) > room - 0.4).sort((x, y) => gap(x) - gap(y))[0];
    // a misheard name can be timed after the pause, so if none sits between the two words take the longest close by: never cut into speech
    const real = opened ?? [1, 3].map((n) => within(n).sort((x, y) => len(y) - len(x))[0]).find(Boolean);
    if (real) {
      for (let k = j - 1, end = real[0]; k >= 0 && out[k].b > end; end = out[k].a, k--) (out[k].b = +end.toFixed(3)), (out[k].a = +Math.min(out[k].a, end - 0.05).toFixed(3));
      for (let k = j, at = real[1]; k < out.length && out[k].a < at; at = out[k].a + 0.04, k++) (out[k].a = +at.toFixed(3)), (out[k].b = +Math.max(out[k].b, at + 0.05).toFixed(3));
      out[j - 1].b = +real[0].toFixed(3), out[j].a = +real[1].toFixed(3);
    }
    const from = out[j - 1].b, to = out[j].a, add = room - (to - from);
    if (add < 0.05) return;
    pauses.push({at: (from + to) / 2 - shift, add});
    shift += add;
    for (const w of out.slice(j)) (w.a = +(w.a + add).toFixed(3)), (w.b = +(w.b + add).toFixed(3));
  });
  return {words: out, dur: dur + shift, pauses};
};

export const buildTimings = (ep: Episode, words: Word[], dur: number, estimated: boolean): Timings => ({
  dur: +dur.toFixed(3),
  words,
  beats: ep.beats.map((_, i) => {
    const ws = words.filter((w) => w.beat === i);
    const before = words.filter((w) => w.beat < i).at(-1)?.b ?? 0, first = (ws[0] ?? words.find((w) => w.beat > i))?.a ?? dur;
    const k = Math.min(1, (first - before) / CHAPTER_PAUSE); // a break not opened up yet (an estimate over a real recording) shares out what there is
    // the picture after a chapter card is up before its first word
    const start = isChapter(ep.beats[ws.length ? i - 1 : i]) ? first - (CHAPTER_LEAD - LEAD) * k : first;
    if (!ws.length) return {start: +(before + (isChapter(ep.beats[i]) && i > 0 && !isSilent(ep.beats[i - 1]) ? (CHAPTER_TAIL + LEAD) * k : 0.5) + runTo(ep, i - 1)).toFixed(3), end: +start.toFixed(3)};
    return {start: +start.toFixed(3), end: ws[ws.length - 1]?.b ?? 0};
  }),
  captions: captionGroups(words),
  estimated,
});

/* ---------------- srt ---------------- */
const ts = (s: number) => {
  const ms = Math.round(s * 1000), h = Math.floor(ms / 3600000), m = Math.floor((ms % 3600000) / 60000), sec = Math.floor((ms % 60000) / 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};
/** phrase-length cues for platform uploads (burned-in captions are shorter), with the words heard in a clip's own sound */
/** a line spoken as a Title Case title ("Rasputin Didn't Die the Way His Killer Said.") reads in sentence case like every other cue;
 *  a word stays capitalised if the script capitalises it mid-sentence somewhere else (a name) */
export const sentenceCase = (words: Word[]): Word[] => {
  const cap = (w: string) => /^[A-Z]/.test(w);
  const mid = (i: number) => i > 0 && words[i - 1].beat === words[i].beat && !/[.?!:]["”’]?$/.test(words[i - 1].w);
  const beats = [...new Set(words.map((w) => w.beat))];
  const titled = new Set(beats.filter((bt) => {
    const ws = words.map((w, i) => ({w, i})).filter((x) => x.w.beat === bt && mid(x.i) && x.w.w.replace(/\W/g, '').length > 3);
    return ws.length >= 3 && ws.filter((x) => cap(x.w.w)).length / ws.length >= 0.75;
  }));
  const names = new Set(words.filter((w, i) => !titled.has(w.beat) && mid(i) && cap(w.w)).map((w) => w.w.replace(/\W+$/, '')));
  return words.map((w, i) => (titled.has(w.beat) && mid(i) && cap(w.w) && !names.has(w.w.replace(/\W+$/, '')) ? {...w, w: w.w[0].toLowerCase() + w.w.slice(1)} : w));
};
export const toSrt = (t: Timings, ep?: Episode) => {
  const cues: {a: number; b: number; text: string}[] = [];
  let cur: Word[] = [];
  sentenceCase(t.words).forEach((w, i) => {
    cur.push(w);
    const nx = t.words[i + 1];
    const len = cur.map((x) => x.w).join(' ').length;
    if (!nx || (/[.,;?!:—]["”’]?$/.test(w.w) && len > 12) || len > 42 || nx.beat !== w.beat) {
      cues.push({a: cur[0].a, b: Math.min(w.b + 0.3, nx?.a ?? w.b + 0.6), text: cur.map((x) => x.w).join(' ')});
      cur = [];
    }
  });
  const wins = beatWindows(t);
  ep?.beats.forEach((b, i) => b.scene.type === 'broll' && b.scene.heard?.forEach((h) => cues.push({a: wins[i].start + h.from, b: wins[i].start + h.to, text: `[Original audio] ${h.text}`})));
  cues.sort((x, y) => x.a - y.a);
  return cues.map((c, i) => `${i + 1}\n${ts(c.a)} --> ${ts(c.b)}\n${c.text}\n`).join('\n');
};

/* ---------------- tone: how fast and how gravely the narrator reads (config gemini.tones) ---------------- */
export const TONES = ['grave', 'neutral', 'brisk'] as const;
export type Tone = (typeof TONES)[number];
type ToneCfg = {style: string; wpm: number};
export const toneOf = (ep?: {tone?: Tone}): Tone => ep?.tone ?? channel.gemini.defaultTone ?? 'neutral';
export const toneCfg = (tone: Tone): ToneCfg => channel.gemini.tones?.[tone] ?? {style: channel.gemini.voiceStyle, wpm: channel.wpm};
/** words per minute the episode will be read at, for length estimates */
export const wpmOf = (ep?: {tone?: Tone}) => toneCfg(toneOf(ep)).wpm;
/** config targets are set for channel.wpm; a faster tone gets proportionally more words for the same running time */
export const targetFor = (format: 'short' | 'wide', tone: Tone) => {
  const t = channel.targets[format];
  const k = toneCfg(tone).wpm / channel.wpm;
  return {minWords: Math.round(t.minWords * k), maxWords: Math.round(t.maxWords * k)};
};
/** for prompts written before the tone is chosen: "95–115 (grave), 111–135 (neutral) or 124–150 (brisk)" */
export const wordsByTone = (format: 'short' | 'wide') => {
  const r = TONES.map((tn) => `${targetFor(format, tn).minWords}–${targetFor(format, tn).maxWords} (${tn})`);
  return `${r.slice(0, -1).join(', ')} or ${r.at(-1)}`;
};
