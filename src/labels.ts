// Text fitting for the 9:16 layout: the opening line and the map labels. Pure, checked by scripts/lib/labels.check.ts.
import {clamp, seg} from './anim';

/** where text may stand in a Short: clear of the Shorts buttons, the header above and the handle badge below */
export const SAFE = {x0: 120, x1: 960, y0: 440, y1: 1040};
/** Archivo capitals at the heavy weights we use, in em per character */
const CAP = 0.7;

/* ---------------- the opening line ---------------- */
/** seconds the opening line stays, then how long it takes to go; header and labels wait until it has gone */
export const OPENER = {hold: 2.6, out: 0.2, maxLine: 24};

export const openerProblem = (lines?: string[]) =>
  !lines ? undefined
  : lines.length < 1 || lines.length > 2 || lines.some((l) => !l.trim()) ? 'needs one or two lines of text'
  : lines.some((l) => l.length > OPENER.maxLine) ? `each line must be ${OPENER.maxLine} characters or fewer`
  : undefined;

/** 1 = labels as usual; 0 while the opening line is up */
export const clearOf = (t: number, lines?: string[]) => (lines ? seg(t, OPENER.hold + OPENER.out, OPENER.hold + OPENER.out + 0.3) : 1);

/** one line of the opener: one row, or two when one would make the letters small */
export const openerRows = (line: string, max: number, width = 800) => {
  const words = line.toUpperCase().trim().split(/\s+/);
  const splits = words.map((_, i) => [words.slice(0, i).join(' '), words.slice(i).join(' ')].filter(Boolean));
  const fit = (rows: string[]) => Math.min(max, width / (Math.max(...rows.map((r) => r.length)) * CAP));
  const rows = fit(splits[0]) >= max * 0.7 ? splits[0] : splits.reduce((a, b) => (fit(b) > fit(a) ? b : a));
  return {rows, size: fit(rows)};
};

/* ---------------- map labels ---------------- */
export type Side = 'left' | 'right' | 'above' | 'below';
type Rect = {x: number; y: number; w: number; h: number};
const GAP: Record<Side, number> = {left: 26, right: 26, above: 30, below: 30};
const hits = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

/** the side asked for if the label fits there, else the first side inside the safe zone that covers no pin or label,
 *  in slightly smaller letters if no side is free at full size.
 *  dx, dy: from the pin to the label's top left corner */
export const placeLabels = (pins: {x: number; y: number; name: string; side: Side | 'none'}[], max: number, y1 = SAFE.y1) => {
  const taken: Rect[] = [];
  return pins.map((p, i) => {
    if (p.side === 'none') return null;
    const full = Math.min(max, (SAFE.x1 - SAFE.x0) / (p.name.length * CAP + 0.9));
    const at = (s: Side, size: number): Rect & {size: number} => {
      const w = size * (p.name.length * CAP + 0.9), h = size * 1.56;
      const x = s === 'right' ? p.x + GAP.right : s === 'left' ? p.x - GAP.left - w : clamp(p.x - w / 2, SAFE.x0, SAFE.x1 - w);
      return {x, y: s === 'above' ? p.y - GAP.above - h : s === 'below' ? p.y + GAP.below : p.y - h / 2, w, h, size};
    };
    const ok = (r: Rect) =>
      r.x >= SAFE.x0 && r.x + r.w <= SAFE.x1 && r.y >= SAFE.y0 && r.y + r.h <= y1 && !taken.some((q) => hits(r, q)) && !pins.some((q, j) => j !== i && hits(r, {x: q.x - 16, y: q.y - 16, w: 32, h: 32}));
    const sides = [p.side, 'right', 'left', 'below', 'above'] as Side[];
    const asked = at(p.side, full);
    const r = [1, 0.85, 0.72].flatMap((z) => sides.map((s) => at(s, full * z))).find(ok) ?? {...asked, x: clamp(asked.x, SAFE.x0, SAFE.x1 - asked.w), y: clamp(asked.y, SAFE.y0, y1 - asked.h)};
    taken.push(r);
    return {size: r.size, w: r.w, dx: r.x - p.x, dy: r.y - p.y};
  });
};
