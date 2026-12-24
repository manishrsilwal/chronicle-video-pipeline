// The viewer test: first-time viewers (headless Claude, no project knowledge) see a finished Short and say whether they'd go to the full video.
// They only react; the YouTube searches are run here, so the ranks are real. Written to out/VIEWER.md. It never blocks a run: it is an opinion, not a fact-check.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import type {Timings} from '../../src/types';
import {channel, epDir, log, outDir, readEpisode, readJson, readPrompt, warn} from './core';
import {claudeCfg, runClaude} from './claude-run';
import {jsonFrom} from './gemini';

export const WANT = 7; // "I'd tap a link if it was right there"
type View = {lastFrame: string | null; held: string; leaveAt: number | null; leaveWhy: string; question: string; want: number; wantWhy: string; next: string; searches: string[]; remember: {channel: string; title: string; where: string}; confusing: string[]; changes: {second: number; change: string}[]};
export type Hit = {title: string; channel: string; views: string};

export const median = (n: number[]) => {
  const s = [...n].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** the videos on a YouTube results page, in order */
export const hitsFrom = (html: string): Hit[] => {
  const raw = html.match(/var ytInitialData = (\{.*?\});<\/script>/s)?.[1];
  if (!raw) throw new Error('YouTube sent no results page');
  const out: Hit[] = [], text = (x: any): string => x?.simpleText ?? x?.runs?.map((r: any) => r.text).join('') ?? '';
  const walk = (o: any): void => {
    if (!o || typeof o !== 'object') return;
    if (o.videoRenderer) out.push({title: text(o.videoRenderer.title), channel: text(o.videoRenderer.ownerText), views: text(o.videoRenderer.shortViewCountText)});
    else if (o.channelRenderer) out.push({title: 'channel page', channel: text(o.channelRenderer.title), views: ''});
    else Object.values(o).forEach(walk);
  };
  walk(JSON.parse(raw));
  return out;
};
const search = async (q: string) => {
  const r = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, {headers: {'user-agent': 'Mozilla/5.0', 'accept-language': 'en'}, signal: AbortSignal.timeout(20000)});
  return hitsFrom(await r.text());
};

const look = async (prompt: string, dir: string) => {
  const v = jsonFrom<View>(await runClaude(prompt, {tools: [`Read(/${dir}/**)`], model: claudeCfg().models?.viewer ?? 'sonnet', maxTurns: 12, timeoutMin: 6, what: 'Viewer test'}));
  if (!v?.lastFrame) throw new Error('a viewer could not open the frames'); // a reaction to the words alone is not a test of the Short
  if (typeof v?.want !== 'number' || v.want < 0 || v.want > 10) throw new Error('a viewer gave no score');
  return v;
};

export const viewerTest = async (slug: string, viewers = 3) => {
  const ep = readEpisode(slug), age = (f: string) => fs.statSync(f).mtimeMs;
  // the newest one: a draft is good enough to react to
  const video = ['', '-draft'].map((x) => path.join(outDir(slug), `${slug}-short${x}.mp4`)).filter((f) => fs.existsSync(f)).sort((a, b) => age(b) - age(a))[0];
  if (!video) throw new Error('no Short to show: run npm run render -- <slug> --draft first');
  // a neutral folder: its name gives nothing away
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'short-')));
  try {
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf', 'fps=1/2:round=down,scale=400:-2,tile=5x2:padding=4', path.join(dir, 'part%d.png')], {stdio: ['ignore', 'pipe', 'inherit']}); // needs a full ffmpeg, like the storyboard
    const words = readJson<Timings>(path.join(epDir(slug), 'timings.json')).words;
    const spoken = ep.beats.map((b, i) => `${words.find((w) => w.beat === i)?.a.toFixed(0) ?? '?'}s  ${b.say}`).join('\n');
    const prompt = readPrompt('viewer-test.md').replace('{{FRAMES}}', () => fs.readdirSync(dir).sort().map((f) => `- ${path.join(dir, f)}`).join('\n')).replace('{{SPOKEN}}', () => spoken);
    const done = await Promise.allSettled(Array.from({length: viewers}, () => look(prompt, dir)));
    for (const d of done) if (d.status === 'rejected') warn(`a viewer failed: ${d.reason?.message ?? d.reason}`);
    const seen = done.flatMap((d) => (d.status === 'fulfilled' ? [d.value] : []));
    if (!seen.length) throw new Error('no viewer answered');

    const full = ep.longForm?.title, queries = [...new Set([...seen.map((v) => v.searches?.[0]), full, channel.name].filter(Boolean) as string[])];
    const rows: string[] = [];
    for (const q of queries) {
      try {
        const h = await search(q), ours = h.findIndex((x) => x.channel.toLowerCase() === channel.name.toLowerCase());
        rows.push(`| ${q} | ${ours < 0 ? 'not found' : `no. ${ours + 1}`} | ${h.slice(0, 3).map((x) => `${x.title} (${[x.channel, x.views].filter(Boolean).join(', ')})`).join('; ').replaceAll('|', '/')} |`);
      } catch (e) {
        rows.push(`| ${q} | search failed: ${(e as Error).message} | |`);
      }
    }
    const want = median(seen.map((v) => v.want));
    fs.writeFileSync(path.join(outDir(slug), 'VIEWER.md'), [
      `# Viewer test: ${ep.title}`, '',
      `**Want the full video: ${want}/10** (${seen.map((v) => v.want).join(', ')}; aim for ${WANT}) · next: ${seen.map((v) => v.next).join(', ')}`, '',
      'AI viewers who saw a frame every 2 seconds and read the words; they could not hear the music. An opinion to weigh, not a measurement.', '',
      ...seen.flatMap((v, i) => [`## Viewer ${i + 1}: ${v.want}/10`, `- Held by: ${v.held}`, `- Would leave: ${v.leaveAt == null ? 'stays to the end' : `${v.leaveAt} s, ${v.leaveWhy}`}`, `- Question left: ${v.question || 'none'}`, `- Why not higher: ${v.wantWhy}`, `- Remembers: ${v.remember?.channel} / ${v.remember?.title} / ${v.remember?.where}`, ...(v.confusing ?? []).map((c) => `- Confusing: ${c}`), ...(v.changes ?? []).map((c) => `- Change at ${c.second} s: ${c.change}`), '']),
      '## What a search finds', '', `| Search | ${channel.name} | First results |`, '|---|---|---|', ...rows, '',
    ].join('\n'));
    (want >= WANT ? log : warn)(`viewer test: ${want}/10 want the full video (aim for ${WANT}) → out/VIEWER.md`);
    return want;
  } finally {
    fs.rmSync(dir, {recursive: true, force: true});
  }
};
