import {z} from 'zod';

const at = z.union([z.string(), z.number()]).optional();
const lon = z.number().min(-180).max(180);
const lat = z.number().min(-85).max(85);

const scene = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('map'),
    points: z.array(z.object({name: z.string(), lon, lat, at, label: z.enum(['left', 'right', 'above', 'below', 'none']).optional(), kind: z.enum(['pin', 'target', 'quiet']).optional()})).min(1),
    route: z.array(z.object({from: z.string(), to: z.string(), via: z.array(z.string()).optional(), at, bend: z.number().optional(), dur: z.number().optional()})).optional(),
    span: z.tuple([z.number(), z.number()]).optional(),
    center: z.tuple([lon, lat]).optional(),
    borders: z.boolean().optional(),
    caption: z.string().optional(),
    water: z.boolean().optional(),
    lines: z.array(z.object({path: z.array(z.tuple([lon, lat])).min(2), kind: z.enum(['water', 'front', 'path']).optional(), at})).optional(),
  }),
  z.object({type: z.literal('count'), value: z.number(), from: z.number().optional(), prefix: z.string().optional(), suffix: z.string().optional(), label: z.string(), sub: z.string().optional(), decimals: z.number().optional()}),
  z.object({type: z.literal('photo'), src: z.string(), mode: z.enum(['full', 'print']).optional(), focus: z.tuple([z.number(), z.number()]).optional(), zoom: z.tuple([z.number(), z.number()]).optional(), label: z.string().optional(), sub: z.string().optional()}),
  z.object({type: z.literal('dossier'), src: z.string(), name: z.string(), years: z.string().optional(), facts: z.array(z.string()).optional()}),
  z.object({type: z.literal('bars'), title: z.string().optional(), items: z.array(z.object({label: z.string(), value: z.number(), note: z.string().optional(), at, dim: z.boolean().optional()})).min(1), max: z.number().optional()}),
  z.object({type: z.literal('quote'), text: z.string(), who: z.string(), when: z.string().optional(), at}),
  z.object({type: z.literal('versus'), title: z.string().optional(), left: z.object({lines: z.array(z.string()), foot: z.string().optional()}), right: z.object({lines: z.array(z.string()), foot: z.string().optional()}), at}),
  z.object({type: z.literal('timeline'), items: z.array(z.object({year: z.string(), label: z.string(), at})).min(1)}),
  z.object({type: z.literal('broll'), src: z.string(), ai: z.boolean().optional(), start: z.number().optional(), label: z.string().optional(), hold: z.number().min(2).max(20).optional(), heard: z.array(z.object({from: z.number(), to: z.number(), text: z.string()})).optional()}),
  z.object({type: z.literal('title'), kicker: z.string().optional(), title: z.string()}),
]);

export const EpisodeSchema = z.object({
  slug: z.string().regex(/^_?[a-z0-9-]+$/), // a leading _ marks a test episode, skipped by the past-episodes log
  title: z.string().max(100),
  hook: z.string().optional(),
  music: z.string().nullable().optional(),
  tone: z.enum(['grave', 'neutral', 'brisk']).optional(),
  voice: z.object({voiceName: z.string().optional(), style: z.string().optional()}).optional(),
  beats: z
    .array(
      z.object({
        id: z.string(),
        say: z.string(),
        tts: z.string().optional(),
        header: z.union([z.tuple([z.string()]), z.tuple([z.string(), z.string()])]).optional(),
        scene,
        stamp: z.object({top: z.string(), main: z.string(), at, pos: z.enum(['bottom', 'left', 'right', 'top']).optional()}).optional(),
        sfx: z.array(z.object({type: z.enum(['tick', 'paper', 'whoosh', 'stamp', 'glass', 'switch', 'scratch']), at})).optional(),
      }).refine((b) => b.say.trim().length > 1 || b.scene.type === 'title' || (b.scene.type === 'broll' && b.scene.hold), 'every beat needs narration in "say"; only a chapter card (title scene) or a clip with "hold" may be silent')
      .refine((b) => !(b.scene.type === 'broll' && b.scene.hold && b.say.trim()), 'a clip with "hold" plays its own sound, so "say" must be ""'),
    )
    .min(2),
  sources: z.array(z.string()).min(1),
  assets: z
    .record(
      z.string(),
      z
        .object({file: z.string().optional(), commons: z.string().optional(), credit: z.string().optional(), license: z.string().optional(), url: z.string().optional(), ai: z.boolean().optional(), recon: z.object({labels: z.array(z.string())}).optional()})
        .refine((a) => a.file || a.recon, 'an asset needs "file" (or "recon" for a code-drawn reconstruction)'),
    )
    .optional(),
  tags: z.array(z.string()).optional(),
  formats: z.array(z.enum(['short', 'wide'])).min(1).optional(),
  longForm: z.object({slug: z.string(), title: z.string().optional(), url: z.string().optional()}).optional(),
  thumbnail: z.object({text: z.string().optional(), kicker: z.string().optional(), src: z.string().optional()}).optional(),
});
