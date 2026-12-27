// Code-drawn reconstructions of moments with no footage or photo, rendered by the cinematic-skill film
// engine (MIT, github.com/Moh4696/cinematic-skill; install: sh tools/cinematic-setup.sh).
//
// In episode.json a reconstruction is an asset, played by a broll scene in exactly one beat:
//   "assets": {"minefield": {"recon": {"labels": ["24 JULY 1987", "FARSI ISLAND"]}}}
//   beat: {"scene": {"type": "broll", "src": "minefield"}}
// Its scene lives in episodes/<slug>/recon/<key>/scene.py (skill API, plus scripts/recon/chronicle.py).
// `npm run recon -- <slug> <key>` times it to that beat's narration (timings.json) and renders
// video/recon-<key>-<format>.mp4 for each format. A wide clip can be a 3D scene instead: recon/<key>/scene.js, built on
// scripts/recon3d/stage.js and rendered by the Lemo-Opuscar library; it wins over scene.py.
// A journey needs only recon/<key>/route.json (tools/route-map).
// On screen it carries config reconTag ("RECONSTRUCTION").
import fs from 'node:fs';
import os from 'node:os';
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

/** a 3D scene: the page, the stage, the episode's shared recon/*.js and the scene itself go to one folder, which the library films */
const render3d = (dir: string, key: string, labels: string[], timings: Timings, beat: number, stills: boolean, format: Format) => {
  const lib = process.env.LEMO_OPUSCAR_HOME ?? path.join(os.homedir(), 'lemo-opuscar');
  if (!fs.existsSync(path.join(lib, 'node_modules/three'))) throw new Error(`3D scenes need the Lemo-Opuscar library in ${lib} (github.com/lemomo-ai/lemo-opuscar)`);
  const film = path.join(ROOT, '.cache/recon3d', path.basename(dir), key), win = beatWindows(timings)[beat];
  fs.rmSync(film, {recursive: true, force: true});
  // a route.json instead of a scene.js is a journey on the globe: the same filming, with the page from tools/route-map
  const route = path.join(dir, 'recon', key, 'route.json'), isRoute = fs.existsSync(route);
  fs.cpSync(path.join(ROOT, isRoute ? 'tools/route-map' : 'scripts/recon3d'), film, {recursive: true});
  if (isRoute) {
    const lib = path.join(ROOT, '.cache/maplibre/node_modules/maplibre-gl/dist');
    if (!fs.existsSync(lib)) throw new Error('route maps need MapLibre: npm i --prefix .cache/maplibre maplibre-gl@6.23.1');
    fs.cpSync(lib, path.join(film, 'maplibre'), {recursive: true});
    fs.copyFileSync(route, path.join(film, 'route.json'));
    const land = spawnSync('node', ['tools/route-map/land.mjs', path.join(film, 'land.json'), readJson<any>(route).land ?? '50m', ...(readJson<any>(route).box ? [readJson<any>(route).box.join(',')] : [])], {cwd: ROOT, stdio: 'inherit'});
    if (land.status !== 0) throw new Error('could not build the coastline');
  }
  fs.copyFileSync(path.join(ROOT, 'public/brand/fonts/Archivo.ttf'), path.join(film, 'Archivo.ttf'));
  for (const f of fs.readdirSync(path.join(dir, 'recon'))) if (f.endsWith('.js')) fs.copyFileSync(path.join(dir, 'recon', f), path.join(film, f));
  // textures and models shared by the episode's scenes
  if (fs.existsSync(path.join(dir, 'recon/lib'))) fs.cpSync(path.join(dir, 'recon/lib'), path.join(film, 'lib'), {recursive: true});
  for (const f of fs.readdirSync(path.join(dir, 'recon', key))) if (/\.(js|jpg|png)$|^data\.json$/.test(f)) fs.copyFileSync(path.join(dir, 'recon', key, f), path.join(film, f));
  const words = timings.words.filter((w) => w.beat === beat).map((w) => ({w: w.w, a: w.a - win.start, b: w.b - win.start}));
  fs.writeFileSync(path.join(film, 'words.json'), JSON.stringify({dur: win.end - win.start, words}));
  fs.writeFileSync(path.join(film, 'labels.json'), JSON.stringify(labels));
  const probes = Array.from({length: 8}, (_, i) => (((i + 0.5) / 8) * (win.end - win.start)).toFixed(2));
  const at = process.env.PROBE?.split(',') ?? probes, probeDir = path.join(dir, 'recon', key, `out/probe-${format}`), out = path.join(dir, reconFile(key, format));
  if (stills) fs.rmSync(probeDir, {recursive: true, force: true});
  const r = spawnSync('node', stills ? ['core/render/still.mjs', film, ...at, '--out', probeDir, '--size', SIZE[format]] : ['core/render/video.mjs', film, '--fps', '30', '--workers', '3', '--out', out, '--size', SIZE[format]], {cwd: lib, stdio: 'inherit'});
  if (r.status !== 0) throw new Error(`3D scene "${key}" failed (exit ${r.status})`);
  log(`→ ${path.relative(ROOT, stills ? probeDir : out)}`);
};

export const cmdRecon = (slug: string, key: string, opts: {stills?: boolean; formats?: Format[]}) => {
  const ep = readEpisode(slug);
  const asset: any = ep.assets?.[key];
  if (!asset?.recon) throw new Error(`episode.json has no asset "${key}" with a "recon" field`);
  const beats = ep.beats.flatMap((b, i) => (scenesOf(b).some(({scene: s}) => s.type === 'broll' && s.src === key) ? [i] : []));
  if (beats.length !== 1) throw new Error(`reconstruction "${key}" must be played by exactly one broll beat (found ${beats.length})`);
  const dir = epDir(slug);
  const proj = path.join(dir, 'recon', key);
  let formats = opts.formats ?? ep.formats ?? ['short', 'wide'];
  const tFile = path.join(dir, 'timings.json');
  if (!fs.existsSync(tFile)) throw new Error('no timings.json: run npm run align first (--estimate before voicing)');
  const timings = readJson<Timings>(tFile);
  // 3D: scene.js films both formats (its st.short branch frames the 9:16 one; a scene.py beside it keeps the Short); a route map is wide only
  const has = (f: string) => fs.existsSync(path.join(proj, f)), in3d = (f: Format) => (f === 'wide' ? has('scene.js') || has('route.json') : has('scene.js') && !has('scene.py'));
  for (const f of formats.filter(in3d)) render3d(dir, key, asset.recon.labels ?? [], timings, beats[0], !!opts.stills, f);
  formats = formats.filter((f) => !in3d(f));
  if (!formats.length) return;
  if (!fs.existsSync(PY) || !fs.existsSync(SKILL)) throw new Error('the film engine is not installed: sh tools/cinematic-setup.sh');
  const scene = path.join(proj, 'scene.py');
  if (!fs.existsSync(scene)) {
    fs.mkdirSync(proj, {recursive: true});
    fs.copyFileSync(path.join(ROOT, 'scripts/recon/template.py'), scene);
    throw new Error(`wrote a starter ${path.relative(ROOT, scene)}: lay out the reconstruction there, then run this again`);
  }
  const raw = rawText(fs.readFileSync(scene, 'utf8'));
  if (raw.length) throw new Error(`scene.py puts text on screen without T(): ${raw.join(' | ')}. Wrap it in T("…") and list it in the asset's labels`);
  if ((timings as any).estimated) warn('timings are estimated: run recon again after voice + align so the hits land on the real words');
  fs.mkdirSync(path.join(proj, 'audio'), {recursive: true});
  fs.writeFileSync(path.join(proj, 'audio/timing.json'), JSON.stringify(reconTiming(timings, beats[0]), null, 1));
  fs.writeFileSync(path.join(proj, 'labels.json'), JSON.stringify(asset.recon.labels ?? [], null, 1));
  if (fs.existsSync(path.join(proj, 'map.json'))) py('make_map.py', ['--project', proj]);
  if (fs.existsSync(path.join(proj, 'photos.json'))) py('fetch_commons.py', ['get', '--project', proj]);
  py('prep_assets.py', ['--project', proj]);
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
