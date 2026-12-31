// Shared types: the episode file Claude/Gemini writes, and the timing file the aligner writes.

export type At = string | number; // a spoken word in this beat ("tokyo", "tokyo#2") or seconds from beat start

export type MapPoint = { name: string; lon: number; lat: number; at?: At; label?: 'left' | 'right' | 'above' | 'below' | 'none'; kind?: 'pin' | 'target' | 'quiet' };
export type MapScene = {
  type: 'map';
  points: MapPoint[];
  route?: { from: string; to: string; via?: string[]; at?: At; bend?: number; dur?: number }[];
  /** degrees of longitude the view spans at the start and end of the beat (auto if omitted) */
  span?: [number, number];
  center?: [number, number];
  borders?: boolean;
  caption?: string;
  /** lakes from OpenStreetMap; on by default for regional maps */
  water?: boolean;
  /** extra lines in lon/lat: a canal or river (water), a front line (front), a path (path) */
  lines?: { path: [number, number][]; kind?: 'water' | 'front' | 'path'; at?: At }[];
};
/** focus text: 1–5 large words over the darkened picture (wide layout), landing on a spoken word */
export type BigText = { text: string; small?: string; at?: At; /** in the accent colour: only for the thing to look at */ accent?: boolean; /** upper part of the frame, clear of what is below */ /** the film's opening title: spaced letters over a lighter picture, `small` underneath, `over` above it ("Episode 3") */ title?: boolean; over?: string; up?: boolean };
/** a person's name on screen (wide layout), lower left, landing on a spoken word */
export type NameTag = { name: string; role?: string; at?: At; /** the word (or second) at which the name goes again; without it it stays */ out?: string | number};
export type CountScene = { type: 'count'; value: number; from?: number; prefix?: string; suffix?: string; label: string; sub?: string; decimals?: number; /** no counting up, no ticks, no colour, music dips: for deaths */ plain?: boolean; /** a picture behind the card, darkened, so a number or a timeline never sits on an empty table */ src?: string; focus?: [number, number]; zoom?: [number, number]; };
export type PhotoScene = { type: 'photo'; src: string; mode?: 'full' | 'print'; focus?: [number, number]; zoom?: [number, number]; label?: string; sub?: string; big?: BigText; /** circle the thing to look at: centre x, y and radii, as fractions of the 16:9 frame */ ring?: [number, number, number, number]; /** keep the photo's own colours in the muted look */ color?: boolean; /** a print kept small (a hard picture: a body, a wound) */ small?: boolean; tag?: NameTag };
export type DossierScene = { type: 'dossier'; src: string; name: string; years?: string; facts?: string[] };
export type BarsScene = { type: 'bars'; title?: string; items: { label: string; value: number; note?: string; at?: At; dim?: boolean }[]; max?: number };
export type QuoteScene = { type: 'quote'; text: string; who: string; when?: string; /** the quote's words appear here; the attribution shows from the start */ at?: At; /** a picture behind the words, darkened */ src?: string; focus?: [number, number] };
export type VersusScene = { type: 'versus'; title?: string; /** a full picture behind the cards (slow push-in, darkened), so the first frame is never an empty card */ src?: string; focus?: [number, number]; zoom?: [number, number]; /** each card may land on its own spoken word: left.at (default: at once), right.at (default: the scene's at) */ left: { lines: string[]; foot?: string; at?: At }; right: { lines: string[]; foot?: string; at?: At }; at?: At };
export type TimelineScene = { type: 'timeline'; items: { year: string; label: string; at?: At }[]; /** a picture behind the card, darkened, so a number or a timeline never sits on an empty table */ src?: string; focus?: [number, number]; zoom?: [number, number]; };
export type BrollScene = { type: 'broll'; src: string; ai?: boolean; start?: number; label?: string; /** seconds the clip plays alone with its own sound, no narration (say: "") and no music */ hold?: number; /** with hold: the score plays on under the clip's own sound */ scored?: boolean; /** words heard in the clip, captioned on screen and in the .srt; times are seconds into the beat */ heard?: { from: number; to: number; text: string }[]; big?: BigText; /** old film: a warmer, softer grade. It fills the screen; focus [x, y] (0..1) picks which part of a 4:3 picture stays */ film?: boolean; focus?: [number, number]; color?: boolean; tag?: NameTag };
/** a real page: the camera sits on the quoted line and a highlighter follows the voice. The narrator reads the quote word for word in this beat */
export type DocScene = { type: 'doc'; /** an asset with `page` */ src: string; label?: string };
export type TitleScene = { type: 'title'; kicker?: string; title: string };
export type Scene = MapScene | CountScene | PhotoScene | DossierScene | BarsScene | QuoteScene | VersusScene | TimelineScene | BrollScene | TitleScene | DocScene;
/** what a beat can cut to while the narrator goes on talking */
export type ShotScene = PhotoScene | BrollScene | CountScene | DocScene | QuoteScene | VersusScene;

export type SfxName = 'tick' | 'paper' | 'whoosh' | 'stamp' | 'glass' | 'switch' | 'scratch';

export type Beat = {
  id: string;
  /** the narration for this beat, exactly as it should be spoken */
  /** empty only on a chapter card (title scene): a silent break */
  say: string;
  /** optional: `say` word for word plus inline voice tags such as <short pause>, sent to the TTS instead of `say` */
  tts?: string;
  /** two short upper-case lines in the amber header plate, e.g. ["APRIL 18, 1942:", "16 BOMBERS, ONE DECK"] */
  header?: [string, string] | [string];
  scene: Scene;
  /** more pictures inside this beat, in order; each takes over at a spoken word. A reconstruction named again carries on where the voice is */
  shots?: { at: At; scene: ShotScene }[];
  stamp?: { top: string; main: string; at?: At; /** move it off a map label or photo detail */ pos?: 'bottom' | 'left' | 'right' | 'top' };
  sfx?: { type: SfxName; at?: At }[];
};

/** recon: a code-drawn reconstruction (scripts/lib/recon.ts); its labels are the only text it may show */
export type Asset = { file?: string; commons?: string; credit?: string; license?: string; url?: string; ai?: boolean; recon?: { labels: string[]; /** a real photo laid on a table in 3D, so no RECONSTRUCTION mark */ print?: boolean; /** keep real red (blood, danger) instead of joining it to the amber */ red?: boolean }; /** the 3D clip's own quiet sound, as long as its beat (episodes/<slug>/sound) */ sound?: string; page?: DocPage };
/** a page captured by npm run images: size and one box per quoted word (x, y, w, h), in page pixels */
export type DocPage = { url: string; quote: string; /** a copy of the page saved from a browser (e.g. img/page.html), for a site that refuses tools */ saved?: string; w?: number; h?: number; boxes?: number[][] };

export type Episode = {
  slug: string;
  title: string;
  /** one sentence for the description's first line */
  hook?: string;
  /** look: drawn only — colours of the inked hourglass outro, and what runs through the glass */
  outro?: {bg?: string; rays?: string; sand?: string; eyes?: boolean};
  /** social caption: a hook sentence and one question; replaces title + summary on Facebook, Instagram and TikTok */
  caption?: string;
  music?: string | null;
  /** louder (+) or quieter (-) music than the channel's level, in dB */
  musicDb?: number;
  /** how the narrator reads: grave (deaths, disasters), neutral, brisk (odd or light stories); config gemini.tones */
  tone?: 'grave' | 'neutral' | 'brisk';
  /** mono: near-greyscale pictures with one accent colour on the thing to look at (long videos). drawn: bright flat drawings, with nothing darkening the picture */
  look?: 'mono' | 'drawn';
  voice?: { voiceName?: string; style?: string };
  /** the Short's opening line, readable on the first frame and gone after about 3 s: a big line and a second one, e.g. ["FIVE CLOCKS.", "NONE AGREED."]. Fact-checked like other on-screen text; the wide video ignores it */
  opener?: [string, string] | [string];
  beats: Beat[];
  sources: string[];
  assets?: Record<string, Asset>;
  tags?: string[];
  /** which videos to render; default both. Long scripts: ["wide"] */
  formats?: Format[];
  /** a Short cut from a long video: links back to it on the end card and in the description */
  longForm?: { slug: string; title?: string; url?: string };
  /** a long video's end card points to another episode that already exists (and the upload's end screen links it): never a promise of a video not made */
  next?: { slug: string; title: string; /** its thumbnail, a file in this episode's folder */ img?: string };
  /** YouTube thumbnail (long videos): ≤ 5 words of text, a short kicker, and which photo asset; text is fact-checked like other on-screen text */
  thumbnail?: { text?: string; kicker?: string; src?: string };
  /** tick YouTube's "altered or synthetic content" even without AI footage: real people acted out in 3D */
  synthetic?: boolean;
  /** replaces "Music and sound effects: original." in the description when recordings by others are used */
  soundCredit?: string;
};

export type Word = { w: string; a: number; b: number; beat: number };
export type CaptionGroup = { words: number[]; a: number; b: number };
export type Timings = {
  dur: number; // narration length, seconds
  words: Word[];
  beats: { start: number; end: number }[];
  captions: CaptionGroup[];
  estimated?: boolean; // true when no real alignment was run
};

export type Credit = { what: string; author?: string; license?: string; url?: string };

export type Format = 'short' | 'wide';
export type EpisodeProps = { episode: Episode; timings: Timings; format: Format; credits: Credit[]; fps?: number };
