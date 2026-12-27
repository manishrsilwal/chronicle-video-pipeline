// self-check for several pictures in one beat: timing, the opening-pace warning, and that the fact-check gate sees and guards every one
// npx tsx scripts/lib/shots.check.ts
import assert from 'node:assert';
import {buildTimings, openPauses} from './core';
import {cutsOf} from './grounded';
import {govPage} from './page';
import {repeats, slowSpots} from './pace';
import {EpisodeSchema} from './schema';
import {makeAt, runAt} from '../../src/anim';
import {LEAD, nameCards, scenesOf, shotWindows} from '../../src/timeline';

const W = 'Boats laid mines at night and the tanker struck one'.split(' ').map((w, i) => ({w, beat: 0, a: i * 2, b: i * 2 + 1.5}));
const b: any = {id: 'open', say: W.map((w) => w.w).join(' '), scene: {type: 'broll', src: 'map'}, shots: [{at: 'mines', scene: {type: 'photo', src: 'm', label: 'Mines, 1987', big: {text: 'NIGHT', at: 'night'}}}, {at: 'tanker', scene: {type: 'broll', src: 'map'}}]};
const ep: any = {slug: 's', title: 't', sources: ['s'], assets: {}, beats: [b, {id: 'end', say: 'Done now.', scene: {type: 'title', title: 'x'}}]};
assert.ok(EpisodeSchema.safeParse(ep).success);
// a clip with its own sound can't be a shot: it would talk over the narrator
assert.ok(!EpisodeSchema.safeParse({...ep, beats: [{...b, shots: [{at: 'mines', scene: {type: 'broll', src: 'v', hold: 6}}]}, ep.beats[1]]}).success);
assert.deepEqual(shotWindows(b, makeAt(W), 20).map((s) => [s.start, s.end]), [[0, 4 - LEAD], [4 - LEAD, 14 - LEAD], [14 - LEAD, 20]]);
assert.deepEqual(scenesOf(b).map((s) => s.key), ['open', 'open#1', 'open#2']);
assert.equal(runAt(W, 'The tanker, struck'), 6);
assert.equal(runAt(W, 'the ship struck'), -1);
// pace: one map for 20 s is slow; the same beat with shots and focus text is not (photo 3.85, word at 8, cut at 13.85)
const t = buildTimings(ep, [...W, {w: 'Done', beat: 1, a: 20, b: 20.4}, {w: 'now.', beat: 1, a: 20.5, b: 21}], 21, false);
assert.equal(slowSpots(ep, t).length, 0);
assert.equal(slowSpots({...ep, beats: [{...b, shots: undefined}, ep.beats[1]]}, t).length, 1);
// repeats: the same second of a clip twice, or one picture coming back after other beats; a reconstruction and a later part of the clip are fine
const vid = (start: number, at = 'mines') => ({at, scene: {type: 'broll', src: 'v', start}});
const rep = (shots: any[], assets = {}) => repeats({...ep, assets, beats: [{...b, scene: {type: 'broll', src: 'v'}, shots}, ep.beats[1]]}, t);
assert.deepEqual(rep([vid(2)]).map((r) => r.sameMoment), [['open']]);
assert.equal(rep([vid(30)]).length, 0);
assert.equal(rep([vid(30), vid(60, 'tanker')]).length, 0); // cuts between parts of one clip inside a beat are one showing
assert.equal(rep([vid(2)], {v: {recon: {labels: []}}}).length, 0);
// a name tag is on-screen text: the gate may cut it, not invent it
const tagged: any = structuredClone(ep); tagged.beats[0].shots[0].scene.tag = {name: 'Ann Lee', role: 'Lookout'};
assert.ok(EpisodeSchema.parse(tagged).beats[0].shots![0].scene.hasOwnProperty('tag'));
const retag: any = structuredClone(tagged); retag.beats[0].shots[0].scene.tag.role = 'Captain';
assert.match(cutsOf(tagged, retag) as string, /words added/);
// the gate: text in a shot may be cut, never added to or moved
const cut = (f: (s: any) => void) => { const c = structuredClone(ep); f(c.beats[0].shots); return cutsOf(ep, c); };
assert.deepEqual(cut((s) => (s[0].scene.label = 'Mines')), ['beat "open#1" scene.label: "Mines, 1987" → "Mines"']);
assert.match(cut((s) => (s[0].scene.label = 'Iranian mines')) as string, /words added/);
assert.match(cut((s) => (s[0].scene.big.text = 'DAWN')) as string, /words added/);
assert.match(cut((s) => (s[0].at = 'night')) as string, /something other/);
assert.match(cut((s) => s.pop()) as string, /something other/);
// opening on a clip's own sound: the room goes in front of the first word, once
const cold: any = {...ep, beats: [{id: 'c', say: '', scene: {type: 'broll', src: 'v', hold: 6}}, {...b, id: 'o'}]};
const o = openPauses(cold, W.map((w) => ({...w, a: w.a + 0.2, b: w.b + 0.2, beat: 1})), 20);
assert.ok(Math.abs(o.words[0].a - 6.5) < 0.01 && Math.abs(o.dur - 26.3) < 0.01 && o.pauses[0].at === 0);
assert.equal(openPauses(cold, o.words, o.dur, [[0, 6.5]]).pauses.length, 0);
for (const [u, ok] of [['https://www.history.navy.mil/x', true], ['https://archives.gov', true], ['https://navy.mil.evil.com/x', false], ['http://a.gov/x', false], ['https://bbc.co.uk/x', false]] as const) assert.equal(govPage(u), ok, u);
// a Short's name card: shown while the name is spoken, gone with its own picture, absent when the name isn't spoken
const nb: any = {id: 'n', say: '', scene: {type: 'broll', src: 'p', tag: {name: 'Laid Mines'}}, shots: [{at: 'at', scene: {type: 'broll', src: 'q', tag: {name: 'Nobody Here'}}}]};
const nc = nameCards([nb], {words: W, captions: [{words: [0, 1, 2], a: 0, b: 6}, {words: [3, 4], a: 6, b: 10}]} as any);
assert.deepEqual(nc.map((c) => [c.a, c.b]), [[2, 6 - LEAD - 0.04]]);
console.log('shots checks pass');
