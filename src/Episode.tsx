import React, {useMemo} from 'react';
import {AbsoluteFill, Audio, Img, Sequence, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import channel from '../config/channel.json';
import {brand, C, F, layoutFor, SIZES} from './theme';
import {BeatCtx, makeAt, on, seg, useBeat} from './anim';
import {DrawnOutro} from './components/drawnOutro';
import {Captions, Finish, HandlePill, Header, Opener, Stamp, Table} from './components/chrome';
import {MapScene} from './scenes/MapScene';
import {Bars, Broll, Count, Doc, Dossier, Photo, Quote, Timeline, Title, Versus} from './scenes/cards';
import type {Beat, BrollScene, Episode, EpisodeProps, Scene, SfxName, Timings, Word} from './types';
import {beatWindows, chapterDark, nameCards, shotWindows} from './timeline';
import {clearOf} from './labels';

const db = (x: number) => 10 ** (x / 20);

/** a long video that points to another episode holds its end card long enough to read and click (YouTube's end screen sits on it) */
export const endCardSeconds = (episode?: Episode) => (episode?.next ? 6 : episode?.look === 'drawn' ? 3.2 : channel.endCardSeconds);
export const totalSeconds = (timings: Timings, episode?: Episode) => timings.dur + 0.4 + endCardSeconds(episode);


/** keep stamps off the person's card: over the facts column on dossiers */
const stampPos = (beat: Beat, layout: ReturnType<typeof layoutFor>) => {
  const {content} = layout;
  // a photo's caption strip sits where a stamp lands by default: move the stamp up unless the script placed it
  const pos = beat.stamp?.pos ?? ((beat.scene.type === 'photo' || (beat.scene.type === 'broll' && layout.format === 'short')) && beat.scene.label ? 'top' : undefined);
  if (pos === 'left') return {x: content.x + content.w * 0.24, y: content.y + content.h * 0.78};
  if (pos === 'right') return {x: content.x + content.w * 0.76, y: content.y + content.h * 0.78};
  if (pos === 'top') return {x: content.x + content.w / 2, y: content.y + (layout.format === 'short' ? 135 : 90)};
  if (beat.scene.type === 'dossier' && beat.scene.facts?.length) return {x: content.x + content.w * (layout.format === 'short' ? 0.7 : 0.66), y: content.y + content.h * 0.8};
  return undefined;
};

/** scenes that are all text wait until the opening line has gone; a full picture or a map is seen behind it */
const SceneSwitch: React.FC<{scene: Scene}> = ({scene}) => {
  const {clear} = useBeat();
  const picture = ['photo', 'broll', 'map', 'doc'].includes(scene.type) && !(scene.type === 'photo' && scene.mode === 'print');
  return clear < 1 && !picture ? <AbsoluteFill style={{opacity: clear}}><SceneBody scene={scene} /></AbsoluteFill> : <SceneBody scene={scene} />;
};

const SceneBody: React.FC<{scene: Scene}> = ({scene: s}) => {
  switch (s.type) {
    case 'map':
      return <MapScene scene={s} />;
    case 'count':
      return <Count scene={s} />;
    case 'photo':
      return <Photo scene={s} />;
    case 'dossier':
      return <Dossier scene={s} />;
    case 'bars':
      return <Bars scene={s} />;
    case 'quote':
      return <Quote scene={s} />;
    case 'versus':
      return <Versus scene={s} />;
    case 'timeline':
      return <Timeline scene={s} />;
    case 'broll':
      return <Broll scene={s} aiTag={channel.aiTag} reconTag={(channel as any).reconTag ?? 'RECONSTRUCTION'} />;
    case 'title':
      return <Title scene={s} />;
    case 'doc':
      return <Doc scene={s} />;
    default:
      return null;
  }
};

/** a silent title card between chapters */
const isChapter = (b: Beat) => b.scene.type === 'title' && !b.say.trim();

/** foley: a sound on every stamp, pin and ink route, plus whatever the beat asks for */
export const sfxEvents = (props: EpisodeProps) => {
  const {episode, timings} = props;
  const wins = beatWindows(timings);
  // a video that opens on a clip's own sound gets nothing over it
  const out: {t: number; type: SfxName}[] = (episode.beats[0].scene as BrollScene).hold ? [] : [{t: 0.02, type: 'switch'}];
  episode.beats.forEach((b, i) => {
    const w0 = wins[i].start;
    const words = timings.words.filter((w) => w.beat === i).map((w) => ({...w, a: w.a - w0, b: w.b - w0}));
    const at = makeAt(words);
    const dur = wins[i].end - w0;
    if (b.stamp) out.push({t: w0 + at(b.stamp.at, dur * 0.55), type: 'stamp'});
    if (b.scene.type === 'map') {
      const n = b.scene.points.length;
      b.scene.points.forEach((p, j) => out.push({t: w0 + at(p.at, 0.5 + (j * Math.max(dur - 1.5, 1)) / n * 0.6), type: 'tick'}));
      (b.scene.route ?? []).forEach((r, j) => out.push({t: w0 + at(r.at, 0.8 + j * 0.8), type: 'scratch'}));
    }
    if (b.scene.type === 'count' && !b.scene.plain) for (let k = 0; k < 8; k++) out.push({t: w0 + 0.15 + 1.3 * (k / 8) ** 1.4, type: 'tick'});
    if (b.scene.type === 'bars') {
      const items = b.scene.items;
      items.forEach((it, j) => out.push({t: w0 + at(it.at, 0.3 + (j * Math.max(dur - 1.2, 1)) / items.length * 0.7), type: 'tick'}));
    }
    (b.sfx ?? []).forEach((s) => out.push({t: w0 + at(s.at, 0), type: s.type}));
  });
  out.push({t: timings.dur + 0.45, type: 'glass'});
  return out.filter((e) => e.t >= 0).sort((a, b) => a.t - b.t);
};

const EndCard: React.FC<{props: EpisodeProps; t: number}> = ({props, t}) => {
  const layout = layoutFor(props.format);
  const {content} = layout;
  const fr = Math.max(0, Math.min(67, Math.floor(t * 24))); // the end card starts on a rounded frame, so t can be a hair below 0
  const short = props.format === 'short';
  if (props.episode.look === 'drawn' && !props.episode.next && !props.episode.longForm) return <DrawnOutro t={t} width={SIZES[props.format].width} height={SIZES[props.format].height} style={props.episode.outro} />;
  const {longForm, next} = props.episode, link = longForm ? {kicker: 'FULL STORY ON YOUTUBE ▸', title: longForm.title} : next ? {kicker: 'WATCH NEXT ▸', title: next.title} : null;
  const names = [...new Set(props.credits.map((c) => [c.author?.replace(/[.,;\s]+$/, ''), c.license].filter(Boolean).join(', ')).filter(Boolean))];
  const lines = names.length ? ['Images: ' + names.slice(0, 6).join('; '), 'Sources and full credits in the description'] : ['Sources in the description'];
  // on a Short the credits stand where the captions were, small
  const credits = (
    <div style={{...(short ? {position: 'absolute', left: 140, top: 1110, width: 800} : {position: 'absolute', left: 260, right: 260, bottom: 34}), textAlign: 'center', fontFamily: F.mono, fontWeight: 500, fontSize: short ? 20 : 17, lineHeight: short ? 1.35 : 1.5, color: C.grey, opacity: on(t, 0.6)}}>
      {lines.map((l, i) => (
        <div key={i}>{l}</div>
      ))}
    </div>
  );
  return (
    <AbsoluteFill style={{opacity: props.episode.look === 'drawn' ? 1 : on(t, 0, 0.4), background: props.episode.look === 'drawn' ? '#12806f' : undefined}}>
      <div style={{position: 'absolute', left: content.x + content.w / 2, top: short ? content.y + (props.episode.longForm ? -30 : 40) : next && !longForm ? 70 : content.y, transform: 'translateX(-50%)', display: 'flex', flexDirection: 'column', alignItems: 'center'}}>
        {link && (
          <div style={{marginBottom: 34, textAlign: 'center', opacity: on(t, 0.1, 0.4), transform: `translateY(${16 * (1 - on(t, 0.1, 0.4))}px)`}}>
            <div style={{fontFamily: F.mono, fontWeight: 600, fontSize: short ? 36 : 26, color: C.amber, letterSpacing: 1}}>{link.kicker}</div>
            {next?.img && !longForm && <Img src={staticFile(`ep/${next.img}`)} style={{display: 'block', margin: '18px auto 0', width: short ? 560 : 800, height: short ? 315 : 450, objectFit: 'cover', border: `2px solid ${C.amber}`}} />}
            {link.title && (
              <div style={{marginTop: 10, maxWidth: short ? 720 : 1100, fontFamily: F.sans, fontWeight: 800, fontSize: short ? 40 : next ? 34 : 44, lineHeight: 1.12, color: C.ink}}>{link.title}</div>
            )}
            {next && !longForm && <div style={{marginTop: 18, fontFamily: F.sans, fontWeight: 800, fontSize: 44, color: C.amber, opacity: on(t, 1.2, 0.5)}}>SUBSCRIBE FOR THE NEXT CASE</div>}
          </div>
        )}
        {!(next && !longForm && !short) && <Img src={staticFile(brand.outro ? `${brand.outro}/${String(fr).padStart(2, '0')}.png` : brand.icon)} style={{width: link ? (short ? 170 : 160) : short ? 250 : 220, height: 'auto'}} />}
      </div>
      {credits}
    </AbsoluteFill>
  );
};

export const EpisodeComp: React.FC<EpisodeProps> = (props) => {
  const {episode, timings, format} = props;
  const frame = useCurrentFrame();
  const {fps, durationInFrames} = useVideoConfig();
  const t = frame / fps;
  const layout = layoutFor(format);
  const wins = useMemo(() => beatWindows(timings), [timings]);
  // effects stay behind the narrator: one that lands under speech drops by sfx.duckDb more
  const sfx = useMemo(() => sfxEvents(props).map((e) => {
    const talking = timings.words.some((w) => w.a < e.t + 0.5 && w.b > e.t - 0.1);
    return {...e, level: channel.sfx.levelDb + (talking ? channel.sfx.duckDb : 0)};
  }), [props, timings]);
  const voiceEnd = timings.dur + 0.4;
  const opener = format === 'short' ? episode.opener : undefined;
  const clear = clearOf(t, opener);

  // music: steady bed, dips while the narrator talks, lifts on the end card, fades out
  const musicSrc = episode.music === null ? null : episode.music ?? channel.music.default;
  const speaking = useMemo(() => {
    const n = durationInFrames;
    const raw = new Float32Array(n);
    for (const w of timings.words) for (let f = Math.floor(w.a * fps); f < Math.min(n, Math.ceil((w.b + 0.25) * fps)); f++) raw[f] = 1;
    const sm = new Float32Array(n);
    let s = 0;
    for (let f = 0; f < n; f++) {
      s += (raw[f] - s) * (raw[f] > s ? 0.25 : 0.06);
      sm[f] = s;
    }
    return sm;
  }, [timings, fps, durationInFrames]);
  // a clip heard with its own sound plays without music, unless it is scored
  const alone = wins.filter((_, i) => {
    const s = episode.beats[i].scene as BrollScene;
    return s.hold && !s.scored;
  });
  // an acted scene with no narrator: the score steps forward to carry it
  const acted = wins.filter((_, i) => (episode.beats[i].scene as BrollScene).scored);
  // no effect marks a cut or a chapter: the picture fades, the music swells as it goes and settles before the next line
  const chapters = wins.filter((_, i) => isChapter(episode.beats[i]));
  // a plain number (deaths) is read over quieter music
  const hush = episode.beats.flatMap((b, i) => {
    const w = wins[i];
    const at = makeAt(timings.words.filter((x) => x.beat === i).map((x) => ({...x, a: x.a - w.start, b: x.b - w.start})));
    return shotWindows(b, at, w.end - w.start).filter((s) => s.scene.type === 'count' && s.scene.plain).map((s) => ({start: w.start + s.start, end: w.start + s.end}));
  });
  const musicVol = (f: number) => {
    const tt = f / fps;
    const end = durationInFrames / fps;
    const lift = seg(tt, voiceEnd - 0.2, voiceEnd + 0.6);
    const fade = 1 - seg(tt, end - 1.2, end);
    const fadeIn = seg(tt, 0, 0.6);
    const quiet = Math.max(0, ...alone.map((w) => seg(tt, w.start - 0.5, w.start) * (1 - seg(tt, w.end - 0.9, w.end + 0.1))));
    const swell = Math.max(0, ...chapters.map((w) => seg(tt, w.start - 1, w.start + 0.8) * (1 - seg(tt, w.end - 0.4, w.end + 0.7))));
    const lead = Math.max(0, ...acted.map((w) => seg(tt, w.start - 0.3, w.start + 0.6) * (1 - seg(tt, w.end - 0.5, w.end + 0.3))));
    const low = Math.max(0, ...hush.map((w) => seg(tt, w.start - 0.3, w.start + 0.5) * (1 - seg(tt, w.end, w.end + 1))));
    return db(channel.music.levelDb + (episode.musicDb ?? 0) - 8 * low + 4 * lead + channel.music.chapterLiftDb * swell + channel.music.duckDb * (speaking[f] ?? 0) + channel.music.endLiftDb * lift) * fade * fadeIn * (1 - quiet);
  };

  return (
    <AbsoluteFill style={{background: C.bg}}>
      <Table layout={layout} />
      {episode.beats.map((beat, i) => {
        const w = wins[i];
        const from = Math.round(w.start * fps);
        const len = Math.max(1, Math.round(w.end * fps) - from);
        const words: Word[] = timings.words.filter((x) => x.beat === i).map((x) => ({...x, a: x.a - w.start, b: x.b - w.start}));
        const bt = t - w.start;
        return (
          <Sequence key={beat.id + i} from={from} durationInFrames={len} name={`${i + 1} ${beat.id} (${beat.scene.type})`}>
            <BeatCtx.Provider value={{index: i, t: bt, dur: w.end - w.start, words, at: makeAt(words), layout, episode, clear}}>
              {!beat.shots?.length ? (
                <SceneSwitch scene={beat.scene} />
              ) : (
                shotWindows(beat, makeAt(words), w.end - w.start).map((s, j) => {
                  // the last shot runs to the beat's own last frame: rounding it separately could leave one empty frame before the next beat
                  const a = Math.round(s.start * fps), z = j === beat.shots!.length ? len : Math.round(s.end * fps), o = a / fps;
                  const own = words.map((x) => ({...x, a: x.a - o, b: x.b - o}));
                  return z <= a ? null : (
                    <Sequence key={j} from={a} durationInFrames={z - a} name={`shot ${j + 1} (${s.scene.type})`}>
                      <BeatCtx.Provider value={{index: i, t: bt - o, dur: (z - a) / fps, words: own, at: makeAt(own), layout, episode, clear, offset: o}}>
                        <SceneSwitch scene={s.scene} />
                      </BeatCtx.Provider>
                    </Sequence>
                  );
                })
              )}
              {beat.header && <Header layout={layout} lines={beat.header} t={bt} dur={w.end - w.start} clear={clear} />}
              {beat.stamp && <Stamp layout={layout} t={bt} t0={makeAt(words)(beat.stamp.at, (w.end - w.start) * 0.55)} top={beat.stamp.top} main={beat.stamp.main} pos={stampPos(beat, layout)} clear={clear} />}
            </BeatCtx.Provider>
          </Sequence>
        );
      })}
      <Sequence from={Math.round(voiceEnd * fps)} name="end card">
        <EndCard props={props} t={t - voiceEnd} />
      </Sequence>
      {chapters.length > 0 && <AbsoluteFill style={{background: '#000', opacity: chapterDark(chapters, t)}} />}
      {opener && <Opener lines={opener} t={t} drawn={episode.look === 'drawn'} />}
      <HandlePill drawn={episode.look === 'drawn'} layout={layout} handle={channel.handle} />
      {/* burned-in captions only on Shorts; long videos get the .srt as YouTube captions instead */}
      {format === 'short' && t < voiceEnd && <Captions layout={layout} words={timings.words} groups={timings.captions} names={nameCards(episode.beats, timings)} t={t} drawn={episode.look === 'drawn'} />}
      {episode.look !== 'drawn' && <Finish layout={layout} />}

      <Audio src={staticFile('ep/narration.wav')} />
      {/* extend: the volume follows the video's time; by default it starts over with every loop of the bed */}
      {musicSrc && <Audio src={musicSrc.startsWith('brand/') ? staticFile(musicSrc) : staticFile('ep/' + musicSrc)} volume={musicVol} loop loopVolumeCurveBehavior="extend" />}
      {sfx.map((e, i) => (
        <Sequence key={i} from={Math.round(e.t * fps)} durationInFrames={Math.round(1.5 * fps)} layout="none" name={`sfx ${e.type}`}>
          <Audio src={staticFile(`brand/sfx/${e.type}.wav`)} volume={db(e.level)} />
        </Sequence>
      ))}
    </AbsoluteFill>
  );
};
