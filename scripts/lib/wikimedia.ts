import fs from 'node:fs';
import path from 'node:path';
import {log, userAgent, warn} from './core';

// Wikimedia asks every tool to identify itself
const UA = userAgent;
const API = 'https://commons.wikimedia.org/w/api.php';

const strip = (h = '') => h.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

/** Commons' Artist HTML can hold the same name twice ("Unknown authorUnknown author") */
export const once = (t: string) => t.replace(/^(.{4,}?)\s*\1$/, '$1');

type Info = {title: string; url: string; thumb: string; author: string; license: string; licenseUrl?: string; page: string; w: number; h: number; description: string; date: string};

const parse = (p: any): Info | null => {
  const ii = p?.imageinfo?.[0];
  if (!ii) return null;
  const m = ii.extmetadata ?? {};
  return {
    title: p.title,
    url: ii.url,
    thumb: ii.thumburl ?? ii.url,
    author: once(strip(m.Artist?.value)) || strip(m.Credit?.value) || 'unknown',
    license: strip(m.LicenseShortName?.value) || 'unknown',
    licenseUrl: m.LicenseUrl?.value,
    page: ii.descriptionurl,
    w: ii.width,
    h: ii.height,
    description: strip(m.ImageDescription?.value).slice(0, 300),
    date: strip(m.DateTimeOriginal?.value).slice(0, 40),
  };
};

const get = async (params: Record<string, string>) => {
  const u = new URL(API);
  for (const [k, v] of Object.entries({...params, format: 'json', origin: '*'})) u.searchParams.set(k, v);
  // Commons rate-limits bursts (429) and drops connections now and then: wait and ask again instead of losing the images
  for (let i = 0; ; i++) {
    const r = await fetch(u, {headers: {'User-Agent': UA}, signal: AbortSignal.timeout(30000)}).catch((e: Error) => e);
    if (r instanceof Response && r.ok) return r.json() as Promise<any>;
    const why = r instanceof Response ? `Commons API ${r.status}` : `Commons API: ${r.message}`;
    if (i >= 3 || (r instanceof Response && r.status !== 429 && r.status < 500)) throw new Error(why);
    const wait = Math.min(60, Number(r instanceof Response && r.headers.get('retry-after')) || [5, 15, 30][i]);
    await new Promise((ok) => setTimeout(ok, wait * 1000));
  }
};

export const commonsInfo = async (title: string, width = 2400) => {
  const t = title.startsWith('File:') ? title : 'File:' + title;
  const j = await get({action: 'query', titles: t, prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: String(width)});
  const page = Object.values(j.query?.pages ?? {})[0];
  const info = parse(page);
  if (!info) throw new Error('Not found on Commons: ' + t);
  return info;
};

export const commonsSearch = async (q: string, n = 12) => {
  const j = await get({action: 'query', generator: 'search', gsrsearch: q, gsrnamespace: '6', gsrlimit: String(n), prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: '400'});
  return (Object.values(j.query?.pages ?? {}) as any[]).map(parse).filter(Boolean) as Info[];
};

/** licenses we can use in a monetised video, with credit */
export const usable = (license: string) => {
  const s = license.toLowerCase();
  if (/(^|[\s-])nc([\s-]|$)|non-?commercial|(^|[\s-])nd([\s-]|$)|no ?deriv/.test(s)) return false;
  return /public domain|^pd|cc0|cc[- ]by/.test(s);
};

export const downloadCommons = async (title: string, destNoExt: string) => {
  const info = await commonsInfo(title);
  if (!usable(info.license)) warn(`${title}: license "${info.license}" may not allow commercial reuse — check ${info.page}`);
  const ext = path.extname(new URL(info.thumb).pathname).toLowerCase() || '.jpg';
  const dest = destNoExt + (ext === '.tif' || ext === '.tiff' ? '.jpg' : ext);
  const r = await fetch(info.thumb, {headers: {'User-Agent': UA}});
  if (!r.ok) throw new Error(`download ${r.status}: ${info.thumb}`);
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
  log(`${path.basename(dest)}  ←  ${info.title}  (${info.author}, ${info.license})`);
  return {dest, info};
};

/** usable images: the Wikipedia article's own pictures first, then searches; licence-clean, ≥ 800 px, deduplicated */
export const commonsCandidates = async (queries: string[], perQuery = 8, titles: string[] = []) => {
  const seen = new Set<string>();
  const out: Info[] = [];
  const why = {licence: 0, small: 0, type: 0};
  const take = (r: Info) => {
    if (seen.has(r.title)) return;
    seen.add(r.title);
    if (!/\.(jpe?g|png|tiff?)$/i.test(r.title)) return void why.type++;
    if (!usable(r.license)) return void why.licence++;
    if (Math.max(r.w, r.h) < 800) return void why.small++;
    out.push(r);
  };
  for (let i = 0; i < titles.length; i += 40) {
    try {
      const j = await get({action: 'query', titles: titles.slice(i, i + 40).map((t) => (t.startsWith('File:') ? t : 'File:' + t)).join('|'), prop: 'imageinfo', iiprop: 'url|extmetadata|size', iiurlwidth: '400'});
      (Object.values(j.query?.pages ?? {}) as any[]).map(parse).filter((x): x is Info => !!x).forEach(take);
    } catch (e) {
      warn(`Commons lookup of the article's images: ${(e as Error).message}`);
    }
  }
  const fromArticle = out.length;
  for (const q of queries) {
    try {
      (await commonsSearch(q, perQuery)).forEach(take);
    } catch (e) {
      warn(`Commons search "${q}": ${(e as Error).message}`);
    }
  }
  log(`Commons: ${titles.length} article images + ${queries.length} searches → ${seen.size} files; kept ${out.length} (${fromArticle} from the article); dropped ${why.licence} for licence, ${why.small} under 800 px, ${why.type} not photos`);
  return out;
};
