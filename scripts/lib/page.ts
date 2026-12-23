// A real web page as a picture for a `doc` scene: opens the page, finds the quote on it, and saves the part
// around it plus where each quoted word sits, so the highlighter can follow the voice. Fails if the quote isn't there.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {log} from './core';
import type {DocPage} from '../../src/types';

/** pages we may show without a licence entry: U.S. government works */
export const govPage = (url: string) => /^https:\/\/([\w-]+\.)+(gov|mil)(\/|$)/i.test(url);

const W = 820, PAD = 560; // a narrow window gives large type; PAD = page shown above and below the quote

// runs inside the page
const find = (quote: string) => {
  const flat = (s: string) => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/\s/g, ' ');
  const nodes: Text[] = [], starts: number[] = [];
  let all = '';
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode()); ) {
    if (!(n.parentElement && n.parentElement.getClientRects().length) || /^(SCRIPT|STYLE)$/.test(n.parentElement.tagName)) continue;
    nodes.push(n as Text), starts.push(all.length), (all += flat((n as Text).data));
  }
  // runs of spaces in the page's source count as one
  const words = flat(quote).trim().split(/ +/);
  const m = new RegExp(words.map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join(' +')).exec(all);
  if (!m) return null;
  let o = m.index;
  const spot = (i: number): [Text, number] => { let k = starts.length - 1; while (starts[k] > i) k--; return [nodes[k], i - starts[k]]; };
  const boxes = words.map((x) => {
    while (all[o] === ' ') o++;
    const r = document.createRange();
    r.setStart(...spot(o)), r.setEnd(...((([n, i]) => [n, i + 1]) as (a: [Text, number]) => [Text, number])(spot(o + x.length - 1)));
    o += x.length;
    const b = r.getBoundingClientRect();
    return [b.x + scrollX, b.y + scrollY, b.width, b.height];
  });
  return {boxes, title: document.title, height: document.documentElement.scrollHeight};
};

export const capturePage = async (url: string, quote: string, dest: string, saved?: string): Promise<DocPage> => {
  const {ensureBrowser} = await import('@remotion/renderer');
  const b: any = await ensureBrowser();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-page-'));
  const proc = spawn(process.env.REMOTION_BROWSER_EXECUTABLE || b.path, ['--headless', '--remote-debugging-port=0', '--hide-scrollbars', `--user-data-dir=${dir}`, 'about:blank'], {stdio: ['ignore', 'ignore', 'pipe']});
  try {
    const port = await new Promise<string>((ok, no) => {
      let out = '';
      const timer = setTimeout(() => no(new Error('the browser did not start')), 20000);
      proc.stderr.on('data', (d) => ((out += d), out.match(/127\.0\.0\.1:(\d+)/) && (clearTimeout(timer), ok(out.match(/127\.0\.0\.1:(\d+)/)![1]))));
    });
    const tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json() as any[]).find((t) => t.type === 'page');
    const ws = new WebSocket(tab.webSocketDebuggerUrl);
    await new Promise((ok, no) => ((ws.onopen = ok), (ws.onerror = () => no(new Error('no connection to the browser')))));
    let id = 0, status = 0;
    const waiting = new Map<number, (x: any) => void>();
    ws.onmessage = (e) => {
      const m = JSON.parse(String(e.data));
      if (m.id) waiting.get(m.id)?.(m);
      if (m.method === 'Network.responseReceived' && m.params.type === 'Document' && !status) status = m.params.response.status;
    };
    const send = (method: string, params: object = {}) => new Promise<any>((ok, no) => {
      const n = ++id, timer = setTimeout(() => no(new Error(`${method} timed out`)), 45000);
      waiting.set(n, (m) => (clearTimeout(timer), waiting.delete(n), m.error ? no(new Error(m.error.message)) : ok(m.result)));
      ws.send(JSON.stringify({id: n, method, params}));
    });
    await send('Network.enable');
    await send('Emulation.setDeviceMetricsOverride', {width: W, height: 1000, deviceScaleFactor: 3, mobile: false});
    await send('Page.navigate', {url: saved ? pathToFileURL(saved).href : url});
    let hit: any = null;
    for (let i = 0, last = ''; i < 20; i++) {
      await new Promise((ok) => setTimeout(ok, 1000));
      const r = await send('Runtime.evaluate', {expression: `(() => { const __name = (f) => f; return (${find})(${JSON.stringify(quote)}); })()`, returnByValue: true}); // __name: tsx adds calls to it
      if (r.exceptionDetails) throw new Error(`reading the page failed: ${r.exceptionDetails.exception?.description ?? r.exceptionDetails.text}`);
      hit = r.result?.value ?? null;
      if (hit && JSON.stringify(hit.boxes) === last) break; // layout has settled
      last = hit ? JSON.stringify(hit.boxes) : '';
    }
    if (status >= 400) throw new Error(`${url} answered ${status}`);
    if (!hit) throw new Error(`the quote is not on ${saved ?? url}: "${quote}"`);
    const ys = hit.boxes.map((x: number[]) => x[1]);
    const y = Math.max(0, Math.min(...ys) - PAD), h = Math.min(hit.height, Math.max(...ys) + PAD) - y;
    const {data} = await send('Page.captureScreenshot', {format: 'png', captureBeyondViewport: true, clip: {x: 0, y, width: W, height: h, scale: 1}});
    fs.mkdirSync(path.dirname(dest), {recursive: true});
    fs.writeFileSync(dest, Buffer.from(data, 'base64'));
    ws.close();
    log(`${path.basename(dest)}  ←  ${hit.title.trim()}  (quote found on the page)`);
    return {url, quote, ...(saved && {saved: path.relative(path.dirname(path.dirname(dest)), saved)}), w: W, h: Math.round(h), boxes: hit.boxes.map(([bx, by, bw, bh]: number[]) => [bx, by - y, bw, bh].map((v) => +v.toFixed(1)))};
  } finally {
    proc.kill();
    await new Promise((ok) => (proc.exitCode !== null ? ok(0) : proc.once('exit', ok)));
    fs.rmSync(dir, {recursive: true, force: true, maxRetries: 5, retryDelay: 200});
  }
};
