// Split the OSM lakes layer (@geo-maps/earth-lakes-1km, ODbL) into 10° tiles for the map scene.
import fs from 'fs'; import path from 'path';
const src = process.argv[2], outDir = process.argv[3];
const L = JSON.parse(fs.readFileSync(src));
const tiles = {};
for (const p of L) {
  for (let tx = Math.floor(p.b[0] / 10); tx <= Math.floor(p.b[2] / 10); tx++)
    for (let ty = Math.floor(p.b[1] / 10); ty <= Math.floor(p.b[3] / 10); ty++) (tiles[`${tx}_${ty}`] ??= []).push(p);
}
fs.rmSync(outDir, {recursive: true, force: true}); fs.mkdirSync(outDir, {recursive: true});
for (const [k, v] of Object.entries(tiles)) fs.writeFileSync(path.join(outDir, k + '.json'), JSON.stringify(v));
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(Object.keys(tiles)));
console.log(Object.keys(tiles).length, 'tiles');
