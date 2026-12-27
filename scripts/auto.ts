// The automatic run: topic → research → script → fact-check → images → voice → timings → render → private upload → report.
// Called from cli.ts (auto / next / queue / publish / upload / youtube-auth). Nothing here makes a video public.
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {assetFiles} from './lib/recon';
import {govPage} from './lib/page';
import {scenesOf} from '../src/timeline';
import {openerProblem} from '../src/labels';
import {ROOT, channel, epDir, readPrompt, log, outDir, readEpisode, readJson, warn, writeJson} from './lib/core';
import {claudeSpent, claudeSpentBy} from './lib/claude-run';
import type {Episode} from '../src/types';
import type {GeminiAnswer} from './lib/gemini';
import type {Verdict} from './lib/grounded';
import {viewerTest, WANT} from './lib/viewer';

export type Steps = {
  writeAnswer: (slug: string, ans: GeminiAnswer, mkdir?: boolean) => Promise<void>;
  images: (slug: string) => Promise<void>;
  voice: (slug: string) => Promise<void>;
  align: (slug: string) => Promise<void>;
  check: (slug: string) => number;
  render: (slug: string) => Promise<void>;
  stills: (slug: string) => Promise<void>;
  describe: (slug: string) => Promise<string>;
  writeShorts: (longSlug: string, shorts: GeminiAnswer[]) => Promise<string[]>;
};

const P = (slug: string, f: string) => path.join(epDir(slug), f);
export const notify = (msg: string) => {
  log(msg);
  if (process.platform === 'darwin') spawnSync('osascript', ['-e', `display notification ${JSON.stringify(msg)} with title ${JSON.stringify(channel.name)}`]);
};

/* ---------------- guards that keep the script inside what we can actually show ---------------- */

const FALLBACK = (b: Episode['beats'][number]) => ({type: 'title' as const, kicker: b.header?.[0]?.replace(/:$/, ''), title: (b.header?.[1] ?? b.header?.[0] ?? b.id).slice(0, 20)});

/** a picture that can't be shown is replaced (a page by its quote as text, anything else by a title); a shot just goes */
const dropMissing = (ep: Episode, ok: (s: any) => boolean) => {
  let changed = false;
  for (const b of ep.beats) {
    const bad = (s: any) => (s.type === 'broll' || 'src' in s) && !ok(s);
    if (b.shots?.some((x) => bad(x.scene))) (b.shots = b.shots.filter((x) => !bad(x.scene))), (changed = true);
    if (!bad(b.scene)) continue;
    const s: any = b.scene, quote = s.type === 'doc' && ep.assets?.[s.src]?.page?.quote;
    b.scene = quote && s.label ? {type: 'quote', text: quote, who: s.label, at: quote.split(/\s+/)[0]} : FALLBACK(b);
    changed = true;
  }
  return changed;
};

/** only real, licence-clean images from the candidate list; no AI footage; keep the JSON renderable */
const sanitize = (ans: GeminiAnswer, allowed: Set<string>) => {
  const ep = ans.episode;
  ep.assets ??= {};
  for (const [k, a] of Object.entries(ep.assets)) {
    // a government page is captured by the images step, which fails unless the quote is really on it
    if (a.page && govPage(a.page.url) && a.page.quote && !a.ai) {
      ep.assets[k] = {page: {url: a.page.url, quote: a.page.quote}};
      continue;
    }
    const title = a.commons && (a.commons.startsWith('File:') ? a.commons : 'File:' + a.commons);
    if (a.ai || !title || !allowed.has(title)) delete ep.assets[k];
    else Object.assign(a, {commons: title, file: a.file && /^img\//.test(a.file) ? a.file : `img/${k}.jpg`});
  }
  dropMissing(ep, (s) => !!ep.assets![s.src]);
  delete (ep as any).voice;
  if (ep.formats?.includes('wide')) ep.look = 'mono';
  const badOpener = openerProblem(ep.opener);
  if (badOpener) warn(`opener "${ep.opener!.join(' ')}" dropped: ${badOpener}`), delete ep.opener;
  ep.beats.forEach((b: any) => (delete b.act, delete b.style));
  return ans;
};

/** script → claims → checked verdicts → revise (≤ 2 rounds). Throws if claims still fail. */
const checkedScript = async (ans: GeminiAnswer, allowed: Set<string>, rules: string) => {
  const g = await import('./lib/grounded');
  let verdicts: Verdict[] = [];
  for (let round = 0; round <= 2; round++) {
    sanitize(ans, allowed);
    verdicts = await g.factCheck(await g.extractClaims(ans));
    const bad = verdicts.filter((v) => v.verdict !== 'confirmed');
    log(`fact-check round ${round + 1}: ${verdicts.length - bad.length}/${verdicts.length} confirmed`);
    if (!bad.length) return {ans, verdicts, rounds: round + 1, labelsDeleted: [] as string[], cuts: [] as string[]};
    if (round === 2) break;
    ans = await g.revise(ans, verdicts, rules);
  }
  // last chance: one cut-only revision, then a final check with no rewrite after it
  const c = await cutPass(ans, verdicts, allowed, rules, 'fact-check round 4 (after cuts)');
  const rounds = c.cut ? 4 : 3;
  const gated = gate(c.ans, c.verdicts, `${rounds} rounds`, c.cuts);
  return {ans: c.ans, verdicts: gated.verdicts, rounds, labelsDeleted: gated.labelsDeleted, cuts: c.cuts};
};

/** one cut-only revision (words may only be deleted, checked in code by cutsOf), then one fact-check of the result; no rewrite after it */
const cutPass = async (ans: GeminiAnswer, verdicts: Verdict[], allowed: Set<string>, rules: string, what: string, prefix = '') => {
  const g = await import('./lib/grounded');
  const cuts: string[] = [];
  let cut = false;
  try {
    const next = sanitize(await g.cutOnly(ans, verdicts, rules), allowed);
    const r = g.cutsOf(ans.episode, next.episode);
    if (typeof r === 'string' || !r.length) cuts.push(`cut-only revision rejected: ${typeof r === 'string' ? r : 'no words were cut'}`);
    else {
      cuts.push(...r);
      ans = next;
      verdicts = await g.factCheck(await g.extractClaims(ans));
      cut = true;
      log(`${what}: ${verdicts.filter((v) => v.verdict === 'confirmed').length}/${verdicts.length} confirmed`);
    }
  } catch (e) {
    cuts.push(`cut-only revision failed: ${(e as Error).message.slice(0, 200)}`);
  }
  for (const x of cuts) warn(prefix + x);
  return {ans, verdicts, cuts: cuts.map((x) => prefix + x), cut};
};

/** an image made after the event, or redrawn from evidence, is marked so it can't pass as a period record:
 *  in its caption strip if it has one, else with a "MODERN …" stamp. Returns the beats whose (checked) caption was replaced */
export const modernNotes = (ep: Episode, cands: {title: string; description: string; date: string}[]) => {
  const year = Number((ep.title.match(/\b(1\d{3}|20\d{2})\b/) ?? ep.hook?.match(/\b(1\d{3}|20\d{2})\b/))?.[1]);
  const added: string[] = [], replaced: string[] = [];
  for (const b of ep.beats) for (const {key, scene} of scenesOf(b)) {
    const s: any = scene;
    const c = s.type === 'photo' && cands.find((x) => x.title === ep.assets?.[s.src]?.commons);
    if (!c) continue;
    const made = Number(c.date.match(/\b(1\d{3}|20\d{2})\b/)?.[1]);
    if (!(year && made > year) && !/reconstruct|redrawn|re-drawn|deduced/i.test(c.description)) continue;
    const map = /\bmap\b/i.test(`${c.title} ${c.description}`);
    if (s.label) {
      const note = made ? `Modern ${map ? 'map' : 'image'}, ${made}` : `Modern reconstruction`;
      // a caption keyed to a marker ("1: tank", "(4) Firehouse") is still needed: keep it and add the note
      if (/^\s*(\(?[0-9A-Z]{1,2}\)|[0-9A-Z]{1,2}\s*[:=.–-])|\bmarker\b/.test(s.label)) s.label = `${note} · ${s.label}`;
      else (s.label = note), replaced.push(key);
      added.push(`beat "${key}": caption "${s.label}"`);
    } else if (scene !== b.scene) {
      s.label = made ? `Modern ${map ? 'map' : 'image'}, ${made}` : 'Modern reconstruction';
      added.push(`beat "${key}": caption "${s.label}"`);
    } else {
      const main = map ? 'MODERN MAP' : 'MODERN IMAGE';
      if (b.stamp) warn(`beat "${b.id}": stamp "${b.stamp.main}" replaced by ${main}`);
      b.stamp = {top: made ? `MADE ${made}` : 'NOT A PERIOD RECORD', main};
      added.push(`beat "${b.id}": stamp ${main}`);
    }
  }
  if (added.length) log(`marked ${added.length} modern image(s): ${added.join(' · ')}`);
  return replaced;
};

/** the gate's rule, once photo labels are set aside (gate deletes failed ones): few failures, all "unconfirmed" (tolerance unchanged) */
const passes = (all: Verdict[]) => {
  const verdicts = all.filter((v) => !(v.photo && v.verdict !== 'confirmed'));
  const bad = verdicts.filter((v) => v.verdict !== 'confirmed');
  return bad.length <= Math.max(1, Math.floor(verdicts.length * 0.05)) && bad.every((v) => v.verdict === 'unconfirmed');
};

/** the gate: a photo label still unconfirmed is deleted (the photo stays; this only removes text), then the rest must pass. Throws if it doesn't */
const gate = (ans: GeminiAnswer, verdicts: Verdict[], after: string, cuts: string[] = []) => {
  const labelsDeleted: string[] = [];
  for (const v of verdicts.filter((v) => v.photo && v.verdict !== 'confirmed')) {
    const sc: any = ans.episode.beats.flatMap(scenesOf).find((x) => x.key === v.photo)?.scene;
    if (sc?.type === 'photo' && sc.label) labelsDeleted.push(`beat "${v.photo}": "${sc.label}" (${v.verdict})`), delete sc.label;
  }
  if (labelsDeleted.length) warn(`deleted ${labelsDeleted.length} unconfirmed photo label(s): ${labelsDeleted.join(' · ')}`);
  verdicts = verdicts.filter((v) => !(v.photo && v.verdict !== 'confirmed'));
  const bad = verdicts.filter((v) => v.verdict !== 'confirmed');
  if (!bad.length) return {verdicts, labelsDeleted};
  if (passes(verdicts)) {
    warn(`${bad.length} claim(s) still unconfirmed after ${after}; kept and flagged in the report`);
    return {verdicts, labelsDeleted};
  }
  throw new Error(`fact-check failed after ${after}${cuts.length ? ` (cuts: ${cuts.join(' · ')})` : ''}: ${bad.map((v) => `[${v.verdict}] ${v.claim}`).join(' · ')}`);
};

const cell = (s = '') => s.replace(/\|/g, '/').replace(/\s+/g, ' ');
const factsTable = (title: string, verdicts: Verdict[], how: 'sources' | 'search') =>
  `# Fact check: ${title}\n` +
  (how === 'sources'
    ? 'Checked automatically against the fetched sources in sources.json: each confirmed row has a quote that is really in that source. Rows marked WIKIPEDIA ONLY rest on Wikipedia alone; check those first. Rows marked COMMONS RECORD are photo labels confirmed only by the Wikimedia Commons description of that image (which anyone can edit).\n\n| Claim | Source | Quote | Status |\n|---|---|---|---|\n'
    : 'Checked automatically against Google Search. Spot-check the flagged rows and a few confirmed ones before approving.\n\n| Claim | Source | Status |\n|---|---|---|\n') +
  verdicts
    .map((v) => {
      const status = v.verdict !== 'confirmed' ? `**${v.verdict.toUpperCase()}**` : v.commons ? '**COMMONS RECORD**' : v.wikiOnly ? '**WIKIPEDIA ONLY**' : 'auto-confirmed';
      const src = `${cell(v.source)}${v.url ? ` ${v.url}` : ''}`;
      return how === 'sources' ? `| ${cell(v.claim)} | ${src} | ${v.quote ? `"${cell(v.quote)}"` : ''} | ${status} |` : `| ${cell(v.claim)} | ${src} | ${status} |`;
    })
    .join('\n') +
  '\n';

/* ---------------- one episode, start to finish ---------------- */

export const autoEpisode = async (topic: string, format: 'short' | 'wide', steps: Steps, opts: {shorts?: number; upload?: boolean} = {}) => {
  const g = await import('./lib/gemini');
  const gr = await import('./lib/grounded');
  const wm = await import('./lib/wikimedia');
  const t0 = Date.now();

  // 1. research
  const r = await gr.research(topic, format, g.pastEpisodesLog());
  let slug = r.slug;
  // a folder without episode.json is an earlier run of this topic that stopped: reuse it
  for (let n = 2; fs.existsSync(P(slug, 'episode.json')); n++) slug = `${r.slug}-${n}`;
  fs.mkdirSync(P(slug, 'img'), {recursive: true});
  fs.mkdirSync(outDir(slug), {recursive: true});
  if (gr.mode() === 'sources') gr.savePack(slug);
  fs.writeFileSync(
    P(slug, 'topic.md'),
    `# ${r.title}\n\n## The moment\n${r.moment}\n\n## Format\n${format === 'short' ? 'Short' : 'Long-form, 10–15 minutes, with chapters'}\n\n## Research notes\n${r.notes}\n\n## Sources\n${r.sources.map((s) => `- ${s}`).join('\n')}\n\n## Pages the research cited\n${r.citations.map((c) => `- ${c.title ?? ''} ${c.url}`).join('\n')}\n`,
  );

  // 2. images we can actually use
  // a rerun reuses the images found last time (48 h, like saved answers): a new list means a new script, and Commons is often slow or rate-limited
  const candFile = path.join(outDir(slug), 'image-candidates.json');
  const fresh = fs.existsSync(candFile) && process.env.CHRONICLE_NO_CACHE !== '1' && Date.now() - fs.statSync(candFile).mtimeMs < 48 * 3600e3 ? readJson<Awaited<ReturnType<typeof wm.commonsCandidates>>>(candFile) : [];
  const cands = fresh.length ? (log(`reusing the ${fresh.length} images found earlier (out/image-candidates.json)`), fresh) : await wm.commonsCandidates(r.image_queries ?? [], 8, gr.mode() === 'sources' ? gr.loadPack(slug)[0]?.images ?? [] : []);
  if (!fresh.length) writeJson(candFile, cands); // don't renew the 48 h on reuse
  const allowed = new Set(cands.map((c) => c.title));
  gr.useImages(cands);
  const extra = `

# Images you may use
Use ONLY these files (exact title in assets.<key>.commons, file "img/<key>.jpg"). Do not invent other titles. A photo's on-screen "label" must be copied from that image's own description or date in this list, or left out: never add a place, date or detail its description doesn't give.
${cands.length ? cands.map((c) => `- ${c.title} — ${c.description || 'no description'}${c.date ? ` — ${c.date}` : ''} — ${c.license}, ${c.author} — ${c.w}×${c.h}`).join('\n') : '- none found: use only map, count, bars, timeline, versus, quote and title scenes.'}

# AI footage
Not allowed on this channel's automatic runs: no "broll" scenes and no "ai" assets.
Set "formats": ["${format}"].` +
    (gr.mode() === 'sources'
      ? `

# Sources
Every fact in the narration and on screen must come from these sources; nothing from your own knowledge, not even well-known facts. Each fact is checked against them word for word and cut if it isn't there. In "facts", give the source id for each claim.

${(await import('./lib/sources')).packText(gr.loadPack(slug))}`
      : '');

  // 3. script, 4. fact-check loop
  const rules = readPrompt('gemini-brief.md') + extra;
  const first = await g.generateScript(slug, format, extra);
  first.episode.formats = [format];
  const checked = await checkedScript(first, allowed, rules);
  const {rounds, labelsDeleted, cuts} = checked;
  let ans = checked.ans;
  let verdicts = checked.verdicts;
  ans.episode.slug = slug;
  ans.episode.formats = [format];

  // 4b. second opinion: Claude re-researches every claim on the web and edits the script
  const cr = await import('./lib/claude-review');
  let claude: import('./lib/claude-review').Review | undefined;
  let claudeNote = '';
  if (cr.reviewEnabled()) {
    try {
      claude = await cr.review(ans, verdicts, gr.mode() === 'sources' ? gr.loadPack(slug) : [], format, topic);
      ans.episode = claude.episode;
    } catch (e) {
      const msg = (e as Error).message;
      if (/bad claim/.test(msg)) throw e; // Claude found errors it couldn't fix: stop, don't publish a known mistake
      claudeNote = `Claude review did not run: ${msg}`;
      warn(claudeNote);
    }
  } else claudeNote = 'Claude review is off or the claude command was not found (config/channel.json → claude).';

  // 4c. nothing reaches the voice unchecked: the script Claude edited is checked again, against the sources plus the pages Claude quoted
  if (claude?.usedEdit) {
    if (gr.mode() === 'sources') {
      const pack = gr.loadPack(slug);
      let n = Math.max(0, ...pack.map((s) => Number(s.id.replace(/^S/, '')) || 0));
      const added = claude.pages.filter((p) => !pack.some((s) => s.url === p.url)).map((p) => ({id: `S${++n}`, title: `Page Claude quoted: ${new URL(p.url).hostname}`, url: p.url, text: p.text, wiki: /wikipedia\.org/.test(p.url)}));
      gr.usePack([...pack, ...added]);
      gr.savePack(slug);
      if (added.length) log(`final check: ${added.length} page(s) Claude quoted added as ${added[0].id}–${added.at(-1)!.id}`);
    }
    sanitize(ans, allowed);
    let fin = await gr.factCheck(await gr.extractClaims(ans));
    log(`final fact-check of the edited script: ${fin.filter((v) => v.verdict === 'confirmed').length}/${fin.length} confirmed`);
    let after = "the final check of Claude's edit";
    if (!passes(fin)) {
      // same last chance as the rewrite rounds: delete words only, check once more, then the gate decides
      const c = await cutPass(ans, fin, allowed, rules, 'final check after cuts', "after Claude's edit: ");
      (ans = c.ans), (fin = c.verdicts), cuts.push(...c.cuts);
      if (c.cut) after += ' and one cut-only revision';
    }
    const gated = gate(ans, fin, after, cuts);
    verdicts = gated.verdicts;
    labelsDeleted.push(...gated.labelsDeleted);
  }
  const recaptioned = modernNotes(ans.episode, cands);
  verdicts = verdicts.filter((v) => !(v.photo && recaptioned.includes(v.photo))); // that caption is no longer on screen
  await steps.writeAnswer(slug, ans);
  fs.writeFileSync(P(slug, 'FACTS.md'), factsTable(ans.episode.title, verdicts, gr.mode()) + (claude ? cr.reviewTable(claude) : `\n_${claudeNote}_\n`));

  // 5. media and picture
  await steps.images(slug);
  const ep = readEpisode(slug);
  if (dropMissing(ep, (s) => !!ep.assets?.[s.src] && assetFiles(s.src, ep.assets[s.src], ep.formats).every((f) => fs.existsSync(P(slug, f))))) writeJson(P(slug, 'episode.json'), ep);
  await steps.voice(slug);
  await steps.align(slug);
  if (steps.check(slug)) throw new Error(`episode ${slug} failed the check (see above)`);
  await steps.stills(slug);
  await steps.render(slug);

  // 6. Shorts cut from a long video
  const shortSlugs: string[] = [];
  const nShorts = format === 'wide' ? opts.shorts ?? channel.youtube?.shortsPerLong ?? 3 : 0;
  if (nShorts > 0) {
    try {
      const cuts = await g.generateCutdowns(slug, nShorts);
      const okCuts: GeminiAnswer[] = [];
      for (const c of cuts) {
        sanitize(c, allowed);
        const v = await gr.factCheck(await gr.extractClaims(c));
        if (v.every((x) => x.verdict === 'confirmed')) okCuts.push(c);
        else warn(`dropped a Short ("${c.episode.title}"): ${v.filter((x) => x.verdict !== 'confirmed').length} claim(s) not confirmed`);
      }
      for (const s of await steps.writeShorts(slug, okCuts)) {
        try {
          await steps.voice(s);
          await steps.align(s);
          if (steps.check(s)) throw new Error('check failed');
          await steps.render(s);
          shortSlugs.push(s);
        } catch (e) {
          warn(`Short ${s} failed: ${(e as Error).message}`);
        }
      }
    } catch (e) {
      warn(`cutting Shorts failed: ${(e as Error).message}`);
    }
  }

  // would a first-time viewer go to the full video? An opinion for the report; it never stops a run
  const wants: Record<string, string> = {};
  for (const s of format === 'wide' ? shortSlugs : [slug]) {
    try {
      wants[s] = `${await viewerTest(s)}/10`;
    } catch (e) {
      wants[s] = `not run: ${(e as Error).message}`;
    }
  }

  // 7. private upload
  const uploaded: Record<string, string> = {};
  if (opts.upload !== false) {
    const yt = await import('./lib/youtube');
    if (!yt.isAuthed()) warn('YouTube not connected (npm run youtube-auth): skipping upload');
    else if (yt.daysLeft() <= 0) notify('YouTube login expired: run `bun run youtube-auth`, then `bun run upload -- <slug>`');
    else {
      if (yt.daysLeft() < 2) notify(`YouTube login expires in ${Math.max(0, yt.daysLeft()).toFixed(1)} days: run \`bun run youtube-auth\``);
      for (const s of [slug, ...shortSlugs]) {
        try {
          if (s !== slug && uploaded[slug]) {
            const e = readEpisode(s);
            e.longForm = {...e.longForm!, url: yt.watchUrl(uploaded[slug])};
            writeJson(P(s, 'episode.json'), e);
          }
          uploaded[s] = await uploadEpisode(s, steps);
        } catch (e) {
          warn(`upload ${s} failed: ${(e as Error).message}`);
        }
      }
    }
  }

  // 8. report
  const mins = ((Date.now() - t0) / 60000).toFixed(0);
  const flagged = verdicts.filter((v) => v.verdict !== 'confirmed');
  const report = [
    `# ${ans.episode.title}`,
    '',
    `Topic: ${topic} · ${format === 'wide' ? 'long-form' : 'Short'} · ${ans.episode.beats.length} beats · fact-check rounds: ${rounds}${claude?.usedEdit ? " + a final check of Claude's edit" : ''} · built in ${mins} min`,
    `Claude credit: $${claudeSpent().toFixed(2)}${Object.keys(claudeSpentBy()).length ? ` (${Object.entries(claudeSpentBy()).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k.replace(/^Claude /, '')} $${v.toFixed(2)}`).join(', ')})` : ''} · saved answers reused are free`,
    '',
    '## Approve',
    ...(Object.keys(uploaded).length
      ? [`Uploaded as **private**. Watch, then publish:`, '', ...Object.entries(uploaded).map(([s, id]) => `- ${s}: https://youtu.be/${id}`), '', '```sh', `npm run publish -- ${slug}${shortSlugs.length ? ' --with-shorts' : ''}            # public now`, `npm run publish -- ${slug} --at "2026-12-24T18:00:00+05:45"   # or schedule`, '```']
      : ['Not uploaded. Files are in each episode\'s out/ folder.']),
    '',
    '## Claude review',
    claude
      ? [`${claude.verdicts.length} claims re-checked on the web; ${claude.verdicts.filter((v) => v.verdict === 'corrected').length} corrected, ${claude.verdicts.filter((v) => v.verdict === 'cut').length} cut.${claude.usedEdit ? ' Script edited by Claude before voicing.' : ''}`, ...claude.changes.map((c) => `- ${c}`)].join('\n')
      : `- ${claudeNote}`,
    '',
    '## Cut-only revision',
    cuts.length ? cuts.map((c) => `- ${c}`).join('\n') : '- not needed',
    '',
    '## Photo labels deleted',
    labelsDeleted.length ? labelsDeleted.map((l) => `- ${l}: not in that image's Commons record after the last round; photo kept without a label`).join('\n') : '- none',
    '',
    '## Spot-check these',
    [
      ...flagged.map((v) => `- **${v.verdict}**: ${v.claim}`),
      ...verdicts.filter((v) => v.commons).map((v) => `- **Commons record only (anyone can edit it; open the file page)**: ${v.claim} — ${v.url ?? ''}`),
      ...verdicts.filter((v) => v.wikiOnly).map((v) => `- **Wikipedia only**: ${v.claim}`),
    ].join('\n') ||
      '- Every claim was confirmed by a source. Open 3 random rows in FACTS.md and click their links.',
    '',
    `## Viewer test (aim for ${WANT}/10; details in each Short's out/VIEWER.md)\n${Object.entries(wants).map(([s, w]) => `- ${s}: ${w}`).join('\n') || '- no Shorts'}`,
    '',
    `## Shorts\n${shortSlugs.length ? shortSlugs.map((s) => `- ${s}`).join('\n') + '\n\nAfter publishing: in YouTube Studio set each Short\'s Related video to the long video (the API cannot set it).' : '- none'}`,
    '',
    `## Storyboard\nout/storyboard-${format}.jpg`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(outDir(slug), 'REPORT.md'), report);
  notify(`${ans.episode.title}: ready for review${Object.keys(uploaded).length ? ' (private on YouTube)' : ''}`);
  return slug;
};

/** upload one rendered episode privately, with description, captions and the AI-content flag */
export const uploadEpisode = async (slug: string, steps: Steps) => {
  const yt = await import('./lib/youtube');
  const ep = readEpisode(slug);
  const fm = ep.formats ?? ['short', 'wide'];
  const format = fm.length === 1 ? fm[0] : 'wide';
  const draft = process.env.CHRONICLE_DRAFT === '1' ? '-draft' : '';
  const video = path.join(outDir(slug), `${slug}-${format}${draft}.mp4`);
  if (!fs.existsSync(video)) throw new Error(`no render at ${video}`);
  const full = await steps.describe(slug);
  const description = full.split('\n--- upload checklist')[0].trim();
  const synthetic = ep.synthetic || Object.values(ep.assets ?? {}).some((a) => a.ai);
  const title = format === 'short' && !/#shorts/i.test(ep.title) ? `${ep.title} #Shorts`.slice(0, 100) : ep.title;
  const id = await yt.upload(video, {title, description, tags: ep.tags, categoryId: channel.youtube?.categoryId, language: channel.youtube?.language, synthetic});
  const srt = path.join(outDir(slug), `${slug}.srt`);
  if (fs.existsSync(srt)) await yt.addCaptions(id, srt).catch((e) => warn(`captions: ${e.message}`));
  const thumb = path.join(outDir(slug), 'thumbnail.jpg');
  if (format === 'wide' && fs.existsSync(thumb)) await yt.setThumbnail(id, thumb).then(() => log('thumbnail set'), (e) => warn(`thumbnail: ${e.message} (a custom thumbnail needs a verified channel)`));
  writeJson(path.join(outDir(slug), 'youtube.json'), {videoId: id, url: yt.watchUrl(id), status: 'private', uploadedAt: new Date().toISOString()});
  log(`→ ${yt.watchUrl(id)} (private)`);
  return id;
};

/* ---------------- topic queue ---------------- */

export type QueueItem = {topic: string; format: 'short' | 'wide'; status: 'pending' | 'running' | 'done' | 'failed'; slug?: string; error?: string; added: string; finished?: string};
const QUEUE = path.join(ROOT, 'queue.json');
export const readQueue = (): QueueItem[] => (fs.existsSync(QUEUE) ? readJson<QueueItem[]>(QUEUE) : []);
export const writeQueue = (q: QueueItem[]) => writeJson(QUEUE, q);

const LOCK = path.join(ROOT, '.cache/auto.lock');
export const withLock = async <T>(fn: () => Promise<T>) => {
  fs.mkdirSync(path.dirname(LOCK), {recursive: true});
  if (fs.existsSync(LOCK)) {
    const pid = Number(fs.readFileSync(LOCK, 'utf8'));
    let alive = false;
    try {
      alive = pid > 0 && process.kill(pid, 0); // signal 0 only checks that the process exists
    } catch {}
    if (alive) throw new Error(`another automatic run is in progress (process ${pid}). Wait for it, or stop it with: kill ${pid}`);
    warn('removing a lock left by a run that was stopped');
  }
  fs.writeFileSync(LOCK, String(process.pid));
  const release = () => fs.rmSync(LOCK, {force: true});
  // Ctrl-C or a closed terminal must not leave the lock behind
  const onSignal = (sig: NodeJS.Signals) => (release(), process.exit(sig === 'SIGINT' ? 130 : 143));
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  process.once('SIGHUP', onSignal);
  try {
    return await fn();
  } finally {
    release();
  }
};
