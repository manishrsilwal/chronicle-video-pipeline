import React from 'react';
import {AbsoluteFill, Img, random, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {brand, C, F, type Layout} from '../theme';
import {mix, on, seg, eo} from '../anim';
import {fitText} from '@remotion/layout-utils';
import type {nameCards} from '../timeline';
import type {CaptionGroup, Word} from '../types';
import {OPENER, SAFE, openerRows} from '../labels';

/** the dark "light table": slate, a soft blue glow, faint grid */
export const Table: React.FC<{layout: Layout; glow?: number}> = ({layout, glow = 1}) => {
  const {W, H, content} = layout;
  const cx = content.x + content.w / 2;
  const cy = content.y + content.h * 0.45;
  return (
    <AbsoluteFill style={{background: C.bg}}>
      <AbsoluteFill
        style={{
          background: `radial-gradient(ellipse ${Math.max(W, H) * 0.62}px ${Math.max(W, H) * 0.55}px at ${cx}px ${cy}px, rgba(62,84,116,${0.42 * glow}) 0%, rgba(30,42,62,${0.28 * glow}) 45%, rgba(11,14,20,0) 100%)`,
        }}
      />
      <AbsoluteFill
        style={{
          backgroundImage:
            'linear-gradient(rgba(160,185,220,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(160,185,220,0.045) 1px, transparent 1px)',
          backgroundSize: '80px 80px',
          backgroundPosition: '60px 80px',
        }}
      />
    </AbsoluteFill>
  );
};

/** text on a bright drawing: a thick ink outline instead of a shadow */
const INKED: React.CSSProperties = {WebkitTextStroke: '18px #17203a', paintOrder: 'stroke fill', strokeLinejoin: 'round'};

/** grain + vignette on top of everything (cheap: one tiled PNG, shifted every frame) */
export const Finish: React.FC<{layout: Layout}> = ({layout}) => {
  const f = useCurrentFrame();
  const dx = Math.floor(random('gx' + f) * 256);
  const dy = Math.floor(random('gy' + f) * 256);
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <AbsoluteFill
        style={{
          backgroundImage: `url(${staticFile('brand/grain.png')})`,
          backgroundPosition: `${dx}px ${dy}px`,
          opacity: 0.055,
          mixBlendMode: 'overlay',
        }}
      />
      <AbsoluteFill style={{background: `radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0) 55%, rgba(0,0,0,0.45) 100%)`}} />
    </AbsoluteFill>
  );
};

/** scrims so captions and headers read over photos and video */
export const Scrim: React.FC<{layout: Layout; a?: number}> = ({layout, a = 1}) => {
  const short = layout.format === 'short';
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div style={{position: 'absolute', left: 0, right: 0, top: 0, height: short ? 520 : 260, background: `linear-gradient(rgba(11,14,20,${0.6 * a}), rgba(11,14,20,0))`}} />
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: short ? 980 : 360,
          background: `linear-gradient(rgba(11,14,20,0), rgba(11,14,20,${0.72 * a}) 28%, rgba(11,14,20,${0.94 * a}))`,
        }}
      />
    </AbsoluteFill>
  );
};

export const Plate: React.FC<{children: React.ReactNode; style?: React.CSSProperties; size?: number; color?: string; font?: string; weight?: number}> = ({
  children,
  style,
  size = 30,
  color = C.amber,
  font = F.mono,
  weight = 600,
}) => (
  <span
    style={{
      display: 'inline-block',
      background: C.plate,
      color,
      fontFamily: font,
      fontWeight: weight,
      fontSize: size,
      lineHeight: 1.36,
      padding: `0 ${size * 0.43}px`,
      whiteSpace: 'nowrap',
      ...style,
    }}
  >
    {children}
  </span>
);

/** two-line amber header, slides in, leaves before the cut */
export const Header: React.FC<{layout: Layout; lines: string[]; t: number; dur: number; clear: number}> = ({layout, lines, t, dur, clear}) => {
  const k = clear * on(t, 0.05, 0.4) * (1 - seg(t, dur - 0.2, dur));
  if (k <= 0) return null;
  const short = layout.format === 'short';
  return (
    <div
      style={{
        position: 'absolute',
        top: layout.headerY,
        left: short ? 0 : layout.content.x,
        width: short ? layout.W : undefined,
        display: 'flex',
        flexDirection: 'column',
        alignItems: short ? 'center' : 'flex-start',
        opacity: k,
        transform: `translateX(${-24 * (1 - k)}px)`,
      }}
    >
      {lines.map((s, i) => (
        <Plate key={i} size={short ? Math.min(46, 820 / (Math.max(...lines.map((l) => l.length)) * 0.6 + 0.86)) : 30}>
          {s}
        </Plate>
      ))}
    </div>
  );
};

/** a Short's opening line: whole on the first frame, gone before the header and labels come in */
export const Opener: React.FC<{lines: string[]; t: number; drawn?: boolean}> = ({lines, t, drawn}) => {
  const k = 1 - seg(t, OPENER.hold, OPENER.hold + OPENER.out);
  if (k <= 0) return null;
  return (
    <AbsoluteFill style={{opacity: k}}>
      {!drawn && <AbsoluteFill style={{background: 'linear-gradient(rgba(11,14,20,0.82) 0, rgba(11,14,20,0.72) 640px, rgba(11,14,20,0) 1000px)'}} />}
      <div style={{position: 'absolute', left: 0, right: 0, top: 300, textAlign: 'center', whiteSpace: 'nowrap', fontFamily: F.sans, lineHeight: 1.04, ...(drawn ? INKED : {textShadow: '0 4px 28px rgba(0,0,0,0.85), 0 1px 4px rgba(0,0,0,0.6)'})}}>
        {lines.map((l, i) => {
          const {rows, size} = openerRows(l, i ? 84 : 136);
          return (
            <div key={i} style={{marginTop: i ? 16 : 0, fontSize: size, fontWeight: i ? 700 : 900, color: i ? (drawn ? '#fff' : C.ink) : drawn ? '#ff5a3c' : C.amber}}>
              {rows.map((r) => (
                <div key={r}>{r}</div>
              ))}
            </div>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};

/** the channel's handle badge, visible the whole video */
export const HandlePill: React.FC<{layout: Layout; handle: string; opacity?: number; drawn?: boolean}> = ({layout, handle, opacity = 1, drawn}) => {
  const {pill} = layout;
  // on a Short: small in the top left corner, out of the way of the captions
  if (layout.format === 'short')
    return (
      <div style={{position: 'absolute', left: pill.x, top: pill.y, display: 'flex', alignItems: 'center', gap: 12, opacity: 0.8 * opacity, ...(drawn && {background: '#17203a', padding: '5px 14px 5px 7px', borderRadius: 12})}}>
        <Img src={staticFile(brand.icon)} style={{width: 38, height: 38, borderRadius: 6}} />
        <span style={{fontFamily: F.mono, fontWeight: 600, fontSize: 25, color: C.ink, textShadow: '0 0 4px rgba(0,0,0,0.9), 0 1px 12px rgba(0,0,0,0.9)'}}>{handle}</span>
      </div>
    );
  const w = 358;
  const left = pill.x - w;
  return (
    <div
      style={{
        position: 'absolute',
        left,
        top: pill.y,
        width: w,
        height: 65,
        boxSizing: 'border-box',
        background: 'rgba(9,11,15,0.92)',
        border: `2px solid ${C.amber}`,
        borderRadius: 12,
        display: 'flex',
        alignItems: 'center',
        gap: 14,
        padding: '0 10px',
        opacity,
      }}
    >
      <Img src={staticFile(brand.icon)} style={{width: 46, height: 46, borderRadius: 8}} />
      <span style={{fontFamily: F.mono, fontWeight: 500, fontSize: 27.5, color: C.ink}}>{handle}</span>
    </div>
  );
};

/** a person's name in the captions' own place: first name, large surname, small role. One text on screen, never two */
const NameCard: React.FC<{layout: Layout; card: ReturnType<typeof nameCards>[number]; t: number}> = ({layout, card, t}) => {
  const parts = card.tag.name.toUpperCase().split(' '), surname = parts.pop() as string, y = layout.captionY;
  const size = Math.min(84, fitText({text: surname, withinWidth: 600, fontFamily: F.sans, fontWeight: 850}).fontSize);
  const line: React.CSSProperties = {position: 'absolute', left: 0, width: layout.W, textAlign: 'center', whiteSpace: 'nowrap', lineHeight: 1};
  return (
    <AbsoluteFill style={{fontFamily: F.sans, textShadow: '0 3px 14px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)', transform: `scale(${mix(0.94, 1, on(t, card.a, 0.12))})`, transformOrigin: `50% ${y - 60}px`}}>
      <div style={{...line, top: y - 150, fontSize: 50, fontWeight: 800, letterSpacing: 0.5, color: t < card.spoken ? C.amber : C.ink}}>{parts.join(' ')}</div>
      <div style={{...line, top: y - 96, fontSize: size, fontWeight: 850, color: t < card.spoken ? '#fff' : C.amber}}>{surname}</div>
      {card.tag.role && <div style={{...line, top: y - 6, fontSize: 36, fontWeight: 600, color: C.ink}}>{card.tag.role}</div>}
    </AbsoluteFill>
  );
};

/** word-by-word captions, current word in amber (same look as the earlier Shorts) */
export const Captions: React.FC<{layout: Layout; words: Word[]; groups: CaptionGroup[]; names: ReturnType<typeof nameCards>; t: number; drawn?: boolean}> = ({layout, words, groups, names, t, drawn}) => {
  const card = names.find((n) => t >= n.a && t < n.b);
  if (card) return <NameCard layout={layout} card={card} t={t} />;
  if (names.some((n) => t >= n.b && t < n.quiet)) return null;
  const g = groups.find((q) => t >= q.a && t < q.b);
  if (!g) return null;
  const ws = g.words.map((i) => words[i]);
  const act = ws.reduce((k, w, i) => (t >= w.a ? i : k), -1);
  const pop = on(t, g.a, 0.12);
  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        width: layout.W,
        top: layout.captionY - layout.captionSize,
        textAlign: 'center',
        fontFamily: F.sans,
        fontWeight: 800,
        fontSize: layout.captionSize,
        letterSpacing: 0.5,
        ...(drawn ? {...INKED, fontSize: 66, fontWeight: 900, top: 1340} : {textShadow: '0 3px 14px rgba(0,0,0,0.95), 0 0 2px rgba(0,0,0,0.9)'}),
        transform: `scale(${mix(0.94, 1, pop)})`,
        whiteSpace: 'nowrap',
      }}
    >
      {ws.map((w, i) => (
        <span key={i} style={{color: i === act ? (drawn ? '#ffc23d' : C.amber) : drawn ? '#fff' : C.ink, marginRight: i < ws.length - 1 ? 12 : 0}}>
          {w.w.toUpperCase()}
        </span>
      ))}
    </div>
  );
};

/** red rubber stamp: "RESULT: / EMPTY-HANDED" */
export const Stamp: React.FC<{layout: Layout; t: number; t0: number; top: string; main: string; pos?: {x: number; y: number}; clear: number}> = ({layout, t, t0, top, main, pos, clear}) => {
  const k = seg(t, t0, t0 + 0.16);
  if (k <= 0) return null;
  const s = mix(1.35, 1, eo(k));
  const {content} = layout;
  const short = layout.format === 'short';
  const big = Math.min(short ? 58 : 46, 900 / Math.max(main.length, 8));
  // a Short's larger stamp stays inside the safe zone wherever the script puts it
  const half = Math.max(top.length * 34 * 0.6, main.length * big * 0.7) / 2 + 45;
  const x = pos?.x ?? content.x + content.w / 2;
  return (
    <div
      style={{
        position: 'absolute',
        left: short ? Math.max(SAFE.x0 + half, Math.min(SAFE.x1 - half, x)) : x,
        top: pos?.y ?? content.y + content.h - (short ? 100 : 70),
        transform: `translate(-50%, -50%) rotate(-3deg) scale(${s})`,
        opacity: k * clear,
        background: 'rgba(11,14,20,0.92)',
        border: `5px solid ${C.red}`,
        borderRadius: 6,
        padding: 6,
      }}
    >
      <div style={{border: `1.5px solid ${C.red}`, borderRadius: 3, padding: '10px 28px', textAlign: 'center', whiteSpace: 'nowrap'}}>
        <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 34 : 24, color: '#E8746C'}}>{top}</div>
        <div style={{fontFamily: F.sans, fontWeight: 800, fontSize: big, color: C.redText, lineHeight: 1.1}}>{main}</div>
      </div>
    </div>
  );
};

/** small label plate used on maps and cards */
export const Tag: React.FC<{children: React.ReactNode; k: number; size?: number; color?: string; style?: React.CSSProperties}> = ({children, k, size = 32, color = C.ink, style}) =>
  k <= 0 ? null : (
    <span
      style={{
        display: 'inline-block',
        opacity: k,
        background: C.plate,
        borderRadius: 5,
        padding: `${size * 0.28}px ${size * 0.45}px`,
        fontFamily: F.sans,
        fontWeight: 800,
        fontSize: size,
        color,
        whiteSpace: 'nowrap',
        lineHeight: 1,
        ...style,
      }}
    >
      {children}
    </span>
  );

export const useFps = () => useVideoConfig().fps;
