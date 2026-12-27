// Instagram Reels (via your Facebook Page), Facebook Page Reels and TikTok (as a draft in your TikTok inbox), posted when you run `publish`.
// Long (16:9) videos go to the Facebook Page as a video (not a Reel: the API takes only 3–90 s vertical Reels).
// Tokens live in .cache/social/*.json (chmod 600), never in the repo. Each post is recorded in out/social.json,
// so running publish twice never posts twice.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import crypto from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {ROOT, channel, ffmpeg, loadEnv, log, outDir, readEpisode, readJson, warn, writeJson} from './core';

export type Platform = 'instagram' | 'facebook' | 'tiktok';
const ALL: Platform[] = ['instagram', 'facebook', 'tiktok'];
const cfg = () => ({platforms: ALL, hashtags: ['#history'], graphVersion: 'v26.0', ...(channel as any).social});
const DIR = path.join(ROOT, '.cache/social');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const tokFile = (p: Platform) => path.join(DIR, `${p}.json`);
const saveTok = (p: Platform, v: unknown) => {
  fs.mkdirSync(DIR, {recursive: true});
  fs.writeFileSync(tokFile(p), JSON.stringify(v, null, 1), {mode: 0o600});
  fs.chmodSync(tokFile(p), 0o600);
};
const readTok = <T>(p: Platform): T | null => (fs.existsSync(tokFile(p)) ? (JSON.parse(fs.readFileSync(tokFile(p), 'utf8')) as T) : null);

const call = async (url: string, init: RequestInit & {what: string; tries?: number; timeoutMs?: number}) => {
  let r: Response | undefined;
  for (let i = 1; ; i++) {
    try {
      // a dropped connection must not hang the run: 2 min per request, 15 min for video uploads
      r = await fetch(url, {...init, signal: AbortSignal.timeout(init.timeoutMs ?? (init.body instanceof Buffer ? 15 * 60000 : 2 * 60000))});
      break;
    } catch (e) {
      const c: any = (e as any).cause;
      const why = `${(e as Error).message}${c ? ` (${c.code ?? ''} ${c.message ?? c})` : ''}`.trim();
      if (i >= (init.tries ?? 3)) throw new Error(`${init.what}: ${why}`);
      warn(`${init.what}: ${why}; retrying in ${i * 10}s`);
      await sleep(i * 10000);
    }
  }
  const text = await r.text();
  let j: any;
  try {
    j = JSON.parse(text);
  } catch {
    j = {raw: text};
  }
  if (!r.ok || j.error?.message || (j.error?.code && j.error.code !== 'ok')) throw new Error(`${init.what}: ${r.status} ${JSON.stringify(j.error ?? j).slice(0, 400)}`);
  return j;
};
const form = (o: Record<string, string | number | boolean>) => new URLSearchParams(Object.entries(o).map(([k, v]) => [k, String(v)]));

// ─── captions ────────────────────────────────────────────────────────────────

const pieces = (slug: string) => {
  const ep = readEpisode(slug);
  const d = path.join(outDir(slug), 'description.txt');
  const desc = fs.existsSync(d) ? fs.readFileSync(d, 'utf8') : '';
  // a Short's description opens with the long video's link and its own title, so prefer the episode's hook
  const summary = ep.hook?.trim() || (desc.split('\n\n')[1]?.trim() ?? '');
  const yt = fs.existsSync(path.join(outDir(slug), 'youtube.json')) ? readJson<{url: string}>(path.join(outDir(slug), 'youtube.json')).url : '';
  const tags = [...new Set([...(cfg().hashtags as string[])])].slice(0, 5).join(' ');
  return {ep, summary, yt, tags};
};

/** Instagram / Facebook: title, one-paragraph summary, where the sources are, ≤ 5 hashtags */
export const reelCaption = (slug: string, links = true) => {
  const {ep, summary, yt, tags} = pieces(slug);
  // Instagram: no URLs (not clickable there, and API posts with links appear to stall in processing)
  const more = !links
    ? ep.longForm?.url ? 'Full story on our YouTube channel (link in bio).' : 'Sources and credits on our YouTube channel (link in bio).'
    : ep.longForm?.url ? `Full story on YouTube: ${ep.longForm.url}` : yt ? `Sources and credits: ${yt}` : 'Sources and credits on our YouTube channel.';
  const lead = ep.caption?.trim() ? [ep.caption.trim()] : [ep.title.replace(/#shorts/gi, '').trim(), summary];
  return [...lead, more, tags].filter(Boolean).join('\n\n').slice(0, 2200);
};

/** TikTok: drafts can't carry a caption through the API, so it's saved (and copied to the clipboard) for you to paste */
export const tiktokCaption = (slug: string) => {
  const {ep, tags} = pieces(slug);
  return `${ep.caption?.trim() || ep.title.replace(/#shorts/gi, '').trim()} ${tags}`.slice(0, 2200);
};

type FbTok = {pageId: string; pageName: string; token: string; savedAt: number; igId?: string; igUsername?: string; userToken?: string; userTokenExpiresAt?: number};
const FB = 'https://graph.facebook.com';

/** Instagram's Reel spec: no edit lists, moov first, AAC ≤ 128 kbps. Video is copied untouched (no quality loss). */
const instagramReady = (video: string) => {
  const out = video.replace(/\.mp4$/, '.instagram.mp4');
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(video).mtimeMs) return out;
  ffmpeg(['-i', video, '-map', '0:v:0', '-map', '0:a:0?', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', '-ac', '2', '-use_editlist', '0', '-movflags', '+faststart', out]);
  return out;
};

/** the playable file of this episode's Facebook Reel, if it was posted (waits up to 5 min for processing) */
const facebookSource = async (slug: string): Promise<string | null> => {
  const rec = path.join(outDir(slug), 'social.json');
  const fbId = fs.existsSync(rec) ? readJson<any>(rec).facebook?.id : undefined;
  const t = readTok<FbTok>('facebook');
  if (!fbId || !t) return null;
  const v = cfg().graphVersion;
  for (let i = 0; i < 30; i++) {
    const j = await call(`${FB}/${v}/${fbId}?fields=source,status&access_token=${encodeURIComponent(t.token)}`, {what: 'Facebook video file'}).catch((e) => (warn((e as Error).message), null));
    if (!j) return null;
    if (j.source) return j.source as string;
    if (i === 0) log('Instagram: waiting for Facebook to finish processing the Reel…');
    await sleep(10000);
  }
  warn('Facebook Reel not ready after 5 min; uploading to Instagram directly');
  return null;
};

// ─── Instagram (Instagram API with Facebook Login: the Instagram account linked to your Page) ──

/** an upload Instagram has already processed; it can be published for 24 h (23 here, to be safe) */
const readyFile = (slug: string) => path.join(outDir(slug), 'instagram-ready.json');
export const readyUsable = (r: {at: number; size: number} | null, size: number, now = Date.now()) => !!r && r.size === size && now - r.at < 23 * 36e5;

/** prepare: upload and wait for processing, but publish nothing; the later post then only has to press publish */
const postInstagram = async (slug: string, video: string, prepare = false) => {
  const t = readTok<FbTok>('facebook');
  if (!t?.igId) throw new Error('Instagram is not connected: link your Instagram (Creator/Business) to your Facebook Page, then bun run social-auth meta');
  if (!t.userToken) throw new Error('Instagram needs your user login too: run bun run social-auth meta again (with a fresh Graph API Explorer token)');
  if (t.userTokenExpiresAt && Date.now() > t.userTokenExpiresAt) throw new Error('Instagram login expired (60 days): bun run social-auth meta');
  if (t.userTokenExpiresAt && t.userTokenExpiresAt - Date.now() < 7 * 864e5) warn(`Instagram login expires in ${Math.ceil((t.userTokenExpiresAt - Date.now()) / 864e5)} days: run bun run social-auth meta`);
  const tok = t.userToken;
  const v = cfg().graphVersion;
  const tk = encodeURIComponent(tok);
  log(`Instagram: creating the Reel on @${t.igUsername ?? t.igId}…`);
  // 1st: upload an Instagram-ready copy of our own render (best quality). 2nd: let Instagram fetch the Facebook Reel's file.
  const make = (extra: Record<string, string>) => call(`${FB}/${v}/${t.igId}/media`, {method: 'POST', what: 'Instagram container', body: form({media_type: 'REELS', caption: reelCaption(slug, false), share_to_feed: true, access_token: tok, ...extra})});
  const waitFor = async (id: string, maxPolls = 60) => {
    for (let i = 0; ; i++) {
      const st = await call(`${FB}/${v}/${id}?fields=status_code,status,video_status&access_token=${tk}`, {what: 'Instagram status'});
      if (st.status_code === 'FINISHED') return;
      if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new Error(`Instagram processing failed: ${st.status ?? st.status_code}`);
      // Meta lost the upload (its server says "file not found"); 30 s, because a few of these still finish
      if (i >= 3 && st.video_status?.uploading_phase?.status === 'error') throw new Error('Meta lost the upload');
      if (i >= maxPolls) throw new Error(`still processing after ${maxPolls * 10}s`);
      if (i % 3 === 2) log(`Instagram: still processing (${(i + 1) * 10}s, status ${st.status_code ?? '?'})…`);
      await sleep(10000);
    }
  };
  // Meta's upload endpoint fails at random on some connections (400 ProcessingFailedError, bytes lost),
  // so each attempt is a fresh container + upload; a 400 gets a short wait to prove it arrived anyway
  const file = instagramReady(video);
  const size = String(fs.statSync(file).size);
  let c: any;
  let ok = false;
  const tries = 12; // about half the uploads get lost on Meta's side, whatever their size (measured 27 Dec 2026)
  const saved = fs.existsSync(readyFile(slug)) ? readJson<{id: string; at: number; size: number}>(readyFile(slug)) : null;
  if (!prepare && readyUsable(saved, Number(size))) {
    try {
      await waitFor(saved!.id, 3);
      c = {id: saved!.id};
      ok = true;
      log('Instagram: using the upload prepared earlier');
    } catch (e) {
      warn(`Instagram: the prepared upload can't be used (${(e as Error).message}); uploading again`);
    }
  }
  let at = 0;
  for (let attempt = 1; attempt <= tries && !ok; attempt++) {
    at = Date.now();
    c = await make({upload_type: 'resumable'});
    let status = 0;
    try {
      const r = await fetch(c.uri ?? `https://rupload.facebook.com/ig-api-upload/${v}/${c.id}`, {method: 'POST', headers: {Authorization: `OAuth ${tok}`, offset: '0', file_size: size}, body: fs.readFileSync(file), signal: AbortSignal.timeout(15 * 60000)});
      status = r.status;
      if (!r.ok) warn(`Instagram upload attempt ${attempt}: HTTP ${r.status} ${(await r.text()).slice(0, 100)}`);
    } catch (e) {
      warn(`Instagram upload attempt ${attempt}: ${(e as Error).message}`);
    }
    try {
      await waitFor(c.id, status === 200 ? 60 : 12); // 10 min after a clean upload, at most 2 min after a failed one
      ok = true;
    } catch (e) {
      warn(`Instagram attempt ${attempt} didn't finish (${(e as Error).message}); ${attempt < tries ? 'trying a fresh upload' : 'giving up on direct upload'}`);
    }
  }
  if (prepare) {
    if (!ok) throw new Error(`Instagram: ${tries} upload attempts failed`);
    writeJson(readyFile(slug), {id: c.id, at, size: Number(size)});
    log('Instagram: uploaded and processed, NOT published; good for 23 hours');
    return {id: c.id as string, url: ''};
  }
  if (!ok) {
    const fbSource = await facebookSource(slug);
    if (!fbSource) throw new Error('Instagram: 12 upload attempts failed (Meta keeps losing the upload). Retry later: bun run social -- ' + slug + ' --only instagram');
    log('Instagram: fetching the video from the Facebook Reel instead…');
    c = await make({video_url: fbSource});
    await waitFor(c.id, 60);
  }

  const p = await call(`${FB}/${v}/${t.igId}/media_publish`, {method: 'POST', what: 'Instagram publish', body: form({creation_id: c.id, access_token: tok})});
  const m = await call(`${FB}/${v}/${p.id}?fields=permalink&access_token=${tk}`, {what: 'Instagram permalink'}).catch(() => ({}) as any);
  return {id: p.id as string, url: (m.permalink as string) ?? ''};
};

// ─── Facebook Page Reels (Graph API, Page token) ─────────────────────────────

const postFacebook = async (slug: string, video: string) => {
  const t = readTok<FbTok>('facebook');
  if (!t) throw new Error('Facebook is not connected: bun run social-auth facebook');
  const v = cfg().graphVersion;
  log(`Facebook: uploading the Reel to ${t.pageName}…`);
  const s = await call(`${FB}/${v}/${t.pageId}/video_reels`, {method: 'POST', what: 'Facebook start', body: form({upload_phase: 'start', access_token: t.token})});
  await call(s.upload_url ?? `https://rupload.facebook.com/video-upload/${v}/${s.video_id}`, {
    method: 'POST',
    what: 'Facebook upload',
    headers: {Authorization: `OAuth ${t.token}`, offset: '0', file_size: String(fs.statSync(video).size), 'Content-Type': 'application/octet-stream'},
    body: fs.readFileSync(video),
  });
  await call(`${FB}/${v}/${t.pageId}/video_reels`, {method: 'POST', what: 'Facebook publish', body: form({upload_phase: 'finish', video_id: s.video_id, video_state: 'PUBLISHED', description: reelCaption(slug), access_token: t.token})});
  return {id: s.video_id as string, url: `https://www.facebook.com/reel/${s.video_id}`};
};

/** a long (16:9) video can't be a Reel (the API takes 3–90 s, vertical), so it goes to the Page as a video,
 *  with the Page videos API's chunked upload (start → transfer pieces → finish), all with the Page token */
const postFacebookVideo = async (slug: string, video: string) => {
  const t = readTok<FbTok>('facebook');
  if (!t) throw new Error('Facebook is not connected: bun run social-auth meta');
  const v = cfg().graphVersion;
  const url = `https://graph-video.facebook.com/${v}/${t.pageId}/videos`;
  const file = instagramReady(video); // moov first, plain AAC: what Meta's processing expects
  const size = fs.statSync(file).size;
  log(`Facebook: uploading the long video to ${t.pageName} (${(size / 1e6).toFixed(0)} MB)…`);
  const s = await call(url, {method: 'POST', what: 'Facebook start', body: form({upload_phase: 'start', file_size: size, access_token: t.token})});
  const fd = fs.openSync(file, 'r');
  try {
    for (let start = Number(s.start_offset), end = Number(s.end_offset); start < end; ) {
      const buf = Buffer.alloc(end - start);
      fs.readSync(fd, buf, 0, end - start, start);
      const body = new FormData();
      for (const [k, val] of Object.entries({upload_phase: 'transfer', upload_session_id: s.upload_session_id, start_offset: String(start), access_token: t.token})) body.append(k, val);
      body.append('video_file_chunk', new Blob([buf]), 'chunk');
      const r = await call(url, {method: 'POST', what: `Facebook upload at ${(start / 1e6).toFixed(0)} MB`, body, tries: 5, timeoutMs: 10 * 60000});
      (start = Number(r.start_offset)), (end = Number(r.end_offset));
    }
  } finally {
    fs.closeSync(fd);
  }
  const ep = readEpisode(slug);
  await call(url, {method: 'POST', what: 'Facebook publish', body: form({upload_phase: 'finish', upload_session_id: s.upload_session_id, title: ep.title, description: reelCaption(slug), access_token: t.token})});
  // the default cover is the first frame, which is nearly black; a refused cover must not undo the post
  const cover = path.join(outDir(slug), 'thumbnail.jpg');
  if (fs.existsSync(cover)) {
    const body = new FormData();
    body.append('is_preferred', 'true');
    body.append('access_token', t.token);
    body.append('source', new Blob([fs.readFileSync(cover)], {type: 'image/jpeg'}), 'thumbnail.jpg');
    await call(`${FB}/${v}/${s.video_id}/thumbnails`, {method: 'POST', what: 'Facebook cover', body}).catch((e) => warn(`${(e as Error).message}: posted, but set the cover by hand`));
  }
  return {id: s.video_id as string, url: `https://www.facebook.com/${t.pageId}/videos/${s.video_id}`};
};

// ─── TikTok (Content Posting API, Upload → your inbox; no audit needed) ──────

type TtTok = {access_token: string; refresh_token: string; expiresAt: number; refreshExpiresAt: number; open_id: string};
const TT = 'https://open.tiktokapis.com';

const ttToken = async () => {
  loadEnv();
  const t = readTok<TtTok>('tiktok');
  if (!t) throw new Error('TikTok is not connected: bun run social-auth tiktok');
  if (Date.now() < t.expiresAt - 5 * 60000) return t.access_token;
  if (Date.now() > t.refreshExpiresAt) throw new Error('TikTok login expired: bun run social-auth tiktok');
  const j = await call(`${TT}/v2/oauth/token/`, {
    method: 'POST',
    what: 'TikTok token refresh',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: form({client_key: process.env.TIKTOK_CLIENT_KEY ?? '', client_secret: process.env.TIKTOK_CLIENT_SECRET ?? '', grant_type: 'refresh_token', refresh_token: t.refresh_token}),
  });
  saveTok('tiktok', ttSave(j));
  return j.access_token as string;
};
const ttSave = (j: any): TtTok => ({access_token: j.access_token, refresh_token: j.refresh_token, open_id: j.open_id, expiresAt: Date.now() + j.expires_in * 1000, refreshExpiresAt: Date.now() + j.refresh_expires_in * 1000});

const postTiktok = async (slug: string, video: string) => {
  const token = await ttToken();
  const size = fs.statSync(video).size;
  const MB = 1024 * 1024;
  // TikTok: one chunk up to 64 MB; otherwise 10 MB chunks and the remainder joins the last one
  const chunk = size <= 64 * MB ? size : 10 * MB;
  const count = size <= 64 * MB ? 1 : Math.floor(size / chunk);
  log('TikTok: sending the video to your TikTok inbox…');
  const j = await call(`${TT}/v2/post/publish/inbox/video/init/`, {
    method: 'POST',
    what: 'TikTok init',
    headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8'},
    body: JSON.stringify({source_info: {source: 'FILE_UPLOAD', video_size: size, chunk_size: chunk, total_chunk_count: count}}),
  });
  const {publish_id, upload_url} = j.data;
  const buf = fs.readFileSync(video);
  for (let i = 0; i < count; i++) {
    const start = i * chunk;
    const end = i === count - 1 ? size - 1 : start + chunk - 1;
    const r = await fetch(upload_url, {method: 'PUT', headers: {'Content-Type': 'video/mp4', 'Content-Length': String(end - start + 1), 'Content-Range': `bytes ${start}-${end}/${size}`}, body: buf.subarray(start, end + 1)});
    if (!r.ok) throw new Error(`TikTok upload chunk ${i + 1}/${count}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  }
  for (let i = 0; ; i++) {
    const s = await call(`${TT}/v2/post/publish/status/fetch/`, {method: 'POST', what: 'TikTok status', headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=UTF-8'}, body: JSON.stringify({publish_id})});
    const st = s.data?.status;
    if (st === 'SEND_TO_USER_INBOX' || st === 'PUBLISH_COMPLETE') break;
    if (st === 'FAILED') throw new Error(`TikTok processing failed: ${s.data?.fail_reason ?? 'unknown'}`);
    if (i > 60) throw new Error('TikTok processing took over 10 minutes');
    await sleep(10000);
  }
  const cap = tiktokCaption(slug);
  fs.writeFileSync(path.join(outDir(slug), 'tiktok-caption.txt'), cap + '\n');
  if (process.platform === 'darwin') {
    try {
      execFileSync('pbcopy', {input: cap});
      execFileSync('osascript', ['-e', `display notification "Open TikTok → inbox → finish the post. Caption is on the clipboard." with title "TikTok draft ready"`]);
    } catch {}
  }
  return {id: publish_id as string, url: 'TikTok app → inbox notification (finish the post there)'};
};

// ─── posting ─────────────────────────────────────────────────────────────────

type Done = Partial<Record<Platform | 'facebookLong', {id: string; url: string; at: string}>>;
const POST: Record<Platform, (slug: string, video: string) => Promise<{id: string; url: string}>> = {instagram: postInstagram, facebook: postFacebook, tiktok: postTiktok};

export const prepareInstagram = async (slug: string) => {
  loadEnv();
  const rec = path.join(outDir(slug), 'social.json');
  if (fs.existsSync(rec) && readJson<any>(rec).instagram) return log(`${slug}: already on Instagram`);
  await postInstagram(slug, path.join(outDir(slug), `${slug}-short.mp4`), true);
};

export const connected = (p: Platform) => (p === 'instagram' ? !!readTok<FbTok>('facebook')?.igId : fs.existsSync(tokFile(p)));

/** post one rendered episode everywhere it isn't yet: the vertical video to every platform, the long one to Facebook only; returns what failed */
export const postAll = async (slug: string, opts: {only?: Platform[]; force?: boolean} = {}) => {
  loadEnv();
  const ep = readEpisode(slug);
  const fm = ep.formats ?? ['short', 'wide'];
  const want = (opts.only ?? (cfg().platforms as Platform[]));
  const file = (f: string) => {
    const video = path.join(outDir(slug), `${slug}-${f}.mp4`);
    if (!fs.existsSync(video)) throw new Error(`no render at ${video}`);
    return video;
  };
  const order: Platform[] = ['facebook', 'instagram', 'tiktok']; // Instagram can reuse the Facebook upload
  const jobs = [
    ...(fm.includes('short') ? order.filter((p) => want.includes(p)).map((p) => ({key: p as keyof Done, p, video: file('short'), post: POST[p]})) : []),
    ...(fm.includes('wide') && want.includes('facebook') ? [{key: 'facebookLong' as keyof Done, p: 'facebook' as Platform, video: file('wide'), post: postFacebookVideo}] : []),
  ];
  if (!jobs.length) return log(`${slug}: nothing to post for ${want.join(', ')}`), [];
  if (Object.values(ep.assets ?? {}).some((a: any) => a.ai)) warn(`${slug} contains AI footage: add the AI label in each app after posting`);
  const rec = path.join(outDir(slug), 'social.json');
  const done: Done = fs.existsSync(rec) ? readJson<Done>(rec) : {};
  const failed: string[] = [];
  for (const j of jobs) {
    if (done[j.key] && !opts.force) {
      log(`${j.key}: already posted (${done[j.key]!.url})`);
      continue;
    }
    if (!connected(j.p)) {
      warn(`${j.p}: not connected (bun run social-auth ${j.p}); skipped`);
      continue;
    }
    try {
      const r = await j.post(slug, j.video);
      done[j.key] = {...r, at: new Date().toISOString()};
      writeJson(rec, done);
      log(`${j.key}: ${r.url}`);
    } catch (e) {
      failed.push(`${j.key}: ${(e as Error).message}`);
      warn(`${j.key}: ${(e as Error).message}`);
    }
  }
  return failed;
};

/** bun run social-debug: tests Instagram video processing WITHOUT publishing anything (containers are never published) */
/** read-only numbers for one posted Reel or video; a metric the token may not read comes back as its error */
export const metaStats = async (p: 'facebook' | 'instagram', id: string, reel = true) => {
  const t = readTok<FbTok>('facebook');
  if (!t) throw new Error('Facebook is not connected: bun run social-auth meta');
  const v = cfg().graphVersion;
  const tk = encodeURIComponent(p === 'instagram' ? (t.userToken ?? t.token) : t.token);
  const get = (q: string) => call(`${FB}/${v}/${id}${q}${q.includes('?') ? '&' : '?'}access_token=${tk}`, {what: `${p} stats`, tries: 1}).catch((e) => ({error: (e as Error).message.slice(0, 160)}));
  return p === 'instagram'
    ? {post: await get('?fields=like_count,comments_count,timestamp'), insights: await get('/insights?metric=reach,views,saved,shares,ig_reels_avg_watch_time')}
    : {post: await get('?fields=created_time,likes.summary(true).limit(0),comments.summary(true).limit(0)'), insights: await get('/video_insights?metric=' + (reel ? 'blue_reels_play_count,post_video_avg_time_watched' : 'total_video_views,total_video_avg_time_watched'))};
};

export const debugInstagram = async (slug?: string) => {
  const t = readTok<FbTok>('facebook');
  if (!t?.igId || !t.userToken) throw new Error('Instagram not connected: bun run social-auth meta');
  const v = cfg().graphVersion;
  const tk = encodeURIComponent(t.userToken);
  const show = (label: string, x: unknown) => log(`${label}: ${JSON.stringify(x)}`);
  show('account', await call(`${FB}/${v}/${t.igId}?fields=username,media_count&access_token=${tk}`, {what: 'account'}).catch((e) => (e as Error).message));
  show('publishing limit', await call(`${FB}/${v}/${t.igId}/content_publishing_limit?fields=config,quota_usage&access_token=${tk}`, {what: 'limit'}).catch((e) => (e as Error).message));
  const poll = async (label: string, id: string) => {
    for (let i = 0; i < 30; i++) {
      const st = await call(`${FB}/${v}/${id}?fields=status_code,status&access_token=${tk}`, {what: 'status'});
      if (st.status_code !== 'IN_PROGRESS') return show(label, st);
      await sleep(10000);
    }
    show(label, 'still processing after 5 min');
  };
  // 1) a public sample video (Mozilla's CC0 clip): tells us whether the account can process ANY video via the API
  const sample = 'https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4';
  try {
    const c = await call(`${FB}/${v}/${t.igId}/media`, {method: 'POST', what: 'sample container', body: form({media_type: 'REELS', video_url: sample, caption: 'test (not published)', share_to_feed: false, access_token: t.userToken})});
    await poll('1. public sample video (never published)', c.id);
  } catch (e) {
    show('1. public sample video', (e as Error).message);
  }
  // 2) our Instagram-ready file through the direct upload, with Meta's full reply
  if (slug) {
    const file = instagramReady(path.join(outDir(slug), `${slug}-short.mp4`));
    try {
      const c = await call(`${FB}/${v}/${t.igId}/media`, {method: 'POST', what: 'upload container', body: form({media_type: 'REELS', upload_type: 'resumable', caption: 'test (not published)', share_to_feed: false, access_token: t.userToken})});
      show('2. container', c);
      const r = await fetch(c.uri ?? `https://rupload.facebook.com/ig-api-upload/${v}/${c.id}`, {method: 'POST', headers: {Authorization: `OAuth ${t.userToken}`, offset: '0', file_size: String(fs.statSync(file).size)}, body: fs.readFileSync(file)});
      show(`2. direct upload HTTP ${r.status}`, await r.text());
      await poll('2. our video (never published)', c.id);
    } catch (e) {
      show('2. our video', (e as Error).message);
    }
  }
  if (slug && process.argv.includes('--real-caption')) {
    const file = instagramReady(path.join(outDir(slug), `${slug}-short.mp4`));
    const c = await call(`${FB}/${v}/${t.igId}/media`, {method: 'POST', what: 'caption container', body: form({media_type: 'REELS', upload_type: 'resumable', caption: reelCaption(slug, false), share_to_feed: true, access_token: t.userToken})});
    const r = await fetch(c.uri, {method: 'POST', headers: {Authorization: `OAuth ${t.userToken}`, offset: '0', file_size: String(fs.statSync(file).size)}, body: fs.readFileSync(file)});
    show(`3. upload HTTP ${r.status}`, (await r.text()).slice(0, 200));
    await poll('3. our video + real caption, share_to_feed (never published)', c.id);
  }
  log('Nothing was published. Paste this output.');
};

// ─── connecting accounts ─────────────────────────────────────────────────────

const ask = async (q: string) => {
  const rl = readline.createInterface({input: process.stdin, output: process.stdout});
  try {
    return (await rl.question(q)).trim();
  } finally {
    rl.close();
  }
};

export const authorize = async (p: string) => {
  loadEnv();
  const v = cfg().graphVersion;
  if (p === 'meta' || p === 'facebook' || p === 'instagram') {
    const id = process.env.META_APP_ID, secret = process.env.META_APP_SECRET;
    if (!id || !secret) throw new Error('set META_APP_ID and META_APP_SECRET in .env first');
    log('Graph API Explorer → your app → User Token → add pages_show_list, pages_read_engagement, pages_manage_posts, instagram_basic, instagram_content_publish, business_management, read_insights, instagram_manage_insights → Generate Access Token (tick your Page and Instagram). Paste it here.');
    const short = await ask('Facebook user token: ');
    const long = await call(`${FB}/${v}/oauth/access_token?grant_type=fb_exchange_token&client_id=${id}&client_secret=${secret}&fb_exchange_token=${encodeURIComponent(short)}`, {what: 'Facebook token exchange'});
    const pages = (await call(`${FB}/${v}/me/accounts?fields=id,name,access_token,instagram_business_account{id,username}&access_token=${encodeURIComponent(long.access_token)}`, {what: 'Facebook pages'})).data as {id: string; name: string; access_token: string; instagram_business_account?: {id: string; username?: string}}[];
    if (!pages?.length) throw new Error('no Pages found for this user (did you tick your Page when generating the token?)');
    const want = process.env.FB_PAGE_ID;
    const page = pages.find((x) => x.id === want) ?? (pages.length === 1 ? pages[0] : undefined);
    if (!page) throw new Error(`several Pages: set FB_PAGE_ID in .env to one of ${pages.map((x) => `${x.id} (${x.name})`).join(', ')}`);
    // a Page token made from a long-lived user token does not expire
    const ig = page.instagram_business_account;
    saveTok('facebook', {pageId: page.id, pageName: page.name, token: page.access_token, savedAt: Date.now(), igId: ig?.id, igUsername: ig?.username, userToken: long.access_token, userTokenExpiresAt: Date.now() + Number(long.expires_in ?? 5184000) * 1000} satisfies FbTok);
    log(`Facebook connected to the Page "${page.name}"`);
    return ig
      ? log(`Instagram connected: @${ig.username ?? ig.id} (linked to that Page)`)
      : warn('no Instagram account is linked to this Page: in Instagram → Settings → Account type, switch to Creator/Business and link this Page, then run this again');
  }
  if (p === 'tiktok') {
    const key = process.env.TIKTOK_CLIENT_KEY, secret = process.env.TIKTOK_CLIENT_SECRET, redirect = process.env.TIKTOK_REDIRECT_URI;
    if (!key || !secret || !redirect) throw new Error('set TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET and TIKTOK_REDIRECT_URI in .env first');
    const state = crypto.randomBytes(12).toString('hex');
    const url = `https://www.tiktok.com/v2/auth/authorize/?${new URLSearchParams({client_key: key, scope: 'user.info.basic,video.upload', response_type: 'code', redirect_uri: redirect, state})}`;
    log(`Open this, log in to TikTok and allow access:\n\n${url}\n\nYou'll land on your redirect page (a "not found" page is fine). Copy the whole address from the address bar.`);
    try {
      execFileSync('open', [url]);
    } catch {}
    const back = new URL(await ask('Paste the address: '));
    if (back.searchParams.get('state') !== state) throw new Error('state mismatch: paste the address from this login, not an older one');
    const code = back.searchParams.get('code');
    if (!code) throw new Error(`no code in that address (${back.searchParams.get('error_description') ?? back.searchParams.get('error') ?? 'denied?'})`);
    const j = await call(`${TT}/v2/oauth/token/`, {method: 'POST', what: 'TikTok token', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: form({client_key: key, client_secret: secret, code, grant_type: 'authorization_code', redirect_uri: redirect})});
    saveTok('tiktok', ttSave(j));
    return log('TikTok connected. The login renews itself for a year while you post.');
  }
  if (p === 'status' || !p) {
    for (const x of ALL) log(`${x}: ${connected(x) ? 'connected' : 'not connected'}`);
    return;
  }
  throw new Error('usage: bun run social-auth meta | tiktok | status');
};
