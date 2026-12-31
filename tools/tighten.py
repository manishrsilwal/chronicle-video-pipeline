"""Shorten the silences in a Short's voice file and its timings together: a gap between words longer than its limit is cut to it.
.cache/cinematic-venv/bin/python tools/tighten.py <slug> [between-beats=.42] [inside=.36] [beat:seconds …]   beat:seconds = the length of a silent (hold) beat; word=seconds = the pause to keep after that word
Run once after align. Stops if a piece it would cut isn't quiet."""
import json, sys, wave
import numpy as np
S = f'episodes/{sys.argv[1]}/'; num = [a for a in sys.argv[2:] if ':' not in a and '=' not in a]; keep_ = {k: float(v) for k, v in (a.split('=') for a in sys.argv[2:] if '=' in a)}; hold = dict(a.split(':') for a in sys.argv[2:] if ':' in a)
btw, ins = (float(x) for x in (num + ['.42', '.36'][len(num):]))
t = json.load(open(S + 'timings.json')); ep = json.load(open(S + 'episode.json')); ids = [b['id'] for b in ep['beats']]
w = wave.open(S + 'narration.wav'); pr = w.getparams(); x = np.frombuffer(w.readframes(pr.nframes), np.int16); w.close(); r = pr.framerate
loud = np.sqrt(np.mean(x.astype(float) ** 2)); cuts = []; W = t['words']
for a, b in zip(W, W[1:]):
    silent = [ids[i] for i in range(a['beat'] + 1, b['beat'])]
    lim = sum(float(hold[i]) for i in silent if i in hold) + btw if silent else ins if a['beat'] == b['beat'] else btw
    lim = keep_.get(a['w'], lim); gap = b['a'] - a['b']
    if gap <= lim + .02: continue
    n = gap - lim; m = a['b'] + (gap - n) * (.5 if not silent else .11); s = x[int(m * r):int((m + n) * r)].astype(float); f = r // 50
    peak = max(np.sqrt(np.mean(s[i:i + f] ** 2)) for i in range(0, max(1, len(s) - f), f)) if len(s) > f else 0
    if peak > loud * .3: print(f"skipped after '{a['w']}' {m:.2f}: not quiet ({peak / loud:.2f})"); continue
    cuts.append((m, n)); print(f"after '{a['w']}' {gap:.2f} -> {lim:.2f}")
mv = lambda v: round(v - sum(min(n, max(0, v - m)) for m, n in cuts), 3)
for q in W + t.get('captions', []): q['a'], q['b'] = mv(q['a']), mv(q['b'])
for q in t['beats']: q['start'], q['end'] = mv(q['start']), mv(q['end'])
t['dur'] = mv(t['dur'])
keep = np.ones(len(x), bool)
for m, n in cuts: keep[int(m * r):int((m + n) * r)] = False
w = wave.open(S + 'narration.wav', 'wb'); w.setparams(pr); w.writeframes(x[keep].tobytes()); w.close()
assert abs(keep.sum() / r - t['dur']) < .1, (keep.sum() / r, t['dur'])
json.dump(t, open(S + 'timings.json', 'w'), indent=1); print('now', t['dur'], 's')
