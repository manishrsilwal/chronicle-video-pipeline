import type {Timings} from './types';

export const LEAD = 0.15; // cut this many seconds before a beat's first word

/** start/end of every beat on the picture timeline, in seconds */
export const beatWindows = (timings: Timings) =>
  timings.beats.map((b, i) => {
    const start = i === 0 ? 0 : Math.max(0, b.start - LEAD);
    const end = i === timings.beats.length - 1 ? timings.dur + 0.4 : Math.max(start + 0.2, timings.beats[i + 1].start - LEAD);
    return {start, end};
  });
