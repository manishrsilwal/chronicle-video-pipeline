// self-check for silent chapter cards: npx tsx scripts/lib/pause.check.ts
import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {CHAPTER_PAUSE, alignWords, buildTimings, estimateWords, fullScript, joinPauses, openPauses, padWav, scriptWords, snapToSilences, spokenTag, sentenceCase, toSrt, wavDuration, wavFromPcm16} from './core';
import {EpisodeSchema} from './schema';
import {beatWindows, chapterDark} from '../../src/timeline';
const scene = {type: 'title', title: 'x'};
const ep: any = {slug: 's', title: 't', sources: ['s'], beats: [{id: 'a', say: 'One line here.', scene}, {id: 'c1', say: '', scene}, {id: 'b', say: 'Two lines here.', scene}, {id: 'c2', say: '', scene}, {id: 'd', say: 'The end.', scene}]};
assert.equal(scriptWords(ep).length, 8); // a silent beat adds no empty word
assert.equal(fullScript(ep), 'One line here.\n\nTwo lines here.\n\nThe end.');
assert.ok(EpisodeSchema.safeParse(ep).success);
assert.ok(!EpisodeSchema.safeParse({...ep, beats: [ep.beats[0], {id: 'q', say: '', scene: {type: 'quote', text: 'x', who: 'y'}}]}).success); // only a title may be silent
const words = estimateWords(ep, 6);
const o = openPauses(ep, words, 6);
assert.equal(o.pauses.length, 2);
for (const [p, n] of [[2, 3], [5, 6]]) assert.ok(Math.abs(o.words[n].a - o.words[p].b - CHAPTER_PAUSE) < 0.01);
o.pauses.forEach((x, i) => assert.ok(x.at > words[[2, 5][i]].b && x.at < words[[3, 6][i]].a)); // the silence goes in between the lines, in the original file's time
assert.equal(openPauses(ep, o.words, o.dur).pauses.length, 0); // aligning again adds nothing
// whisper timed the next line's first word before the pause: the silence decides, so nothing is added
const slip = o.words.map((w, i) => (i === 3 ? {...w, a: o.words[2].b + 0.02, b: o.words[2].b + 0.1} : w));
const fixed = openPauses(ep, slip, o.dur, [[o.words[2].b, o.words[3].a], [o.words[5].b, o.words[6].a]]);
assert.equal(fixed.pauses.length, 0);
assert.ok(Math.abs(fixed.words[3].a - o.words[3].a) < 0.01);
// …or the last word of the line before it after the pause
const late = o.words.map((w, i) => (i === 2 ? {...w, a: o.words[3].a - 0.01, b: o.words[3].a + 0.05} : w));
const held = openPauses(ep, late, o.dur, [[o.words[2].b, o.words[3].a], [o.words[5].b, o.words[6].a]]);
assert.equal(held.pauses.length, 0);
assert.ok(held.words[2].b <= o.words[2].b + 0.001 && held.words[2].a > held.words[1].a);
// …or placed whole after it (a misheard name): the pause goes in the silence, never inside the next line's first word
const [p2, n3] = [words[2].b, words[2].b + 0.6];
const lost = words.map((w, i) => (i === 2 ? {...w, a: n3 + 0.1, b: n3 + 0.15} : i > 2 ? {...w, a: w.a + 0.8, b: w.b + 0.8} : w));
const cut = openPauses(ep, lost, 7, [[p2, n3]]);
assert.ok(cut.pauses[0].at > p2 && cut.pauses[0].at < n3);
// a clip heard with its own sound (`hold`) is a silent beat that sets its own length
const clip = {...ep, beats: ep.beats.map((b: any) => (b.id === 'c1' ? {...b, scene: {type: 'broll', src: 'v', hold: 8}} : b))};
assert.ok(EpisodeSchema.safeParse(clip).success);
assert.ok(!EpisodeSchema.safeParse({...clip, beats: clip.beats.map((b: any) => (b.id === 'c1' ? {...b, say: 'Talking over it.'} : b))}).success);
const h = openPauses(clip, words, 6);
assert.ok(Math.abs(h.words[3].a - h.words[2].b - 8.5) < 0.01 && Math.abs(h.words[6].a - h.words[5].b - CHAPTER_PAUSE) < 0.01);
assert.equal(openPauses(clip, h.words, h.dur, [[h.words[2].b, h.words[3].a], [h.words[5].b, h.words[6].a]]).pauses.length, 0);
// the words heard in it are captioned between the lines around it
const heard = {...clip, beats: clip.beats.map((b: any) => (b.id === 'c1' ? {...b, scene: {...b.scene, heard: [{from: 0.1, to: 2, text: 'Evacuate.'}]}} : b))};
const srt = toSrt(buildTimings(heard, h.words, h.dur, false), heard).split('\n\n');
assert.deepEqual([srt[0], srt[1], srt[2]].map((c) => c.trim().split('\n')[2]), ['One line here.', '[Original audio] Evacuate.', 'Two lines here.']);
const t = buildTimings(ep, o.words, o.dur, false);
assert.ok(t.beats[1].start > t.beats[0].end && t.beats[1].end === t.beats[2].start && t.beats[1].end - t.beats[1].start > 3.7);
// around a card the last picture stays 1.3 s after its last word and the next one is up 0.9 s before its first; the fades are black at both cuts
const [w0, card, w2] = beatWindows(t);
assert.ok(Math.abs(w0.end - o.words[2].b - 1.3) < 0.01 && Math.abs(o.words[3].a - w2.start - 0.9) < 0.01);
const dark = (x: number) => chapterDark([card], x);
assert.ok(dark(o.words[2].b) === 0 && dark(card.start) === 1 && dark((card.start + card.end) / 2) === 0 && dark(card.end) === 1 && dark(o.words[3].a) < 0.02);
const wav = path.join(os.tmpdir(), `pause-check-${process.pid}.wav`);
fs.writeFileSync(wav, wavFromPcm16(Buffer.alloc(6 * 48000 * 2, 1), 48000));
padWav(wav, o.pauses);
assert.ok(Math.abs(wavDuration(wav) - o.dur) < 0.001);
const s = fs.readFileSync(wav), at = 44 + Math.round((o.pauses[0].at + 1) * 48000) * 2;
assert.equal(s.readInt16LE(at), 0); // silent inside the pause
assert.notEqual(s.readInt16LE(44), 0);
// a cut that lands on a word's first sound moves back into the gap before it
const loud = Buffer.alloc(2 * 48000 * 2);
for (let i = 0; i < 2 * 48000; i++) if (i < 0.8 * 48000 || i > 1.0 * 48000) loud.writeInt16LE(i % 2 ? 9000 : -9000, i * 2);
fs.writeFileSync(wav, wavFromPcm16(loud, 48000));
padWav(wav, [{at: 1.06, add: 1}]);
assert.notEqual(fs.readFileSync(wav).readInt16LE(44 + Math.round(2.03 * 48000) * 2), 0); // the word is whole after the pause
assert.equal(fs.readFileSync(wav).readInt16LE(44 + Math.round(1.02 * 48000) * 2), 0);
fs.unlinkSync(wav);
// a line starts where its speech starts, not at the start of the pause before it (real cases from the Tanker War)
const W = (w: string, beat: number, a: number) => ({w, beat, a, b: a + 0.2});
const click = joinPauses([[1.08, 1.457], [1.474, 2.276]]);
assert.deepEqual(click, [[1.08, 2.276]]);
assert.equal(snapToSilences([W('flag.', 0, 0.87), W('The', 1, 1.46), W('plan', 1, 2.28)], click, 4)[1].a, 2.276);
assert.equal(snapToSilences([W('you.', 0, 2.96), W('Joshan', 1, 3.0), W('fired', 1, 4.09)], [[1.46, 2.02], [3.03, 4.09]], 6)[1].a, 4.09);
assert.equal(snapToSilences([W('done.', 0, 0.5), W('Then', 1, 1.5), W('Iraq', 1, 2.3)], [[0.8, 1.5], [1.8, 2.3]], 4)[1].a, 1.5); // a short first word before its own pause stays put
// the opening title, then a chapter card: one shared pause, each at its own start; a second run adds nothing
const two: any = {beats: [{id: 'a', say: 'One.', scene: {type: 'photo'}}, {id: 't', say: '', scene: {type: 'broll', hold: 7}}, {id: 'c', say: '', scene: {type: 'title'}}, {id: 'b', say: 'Two.', scene: {type: 'photo'}}]};
const o2 = openPauses(two, [W('One.', 0, 0.5), W('Two.', 3, 1.2)], 2);
assert.ok(Math.abs(o2.words[1].a - (0.7 + 7.5 + CHAPTER_PAUSE)) < 0.01 && o2.pauses.length === 1);
assert.deepEqual(buildTimings(two, o2.words, o2.dur, false).beats.map((b) => +b.start.toFixed(2)), [0.5, 1.2, 8.7, 13.45]);
assert.equal(openPauses(two, o2.words, o2.dur).pauses.length, 0);
// "7.25" heard as one word covers "Seven twenty-five."; the next word keeps its own time
const clock = {beats: [{id: 'a', say: 'Seven twenty-five. Four minutes', scene: {type: 'title'}}]} as any;
const said = [{text: '7.25.', a: 1, b: 2.3}, {text: 'Four', a: 3, b: 3.3}, {text: 'minutes', a: 3.3, b: 3.8}];
const got = alignWords(clock, said, 4);
assert.ok(got[1].a > 1.2 && got[1].a < 1.8 && got[1].b <= 2.31 && got[2].a === 3, JSON.stringify(got));
assert.equal(spokenTag(clock, said), null);
assert.equal(spokenTag(clock, [...said, {text: 'Long', a: 5, b: 5.2}, {text: 'pause.', a: 5.2, b: 5.6}])?.at, 5);
console.log('silent chapter checks pass');
// a Short's closing title line is subtitled in sentence case; names keep their capital
const tw = ['Felix', 'Yusupov', 'wrote', 'it.', 'Rasputin', "Didn't", 'Die', 'the', 'Way', 'His', 'Killer', 'Said.'].map((w, i) => ({w, beat: i < 4 ? 0 : 1, a: i, b: i + 0.5}));
assert.deepEqual(sentenceCase(tw).map((w) => w.w).slice(4).join(' '), "Rasputin didn't die the way his killer said.");
assert.equal(sentenceCase(tw)[1].w, 'Yusupov');
