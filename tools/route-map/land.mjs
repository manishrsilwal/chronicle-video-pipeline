// Natural Earth land, cut at the 180 degree line (world-atlas leaves it uncut, which breaks flat fills)
import {createRequire} from 'module'; import fs from 'fs'; import assert from 'assert';
const r=createRequire(process.cwd()+'/package.json'), {feature}=r('topojson-client'), t=r('world-atlas/land-50m.json');
const {geoPath,geoEquirectangular}=r('d3-geo');
const d=geoPath(geoEquirectangular().scale(180/Math.PI).translate([0,0]).precision(0)).digits(5)(feature(t,t.objects.land));
const rings=d.split('M').slice(1).map(s=>{const p=s.replace('Z','').split('L').map(q=>{const [x,y]=q.split(',').map(Number);return [x,-y]});p.push(p[0]);return p});
const area=p=>p.reduce((s,[x,y],i)=>{const [a,b]=p[(i+1)%p.length];return s+x*b-a*y},0)/2;
const by=rings.map(p=>[area(p),p]).sort((a,b)=>Math.abs(b[0])-Math.abs(a[0])), sign=Math.sign(by[0][0]);
const outer=by.filter(x=>Math.sign(x[0])===sign).map(x=>[x[1]]), holes=by.filter(x=>Math.sign(x[0])===-sign).map(x=>x[1]);
const inside=([x,y],p)=>p.reduce((c,[a,b],i)=>{const [e,f]=p[(i+1)%p.length];return (b>y)!==(f>y)&&x<(e-a)*(y-b)/(f-b)+a?!c:c},false);
for(const h of holes){const o=outer.find(o=>inside(h[0],o[0]));assert(o,'hole without land');o.push(h)}
assert(rings.every(p=>p.every(([x],i)=>!i||Math.abs(x-p[i-1][0])<180||Math.abs(p[i][1])>89)),'a ring still jumps across the map');
console.log(outer.length,'land pieces',holes.length,'holes');
fs.writeFileSync(process.argv[2],JSON.stringify({type:'Feature',properties:{},geometry:{type:'MultiPolygon',coordinates:outer}}));
