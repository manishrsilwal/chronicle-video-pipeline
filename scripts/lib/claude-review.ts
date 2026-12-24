// Second opinion: Claude Code (headless, `claude -p`) re-researches every claim on the web, checks Gemini's quotes,
// and edits the script. It may only search and read the web: no shell, no file edits. The pipeline writes the files.
// Every quote Claude gives is fetched again here and must really be on that page.
import fs from 'node:fs';
import path from 'node:path';
import {ROOT, channel, log, readPrompt, targetFor, toneOf, splitWords, userAgent, warn} from './core';
import {claudeBin, claudeCfg, runClaude} from './claude-run';
import {EpisodeSchema} from './schema';
import {jsonFrom, type GeminiAnswer} from './gemini';
import {htmlToText, type Source} from './sources';
import {scenesOf} from '../../src/timeline';
import type {Verdict} from './grounded';
import type {Episode} from '../../src/types';

export type ClaudeVerdict = {claim: string; verdict: 'confirmed' | 'corrected' | 'cut'; url?: string; quote?: string; note?: string; reverified?: 'yes' | 'no' | 'unreachable'};
export type Review = {episode: Episode; verdicts: ClaudeVerdict[]; changes: string[]; usedEdit: boolean; pages: {url: string; text: string}[]};

export {claudeBin};

export const reviewEnabled = () => process.env.CHRONICLE_CLAUDE !== '0' && claudeCfg().enabled && !!claudeBin();

const norm = (s: string) => s.toLowerCase().replace(/[‘’ʼ`]/g, "'").replace(/[“”]/g, '"').replace(/[–—−]/g, '-').replace(/[^a-z0-9]+/g, ' ').trim();

/** each page Claude quoted, fetched once: its text, or null when unreachable */
const fetched = new Map<string, Promise<string | null>>();
const pageText = (url: string) => {
  if (!fetched.has(url))
    fetched.set(url, (async () => {
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 15000);
        const r = await fetch(url, {headers: {'User-Agent': `Mozilla/5.0 ${userAgent}`}, signal: ctl.signal}).finally(() => clearTimeout(t));
        return r.ok ? htmlToText(await r.text()) : null;
      } catch {
        return null;
      }
    })());
  return fetched.get(url)!;
};

/** fetch the page again and look for the quote */
const reverify = async (url?: string, quote?: string): Promise<ClaudeVerdict['reverified']> => {
  if (!url || !quote || norm(quote).split(' ').length < 4) return 'no';
  const text = await pageText(url);
  return text == null ? 'unreachable' : norm(text).includes(norm(quote)) ? 'yes' : 'no';
};

/** the re-fetched text of every page Claude quoted, capped like the other sources but always keeping the lines its quotes are on */
const quotedPages = async (verdicts: ClaudeVerdict[]) => {
  const cap = Number((channel as any).research?.sourceChars ?? 15000);
  const out: {url: string; text: string}[] = [];
  for (const url of new Set(verdicts.flatMap((v) => (v.url ? [v.url] : [])))) {
    const full = await pageText(url);
    if (!full) continue;
    const head = full.slice(0, cap);
    const qs = verdicts.filter((v) => v.url === url && v.quote).map((v) => norm(v.quote!));
    const later = full.slice(cap).split('\n').filter((l) => qs.some((q) => norm(l).includes(q)));
    out.push({url, text: [head, ...later].join('\n')});
  }
  return out;
};

const words = (ep: Episode) => ep.beats.reduce((n, b) => n + splitWords(b.say).length, 0);

export const review = async (ans: GeminiAnswer, geminiVerdicts: Verdict[], pack: Source[], format: 'short' | 'wide', topic: string): Promise<Review> => {
  const t = targetFor(format, toneOf(ans.episode));
  const brief = readPrompt('gemini-brief.md');
  const before = ans.episode;
  log(`Claude is re-checking ${geminiVerdicts.length} claims on the web and editing the script (takes a few minutes)…`);
  const prompt = `You are the senior fact-checker and editor for the history channel ${channel.name}. Another model (Gemini) wrote and checked this script. Your job is an independent check and a careful edit.

Topic: ${topic}
Format: ${format === 'short' ? 'vertical Short' : 'long-form explainer'}, ${t.minWords}–${t.maxWords} spoken words (now ${words(before)}).

## 1. Check every claim yourself
Use WebSearch and WebFetch. For every factual claim in the narration ("say") and on-screen text (opener, headers, stamps, labels, numbers, coordinates, quotes):
- find a reliable page that states it: books, archives, museums, government, universities, established newspapers. Wikipedia only as a map to those; give a non-Wikipedia URL whenever one exists.
- copy a quote from that page WORD FOR WORD (6–40 words, no ellipses). Every quote is fetched again by machine; a quote that isn't on the page counts as a failure.
- verdict: "confirmed", "corrected" (it was wrong; you fixed it in the script) or "cut" (no reliable source; you removed it).
Also check that each of Gemini's quotes below really supports its claim, not just mentions the topic. Watch for: invented quotes and dialogue, rounded or swapped numbers, wrong dates or hours, myths repeated as fact, causation stated without a source.

## 2. Improve the script
- Fix or cut every claim that fails. Never replace a cut fact with an unsourced one.
- You may add up to 3 sharper sourced details if they make the story better (each gets a verdict with URL and quote). Added details are allowed, but they will be re-checked by machine against the text of the page you quote for them, so quote a page that states the detail plainly.
- After your edit, every claim in the final script is checked again against the gathered pages plus the pages you quote; the video stops if claims fail.
- Tighten wording for the ear. Keep the channel's voice and rules (brief below): the hook, one exact moment, the ending.
- Keep it valid: same JSON shape; same asset keys only (do not add images); a scene's cue words must still be spoken in that beat; header and opener lines ≤ 24 characters; stamp ≤ 20; ${t.minWords}–${t.maxWords} words.

## Output
Return ONLY one JSON object, no prose:
{"verdicts": [{"claim": "…", "verdict": "confirmed|corrected|cut", "url": "https://…", "quote": "exact words from that page", "note": "what was wrong, if anything"}],
 "changes": ["one line per change and why"],
 "episode": { the full edited episode object }}

## Gemini's check
${geminiVerdicts.map((v) => `- [${v.verdict}] ${v.claim}${v.url ? ` — ${v.url}` : ''}${v.quote ? ` — "${v.quote}"` : ''}`).join('\n')}

## Pages already gathered (you may use them, but look further)
${pack.map((s) => `- ${s.title} — ${s.url}`).join('\n') || '- none'}

## The script
\`\`\`json
${JSON.stringify(before)}
\`\`\`

## Channel brief (rules the script must follow)
${brief}`;

  // review runs on claude.models.review, else claude.model (empty = the CLI's default)
  const model = (channel as any).claude?.models?.review || claudeCfg().model || undefined;
  const ask = (m?: string) => runClaude(prompt, {tools: ['WebSearch', 'WebFetch'], model: m, what: `Claude review${m ? ` (${m})` : ''}`, ...(format === 'wide' ? {timeoutMin: Math.max(45, claudeCfg().timeoutMin)} : {})});
  const raw = await ask(model).catch((e: Error) => {
    if (!model || !/unrecognized model/.test(e.message)) throw e;
    warn(`${e.message}; review uses the default model`);
    return ask(undefined);
  });
  const j = jsonFrom<{verdicts: ClaudeVerdict[]; changes?: string[]; episode: Episode}>(raw);
  const verdicts = (j.verdicts ?? []).filter((v) => v?.claim);
  log(`re-fetching ${verdicts.filter((v) => v.url).length} pages Claude quoted…`);
  for (let i = 0; i < verdicts.length; i += 6) await Promise.all(verdicts.slice(i, i + 6).map(async (v) => (v.reverified = await reverify(v.url, v.quote))));

  const pages = await quotedPages(verdicts);

  // use Claude's edit only if it is valid; otherwise keep Gemini's script
  const ep = j.episode;
  const problems: string[] = [];
  if (!ep?.beats) problems.push('no episode returned');
  else {
    ep.slug = before.slug;
    ep.formats = before.formats;
    ep.assets = before.assets; // images can't change here
    const s = EpisodeSchema.safeParse(ep);
    if (!s.success) problems.push(...s.error.issues.slice(0, 5).map((x) => `${x.path.join('.')}: ${x.message}`));
    const n = words(ep);
    if (n < t.minWords * 0.9 || n > t.maxWords * 1.1) problems.push(`${n} words`);
    for (const b of ep.beats) {
      for (const {key, scene: sc} of scenesOf(b) as {key: string; scene: any}[]) if (sc.src && !before.assets?.[sc.src]) problems.push(`beat ${key} uses unknown asset ${sc.src}`);
    }
  }
  const failed = verdicts.filter((v) => v.verdict !== 'confirmed');
  if (problems.length) {
    if (failed.length) throw new Error(`Claude found ${failed.length} bad claim(s) but its edit is invalid (${problems.join('; ')}): ${failed.map((v) => v.claim).join(' · ')}`);
    warn(`Claude's edit was not usable (${problems.join('; ')}); keeping Gemini's script, which Claude confirmed`);
    return {episode: before, verdicts, changes: j.changes ?? [], usedEdit: false, pages};
  }
  log(`Claude: ${verdicts.length - failed.length} confirmed, ${verdicts.filter((v) => v.verdict === 'corrected').length} corrected, ${verdicts.filter((v) => v.verdict === 'cut').length} cut, ${(j.changes ?? []).length} edit(s)`);
  return {episode: ep, verdicts, changes: j.changes ?? [], usedEdit: true, pages};
};

export const reviewTable = (r: Review) =>
  `\n## Second check by Claude (web search)\n${r.usedEdit ? 'Claude edited the script; the narration above was voiced from the edited version.' : "Claude's edit wasn't used; its verdicts are below."} "Re-found" says whether the pipeline fetched the page and found Claude's quote on it.\n\n| Claim | Claude | Source | Quote | Re-found |\n|---|---|---|---|---|\n` +
  r.verdicts.map((v) => `| ${v.claim.replace(/\|/g, '/')} | ${v.verdict === 'confirmed' ? 'confirmed' : `**${v.verdict}**${v.note ? `: ${v.note.replace(/\|/g, '/')}` : ''}`} | ${v.url ?? ''} | ${v.quote ? `"${v.quote.replace(/\|/g, '/').replace(/\s+/g, ' ')}"` : ''} | ${v.verdict === 'cut' ? '' : v.reverified === 'yes' ? 'yes' : `**${v.reverified}**`} |`).join('\n') +
  (r.changes.length ? `\n\n### Claude's edits\n${r.changes.map((c) => `- ${c}`).join('\n')}\n` : '\n');
