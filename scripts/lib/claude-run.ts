// Runs Claude Code headless (`claude -p`) on this Mac, with the plan's login (monthly Agent SDK credit).
// Used for every text step when config text.provider is "claude", and for the second-opinion review.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn, spawnSync} from 'node:child_process';
import {channel, log} from './core';

export const claudeCfg = () => ({enabled: true, model: '', textModel: 'sonnet', maxTurns: 60, timeoutMin: 25, useApiKey: false, path: '', ...(channel as any).claude});

/** the claude binary: config, PATH, then the usual install places (launchd doesn't load ~/.zshrc) */
export const claudeBin = () => {
  const c = claudeCfg().path;
  const cands = [c, spawnSync('/bin/sh', ['-lc', 'command -v claude']).stdout?.toString().trim(), path.join(os.homedir(), '.local/bin/claude'), path.join(os.homedir(), '.claude/local/claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude'];
  return cands.find((p) => p && fs.existsSync(p));
};

const ALL_TOOLS = 'Bash,Edit,Write,MultiEdit,NotebookEdit,Read,Glob,Grep,WebSearch,WebFetch,Task,Agent,TodoWrite';

let spent = 0;
export const claudeSpent = () => spent;
/** credit per step and model (the `what` label), for REPORT.md */
const by: Record<string, number> = {};
export const claudeSpentBy = () => ({...by});

/** one headless Claude call. tools: what it may use (default none: pure writing from the prompt) */
export const runClaude = (prompt: string, opts: {tools?: string[]; model?: string; maxTurns?: number; timeoutMin?: number; what?: string} = {}): Promise<string> =>
  new Promise((resolve, reject) => {
    const c = claudeCfg();
    const bin = claudeBin();
    if (!bin) return reject(new Error('the claude command was not found; install Claude Code, run `claude` once to log in, or set config/channel.json → claude.path'));
    const tools = opts.tools ?? [];
    const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'chronicle-claude-')); // empty folder: no project files, no CLAUDE.md
    const env = {...process.env};
    if (!c.useApiKey) delete env.ANTHROPIC_API_KEY; // use the Claude plan's login, never a stray pay-as-you-go key
    const denied = ALL_TOOLS.split(',').filter((t) => !tools.some((x) => x === t || x.startsWith(`${t}(`))) // "Read(//folder/**)" allows Read, there only;
    const args = ['-p', '--output-format', 'json', '--max-turns', String(opts.maxTurns ?? (tools.length ? c.maxTurns : 3)), '--disallowedTools', denied.join(','), '--strict-mcp-config',
      // user settings bring the user's plugins and hooks, which add chat-style notes to replies that must be pure JSON (login is unaffected)
      '--setting-sources', 'project'];
    if (tools.length) args.push('--allowedTools', tools.join(','));
    else args.push('--append-system-prompt', 'You are being used as a text generator inside a script. Do not use any tools. Reply with the requested output only.');
    const model = opts.model ?? c.model;
    if (model) args.push('--model', model);
    const min = opts.timeoutMin ?? c.timeoutMin;
    const p = spawn(bin, args, {cwd, env, stdio: ['pipe', 'pipe', 'pipe']});
    let out = '', err = '';
    const timer = setTimeout(() => (p.kill('SIGTERM'), reject(new Error(`claude timed out after ${min} min`))), min * 60000);
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err += d));
    p.on('error', (e) => (clearTimeout(timer), reject(e)));
    p.on('close', (code) => {
      clearTimeout(timer);
      fs.rmSync(cwd, {recursive: true, force: true});
      // the CLI prints a note and exits 0 for a model it doesn't know: never pass that on as an answer
      const bad = (out + err).match(/unrecognized_model\] (\{.*?\})/);
      if (bad) return reject(new Error(`unrecognized model ${JSON.parse(bad[1]).model}`));
      let j: any;
      try {
        j = JSON.parse(out);
      } catch {
        return code === 0 ? resolve(out) : reject(new Error(`claude exited ${code}: ${(err || out).slice(0, 400)}`));
      }
      if (j.total_cost_usd != null) {
        spent += Number(j.total_cost_usd);
        by[opts.what ?? 'claude'] = (by[opts.what ?? 'claude'] ?? 0) + Number(j.total_cost_usd);
        log(`${opts.what ?? 'claude'}: $${Number(j.total_cost_usd).toFixed(2)} of credit (this run so far $${spent.toFixed(2)})`);
      }
      if (j.is_error || code !== 0) return reject(new Error(`claude: ${String(j.result ?? j.subtype ?? err).slice(0, 400)}`));
      resolve(String(j.result ?? ''));
    });
    p.stdin.end(prompt);
  });
