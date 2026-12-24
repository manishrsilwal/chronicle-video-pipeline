// npx tsx scripts/lib/viewer.check.ts
import assert from 'node:assert/strict';
import {hitsFrom, median} from './viewer';
assert.equal(median([9, 2, 7]), 7);
assert.equal(median([4, 7]), 5.5);
const page = `<script>var ytInitialData = ${JSON.stringify({a: [{videoRenderer: {title: {runs: [{text: 'A '}, {text: 'B'}]}, ownerText: {runs: [{text: 'Us'}]}, shortViewCountText: {simpleText: '3 views'}}}, {b: {videoRenderer: {title: {simpleText: 'C'}}}}]})};</script>`;
assert.deepEqual(hitsFrom(page), [{title: 'A B', channel: 'Us', views: '3 views'}, {title: 'C', channel: '', views: ''}]);
assert.throws(() => hitsFrom('<html>'), /no results page/);
console.log('viewer: ok');
