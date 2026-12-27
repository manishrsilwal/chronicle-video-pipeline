/**
 * chronicle: a fact-checked history video pipeline.
 *
 * AUTOMATIC
 *   npm run queue -- add "topic" [--short]       add a topic (long-form + 3 Shorts by default)
 *   npm run queue                                 list topics and their status;  npm run queue -- retry  re-queues failures
 *   npm run next                                  run the next topic (this is what the schedule runs)
 *   npm run auto -- "topic" [--short] [--no-upload] [--fresh]   run one topic now (--fresh: don't reuse saved answers)
 *   npm run review -- <slug>                     Claude re-checks a script on the web and edits it
 *   npm run youtube-auth                          connect the channel once (needs YOUTUBE_CLIENT_ID/SECRET in .env)
 *   npm run publish -- <slug> [--with-shorts] [--at 2026-12-24T18:00:00+05:45] [--no-social]   make public (also posts to Instagram, Facebook, TikTok)
 *   npm run social -- <slug> [--only instagram,facebook,tiktok] [--force]   post / retry on the other platforms
 *   npm run social-auth -- meta|tiktok|status
 *   npm run upload -- <slug>                      upload one rendered episode as private
 *
 * STEP BY STEP
 *   npm run new    -- <slug> "Working title"     make episodes/<slug> with a brief to fill in
 *   npm run brief  -- <slug> [--wide]           build out/gemini-prompt.md (brief + past episodes + topic) and copy it, to paste into Gemini
 *   npm run import -- <slug> [answer.json]       turn Gemini's JSON answer (file or clipboard) into episode.json + FACTS.md + MEDIA.md
 *   npm run script -- <slug> [--wide] [--force]  same as brief + import, but calls the Gemini API directly
 *   npm run cutdowns -- <long-slug> [--count 3] [--api]  prompt Gemini to cut Shorts from a long episode (or call the API)
 *   npm run import-shorts -- <long-slug> [answer.json]   write <long-slug>-short-1… episodes, linked back, sharing media
 *   npm run describe -- <slug>                   rebuild out/description.txt (chapters, links, credits, upload checklist)
 *   npm run images -- <slug>                     download every Commons image in episode.assets, log credits
 *   npm run images -- --search "query"           find Commons files you can use
 *   npm run voice  -- <slug> [--file x.wav]      Gemini TTS -> narration.wav (or import an AI Studio / own recording)
 *   npm run voice  -- <slug> --script            only write NARRATION.md: the whole tagged narration in one block
 *   npm run voices -- [search]                   list Gemini voices (prebuilt + library), e.g. npm run voices -- Kore
 *   npm run align  -- <slug> [--estimate]        word timings with whisper.cpp (first run downloads it)
 *   npm run check  -- <slug>                     lint the episode before rendering
 *   npm run render -- <slug> --draft --only=ropes,tail   a quick look at just these beats → out/<slug>-<format>-draft-part.mp4
 *   npm run render -- <slug> --only=ropes,tail   render just these beats and put them into the finished video (same narration timing)
 *   npm run render -- <slug> --sound           redo only the sound (new music or levels) on the finished video
 *   npm run viewer -- <slug>                   three first-time viewers react to the finished Short: would they go to the full video?
 *   npm run stills -- <slug>                     one frame per beat, both formats, for a quick look
 *   npm run recon -- <slug> <asset> [--stills]   render a code-drawn reconstruction for its beat (sh tools/cinematic-setup.sh once)
 *   npm run render -- <slug> [--short|--wide] [--draft]   (long videos also get out/thumbnail.jpg)
 *   npm run thumbnail -- <slug>                  render out/thumbnail.jpg; sets it on YouTube if already uploaded
 *   npm run all    -- <slug>                     images, voice, align, check, render
 *   npm run studio -- <slug>                     open Remotion Studio on this episode
 */
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {
  ROOT, buildTimings, channel, epDir, estimateWords, ffmpeg, isSilent, loadEnv, log, narrationText, toneCfg, openPauses, outDir, padWav, pauseOf, readEpisode, readJson, scriptWords, splitWords, toSrt, ttsMismatch, warn, wavDuration, wordCount, writeJson, alignWords, nrm, silences, snapToSilences, spokenTag,
  targetFor,
  toneOf,
  wpmOf,
} from './lib/core';
import {EpisodeSchema} from './lib/schema';
import {assetFiles, cmdRecon} from './lib/recon';
import {capturePage, govPage} from './lib/page';
import {HOLD, MAX_SHOWS, READ, flashes, repeats, slides, slowSpots, toolsUsed} from './lib/pace';
const words = (x: string) => x.toLowerCase().replace(/\([^)]*\)/g, ' ').replace(/[^a-z0-9]+/g, ' ').trim();
/** the spoken line contains the long video's title (a bracketed part like "(Tanker War, 1987)" may be left out) */
const saysTitle = (line: string, title?: string) => !!title && words(line).includes(words(title));
import {beatFrames, beatWindows, scenesOf, shotWindows} from '../src/timeline';
import {makeAt, runAt} from '../src/anim';
import {openerProblem} from '../src/labels';
import type {Credit, Episode, EpisodeProps, Format, Timings} from '../src/types';

loadEnv();
const [cmd, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((a) => a.startsWith('--')));
const args = rest.filter((a) => !a.startsWith('--'));
if (flags.has('--fresh')) process.env.CHRONICLE_NO_CACHE = '1'; // ignore saved Gemini answers and sources
const flagVal = (name: string) => {
  const i = rest.indexOf(name);
  return i >= 0 ? rest[i + 1] : undefined;
};
const need = () => {
  const s = args[0];
  if (!s) throw new Error(`usage: npm run ${cmd} -- <slug>`);
  if (!fs.existsSync(epDir(s))) throw new Error(`episodes/${s} does not exist (npm run new -- ${s} "Title")`);
  return s;
};
const P = (slug: string, f: string) => path.join(epDir(slug), f);

/* ------------------------------------------------------------------ new */
const cmdNew = () => {
  const slug = args[0];
  const title = args[1] ?? slug;
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) throw new Error('usage: npm run new -- <lower-case-slug> "Working title"');
  if (fs.existsSync(epDir(slug))) throw new Error(`episodes/${slug} already exists`);
  fs.mkdirSync(P(slug, 'img'), {recursive: true});
  fs.mkdirSync(P(slug, 'video'), {recursive: true});
  const tpl = fs.readFileSync(path.join(ROOT, 'episodes/_template/topic.md'), 'utf8').replace('{{TITLE}}', title);
  fs.writeFileSync(P(slug, 'topic.md'), tpl);
  log(`episodes/${slug}/topic.md ready. Fill in the brief and sources, then write the script:`);
  console.log(`   claude  "Write episodes/${slug}/episode.json and FACTS.md from topic.md, following CLAUDE.md"`);
  console.log(`   or: npm run script -- ${slug}`);
};

/* ------------------------------------------------------------------ script */
const writeAnswer = async (slug: string, ans: import('./lib/gemini').GeminiAnswer, mkdir = false) => {
  if (mkdir) fs.mkdirSync(epDir(slug), {recursive: true});
  const episode = ans.episode;
  episode.slug = slug;
  const v = EpisodeSchema.safeParse(episode);
  if (!v.success) warn('the episode has problems (fix by hand or ask Gemini again):\n' + v.error.issues.map((i) => ` - ${i.path.join('.')}: ${i.message}`).join('\n'));
  writeJson(P(slug, 'episode.json'), episode);
  const md = ['| Claim | Source | Status |', '|---|---|---|', ...ans.facts.map((f) => `| ${f.claim.replace(/\|/g, '/')} | ${f.source.replace(/\|/g, '/')} | to verify |`)].join('\n');
  fs.writeFileSync(P(slug, 'FACTS.md'), `# Fact check: ${episode.title}\nMark a row "verified" only after checking it against the source yourself.\n\n${md}\n${ans.notes ? `\n## Notes from the writer\n${ans.notes}\n` : ''}`);
  const media: string[] = [];
  if (ans.image_queries?.length) media.push('## Images to find', 'Search: `npm run images -- --search "<query>"`, then put the File: title in episode.json assets.<key>.commons', '', ...ans.image_queries.map((q) => `- **${q.asset}**: "${q.search}" — ${q.want ?? ''}`), '');
  if (ans.veo_prompts?.length) media.push('## Veo / Google Flow prompts', 'Save each clip as the asset\'s file (e.g. video/storm.mp4).', '', ...ans.veo_prompts.map((q) => `### ${q.asset} (${q.seconds ?? 8} s, ${q.aspect ?? '9:16'})\n${q.prompt}\n`));
  if (media.length) fs.writeFileSync(P(slug, 'MEDIA.md'), `# Media for ${episode.title}\n\n${media.join('\n')}\n`);
  log(`episode.json (${wordCount(episode)} words ≈ ${Math.round((wordCount(episode) / wpmOf(episode)) * 60)} s), FACTS.md${media.length ? ', MEDIA.md' : ''} written. Verify FACTS.md before voicing.`);
};

const cmdScript = async () => {
  const slug = need();
  if (fs.existsSync(P(slug, 'episode.json')) && !flags.has('--force')) throw new Error('episode.json exists; use --force to overwrite');
  const {generateScript} = await import('./lib/gemini');
  await writeAnswer(slug, await generateScript(slug, flags.has('--wide') ? 'wide' : 'short'));
};

/** cut a long episode into Shorts that stand alone and link back to it */
const cmdCutdowns = async () => {
  const slug = need();
  const count = Number(flagVal('--count') ?? 3);
  const g = await import('./lib/gemini');
  if (flags.has('--api')) return void (await writeShorts(slug, await g.generateCutdowns(slug, count)));
  const out = path.join(outDir(slug), 'gemini-cutdowns-prompt.md');
  fs.mkdirSync(outDir(slug), {recursive: true});
  fs.writeFileSync(out, g.buildCutdownPrompt(slug, count));
  log(`→ ${path.relative(ROOT, out)}  (paste into Gemini; copy its JSON answer, then: npm run import-shorts -- ${slug})`);
  if (process.platform === 'darwin') spawnSync('pbcopy', {input: fs.readFileSync(out)}), log('copied to clipboard');
};

const cmdImportShorts = async () => {
  const slug = need();
  const file = args[1];
  const text = file ? fs.readFileSync(path.resolve(file), 'utf8') : process.platform === 'darwin' ? spawnSync('pbpaste', {encoding: 'utf8'}).stdout : '';
  if (!text.trim()) throw new Error(`usage: npm run import-shorts -- ${slug} answer.json   (or copy the answer and run without a file on Mac)`);
  const {parseCutdownAnswer} = await import('./lib/gemini');
  await writeShorts(slug, parseCutdownAnswer(text));
};

/* ------------------------------------------------------------------ automatic runs */
/** run a step that reads its slug from the command line */
const asSlug = async <T>(slug: string, fn: () => T | Promise<T>, extraFlags: string[] = []) => {
  const saveA = [...args], saveF = new Set(flags);
  args.splice(0, args.length, slug);
  extraFlags.forEach((f) => flags.add(f));
  try {
    return await fn();
  } finally {
    args.splice(0, args.length, ...saveA);
    flags.clear();
    saveF.forEach((f) => flags.add(f));
  }
};
const steps = (): import('./auto').Steps => ({
  writeAnswer: (slug, ans, mk) => writeAnswer(slug, ans, mk ?? true),
  images: (slug) => asSlug(slug, cmdImages),
  voice: (slug) => asSlug(slug, cmdVoice),
  align: (slug) => asSlug(slug, cmdAlign),
  check: (slug) => cmdCheck(slug),
  render: (slug) => asSlug(slug, cmdRender),
  stills: (slug) => asSlug(slug, cmdStills),
  describe: async (slug) => {
    await asSlug(slug, cmdDescribe);
    return fs.readFileSync(path.join(outDir(slug), 'description.txt'), 'utf8');
  },
  writeShorts: (longSlug, shorts) => writeShorts(longSlug, shorts),
});

/** npm run auto -- "topic" [--short] [--no-upload] [--shorts 3] */
const cmdAuto = async () => {
  const topic = args.join(' ').trim();
  if (!topic) throw new Error('usage: npm run auto -- "the topic" [--short] [--no-upload]');
  const {autoEpisode, withLock} = await import('./auto');
  await withLock(() => autoEpisode(topic, flags.has('--short') ? 'short' : 'wide', steps(), {upload: !flags.has('--no-upload'), shorts: flagVal('--shorts') ? Number(flagVal('--shorts')) : undefined}));
};

/** npm run queue -- add "topic" [--short] | npm run queue */
const cmdQueue = async () => {
  const {readQueue, writeQueue} = await import('./auto');
  const q = readQueue();
  if (args[0] === 'add') {
    const topic = args.slice(1).join(' ').trim();
    if (!topic) throw new Error('usage: npm run queue -- add "topic" [--short]');
    q.push({topic, format: flags.has('--short') ? 'short' : 'wide', status: 'pending', added: new Date().toISOString()});
    writeQueue(q);
    return log(`queued (${q.filter((x) => x.status === 'pending').length} pending)`);
  }
  if (args[0] === 'retry') {
    q.filter((x) => x.status === 'failed').forEach((x) => ((x.status = 'pending'), delete x.error));
    writeQueue(q);
    return log('failed topics set back to pending');
  }
  if (!q.length) return log('queue is empty: npm run queue -- add "topic"');
  for (const x of q) console.log(`${x.status.padEnd(8)} ${x.format === 'wide' ? 'long ' : 'short'}  ${x.topic}${x.slug ? `  → ${x.slug}` : ''}${x.error ? `\n           ${x.error.slice(0, 160)}` : ''}`);
};

/** the scheduled job: next pending topic in queue.json */
const cmdNext = async () => {
  const {autoEpisode, readQueue, writeQueue, withLock, notify} = await import('./auto');
  await withLock(async () => {
    const q = readQueue();
    const item = q.find((x) => x.status === 'pending');
    if (!item) return log('queue: nothing pending');
    item.status = 'running';
    writeQueue(q);
    try {
      item.slug = await autoEpisode(item.topic, item.format, steps(), {upload: !flags.has('--no-upload')});
      item.status = 'done';
    } catch (e) {
      item.status = 'failed';
      item.error = (e as Error).message;
      notify(`Failed: ${item.topic} — ${item.error.slice(0, 120)}`);
    }
    item.finished = new Date().toISOString();
    writeQueue(q);
  });
};

/** npm run upload -- <slug>   (private) */
const cmdUpload = async () => {
  const slug = need();
  const {uploadEpisode} = await import('./auto');
  await uploadEpisode(slug, steps());
};

/** npm run publish -- <slug> [--at ISO-time] [--with-shorts] */
const cmdPublish = async () => {
  const slug = need();
  const yt = await import('./lib/youtube');
  const at = flagVal('--at');
  const slugs = [slug, ...(flags.has('--with-shorts') ? fs.readdirSync(path.join(ROOT, 'episodes')).filter((s) => s.startsWith(slug + '-short-')) : [])];
  for (const s of slugs) {
    const f = path.join(outDir(s), 'youtube.json');
    if (!fs.existsSync(f)) {
      warn(`${s}: not uploaded yet (npm run upload -- ${s})`);
      continue;
    }
    const y = readJson<{videoId: string; url: string; status: string}>(f);
    await yt.publish(y.videoId, at, readEpisode(s).synthetic);
    writeJson(f, {...y, status: at ? `scheduled ${at}` : 'public'});
    log(`${s}: ${at ? `scheduled for ${at}` : 'public'} ${y.url}`);
  }
  if (!at) await cmdShowcase();
  // Facebook, Instagram and TikTok follow YouTube (long videos: Facebook only)
  if (flags.has('--no-social')) return;
  if (at) return warn(`Instagram/Facebook/TikTok can't be scheduled from here: run \`bun run social -- ${slugs.join(' ')}\` at ${at}`);
  const social = await import('./lib/social');
  const failed: string[] = [];
  for (const s of slugs) failed.push(...(await social.postAll(s)).map((f) => `${s} ${f}`));
  if (failed.length) warn(`not posted (run \`bun run social -- <slug>\` again to retry only these):\n  ${failed.join('\n  ')}`);
};

/** npm run social -- <slug> [more slugs] [--only instagram,facebook,tiktok] [--force] */
const cmdSocial = async () => {
  if (!args.length) throw new Error('usage: bun run social -- <slug> [--only instagram,tiktok] [--force] | --prepare (upload to Instagram early, publish nothing)');
  const social = await import('./lib/social');
  if (flags.has('--prepare')) {
    for (const s of args) await social.prepareInstagram(s);
    return;
  }
  const only = flagVal('--only')?.split(',').map((x) => x.trim()) as import('./lib/social').Platform[] | undefined;
  for (const s of args.filter((a) => a !== flagVal('--only'))) {
    let failed = await social.postAll(s, {only, force: flags.has('--force')});
    // a dropped connection is common here; only TikTok is tried again, because a second draft is harmless and a second public post is not
    for (let n = 0; n < 3 && failed.some((f) => f.startsWith('tiktok:')); n++) {
      await new Promise((r) => setTimeout(r, 60_000));
      failed = await social.postAll(s, {only: ['tiktok']});
    }
  }
  await cmdShowcase(); // a scheduled video is public by the time it is posted
};

/** npm run showcase   list the public long videos in the public repo's README (runs by itself after publish and social) */
const cmdShowcase = async () => (await import('./lib/showcase')).updateShowcase();

const cmdSocialAuth = async () => (await import('./lib/social')).authorize(args[0] ?? 'status');

const cmdYoutubeAuth = async () => (await import('./lib/youtube')).authorize();

/** write each Short as its own episode, linked to the long one, sharing its image and clip files */
const writeShorts = async (longSlug: string, shorts: import('./lib/gemini').GeminiAnswer[]) => {
  const long = readEpisode(longSlug);
  const written: string[] = [];
  for (const [i, ans] of shorts.entries()) {
    const slug = `${longSlug}-short-${i + 1}`;
    if (fs.existsSync(P(slug, 'episode.json')) && !flags.has('--force')) {
      warn(`${slug} exists, skipped (use --force)`);
      continue;
    }
    ans.episode.longForm = {...(ans.episode.longForm ?? {}), slug: longSlug, title: ans.episode.longForm?.title ?? long.title, url: long.longForm?.url ?? ans.episode.longForm?.url};
    ans.episode.formats = ['short'];
    if (long.look) ans.episode.look = long.look;
    await writeAnswer(slug, ans, true);
    // shared media: copy the long video's files the Short uses, with their credits
    const ep = readEpisode(slug);
    for (const [key, a] of Object.entries(ep.assets ?? {})) {
      const la = long.assets?.[key];
      if (la) Object.assign(a, {...la, ...a, credit: a.credit ?? la.credit, license: a.license ?? la.license, url: a.url ?? la.url});
      // a reconstruction is timed to its beat, so the Short gets the scene to re-render (npm run recon), not the clips
      if (a.recon) {
        const from = P(longSlug, `recon/${key}`);
        if (fs.existsSync(from) && !fs.existsSync(P(slug, `recon/${key}`))) fs.cpSync(from, P(slug, `recon/${key}`), {recursive: true, filter: (f) => !/[/\\](out|audio)$/.test(f)});
        continue;
      }
      if (!a.file) continue;
      const src = P(longSlug, a.file);
      if (fs.existsSync(src) && !fs.existsSync(P(slug, a.file))) {
        fs.mkdirSync(path.dirname(P(slug, a.file)), {recursive: true});
        fs.copyFileSync(src, P(slug, a.file));
      }
    }
    writeJson(P(slug, 'episode.json'), ep);
    const last = ep.beats[ep.beats.length - 1]?.say ?? '';
    if (!saysTitle(last, ep.longForm?.title)) warn(`${slug}: the last line doesn't say the long video's exact title`);
    written.push(slug);
  }
  log(`${written.length} Short(s) written. For each: verify FACTS.md, then npm run all -- <slug>`);
  return written;
};

/** build the full prompt to paste into Gemini (AI Studio / app) yourself */
const cmdBrief = async () => {
  const slug = need();
  const {buildPrompt} = await import('./lib/gemini');
  const out = path.join(outDir(slug), 'gemini-prompt.md');
  fs.mkdirSync(outDir(slug), {recursive: true});
  fs.writeFileSync(out, buildPrompt(slug, flags.has('--wide') ? 'wide' : 'short'));
  log(`→ ${path.relative(ROOT, out)}  (paste it into Gemini; save its JSON answer and run: npm run import -- ${slug} answer.json)`);
  if (process.platform === 'darwin') spawnSync('pbcopy', {input: fs.readFileSync(out)}), log('copied to clipboard');
};

/** take Gemini's JSON answer (file, or clipboard on Mac) and write episode.json, FACTS.md, MEDIA.md */
const cmdImport = async () => {
  const slug = need();
  if (fs.existsSync(P(slug, 'episode.json')) && !flags.has('--force')) throw new Error('episode.json exists; use --force to overwrite');
  const file = args[1];
  const text = file ? fs.readFileSync(path.resolve(file), 'utf8') : process.platform === 'darwin' ? spawnSync('pbpaste', {encoding: 'utf8'}).stdout : '';
  if (!text.trim()) throw new Error('usage: npm run import -- <slug> answer.json   (or copy the answer and run without a file on Mac)');
  const {parseGeminiAnswer} = await import('./lib/gemini');
  await writeAnswer(slug, parseGeminiAnswer(text));
  cmdCheck(slug);
};

/* ------------------------------------------------------------------ images */
const cmdImages = async () => {
  const {commonsSearch, downloadCommons, usable} = await import('./lib/wikimedia');
  const q = flagVal('--search');
  if (q) {
    for (const r of await commonsSearch(q)) console.log(`${usable(r.license) ? '✓' : '✗'} ${r.title}\n    ${r.license} · ${r.author} · ${r.w}×${r.h}\n    ${r.page}`);
    return;
  }
  const slug = need();
  const ep = readEpisode(slug);
  let changed = false, missing = 0;
  for (const [key, a] of Object.entries(ep.assets ?? {})) {
    if (a.recon) continue; // drawn by npm run recon, not downloaded
    const exists = a.file && fs.existsSync(P(slug, a.file));
    if (a.page) {
      if (exists && a.page.boxes && !flags.has('--force')) continue;
      try {
        // our own rule: only pages we may show. Government works are free; any other page needs its licence written in the asset
        if (!govPage(a.page.url) && !(a.license && usable(a.license))) throw new Error(`${a.page.url} is not a U.S. government page: set the asset's "license" to a free licence, or show the line as a quote scene`);
        const file = `img/${key}.png`;
        a.page = await capturePage(a.page.url, a.page.quote, P(slug, file), a.page.saved && P(slug, a.page.saved));
        Object.assign(a, {file, credit: a.credit ?? new URL(a.page.url).hostname.replace(/^www\./, ''), license: a.license ?? 'Public domain (U.S. government work)', url: a.page.url});
        changed = true;
      } catch (e) {
        missing++;
        warn(`page "${key}": ${(e as Error).message}`);
      }
      continue;
    }
    if (a.commons && (!exists || flags.has('--force'))) {
      try {
        const {dest, info} = await downloadCommons(a.commons, P(slug, 'img/' + key));
        Object.assign(a, {file: path.relative(epDir(slug), dest), credit: info.author, license: info.license, url: info.page});
        changed = true;
      } catch (e) {
        missing++;
        warn(`asset "${key}": ${(e as Error).message} — find the right title with: npm run images -- --search "…"`);
      }
    } else if (!exists) (missing++, warn(`asset "${key}": ${a.file} is missing — ${a.ai ? 'generate it (see MEDIA.md) and save it there' : 'add the file or a "commons" title'}`));
  }
  if (changed) writeJson(P(slug, 'episode.json'), ep);
  writeCredits(slug, ep);
  missing ? warn(`${missing} asset(s) still missing`) : log('images done, credits in out/credits.json');
};

const writeCredits = (slug: string, ep: Episode): Credit[] => {
  const credits: Credit[] = Object.entries(ep.assets ?? {})
    .filter(([, a]) => !a.ai)
    .map(([k, a]) => ({what: k, author: a.credit, license: a.license, url: a.url}));
  writeJson(path.join(outDir(slug), 'credits.json'), credits);
  return credits;
};

/* ------------------------------------------------------------------ voice */
const cmdVoice = async () => {
  const slug = need();
  const ep = readEpisode(slug);
  const out = P(slug, 'narration.wav');
  const {normalizeVoice, synthesize} = await import('./lib/gemini');
  const file = flagVal('--file');
  if (file) {
    log(`importing ${file}`);
    normalizeVoice(path.resolve(file), out);
  } else {
    // the exact text the voice gets, tags included, in one block that can also be pasted into AI Studio
    fs.writeFileSync(P(slug, 'NARRATION.md'), `# ${ep.title}: narration\n\n${wordCount(ep)} words · voice ${ep.voice?.voiceName ?? channel.gemini.voiceName} · ${toneOf(ep)}\n\n**Style**\n\n\`\`\`\n${ep.voice?.style ?? toneCfg(toneOf(ep)).style}\n\`\`\`\n\n**Narration**\n\n\`\`\`\n${narrationText(ep)}\n\`\`\`\n`);
    if (flags.has('--script')) return log('→ NARRATION.md');
    if (fs.existsSync(out) && !flags.has('--force')) return log('narration.wav exists (use --force to regenerate)');
    await synthesize(ep, out);
  }
  log(`narration.wav: ${wavDuration(out).toFixed(1)} s. Listen to it, then: npm run align -- ${slug}`);
};

/* ------------------------------------------------------------------ align */
const cmdAlign = async () => {
  const slug = need();
  const ep = readEpisode(slug);
  const wav = P(slug, 'narration.wav');
  const timingsPath = P(slug, 'timings.json');
  // --pauses: the words are timed already; only widen the silences at the chapter cards (no transcription, no new voice)
  if (flags.has('--pauses')) {
    const old = readJson<Timings>(timingsPath);
    if (old.estimated) throw new Error('--pauses needs real word times: run align first');
    const open = openPauses(ep, old.words, wavDuration(wav), silences(wav));
    if (open.pauses.length) padWav(wav, open.pauses);
    writeJson(timingsPath, buildTimings(ep, open.words, open.dur, false));
    return log(`${open.pauses.length} chapter break(s) widened by ${open.pauses.reduce((n, p) => n + p.add, 0).toFixed(1)} s in all`);
  }
  const estimate = flags.has('--estimate') || process.env.CHRONICLE_ALIGN_ESTIMATE === '1' || !fs.existsSync(wav);
  if (estimate) {
    const dur = fs.existsSync(wav) ? wavDuration(wav) : (wordCount(ep) / wpmOf(ep)) * 60;
    if (!fs.existsSync(wav)) warn('no narration.wav yet: timings are estimated from the word count, for previews only');
    const est = estimateWords(ep, dur);
    const t = fs.existsSync(wav) ? {words: est, dur} : openPauses(ep, est, dur); // guessed times must never cut into a real recording
    writeJson(timingsPath, buildTimings(ep, t.words, t.dur, true));
    return log('timings.json written (estimated)');
  }
  const {downloadWhisperModel, installWhisperCpp, transcribe} = await import('@remotion/install-whisper-cpp');
  const wdir = path.join(ROOT, '.cache/whisper.cpp');
  const {model, version} = channel.whisper;
  log(`whisper.cpp ${version} + model ${model} (first run downloads it; later runs start straight away)`);
  await installWhisperCpp({to: wdir, version, printOutput: false});
  let lastPct = -1;
  await downloadWhisperModel({
    model,
    folder: wdir,
    printOutput: false,
    onProgress: (downloaded: number, total: number) => {
      const p = Math.floor((downloaded / total) * 100);
      if (p !== lastPct) (lastPct = p), process.stdout.write(`\r  model download ${p}% (${(downloaded / 1e6).toFixed(0)}/${(total / 1e6).toFixed(0)} MB)`);
    },
  });
  if (lastPct >= 0) process.stdout.write('\n');
  const w16 = path.join(outDir(slug), 'narration-16k.wav');
  fs.mkdirSync(outDir(slug), {recursive: true});
  ffmpeg(['-i', wav, '-ar', '16000', '-ac', '1', '-c:a', 'pcm_s16le', w16]);
  log(`transcribing with whisper.cpp ${model}…`);
  const {transcription} = await transcribe({inputPath: w16, whisperPath: wdir, whisperCppVersion: version, model, tokenLevelTimestamps: true, splitOnWord: true, printOutput: false, language: 'en', onProgress: (p: number) => process.stdout.write(`\r  transcribing ${Math.round(p * 100)}%`)});
  process.stdout.write('\n');
  // tokens -> words (a token starting with a space begins a new word)
  const rec: {text: string; a: number; b: number}[] = [];
  for (const seg of transcription)
    for (const tok of seg.tokens) {
      const txt = tok.text;
      if (!txt.trim() || /^\[_|^\[/.test(txt.trim())) continue;
      const a = (tok.t_dtw > 0 ? tok.t_dtw * 10 : tok.offsets.from) / 1000, b = tok.offsets.to / 1000;
      if (txt.startsWith(' ') || !rec.length) rec.push({text: txt.trim(), a, b});
      else (rec[rec.length - 1].text += txt), (rec[rec.length - 1].b = b);
    }
  const dur = wavDuration(wav);
  const tag = spokenTag(ep, rec);
  if (tag) throw new Error(`the voice reads a tag aloud ("${tag.text}") at ${tag.at.toFixed(1)} s: run npm run voice again, or cut it out of narration.wav`);
  const quiet = silences(wav);
  const words = snapToSilences(alignWords(ep, rec, dur), quiet, dur);
  const matched = words.filter((w) => rec.some((r) => nrm(r.text) === nrm(w.w))).length;
  const open = openPauses(ep, words, dur, quiet);
  if (open.pauses.length) padWav(wav, open.pauses), log(`${open.pauses.length} chapter break(s) opened up in narration.wav`);
  writeJson(timingsPath, buildTimings(ep, open.words, open.dur, false));
  log(`timings.json written: ${words.length} words, ${Math.round((matched / words.length) * 100)}% matched the recording exactly`);
  // the TTS sometimes reads the last line twice; alignment maps the first reading and the repeat plays under the end card
  const extra = rec.filter((r) => r.a > words[words.length - 1].b + 0.3);
  if (extra.length >= 4) warn(`the recording goes on after the script ends (${extra.length} words: "${extra.map((r) => r.text.trim()).join(' ').slice(0, 120)}"). Probably a line read twice: cut narration.raw.wav before the repeat, rebuild with normalizeVoice, then align again`);
  if (matched / words.length < 0.8) warn('low match rate: the recording may not follow the script (re-voice, or fix the script to match what was said)');
};

/* ------------------------------------------------------------------ check */
const cmdCheck = (slugArg?: string) => {
  const slug = slugArg ?? need();
  const ep = readEpisode(slug);
  let bad = 0;
  const err = (m: string) => (bad++, warn(m));
  const v = EpisodeSchema.safeParse(ep);
  if (!v.success) v.error.issues.forEach((i) => err(`schema ${i.path.join('.')}: ${i.message}`));
  const n = wordCount(ep);
  const secs = (n / wpmOf(ep)) * 60 + ep.beats.filter(isSilent).reduce((s, b) => s + pauseOf(b), 0);
  log(`${ep.beats.length} beats, ${n} words ≈ ${secs.toFixed(0)} s at ${wpmOf(ep)} wpm (${toneOf(ep)} tone)`);
  const fm = ep.formats ?? ['short', 'wide'];
  const maxShort = targetFor('short', toneOf(ep)).maxWords;
  if (fm.includes('short') && n > maxShort) warn(`too long for a ${toneOf(ep)} Short (${n} words): trim to ${maxShort}, or set "formats": ["wide"]`);
  const badOpener = openerProblem(ep.opener);
  if (badOpener) err(`opener: ${badOpener}`);
  if (fm.includes('short') && !ep.opener) warn('no opener: the Short starts without its big opening line, so the first second gives no reason to stay');
  ep.beats.forEach((b, i) => {
    if (ttsMismatch(b)) err(`beat ${i + 1} (${b.id}): tts must be say word for word plus <tags>; it is not`);
    if (b.tts && /\[[^\]]*\]/.test(b.tts)) err(`beat ${i + 1} (${b.id}): tts uses [square] tags; this voice model wants <angle> tags ([…] marks speakers)`);
    const words = splitWords(b.say);
    if (isSilent(b) && ((i === 0 && !(b.scene.type === 'broll' && b.scene.hold)) || i === ep.beats.length - 1)) err(`beat ${i + 1} (${b.id}): the last beat needs narration, and so does the first unless it is a clip with its own sound ("hold")`);
    if (i > 0 && isSilent(b) && isSilent(ep.beats[i - 1]) && !(b.scene.type === 'title' && ep.beats[i - 1].scene.type === 'broll')) err(`beat ${i + 1} (${b.id}): two silent beats in a row; only a chapter card may follow a clip with its own sound`);
    if (b.scene.type === 'title' && /^chapter\b/i.test(b.say)) warn(`beat ${i + 1} (${b.id}): the chapter card is read aloud; set "say": "" so it is a silent break`);
    const has = (q: string | number | undefined) => q === undefined || typeof q === 'number' || words.some((w) => nrm(w).startsWith(nrm(q.split('#')[0])));
    const refs: (string | number | undefined)[] = [b.stamp?.at, ...(b.sfx ?? []).map((s) => s.at), ...(b.shots ?? []).map((x) => x.at)];
    if (b.shots && isSilent(b)) err(`beat ${i + 1} (${b.id}): shots land on spoken words; a silent beat has none`);
    const s = b.scene;
    if (s.type === 'map') refs.push(...s.points.map((p) => p.at), ...(s.route ?? []).map((r) => r.at));
    if (s.type === 'quote') refs.push(s.at);
    if (s.type === 'bars') refs.push(...s.items.map((x) => x.at));
    if (s.type === 'timeline') refs.push(...s.items.map((x) => x.at));
    for (const {scene: v} of scenesOf(b)) if (v.type === 'versus') refs.push(v.at, v.left.at, v.right.at);
    if (s.type === 'versus') {
      [...s.left.lines, ...s.right.lines].forEach((l) => l.length > 14 && warn(`beat ${i + 1}: versus line "${l}" is long; it will be set smaller`));
    }
    if (s.type === 'map') refs.push(...(s.lines ?? []).map((l) => l.at));
    if (s.type === 'bars' && s.items.every((x) => /^\d+(st|nd|rd|th)$/i.test(x.label))) err(`beat ${i + 1}: bars need real quantities, not ranks`);
    refs.forEach((r) => !has(r) && err(`beat ${i + 1} "${b.id}": cue word "${r}" is not spoken in this beat`));
    (b.header ?? []).forEach((h) => h.length > 24 && warn(`beat ${i + 1}: header line "${h}" is long (${h.length} chars); keep under 24`));
    if (b.stamp && b.stamp.main.length > 20) warn(`beat ${i + 1}: stamp "${b.stamp.main}" is long`);
    if (s.type === 'map') (s.route ?? []).forEach((r) => [r.from, r.to, ...(r.via ?? [])].forEach((nm) => !s.points.some((p) => p.name === nm) && err(`beat ${i + 1}: route point "${nm}" is not in points`)));
    if (s.type === 'map' && Math.max(...s.points.map((p) => p.lon)) - Math.min(...s.points.map((p) => p.lon)) > 180) err(`beat ${i + 1}: map crosses the 180° line; split it into two beats`);
    let lastCut = -1;
    for (const x of b.shots ?? []) {
      const [w, k] = typeof x.at === 'string' ? x.at.split('#') : [];
      const pos = w === undefined ? lastCut : words.flatMap((q, j) => (nrm(q).startsWith(nrm(w)) ? [j] : []))[(Number(k) || 1) - 1] ?? lastCut;
      if (pos < lastCut) err(`beat ${i + 1} (${b.id}): shot at "${x.at}" is spoken before the shot above it; list shots in the order they are heard`);
      lastCut = pos;
    }
    for (const {key: pic, scene: s} of scenesOf(b)) {
    if ('big' in s && s.big) {
      if (!has(s.big.at)) err(`beat ${i + 1} (${pic}): cue word "${s.big.at}" is not spoken in this beat`);
      if (s.big.text.split(/\s+/).length > 5) warn(`beat ${i + 1} (${pic}): focus text "${s.big.text}" is long; keep it to 5 words`);
    }
    if (s.type === 'doc') {
      const page = ep.assets?.[s.src]?.page;
      if (!page) err(`beat ${i + 1} (${pic}): a doc scene shows an asset with "page" (url + quote)`);
      else {
        if (runAt(words.map((w) => ({w})), page.quote) < 0) err(`beat ${i + 1} (${pic}): the narrator must read the highlighted line word for word in this beat: "${page.quote}"`);
        if (!page.boxes) err(`beat ${i + 1} (${pic}): page "${s.src}" is not captured yet — run npm run images`);
      }
    }
    const src = 'src' in s ? s.src : undefined;
    if (src) {
      const a = ep.assets?.[src];
      for (const f of assetFiles(src, a, ep.formats))
        if (!fs.existsSync(P(slug, f))) err(`beat ${i + 1}: media "${src}" not found (${f})${a?.commons ? ' — run npm run images' : a?.recon ? ` — run npm run recon -- ${slug} ${src}` : ''}`);
      if (s.type === 'broll' && s.hold) {
        const info = spawnSync('npx', ['remotion', 'ffmpeg', '-hide_banner', '-i', P(slug, a?.file ?? src)], {cwd: ROOT, encoding: 'utf8'}).stderr ?? '';
        const [h, m, sec] = (info.match(/Duration: (\d+):(\d+):([\d.]+)/) ?? []).slice(1).map(Number);
        if (!ep.assets?.[src]?.sound && !/Stream .*Audio:/.test(info)) err(`beat ${i + 1} (${b.id}): "hold" plays the clip's own sound, but ${src} has none`);
        else if (h * 3600 + m * 60 + sec < (s.start ?? 0) + s.hold) err(`beat ${i + 1} (${b.id}): ${src} is shorter than start + hold`);
      }
      if (a?.recon && s.type !== 'broll') err(`beat ${i + 1}: reconstruction "${src}" can only be played by a broll scene`);
      if (s.type === 'broll' && (s.ai ?? a?.ai)) warn(`beat ${i + 1}: AI footage — tick "altered or synthetic content" when uploading`);
    }
    }
  });
  Object.entries(ep.assets ?? {}).forEach(([k, a]) => !a.ai && !a.recon && !a.license && warn(`asset "${k}" has no license recorded`));
  if (ep.thumbnail?.src && !fs.existsSync(P(slug, ep.assets?.[ep.thumbnail.src]?.file ?? ep.thumbnail.src))) err(`thumbnail: photo "${ep.thumbnail.src}" not found`);
  if ((ep.thumbnail?.text?.split(/\s+/).length ?? 0) > 6) warn(`thumbnail text "${ep.thumbnail!.text}" is long; keep it to ≤ 5 words`);
  if (fm.includes('wide') && !ep.thumbnail?.text) warn('no thumbnail.text: the thumbnail uses the title');
  if (ep.longForm && !saysTitle(ep.beats[ep.beats.length - 1]?.say ?? '', ep.longForm.title)) warn(`this Short's last line doesn't say the long video's exact title ("${ep.longForm.title ?? ep.longForm.slug}")`);
  if (fm.includes('wide') && n > 600 && !ep.beats.some((b) => b.scene.type === 'title')) warn('long video without title beats: no chapters in the description');
  if (fs.existsSync(P(slug, 'FACTS.md'))) {
    const rows = fs.readFileSync(P(slug, 'FACTS.md'), 'utf8').split('\n').filter((l) => /^\|/.test(l) && !/^\|\s*-|Claim/.test(l));
    const auto = rows.filter((l) => /auto-confirmed/i.test(l)).length;
    const open = rows.filter((l) => !/verified|auto-confirmed/i.test(l) || /unverified|to verify|unconfirmed|contradicted/i.test(l)).length;
    // a line known to differ from its source was once voiced anyway, and a viewer caught it
    for (const l of rows.filter((l) => /\bsimplified:/i.test(l))) err(`FACTS.md: the script says this differently from the source, reword it: ${l.slice(2, 120)}…`);
    if (open) warn(`FACTS.md: ${open} of ${rows.length} claims not verified`);
    else if (auto) log(`FACTS.md: ${auto} claims confirmed automatically (spot-check a few)`);
  } else warn('no FACTS.md');
  const tp = P(slug, 'timings.json');
  if (!fs.existsSync(tp)) err('no timings.json (npm run align)');
  else {
    const t = readJson<Timings>(tp);
    if (t.estimated) warn('timings are estimated, not aligned to the recording');
    if (t.words.length !== scriptWords(ep).length || fs.statSync(tp).mtimeMs < fs.statSync(P(slug, 'episode.json')).mtimeMs) {
      if (t.words.length !== scriptWords(ep).length) err('timings.json is out of date with episode.json (re-voice if the narration changed, then npm run align)');
      else warn('episode.json is newer than timings.json; fine if only visuals changed');
    }
    if (fm.includes('wide') && t.beats.length === ep.beats.length)
      for (const s of slowSpots(ep, t)) warn(`opening: ${(s.to - s.from).toFixed(1)} s with nothing new to look at from ${s.from.toFixed(1)} s (beat "${s.beat}"); in the first minute aim for 6, at most ${HOLD}: add a shot, focus text or a cue`);
    if (t.beats.length === ep.beats.length)
      for (const f of flashes(ep, t)) warn(`beat "${f.beat}": "${f.text}" is on screen only ${f.secs.toFixed(1)} s before the next shot (needs ${READ}): cue it earlier or move the next shot's cue later`);
    if (t.beats.length === ep.beats.length) for (const e of slides(ep, t, fm.includes('wide'))) err(e);
    if (fm.includes('wide') && t.dur > 180) { const u = toolsUsed(ep, ROOT, slug); if (u.depth < 2) warn(`photo depth on ${u.depth} photo(s): use tools/photo-depth on 2–3 strong photos (clip file video/depth-<name>.mp4)`); if (!u.map) warn('no globe route map: use tools/route-map for the journey in the story (README there)'); }
      for (const r of repeats(ep, t)) warn(`repeated picture: "${r.src}" is shown ${r.shows}× (${r.beats.join(', ')})${r.sameMoment.length ? `, the same moment again in ${r.sameMoment.join(', ')}` : ''}; aim for ${MAX_SHOWS} at most: use another picture or a diagram`);
  }
  bad ? warn(`${bad} problem(s)`) : log('check passed');
  return bad;
};

/* ------------------------------------------------------------------ render */
const syncPublic = (slug: string) => {
  const dst = path.join(ROOT, 'public/ep');
  fs.rmSync(dst, {recursive: true, force: true});
  fs.cpSync(epDir(slug), dst, {recursive: true, filter: (s) => !s.includes(`${path.sep}out`) && !/\.raw\.wav$|\/recon\/lib$/.test(s)});
};

const propsFor = (slug: string, format: Format): EpisodeProps => {
  const ep = readEpisode(slug);
  const timings = readJson<Timings>(P(slug, 'timings.json'));
  if (!fs.existsSync(P(slug, 'narration.wav'))) {
    // preview without a voice: silence goes into public/ep only, so "npm run voice" still runs later
    warn('no narration.wav: rendering with silence');
    fs.mkdirSync(path.join(ROOT, 'public/ep'), {recursive: true});
    ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(timings.dur), '-c:a', 'pcm_s16le', path.join(ROOT, 'public/ep/narration.wav')]);
  }
  return {episode: ep, timings, format, credits: writeCredits(slug, ep), fps: channel.fps};
};

const bundleOnce = async () => {
  const {bundle} = await import('@remotion/bundler');
  log('bundling…');
  const dir = await bundle({entryPoint: path.join(ROOT, 'src/index.ts'), publicDir: path.join(ROOT, 'public')});
  process.on('exit', () => fs.rmSync(dir, {recursive: true, force: true})); // a full copy of public/ (up to 1.6 GB) that nothing else deletes
  return dir;
};

const browserExecutable = process.env.REMOTION_BROWSER_EXECUTABLE || null;

/** out/thumbnail.jpg, 1280×720 (YouTube's size, well under its 2 MB limit) */
const renderThumb = async (slug: string, serveUrl: string) => {
  const {renderStill, selectComposition} = await import('@remotion/renderer');
  const inputProps = {episode: readEpisode(slug)};
  const composition = await selectComposition({serveUrl, id: 'Thumbnail', inputProps, browserExecutable});
  const out = path.join(outDir(slug), 'thumbnail.jpg');
  await renderStill({composition, serveUrl, inputProps, output: out, imageFormat: 'jpeg', jpegQuality: 90, browserExecutable});
  log(`→ ${path.relative(ROOT, out)}`);
  return out;
};

/** npm run thumbnail -- <slug>: render out/thumbnail.jpg and, if the video is on YouTube, set it there */
const cmdThumbnail = async () => {
  const slug = need();
  syncPublic(slug);
  const out = await renderThumb(slug, await bundleOnce());
  const f = path.join(outDir(slug), 'youtube.json');
  if (!fs.existsSync(f)) return log('not uploaded yet: upload sets it');
  const yt = await import('./lib/youtube');
  await yt.setThumbnail(readJson<{videoId: string}>(f).videoId, out);
  log('thumbnail set on YouTube');
};

const countFrames = (file: string) => {
  const r = spawnSync('npx', ['remotion', 'ffmpeg', '-hide_banner', '-i', file, '-map', '0:v', '-c', 'copy', '-f', 'null', '-'], {cwd: ROOT, encoding: 'utf8'});
  return Number([...(r.stderr + r.stdout).matchAll(/frame=\s*(\d+)/g)].at(-1)?.[1] ?? 0);
};

const cmdRender = async () => {
  const slug = need();
  if (cmdCheck(slug) && !flags.has('--anyway')) throw new Error('fix the problems above (or pass --anyway)');
  const formats: Format[] = flags.has('--short') ? ['short'] : flags.has('--wide') ? ['wide'] : readEpisode(slug).formats ?? ['short', 'wide'];
  syncPublic(slug);
  const serveUrl = await bundleOnce();
  const {renderMedia, selectComposition} = await import('@remotion/renderer');
  const draft = flags.has('--draft') || process.env.CHRONICLE_DRAFT === '1';
  const only = rest.find((a) => a.startsWith('--only='))?.slice(7).split(',');
  const ids = readEpisode(slug).beats.map((b) => b.id), unknown = only?.filter((id) => !ids.includes(id));
  if (unknown?.length) throw new Error(`--only: no beat called ${unknown.join(', ')} (beats: ${ids.join(', ')})`);
  for (const format of formats) {
    const inputProps = propsFor(slug, format);
    const id = format === 'short' ? 'Short' : 'Wide';
    const composition = await selectComposition({serveUrl, id, inputProps, browserExecutable});
    const out = path.join(outDir(slug), `${slug}-${format}${draft ? '-draft' : ''}.mp4`);
    const newSound = async (file: string) => {
      const aac = file.replace(/\.mp4$/, '.aac'), next = file.replace(/\.mp4$/, '.new.mp4');
      await renderMedia({composition, serveUrl, codec: 'aac', outputLocation: aac, inputProps, browserExecutable, audioBitrate: '320k'});
      ffmpeg(['-i', file, '-i', aac, '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', next]);
      fs.renameSync(next, file), fs.unlinkSync(aac);
    };
    // every beat starts on a keyframe, so --only can later swap one without re-encoding the rest
    const cuts = beatFrames(inputProps.timings, channel.fps, composition.durationInFrames), cutsFile = out.replace(/\.mp4$/, '.cuts.json');
    const video = {
      composition, serveUrl, codec: 'h264' as const, inputProps, browserExecutable, crf: draft ? 28 : 16, scale: draft ? 0.5 : 1, audioBitrate: '320k' as const, colorSpace: 'bt709' as const, x264Preset: draft ? ('veryfast' as const) : ('medium' as const),
    };
    if (only) {
      const fresh = !draft && fs.existsSync(out) && fs.existsSync(cutsFile) && JSON.stringify(readJson(cutsFile)) === JSON.stringify(cuts);
      if (!draft && !fresh) throw new Error('--only needs a finished video with the same narration timing, rendered since --only exists: run a full render (or add --draft for a quick look)');
      const tmp = fs.mkdtempSync(path.join(outDir(slug), 'only-'));
      try {
        const parts: string[] = [];
        for (const [i, id] of ids.entries()) {
          if (!only.includes(id)) continue;
          parts[i] = path.join(tmp, `new-${String(i).padStart(3, '0')}.mp4`);
          await renderMedia({...video, muted: !draft, frameRange: [cuts[i], cuts[i + 1] - 1], outputLocation: parts[i]});
          log(`beat ${id}: ${((cuts[i + 1] - cuts[i]) / channel.fps).toFixed(1)} s rendered`);
        }
        const join = (files: string[], to: string) => {
          fs.writeFileSync(path.join(tmp, 'list.txt'), files.map((f) => `file '${path.basename(f)}'`).join('\n'));
          ffmpeg(['-f', 'concat', '-safe', '0', '-i', path.join(tmp, 'list.txt'), '-c', 'copy', to]);
        };
        if (draft) {
          const part = out.replace(/\.mp4$/, '-part.mp4');
          join(parts.filter(Boolean), part);
          log(`→ ${path.relative(ROOT, part)}`);
          continue;
        }
        // Remotion's own ffmpeg can't split: this needs the full one on PATH, like the storyboard
        const split = spawnSync('ffmpeg', ['-loglevel', 'error', '-i', out, '-an', '-c', 'copy', '-f', 'segment', '-segment_frames', cuts.slice(1, -1).join(','), '-reset_timestamps', '1', path.join(tmp, 'old-%03d.mp4')], {encoding: 'utf8'});
        if (split.status !== 0) throw new Error(`could not split the finished video (brew install ffmpeg?): ${split.stderr ?? split.error?.message}`);
        const old = fs.readdirSync(tmp).filter((f) => f.startsWith('old-')).sort();
        if (old.length !== ids.length) throw new Error(`the finished video split into ${old.length} parts, not ${ids.length}: run a full render`);
        const joined = path.join(tmp, 'joined.mp4');
        join(old.map((f, i) => parts[i] ?? path.join(tmp, f)), joined);
        const n = countFrames(joined);
        if (n !== composition.durationInFrames) throw new Error(`the joined video has ${n} frames, not ${composition.durationInFrames}: the finished video is unchanged, run a full render`);
        await newSound(joined);
        fs.renameSync(joined, out);
        log(`→ ${path.relative(ROOT, out)} (${only.join(', ')} replaced)`);
      } finally {
        fs.rmSync(tmp, {recursive: true, force: true});
      }
      continue;
    }
    if (flags.has('--sound')) {
      if (!fs.existsSync(out)) throw new Error('--sound needs a finished render to put the new sound on');
      await newSound(out);
      log(`new sound on ${path.relative(ROOT, out)}; the picture is untouched`);
      continue;
    }
    let last = -1;
    await renderMedia({
      ...video,
      outputLocation: out,
      ffmpegOverride: ({args}) => (args.includes('libx264') ? [...args.slice(0, -1), '-force_key_frames', cuts.slice(0, -1).map((f) => (f / channel.fps).toFixed(4)).join(','), args.at(-1)!] : args),
      onProgress: ({progress}) => {
        const p = Math.floor(progress * 20);
        if (p !== last) (last = p), process.stdout.write(`\r  ${id}: ${'█'.repeat(p)}${'·'.repeat(20 - p)} ${Math.round(progress * 100)}%`);
      },
    });
    process.stdout.write('\n');
    writeJson(cutsFile, cuts);
    log(`→ ${path.relative(ROOT, out)}`);
    if (format === 'wide' && !draft) await renderThumb(slug, serveUrl);
  }
  const t = readJson<Timings>(P(slug, 'timings.json'));
  fs.writeFileSync(path.join(outDir(slug), `${slug}.srt`), toSrt(t, readEpisode(slug)));
  fs.writeFileSync(path.join(outDir(slug), 'description.txt'), await description(slug));
  log(`→ out/${slug}.srt and out/description.txt`);
};

/** YouTube chapters from the `title` beats: first at 00:00, at least 3, each ≥ 10 s apart */
const chapters = (ep: Episode, t: Timings) => {
  const wins = beatWindows(t);
  const mmss = (x: number) => {
    const s = Math.max(0, Math.floor(x));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  const list: {at: number; name: string}[] = [];
  ep.beats.forEach((b, i) => {
    if (b.scene.type !== 'title' || i === ep.beats.length - 1) return;
    const raw = b.scene.title;
    const name = raw === raw.toUpperCase() ? raw.charAt(0) + raw.slice(1).toLowerCase() : raw;
    list.push({at: wins[i].start, name});
  });
  if (!list.length) return [];
  if (list[0].at > 1) list.unshift({at: 0, name: 'Intro'});
  else list[0].at = 0;
  const ok = list.filter((c, i) => i === 0 || c.at - list[i - 1].at >= 10);
  return ok.length >= 3 ? ['CHAPTERS', ...ok.map((c) => `${mmss(c.at)} ${c.name}`), ''] : [];
};
/** Commons links by page number: the same page in 45 characters, where a file name can take 200. Offline, the long links stay */
const shortLinks = async (text: string) => {
  const urls = [...new Set(text.match(/https:\/\/commons\.wikimedia\.org\/wiki\/File:\S+/g) ?? [])], title = (u: string) => decodeURIComponent(u.split('/wiki/')[1]).replace(/_/g, ' ');
  for (let i = 0; i < urls.length; i += 40) {
    const q = new URLSearchParams({action: 'query', format: 'json', formatversion: '2', titles: urls.slice(i, i + 40).map(title).join('|')});
    const pages: {title: string; pageid?: number}[] = await fetch('https://commons.wikimedia.org/w/api.php', {method: 'POST', body: q}).then((r) => r.json()).then((r: any) => r.query.pages).catch(() => []);
    for (const u of urls.slice(i, i + 40)) { const id = pages.find((x) => x.title === title(u))?.pageid; if (id) text = text.replaceAll(new RegExp(u.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?=\\s|$)', 'g'), `https://commons.wikimedia.org/?curid=${id}`); }
  }
  return text;
};
const description = async (slug: string) => {
  const ep = readEpisode(slug);
  const tp = P(slug, 'timings.json');
  const t = fs.existsSync(tp) ? readJson<Timings>(tp) : null;
  // only what this cut shows or plays (an asset named nowhere in the script is a leftover), one line per author and licence
  const {assets = {}, ...script} = ep, named = new Set(JSON.stringify(script).match(/"(?:[^"\\]|\\.)*"/g)?.map((x) => JSON.parse(x) as string));
  const files = Object.entries(assets).filter(([k, a]) => named.has(k) || (a.file && named.has(a.file)));
  const credits = new Map<string, Set<string>>();
  for (const [, a] of files) if (!a.ai && (a.credit || a.license)) {
    const who = `${(a.credit ?? 'Unknown').replace(/ \((?:cropped|darkened|detail)[^)]*\)/, '')} (${a.license ?? 'license?'})`;
    credits.set(who, (credits.get(who) ?? new Set()).add(a.url ?? ''));
  }
  const ai = Object.values(ep.assets ?? {}).some((a) => a.ai) || ep.beats.flatMap(scenesOf).some(({scene: s}) => s.type === 'broll' && s.ai);
  const free = (who: string) => /public domain|cc0|own work/i.test(who);
  const lf = ep.longForm;
  const isWide = (ep.formats ?? ['short', 'wide']).includes('wide');
  const text = (pdLinks: boolean) => [
    ...(lf ? [`▶ Full story: ${lf.title ?? lf.slug}${lf.url ? ' ' + lf.url : ''}`, ''] : []),
    ep.title,
    '',
    ep.hook ?? '',
    '',
    ...(isWide && t ? chapters(ep, t) : []),
    'SOURCES',
    ...ep.sources.map((s) => `• ${s}`),
    '',
    ...(credits.size ? ['IMAGE CREDITS (cropped, graded or animated)', ...[...credits].filter(([who]) => pdLinks || !free(who)).map(([who, urls]) => `• ${who}${[...urls].filter(Boolean).map((u) => ' ' + u).join('')}`), ...(pdLinks ? [] : [`• Public domain or our own: ${[...new Set([...credits.keys()].filter(free).map((who) => who.split(/[,;(]/)[0].replace(/^.*: | St\. Petersburg.*$/g, '').trim()))].join(', ')}`]), ''] : []),
    ...(ep.beats.some((b) => b.scene.type === 'map') ? ['Maps: Natural Earth (public domain); lakes © OpenStreetMap contributors (ODbL).'] : []),
    ep.soundCredit ?? 'Music and sound effects: original.',
    'Narration voice: AI text-to-speech (Google Gemini), written and fact-checked by the channel.',
    ...(ep.synthetic ? ['The acted scenes are 3D reconstructions, labelled on screen.'] : []),
    ...(ai ? ['Some atmospheric shots are AI-generated illustrations, labelled on screen.'] : []),
    '',
    (ep.tags ?? ['history', 'shorts']).slice(0, 5).map((x) => '#' + x.replace(/[^\p{L}\p{N}_]/gu, '')).join(' '),
    '',
    '--- upload checklist (delete before posting) ---',
    ...(ai || ep.synthetic ? ['[ ] "Altered or synthetic content": YES'] : ['[ ] "Altered or synthetic content": NO']),
    ...(lf ? [`[ ] YouTube Studio → this Short → Related video: "${lf.title ?? lf.slug}"`, ...(lf.url ? [] : [`[ ] Add the long video's URL to episode.json "longForm.url" and re-run: npm run describe -- ${slug}`])] : []),
    ...(isWide && t && chapters(ep, t).length ? ['[ ] Chapters are in the description (first line 00:00)'] : []),
    '[ ] Upload the .srt as English subtitles',
    '',
  ].join('\n');
  // YouTube cuts at 4,900 characters: public-domain images need no credit line of their own, so they share one before losing the voice note and hashtags
  const size = (x: string) => x.split('\n--- upload checklist')[0].length;
  let out = text(true);
  if (size(out) > 4900) out = text(false);
  if (size(out) > 4900) out = await shortLinks(out);
  if (size(out) > 4900) warn(`description.txt is ${size(out)} characters: YouTube gets the first 4,900, so credits would be lost. Shorten it before uploading`);
  return out;
};

const cmdDescribe = async () => {
  const slug = need();
  fs.mkdirSync(outDir(slug), {recursive: true});
  fs.writeFileSync(path.join(outDir(slug), 'description.txt'), await description(slug));
  log(`→ out/description.txt`);
};

/* ------------------------------------------------------------------ stills */
const cmdStills = async () => {
  const slug = need();
  syncPublic(slug);
  const serveUrl = await bundleOnce();
  const {renderStill, selectComposition} = await import('@remotion/renderer');
  const dir = path.join(outDir(slug), 'stills');
  fs.mkdirSync(dir, {recursive: true});
  const fmts: Format[] = readEpisode(slug).formats ?? ['short', 'wide'];
  for (const format of fmts) {
    const inputProps = propsFor(slug, format);
    const composition = await selectComposition({serveUrl, id: format === 'short' ? 'Short' : 'Wide', inputProps, browserExecutable});
    // a shorter script leaves old frames behind, and the storyboard would tile them in
    for (const f of fs.readdirSync(dir).filter((f) => f.startsWith(format + '-'))) fs.rmSync(path.join(dir, f));
    const wins = beatWindows(inputProps.timings);
    // one frame per picture: a beat's shots each get their own
    const shots = inputProps.episode.beats.flatMap((b, i) => {
      const w = wins[i], words = inputProps.timings.words.filter((x) => x.beat === i).map((x) => ({...x, a: x.a - w.start, b: x.b - w.start}));
      return shotWindows(b, makeAt(words), w.end - w.start).filter((s) => s.end > s.start).map((s) => w.start + s.start + (s.end - s.start) * 0.72);
    });
    const times = [...shots, inputProps.timings.dur + 2.8];
    for (const [i, t] of times.entries()) {
      const frame = Math.min(composition.durationInFrames - 1, Math.round(t * channel.fps));
      await renderStill({composition, serveUrl, inputProps, frame, output: path.join(dir, `${format}-${String(i + 1).padStart(2, '0')}.jpg`), imageFormat: 'jpeg', jpegQuality: 85, scale: 0.5, browserExecutable});
    }
    log(`${times.length} ${format} stills`);
  }
  // contact sheet per format (needs a full ffmpeg on PATH, e.g. brew install ffmpeg; Remotion's own build has no tile filter)
  const sys = spawnSync('ffmpeg', ['-version']).status === 0;
  if (!sys) return log(`stills in out/stills (install ffmpeg for a one-image storyboard)`);
  for (const format of fmts) {
    const files = fs.readdirSync(dir).filter((f) => f.startsWith(format + '-')).sort();
    const cols = format === 'short' ? Math.min(files.length, 6) : Math.min(files.length, 3);
    const rows = Math.ceil(files.length / cols);
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', path.join(dir, `${format}-%02d.jpg`), '-vf', `tile=${cols}x${rows}:padding=12:color=0x05070a`, '-frames:v', '1', path.join(outDir(slug), `storyboard-${format}.jpg`)], {stdio: 'inherit'});
  }
  log(`→ out/storyboard-short.jpg, out/storyboard-wide.jpg`);
};

/* ------------------------------------------------------------------ studio */
const cmdStudio = () => {
  const slug = need();
  syncPublic(slug);
  const props = propsFor(slug, 'short');
  const pf = path.join(outDir(slug), 'studio-props.json');
  writeJson(pf, props);
  log('opening Remotion Studio (pick "Short" or "Wide"; edits to episode.json need a re-run of this command)');
  spawnSync('npx', ['remotion', 'studio', 'src/index.ts', `--props=${pf}`], {cwd: ROOT, stdio: 'inherit'});
};

/* ------------------------------------------------------------------ all */
const cmdAll = async () => {
  const slug = need();
  if (readEpisode(slug).assets) await cmdImages();
  await cmdVoice();
  await cmdAlign();
  await cmdRender();
};

const cmdVoices = async () => (await import('./lib/gemini')).listVoices(args[0] ?? '');

/** npm run review -- <slug> [--short|--wide]: Claude re-checks an existing script on the web and edits it */
const cmdReview = async () => {
  const slug = args[0];
  if (!slug) throw new Error('usage: npm run review -- <slug>');
  const cr = await import('./lib/claude-review');
  if (!cr.claudeBin()) throw new Error('the claude command was not found; install Claude Code or set config/channel.json → claude.path');
  const gr = await import('./lib/grounded');
  const ep = readEpisode(slug);
  const format = flags.has('--short') ? 'short' : flags.has('--wide') ? 'wide' : ep.formats?.length === 1 ? ep.formats[0] : 'short';
  const topic = fs.existsSync(P(slug, 'topic.md')) ? fs.readFileSync(P(slug, 'topic.md'), 'utf8').split('\n')[0].replace(/^#\s*/, '') : ep.title;
  const r = await cr.review({episode: ep, facts: []} as any, [], gr.loadPack(slug), format, topic);
  if (r.usedEdit) {
    fs.copyFileSync(P(slug, 'episode.json'), P(slug, 'episode.before-claude.json'));
    writeJson(P(slug, 'episode.json'), r.episode);
  }
  fs.appendFileSync(P(slug, 'FACTS.md'), cr.reviewTable(r));
  log(`review added to FACTS.md${r.usedEdit ? '; episode.json edited (old version in episode.before-claude.json). Narration changed: run voice --force, align, render.' : ''}`);
};

const run: Record<string, () => unknown> = {
  viewer: async () => void (await (await import('./lib/viewer')).viewerTest(need())),
  recon: () => cmdRecon(need(), args[1] ?? (() => { throw new Error('usage: npm run recon -- <slug> <asset> [--stills] [--short|--wide]'); })(), {stills: flags.has('--stills'), formats: flags.has('--short') ? ['short'] : flags.has('--wide') ? ['wide'] : undefined}),
  stats: async () => (await import('./lib/stats')).stats(),
  'social-debug': async () => (await import('./lib/social')).debugInstagram(args[0]), social: cmdSocial, showcase: cmdShowcase, 'social-auth': cmdSocialAuth, review: cmdReview, auto: cmdAuto, queue: cmdQueue, next: cmdNext, upload: cmdUpload, publish: cmdPublish, 'youtube-auth': cmdYoutubeAuth, cutdowns: cmdCutdowns, 'import-shorts': cmdImportShorts, describe: cmdDescribe, brief: cmdBrief, import: cmdImport, voices: cmdVoices, new: cmdNew, script: cmdScript, images: cmdImages, voice: cmdVoice, align: cmdAlign, check: () => cmdCheck(), render: cmdRender, thumbnail: cmdThumbnail, stills: cmdStills, studio: cmdStudio, all: cmdAll};
if (!run[cmd]) {
  console.log(fs.readFileSync(new URL(import.meta.url), 'utf8').split('*/')[0]);
  process.exit(1);
}
Promise.resolve()
  .then(run[cmd])
  .then((r) => process.exit(typeof r === 'number' && r ? 1 : 0))
  .catch((e) => {
    warn(e.message ?? e);
    process.exit(1);
  });
