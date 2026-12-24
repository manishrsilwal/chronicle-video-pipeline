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

export const MAX_SHOWS = 2; // times one photo or clip may appear before viewers notice it

/** pictures viewers will recognise as repeats: shown more than MAX_SHOWS times, or the same second of a clip twice */
export const repeats = (ep: Episode, timings: Timings) => {
  const wins = beatWindows(timings);
  const seen = new Map<string, {id: string; from: number; to: number; clip: boolean}[]>();
  ep.beats.forEach((b, i) => {
    const w0 = wins[i].start, dur = wins[i].end - w0;
    const at = makeAt(timings.words.filter((w) => w.beat === i).map((w) => ({...w, a: w.a - w0, b: w.b - w0})));
    for (const {scene: s, start, end} of shotWindows(b, at, dur)) {
      if ((s.type !== 'photo' && s.type !== 'broll') || ep.assets?.[s.src]?.recon || end <= start) continue;
      const from = s.type === 'broll' ? s.start ?? 0 : 0;
      seen.set(s.src, [...(seen.get(s.src) ?? []), {id: b.id, from, to: from + end - start, clip: s.type === 'broll'}]);
    }
  });
  return [...seen].flatMap(([src, u]) => {
    const again = u.filter((x, i) => x.clip && u.slice(0, i).some((y) => Math.min(x.to, y.to) - Math.max(x.from, y.from) > 0.5));
    return u.length > MAX_SHOWS || again.length ? [{src, shows: u.length, beats: u.map((x) => x.id), sameMoment: again.map((x) => x.id)}] : [];
  });
};
