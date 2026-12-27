import fs from 'node:fs';
import path from 'node:path';
// The first minute decides who stays: is there something new to look at often enough?
import {LEAD, beatWindows, shotWindows} from '../../src/timeline';
import {makeAt, runAt} from '../../src/anim';
import type {Episode, Timings} from '../../src/types';

export const HOLD = 7; // seconds one view may last with nothing new in it; the script rule is 6

/** stretches of the opening with nothing new: a cut, focus text, a pin, bar or date landing, words read off a page.
 *  A reconstruction counts once: its own motion on one map is still one picture. */
export const slowSpots = (ep: Episode, timings: Timings, until = 60, hold = HOLD) => {
  const wins = beatWindows(timings);
  const ev: {t: number; id: string}[] = [];
  ep.beats.forEach((b, i) => {
    const w0 = wins[i].start, dur = wins[i].end - w0;
    const words = timings.words.filter((w) => w.beat === i).map((w) => ({...w, a: w.a - w0, b: w.b - w0}));
    const at = makeAt(words);
    const add = (t: number) => ev.push({t: w0 + t, id: b.id});
    if (b.stamp) add(at(b.stamp.at, dur * 0.55));
    for (const {scene: s, start, end} of shotWindows(b, at, dur)) {
      if (end <= start) continue;
      add(start);
      const x = s as any;
      const cues: (string | number | undefined)[] = [x.big?.at, x.tag?.at, x.at, ...[x.points, x.route, x.lines, x.items].flatMap((l) => (l ?? []).map((q: any) => q.at))];
      // a number in a shot is counted from the shot's start, a word from the beat's
      for (const c of cues) if (c !== undefined) { const t = typeof c === 'number' ? start + c : at(c, start); if (t < end) add(t); }
      for (const h of x.heard ?? []) add(start + h.from);
      const quote = s.type === 'doc' && ep.assets?.[s.src]?.page?.quote;
      const j = quote ? runAt(words, quote) : -1;
      if (j >= 0) words.slice(j, j + (quote as string).split(/\s+/).length).forEach((w, k) => k % 4 === 0 && add(w.a));
    }
  });
  const last = Math.min(until, timings.dur);
  const ts = [...ev.filter((e) => e.t < last).sort((a, b) => a.t - b.t), {t: last, id: ''}];
  return ts.slice(1).flatMap((e, i) => (e.t - ts[i].t > hold + LEAD ? [{from: ts[i].t, to: e.t, beat: ts[i].id}] : []));
};

export const MAX_SHOWS = 1; // each photo or clip once (a hold across back-to-back beats and the closing return to the opening picture don't count)

/** pictures viewers will recognise as repeats: shown more than MAX_SHOWS times, or the same second of a clip twice */
export const repeats = (ep: Episode, timings: Timings) => {
  const wins = beatWindows(timings);
  const seen = new Map<string, {id: string; i: number; from: number; to: number; clip: boolean}[]>();
  ep.beats.forEach((b, i) => {
    const w0 = wins[i].start, dur = wins[i].end - w0;
    const at = makeAt(timings.words.filter((w) => w.beat === i).map((w) => ({...w, a: w.a - w0, b: w.b - w0})));
    for (const {scene: s, start, end} of shotWindows(b, at, dur)) {
      if ((s.type !== 'photo' && s.type !== 'broll' && !((s.type === 'versus' || s.type === 'count' || s.type === 'timeline') && s.src)) || !('src' in s) || !s.src || ep.assets?.[s.src]?.recon || end <= start) continue;
      const from = s.type === 'broll' ? s.start ?? 0 : 0;
      seen.set(s.src, [...(seen.get(s.src) ?? []), {id: b.id, i, from, to: from + end - start, clip: s.type === 'broll'}]);
    }
  });
  return [...seen].flatMap(([src, u]) => {
    const again = u.filter((x, i) => x.clip && u.slice(0, i).some((y) => Math.min(x.to, y.to) - Math.max(x.from, y.from) > 0.5));
    const last = ep.beats.length - 1;
    // a new showing starts when the picture comes back after other beats; the last beat may return to the opening picture
    const shows = u.filter((x, k) => (k === 0 || x.i - u[k - 1].i > 1) && !(k > 0 && x.i === last && u[0].i === 0)).length;
    return shows > MAX_SHOWS || again.length ? [{src, shows: u.length, beats: u.map((x) => x.id), sameMoment: again.map((x) => x.id)}] : [];
  });
};

export const READ = 1.5; // seconds a name plate or focus text needs on screen to be read
/** name plates and focus text that appear on their word but are cut away too soon to read (they look out of step with the voice) */
export const flashes = (ep: Episode, timings: Timings, min = READ) => {
  const wins = beatWindows(timings), out: {beat: string; text: string; secs: number}[] = [];
  ep.beats.forEach((b, i) => {
    const w0 = wins[i].start, dur = wins[i].end - w0;
    const words = timings.words.filter((w) => w.beat === i).map((w) => ({...w, a: w.a - w0, b: w.b - w0}));
    for (const {scene: s, start, end} of shotWindows(b, makeAt(words), dur)) {
      const own = makeAt(words.map((w) => ({...w, a: w.a - start, b: w.b - start})));
      for (const [label, x, fallback] of [['tag', (s as any).tag, 0.2], ['big', (s as any).big, (end - start) * 0.35]] as const) {
        if (!x) continue;
        // a word cue shows LEAD early, as the renderer does (src/scenes/cards.tsx cue)
        const secs = end - start - Math.max(own(x.at, fallback) - (typeof x.at === 'string' ? LEAD : 0), 0);
        if (secs < min) out.push({beat: b.id, text: label === 'tag' ? x.name : x.text, secs});
      }
    }
  });
  return out;
};

// "Like presentation slides" (user, 25 Dec 2026): stills under stacked text. These are the measurable parts of that.
export const TEXT_PER_MIN = 2; // big texts + text cards a minute in a long video (Hindenburg: 1.9)
export const MOVING_SHARE = 0.4; // share of a long video's screen time that moves: footage, 3D, maps (Hindenburg: see check)
const NUM = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];
const words = (n: number): string => n < 20 ? NUM[n] : n < 100 ? TENS[Math.floor(n / 10)] + (n % 10 ? '-' + NUM[n % 10] : '') : n < 1000 ? NUM[Math.floor(n / 100)] + ' hundred' + (n % 100 ? ' and ' + words(n % 100) : '') : n % 1000 === 0 && n < 1e6 ? words(n / 1000) + ' thousand' : String(n);
/** is this number said in the text, as digits or words ("6", "six", "25,000", "twenty-five thousand")? */
export const spoken = (n: number, say: string) => {
  const s = say.toLowerCase().replace(/,(?=\d{3})/g, '');
  return new RegExp(`\\b${n}\\b`).test(s) || (Number.isInteger(n) && n >= 0 && new RegExp(`\\b${words(n)}\\b`).test(s.replace(/\s+/g, ' ')));
};
console.assert(spoken(6, 'He ate six cakes') && spoken(25000, 'twenty-five thousand pounds') && spoken(25000, '25,000') && spoken(116, 'one hundred and sixteen sailors') && spoken(290, 'all two hundred and ninety people') && !spoken(6, 'Two missed.'), 'spoken() self-check');

export const slides = (ep: Episode, timings: Timings, wide: boolean) => {
  const wins = beatWindows(timings), errors: string[] = [];
  let text = 0, moving = 0, total = 0;
  ep.beats.forEach((b, i) => {
    const w0 = wins[i].start, dur = wins[i].end - w0;
    const at = makeAt(timings.words.filter((w) => w.beat === i).map((w) => ({...w, a: w.a - w0, b: w.b - w0})));
    for (const {scene: s, start, end} of shotWindows(b, at, dur)) {
      const x = s as any, secs = end - start;
      if (x.big && x.tag) errors.push(`beat "${b.id}": a name plate and a big text on screen together ("${x.tag.name}" + "${x.big.text}"): one text at a time; give each its own shot or drop one`);
      if (s.type === 'count' && typeof x.value === 'number' && !spoken(x.value, b.say)) errors.push(`beat "${b.id}": the number card shows ${x.value} but the narration never says it: show only numbers the voice says`);
      text += (x.big ? 1 : 0) + (['count', 'versus', 'quote', 'timeline'].includes(s.type) ? 1 : 0);
      if (s.type !== 'title') total += secs;
      if (s.type === 'broll' || s.type === 'map' || (x.src && ep.assets?.[x.src]?.recon)) moving += secs;
    }
  });
  const min = total / 60;
  if (wide && min > 3) {
    if (text / min > TEXT_PER_MIN) errors.push(`${(text / min).toFixed(1)} texts a minute (big texts + number, versus, quote and timeline cards; at most ${TEXT_PER_MIN}): it reads like slides; keep only the texts that land a spoken fact, and show the rest in pictures, 3D or footage`);
    if (moving / total < MOVING_SHARE) errors.push(`only ${Math.floor((moving / total) * 100)}% of the video moves (footage, 3D, maps; at least ${MOVING_SHARE * 100}%): build 3D scenes for the places, people and actions the voice describes`);
  }
  return errors;
};

/** the user's standing request (24 Dec 2026): photo depth on 2–3 strong photos and the globe route map in every long video */
export const toolsUsed = (ep: Episode, root: string, slug: string) => {
  const used = new Set(ep.beats.flatMap((b) => [b.scene, ...(b.shots ?? []).map((s) => s.scene)]).map((s: any) => s.src).filter(Boolean));
  const assets = Object.entries(ep.assets ?? {}).filter(([k]) => used.has(k));
  const depth = assets.filter(([, a]: any) => /(^|\/)depth[-_]|photo-depth/.test(a.file ?? '')).length;
  const map = assets.some(([k]) => fs.existsSync(path.join(root, 'episodes', slug, 'recon', k, 'route.json')));
  return {depth, map};
};
