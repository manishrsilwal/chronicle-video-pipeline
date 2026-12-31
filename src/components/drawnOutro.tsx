import React from 'react';
import channel from '../../config/channel.json';
import {F} from '../theme';

/** The outro of the drawn videos: the channel's hourglass and pen, inked like the cartoons. What runs through the glass belongs to the episode (snow, gold…). */
export type DrawnOutroStyle = {bg?: string; rays?: string; sand?: string; /** begins in the dark with two eyes, which turn out to be inside the glass */ eyes?: boolean};
const INK = '#101a3c', seg = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const back = (k: number) => 1 + 2.70158 * (k - 1) ** 3 + 1.70158 * (k - 1) ** 2;
/** the channel's name on two lines: its first word, then the rest */
const [FIRST, ...REST] = channel.name.toUpperCase().split(' '), LAST = REST.join(' ');
const fit = (text: string, most: number) => Math.min(most, 1400 / Math.max(1, text.length)); // long names shrink to the frame
const TOP = 'M330 520H750C750 690 690 790 572 862V878H508V862C390 790 330 690 330 520Z', LOW = 'M508 878H572V894C690 966 750 1066 750 1236H330C330 1066 390 966 508 894Z';

export const DrawnOutro: React.FC<{t: number; width: number; height: number; style?: DrawnOutroStyle}> = ({t, width, height, style = {}}) => {
  const {bg = '#12806f', rays = '#1a9683', sand = '#ffc23d', eyes = false} = style;
  const lit = eyes ? seg(t, 0.12, 0.5) : 1, pop = eyes ? 1 : back(seg(t, 0, 0.4)), run = seg(t, 0.2, 2), name = back(seg(t, eyes ? 0.5 : 0.25, eyes ? 0.85 : 0.6));
  const level = 600 + run * 170, pile = 1236 - 60 - run * 120, ask = back(seg(t, 1.45, 1.75)), press = 1 - 0.09 * Math.max(0, 1 - Math.abs(t - 2.2) / 0.13), blink = 1 - Math.max(0, 1 - Math.abs(t - 1.15) / 0.09);
  const ink = {stroke: INK, strokeLinejoin: 'round' as const, strokeLinecap: 'round' as const};
  return (
    <svg viewBox="0 0 1080 1920" width={width} height={height} preserveAspectRatio="xMidYMid slice" style={{position: 'absolute', inset: 0, background: '#02040e'}}>
      <defs>
        <clipPath id="do-top"><path d={TOP} /></clipPath>
        <clipPath id="do-low"><path d={LOW} /></clipPath>
      </defs>
      <g opacity={lit}>
        <rect width={1080} height={1920} fill={bg} />
        {Array.from({length: 18}, (_, i) => {
          const a = (2 * Math.PI * i) / 18 + t * 0.12, b = a + Math.PI / 18;
          return <path key={i} d={`M540 880L${540 + 2000 * Math.cos(a)} ${880 + 2000 * Math.sin(a)}L${540 + 2000 * Math.cos(b)} ${880 + 2000 * Math.sin(b)}Z`} fill={rays} />;
        })}
        <g transform={`translate(540 880) rotate(${Math.sin(t * 3) * 2}) scale(${pop}) translate(-540 -880)`}>
          <path d={TOP} fill="#e6f4ff" />
          <path d={LOW} fill="#e6f4ff" />
          {eyes && <path d={TOP} fill="#0b1230" />}
          <g clipPath="url(#do-top)"><path d={`M300 ${level}Q420 ${level - 26} 540 ${level + 34}T780 ${level}V900H300Z`} fill={sand} stroke={INK} strokeWidth={9} /></g>
          <g clipPath="url(#do-low)">
            {Array.from({length: 9}, (_, i) => <circle key={i} cx={540 + Math.sin(i * 2.3 + t * 4) * 9} cy={880 + ((t * 520 + i * 40) % 330)} r={8 + (i % 3) * 3} fill={sand} />)}
            <path d={`M300 1250V${pile + 60}Q420 ${pile + 40} 540 ${pile - 40}Q660 ${pile + 40} 780 ${pile + 60}V1250Z`} fill={sand} stroke={INK} strokeWidth={9} />
          </g>
          {/* the pen's nib stands in the lower glass, as in the logo */}
          <path d="M540 1226L470 1090Q476 1010 540 960Q604 1010 610 1090Z" fill="#ffc23d" {...ink} strokeWidth={12} />
          <path d="M540 1210V1096" fill="none" {...ink} strokeWidth={8} />
          <circle cx={540} cy={1082} r={15} fill={INK} />
          <path d={TOP} fill="none" {...ink} strokeWidth={18} />
          <path d={LOW} fill="none" {...ink} strokeWidth={18} />
          <path d="M376 560Q386 680 440 750M376 1200Q382 1100 430 1030" fill="none" stroke="#fff" strokeWidth={14} strokeLinecap="round" opacity={0.85} />
          {[470, 1230].map((y) => <rect key={y} x={286} y={y} width={508} height={62} rx={20} fill="#b97c48" stroke={INK} strokeWidth={16} />)}
        </g>
        {name > 0 && t < 1.45 && (
          <g transform={`translate(540 1420) scale(${name})`} fontFamily={F.sans} fontWeight={900} textAnchor="middle" stroke={INK} strokeLinejoin="round" style={{paintOrder: 'stroke'}}>
            <text fontSize={fit(FIRST, 150)} fill="#fff" strokeWidth={30}>{FIRST}</text>
            <text y={104} fontSize={fit(LAST, 84)} fill="#ffc23d" strokeWidth={22}>{LAST}</text>
          </g>
        )}
        {ask > 0 && (
          <g transform={`translate(540 1440) scale(${ask})`} fontFamily={F.sans} fontWeight={900} textAnchor="middle" strokeLinejoin="round" style={{paintOrder: 'stroke'}}>
            <g transform={`scale(${press})`}>
              <rect x={-390} y={-112} width={780} height={160} rx={80} fill="#ff3b4e" stroke={INK} strokeWidth={16} />
              <text y={8} fontSize={104} fill="#fff">SUBSCRIBE</text>
            </g>
            <text y={146} fontSize={70} fill="#ffc23d" stroke={INK} strokeWidth={20}>& FOLLOW FOR MORE</text>
          </g>
        )}
      </g>
      {eyes && [470, 610].map((x) => (
        <g key={x}>
          <ellipse cx={x} cy={692 - lit * 82} rx={20} ry={20 * blink} fill="#7fdcff" opacity={0.3} />
          <ellipse cx={x} cy={692 - lit * 82} rx={9 + lit * 5} ry={(9 + lit * 5) * blink} fill="#e9fbff" />
        </g>
      ))}
    </svg>
  );
};
