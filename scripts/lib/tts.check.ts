// self-check for the tts field (voice tags): npx tsx scripts/lib/tts.check.ts
import assert from 'node:assert';
import {narrationText, spokenText, stoppedEarly, ttsMismatch, untag} from './core';
const say = 'The tanker hit a mine. Nobody was hurt.';
assert.equal(untag('The tanker <short pause> hit a mine. <breath> Nobody was hurt.'), say);
assert.ok(!ttsMismatch({say}));
assert.ok(!ttsMismatch({say, tts: 'The tanker <short pause> hit a mine. <long pause> Nobody was hurt.'}));
assert.ok(ttsMismatch({say, tts: 'The tanker <short pause> hit a big mine. Nobody was hurt.'})); // word added
assert.ok(ttsMismatch({say, tts: 'The tanker hit a mine... Nobody was hurt.'})); // punctuation changed
assert.equal(spokenText({say, tts: 'The tanker hit two mines.'}), say); // mismatch falls back to say
assert.equal(spokenText({say, tts: 'The tanker hit a mine. <sigh> Nobody was hurt.'}), 'The tanker hit a mine. <sigh> Nobody was hurt.');
// one piece, tags kept, silent chapter cards left out
assert.equal(narrationText({beats: [{say, tts: 'The tanker hit a mine. <sigh> Nobody was hurt.'}, {say: ''}, {say: 'The end.'}]} as any), 'The tanker hit a mine. <sigh> Nobody was hurt.\n\nThe end.');
assert.ok(!stoppedEarly(1630, 138, 687) && stoppedEarly(1630, 138, 400));
console.log('tts checks pass');
