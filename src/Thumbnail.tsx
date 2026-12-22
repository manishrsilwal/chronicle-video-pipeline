import React from 'react';
import {AbsoluteFill, Img, staticFile} from 'remotion';
import channel from '../config/channel.json';
import {epFile} from './anim';
import {brand, C, F} from './theme';
import type {Episode} from './types';

/** the photo the thumbnail uses: the episode's choice, else the first photo scene */
export const thumbSrc = (ep: Episode) => ep.thumbnail?.src ?? ep.beats.map((b) => b.scene as any).find((s) => s.type === 'photo')?.src;

/** 1280×720 YouTube thumbnail: one archive photo, big short text on a dark wash, the channel mark */
export const Thumbnail: React.FC<{episode: Episode}> = ({episode}) => {
  const t = episode.thumbnail ?? {};
  const text = (t.text ?? episode.title.replace(/#shorts/gi, '').split(/[?:]/)[0]).trim().toUpperCase();
  const src = thumbSrc(episode);
  const size = text.length > 30 ? 92 : text.length > 18 ? 112 : 132;
  return (
    <AbsoluteFill style={{background: C.bg}}>
      {src && <Img src={epFile(episode, src)} style={{position: 'absolute', right: 0, top: 0, width: '72%', height: '100%', objectFit: 'cover', filter: 'grayscale(0.35) contrast(1.12)'}} />}
      <AbsoluteFill style={{background: `linear-gradient(90deg, ${C.bg} 30%, rgba(11,14,20,0.82) 52%, rgba(11,14,20,0.15) 85%)`}} />
      <AbsoluteFill style={{padding: '70px 64px', justifyContent: 'center', gap: 26}}>
        {t.kicker && <div style={{alignSelf: 'flex-start', fontFamily: F.mono, fontWeight: 600, fontSize: 30, letterSpacing: 2, color: C.bg, background: C.amber, padding: '6px 16px'}}>{t.kicker.toUpperCase()}</div>}
        <div style={{maxWidth: 760, fontFamily: F.sans, fontWeight: 900, fontSize: size, lineHeight: 0.98, color: C.ink, textShadow: '0 6px 30px rgba(0,0,0,0.7)'}}>{text}</div>
      </AbsoluteFill>
      <div style={{position: 'absolute', left: 64, bottom: 40, display: 'flex', alignItems: 'center', gap: 14}}>
        <Img src={staticFile(brand.icon)} style={{width: 44, height: 44}} />
        <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: 24, color: C.amber}}>{channel.handle}</div>
      </div>
    </AbsoluteFill>
  );
};
