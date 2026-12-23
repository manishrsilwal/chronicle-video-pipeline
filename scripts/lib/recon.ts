// Code-drawn reconstructions of moments with no footage or photo, rendered by the cinematic-skill film
// engine (MIT, github.com/Moh4696/cinematic-skill; install: sh tools/cinematic-setup.sh).
//
// In episode.json a reconstruction is an asset, played by a broll scene in exactly one beat:
//   "assets": {"minefield": {"recon": {"labels": ["24 JULY 1987", "FARSI ISLAND"]}}}
//   beat: {"scene": {"type": "broll", "src": "minefield"}}
// Its scene lives in episodes/<slug>/recon/<key>/scene.py (skill API, plus scripts/recon/chronicle.py).
// `npm run recon -- <slug> <key>` times it to that beat's narration (timings.json) and renders
// video/recon-<key>-<format>.mp4 for each format. On screen it carries config reconTag ("RECONSTRUCTION").
import fs from 'node:fs';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {ROOT, epDir, log, readEpisode, readJson, warn} from './core';
import {beatWindows, scenesOf} from '../../src/timeline';
import type {Format, Timings} from '../../src/types';

const SKILL = path.join(ROOT, '.cache/cinematic-skill/skills/cinematic-film');
const PY = path.join(ROOT, '.cache/cinematic-venv/bin/python');
export const SIZE: Record<Format, string> = {short: '1080x1920', wide: '1920x1080'};
export const reconFile = (key: string, format: Format) => `video/recon-${key}-${format}.mp4`;

/** text passed straight to an on-screen item instead of through T(): it would skip the fact-check */
export const rawText = (scene: string) =>
  [...scene.matchAll(/\b(BigText|Note|Stamp|XMarker|MapPin|Card|Counter|PaperDoc)\(\s*(["'])|\b(label|title|caption|prefix|suffix|sentence)=\s*(["'])(?=[^"']*[A-Za-z0-9])|\blines=\s*\[\s*["']/g)].map((m) => m[0]);

/** the skill's audio/timing.json for one beat: a line per sentence, times relative to the beat's window */
export const reconTiming = (timings: Timings, beat: number) => {
  const win = beatWindows(timings)[beat];
  const words = timings.words.filter((w: any) => w.beat === beat) as any[];
  if (!words.length) throw new Error(`beat ${beat + 1} has no timed words: run npm run align first`);
  const lines: any[][] = [[]];
  for (const w of words) {
    lines.at(-1)!.push(w);
    // a sentence ends on . ! or ?, but not on an initialism like "U.S." or "B."
    if (/[.!?]["”’)]*$/.test(w.w) && !/^(?:[A-Za-z]\.)+["”’)]*$/.test(w.w)) lines.push([]);
  }
  const segments = lines.filter((l) => l.length).map((l, i) => ({
    id: i + 1,
    vo: l.map((w) => w.w).join(' '),
    caption: l.map((w) => w.w).join(' '),
    start: +(l[0].a - win.start).toFixed(3),
    end: +(l.at(-1).b - win.start).toFixed(3),
  }));
  return {total_duration: +(win.end - win.start).toFixed(3), lead_in: 0, tail_out: 0, tempo: 1, segments};
};

const py = (script: string, args: string[], env: Record<string, string> = {}) => {
  const r = spawnSync(PY, [path.join(SKILL, 'scripts', script), ...args], {stdio: 'inherit', env: {...process.env, ...env, PYTHONPATH: path.join(ROOT, 'scripts/recon')}});
  if (r.status !== 0) throw new Error(`${script} failed (exit ${r.status})`);
};

export const cmdRecon = (slug: string, key: string, opts: {stills?: boolean; formats?: Format[]}) => {
  if (!fs.existsSync(PY) || !fs.existsSync(SKILL)) throw new Error('the film engine is not installed: sh tools/cinematic-setup.sh');
  const ep = readEpisode(slug);
  const asset: any = ep.assets?.[key];
  if (!asset?.recon) throw new Error(`episode.json has no asset "${key}" with a "recon" field`);
  const beats = ep.beats.flatMap((b, i) => (scenesOf(b).some(({scene: s}) => s.type === 'broll' && s.src === key) ? [i] : []));
  if (beats.length !== 1) throw new Error(`reconstruction "${key}" must be played by exactly one broll beat (found ${beats.length})`);
  const dir = epDir(slug);
  const proj = path.join(dir, 'recon', key);
  const scene = path.join(proj, 'scene.py');
  if (!fs.existsSync(scene)) {
    fs.mkdirSync(proj, {recursive: true});
    fs.copyFileSync(path.join(ROOT, 'scripts/recon/template.py'), scene);
    throw new Error(`wrote a starter ${path.relative(ROOT, scene)}: lay out the reconstruction there, then run this again`);
  }
  const raw = rawText(fs.readFileSync(scene, 'utf8'));
  if (raw.length) throw new Error(`scene.py puts text on screen without T(): ${raw.join(' | ')}. Wrap it in T("…") and list it in the asset's labels`);
  const tFile = path.join(dir, 'timings.json');
  if (!fs.existsSync(tFile)) throw new Error('no timings.json: run npm run align first (--estimate before voicing)');
  const timings = readJson<Timings>(tFile);
  if ((timings as any).estimated) warn('timings are estimated: run recon again after voice + align so the hits land on the real words');
  fs.mkdirSync(path.join(proj, 'audio'), {recursive: true});
  fs.writeFileSync(path.join(proj, 'audio/timing.json'), JSON.stringify(reconTiming(timings, beats[0]), null, 1));
  fs.writeFileSync(path.join(proj, 'labels.json'), JSON.stringify(asset.recon.labels ?? [], null, 1));
  if (fs.existsSync(path.join(proj, 'map.json'))) py('make_map.py', ['--project', proj]);
  if (fs.existsSync(path.join(proj, 'photos.json'))) py('fetch_commons.py', ['get', '--project', proj]);
  py('prep_assets.py', ['--project', proj]);
  const formats = opts.formats ?? ep.formats ?? ['short', 'wide'];
  for (const format of formats) {
    const env = {RECON_PROJECT: proj, RECON_FORMAT: format};
    if (opts.stills) {
      const t = reconTiming(timings, beats[0]);
      const probes = t.segments.flatMap((s) => [s.start + 0.3, (s.start + s.end) / 2, s.end]).concat(t.total_duration - 0.1).map((x) => x.toFixed(2));
      py('render.py', ['--project', proj, '--size', SIZE[format], '--probe', probes.join(',')], env);
      const probeDir = path.join(proj, 'out/probe');
      const dst = path.join(proj, 'out', `probe-${format}`);
      fs.rmSync(dst, {recursive: true, force: true});
      fs.renameSync(probeDir, dst);
      log(`→ ${path.relative(ROOT, dst)}`);
      continue;
    }
    const out = path.join(dir, reconFile(key, format));
    fs.mkdirSync(path.dirname(out), {recursive: true});
    // shortcut: 3 workers, not the skill's 5, so a Remotion render can follow without memory trouble on 8 GB
    py('render.py', ['--project', proj, '--size', SIZE[format], '--workers', '3', '--out', out], env);
    log(`→ ${path.relative(ROOT, out)}`);
  }
};

/** the files an asset needs on disk: a reconstruction needs one clip per format the episode renders */
export const assetFiles = (key: string, a: {file?: string; recon?: unknown} | undefined, formats: Format[] = ['short', 'wide']) =>
  a?.recon ? formats.map((f) => reconFile(key, f)) : [a?.file ?? key];
