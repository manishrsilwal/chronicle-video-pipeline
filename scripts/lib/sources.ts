// Free research sources: the Wikipedia article for the topic plus the pages it cites.
// Used when Google Search grounding isn't available (Gemini free tier). Gemini then writes and
// fact-checks only from this text, and every "confirmed" verdict must quote it word for word.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {ROOT, channel, log, userAgent, warn} from './core';

export type Source = {id: string; title: string; url: string; text: string; wiki?: boolean; images?: string[]};

const UA = {'User-Agent': userAgent};
const WIKI = 'https://en.wikipedia.org/w/api.php';
const cfg = () => ({maxSources: 6, sourceChars: 15000, wikiChars: 30000, ...(channel as any).research});

const get = async (url: string, ms = 15000) => {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  try {
    return await fetch(url, {headers: UA, signal: ctl.signal, redirect: 'follow'});
  } finally {
    clearTimeout(t);
  }
};

const wiki = async (params: Record<string, string>) => {
  const qs = new URLSearchParams({format: 'json', formatversion: '2', ...params});
  const r = await get(`${WIKI}?${qs}`);
  if (!r.ok) throw new Error(`Wikipedia ${r.status}`);
  return r.json() as Promise<any>;
};

const ENT: Record<string, string> = {amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', hellip: '…'};
export const htmlToText = (html: string) =>
  html
    .replace(/<(script|style|noscript|nav|header|footer|aside|form|svg)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/tr|\/blockquote)[^>]*>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m)
    .replace(/[ \t\r\f\v]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n')
    .trim();

const SKIP = /(wikipedia\.org|wikimedia\.org|wikidata\.org|wiktionary|books\.google|google\.com\/books|worldcat\.org|doi\.org|jstor\.org|facebook|twitter|x\.com|instagram|youtube|amazon\.|isbn|\.pdf($|\?)|archive\.org\/details)/i;

/** prefer archives, museums, government, universities and established publishers */
const score = (url: string) => {
  const h = url.replace(/^https?:\/\/(web\.archive\.org\/web\/\d+\w*\/)?/, '');
  if (/\.(gov|mil)\b|loc\.gov|nationalarchives|si\.edu|\.museum|museum/i.test(h)) return 5;
  if (/\.edu\b|\.ac\.uk|university|britannica|smithsonianmag/i.test(h)) return 4;
  if (/nytimes|bbc\.|theguardian|washingtonpost|boston\.com|bostonglobe|npr\.org|reuters|apnews|history\.com|nationalgeographic|newspapers\.com/i.test(h)) return 3;
  if (/web\.archive\.org/i.test(url)) return 2;
  return 1;
};

/** the Wikipedia article for a topic, and its cited pages fetched as plain text */
export const gatherSources = async (topic: string): Promise<Source[]> => {
  // same topic within 2 days → same sources (so a re-run reuses its saved Gemini answers)
  const cf = path.join(ROOT, '.cache/sources', crypto.createHash('sha256').update(topic.trim().toLowerCase()).digest('hex').slice(0, 24) + '.json');
  if (process.env.CHRONICLE_NO_CACHE !== '1' && fs.existsSync(cf) && Date.now() - fs.statSync(cf).mtimeMs < 48 * 3600e3) {
    const p: Source[] = JSON.parse(fs.readFileSync(cf, 'utf8'));
    log(`reusing the ${p.length} sources fetched earlier for "${topic}"`);
    return p;
  }
  const p = await fetchSources(topic);
  fs.mkdirSync(path.dirname(cf), {recursive: true});
  fs.writeFileSync(cf, JSON.stringify(p));
  return p;
};

const fetchSources = async (topic: string): Promise<Source[]> => {
  const {maxSources, sourceChars, wikiChars} = cfg();
  log(`finding sources for "${topic}" (Wikipedia + the pages it cites)…`);
  const hits = (await wiki({action: 'query', list: 'search', srsearch: topic, srlimit: '3'})).query?.search ?? [];
  if (!hits.length) throw new Error(`no Wikipedia article found for "${topic}". Reword the topic (name the event as Wikipedia would).`);
  const title: string = hits[0].title;
  const page = (await wiki({action: 'query', prop: 'extracts|info|extlinks|images', explaintext: '1', inprop: 'url', ellimit: '500', imlimit: '100', redirects: '1', titles: title})).query.pages[0];
  const out: Source[] = [{id: 'S1', title: `Wikipedia: ${page.title}`, url: page.fullurl, text: String(page.extract ?? '').slice(0, wikiChars), wiki: true, images: (page.images ?? []).map((i: any) => String(i.title)).filter((t: string) => /\.(jpe?g|png|tiff?)$/i.test(t))}];
  log(`Wikipedia: "${page.title}" (${out[0].text.length} chars)`);

  const links = [...new Set<string>((page.extlinks ?? []).map((l: any) => String(l.url).replace(/^\/\//, 'https://')))]
    .filter((u) => /^https?:/.test(u) && !SKIP.test(u))
    .sort((a, b) => score(b) - score(a))
    .slice(0, maxSources * 3);
  const fetched = await Promise.all(
    links.map(async (url) => {
      try {
        const r = await get(url);
        if (!r.ok || !/text\/(html|plain)/i.test(r.headers.get('content-type') ?? '')) return null;
        const html = await r.text();
        const text = htmlToText(html);
        if (text.length < 1500) return null; // paywalls, cookie walls, empty shells
        const t = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? url).replace(/\s+/g, ' ').trim();
        return {title: htmlToText(t).slice(0, 120), url, text: text.slice(0, sourceChars), s: score(url)};
      } catch {
        return null;
      }
    }),
  );
  for (const f of fetched.filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.s - a.s).slice(0, maxSources))
    out.push({id: `S${out.length + 1}`, title: f.title, url: f.url, text: f.text});
  log(`${out.length - 1} of ${links.length} cited pages readable`);
  if (out.length === 1) warn('only Wikipedia is readable for this topic; every fact will be flagged "Wikipedia only" for you to check');
  return out;
};

/** sources as one prompt block */
export const packText = (pack: Source[]) => pack.map((s) => `=== [${s.id}] ${s.title} — ${s.url}\n${s.text}`).join('\n\n');

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** does this source really contain this quote? (case, punctuation and spacing ignored) */
export const quoteFound = (pack: Source[], id: string, quote: string) => {
  const s = pack.find((x) => x.id === id);
  const q = norm(quote ?? '');
  return !!s && q.split(' ').length >= 4 && norm(s.text).includes(q);
};
