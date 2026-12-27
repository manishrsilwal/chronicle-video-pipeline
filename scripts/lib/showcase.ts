// The public code repo's README lists the channel's long videos. After a video goes public, its line is added and pushed.
// Set "publicRepo" in config/channel.json to the folder of that repo; without it nothing happens.
// Only the lines between the two markers in README.md ever change, and only videos YouTube says are public are listed.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {channel, log, readJson, ROOT, warn} from './core';

export type Shown = {id: string; title: string; publishedAt: string};
type Video = {id?: string; status?: {privacyStatus?: string}; snippet?: {title: string; publishedAt: string}} | undefined;

export const publicOnly = (items: Video[]): Shown[] =>
  items.flatMap((v) => (v?.id && v.snippet && v.status?.privacyStatus === 'public' ? [{id: v.id, title: v.snippet.title, publishedAt: v.snippet.publishedAt}] : []));

export const withVideos = (readme: string, videos: Shown[]) => {
  const block = /<!-- videos -->[\s\S]*?<!-- \/videos -->/;
  if (!block.test(readme)) throw new Error('README.md has no <!-- videos --> … <!-- /videos --> block');
  const lines = [...videos].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)).map((v) => `- [${v.title.replace(/[\[\]<>\\]/g, '')}](https://youtu.be/${v.id})`);
  return readme.replace(block, () => `<!-- videos -->\n${lines.join('\n')}\n<!-- /videos -->`);
};

/** never throws: a problem here must not stop a post */
export const updateShowcase = async () => {
  if (!channel.publicRepo) return;
  try {
    const repo = path.resolve(ROOT, channel.publicRepo);
    const git = (...a: string[]) => execFileSync('git', ['-C', repo, ...a], {encoding: 'utf8', timeout: 60_000, stdio: 'pipe'}).trim();
    if (git('status', '--porcelain')) throw new Error(`${repo} has unsaved changes`);
    git('pull', '-q', '--ff-only');
    if (git('rev-list', '@{u}..HEAD')) throw new Error(`${repo} has commits that were never pushed; look at them first`);
    const yt = await import('./youtube');
    const eps = path.join(ROOT, 'episodes');
    const long = fs.readdirSync(eps).filter((s) => fs.existsSync(path.join(eps, s, 'out/youtube.json')) && readJson<{formats?: string[]}>(path.join(eps, s, 'episode.json')).formats?.includes('wide'));
    const items: Video[] = [];
    for (const s of long) items.push(await yt.statusOf(readJson<{videoId: string}>(path.join(eps, s, 'out/youtube.json')).videoId));
    const shown = publicOnly(items);
    if (!shown.length) return;
    const file = path.join(repo, 'README.md');
    const old = fs.readFileSync(file, 'utf8');
    const now = withVideos(old, shown);
    if (now === old) return log('public repo: video list already up to date');
    fs.writeFileSync(file, now);
    git('commit', '-qm', 'README: update the list of videos', '--', 'README.md');
    git('push', '-q');
    log(`public repo: README now lists ${shown.length} videos`);
  } catch (e) {
    warn(`public repo not updated (run \`npm run showcase\`): ${(e as Error).message.split('\n')[0]}`);
  }
};
