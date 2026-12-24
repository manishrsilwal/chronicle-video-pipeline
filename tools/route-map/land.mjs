// Natural Earth land, cut at the 180 degree line (world-atlas leaves it uncut, which breaks flat fills)
import {createRequire} from 'module'; import fs from 'fs'; import assert from 'assert';
const r=createRequire(process.cwd()+'/package.json'), {feature}=r('topojson-client'), t=r(`world-atlas/land-${process.argv[3]??'50m'}.json`);
const {geoPath,geoEquirectangular}=r('d3-geo');
const d=geoPath(geoEquirectangular().scale(180/Math.PI).translate([0,0]).precision(0)).digits(5)(feature(t,t.objects.land));
const rings=d.split('M').slice(1).map(s=>{const p=s.replace('Z','').split('L').map(q=>{const [x,y]=q.split(',').map(Number);return [x,-y]});p.push(p[0]);return p});
const area=p=>p.reduce((s,[x,y],i)=>{const [a,b]=p[(i+1)%p.length];return s+x*b-a*y},0)/2;
const by=rings.map(p=>[area(p),p]).sort((a,b)=>Math.abs(b[0])-Math.abs(a[0])), sign=Math.sign(by[0][0]);
const outer=by.filter(x=>Math.sign(x[0])===sign).map(x=>[x[1]]), holes=by.filter(x=>Math.sign(x[0])===-sign).map(x=>x[1]);
const inside=([x,y],p)=>p.reduce((c,[a,b],i)=>{const [e,f]=p[(i+1)%p.length];return (b>y)!==(f>y)&&x<(e-a)*(y-b)/(f-b)+a?!c:c},false);
// the 10m data holds an island drawn inside out: that comes back as land over the whole world with an island-shaped hole
const whole=Math.abs(by[0][0])>360*179; if(whole) outer.shift();
for(const h of holes){const o=outer.findLast(o=>inside(h[0],o[0]));assert(o||whole,'hole without land');o?o.push(h):outer.push([h])}
const isLand=q=>outer.some(o=>inside(q,o[0])&&!o.slice(1).some(h=>inside(q,h)));
assert([[-40,35],[-73.3,39.8],[80,-20],[-150,10]].every(q=>!isLand(q))&&[[-74.6,40.2],[9,50],[25,0],[135,-25]].every(isLand),'sea or land is the wrong way round');
assert(rings.every(p=>p.every(([x],i)=>!i||Math.abs(x-p[i-1][0])<180||Math.abs(p[i][1])>89)),'a ring still jumps across the map');
// cut to a box (west,south,east,north): the map library fills at most 65,535 points at once
const box=process.argv[4]?.split(',').map(Number);
const cut=ring=>[[0,box[0],1],[1,box[1],1],[0,box[2],-1],[1,box[3],-1]].reduce((p,[d,v,s])=>p.flatMap((b,i)=>{const a=p[(i+p.length-1)%p.length],ia=(a[d]-v)*s>=0,ib=(b[d]-v)*s>=0,k=(v-a[d])/(b[d]-a[d]),x=[a[0]+k*(b[0]-a[0]),a[1]+k*(b[1]-a[1])];return ib?(ia?[b]:[x,b]):ia?[x]:[]}),ring.slice(0,-1));
if(box){assert(box.length===4&&box.every(Number.isFinite),'box is west,south,east,north');for(let i=outer.length-1;i>=0;i--){const o=outer[i].map(cut).filter(q=>q.length>2).map(q=>[...q,q[0]]);if(cut(outer[i][0]).length>2)outer[i]=o;else outer.splice(i,1)}assert(outer.length,'no land in the box')}
console.log(outer.length,'land pieces',holes.length,'holes');
fs.writeFileSync(process.argv[2],JSON.stringify({type:'Feature',properties:{},geometry:{type:'MultiPolygon',coordinates:outer}}));
