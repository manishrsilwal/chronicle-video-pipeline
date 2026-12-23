// self-check for the tts field (voice tags): npx tsx scripts/lib/tts.check.ts
import assert from 'node:assert';
import {spokenText, ttsMismatch, untag} from './core';
const say = 'The tanker hit a mine. Nobody was hurt.';
assert.equal(untag('The tanker <short pause> hit a mine. <breath> Nobody was hurt.'), say);
assert.ok(!ttsMismatch({say}));
assert.ok(!ttsMismatch({say, tts: 'The tanker <short pause> hit a mine. <long pause> Nobody was hurt.'}));
assert.ok(ttsMismatch({say, tts: 'The tanker <short pause> hit a big mine. Nobody was hurt.'})); // word added
assert.ok(ttsMismatch({say, tts: 'The tanker hit a mine... Nobody was hurt.'})); // punctuation changed
assert.equal(spokenText({say, tts: 'The tanker hit two mines.'}), say); // mismatch falls back to say
assert.equal(spokenText({say, tts: 'The tanker hit a mine. <sigh> Nobody was hurt.'}), 'The tanker hit a mine. <sigh> Nobody was hurt.');
console.log('tts checks pass');
