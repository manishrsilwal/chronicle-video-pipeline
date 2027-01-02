import fs from 'node:fs';
import crypto from 'node:crypto';
import https from 'node:https';
import path from 'node:path';
import {ROOT, channel, ffmpeg, log, narrationText, readPrompt, stoppedEarly, toneCfg, ttsMismatch, toneOf, wavFromPcm16, warn, wordCount, wordsByTone} from './core';
import type {Episode} from '../../src/types';

const WAITS = [5, 15, 30, 60, 120, 180];
export const retry = async <T>(what: string, fn: () => Promise<T>, tries = Number((channel.gemini as any).retries ?? 6)): Promise<T> => {
  for (let i = 1; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = String((e as Error).message ?? e);
      if (i >= tries || /no Search grounding/.test(msg) || !/429|500|502|503|504|UNAVAILABLE|RESOURCE_EXHAUSTED|overloaded|high demand|fetch failed|ECONNRESET|socket/i.test(msg)) throw e;
      const wait = WAITS[Math.min(i - 1, WAITS.length - 1)] * 1000;
      warn(`${what}: ${msg.slice(0, 120)} — retry ${i}/${tries - 1} in ${wait / 1000}s`);
      await new Promise((r) => setTimeout(r, wait));
    }
  }
};

const API = 'https://generativelanguage.googleapis.com/v1beta';
export const PREBUILT = new Set('Zephyr Puck Charon Kore Fenrir Leda Orus Aoede Callirrhoe Autonoe Enceladus Iapetus Umbriel Algieba Despina Erinome Algenib Rasalgethi Laomedeia Achernar Alnilam Schedar Gacrux Pulcherrima Achird Zubenelgenubi Vindemiatrix Sadachbia Sadaltager Sulafat'.split(' '));

const key = () => {
  const k = process.env.GEMINI_API_KEY;
  if (!k) throw new Error('GEMINI_API_KEY is not set. Put it in pipeline/.env (see .env.example).');
  return k;
};

/** free tier allows a few requests a minute; space text calls out (config gemini.minIntervalMs) */
let lastCall = 0;
const pace = async () => {
  const gap = Number(process.env.GEMINI_MIN_INTERVAL_MS ?? (channel.gemini as any).minIntervalMs ?? 0);
  const wait = lastCall + gap - Date.now();
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  lastCall = Date.now();
};

export const api = async (method: 'GET' | 'POST', pathQs: string, body?: unknown) => {
  if (method === 'POST') await pace();
  // node:https, not fetch: fetch gives up after 5 minutes without an answer, and a long narration can take longer
  const r = await new Promise<{status: number; text: string}>((ok, no) => {
    const q = https.request(API + pathQs, {method, timeout: 20 * 60e3, headers: {'x-goog-api-key': key(), 'Content-Type': 'application/json'}}, (res) => {
      const got: Buffer[] = [];
      res.on('data', (d) => got.push(d)).on('end', () => ok({status: res.statusCode ?? 0, text: Buffer.concat(got).toString('utf8')})).on('error', no);
    });
    q.on('error', no).on('timeout', () => q.destroy(new Error('no answer from Gemini in 20 minutes')));
    q.end(body ? JSON.stringify(body) : undefined);
  });
  const text = r.text;
  if (r.status < 200 || r.status > 299) {
    if (r.status === 429 && (body as any)?.tools?.some((t: any) => t.type === 'google_search'))
      throw new Error(`429 on a Google Search call. The free tier has no Search grounding: set "research": {"mode": "sources"} in config/channel.json, or turn on billing. ${text.slice(0, 300)}`);
    throw new Error(`${r.status} ${text.slice(0, 600)}`);
  }
  return JSON.parse(text);
};

export type Citation = {url: string; title?: string};

/** one Gemini text call through the Interactions API; with search=true it grounds on Google Search and returns the cited pages */
const CACHE = path.join(ROOT, '.cache/gemini');
const CACHE_HOURS = 48;

/** who writes text: "gemini" or "claude" (config text.provider, env CHRONICLE_TEXT) */
export const textProvider = (): 'gemini' | 'claude' => ((process.env.CHRONICLE_TEXT || (channel as any).text?.provider) === 'claude' ? 'claude' : 'gemini');

/** the pipeline's text tasks; each can run on its own model (config claude.models.<task>, else claude.textModel) */
export type Task = 'research' | 'script' | 'extract' | 'factCheck' | 'revise' | 'cut' | 'cutdowns' | 'review';
const baseModel = () => (channel as any).claude?.textModel ?? 'sonnet';
export const taskModel = (task?: Task): string => (task && (channel as any).claude?.models?.[task]) || baseModel();

export const interact = async (input: string, opts: {model?: string; search?: boolean; task?: Task} = {}) => {
  // the key keeps the model, so switching one task's model re-asks only that task
  const model = textProvider() === 'claude' ? `claude:${taskModel(opts.task)}` : opts.model || process.env.GEMINI_TEXT_MODEL || channel.gemini.textModel;
  // a re-run after a failure reuses answers it already paid for (free tier has a small daily allowance)
  const hash = (m: string) => crypto.createHash('sha256').update(JSON.stringify([m, !!opts.search, input])).digest('hex').slice(0, 32);
  const cf = path.join(CACHE, hash(model) + '.json');
  // also accept an answer Gemini already gave to the same prompt (switching providers mid-topic doesn't pay twice)
  const older = path.join(CACHE, hash(opts.model || process.env.GEMINI_TEXT_MODEL || channel.gemini.textModel) + '.json');
  if (process.env.CHRONICLE_NO_CACHE !== '1')
    for (const f of [cf, older])
      if (fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < CACHE_HOURS * 3600e3) {
        log('(reusing a saved answer)');
        return JSON.parse(fs.readFileSync(f, 'utf8')) as {text: string; citations: Citation[]};
      }
  if (textProvider() === 'claude') {
    // text work on Claude (plan credit); Gemini keeps only the voice
    const {runClaude} = await import('./claude-run');
    const m = taskModel(opts.task);
    const run = (mm: string) => runClaude(input, {tools: opts.search ? ['WebSearch', 'WebFetch'] : [], model: mm, what: `Claude ${opts.task ?? 'text'} (${mm})`, ...(opts.search ? {} : {timeoutMin: 10})});
    // a text-only call takes 1–4 min; one that hangs is killed at 10 and asked once more instead of ending the run;
    // a model id the CLI doesn't know falls back to claude.textModel rather than losing the run
    const text = await run(m).catch((e: Error) => {
      if (/unrecognized model/.test(e.message) && m !== baseModel()) return warn(`${e.message}; using ${baseModel()} for ${opts.task}`), run(baseModel());
      if (!/timed out/.test(e.message)) throw e;
      warn(`${e.message}; asking once more`);
      return run(m);
    });
    if (!text.trim()) throw new Error('Claude returned no text');
    fs.mkdirSync(CACHE, {recursive: true});
    fs.writeFileSync(cf, JSON.stringify({text, citations: []}));
    return {text, citations: [] as Citation[]};
  }
  const call = (m: string, tries?: number) => retry('gemini', () => api('POST', '/interactions', {model: m, input, ...(opts.search ? {tools: [{type: 'google_search'}]} : {})}), tries);
  const fallback: string = (channel.gemini as any).fallbackModel || '';
  let j: any;
  try {
    j = await call(model, fallback ? 3 : undefined);
  } catch (e) {
    if (!fallback || !/503|high demand|overloaded|UNAVAILABLE/i.test(String((e as Error).message))) throw e;
    warn(`${model} is overloaded; using ${fallback} for this step`);
    j = await call(fallback);
  }
  const blocks = (j.steps ?? []).filter((s: any) => s.type === 'model_output').flatMap((s: any) => s.content ?? []).filter((c: any) => c.type === 'text');
  const text: string = j.output_text ?? blocks.map((b: any) => b.text).join('');
  const citations: Citation[] = [];
  for (const b of blocks) for (const a of b.annotations ?? []) if (a.type === 'url_citation' && a.url && !citations.some((c) => c.url === a.url)) citations.push({url: a.url, title: a.title});
  if (!text.trim()) throw new Error('Gemini returned no text: ' + JSON.stringify(j).slice(0, 300));
  fs.mkdirSync(CACHE, {recursive: true});
  fs.writeFileSync(cf, JSON.stringify({text, citations}));
  return {text, citations};
};

/** JSON.parse that also accepts the JS-style slips Gemini makes (bare keys, trailing commas); string contents are never touched */
export const parseLoose = (s: string) => {
  try {
    return JSON.parse(s);
  } catch (e) {
    const fixed = s.replace(/("(?:\\.|[^"\\])*")|([{,]\s*)([A-Za-z_$][\w$]*)(\s*:)|,(\s*[}\]])/g, (m, str, pre, k, colon, close) =>
      str ? str : k ? `${pre}"${k}"${colon}` : close);
    try {
      return JSON.parse(fixed);
    } catch {
      throw e;
    }
  }
};

/** the first JSON object or array in a reply (fenced or bare) */
export const jsonFrom = <T = any>(text: string): T => {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fenced) return parseLoose(fenced[1]);
  const i = Math.min(...['{', '['].map((c) => text.indexOf(c)).filter((x) => x >= 0));
  const close = text[i] === '[' ? ']' : '}';
  return parseLoose(text.slice(i, text.lastIndexOf(close) + 1));
};

/* ---------------- script ---------------- */

/** a digest of past episodes so a new script doesn't repeat hooks, topics or scene order */
export const pastEpisodesLog = (exceptSlug?: string) => {
  const dir = path.join(ROOT, 'episodes');
  const lines: string[] = [];
  for (const slug of fs.readdirSync(dir).sort()) {
    if (slug.startsWith('_') || slug === exceptSlug) continue;
    const f = path.join(dir, slug, 'episode.json');
    if (!fs.existsSync(f)) continue;
    try {
      const ep = JSON.parse(fs.readFileSync(f, 'utf8')) as Episode;
      const first = ep.beats[0]?.say.split(/(?<=[.!?])\s/)[0] ?? '';
      const last = ep.beats[ep.beats.length - 1]?.say ?? '';
      lines.push(`- **${ep.title}** (${slug})\n  - first line: "${first}"\n  - last line: "${last}"\n  - scenes: ${ep.beats.map((b) => b.scene.type).join(' → ')}`);
    } catch {}
  }
  for (const p of channel.pastEpisodes ?? []) lines.push(`- **${p.title}** — ${p.note}`);
  return lines.join('\n');
};

/** everything Gemini needs in one prompt: the brief, past episodes, an example, the topic */
export const buildPrompt = (slug: string, format: 'short' | 'wide') => {
  const brief = readPrompt('gemini-brief.md');
  const exPath = path.join(ROOT, 'episodes/everest-1953/episode.json');
  const example = slug !== 'everest-1953' && fs.existsSync(exPath) ? fs.readFileSync(exPath, 'utf8') : '';
  const topic = fs.readFileSync(path.join(ROOT, 'episodes', slug, 'topic.md'), 'utf8');
  return `${brief}

---

# Past episodes (do not repeat their topic, hook pattern, scene order or ending)
${pastEpisodesLog(slug) || '- none yet'}

${example ? `# A finished episode.json, for structure only (do not reuse its facts or wording)\n\n\`\`\`json\n${example.trim()}\n\`\`\`\n` : ''}
# Your task
Write the episode for slug "${slug}" as a ${format === 'short' ? 'vertical Short' : 'long-form episode'} of ${wordsByTone(format)} spoken words, depending on the \`tone\` you choose (section 5), from this brief and research. Use only facts supported by the research below or by sources you can name precisely; put anything uncertain in "notes".

${topic.trim()}
`;
};

export const generateScript = async (slug: string, format: 'short' | 'wide', extra = '') => {
  log('writing the script…');
  const {text} = await interact(buildPrompt(slug, format) + extra + '\n\nReturn only the JSON object.', {task: 'script'});
  return parseGeminiAnswer(text);
};

/** prompt for cutting a long episode into Shorts that stand alone and link back */
export const buildCutdownPrompt = (longSlug: string, count: number) => {
  const brief = readPrompt('gemini-brief.md');
  const dir = path.join(ROOT, 'episodes', longSlug);
  const ep = fs.readFileSync(path.join(dir, 'episode.json'), 'utf8');
  const facts = fs.existsSync(path.join(dir, 'FACTS.md')) ? fs.readFileSync(path.join(dir, 'FACTS.md'), 'utf8') : '(no FACTS.md)';
  const long = JSON.parse(ep) as Episode;
  return `${brief}

---

# Past episodes (do not repeat their hook pattern or ending)
${pastEpisodesLog(longSlug) || '- none yet'}

# The long video these Shorts come from
Title: "${long.title}"

\`\`\`json
${ep.trim()}
\`\`\`

# Its fact sheet
${facts.trim()}

# Your task
Cut ${count} Shorts from this long video. Rules on top of the brief:
1. **Each Short is a complete story about ONE moment** from the long video, not a trailer and not a summary. A viewer who never clicks should still get a satisfying story with a payoff.
2. ${wordsByTone('short')} spoken words by each Short's \`tone\`, 5–8 beats, \`"formats": ["short"]\`.
3. **Use only facts that are already in the fact sheet above.** Do not add a single new number, date, name or quote. Copy each fact row you rely on into that Short's \`facts\`, with its source.
4. Every Short uses a **different hook pattern** from the others and from the past episodes.
5. Pick moments that don't overlap: no two Shorts tell the same beat.
6. The **last beat ends with one short spoken line that says the long video's exact title**, tied to the question just raised, e.g. "Watch: ${long.title.replace(/"/g, '\\"')}." No "link in bio", no "smash that like button". Its scene is a \`title\` or the strongest image.
7. Reuse the long video's \`assets\` keys and files (same \`file\` paths) where they fit. A new image needs an \`image_queries\` entry; new AI footage needs a \`veo_prompts\` entry in 9:16.
8. Set \`"longForm": {"slug": "${longSlug}", "title": "${long.title.replace(/"/g, '\\"')}"}\` in every episode, and slugs \`${longSlug}-short-1\` … \`${longSlug}-short-${count}\`.

Return only JSON: \`{"shorts": [ { "episode": {…}, "facts": [ … ], "image_queries": [ … ], "veo_prompts": [ … ], "notes": "…" } ]}\`
`;
};

export const generateCutdowns = async (longSlug: string, count: number) => {
  log(`cutting ${count} Shorts…`);
  const {text} = await interact(buildCutdownPrompt(longSlug, count), {task: 'cutdowns'});
  return parseCutdownAnswer(text);
};

export const parseCutdownAnswer = (text: string): GeminiAnswer[] => {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  const j = parseLoose(body);
  const list = Array.isArray(j) ? j : j.shorts;
  if (!Array.isArray(list) || !list.length) throw new Error('answer has no "shorts" array');
  return list.map((x: any) => ({facts: [], ...x}));
};

export type GeminiAnswer = {
  episode: Episode;
  facts: {claim: string; source: string; status?: string}[];
  image_queries?: {asset: string; search: string; want?: string}[];
  veo_prompts?: {asset: string; prompt: string; seconds?: number; aspect?: string}[];
  notes?: string;
};

/** accepts raw JSON, or JSON wrapped in ```json fences / surrounding chat text */
export const parseGeminiAnswer = (text: string): GeminiAnswer => {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  const j = parseLoose(body);
  if (!j.episode) throw new Error('answer has no "episode" object');
  return {facts: [], ...j};
};

/* ---------------- voice ---------------- */
// Gemini TTS now runs on the Interactions API (POST /v1beta/interactions); plain fetch, no SDK needed.

/** "Kore" stays as is; a voice_/voicekey_ id stays as is; anything else (a voice name) is looked up in the voice library */
export const resolveVoice = async (name: string) => {
  if (PREBUILT.has(name) || /^voice(key)?_/.test(name) || name.includes('/') || /^[a-z]{2}-[a-z]{2}-[a-z0-9-]+$/.test(name)) return name; // already an id
  const j = await api('GET', `/voices?search=${encodeURIComponent(name)}&page_size=50`);
  const voices: {id: string; display_name?: string; language_code?: string; accent?: string; gender?: string; description?: string}[] = j.voices ?? [];
  const hit = voices.find((v) => (v.display_name ?? '').toLowerCase() === name.toLowerCase()) ?? voices.find((v) => (v.display_name ?? '').toLowerCase().startsWith(name.toLowerCase()));
  if (!hit) throw new Error(`voice "${name}" not found in the voice library. Matches: ${voices.slice(0, 8).map((v) => `${v.display_name} (${v.id})`).join(', ') || 'none'}. Run: npm run voices -- ${name}`);
  log(`voice "${name}" → ${hit.id} (${[hit.language_code, hit.accent, hit.gender].filter(Boolean).join(', ')})`);
  return hit.id;
};

export const listVoices = async (search = '') => {
  const j = await api('GET', `/voices?page_size=200${search ? '&search=' + encodeURIComponent(search) : ''}`);
  for (const v of j.voices ?? []) console.log(`${(v.display_name ?? '').padEnd(16)} ${v.id}\n    ${[v.language_code, v.accent, v.gender, v.pitch].filter(Boolean).join(' · ')}  ${v.description ?? ''}`);
};

/** PCM samples out of a RIFF/WAV buffer */
const pcmOf = (b: Buffer) => {
  if (b.toString('ascii', 0, 4) !== 'RIFF') return b; // already raw PCM
  let off = 12;
  while (off < b.length - 8) {
    const id = b.toString('ascii', off, off + 4), size = b.readUInt32LE(off + 4);
    if (id === 'data') return b.subarray(off + 8, off + 8 + Math.min(size, b.length - off - 8));
    off += 8 + size + (size % 2);
  }
  throw new Error('TTS returned a WAV without a data chunk');
};

const audioFrom = (j: any): string | undefined => {
  const items = (j.steps ?? []).filter((s: any) => s.type === 'model_output').flatMap((s: any) => s.content ?? []).filter((c: any) => c.type === 'audio' && c.data);
  return items.length ? items[items.length - 1].data : j.output_audio?.data;
};

const ttsOnce = async (model: string, voice: string, style: string, text: string) => {
  const base = {model, response_format: {type: 'audio', mime_type: 'audio/wav', sample_rate: 24000}, generation_config: {speech_config: [{voice}]}};
  try {
    // style as a speech_metadata annotation, as in Google's current example
    return await api('POST', '/interactions', {...base, input: [{type: 'user_input', content: [{type: 'text', text, annotations: [{type: 'speech_metadata', style}]}]}]});
  } catch (e) {
    if (!/400/.test(String(e))) throw e;
    warn('annotation form rejected; retrying with the style written into the prompt');
    return await api('POST', '/interactions', {...base, input: [{type: 'user_input', content: [{type: 'text', text: `${style}\n\n${text}`}]}]});
  }
};

export const synthesize = async (ep: Episode, outWav: string) => {
  const model = process.env.GEMINI_TTS_MODEL || channel.gemini.ttsModel;
  const voice = await resolveVoice(ep.voice?.voiceName ?? channel.gemini.voiceName);
  const tone = toneCfg(toneOf(ep));
  const style = ep.voice?.style ?? tone.style;
  for (const b of ep.beats) if (ttsMismatch(b)) warn(`beat "${b.id}": tts is not say word for word; reading say`);
  // one request for the whole narration: separate parts change tone and volume where they meet
  log(`voice, in one piece (${model}, ${voice})… a long video takes several minutes`);
  const j = await retry('tts', () => ttsOnce(model, voice, style, narrationText(ep)));
  const data = audioFrom(j);
  if (!data) throw new Error('TTS returned no audio: ' + JSON.stringify(j).slice(0, 400));
  const pcm = pcmOf(Buffer.from(data, 'base64'));
  const raw = outWav.replace(/\.wav$/, '.raw.wav');
  fs.writeFileSync(raw, wavFromPcm16(pcm, 24000));
  const secs = pcm.length / 2 / 24000;
  if (stoppedEarly(wordCount(ep), tone.wpm, secs)) throw new Error(`the voice stopped early: ${secs.toFixed(0)} s for ${wordCount(ep)} words (kept as ${path.basename(raw)}; narration.wav is unchanged). Run it again, or shorten the script`);
  normalizeVoice(raw, outWav);
};

/** -16 LUFS, 48 kHz mono, with a short lead-in */
export const normalizeVoice = (inp: string, outWav: string) => {
  ffmpeg(['-i', inp, '-af', 'aresample=48000,adelay=120,loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', outWav]);
};
