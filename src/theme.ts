import channel from '../config/channel.json';
import {loadFont} from '@remotion/fonts';
import {staticFile} from 'remotion';
import type {Format} from './types';

// Palette and type (the archive light-table look).
/** the channel's logo and end-card animation (config/channel.json brand; outro null = the logo alone) */
export const brand = {icon: (channel as any).brand?.icon ?? 'brand/icon.png', outro: (channel as any).brand?.outro === null ? null : (channel as any).brand?.outro ?? 'brand/outro'};

export const C = {
  bg: '#0B0E14',
  ink: '#ECE6D8',
  amber: '#FFA257',
  amberDeep: '#D9803A',
  red: '#C83E37',
  redText: '#E5564E',
  grey: '#A7AFBB',
  greyDim: '#7C8696',
  plate: 'rgba(10,12,17,0.84)',
  land: '#1B2534',
  landEdge: 'rgba(150,176,212,0.42)',
  paper: '#E9E3D3',
  cyan: '#5FD6E8',
};

export const F = {
  sans: 'Archivo',
  mono: 'Plex',
  serif: 'Serif4',
};

let fontsLoading: Promise<unknown> | null = null;
export const loadBrandFonts = () => {
  fontsLoading ??= Promise.all([
    loadFont({family: F.sans, url: staticFile('brand/fonts/Archivo.ttf'), weight: '100 900'}),
    loadFont({family: F.mono, url: staticFile('brand/fonts/PlexMono-500.ttf'), weight: '500'}),
    loadFont({family: F.mono, url: staticFile('brand/fonts/PlexMono-600.ttf'), weight: '600'}),
    loadFont({family: F.serif, url: staticFile('brand/fonts/SourceSerif.ttf'), weight: '200 900'}),
  ]);
  return fontsLoading;
};

export type Box = {x: number; y: number; w: number; h: number};
export type Layout = {
  format: Format;
  W: number;
  H: number;
  /** where scene content goes; text must stay inside */
  content: Box;
  headerY: number;
  pill: {x: number; y: number; anchor: 'center' | 'right'};
  captionY: number;
  captionSize: number;
  scale: number;
};

// Short: text stays inside x 120-940, y 288-1248 (clear of the Shorts UI); captions sit at y 1216 like earlier episodes.
export const layoutFor = (format: Format): Layout =>
  format === 'short'
    ? {format, W: 1080, H: 1920, content: {x: 140, y: 420, w: 800, h: 600}, headerY: 310, pill: {x: 540, y: 1062, anchor: 'center'}, captionY: 1216, captionSize: 50, scale: 1}
    : {format, W: 1920, H: 1080, content: {x: 260, y: 170, w: 1400, h: 640}, headerY: 64, pill: {x: 1860, y: 44, anchor: 'right'}, captionY: 965, captionSize: 46, scale: 1};

export const SIZES = {short: {width: 1080, height: 1920}, wide: {width: 1920, height: 1080}} as const;
