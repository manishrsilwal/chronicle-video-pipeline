import React from 'react';
import {AbsoluteFill, Audio, Img, OffthreadVideo, staticFile, useVideoConfig} from 'remotion';
import {C, F} from '../theme';
import {epFile, eo, io, mix, norm, on, runAt, seg, useBeat} from '../anim';
import {Scrim} from '../components/chrome';
import {LEAD} from '../timeline';
import type {At} from '../types';
import type {BarsScene, BigText, BrollScene, CountScene, DocScene, DossierScene, NameTag, PhotoScene, QuoteScene, TimelineScene, TitleScene, VersusScene} from '../types';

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

/** the muted look: near-greyscale pictures, so the accent colour marks the one thing to look at */
const mono = (keep?: boolean) => `saturate(${keep ? 0.6 : 0.12}) contrast(1.06) brightness(0.9)`;
/** pictures inside a beat, and every picture in the muted look, cut in hard; the older look fades each one up */
const useCut = (t: number, d: number) => {
  const {episode, offset, layout, index} = useBeat();
  // the picture is there on the first frame when an opening line stands over it
  const opens = layout.format === 'short' && !!episode.opener && index === 0;
  return episode.look === 'mono' || offset !== undefined || opens ? 1 : on(t, 0, d);
};

/** a text cued on a spoken word starts LEAD early, as a cut does, so it is readable as the word begins */
const cue = (at: (q: At | undefined, f: number) => number, q: At | undefined, fallback: number) => at(q, fallback) - (typeof q === 'string' ? LEAD : 0);

/** a few large words over the picture, which darkens as they land */
const Big: React.FC<{big?: BigText}> = ({big}) => {
  const {t, at, layout, clear} = useBeat();
  if (!big?.text || clear <= 0) return null;
  const short = layout.format === 'short';
  const t0 = cue(at, big.at, 0.15), k = on(t, t0, 0.35) * clear;
  if (big.title) {
    const w = short ? 860 : 1500, slow = eo(seg(t, t0, t0 + 1.4)) * clear;
    return (
      <>
        <AbsoluteFill style={{background: 'radial-gradient(ellipse at center, rgba(6,9,14,0.55), rgba(6,9,14,0.3) 70%)', opacity: k}} />
        <div style={{position: 'absolute', left: 0, right: 0, top: '50%', transform: `translateY(-50%) scale(${1 + Math.max(0, t - t0) * 0.005})`, textAlign: 'center', fontFamily: F.sans, color: '#fff', opacity: slow, textShadow: '0 4px 50px rgba(0,0,0,0.8)'}}>
          {big.over && <div style={{fontWeight: 700, fontSize: short ? 30 : 36, letterSpacing: '0.3em', marginRight: '-0.3em', marginBottom: 26, color: C.amber, opacity: on(t, t0 + 0.3, 0.6)}}>{big.over.toUpperCase()}</div>}
          <div style={{fontWeight: 850, fontSize: Math.min(short ? 120 : 190, w / (big.text.length * 0.8)), lineHeight: 1, letterSpacing: `${mix(0.02, 0.1, slow)}em`, marginRight: '-0.1em'}}>{big.text.toUpperCase()}</div>
          <div style={{width: 420 * slow, height: 4, background: C.amber, margin: '34px auto 30px'}} />
          {big.small && <div style={{fontWeight: 600, fontSize: short ? 34 : 44, letterSpacing: '0.18em', marginRight: '-0.18em', opacity: on(t, t0 + 0.7, 0.6)}}>{big.small.toUpperCase()}</div>}
        </div>
      </>
    );
  }
  // shrink so the longest word (short) or the whole line (wide) fits; Archivo caps ≈ 0.7 em
  const n = short ? Math.max(...big.text.split(' ').map((w) => w.length)) : big.text.length;
  const size = Math.min(short ? 150 : 170, (short ? 800 : 1640) / (n * 0.7));
  return (
    <>
      <AbsoluteFill style={{background: 'rgba(6,9,14,0.6)', opacity: big.at === undefined ? clear : k}} />
      <div style={{position: 'absolute', left: short ? 120 : 100, right: short ? 140 : 100, top: short ? 720 : big.up ? 270 : 530, textAlign: 'center', fontFamily: F.sans, color: '#fff', textShadow: '0 4px 40px rgba(0,0,0,0.7)', opacity: k, transform: `translateY(-50%) scale(${1 + Math.max(0, t - t0) * 0.006})`}}>
        {big.small && <div style={{fontWeight: 600, fontSize: short ? 38 : 50, letterSpacing: short ? 5 : 9, marginBottom: 14}}>{big.small.toUpperCase()}</div>}
        <div style={{fontWeight: 850, fontSize: size, lineHeight: 1, letterSpacing: -2, color: big.accent ? C.amber : '#fff'}}>{big.text.toUpperCase()}</div>
      </div>
    </>
  );
};

/** who this is: name and role, lower left; under the picture when an old film is framed on black. Long videos only: on a Short the caption shows the name (NameCard) */
const Tag: React.FC<{tag?: NameTag; film?: boolean}> = ({tag, film}) => {
  const {t, at, layout} = useBeat();
  if (!tag || layout.format === 'short') return null;
  const t0 = cue(at, tag.at, 0.2), k = on(t, t0, 0.4) * (tag.out === undefined ? 1 : 1 - on(t, cue(at, tag.out, 1e9), 0.3));
  return (
    <>
      {!film && <AbsoluteFill style={{background: 'linear-gradient(transparent 62%, rgba(6,9,14,0.85))', opacity: k}} />}
      <div style={{position: 'absolute', left: film ? FILM.x : 100, top: film ? FILM.y + FILM.h + 24 : 775, display: 'flex', gap: 24, opacity: k}}>
        <div style={{width: 8, background: C.amber, transform: `scaleY(${io(seg(t, t0, t0 + 0.4))})`}} />
        <div style={{transform: `translateX(${-24 * (1 - k)}px)`, fontFamily: F.sans, textShadow: '0 2px 18px rgba(0,0,0,0.8)'}}>
          <div style={{fontWeight: 850, fontSize: 72, lineHeight: 1, letterSpacing: -1, wordSpacing: '0.18em', color: '#fff'}}>{tag.name.toUpperCase()}</div>
          {tag.role && <div style={{fontWeight: 600, fontSize: 32, marginTop: 10, color: C.ink}}>{tag.role}</div>}
        </div>
      </div>
    </>
  );
};

const fmt = (v: number, d = 0) => v.toLocaleString('en-US', {minimumFractionDigits: d, maximumFractionDigits: d});

/* ---------------- big number ---------------- */
/** a darkened picture behind a card (count, timeline) */
const Behind: React.FC<{src?: string; focus?: [number, number]; zoom?: [number, number]; children: React.ReactNode}> = ({src, focus, zoom, children}) =>
  !src ? <>{children}</> : (
    <AbsoluteFill>
      <Photo scene={{type: 'photo', src, mode: 'full', focus, zoom: zoom ?? [1.02, 1.14]}} />
      <AbsoluteFill style={{background: 'rgba(11,14,20,0.74)'}} />
      {children}
    </AbsoluteFill>
  );

export const Count: React.FC<{scene: CountScene}> = ({scene}) => (
  <Behind src={scene.src} focus={scene.focus} zoom={scene.zoom}>
    <CountCard scene={scene} />
  </Behind>
);
const CountCard: React.FC<{scene: CountScene}> = ({scene}) => {
  const {t, dur, layout} = useBeat();
  const k = io(seg(t, 0.15, Math.min(1.6, dur * 0.5)));
  const v = scene.plain ? scene.value : mix(scene.from ?? 0, scene.value, k);
  const size = layout.format === 'short' ? 230 : 250;
  return (
    <Center>
      <div style={{fontFamily: F.sans, fontWeight: 900, fontSize: size, lineHeight: 0.9, color: scene.plain ? '#fff' : C.amber, fontVariantNumeric: 'tabular-nums', letterSpacing: -4, opacity: on(t, 0, 0.3)}}>
        {scene.prefix ?? ''}
        {fmt(v, scene.decimals ?? 0)}
        {scene.suffix ?? ''}
      </div>
      <div style={{marginTop: 26, fontFamily: F.sans, fontWeight: 800, fontSize: 50, color: C.ink, textAlign: 'center', opacity: on(t, 0.5), transform: `translateY(${20 * (1 - on(t, 0.5))}px)`}}>
        {scene.label.toUpperCase()}
      </div>
      {scene.sub && (
        <div style={{marginTop: 14, fontFamily: F.mono, fontWeight: 500, fontSize: layout.format === 'short' ? 36 : 26, color: C.grey, textAlign: 'center', opacity: on(t, 0.9)}}>{scene.sub}</div>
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
  const cut = useCut(t, 0.35), muted = episode.look === 'mono';
  if ((scene.mode ?? 'full') === 'full') {
    const z = mix(z0, z1, p);
    return (
      <AbsoluteFill style={{opacity: cut, overflow: 'hidden'}}>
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
            filter: muted ? mono(scene.color) : 'saturate(0.85) contrast(1.05)',
          }}
        />
        {scene.ring && layout.format === 'wide' && (
          <svg viewBox="0 0 1920 1080" style={{position: 'absolute', inset: 0, transform: `scale(${z})`, transformOrigin: `${fx * 100}% ${fy * 100}%`}}>
            <ellipse cx={scene.ring[0] * 1920} cy={scene.ring[1] * 1080} rx={scene.ring[2] * 1920} ry={scene.ring[3] * 1080} fill="none" stroke={C.amber} strokeWidth={8 / z} strokeLinecap="round" pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - io(seg(t, 0.15, 0.75))} transform={`rotate(-4 ${scene.ring[0] * 1920} ${scene.ring[1] * 1080})`} />
          </svg>
        )}
        {!muted && <AbsoluteFill style={{background: 'rgba(11,14,20,0.18)'}} />}
        {!muted && <Scrim layout={layout} />}
        <Big big={scene.big} />
        <Tag tag={scene.tag} />
        {scene.label && <PrintLabel label={scene.label} sub={scene.sub} k={muted ? 1 : on(t, 0.5)} floating />}
      </AbsoluteFill>
    );
  }
  const short = layout.format === 'short';
  // a print inside a beat cuts in hard like any other picture (its 0.5 s rise left a near-empty frame between two portraits)
  const k = useCut(t, 0.5) === 1 ? 1 : on(t, 0, 0.5);
  // a wide print fills about 70% of the frame height so it reads on a phone; a hard picture stays small
  const maxW = short ? 640 : scene.small ? 820 : scene.tag ? 900 : 1240;
  const maxH = short && scene.label ? 410 : short || scene.small ? 520 : 760;
  // a name plate sits lower left: move a wide print to the right so the plate never covers the print or its caption
  const dx = !short && scene.tag ? 470 : 0;
  const print = (
    <Center>
      <div
        style={{
          transform: `translateX(${dx}px) translateY(${40 * (1 - k)}px) rotate(${mix(-2.5, -1, k)}deg) scale(${mix(1, 1.04, p)})`,
          opacity: k,
          background: C.paper,
          padding: 12,
          paddingBottom: scene.label ? 0 : 12,
          boxShadow: '0 0 60px rgba(190,214,245,0.35), 0 20px 50px rgba(0,0,0,0.6)',
        }}
      >
        <Img src={src} style={{display: 'block', maxWidth: maxW, maxHeight: maxH, objectFit: 'contain', filter: 'contrast(1.04)'}} />
        {/* the caption wraps under the picture; it must not widen the card */}
        {scene.label && <div style={short ? undefined : {width: 0, minWidth: '100%'}}><PrintLabel label={scene.label} sub={scene.sub} k={1} /></div>}
      </div>
    </Center>
  );
  // a print carries its focus words and name plate too (they were silently dropped before)
  return scene.big || scene.tag ? (
    <AbsoluteFill>
      {print}
      <Big big={scene.big} />
      <Tag tag={scene.tag} />
    </AbsoluteFill>
  ) : (
    print
  );
};

/** a Short's small print: where the picture comes from, or that it is drawn */
const SOURCE: React.CSSProperties = {position: 'absolute', right: 180, maxWidth: 800, textAlign: 'right', fontFamily: F.mono, fontWeight: 600, fontSize: 25, color: C.ink, textShadow: '0 0 4px rgba(0,0,0,0.9), 0 1px 12px rgba(0,0,0,0.9)'};

const PrintLabel: React.FC<{label: string; sub?: string; k: number; floating?: boolean; inset?: {x: number; y: number}}> = ({label, sub, k, floating, inset}) => {
  const {layout, episode, clear} = useBeat();
  const short = layout.format === 'short';
  const inner = (
    <div style={{textAlign: 'center', padding: floating ? '12px 22px' : '10px 8px 12px', opacity: k}}>
      <div style={{fontFamily: floating ? F.sans : F.mono, fontWeight: floating ? 800 : 600, fontSize: floating ? 40 : short ? 34 : 22, lineHeight: short ? 1.15 : undefined, textWrap: short ? 'balance' : undefined, color: floating ? C.ink : C.bg, letterSpacing: floating ? 0 : 0.5}}>{label}</div>
      {sub && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 30 : floating ? 22 : 18, color: floating ? C.amber : C.red, marginTop: 4}}>{sub}</div>}
    </div>
  );
  if (!floating) return inner;
  const {content} = layout;
  // the muted look keeps the caption small and in the corner, so it doesn't compete with the picture
  if (episode.look === 'mono' && layout.format === 'wide')
    return <div style={{position: 'absolute', left: inset?.x ?? 84, bottom: inset?.y ?? 70, padding: '9px 16px', background: C.plate, fontFamily: F.mono, fontWeight: 600, fontSize: 25, letterSpacing: 1.2, color: C.ink, opacity: k}}>{[label, sub].filter(Boolean).join(' · ').toUpperCase()}</div>;
  // on a Short the middle belongs to the captions: the source stands small at the lower right, just left of the app's buttons (the last 160 px)
  if (short) return <div style={{...SOURCE, top: 1366, opacity: 0.8 * k * clear}}>{[label, sub].filter(Boolean).join(' · ')}</div>;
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
          <div style={{fontFamily: F.sans, fontWeight: 800, fontSize: short ? 36 : 28, color: C.bg, lineHeight: 1.05}}>{scene.name.toUpperCase()}</div>
          {scene.years && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 32 : 22, color: C.red, marginTop: 4}}>{scene.years}</div>}
        </div>
      </div>
      {scene.facts && scene.facts.length > 0 && (
        <div style={{display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start', maxWidth: short ? 440 : 560}}>
          {scene.facts.slice(0, 4).map((f, i) => {
            const q = on(t, 0.6 + i * 0.45);
            return (
              <div key={i} style={{opacity: q, transform: `translateX(${-20 * (1 - q)}px)`, fontFamily: F.mono, fontWeight: 600, fontSize: short ? 36 : 30, lineHeight: 1.25, color: i === 0 ? C.amber : C.ink, background: C.plate, padding: '4px 14px'}}>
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
      {scene.title && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 36 : 24, color: C.ink, marginBottom: 18, opacity: on(t, 0.1)}}>{scene.title.toUpperCase()}</div>}
      {scene.items.map((it, i) => {
        const t0 = at(it.at, 0.3 + (i * Math.max(dur - 1.2, 1)) / scene.items.length * 0.7);
        const k = eo(seg(t, t0, t0 + 0.7));
        const col = it.dim ? C.greyDim : i === scene.items.length - 1 ? C.amber : '#E8925A';
        return (
          <div key={i} style={{marginBottom: 22, opacity: on(t, t0 - 0.05, 0.2)}}>
            <div style={{height: short ? (scene.items.length > 3 ? 40 : 66) : 64, width: full * (it.value / max) * k, background: `linear-gradient(90deg, ${C.amberDeep}, ${col})`, opacity: it.dim ? 0.6 : 1}} />
            <div style={{display: 'flex', alignItems: 'baseline', gap: 18, marginTop: 8, whiteSpace: short ? 'nowrap' : undefined}}>
              <span style={{fontFamily: F.sans, fontWeight: 800, fontSize: short ? 48 : 38, color: it.dim ? C.grey : col}}>{it.label}</span>
              {it.note && <span style={{fontFamily: F.mono, fontWeight: 500, fontSize: short ? 34 : 21, color: C.grey}}>{it.note.toUpperCase()}</span>}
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
          // the whole quote is there, dim, from the first frame; each word lights up as it is spoken, so the card is never empty
          <span key={i} style={{opacity: 0.28 + 0.72 * on(t, t0 + i * 0.05, 0.25)}}>
            {w}{' '}
          </span>
        ))}
      </div>
      <div style={{marginTop: 30, fontFamily: F.mono, fontWeight: 600, fontSize: short ? 36 : 26, color: C.amber, opacity: on(t, whoT)}}>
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
  // each card can land on its own spoken word: left.at (default: at once), right.at (default: the scene's at)
  const tl = scene.left.at === undefined ? undefined : cue(at, scene.left.at, 0);
  const tr = cue(at, scene.right.at ?? scene.at, 1.2);
  const cardW = short ? 387 : 600;
  // shrink the type so the longest line fits the card (Archivo caps ≈ 0.66 em per character); a wide card's short lines read at a glance
  const longest = Math.max(...[...scene.left.lines, ...scene.right.lines].map((l) => l.length), 1);
  const size = Math.min(short ? 46 : 66, ((cardW - 48) / longest) / 0.66);
  const card = (c: VersusScene['left'], col: string, k: number) => (
    <div style={{opacity: k, transform: `translateY(${30 * (1 - k)}px)`, width: cardW, minHeight: short ? 210 : 240, border: `3px solid ${col}`, background: 'rgba(11,14,20,0.86)', padding: '22px 24px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between'}}>
      <div style={{fontFamily: F.sans, fontWeight: 800, fontSize: size, lineHeight: 1.08, color: C.ink, whiteSpace: 'nowrap'}}>
        {c.lines.map((l, i) => (
          <div key={i}>{l.toUpperCase()}</div>
        ))}
      </div>
      {c.foot && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 32 : 21, color: col, marginTop: 14}}>{c.foot.toUpperCase()}</div>}
    </div>
  );
  // over a picture the first card is in by 0.3 s: an opening frame must never be a lone card on black
  const k0 = tl !== undefined ? on(t, Math.max(0, tl), 0.45) : scene.src ? on(t, 0, 0.3) : on(t, 0.2, 0.45);
  const cards = (
    <Center>
      {scene.title && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 38 : 26, color: C.grey, marginBottom: 26, opacity: on(t, 0.1)}}>{scene.title.toUpperCase()}</div>}
      <div style={{display: 'flex', gap: short ? 26 : 60}}>
        {card(scene.left, C.amber, k0)}
        {card(scene.right, '#8E99A8', on(t, tr, 0.45))}
      </div>
    </Center>
  );
  if (!scene.src) return cards;
  return (
    <AbsoluteFill>
      <Photo scene={{type: 'photo', src: scene.src, mode: 'full', focus: scene.focus, zoom: scene.zoom ?? [1.02, 1.18]}} />
      <AbsoluteFill style={{background: 'linear-gradient(180deg, rgba(11,14,20,0.25) 0%, rgba(11,14,20,0.55) 45%, rgba(11,14,20,0.75) 100%)'}} />
      {/* the cards sit low so the face stays seen; on a Short just above the captions, clear of the app's text below */}
      <AbsoluteFill style={{justifyContent: 'flex-end', alignItems: 'center', paddingBottom: short ? 790 : 64}}>
        {scene.title && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 38 : 26, color: C.ink, marginBottom: 26, opacity: on(t, 0.1)}}>{scene.title.toUpperCase()}</div>}
        <div style={{display: 'flex', gap: short ? 26 : 60}}>
          {card(scene.left, C.amber, k0)}
          {card(scene.right, '#8E99A8', on(t, tr, 0.45))}
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

/* ---------------- timeline: years drawn in ink ---------------- */
export const Timeline: React.FC<{scene: TimelineScene}> = ({scene}) => (
  <Behind src={scene.src} focus={scene.focus} zoom={scene.zoom}>
    <TimelineCard scene={scene} />
  </Behind>
);
const TimelineCard: React.FC<{scene: TimelineScene}> = ({scene}) => {
  const {t, dur, at, layout} = useBeat();
  const short = layout.format === 'short';
  const n = scene.items.length;
  const ts = scene.items.map((it, i) => at(it.at, 0.3 + (i * Math.max(dur - 1, 1)) / n * 0.8));
  const last = ts.reduce((k, x, i) => (t >= x ? i : k), -1);
  const span = short ? 440 : 1200;
  const pos = (i: number) => (n === 1 ? 0.5 : i / (n - 1)) * span;
  const lineP = n === 1 ? 1 : clampLine(t, ts);
  return (
    <Center style={short ? {top: layout.content.y + 30} : undefined}>
      <div style={{position: 'relative', width: short ? 760 : span, height: short ? span : 300}}>
        <div style={{position: 'absolute', background: C.amber, ...(short ? {left: 40, top: 0, width: 4, height: span * lineP} : {top: 120, left: 0, height: 4, width: span * lineP})}} />
        {scene.items.map((it, i) => {
          const q = on(t, ts[i], 0.35);
          const cur = i === last;
          const dot: React.CSSProperties = {position: 'absolute', width: cur ? 30 : 22, height: cur ? 30 : 22, borderRadius: 99, background: cur ? C.amber : C.bg, border: `4px solid ${C.amber}`, boxSizing: 'border-box', transform: 'translate(-50%,-50%)', opacity: q};
          return short ? (
            <React.Fragment key={i}>
              <div style={{...dot, left: 42, top: pos(i)}} />
              <div style={{position: 'absolute', left: 90, top: pos(i), transform: `translateY(-50%) translateX(${-14 * (1 - q)}px)`, opacity: q * (cur ? 1 : 0.6)}}>
                <div style={{fontFamily: F.sans, fontWeight: 900, fontSize: 54, color: C.amber, lineHeight: 1}}>{it.year}</div>
                <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 38, lineHeight: 1.1, whiteSpace: 'nowrap', color: C.ink, marginTop: 4}}>{it.label.toUpperCase()}</div>
              </div>
            </React.Fragment>
          ) : (
            <React.Fragment key={i}>
              <div style={{...dot, left: pos(i), top: 122}} />
              <div style={{position: 'absolute', left: pos(i), top: 160, transform: `translateX(-50%) translateY(${-10 * (1 - q)}px)`, textAlign: 'center', opacity: q * (cur ? 1 : 0.7), width: 380}}>
                <div style={{fontFamily: F.sans, fontWeight: 900, fontSize: 56, color: C.amber, whiteSpace: 'nowrap'}}>{it.year}</div>
                <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 34, lineHeight: 1.15, color: C.ink, marginTop: 6}}>{it.label.toUpperCase()}</div>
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

const FILM = {x: 395, y: 48, w: 1130, h: 850};

/* ---------------- b-roll clip (Veo / archive film). AI clips carry a small label. ---------------- */
export const Broll: React.FC<{scene: BrollScene; aiTag: string; reconTag: string}> = ({scene, aiTag, reconTag}) => {
  const {t, dur, layout, episode, offset} = useBeat();
  const {fps} = useVideoConfig();
  const recon = !!episode.assets?.[scene.src]?.recon;
  const mark = recon && !episode.assets?.[scene.src]?.recon?.print; // a real photo on the table is not a reconstruction
  const isAi = scene.ai ?? episode.assets?.[scene.src]?.ai ?? false;
  // a reconstruction is drawn per format and timed to this beat (scripts/lib/recon.ts)
  const src = recon ? staticFile(`ep/video/recon-${scene.src}-${layout.format}.mp4`) : epFile(episode, scene.src);
  const muted = episode.look === 'mono', film = !!scene.film && layout.format === 'wide' && !recon;
  const cut = useCut(t, 0.3);
  const video = (
    <OffthreadVideo
      src={src}
      muted={!scene.hold}
      // its own sound comes in and leaves softly, so it doesn't start on a cut-off word
      volume={(f) => (scene.hold ? Math.min(1, f / (0.25 * fps), Math.max(0, (scene.hold * fps - f) / (0.4 * fps))) : 0)}
      // a reconstruction runs on the beat's clock, so cutting away and back doesn't restart it
      startFrom={Math.round(((scene.start ?? 0) + (recon ? offset ?? 0 : 0)) * fps)}
      style={{width: '100%', height: '100%', objectFit: 'cover', filter: !muted || (recon && episode.assets?.[scene.src]?.recon?.red) ? undefined : recon ? 'url(#one-accent)' : film ? 'saturate(0.3) brightness(0.72) contrast(1.2)' : mono(scene.color)}}
    />
  );
  return (
    <AbsoluteFill style={{opacity: cut, background: film ? '#07090D' : undefined}}>
      {muted && recon && (
        // the reconstruction's red joins its amber, so one colour marks the thing to look at; white and blue stay
        <svg width="0" height="0" style={{position: 'absolute'}}>
          <filter id="one-accent" colorInterpolationFilters="sRGB">
            <feColorMatrix values="1 0 0 0 0  .554 -.24 .686 0 0  0 0 1 0 0  0 0 0 1 0" />
          </filter>
        </svg>
      )}
      {/* a 3D clip's own quiet sound (assets.<key>.sound): on the clip's clock, eased at the cuts */}
      {recon && episode.assets?.[scene.src]?.sound && (
        <Audio src={staticFile(`ep/${episode.assets[scene.src].sound}`)} startFrom={Math.round((offset ?? 0) * fps)} volume={(f) => Math.max(0, Math.min(1, (f + 1) / (0.12 * fps), (dur * fps - f) / (0.12 * fps)))} />
      )}
      {film ? <div style={{position: 'absolute', left: FILM.x, top: FILM.y, width: FILM.w, height: FILM.h, overflow: 'hidden'}}>{video}</div> : video}
      {!recon && !muted && <AbsoluteFill style={{background: 'rgba(11,14,20,0.22)'}} />}
      {!muted && !film && <Scrim layout={layout} a={recon ? 0.3 : 0.9} />}
      <Big big={scene.big} />
      <Tag tag={scene.tag} film={film} />
      {(isAi || mark) && (
        <div style={layout.format === 'short' ? {...SOURCE, top: 1330, opacity: 0.8} : {position: 'absolute', right: 60, top: 140, fontFamily: F.mono, fontWeight: 500, fontSize: 18, color: 'rgba(236,230,216,0.75)', background: 'rgba(10,12,17,0.6)', padding: '3px 8px'}}>
          {mark ? reconTag : aiTag}
        </div>
      )}
      {scene.label && <PrintLabel label={scene.label} k={muted ? 1 : on(t, 0.4)} floating inset={film ? {x: FILM.x + 18, y: 1080 - FILM.y - FILM.h + 18} : undefined} />}
      {(scene.heard ?? []).filter((h) => t >= h.from && t < h.to).map((h) => (
        <div key={h.from} style={{position: 'absolute', left: '10%', right: '10%', top: film ? FILM.y + FILM.h + 26 : layout.format === 'short' ? layout.captionY - 60 : layout.content.y + layout.content.h, textAlign: 'center', fontFamily: F.sans, fontWeight: 600, fontSize: layout.format === 'short' ? 44 : scene.big?.title ? 30 : 36, lineHeight: 1.25, color: C.ink, textShadow: '0 2px 14px rgba(0,0,0,0.9)'}}>{`“${h.text}”`}</div>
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
      {scene.kicker && <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 40 : 28, color: C.amber, opacity: on(t, 0.05), marginBottom: 18}}>{scene.kicker.toUpperCase()}</div>}
      <div style={{fontFamily: F.sans, fontWeight: 900, fontSize: short ? 84 : 110, lineHeight: 1, color: C.ink, textAlign: 'center', textWrap: 'balance', opacity: on(t, 0.2, 0.5), transform: `translateY(${24 * (1 - on(t, 0.2, 0.5))}px)`}}>
        {scene.title.toUpperCase()}
      </div>
      <div style={{width: 240 * on(t, 0.5, 0.6), height: 4, background: C.amber, marginTop: 28}} />
    </Center>
  );
};

/* ---------------- a real page: the camera sits on the quoted line, a highlighter follows the voice ---------------- */
export const Doc: React.FC<{scene: DocScene}> = ({scene}) => {
  const {t, words, layout, episode} = useBeat();
  const page = episode.assets?.[scene.src]?.page;
  if (!page?.boxes?.length || !page.w || !page.h) return null;
  const {boxes, w, h, quote} = page;
  const {W, H} = layout, short = layout.format === 'short';
  // one box per quoted word; the check makes sure the narrator says them all in this beat
  const said = quote.split(/\s+/).filter((x) => norm(x)), i0 = Math.max(0, runAt(words, quote));
  const x0 = Math.min(...boxes.map((b) => b[0])), x1 = Math.max(...boxes.map((b) => b[0] + b[2]));
  const y0 = Math.min(...boxes.map((b) => b[1])), y1 = Math.max(...boxes.map((b) => b[1] + b[3]));
  const cy = short ? 720 : H / 2;
  const near = Math.min(short ? 2.6 : 3.4, (short ? 900 : 1680) / (x1 - x0), (H * 0.4) / (y1 - y0));
  const first = words[i0]?.a ?? 1;
  const s = near * mix(0.8, 1, io(seg(t, 0, Math.max(first, 0.6)))) + 0.02 * Math.max(0, t - first);
  const half = ((y1 - y0) / 2) * s, lit = half + 26, dark = half + 110;
  const shade = (a: number) => `rgba(7,9,13,${a})`;
  let k = 0;
  return (
    <AbsoluteFill style={{background: '#fff', overflow: 'hidden'}}>
      <div style={{position: 'absolute', width: w, height: h, transformOrigin: '0 0', transform: `translate(${W / 2 - ((x0 + x1) / 2) * s}px, ${cy - ((y0 + y1) / 2) * s}px) scale(${s})`}}>
        <Img src={epFile(episode, scene.src)} style={{width: w, height: h}} />
        {quote.split(/\s+/).map((x, i) => {
          const b = boxes[i];
          if (!b) return null;
          const word = norm(x) ? words[i0 + k++] : words[i0 + Math.max(0, k - 1)];
          if (!word) return null;
          const next = boxes[i + 1], same = next && Math.abs(next[1] - b[1]) < b[3] / 2;
          const end = Math.min(word.a + 0.5, k < said.length ? words[i0 + k]?.a ?? word.b : word.b);
          return <div key={i} style={{position: 'absolute', left: b[0] - (i ? 0 : 3), top: b[1] - 2, height: b[3] + 4, width: ((same ? next[0] - b[0] : b[2] + 3) + (i ? 0 : 3)) * seg(t, word.a, Math.max(end, word.a + 0.05)), background: C.amber, mixBlendMode: 'multiply'}} />;
        })}
      </div>
      <AbsoluteFill style={{background: `linear-gradient(${shade(0.95)} 0, ${shade(0.93)} ${cy - dark}px, transparent ${cy - lit}px, transparent ${cy + lit}px, ${shade(0.93)} ${cy + dark}px, ${shade(0.95)} 100%)`}} />
      {scene.label && <PrintLabel label={scene.label} k={1} floating />}
    </AbsoluteFill>
  );
};
