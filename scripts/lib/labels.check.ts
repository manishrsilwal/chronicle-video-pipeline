// self-check for the 9:16 text fitting and the opening line's place in the cut guard: npx tsx scripts/lib/labels.check.ts
import assert from 'node:assert';
import {OPENER, SAFE, clearOf, openerProblem, openerRows, placeLabels} from '../../src/labels';
import {cutsOf} from './grounded';

// the opening line: short lines stay on one row, long ones break where the letters stay largest
assert.deepEqual(openerRows('Five clocks.', 132).rows, ['FIVE CLOCKS.']);
assert.deepEqual(openerRows('Nobody heard the alarm', 84).rows, ['NOBODY HEARD', 'THE ALARM']);
for (const l of ['A', 'W'.repeat(24), 'NOBODY HEARD THE ALARM', 'ONE TWO THREE FOUR FIVE.']) {
  const {rows, size} = openerRows(l, 132);
  assert.ok(rows.every((r) => r.length * 0.7 * size <= 800.01), l);
}
assert.equal(openerProblem(undefined), undefined);
assert.equal(openerProblem(['Five clocks.', 'None agreed.']), undefined);
assert.match(openerProblem(['x'.repeat(OPENER.maxLine + 1)])!, /characters/);
assert.ok(openerProblem([]) && openerProblem(['']) && openerProblem(['a', 'b', 'c']));
// labels wait for it; without one nothing waits
assert.equal(clearOf(0), 1);
assert.equal(clearOf(OPENER.hold + OPENER.out, ['a']), 0);
assert.equal(clearOf(4, ['a']), 1);

// map labels: inside the safe zone, off each other, on the side asked for when it fits
const pins = [
  {x: 800, y: 700, name: 'STRAIT OF GIBRALTAR', side: 'right' as const},
  {x: 540, y: 720, name: 'A QUITE LONG PLACE NAME', side: 'right' as const},
  {x: 300, y: 600, name: 'CEUTA', side: 'right' as const},
];
const boxes = placeLabels(pins, 44).map((l, i) => ({x: pins[i].x + l!.dx, y: pins[i].y + l!.dy, w: l!.w, h: l!.size * 1.56}));
for (const b of boxes) assert.ok(b.x >= SAFE.x0 && b.x + b.w <= SAFE.x1 && b.y >= SAFE.y0 && b.y + b.h <= SAFE.y1, JSON.stringify(b));
boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'labels overlap')));
assert.equal(placeLabels([pins[2]], 44)[0]!.dx, 26);
assert.equal(placeLabels([{...pins[2], side: 'none'}], 44)[0], null);

// the cut-only revision may shorten or drop the opening line, never reword it
const ep = (opener?: string[]): any => ({title: 'T', beats: [], opener});
assert.deepEqual(cutsOf(ep(['Five clocks.', 'None agreed.']), ep(['Five clocks.'])), ['opener: line "None agreed." (removed)']);
assert.ok(Array.isArray(cutsOf(ep(['Five clocks.']), ep())));
assert.match(cutsOf(ep(['Five clocks.']), ep(['Six clocks.'])) as string, /not a cut/);
console.log('labels ok');
