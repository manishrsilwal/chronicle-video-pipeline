// self-check for cutsOf (the cut-only revision guard): npx tsx scripts/lib/cuts.check.ts
import assert from 'node:assert';
import {cutsOf} from './grounded';
const ep = (beats: any[]): any => ({title: 'T', assets: {}, beats});
const b = {id: 'end', say: 'Its concrete base is still there, twenty inches under a baseball diamond.', header: ['WHY IT FAILED:', 'THIN, BRITTLE STEEL'], stamp: {top: 'RULING:', main: 'COMPANY LIABLE', at: 'base'}, scene: {type: 'title', kicker: 'Langone Park', title: '20 inches down'}};
const ok = cutsOf(ep([b]), ep([{...b, say: 'Its concrete base is still there.', header: ['WHY IT FAILED:']}]));
assert.ok(Array.isArray(ok) && ok.length === 2, String(ok));
assert.deepEqual(cutsOf(ep([b]), ep([{...b, stamp: undefined}])), ['beat "end" stamp: "RULING: COMPANY LIABLE" → (removed)']);
assert.match(cutsOf(ep([b]), ep([{...b, say: 'Its concrete base is under a park.'}])) as string, /words added/); // word added
assert.match(cutsOf(ep([b]), ep([{...b, say: 'Its base concrete is still there.'}])) as string, /words added/); // reordered
assert.match(cutsOf(ep([b]), ep([{...b, scene: {...b.scene, title: '21 inches'}}])) as string, /words added/); // scene text changed
assert.match(cutsOf(ep([b]), ep([{...b, scene: {...b.scene, type: 'count'}}])) as string, /non-text field/); // scene type changed
assert.deepEqual(cutsOf(ep([b]), ep([{...b, scene: {...b.scene, title: '20 inches'}}])), ['beat "end" scene.title: "20 inches down" → "20 inches"']);
// versus: lines can lose words or go; foot can be cut
const v = {...b, scene: {type: 'versus', left: {lines: ['The city', 'says yes'], foot: '20 inches down'}, right: {lines: ['Survey:', 'a best guess'], foot: 'Excavate'}, at: 'base'}};
const vc = cutsOf(ep([v]), ep([{...v, scene: {...v.scene, left: {lines: ['says'], foot: '20 inches'}}}]));
assert.ok(Array.isArray(vc) && vc.length === 3, String(vc));
assert.match(cutsOf(ep([v]), ep([{...v, scene: {...v.scene, left: {lines: ['says yes', 'The city'], foot: '20 inches down'}}}])) as string, /not a cut/); // lines reordered
assert.match(cutsOf(ep([v]), ep([{...v, scene: {...v.scene, at: 'x'}}])) as string, /non-text field/);
// quote words are locked, the attribution can be cut
const q = {...b, scene: {type: 'quote', text: 'The tank itself did not even require a permit.', who: 'Stephen Puleo, to the Guardian'}};
assert.match(cutsOf(ep([q]), ep([{...q, scene: {...q.scene, text: 'The tank did not require a permit.'}}])) as string, /quote's words/);
assert.ok(Array.isArray(cutsOf(ep([q]), ep([{...q, scene: {...q.scene, who: 'Stephen Puleo'}}]))));
// numbers are fixed
const t = {...b, scene: {type: 'timeline', items: [{year: '1919', label: 'Tank bursts'}, {year: '2019', label: 'Survey', value: 3}]}};
assert.ok(Array.isArray(cutsOf(ep([t]), ep([{...t, scene: {type: 'timeline', items: [{year: '1919', label: 'Tank'}, {year: '2019', label: 'Survey', value: 3}]}}]))));
assert.match(cutsOf(ep([t]), ep([{...t, scene: {type: 'timeline', items: [{year: '1919', label: 'Tank bursts'}, {year: '2019', label: 'Survey', value: 4}]}}])) as string, /non-text field/);
assert.match(cutsOf(ep([b]), ep([{...b, say: ''}])) as string, /no narration/);
assert.match(cutsOf(ep([b]), {...ep([b]), title: 'X'}) as string, /outside the beats/);
assert.match(cutsOf(ep([b]), ep([{...b, header: ['WHY IT FAILED: THIN']}])) as string, /header line/); // lines merged
// thumbnail text can be cut, its photo can't change
const th = {...ep([b]), thumbnail: {text: 'Still under the ballfield?', kicker: 'Boston · 1919', src: 'wreck'}};
assert.ok(Array.isArray(cutsOf(th, {...th, thumbnail: {...th.thumbnail, text: 'Under the ballfield?'}})));
assert.match(cutsOf(th, {...th, thumbnail: {...th.thumbnail, src: 'map'}}) as string, /non-text field/);
assert.match(cutsOf(th, {...th, thumbnail: {...th.thumbnail, text: 'Under a park?'}}) as string, /words added/);
console.log('cutsOf ok');
