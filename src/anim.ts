import {createContext, useContext} from 'react';
import {staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import type {At, Episode, Word} from './types';
import type {Layout} from './theme';

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a || 1e-6));
export const mix = (a: number, b: number, k: number) => a + (b - a) * k;
export const eo = (k: number) => 1 - (1 - k) ** 3;
export const io = (k: number) => k * k * (3 - 2 * k);
/** 0 -> 1 ease-out starting at a, lasting d seconds */
export const on = (t: number, a: number, d = 0.35) => eo(seg(t, a, a + d));

export const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');

export type BeatInfo = {
  index: number;
  /** seconds since the beat started */
  t: number;
  dur: number;
  /** this beat's words, times relative to beat start */
  words: Word[];
  /** time of a spoken word: "tokyo", "tokyo#2", or a number of seconds; falls back to `fallback` */
  at: (q: At | undefined, fallback: number) => number;
  layout: Layout;
  episode: Episode;
  /** 0 while a Short's opening line is up, then 1: labels wait for it */
  clear: number;
  /** seconds into the beat when this picture (a shot) came on */
  offset?: number;
};

/** where a run of spoken words starts in this beat, or -1 */
export const runAt = (words: {w: string}[], text: string) => {
  const q = text.split(/\s+/).map(norm).filter(Boolean), w = words.map((x) => norm(x.w));
  return w.findIndex((_, i) => q.length > 0 && q.every((x, k) => w[i + k] === x));
};

export const BeatCtx = createContext<BeatInfo | null>(null);

export const useBeat = (): BeatInfo => {
  const b = useContext(BeatCtx);
  if (!b) throw new Error('useBeat outside a beat');
  return b;
};

export const makeAt = (words: Word[]) => (q: At | undefined, fallback: number) => {
  if (q === undefined || q === null) return fallback;
  if (typeof q === 'number') return q;
  const [w, n] = q.split('#');
  const k = norm(w);
  const hits = words.filter((x) => norm(x.w).startsWith(k));
  const hit = hits[(Number(n) || 1) - 1];
  return hit ? hit.a : fallback;
};

export const useSeconds = () => {
  const f = useCurrentFrame();
  const {fps} = useVideoConfig();
  return f / fps;
};

/** episode media lives in public/ep (synced from episodes/<slug> by the CLI) */
export const epFile = (episode: Episode, key: string) => {
  const a = episode.assets?.[key];
  const file = a?.file ?? key;
  if (/^(https?:|brand\/)/.test(file)) return file.startsWith('brand/') ? staticFile(file) : file;
  return staticFile('ep/' + file.replace(/^\.?\//, ''));
};
