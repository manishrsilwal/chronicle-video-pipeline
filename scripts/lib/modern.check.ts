import assert from 'node:assert';
import {modernNotes} from '../auto';
const c = [{title: 'File:M.png', description: 'map deduced from photos', date: '2005-03-21'}, {title: 'File:P.jpg', description: 'street', date: '1919'}];
const ep: any = {title: '1919: X', beats: [
  {id: 'a', scene: {type: 'photo', src: 'm', label: 'Firehouse 31 (heavy damage)'}},
  {id: 'b', scene: {type: 'photo', src: 'm', label: '1: the tank'}},
  {id: 'c', scene: {type: 'photo', src: 'm'}},
  {id: 'd', scene: {type: 'photo', src: 'p', label: 'Commercial St'}}],
  assets: {m: {commons: 'File:M.png'}, p: {commons: 'File:P.jpg'}}};
assert.deepEqual(modernNotes(ep, c), ['a']);
assert.equal(ep.beats[0].scene.label, 'Modern map, 2005'); assert.equal(ep.beats[0].stamp, undefined);
assert.equal(ep.beats[1].scene.label, 'Modern map, 2005 · 1: the tank');
assert.equal(ep.beats[2].stamp.main, 'MODERN MAP');
assert.equal(ep.beats[3].scene.label, 'Commercial St'); assert.equal(ep.beats[3].stamp, undefined);
console.log('modernNotes ok');
