import React, {useEffect, useMemo, useState} from 'react';
import {AbsoluteFill, cancelRender, continueRender, delayRender, staticFile} from 'remotion';
import {C, F} from '../theme';
import {clamp, eo, io, mix, on, seg, useBeat} from '../anim';
import {Tag} from '../components/chrome';
import {placeLabels} from '../labels';
import type {MapScene as MapSceneT} from '../types';

type Poly = {b: [number, number, number, number]; r: [number, number][][]};
type Line = {b: [number, number, number, number]; l: [number, number][]};
type Geo = {land: Poly[]; borders: Line[]};

let geoPromise: Promise<Geo> | null = null;
const loadGeo = () =>
  (geoPromise ??= Promise.all([
    fetch(staticFile('brand/geo/land-50m.json')).then((r) => r.json()),
    fetch(staticFile('brand/geo/borders-50m.json')).then((r) => r.json()),
  ]).then(([land, borders]) => ({land, borders})));

const useGeo = () => {
  const [geo, setGeo] = useState<Geo | null>(null);
  const [handle] = useState(() => delayRender('map geometry'));
  useEffect(() => {
    loadGeo()
      .then((g) => {
        setGeo(g);
        continueRender(handle);
      })
      .catch((e) => cancelRender(e));
  }, [handle]);
  return geo;
};

// OSM lakes (ODbL, © OpenStreetMap contributors), split into 10° tiles: brand/geo/lakes/<x>_<y>.json
const tileCache = new Map<string, Promise<Poly[]>>();
let tileIndex: Promise<Set<string>> | null = null;
const loadTiles = async (keys: string[]) => {
  tileIndex ??= fetch(staticFile('brand/geo/lakes/index.json')).then((r) => r.json()).then((a: string[]) => new Set(a));
  const have = await tileIndex;
  const lists = await Promise.all(
    keys.filter((k) => have.has(k)).map((k) => {
      if (!tileCache.has(k)) tileCache.set(k, fetch(staticFile(`brand/geo/lakes/${k}.json`)).then((r) => r.json()));
      return tileCache.get(k)!;
    }),
  );
  return lists.flat();
};

/** Mercator y in "degree" units, so x = longitude and y share a scale */
const WATER = '#0E1219';
const merc = (lat: number) => (Math.log(Math.tan(Math.PI / 4 + (clamp(lat, -84, 84) * Math.PI) / 360)) * 180) / Math.PI;
const unmerc = (y: number) => ((2 * Math.atan(Math.exp((y * Math.PI) / 180)) - Math.PI / 2) * 180) / Math.PI;

/** Sutherland–Hodgman: clip a polygon ring to a rectangle */
const clipRing = (ring: [number, number][], R: {x0: number; x1: number; y0: number; y1: number}) => {
  type P = [number, number];
  const edges: [(p: P) => boolean, (a: P, b: P) => P][] = [
    [(p) => p[0] >= R.x0, (a, b) => [R.x0, a[1] + ((b[1] - a[1]) * (R.x0 - a[0])) / (b[0] - a[0])]],
    [(p) => p[0] <= R.x1, (a, b) => [R.x1, a[1] + ((b[1] - a[1]) * (R.x1 - a[0])) / (b[0] - a[0])]],
    [(p) => p[1] >= R.y0, (a, b) => [a[0] + ((b[0] - a[0]) * (R.y0 - a[1])) / (b[1] - a[1]), R.y0]],
    [(p) => p[1] <= R.y1, (a, b) => [a[0] + ((b[0] - a[0]) * (R.y1 - a[1])) / (b[1] - a[1]), R.y1]],
  ];
  let out: P[] = ring;
  for (const [inside, cut] of edges) {
    if (!out.length) break;
    const inp = out;
    out = [];
    for (let i = 0; i < inp.length; i++) {
      const a = inp[(i + inp.length - 1) % inp.length], b = inp[i];
      if (inside(b)) {
        if (!inside(a)) out.push(cut(a, b));
        out.push(b);
      } else if (inside(a)) out.push(cut(a, b));
    }
  }
  return out;
};

/** pen-nib head that leads the ink route (the channel's logo motif) */
const Nib: React.FC<{x: number; y: number; ang: number; s?: number}> = ({x, y, ang, s = 1}) => (
  <g transform={`translate(${x} ${y}) rotate(${(ang * 180) / Math.PI + 90}) scale(${s})`}>
    <path d="M0 0 L-11 -22 L-8 -40 L8 -40 L11 -22 Z" fill={C.amber} stroke={C.bg} strokeWidth={2} />
    <line x1={0} y1={-3} x2={0} y2={-24} stroke={C.bg} strokeWidth={2} />
    <circle cx={0} cy={-24} r={3} fill={C.bg} />
  </g>
);

export const MapScene: React.FC<{scene: MapSceneT}> = ({scene}) => {
  const {t, dur, at, layout, episode, clear, index} = useBeat();
  const short = layout.format === 'short';
  const red = episode.look === 'mono' ? C.amber : C.red; // one accent colour in the muted look
  const geo = useGeo();
  const {W, H, content} = layout;
  const focus = {x: content.x + content.w / 2, y: content.y + content.h / 2};

  const pts = scene.points.map((p) => ({...p, X: p.lon, Y: merc(p.lat)}));
  const xs = pts.map((p) => p.X);
  const ys = pts.map((p) => p.Y);
  const bb = {x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys)};
  const cam = {
    X: scene.center ? scene.center[0] : (bb.x0 + bb.x1) / 2,
    Y: scene.center ? merc(scene.center[1]) : (bb.y0 + bb.y1) / 2,
  };
  // zoom: pixels per degree. Fit the points into ~62% of the content box, never tighter than a 6-degree view.
  const fitK = Math.min((content.w * 0.62) / Math.max(bb.x1 - bb.x0, 6), (content.h * 0.62) / Math.max(bb.y1 - bb.y0, 6 * (content.h / content.w)));
  // a given span is a wish; points must still fit the content box vertically
  const ySpan = bb.y1 - bb.y0;
  const fitH = ySpan > 0 ? (content.h * 0.78) / ySpan : Infinity;
  const kEnd = scene.span ? Math.min(content.w / scene.span[1], fitH) : fitK;
  const kStart = Math.min(kEnd, scene.span ? content.w / scene.span[0] : kEnd / 2.2);
  const k = mix(kStart, kEnd, io(seg(t, 0, Math.min(dur * 0.8, 3.2))));

  const toScreen = (X: number, Y: number) => [focus.x + (X - cam.X) * k, focus.y - (Y - cam.Y) * k] as const;

  // Draw only what can be seen. Rings are clipped to the widest view (Chrome fails to fill
  // paths tens of thousands of pixels across, which a zoomed-in continent would otherwise be).
  const k0 = Math.min(kStart, kEnd);
  const mg = 260 / k0; // margin in degrees
  const R = {x0: cam.X - focus.x / k0 - mg, x1: cam.X + (W - focus.x) / k0 + mg, y0: cam.Y - (H - focus.y) / k0 - mg, y1: cam.Y + focus.y / k0 + mg};
  const la0 = unmerc(R.y0), la1 = unmerc(R.y1);
  // lakes only on regional maps (a world view would mean thousands of polygons)
  const wantWater = scene.water ?? R.x1 - R.x0 < 45;
  const tileKeys: string[] = [];
  if (wantWater) for (let tx = Math.floor(R.x0 / 10); tx <= Math.floor(R.x1 / 10); tx++) for (let ty = Math.floor(la0 / 10); ty <= Math.floor(la1 / 10); ty++) tileKeys.push(`${tx}_${ty}`);
  const [lakes, setLakes] = useState<Poly[] | null>(null);
  const [lakeHandle] = useState(() => (wantWater ? delayRender('lakes') : null));
  useEffect(() => {
    if (!wantWater || lakeHandle === null) return;
    loadTiles(tileKeys)
      .then((l) => {
        setLakes(l);
        continueRender(lakeHandle);
      })
      .catch(() => continueRender(lakeHandle)); // no lakes is better than no video
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lakeHandle]);

  const {landD, borderD, lakeD} = useMemo(() => {
    if (!geo) return {landD: '', borderD: '', lakeD: ''};
    const hit = (b: number[]) => b[2] >= R.x0 && b[0] <= R.x1 && b[3] >= la0 && b[1] <= la1;
    const f = (n: number) => n.toFixed(3);
    const toM = (r: [number, number][]) => r.map(([x, y]) => [x, merc(y)] as [number, number]);
    const polysD = (ps: Poly[]) =>
      ps
        .filter((p) => hit(p.b))
        .flatMap((p) => p.r.map((r) => clipRing(toM(r), R)))
        .filter((r) => r.length > 2)
        .map((r) => 'M' + r.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + 'Z')
        .join('');
    const landD = polysD(geo.land);
    const lakeD = lakes ? polysD(lakes) : '';
    const inR = ([x, y]: [number, number]) => x >= R.x0 && x <= R.x1 && y >= R.y0 && y <= R.y1;
    const borderD = scene.borders
      ? geo.borders
          .filter((l) => hit(l.b))
          .flatMap((l) => {
            const pts = toM(l.l), runs: [number, number][][] = [];
            let cur: [number, number][] = [];
            pts.forEach((q, i) => {
              if (inR(q) || (pts[i - 1] && inR(pts[i - 1])) || (pts[i + 1] && inR(pts[i + 1]))) cur.push(q);
              else if (cur.length) runs.push(cur), (cur = []);
            });
            if (cur.length) runs.push(cur);
            return runs.filter((r) => r.length > 1);
          })
          .map((r) => 'M' + r.map(([x, y]) => `${f(x)} ${f(y)}`).join('L'))
          .join('')
      : '';
    return {landD, borderD, lakeD};
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, lakes, kStart, kEnd, cam.X, cam.Y, scene.borders, W, H]);

  // the picture is there on the first frame when an opening line stands over it
  const fadeIn = short && episode.opener && index === 0 ? 1 : on(t, 0, 0.45);
  const nPts = pts.length;
  const pinT = (i: number) => at(pts[i].at, 0.5 + (i * Math.max(dur - 1.5, 1)) / Math.max(nPts, 1) * 0.6);

  const sideOf = (p: (typeof pts)[number], x: number) => p.label ?? (x > focus.x + content.w * 0.18 ? 'left' : 'right');
  // Shorts: larger labels, placed for where the camera comes to rest
  const placed = short
    ? placeLabels(pts.map((p) => ({x: focus.x + (p.X - cam.X) * kEnd, y: focus.y - (p.Y - cam.Y) * kEnd, name: p.name, side: sideOf(p, focus.x + (p.X - cam.X) * kEnd)})), 44, scene.caption ? content.y + content.h - 50 : undefined)
    : [];

  return (
    <AbsoluteFill style={{opacity: fadeIn}}>
      <svg width={W} height={H} style={{position: 'absolute', inset: 0}}>
        <defs>
          <radialGradient id="pinGlow">
            <stop offset="0%" stopColor="rgba(255,162,87,0.5)" />
            <stop offset="100%" stopColor="rgba(255,162,87,0)" />
          </radialGradient>
        </defs>
        <g transform={`translate(${focus.x} ${focus.y}) scale(${k} ${-k}) translate(${-cam.X} ${-cam.Y})`}>
          <path d={landD} fill={C.land} fillRule="evenodd" stroke={C.landEdge} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          {lakeD && <path d={lakeD} fill={WATER} fillRule="evenodd" stroke={C.landEdge} strokeWidth={1.2} vectorEffect="non-scaling-stroke" />}
          {borderD && <path d={borderD} fill="none" stroke="rgba(150,176,212,0.22)" strokeWidth={1.2} strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />}
        </g>
        {(scene.lines ?? []).map((ln, i) => {
          const pts = ln.path.map(([lo, la]) => toScreen(lo, merc(la)).join(',')).join(' ');
          const q = on(t, at(ln.at, 0), 0.5);
          if (q <= 0) return null;
          const kind = ln.kind ?? 'water';
          return kind === 'water' ? (
            <g key={'ln' + i} opacity={q}>
              <polyline points={pts} fill="none" stroke={C.landEdge} strokeWidth={9} strokeLinejoin="round" strokeLinecap="round" />
              <polyline points={pts} fill="none" stroke={WATER} strokeWidth={6} strokeLinejoin="round" strokeLinecap="round" />
            </g>
          ) : (
            <polyline key={'ln' + i} opacity={q} points={pts} fill="none" stroke={kind === 'front' ? red : C.amber} strokeWidth={4} strokeDasharray={kind === 'front' ? '14 10' : '2 10'} strokeLinecap="round" />
          );
        })}
        {(scene.route ?? []).map((r, i) => {
          const chain = [r.from, ...(r.via ?? []), r.to].map((n) => pts.find((p) => p.name === n)).filter(Boolean) as typeof pts;
          if (chain.length < 2) return null;
          const t0 = at(r.at, 0.8 + i * 0.8);
          const p = eo(seg(t, t0, t0 + (r.dur ?? 1.6)));
          if (p <= 0) return null;
          // sample each leg as a gentle arc
          const samples: [number, number][] = [];
          for (let j = 0; j < chain.length - 1; j++) {
            const [ax, ay] = toScreen(chain[j].X, chain[j].Y);
            const [bx, by] = toScreen(chain[j + 1].X, chain[j + 1].Y);
            const mx = (ax + bx) / 2, my = (ay + by) / 2, dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy) || 1;
            const bend = r.bend ?? 0.18;
            const cx = mx + (-dy / len) * len * bend, cy = my + (dx / len) * len * bend;
            for (let s = 0; s <= 40; s++) {
              const u = s / 40;
              samples.push([(1 - u) ** 2 * ax + 2 * (1 - u) * u * cx + u * u * bx, (1 - u) ** 2 * ay + 2 * (1 - u) * u * cy + u * u * by]);
            }
          }
          const n = Math.max(2, Math.round(samples.length * p));
          const vis = samples.slice(0, n);
          const [hx, hy] = vis[vis.length - 1];
          const [px, py] = vis[vis.length - 2];
          return (
            <g key={i}>
              <polyline points={vis.map((q) => q.join(',')).join(' ')} fill="none" stroke={C.amber} strokeWidth={5} strokeLinecap="round" strokeDasharray="0.1 14" />
              {p < 1 && <Nib x={hx} y={hy} ang={Math.atan2(hy - py, hx - px)} s={layout.format === 'short' ? 1 : 0.9} />}
            </g>
          );
        })}
        {pts.map((p, i) => {
          const q = on(t, pinT(i), 0.35);
          if (q <= 0) return null;
          const [x, y] = toScreen(p.X, p.Y);
          const col = p.kind === 'target' ? red : p.kind === 'quiet' ? C.grey : C.amber;
          return (
            <g key={p.name}>
              <circle cx={x} cy={y} r={64} fill="url(#pinGlow)" opacity={q} />
              <circle cx={x} cy={y} r={14 * q} fill="none" stroke={col} strokeWidth={3} />
              <circle cx={x} cy={y} r={5.5} fill={C.ink} opacity={q} />
            </g>
          );
        })}
      </svg>
      {pts.map((p, i) => {
        const q = on(t, pinT(i) + 0.1, 0.35);
        if (q <= 0 || p.label === 'none') return null;
        const [x, y] = toScreen(p.X, p.Y);
        const side = sideOf(p, x), own = placed[i];
        const style: React.CSSProperties = {position: 'absolute'};
        if (own) Object.assign(style, {left: x + own.dx, top: y + own.dy, width: own.w, textAlign: own.dx < -own.w ? 'right' : own.dx > 0 ? 'left' : 'center'});
        else if (side === 'right') Object.assign(style, {left: x + 26, top: y, transform: 'translateY(-50%)'});
        else if (side === 'left') Object.assign(style, {left: x - 26, top: y, transform: 'translate(-100%, -50%)'});
        else if (side === 'above') Object.assign(style, {left: x, top: y - 30, transform: 'translate(-50%, -100%)'});
        else if (side === 'below') Object.assign(style, {left: x, top: y + 30, transform: 'translateX(-50%)'});
        return (
          <div key={p.name} style={style}>
            <Tag k={q * clear} size={own ? own.size : 28}>
              {p.name.toUpperCase()}
            </Tag>
          </div>
        );
      })}
      {scene.caption && (
        <div style={{position: 'absolute', left: content.x, top: content.y + content.h - 30, fontFamily: F.mono, fontWeight: 500, fontSize: short ? Math.min(34, content.w / (scene.caption.length * 0.6)) : 22, color: '#9DB9D8', opacity: on(t, 0.6) * clear}}>
          {scene.caption}
        </div>
      )}
    </AbsoluteFill>
  );
};
