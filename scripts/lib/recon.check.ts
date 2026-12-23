// npx tsx scripts/lib/recon.check.ts — timing conversion and the "text must go through T()" lint
import assert from 'node:assert/strict';
import {rawText, reconTiming} from './recon';

const w = (w: string, beat: number, a: number, b: number) => ({w, beat, a, b});
const timings: any = {dur: 10, beats: [{start: 0.5, end: 3}, {start: 4, end: 9}], words: [
  w('Before.', 0, 0.5, 3), w('The', 1, 4, 4.3), w('tanker', 1, 4.4, 4.9), w('sailed.', 1, 5, 5.6), w('It', 1, 6.2, 6.4), w('hit', 1, 6.5, 6.8), w('a', 1, 6.9, 7), w('mine.', 1, 7.1, 9)]};
const t = reconTiming(timings, 1);
assert.equal(t.total_duration, 6.55); // window: first word − 0.15 lead … end of video + 0.4
assert.deepEqual(t.segments.map((s) => [s.vo, s.start, s.end]), [['The tanker sailed.', 0.15, 1.75], ['It hit a mine.', 2.35, 5.15]]);

const t2 = reconTiming({dur: 5, beats: [{start: 0, end: 4}], words: [w('Two', 0, 0, 0.2), w('U.S.', 0, 0.3, 0.6), w('helicopters', 0, 0.7, 1.2), w('fired.', 0, 1.3, 1.6), w('Samuel', 0, 2, 2.2), w('B.', 0, 2.3, 2.4), w('Roberts', 0, 2.5, 2.8), w('hit.', 0, 2.9, 3.2)]} as any, 0);
assert.deepEqual(t2.segments.map((s) => s.vo), ['Two U.S. helicopters fired.', 'Samuel B. Roberts hit.']); // initialisms don't end a sentence

assert.deepEqual(rawText('BigText(T("24 JULY"), 0, 0)\nStamp(T("HIT"), 1, 2)'), []);
assert.equal(rawText('BigText("24 JULY", 0, 0)').length, 1);
assert.equal(rawText('Note("NOT TO SCALE", 0.5)').length, 1);
assert.equal(rawText('Print("P01", 0, 0, 100, label="BRIDGETON")').length, 1);
assert.equal(rawText('Print("P01", 0, 0, 100, label=T("BRIDGETON"))').length, 0);
assert.equal(rawText('Card(0, 0, 10, 10, 1, title=T("A"), lines=["raw"])').length, 1);
assert.equal(rawText('XMarker(x, y, label="", t_in=1)').length, 0); // an empty label shows nothing
console.log('recon checks pass');
