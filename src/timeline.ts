import type {At, Beat, NameTag, Scene, ShotScene, Timings} from './types';

export const LEAD = 0.15; // cut this many seconds before a beat's first word

/** start/end of every beat on the picture timeline, in seconds */
export const beatWindows = (timings: Timings) =>
  timings.beats.map((b, i) => {
    const start = i === 0 ? 0 : Math.max(0, b.start - LEAD);
    const end = i === timings.beats.length - 1 ? timings.dur + 0.4 : Math.max(start + 0.2, timings.beats[i + 1].start - LEAD);
    return {start, end};
  });

/** the first frame of every beat, then the video's length */
export const beatFrames = (timings: Timings, fps: number, total: number) => [...beatWindows(timings).map((w) => Math.round(w.start * fps)), total];

/** every picture in a beat: its scene, then its shots. The key names one of them ("open", "open#1") */
export const scenesOf = (b: Beat): {key: string; scene: Scene}[] => [{key: b.id, scene: b.scene}, ...(b.shots ?? []).map((s, i) => ({key: `${b.id}#${i + 1}`, scene: s.scene as Scene}))];

/** when each picture of a beat is on screen, in seconds from the beat's start; a shot cuts in just before its word */
export const shotWindows = (b: {scene: Scene; shots?: {at: At; scene: ShotScene}[]}, at: (q: At | undefined, fallback: number) => number, dur: number) => {
  const shots = b.shots ?? [];
  const starts = [0];
  shots.forEach((s, i) => starts.push(Math.min(dur, Math.max(starts[i], at(s.at, starts[i]) - (typeof s.at === 'number' ? 0 : LEAD)))));
  return [b.scene, ...shots.map((s) => s.scene as Scene)].map((scene, i) => ({scene, start: starts[i], end: starts[i + 1] ?? dur}));
};

/** how black the picture is at t around the silent chapter cards: it fades out as a chapter ends, up on the card, out again, and up on the next picture */
export const chapterDark = (cards: {start: number; end: number}[], t: number) => {
  const up = (a: number, d: number) => { const x = Math.min(1, Math.max(0, (t - a) / d)); return x * x * (3 - 2 * x); };
  return Math.max(0, ...cards.map(({start: s, end: e}) => (t < (s + e) / 2 ? up(s - 0.9, 0.8) * (1 - up(s + 0.25, 0.6)) : up(e - 0.8, 0.6) * (1 - up(e + 0.05, 0.8)))));
};

const bare = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
/** Shorts (`quiet`: until then the plain caption must not repeat the name over the next picture): while a tagged person's name is spoken, the caption becomes their name card (at least 1.6 s; the next caption waits up to 0.4 s; never past the cut to the next picture). No card if the name isn't spoken */
export const nameCards = (beats: Beat[], timings: Timings) =>
  beats.flatMap((b, i) => scenesOf(b).flatMap(({scene}, s) => {
    const tag = (scene as {tag?: NameTag}).tag, name = tag?.name.split(' ').map(bare) ?? [], ws = timings.words.map((w, k) => ({...w, k})).filter((w) => w.beat === i);
    const j = name.length ? ws.findIndex((_, q) => name.every((n, m) => bare(ws[q + m]?.w ?? '') === n)) : -1;
    if (!tag || j < 0) return [];
    const last = ws[j + name.length - 1], a = ws[j].a, g = timings.captions.find((c) => c.words.includes(last.k)), next = timings.captions.find((c) => c.words[0] > last.k);
    // the card goes with its own picture, or it would name whoever comes next
    const cut = b.shots?.[s]?.at, gone = typeof cut === 'string' ? ws.slice(j).find((w) => bare(w.w) === bare(cut))?.a : undefined;
    return [{tag, a, spoken: last.a, b: Math.min(Math.max(g?.b ?? last.b, a + 1.6), next ? next.a + 0.4 : Infinity, (gone ?? Infinity) - LEAD - 0.04), quiet: g?.b ?? 0}];
  }));
