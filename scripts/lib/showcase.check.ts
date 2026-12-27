// npx tsx scripts/lib/showcase.check.ts
import assert from 'node:assert';
import {publicOnly, withVideos} from './showcase';
const v = (id: string, privacyStatus: string, publishedAt: string) => ({id, status: {privacyStatus}, snippet: {title: `T [${id}] $&`, publishedAt}});
const shown = publicOnly([v('a', 'public', '2026-01-01'), v('p', 'private', '2026-03-01'), v('u', 'unlisted', '2026-03-01'), undefined, v('b', 'public', '2026-02-01')]);
assert.deepEqual(shown.map((x) => x.id), ['a', 'b']); // a scheduled video is private: never listed early
const md = 'top\n<!-- videos -->\nold\n<!-- /videos -->\nend';
const out = withVideos(md, shown);
assert.equal(out, 'top\n<!-- videos -->\n- [T b $&](https://youtu.be/b)\n- [T a $&](https://youtu.be/a)\n<!-- /videos -->\nend');
assert.equal(withVideos(out, shown), out);
assert.throws(() => withVideos('no block', shown));
console.log('showcase ok');
