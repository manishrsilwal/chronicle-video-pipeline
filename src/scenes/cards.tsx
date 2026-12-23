import React from 'react';
import {AbsoluteFill, Img, OffthreadVideo, staticFile, useVideoConfig} from 'remotion';
import {C, F} from '../theme';
import {epFile, eo, io, mix, on, seg, useBeat} from '../anim';
import {Scrim} from '../components/chrome';
import type {BarsScene, BrollScene, CountScene, DossierScene, PhotoScene, QuoteScene, TimelineScene, TitleScene, VersusScene} from '../types';

const Center: React.FC<{children: React.ReactNode; style?: React.CSSProperties}> = ({children, style}) => {
  const {layout} = useBeat();
  const {content} = layout;
  return (
    <div
      style={{
        position: 'absolute',
        left: content.x,
        top: content.y,
        width: content.w,
        height: content.h,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        ...style,
      }}
    >
      {children}
    </div>
  );
};

const fmt = (v: number, d = 0) => v.toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});

/* ---------------- big number ---------------- */
export const Count: React.FC<{scene: CountScene}> = ({scene}) => {
  const {t, dur, layout} = useBeat();
  const k = io(seg(t, 0.15, Math.min(1.6, dur * 0.5)));
  const v = mix(scene.from ?? 0, scene.value, k);
  const size = layout.format === 'short' ? 230 : 250;
  return (
    <Center>
      <div style={{fontFamily: F.sans, fontWeight: 900, fontSize: size, lineHeight: 0.9, color: C.amber, fontVariantNumeric: 'tabular-nums', letterSpacing: -4, opacity: on(t, 0, 0.3)}}>
        {scene.prefix ?? ''}
        {fmt(v, scene.decimals ?? 0)}
        {scene.suffix ?? ''}
      </div>
      <div style={{marginTop: 26, fontFamily: F.sans, fontWeight: 800, fontSize: 50, color: C.ink, textAlign: 'center', opacity: on(t, 0.5), transform: `translateY(${20 * (1 - on(t, 0.5))}px)`}}>
        {scene.label.toUpperCase()}
      </div>
      {scene.sub && (
        <div style={{marginTop: 14, fontFamily: F.mono, fontWeight: 500, fontSize: 26, color: C.grey, textAlign: 'center', opacity: on(t, 0.9)}}>{scene.sub}</div>
      )}
    </Center>
  );
};

/* ---------------- photograph: full-bleed Ken Burns, or a backlit print on the table ---------------- */
export const Photo: React.FC<{scene: PhotoScene}> = ({scene}) => {
  const {t, dur, layout, episode} = useBeat();
  const src = epFile(episode, scene.src);
  const [z0, z1] = scene.zoom ?? [1.04, 1.16];
  const [fx, fy] = scene.focus ?? [0.5, 0.45];
  const p = seg(t, 0, dur + 0.4);
  if ((scene.mode ?? 'full') === 'full') {
    const z = mix(z0, z1, p);
    return (
      <AbsoluteFill style={{opacity: on(t, 0, 0.35)}}>
        <Img
          src={src}
          style={{
            position: 'absolute',
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            objectPosition: `${fx * 100}% ${fy * 100}%`,
            transform: `scale(${z})`,
            transformOrigin: `${fx * 100}% ${fy * 100}%`,
            filter: 'saturate(0.85) contrast(1.05)',
          }}
        />
        <AbsoluteFill style={{background: 'rgba(11,14,20,0.18)'}} />
        <Scrim layout={layout} />
        {scene.label && <PrintLabel label={scene.label} sub={scene.sub} k={on(t, 0.5)} floating />}
      </AbsoluteFill>
    );
  }
  const short = layout.format === 'short';
  const k = on(t, 0, 0.5);
  const maxW = short ? 640 : 820;
  const maxH = short ? 520 : 520;
  return (
    <Center>
      <div
        style={{
          transform: `translateY(${40 * (1 - k)}px) rotate(${mix(-2.5, -1, k)}deg) scale(${mix(1, 1.04, p)})`,
          opacity: k,
          background: C.paper,
          padding: 12,
          paddingBottom: scene.label ? 0 : 12,
          boxShadow: '0 0 60px rgba(190,214,245,0.35), 0 20px 50px rgba(0,0,0,0.6)',
        }}
      >
        <Img src={src} style={{display: 'block', maxWidth: maxW, maxHeight: maxH, objectFit: 'contain', filter: 'contrast(1.04)'}} />
        {scene.label && <PrintLabel label={scene.label} sub={scene.sub} k={1} />}
      </div>
    </Center>
  );
};

const PrintLabel: React.FC<{label: string; sub?: string; k: number; floating?: boolean}> = ({label, sub, k, floating}) => {
  const {layout} = useBeat();
  const inner = (
    <div style={{textAlign: 'center', padding: floating ? '12px 22px' : '10px 8px 12px', opacity: k}}>
      <div style={{fontFamily: floating ? F.sans : F.mono, fontWeight: floating ? 800 : 600, fontSize: floating ? 40 : 22, color: floating ? C.ink : C.bg, letterSpacing: floating ? 0 : 0.5}}>{label}</div>
      {sub && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: floating ? 22 : 18, color: floating ? C.amber : C.red, marginTop: 4}}>{sub}</div>}
    </div>
  );
  if (!floating) return inner;
  const {content} = layout;
  return (
    <div style={{position: 'absolute', left: content.x + content.w / 2, top: content.y + content.h - 40, transform: 'translate(-50%, -100%)', background: C.plate, borderRadius: 4}}>
      {inner}
    </div>
  );
};

/* ---------------- dossier: a person's print, name, years and a few facts ---------------- */
export const Dossier: React.FC<{scene: DossierScene}> = ({scene}) => {
  const {t, layout, episode} = useBeat();
  const short = layout.format === 'short';
  const k = on(t, 0, 0.45);
  const cw = short ? 270 : 300, ch = short ? 330 : 360;
  return (
    <Center style={{flexDirection: 'row', gap: short ? 34 : 70, justifyContent: scene.facts?.length ? 'flex-start' : 'center', paddingLeft: scene.facts?.length ? (short ? 10 : 230) : 0}}>
      <div style={{flexShrink: 0, background: C.paper, padding: 10, transform: `rotate(${mix(-4, -2, k)}deg) translateY(${30 * (1 - k)}px)`, opacity: k, boxShadow: '0 0 50px rgba(190,214,245,0.3), 0 18px 40px rgba(0,0,0,0.6)'}}>
        <Img src={epFile(episode, scene.src)} style={{display: 'block', width: cw, height: ch, objectFit: 'cover', filter: 'grayscale(0.2) contrast(1.05)'}} />
        <div style={{textAlign: 'center', padding: '10px 4px 6px', width: cw}}>
          <div style={{fontFamily: F.sans, fontWeight: 800, fontSize: 28, color: C.bg, lineHeight: 1.05}}>{scene.name.toUpperCase()}</div>
          {scene.years && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 22, color: C.red, marginTop: 4}}>{scene.years}</div>}
        </div>
      </div>
      {scene.facts && scene.facts.length > 0 && (
        <div style={{display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start', maxWidth: short ? 440 : 560}}>
          {scene.facts.slice(0, 4).map((f, i) => {
            const q = on(t, 0.6 + i * 0.45);
            return (
              <div key={i} style={{opacity: q, transform: `translateX(${-20 * (1 - q)}px)`, fontFamily: F.mono, fontWeight: 600, fontSize: short ? 26 : 30, lineHeight: 1.25, color: i === 0 ? C.amber : C.ink, background: C.plate, padding: '4px 14px'}}>
                {f}
              </div>
            );
          })}
        </div>
      )}
    </Center>
  );
};

/* ---------------- bars: compare a few quantities ---------------- */
export const Bars: React.FC<{scene: BarsScene}> = ({scene}) => {
  const {t, dur, at, layout} = useBeat();
  const short = layout.format === 'short';
  const full = short ? 600 : 1000;
  const max = scene.max ?? Math.max(...scene.items.map((i) => i.value));
  return (
    <Center style={{alignItems: 'flex-start', paddingLeft: short ? 70 : 200}}>
      {scene.title && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 24, color: C.ink, marginBottom: 18, opacity: on(t, 0.1)}}>{scene.title.toUpperCase()}</div>}
      {scene.items.map((it, i) => {
        const t0 = at(it.at, 0.3 + (i * Math.max(dur - 1.2, 1)) / scene.items.length * 0.7);
        const k = eo(seg(t, t0, t0 + 0.7));
        const col = it.dim ? C.greyDim : i === scene.items.length - 1 ? C.amber : '#E8925A';
        return (
          <div key={i} style={{marginBottom: 22, opacity: on(t, t0 - 0.05, 0.2)}}>
            <div style={{height: short ? 70 : 64, width: full * (it.value / max) * k, background: `linear-gradient(90deg, ${C.amberDeep}, ${col})`, opacity: it.dim ? 0.6 : 1}} />
            <div style={{display: 'flex', alignItems: 'baseline', gap: 18, marginTop: 8}}>
              <span style={{fontFamily: F.sans, fontWeight: 800, fontSize: short ? 40 : 38, color: it.dim ? C.grey : col}}>{it.label}</span>
              {it.note && <span style={{fontFamily: F.mono, fontWeight: 500, fontSize: 21, color: C.grey}}>{it.note.toUpperCase()}</span>}
            </div>
          </div>
        );
      })}
    </Center>
  );
};

/* ---------------- quote ---------------- */
export const Quote: React.FC<{scene: QuoteScene}> = ({scene}) => {
  const {t, at, layout} = useBeat();
  const short = layout.format === 'short';
  const words = scene.text.split(' ');
  const t0 = at(scene.at, 0.15);
  const whoT = scene.at === undefined ? 0.4 + words.length * 0.05 : 0.2;
  return (
    <Center style={{alignItems: 'flex-start', padding: short ? '0 30px' : '0 120px'}}>
      <div style={{fontFamily: F.serif, fontWeight: 700, fontSize: 160, lineHeight: 0.6, color: C.amber, opacity: on(t, 0, 0.3), height: 70}}>“</div>
      <div style={{fontFamily: F.serif, fontStyle: 'italic', fontWeight: 500, fontSize: short ? 54 : 58, lineHeight: 1.22, color: C.ink}}>
        {words.map((w, i) => (
          <span key={i} style={{opacity: on(t, t0 + i * 0.05, 0.25)}}>
            {w}{' '}
          </span>
        ))}
      </div>
      <div style={{marginTop: 30, fontFamily: F.mono, fontWeight: 600, fontSize: 26, color: C.amber, opacity: on(t, whoT)}}>
        — {scene.who.toUpperCase()}
        {scene.when ? `, ${scene.when}` : ''}
      </div>
    </Center>
  );
};

/* ---------------- two cards: either/or, then/now, claim/fact ---------------- */
export const Versus: React.FC<{scene: VersusScene}> = ({scene}) => {
  const {t, at, layout} = useBeat();
  const short = layout.format === 'short';
  const tr = at(scene.at, 1.2);
  const cardW = short ? 330 : 520;
  // shrink the type so the longest line fits the card (Archivo caps ≈ 0.66 em per character)
  const longest = Math.max(...[...scene.left.lines, ...scene.right.lines].map((l) => l.length), 1);
  const size = Math.min(short ? 38 : 46, ((cardW - 48) / longest) / 0.66);
  const card = (c: VersusScene['left'], col: string, k: number) => (
    <div style={{opacity: k, transform: `translateY(${30 * (1 - k)}px)`, width: cardW, minHeight: short ? 210 : 240, border: `3px solid ${col}`, background: 'rgba(11,14,20,0.86)', padding: '22px 24px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between'}}>
      <div style={{fontFamily: F.sans, fontWeight: 800, fontSize: size, lineHeight: 1.08, color: C.ink, whiteSpace: 'nowrap'}}>
        {c.lines.map((l, i) => (
          <div key={i}>{l.toUpperCase()}</div>
        ))}
      </div>
      {c.foot && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 21, color: col, marginTop: 14}}>{c.foot.toUpperCase()}</div>}
    </div>
  );
  return (
    <Center>
      {scene.title && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 26, color: C.grey, marginBottom: 26, opacity: on(t, 0.1)}}>{scene.title.toUpperCase()}</div>}
      <div style={{display: 'flex', gap: short ? 26 : 60}}>
        {card(scene.left, C.amber, on(t, 0.2, 0.45))}
        {card(scene.right, '#8E99A8', on(t, tr, 0.45))}
      </div>
    </Center>
  );
};

/* ---------------- timeline: years drawn in ink ---------------- */
export const Timeline: React.FC<{scene: TimelineScene}> = ({scene}) => {
  const {t, dur, at, layout} = useBeat();
  const short = layout.format === 'short';
  const n = scene.items.length;
  const ts = scene.items.map((it, i) => at(it.at, 0.3 + (i * Math.max(dur - 1, 1)) / n * 0.8));
  const last = ts.reduce((k, x, i) => (t >= x ? i : k), -1);
  const span = short ? 560 : 1200;
  const pos = (i: number) => (n === 1 ? 0.5 : i / (n - 1)) * span;
  const lineP = n === 1 ? 1 : clampLine(t, ts);
  return (
    <Center>
      <div style={{position: 'relative', width: short ? 600 : span, height: short ? span : 300}}>
        <div style={{position: 'absolute', background: C.amber, ...(short ? {left: 40, top: 0, width: 4, height: span * lineP} : {top: 120, left: 0, height: 4, width: span * lineP})}} />
        {scene.items.map((it, i) => {
          const q = on(t, ts[i], 0.35);
          const cur = i === last;
          const dot: React.CSSProperties = {position: 'absolute', width: cur ? 30 : 22, height: cur ? 30 : 22, borderRadius: 99, background: cur ? C.amber : C.bg, border: `4px solid ${C.amber}`, boxSizing: 'border-box', transform: 'translate(-50%,-50%)', opacity: q};
          return short ? (
            <React.Fragment key={i}>
              <div style={{...dot, left: 42, top: pos(i)}} />
              <div style={{position: 'absolute', left: 90, top: pos(i), transform: `translateY(-50%) translateX(${-14 * (1 - q)}px)`, opacity: q * (cur ? 1 : 0.6)}}>
                <div style={{fontFamily: F.sans, fontWeight: 900, fontSize: 46, color: C.amber, lineHeight: 1}}>{it.year}</div>
                <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 24, color: C.ink, marginTop: 4}}>{it.label.toUpperCase()}</div>
              </div>
            </React.Fragment>
          ) : (
            <React.Fragment key={i}>
              <div style={{...dot, left: pos(i), top: 122}} />
              <div style={{position: 'absolute', left: pos(i), top: 160, transform: `translateX(-50%) translateY(${-10 * (1 - q)}px)`, textAlign: 'center', opacity: q * (cur ? 1 : 0.6), width: 280}}>
                <div style={{fontFamily: F.sans, fontWeight: 900, fontSize: 48, color: C.amber}}>{it.year}</div>
                <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 22, color: C.ink, marginTop: 4}}>{it.label.toUpperCase()}</div>
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </Center>
  );
};
const clampLine = (t: number, ts: number[]) => {
  const n = ts.length;
  for (let i = n - 1; i >= 0; i--) if (t >= ts[i]) return i === n - 1 ? 1 : (i + eo(seg(t, ts[i], ts[i + 1]))) / (n - 1);
  return 0;
};

/* ---------------- b-roll clip (Veo / archive film). AI clips carry a small label. ---------------- */
export const Broll: React.FC<{scene: BrollScene; aiTag: string; reconTag: string}> = ({scene, aiTag, reconTag}) => {
  const {t, layout, episode} = useBeat();
  const {fps} = useVideoConfig();
  const recon = !!episode.assets?.[scene.src]?.recon;
  const isAi = scene.ai ?? episode.assets?.[scene.src]?.ai ?? false;
  // a reconstruction is drawn per format and timed to this beat (scripts/lib/recon.ts)
  const src = recon ? staticFile(`ep/video/recon-${scene.src}-${layout.format}.mp4`) : epFile(episode, scene.src);
  return (
    <AbsoluteFill style={{opacity: on(t, 0, 0.3)}}>
      <OffthreadVideo src={src} muted={!scene.hold} startFrom={Math.round((scene.start ?? 0) * fps)} style={{width: '100%', height: '100%', objectFit: 'cover'}} />
      {!recon && <AbsoluteFill style={{background: 'rgba(11,14,20,0.22)'}} />}
      <Scrim layout={layout} a={recon ? 0.3 : 0.9} />
      {(isAi || recon) && (
        <div style={{position: 'absolute', right: layout.format === 'short' ? 150 : 60, top: layout.format === 'short' ? 400 : 140, fontFamily: F.mono, fontWeight: 500, fontSize: 18, color: 'rgba(236,230,216,0.75)', background: 'rgba(10,12,17,0.6)', padding: '3px 8px'}}>
          {recon ? reconTag : aiTag}
        </div>
      )}
      {scene.label && <PrintLabel label={scene.label} k={on(t, 0.4)} floating />}
      {(scene.heard ?? []).filter((h) => t >= h.from && t < h.to).map((h) => (
        <div key={h.from} style={{position: 'absolute', left: '10%', right: '10%', top: layout.content.y + layout.content.h, textAlign: 'center', fontFamily: F.sans, fontWeight: 800, fontSize: 56, lineHeight: 1.15, color: C.ink, textShadow: '0 2px 14px rgba(0,0,0,0.9)'}}>{`“${h.text}”`}</div>
      ))}
    </AbsoluteFill>
  );
};

/* ---------------- chapter / title card ---------------- */
export const Title: React.FC<{scene: TitleScene}> = ({scene}) => {
  const {t, layout} = useBeat();
  const short = layout.format === 'short';
  return (
    <Center>
      {scene.kicker && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 28, color: C.amber, opacity: on(t, 0.05), marginBottom: 18}}>{scene.kicker.toUpperCase()}</div>}
      <div style={{fontFamily: F.sans, fontWeight: 900, fontSize: short ? 84 : 110, lineHeight: 1, color: C.ink, textAlign: 'center', opacity: on(t, 0.2, 0.5), transform: `translateY(${24 * (1 - on(t, 0.2, 0.5))}px)`}}>
        {scene.title.toUpperCase()}
      </div>
      <div style={{width: 240 * on(t, 0.5, 0.6), height: 4, background: C.amber, marginTop: 28}} />
    </Center>
  );
};
