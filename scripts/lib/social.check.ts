// npx tsx scripts/lib/social.check.ts: when a prepared Instagram upload may be used
import assert from 'node:assert';
import {readyUsable} from './social';
const now = 1e12;
assert(readyUsable({at: now - 22 * 36e5, size: 5}, 5, now));
assert(!readyUsable({at: now - 24 * 36e5, size: 5}, 5, now), 'expired');
assert(!readyUsable({at: now, size: 5}, 6, now), 'the video was rendered again');
assert(!readyUsable(null, 5, now));
console.log('social.check ok');
