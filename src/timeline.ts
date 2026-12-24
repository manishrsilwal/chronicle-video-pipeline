import type {At, Beat, Scene, ShotScene, Timings} from './types';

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
