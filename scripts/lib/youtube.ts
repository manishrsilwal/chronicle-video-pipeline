// YouTube Data API v3: OAuth (desktop loopback), resumable upload, captions, publish/schedule. Plain fetch, no SDK.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {ROOT, channel, log, readJson, warn, writeJson} from './core';

const TOKEN = path.join(ROOT, '.cache/youtube-token.json');
const SCOPES = ['https://www.googleapis.com/auth/youtube.upload', 'https://www.googleapis.com/auth/youtube.force-ssl'];

const creds = () => {
  const id = process.env.YOUTUBE_CLIENT_ID, secret = process.env.YOUTUBE_CLIENT_SECRET;
  if (!id || !secret) throw new Error('YOUTUBE_CLIENT_ID / YOUTUBE_CLIENT_SECRET missing in .env (see README → YouTube upload)');
  return {id, secret};
};

export const isAuthed = () => fs.existsSync(TOKEN);

/** days until the saved login expires (Infinity when Google gave no expiry) */
export const daysLeft = () => {
  if (!isAuthed()) return 0;
  const {expiresAt} = readJson<{expiresAt?: string | null}>(TOKEN);
  return expiresAt ? (new Date(expiresAt).getTime() - Date.now()) / 86400000 : Infinity;
};

/** one-time: opens the browser, you sign in to the channel's Google account, the refresh token is saved in .cache/ */
export const authorize = async () => {
  const {id, secret} = creds();
  const code: {value?: string; redirect?: string} = {};
  await new Promise<void>((resolve, reject) => {
    const srv = http.createServer((req, res) => {
      const u = new URL(req.url ?? '/', 'http://127.0.0.1');
      code.value = u.searchParams.get('code') ?? undefined;
      res.end(code.value ? `${channel.name} pipeline is connected to YouTube. You can close this tab.` : 'No code received.');
      srv.close();
      code.value ? resolve() : reject(new Error('authorization was cancelled'));
    });
    srv.listen(0, '127.0.0.1', () => {
      const port = (srv.address() as any).port;
      code.redirect = `http://127.0.0.1:${port}`;
      const url = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({client_id: id, redirect_uri: code.redirect, response_type: 'code', scope: SCOPES.join(' '), access_type: 'offline', prompt: 'consent'})}`;
      log('opening the browser to connect your YouTube channel…');
      console.log('   ' + url);
      spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], {stdio: 'ignore', detached: true}).on('error', () => {});
    });
  });
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({code: code.value!, client_id: id, client_secret: secret, redirect_uri: code.redirect!, grant_type: 'authorization_code'}),
  });
  const j = await r.json();
  if (!j.refresh_token) throw new Error('no refresh token: ' + JSON.stringify(j).slice(0, 300));
  // apps still in "Testing" get refresh tokens that die after 7 days; Google says so in refresh_token_expires_in
  const expiresAt = j.refresh_token_expires_in ? new Date(Date.now() + j.refresh_token_expires_in * 1000).toISOString() : null;
  writeJson(TOKEN, {refresh_token: j.refresh_token, expiresAt});
  fs.chmodSync(TOKEN, 0o600);
  log('YouTube connected (token saved in .cache/youtube-token.json; keep it private)');
  if (expiresAt) log(`this login expires ${expiresAt.slice(0, 10)} because the app is in Testing; publish it on the Audience page, or run youtube-auth again before then`);
};

const accessToken = async () => {
  const {id, secret} = creds();
  const {refresh_token} = readJson<{refresh_token: string}>(TOKEN);
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({refresh_token, client_id: id, client_secret: secret, grant_type: 'refresh_token'}),
  });
  const j = await r.json();
  if (!j.access_token)
    throw new Error(
      j.error === 'invalid_grant'
        ? 'the YouTube login has expired or was revoked: run `bun run youtube-auth` again (apps in Testing expire every 7 days)'
        : 'YouTube token refresh failed: ' + JSON.stringify(j).slice(0, 200),
    );
  return j.access_token as string;
};

const yt = async (method: string, url: string, body?: unknown, headers: Record<string, string> = {}) => {
  const r = await fetch(url, {method, headers: {Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json', ...headers}, body: body === undefined ? undefined : typeof body === 'string' || body instanceof Buffer ? (body as any) : JSON.stringify(body)});
  const text = await r.text();
  if (!r.ok) throw new Error(`YouTube ${r.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : {};
};

export type UploadMeta = {title: string; description: string; tags?: string[]; categoryId?: string; language?: string; synthetic: boolean};

/** resumable upload as PRIVATE; returns the video id */
export const upload = async (file: string, m: UploadMeta) => {
  const size = fs.statSync(file).size;
  const meta = {
    snippet: {title: m.title.slice(0, 100), description: m.description.slice(0, 4900), tags: (m.tags ?? []).slice(0, 15), categoryId: m.categoryId ?? '27', defaultLanguage: m.language ?? 'en', defaultAudioLanguage: m.language ?? 'en'},
    status: {privacyStatus: 'private', selfDeclaredMadeForKids: false, containsSyntheticMedia: m.synthetic},
  };
  const init = await fetch('https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status&notifySubscribers=false', {
    method: 'POST',
    headers: {Authorization: `Bearer ${await accessToken()}`, 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': 'video/mp4', 'X-Upload-Content-Length': String(size)},
    body: JSON.stringify(meta),
  });
  if (!init.ok) throw new Error(`YouTube upload init ${init.status}: ${(await init.text()).slice(0, 400)}`);
  const loc = init.headers.get('location')!;
  log(`uploading ${path.basename(file)} (${(size / 1e6).toFixed(0)} MB, private)…`);
  // 16 MB pieces of the resumable session: a dropped connection costs one piece, not the whole file
  const CHUNK = 64 * 256 * 1024;
  const done = (r: Response) => Number(r.headers.get('range')?.match(/-(\d+)$/)?.[1] ?? -1) + 1; // YouTube says how much it has
  const fd = fs.openSync(file, 'r');
  try {
    for (let off = 0, fails = 0; ; ) {
      const end = Math.min(off + CHUNK, size);
      const buf = Buffer.alloc(end - off);
      fs.readSync(fd, buf, 0, end - off, off);
      const r = await fetch(loc, {method: 'PUT', headers: {'Content-Type': 'video/mp4', 'Content-Length': String(end - off), 'Content-Range': `bytes ${off}-${end - 1}/${size}`}, body: buf, signal: AbortSignal.timeout(5 * 60000)}).catch((e: Error) => e);
      if (r instanceof Response && r.status === 308) {
        (off = done(r)), (fails = 0);
        continue;
      }
      if (r instanceof Response && r.ok) {
        const j = await r.json();
        if (!j.id) throw new Error(`YouTube upload: no video id in ${JSON.stringify(j).slice(0, 300)}`);
        return j.id as string;
      }
      if (r instanceof Response && r.status < 500) throw new Error(`YouTube upload ${r.status}: ${(await r.text()).slice(0, 400)}`);
      if (++fails > 5) throw new Error(`YouTube upload: ${r instanceof Response ? r.status : r.message} (gave up after 5 retries)`);
      warn(`YouTube upload at ${(off / 1e6).toFixed(0)} MB: ${r instanceof Response ? r.status : r.message}; resuming in ${fails * 10}s`);
      await new Promise((ok) => setTimeout(ok, fails * 10000));
      // ask the session where to carry on
      const q = await fetch(loc, {method: 'PUT', headers: {'Content-Length': '0', 'Content-Range': `bytes */${size}`}}).catch(() => null);
      if (q?.status === 308) off = done(q);
      else if (q?.ok) return (await q.json()).id as string;
    }
  } finally {
    fs.closeSync(fd);
  }
};

/** English subtitles from the pipeline's .srt */
export const addCaptions = async (videoId: string, srtFile: string, language = 'en') => {
  const boundary = 'chronicle' + Date.now();
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify({snippet: {videoId, language, name: 'English', isDraft: false}})}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`),
    fs.readFileSync(srtFile),
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  await yt('POST', 'https://www.googleapis.com/upload/youtube/v3/captions?uploadType=multipart&part=snippet', body, {'Content-Type': `multipart/related; boundary=${boundary}`});
};

export const updateDescription = async (videoId: string, title: string, description: string, categoryId = '27', tags?: string[]) => {
  // a snippet update clears every field it doesn't send (tags, languages): start from the live snippet
  const cur = (await yt('GET', `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${videoId}`)).items?.[0]?.snippet ?? {};
  const {tags: oldTags, defaultLanguage, defaultAudioLanguage} = cur;
  return yt('PUT', 'https://www.googleapis.com/youtube/v3/videos?part=snippet', {id: videoId, snippet: {title: title.slice(0, 100), description: description.slice(0, 4900), categoryId, tags: (tags ?? oldTags)?.slice(0, 15), defaultLanguage, defaultAudioLanguage}});
};

const setStatus = async (videoId: string, status: Record<string, unknown>, synthetic = false) => {
  // the update resets every status field it doesn't name: keep embedding, like counts and the synthetic-media declaration as uploaded
  const cur = await yt('GET', `https://www.googleapis.com/youtube/v3/videos?part=status&id=${videoId}`);
  const {containsSyntheticMedia = false, embeddable = true, publicStatsViewable = true} = cur.items?.[0]?.status ?? {};
  return yt('PUT', 'https://www.googleapis.com/youtube/v3/videos?part=status', {id: videoId, status: {...status, selfDeclaredMadeForKids: false, containsSyntheticMedia: synthetic || containsSyntheticMedia, embeddable, publicStatsViewable}});
};
/** make public now, or schedule (publishAt needs the video to stay private until then) */
export const publish = (videoId: string, at?: string, synthetic?: boolean) => setStatus(videoId, at ? {privacyStatus: 'private', publishAt: new Date(at).toISOString()} : {privacyStatus: 'public'}, synthetic); // synthetic: YouTube doesn't always report the declaration back
/** private with no publish time: a replaced upload must not go public next to the new one */
export const unschedule = (videoId: string) => setStatus(videoId, {privacyStatus: 'private'});
// shortcut: one request, so at most 50 ids; page it when the channel has more
export const statsOf = async (ids: string[]) => (await yt('GET', `https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet,contentDetails,status&id=${ids.slice(0, 50).join(',')}`)).items ?? [];
export const statusOf = async (videoId: string) => (await yt('GET', `https://www.googleapis.com/youtube/v3/videos?part=status,snippet,contentDetails&id=${videoId}`)).items?.[0];

/** custom thumbnails need a verified channel (phone check in YouTube Studio) */
export const setThumbnail = async (videoId: string, jpg: string) => {
  const r = await yt('POST', `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${videoId}`, fs.readFileSync(jpg), {'Content-Type': 'image/jpeg'});
  return r;
};

export const watchUrl = (id: string) => `https://youtu.be/${id}`;
