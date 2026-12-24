// Research and fact-checking. Two modes (config/channel.json research.mode, or CHRONICLE_RESEARCH):
//  - "sources" (default, free tier): the pipeline fetches Wikipedia + the pages it cites; Gemini works only from that text,
//    and a claim is confirmed only with a word-for-word quote that is really in a source.
//  - "search" (paid tier): Gemini grounds on Google Search.
import fs from 'node:fs';
import path from 'node:path';
import {channel, epDir, log, warn, wordsByTone} from './core';
import {interact, jsonFrom, type Citation, type GeminiAnswer} from './gemini';
import {scenesOf} from '../../src/timeline';
import type {Episode} from '../../src/types';
import {gatherSources, packText, quoteFound, type Source} from './sources';

export const mode = (): 'sources' | 'search' => ((process.env.CHRONICLE_RESEARCH || (channel as any).research?.mode || 'sources') === 'search' ? 'search' : 'sources');

/** the sources of the episode being worked on (sources mode) */
let pack: Source[] = [];
export const usePack = (p: Source[]) => void (pack = p);
export const savePack = (slug: string) => fs.writeFileSync(path.join(epDir(slug), 'sources.json'), JSON.stringify(pack, null, 1));
export const loadPack = (slug: string) => {
  const f = path.join(epDir(slug), 'sources.json');
  if (fs.existsSync(f)) pack = JSON.parse(fs.readFileSync(f, 'utf8'));
  return pack;
};

/** Commons records of the candidate images (sources mode): a photo label is checked against its own image's record and nothing else */
type ImageRecord = {title: string; description: string; date: string; page?: string};
let images: ImageRecord[] = [];
export const useImages = (c: ImageRecord[]) => void (images = c);
/** a claim to check; img marks a photo label (which picture: scenesOf key, asset key, Commons title) */
export type Claim = {claim: string; source: string; img?: {beat: string; key: string; title: string}};
const imgSource = (img: NonNullable<Claim['img']>): Source | undefined => {
  const c = images.find((x) => x.title === img.title);
  return c && {id: `IMG-${img.key}`, title: `Commons record of ${c.title}`, url: c.page ?? '', text: [c.title, c.description, c.date].filter(Boolean).join('\n')};
};

export type Research = {
  slug: string;
  title: string;
  moment: string;
  notes: string; // markdown
  image_queries: string[];
  sources: string[];
  citations: Citation[];
};

/** step 1: research the topic on the web and pick the moment */
export const research = async (topic: string, format: 'short' | 'wide', avoid: string): Promise<Research> => {
  const free = mode() === 'sources';
  if (free) pack = await gatherSources(topic);
  log(`researching "${topic}"…`);
  const {text, citations} = await interact(
    (free ? `SOURCES (the only material you may use; cite them as [S1], [S2]…):\n\n${packText(pack)}\n\n---\n\n` : '') +
    `You are the researcher for a history channel that tells one exact moment per video, anchored to a date and, when known, the hour.

Topic: ${topic}
Format: ${format === 'short' ? `a ${wordsByTone('short')} word Short, by tone` : `a ${wordsByTone('wide')} word long-form explainer, by tone, (10–15 minutes) with 4–8 chapters`}

Past episodes (pick a different moment and angle from these):
${avoid || '- none'}

${free ? 'Use ONLY the SOURCES above. Do not add anything you know from elsewhere, not even well-known facts. Where sources disagree, say so.' : 'Search the web. Prefer books, archives, museums, government and university pages, and reputable newspapers; use Wikipedia only to find sources.'}
Return only JSON:
{
  "slug": "kebab-case-slug-with-year",
  "title": "working title, ≤ 70 chars, the moment + the twist",
  "moment": "one sentence: the exact moment the video is anchored to",
  "notes": "markdown research notes: the timeline with dates and hours, named people with roles, numbers with what they count, places with decimal coordinates, the twist or open question, disputed points and who disputes them. Every line ends with its source in [brackets]${free ? ' as the source id, e.g. [S3]' : ''}.",
  "image_queries": ["8–15 short Wikimedia Commons search phrases for real photographs, documents, maps and portraits of this event, its people, places and objects"],
  "sources": ["Author (Year). Title. Publisher.", "Institution, 'Page title' (domain)"]
}`,
    {search: !free, task: 'research'},
  );
  const r = jsonFrom<Research>(text);
  r.citations = free ? pack.map((s) => ({url: s.url, title: `[${s.id}] ${s.title}`})) : citations;
  if (free) r.sources = pack.map((s) => `[${s.id}] ${s.title} (${s.url})`);
  r.slug = (r.slug || topic).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return r;
};

export type Verdict = {claim: string; verdict: 'confirmed' | 'contradicted' | 'unconfirmed'; source?: string; url?: string; correction?: string; quote?: string; wikiOnly?: boolean; commons?: boolean; photo?: string};

/** last chance after the rewrite rounds: words may only be deleted (checked in code with cutsOf) */
export const cutOnly = async (ans: GeminiAnswer, verdicts: Verdict[], rules: string): Promise<GeminiAnswer> => {
  const bad = verdicts.filter((v) => v.verdict !== 'confirmed');
  log(`cut-only revision: ${bad.length} claim(s) to cut…`);
  const {text} = await interact(
    `${rules}

---

This episode still fails fact-checking on the claims below, after every rewrite. You may now ONLY DELETE WORDS:
- remove each failed claim wherever it appears: the narration ("say"), headers, stamps, the "opener" lines, and any on-screen text in a scene (labels, titles, kickers, lines, foot notes, timeline and bar labels, attributions, "big" focus text, "tag" names and roles), including the scenes in a beat's "shots", by deleting words, or a whole line, header line, stamp or label;
- a quote's "text" is someone's exact words: never cut inside it;
- never add, replace, reword or reorder a word (a comma or capital letter may change where a cut needs it); what is left must still read as whole, correct sentences;
- change nothing else in the JSON: same beats in the same order, same scene types, images, numbers and "at" cue words (keep each cue word in its beat's narration);
- every beat keeps some narration.

Failed claims:
${bad.map((v) => `- [${v.verdict}] ${v.claim}`).join('\n')}

The episode:
\`\`\`json
${JSON.stringify(ans)}
\`\`\`

Return only the full JSON object in the same shape ({"episode", "facts", "image_queries", "veo_prompts", "notes"}).`,
    {task: 'cut'},
  );
  return {facts: [], ...jsonFrom(text)};
};

const words = (s?: string) => (s ?? '').split(/\s+/).map((w) => w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
const isSubsequence = (short: string[], long: string[]) => {
  let i = 0;
  for (const w of long) if (i < short.length && short[i] === w) i++;
  return i === short.length;
};
const canon = (x: any): any => (Array.isArray(x) ? x.map(canon) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().filter((k) => x[k] !== undefined).map((k) => [k, canon(x[k])])) : x);
const same = (a: unknown, b: unknown) => JSON.stringify(canon(a)) === JSON.stringify(canon(b));

/** the cuts that turn `orig` into `cut`, or why `cut` is not a pure cut (a word added, swapped or reordered, or anything else changed) */
// scene fields that are not on-screen words: they must not change at all
const FIXED = new Set(['type', 'src', 'mode', 'at', 'file', 'url', 'commons', 'pos']);

/** on-screen text inside a scene may only lose words (or whole lines); a quote's words, and every non-text field, stay as they are */
const sceneCuts = (o: any, c: any, where: string, out: string[], quote: boolean): string | null => {
  if (typeof o === 'string') {
    if (o === (c ?? '')) return null;
    if (typeof c !== 'string' && c !== undefined) return `${where}: changed type`;
    if (!isSubsequence(words(c), words(o))) return `${where}: words added, swapped or reordered ("${o}" → "${c ?? ''}")`;
    out.push(`${where}: "${o}" → ${c ? `"${c}"` : '(removed)'}`);
    return null;
  }
  if (Array.isArray(o)) {
    if (!Array.isArray(c)) return `${where}: changed type`;
    if (o.every((x) => typeof x === 'string')) {
      // lines: each kept line is a cut of a later original line, in order; dropped lines are cuts too
      let j = 0;
      for (const line of c) {
        while (j < o.length && !(typeof line === 'string' && isSubsequence(words(line), words(o[j])))) out.push(`${where}: line "${o[j++]}" (removed)`);
        if (j === o.length) return `${where}: a line is not a cut of an original line ("${line}")`;
        if (line !== o[j]) out.push(`${where}: "${o[j]}" → "${line}"`);
        j++;
      }
      for (; j < o.length; j++) out.push(`${where}: line "${o[j]}" (removed)`);
      return null;
    }
    if (o.length !== c.length) return `${where}: items added or removed`;
    for (let i = 0; i < o.length; i++) {
      const bad = sceneCuts(o[i], c[i], `${where}[${i}]`, out, quote);
      if (bad) return bad;
    }
    return null;
  }
  if (o && typeof o === 'object') {
    if (!c || typeof c !== 'object') return `${where}: changed type`;
    for (const k of new Set([...Object.keys(o), ...Object.keys(c)])) {
      if (FIXED.has(k) || (quote && k === 'text') || typeof o[k] !== 'string' && !(o[k] && typeof o[k] === 'object')) {
        if (!same(o[k], c[k])) return `${where}.${k}: ${quote && k === 'text' ? "a quote's words" : 'a non-text field'} changed`;
        continue;
      }
      const bad = sceneCuts(o[k], c[k], `${where}.${k}`, out, quote);
      if (bad) return bad;
    }
    return null;
  }
  return same(o, c) ? null : `${where}: changed`;
};

export const cutsOf = (orig: Episode, cut: Episode): string[] | string => {
  const {beats: ob, thumbnail: oThumb, opener: oOpen, ...oRest} = orig;
  const {beats: cb, thumbnail: cThumb, opener: cOpen, ...cRest} = cut;
  if (!same(oRest, cRest)) return 'something outside the beats changed';
  if (ob.length !== cb?.length || ob.some((b, i) => b.id !== cb[i].id)) return 'beats were added, removed or reordered';
  const out: string[] = [];
  const thumbBad = (oThumb || cThumb) && sceneCuts(oThumb ?? {}, cThumb ?? {}, 'thumbnail', out, false);
  if (thumbBad) return thumbBad;
  const openBad = sceneCuts(oOpen ?? [], cOpen ?? [], 'opener', out, false);
  if (openBad) return openBad;
  for (let i = 0; i < ob.length; i++) {
    const o: any = ob[i], c: any = cb[i];
    const texts: [string, string | undefined, string | undefined][] = [
      ['say', o.say, c.say],
      ['header', o.header?.join(' / '), c.header?.join(' / ')],
      ['stamp', o.stamp && `${o.stamp.top} ${o.stamp.main}`, c.stamp && `${c.stamp.top} ${c.stamp.main}`],
    ];
    // everything except those texts and the scene must be identical (a stamp may go entirely); the scene is compared by sceneCuts
    const strip = (b: any, keepStamp: boolean) => ({...b, say: undefined, tts: undefined, header: undefined, shots: b.shots?.map((s: any) => ({...s, scene: undefined})), stamp: keepStamp && b.stamp ? {...b.stamp, top: undefined, main: undefined} : undefined, scene: undefined});
    if (!same(strip(o, !!c.stamp), strip(c, true))) return `beat "${o.id}": something other than the on-screen text changed`;
    const cs = scenesOf(c);
    for (const [j, {key, scene}] of scenesOf(o).entries()) {
      const bad = sceneCuts(scene, cs[j].scene, `beat "${key}" scene`, out, scene?.type === 'quote');
      if (bad) return bad;
    }
    if (c.header && o.header && !c.header.every((l: string) => o.header.some((ol: string) => isSubsequence(words(l), words(ol))))) return `beat "${o.id}": a header line is not a cut of an original line`;
    for (const [field, before, after] of texts) {
      if ((before ?? '') === (after ?? '')) continue;
      if (!isSubsequence(words(after), words(before))) return `beat "${o.id}" ${field}: words added, swapped or reordered ("${before}" → "${after ?? ''}")`;
      out.push(`beat "${o.id}" ${field}: "${before}" → ${after ? `"${after}"` : '(removed)'}`);
    }
    if (words(o.say).length && !words(c.say).length) return `beat "${o.id}": no narration left`;
  }
  return out;
};

/** step 2 (sources mode): check every claim against the fetched sources; "confirmed" needs a verbatim quote we can find */
/** a fact-check reply as JSON rows; a reply that is not one JSON array (e.g. the model "corrects" itself mid-answer) is asked for once more */
const askRows = async (prompt: string, opts: {search?: boolean} = {}) => {
  for (const extra of ['', '\n\nYour last reply was not valid JSON. Reply with exactly one JSON array and nothing else: no notes, no second version.']) {
    const a = await interact(prompt + extra, {...opts, task: 'factCheck'});
    try {
      return {...a, rows: jsonFrom<any[]>(a.text)};
    } catch {
      warn(extra ? 'fact-check reply was not JSON again; marking this batch unconfirmed' : 'fact-check reply was not JSON; asking once more');
    }
  }
  return {rows: [] as any[], citations: [] as Citation[]};
};

const factCheckSources = async (facts: Claim[]): Promise<Verdict[]> => {
  if (!pack.length) throw new Error('no sources loaded for the fact-check');
  const out: Verdict[] = [];
  const size = 25;
  for (let i = 0; i < facts.length; i += size) {
    const batch = facts.slice(i, i + size);
    const imgs = batch.flatMap((f) => (f.img ? [imgSource(f.img)] : [])).filter((x, k, a): x is Source => !!x && a.findIndex((y) => y?.id === x.id) === k);
    const srcs = [...pack, ...imgs];
    log(`fact-checking claims ${i + 1}–${i + batch.length} of ${facts.length} against ${srcs.length} source(s)…`);
    const {rows} = await askRows(
      `SOURCES:\n\n${packText(srcs)}\n\n---\n\nCheck each claim below against the SOURCES only (not your own knowledge). Be strict:
- "confirmed": a source states it, or states the numbers it is computed from. Give the source id and copy 1–2 quotes from that source WORD FOR WORD (each 6–40 words, no ellipses) that show it. Quotes are checked by machine; a quote that is not in the source makes the verdict "unconfirmed".
- "contradicted": a source says something different; give the correct version and the quote.
- "unconfirmed": no source says it. A claim marked approximate passes if a source supports it roughly.
- A hedged quote ("might", "may have", "possibly", "probably", "one theory", "is thought to") cannot confirm a definite claim. A claim hedged the same way ("probably began at the manhole") is confirmed by an equally hedged quote.
- A cause or "why" claim (X caused Y, X was why Y, Y because of X) is confirmed only by a source that states that cause.
- A quote that only mentions the topic without stating the claim means "unconfirmed".
- Before confirming a date, number, time, place or name, look for the same detail in the other sources. If any source gives a different value ("the previous day" vs "two days before"), the claim is "contradicted": quote both and name the sources in the correction. A claim that gives the range or says whose figure it is ("between 15 and 25 feet", "History.com puts it at 12:40") is "confirmed" when the quotes support exactly that.
A Wikipedia quote (S1) is fully acceptable for "confirmed" (the pipeline marks such rows itself). Prefer a non-Wikipedia source only when one supports the claim equally well.${imgs.length ? '\nA claim about a photo label may be confirmed only by that photo\'s own IMG-<key> source; every other claim never by an IMG source.' : ''}

${batch.map((f, k) => `${k + 1}. ${f.claim}`).join('\n')}

Return only JSON: [{"n": 1, "verdict": "confirmed|contradicted|unconfirmed", "id": "S2", "quotes": ["exact words from that source"], "correction": "only when contradicted"}]`,
    );
    batch.forEach((f, k) => {
      const r = rows.find((x) => Number(x.n) === k + 1) ?? {};
      let verdict: Verdict['verdict'] = ['confirmed', 'contradicted', 'unconfirmed'].includes(r.verdict) ? r.verdict : 'unconfirmed';
      const quotes: string[] = (Array.isArray(r.quotes) ? r.quotes : [r.quote]).filter(Boolean);
      // a photo label only by its own image's record; narration and other on-screen text never by an image record
      const rightSource = f.img ? r.id === `IMG-${f.img.key}` : !String(r.id ?? '').startsWith('IMG-');
      const real = rightSource && quotes.length > 0 && quotes.every((q) => quoteFound(srcs, r.id, q));
      if (!rightSource || (verdict === 'confirmed' && !real)) verdict = 'unconfirmed';
      const src = rightSource ? srcs.find((s) => s.id === r.id) : undefined;
      out.push({claim: f.claim, verdict, source: src ? `[${src.id}] ${src.title}` : undefined, url: src?.url, quote: real ? quotes.join(' … ') : undefined, correction: rightSource ? r.correction : undefined, wikiOnly: verdict === 'confirmed' && !!src?.wiki, commons: verdict === 'confirmed' && !!f.img, photo: f.img?.beat});
    });
  }
  const fake = out.filter((v) => v.verdict === 'unconfirmed').length;
  if (fake) log(`${fake} claim(s) without a quote that is really in a source`);
  return out;
};

/** step 2: check every claim, in batches */
export const factCheck = async (facts: Claim[]): Promise<Verdict[]> => {
  if (mode() === 'sources') return factCheckSources(facts);
  const out: Verdict[] = [];
  for (let i = 0; i < facts.length; i += 10) {
    const batch = facts.slice(i, i + 10);
    log(`fact-checking claims ${i + 1}–${i + batch.length} of ${facts.length}…`);
    const {rows, citations} = await askRows(
      `Check each claim against reliable sources found with Google Search. Be strict: "confirmed" only when a reliable page states it (or states the numbers it is computed from); "contradicted" when reliable sources say something different (give the correct version); otherwise "unconfirmed". A claim marked approximate passes if it is reasonable.
- A hedged quote ("might", "may have", "possibly", "probably", "one theory", "is thought to") cannot confirm a definite claim. A claim hedged the same way ("probably began at the manhole") is confirmed by an equally hedged quote.
- A cause or "why" claim (X caused Y, X was why Y, Y because of X) is confirmed only by a source that states that cause.
- A quote that only mentions the topic without stating the claim means "unconfirmed".
- Before confirming a date, number, time, place or name, look for the same detail in the other sources. If any source gives a different value ("the previous day" vs "two days before"), the claim is "contradicted": quote both and name the sources in the correction. A claim that gives the range or says whose figure it is ("between 15 and 25 feet", "History.com puts it at 12:40") is "confirmed" when the quotes support exactly that.

${batch.map((f, k) => `${k + 1}. ${f.claim}  (writer's source: ${f.source})`).join('\n')}

Return only JSON: [{"n": 1, "verdict": "confirmed|contradicted|unconfirmed", "source": "publisher, page title", "url": "https://…", "correction": "only when contradicted"}]`,
      {search: true},
    );
    batch.forEach((f, k) => {
      const r = rows.find((x) => Number(x.n) === k + 1) ?? {};
      const verdict = ['confirmed', 'contradicted', 'unconfirmed'].includes(r.verdict) ? r.verdict : 'unconfirmed';
      // a "confirmed" verdict must come with a page; otherwise it is not confirmed
      const url = r.url && /^https?:/.test(r.url) ? r.url : citations[0]?.url;
      out.push({claim: f.claim, verdict: verdict === 'confirmed' && !url ? 'unconfirmed' : verdict, source: r.source, url, correction: r.correction});
    });
  }
  return out;
};

/** step 3: rewrite the script without unconfirmed claims and with corrections applied */
export const revise = async (ans: GeminiAnswer, verdicts: Verdict[], rules: string): Promise<GeminiAnswer> => {
  const bad = verdicts.filter((v) => v.verdict !== 'confirmed');
  log(`revising: ${bad.length} claim(s) to fix or cut…`);
  const {text} = await interact(
    `${rules}

---

This episode failed fact-checking on the claims below. Rewrite it so that:
- every "contradicted" claim is corrected with the correction given,
- every "unconfirmed" claim is removed from the narration, headers, stamps, opener, labels and charts (rephrase around it; do not replace it with another unsourced claim),
- the result still follows every rule above (length, hook, cue words in the same beat, scene limits),
- "facts" lists only the claims that remain, each with its source.

Failed claims:
${bad.map((v) => `- [${v.verdict}] ${v.claim}${v.correction ? ` → correct version: ${v.correction}` : ''}`).join('\n')}

The episode:
\`\`\`json
${JSON.stringify(ans)}
\`\`\`

Return only the full corrected JSON object in the same shape ({"episode", "facts", "image_queries", "veo_prompts", "notes"}).`,
    {task: 'revise'},
  );
  return {facts: [], ...jsonFrom(text)};
};

/** every checkable claim in the finished script, so nothing the writer forgot to list escapes the check */
export const extractClaims = async (ans: GeminiAnswer): Promise<Claim[]> => {
  const ep = ans.episode;
  // sources mode: photo labels are checked as their own claims, against the image's Commons record
  const isLabel = (s: any) => mode() === 'sources' && s.type === 'photo' && s.label && ep.assets?.[s.src]?.commons;
  const shown = ep.beats.flatMap(scenesOf) as {key: string; scene: any}[];
  const labels: Claim[] = shown.flatMap(({key, scene: s}) => (isLabel(s) ? [{claim: `On-screen label on the photo ${ep.assets![s.src].commons}: "${s.label}"`, source: `IMG-${s.src}`, img: {beat: key, key: s.src, title: ep.assets![s.src].commons!}}] : []));
  const onScreen = ep.beats.map((b, i) => {
    const text = (s: any) => [isLabel(s) ? '' : s.label, s.sub, s.title, s.kicker, s.text, s.who, s.when, s.name, s.years, ...(s.facts ?? []), ...(s.items ?? []).map((x: any) => [x.label, x.note, x.year].filter(Boolean).join(' ')), s.left?.lines?.join(' '), s.right?.lines?.join(' '), ...(s.points ?? []).map((p: any) => `${p.name} (${p.lat}, ${p.lon})`), s.big?.over, s.big?.small, s.big?.text, s.tag?.name, s.tag?.role, s.type === 'count' ? `${s.prefix ?? ''}${s.value}${s.suffix ?? ''} ${s.label}` : '', s.type === 'doc' && ep.assets?.[s.src]?.page ? `page shown, with this line highlighted: "${ep.assets[s.src].page!.quote}"` : ''];
    const bits = [b.say, ...(b.header ?? []), b.stamp ? `${b.stamp.top} ${b.stamp.main}` : '', ...scenesOf(b).flatMap(({scene}) => text(scene))];
    return `Beat ${i + 1}: ${bits.filter(Boolean).join(' | ')}`;
  });
  for (const [k, a] of Object.entries(ep.assets ?? {})) if (a.recon?.labels.length) onScreen.push(`Reconstruction "${k}" (a drawn animation of the moment) shows: ${a.recon.labels.map((l) => `"${l}"`).join(', ')}`);
  if (ep.thumbnail?.text || ep.thumbnail?.kicker) onScreen.push(`Thumbnail: ${[ep.thumbnail.kicker, ep.thumbnail.text].filter(Boolean).join(' | ')}`);
  if (ep.opener) onScreen.push(`Opening line, shown over the first picture (list what it claims as a whole, exactly as strong as it is worded): "${ep.opener.join(' ')}"`);
  const {text} = await interact(
    `List every checkable factual claim in this video script: each date, number, name, place, quote, ranking, cause-and-effect statement and coordinate, including on-screen text. Split compound sentences into atomic claims. Skip opinions and pure transitions.

${labels.length ? `These photo labels are checked separately against their image's record: do not list them, even if the writer's sources below list them. List a claim about the same thing only if the script's narration or other on-screen text states it:
${labels.map((l) => `- "${shown.find((x) => x.key === l.img!.beat)!.scene.label}"`).join('\n')}

` : ''}Writer's sources for reference:
${ans.facts.map((f) => `- ${f.claim} — ${f.source}`).join('\n')}

Script:
${onScreen.join('\n')}

Return only JSON: [{"claim": "...", "source": "the writer's source for it, or empty"}]`,
    {task: 'extract'},
  );
  try {
    return [...jsonFrom<Claim[]>(text).filter((c) => c.claim).map(({claim, source}) => ({claim, source})), ...labels];
  } catch {
    warn('could not extract claims; falling back to the writer\'s list');
    return [...ans.facts, ...labels];
  }
};
