// `npm run stats`: read-only numbers for every published episode, for the marketing agent
import fs from 'node:fs';
import path from 'node:path';
import {ROOT, loadEnv} from './core';
import {statsOf} from './youtube';
import {metaStats} from './social';

const read = (f: string) => (fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null);

export const stats = async () => {
  loadEnv();
  const eps = fs.readdirSync(path.join(ROOT, 'episodes')).map((slug) => ({slug, out: path.join(ROOT, 'episodes', slug, 'out')}));
  const yt = eps.map((e) => ({...e, y: read(path.join(e.out, 'youtube.json'))})).filter((e) => e.y?.videoId);
  const items = await statsOf(yt.map((e) => e.y.videoId));
  const report: any[] = [];
  for (const e of eps) {
    const y = yt.find((x) => x.slug === e.slug)?.y;
    const v = y && items.find((i: any) => i.id === y.videoId);
    const soc = {...read(path.join(e.out, 'social.json'))};
    if (!v && !Object.keys(soc).length) continue;
    const row: any = {slug: e.slug};
    if (v) row.youtube = {id: v.id, title: v.snippet.title, status: v.status.privacyStatus, publishAt: v.status.publishAt ?? v.snippet.publishedAt, duration: v.contentDetails.duration, ...v.statistics};
    for (const [k, p] of Object.entries(soc) as [string, any][]) {
      const plat = k.startsWith('facebook') ? 'facebook' : k === 'instagram' ? 'instagram' : null;
      row[k] = plat ? {url: p.url, at: p.at, ...(await metaStats(plat, p.id, k !== 'facebookLong'))} : {url: p.url, at: p.at, note: 'no stats access'};
    }
    report.push(row);
  }
  const file = path.join(ROOT, '.cache/stats.json');
  fs.mkdirSync(path.dirname(file), {recursive: true});
  fs.writeFileSync(file, JSON.stringify({at: new Date().toISOString(), report}, null, 1));
  console.log(JSON.stringify(report, null, 1));
  console.error(`saved ${file}`);
};
