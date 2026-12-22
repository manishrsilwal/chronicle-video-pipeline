import fs from 'fs';
const g = JSON.parse(fs.readFileSync(new URL('../node_modules/@geo-maps/earth-lakes-1km/map.geo.json', import.meta.url)));
const geoms = g.type === 'FeatureCollection' ? g.features.map(f => f.geometry) : g.type === 'GeometryCollection' ? g.geometries : [g.geometry ?? g];
const polys = [];
const walk = (geom) => { if (geom.type === 'Polygon') polys.push(geom.coordinates); else if (geom.type === 'MultiPolygon') geom.coordinates.forEach(p => polys.push(p)); else if (geom.type === 'GeometryCollection') geom.geometries.forEach(walk); };
geoms.forEach(walk);
const r = n => Math.round(n * 1000) / 1000;
const out = [];
for (const p of polys) {
  const xs = p[0].map(c => c[0]), ys = p[0].map(c => c[1]);
  const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const diag = Math.hypot(b[2] - b[0], b[3] - b[1]);
  if (diag < 0.03) continue;
  out.push({b: b.map(r), r: p.map(ring => ring.map(([x, y]) => [r(x), r(y)]))});
}
fs.writeFileSync('/tmp/lakes-1km.json', JSON.stringify(out));
console.log(polys.length, '->', out.length);
