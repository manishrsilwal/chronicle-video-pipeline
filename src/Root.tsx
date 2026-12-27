import React from 'react';
import {Composition, delayRender, continueRender} from 'remotion';
import channel from '../config/channel.json';
import {EpisodeComp, totalSeconds} from './Episode';
import {Thumbnail} from './Thumbnail';
import {SIZES, loadBrandFonts} from './theme';
import type {EpisodeProps} from './types';
import sample from './sample-props.json';

// fonts must be ready before any frame is captured
const fontHandle = delayRender('brand fonts');
loadBrandFonts().then(() => continueRender(fontHandle));

const calc = ({props}: {props: EpisodeProps}) => ({
  durationInFrames: Math.ceil(totalSeconds(props.timings, props.episode) * channel.fps),
  props,
});

export const Root: React.FC = () => (
  <>
    <Composition
      id="Short"
      component={EpisodeComp}
      fps={channel.fps}
      {...SIZES.short}
      durationInFrames={300}
      defaultProps={{...(sample as unknown as EpisodeProps), format: 'short'}}
      calculateMetadata={calc}
    />
    <Composition
      id="Wide"
      component={EpisodeComp}
      fps={channel.fps}
      {...SIZES.wide}
      durationInFrames={300}
      defaultProps={{...(sample as unknown as EpisodeProps), format: 'wide'}}
      calculateMetadata={calc}
    />
    <Composition id="Thumbnail" component={Thumbnail} fps={channel.fps} width={1280} height={720} durationInFrames={1} defaultProps={{episode: (sample as unknown as EpisodeProps).episode}} />
  </>
);
