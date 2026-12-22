import fs from 'fs'; import {feature, mesh} from 'topojson-client';
const r = n => Math.round(n*100)/100;
const land = JSON.parse(fs.readFileSync('node_modules/world-atlas/land-50m.json'));
const fc = feature(land, land.objects.land);
const polys = [];
for (const f of fc.features) { const g = f.geometry; const ps = g.type==='Polygon'?[g.coordinates]:g.coordinates;
  for (const p of ps) {
    // drop Antarctica; unwrap rings that cross the 180° line so no edge spans the whole map
    if (p[0].every(([, y]) => y < -60)) continue;
    const rings = p.map(ring => {
      // continuous unwrap: add or remove 360 at each jump across the 180° line
      const out=[]; let off=0, prev=null, last;
      for (let [x,y] of ring){ if (prev!==null){ const d=x-prev; if (d>180) off-=360; else if (d<-180) off+=360; } prev=x; const q=[r(x+off),r(y)]; if(!last||q[0]!==last[0]||q[1]!==last[1]) out.push(q); last=q; }
      const xs=out.map(q=>q[0]); let c=(Math.min(...xs)+Math.max(...xs))/2, sh=0; while(c+sh<-180) sh+=360; while(c+sh>180) sh-=360;
      return sh ? out.map(([x,y])=>[r(x+sh),y]) : out; }).filter(x=>x.length>3);
    if(!rings.length) continue; let b=[180,90,-180,-90]; for (const [x,y] of rings[0]){b=[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)];} polys.push({b,r:rings}); } }
fs.writeFileSync('public/brand/geo/land-50m.json', JSON.stringify(polys));
const c = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-50m.json'));
const m = mesh(c, c.objects.countries, (a,b)=>a!==b);
const lines = m.coordinates.map(l => l.map(([x,y])=>[r(x),r(y)])).filter(l => !l.some(([x], i) => i && Math.abs(x - l[i-1][0]) > 180)).map(l=>{let b=[180,90,-180,-90]; for(const [x,y] of l) b=[Math.min(b[0],x),Math.min(b[1],y),Math.max(b[2],x),Math.max(b[3],y)]; return {b,l};});
fs.writeFileSync('public/brand/geo/borders-50m.json', JSON.stringify(lines));
console.log(polys.length, lines.length);
