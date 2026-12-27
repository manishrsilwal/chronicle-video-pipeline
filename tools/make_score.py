"""A score that follows the scenes: one track for the whole video, timed by timings.json. Run after align or a changed cue:
   .cache/cinematic-venv/bin/python tools/make_score.py <slug>     then set "music": "sound/score.wav" in episode.json
Cues: episodes/<slug>/sound/score.json, a list of [when, mood, level dB, fade-in s]. when = "beat" or "beat:word" or "beat:word#2", with an
optional "-0.8" / "+0.5" at the end. Moods: see MOODS; "silence" stops the music dead. "gramophone" adds an old record over a low note.
Every sound is made here, like make_music.py: no samples, nothing to clear. (Yankee Doodle is an 18th-century tune.)"""
import json, re, sys, wave
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from scipy.signal import butter, fftconvolve, sosfilt

SR = 24000
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
filt = lambda x, fc, kind="low", n=2: sosfilt(butter(n, fc, kind, fs=SR, output="sos"), x)
G, Eb, Cm, Dm, Bb, Ab = (31, [50, 58, 62]), (27, [51, 58, 65]), (36, [51, 55, 62]), (26, [50, 57, 60]), (34, [53, 60, 62]), (32, [51, 56, 63])
# chords and seconds each; pulse/osti = beats a minute at the start and end; piano = (seconds between notes, notes); high = level of the thin top note
MOODS = {
    "theme":   dict(ch=[G, Eb, Cm, Dm, Bb, Eb], sec=9, st=1.0, bright=1300, pulse=(66, 66), pg=.7, piano=(2.27, [74, 70, 69, 67, 74, 72, 70, None, 69, 66, 62, None])),
    "dread":   dict(ch=[G, G, Ab], sec=11, st=.55, bright=600, pulse=(50, 50), pg=.9, high=.35),
    "build":   dict(ch=[G, Ab], sec=8, st=.7, bright=900, pulse=(60, 108), pg=1.0, osti=(120, 216), og=.5, high=.6, rise=1),
    "chase":   dict(ch=[G, Eb, Cm, Ab], sec=3.6, st=.8, bright=1700, pulse=(132, 138), pg=1.3, osti=(264, 276), og=1.0, high=.4),
    "cold":    dict(ch=[(31, [62, 69, 74]), (27, [62, 67, 70])], sec=10, st=.45, bright=1500, high=.5, piano=(4.6, [86, 81, None, 79, 74, None])),
    "clinic":  dict(ch=[Cm, Dm], sec=12, st=.35, bright=700, osti=(84, 84), og=.55, piano=(5.7, [67, 66, None, 63, 62, None])),
    "inquiry": dict(ch=[G, Cm, Eb, Dm], sec=7, st=.7, bright=1000, pulse=(48, 48), pg=.6, osti=(192, 192), og=.5),
    "still":   dict(ch=[G, Eb], sec=12, st=.6, bright=700),
    "gramophone": dict(ch=[G], sec=14, st=.35, bright=450, record=1),
}
YANKEE = "G G A B G B A D G G A B G . F D G G A B C B A G F D E F G . G .".split()
NOTE = dict(G=67, A=69, B=71, C=72, D=62, E=64, F=66)


def render(job):
    """one section, with its own fades"""
    t0, t1, mood, level, fin, fout, seed = job
    m, rng, L = MOODS[mood], np.random.default_rng(seed), t1 - t0
    N = int((L + fout) * SR); dry, wet = np.zeros((2, N), np.float32), np.zeros((2, N), np.float32); T = np.arange(N) / SR

    def put(x, at, pan=0.0, send=.5, gain=1.0):
        a = int(max(0, at) * SR); x = x[:max(0, N - a)]
        for c, g in enumerate((np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4))):
            dry[c, a:a + len(x)] += x * g * gain; wet[c, a:a + len(x)] += x * g * gain * send

    def strings(n, d, bright, trem=0):
        t = np.arange(int(d * SR)) / SR; out = 0
        for _ in range(3):
            f = hz(n) * (1 + rng.normal(0, 9e-4)); vib = .0022 * np.sin(2 * np.pi * rng.uniform(4.3, 5.4) * t + rng.uniform(0, 6)) * np.minimum(1, t / 2.5)
            ph = 2 * np.pi * np.cumsum(f * (1 + vib)) / SR
            out = out + sum(np.sin(k * ph + rng.uniform(0, 6)) / k ** 1.25 for k in range(1, 10) if k * hz(n) < SR / 2.2)
        x = (out / 3 + filt(rng.standard_normal(len(t)), [300, 1500], "band") * .05) * np.sin(np.pi * np.clip(t / d, 0, 1)) ** .6
        return filt(x * (1 - trem * (.5 + .5 * np.sin(2 * np.pi * 7.5 * t))), bright)

    def piano(n, hard, d=6.0):
        t, f = np.arange(int(d * SR)) / SR, hz(n)
        x = sum(np.sin(2 * np.pi * f * k * np.sqrt(1 + 3e-4 * k * k) * (1 + c) * t + k * c * 900) * k ** -(2.5 - hard) * np.exp(-t * (.45 + .32 * k) * f / 330) for k in range(1, 8) for c in (-2.5e-4, 3e-4))
        return (x + filt(rng.standard_normal(len(t)) * np.exp(-t * 60), 500) * .35) * np.minimum(1, t / .006) * np.minimum(1, (d - t) / .5) * hard

    def beats(b0, b1):
        """beat times while the tempo moves from b0 to b1"""
        t, out = 0.0, []
        while t < L + fout: out.append(t); t += 60 / (b0 + (b1 - b0) * min(1, t / L))
        return out

    chord = lambda t: m["ch"][int(t / m["sec"]) % len(m["ch"])]
    grow = (lambda t: .6 + .9 * min(1, t / L)) if m.get("rise") else (lambda t: 1.0)
    t = 0.0
    while t < L + fout:
        bass, voices = chord(t + .01); d = m["sec"] + 2.5
        put(strings(bass, d, 420), t - 1, 0, .3, .30 * grow(t))
        for v, pan in zip(voices, (-.55, .1, .6)): put(strings(v, d, m["bright"], .5 * bool(m.get("rise"))), t - 1 + rng.uniform(0, .3), pan, .7, .10 * m["st"] * grow(t))
        t += m["sec"]
    if "pulse" in m:   # a heartbeat, not a drum kit
        p = np.arange(int(1.1 * SR)) / SR
        for i, at in enumerate(beats(*m["pulse"])):
            f = hz(chord(at)[0] + 12)
            hit = np.sin(2 * np.pi * f * p + 1.5 * np.exp(-p * 30)) * np.exp(-p * 5) * np.minimum(1, p / .008)
            put(hit, at, 0, .2, .26 * m["pg"] * grow(at) * (1 if i % 4 == 0 else .6))
            if mood == "dread": put(hit, at + .26, 0, .2, .13 * m["pg"])
    if "osti" in m:    # short bowed low notes, 3 + 3 + 2
        p = np.arange(int(.42 * SR)) / SR
        for i, at in enumerate(beats(*m["osti"])):
            bass, voices = chord(at); n = [bass + 12, voices[0], bass + 12, voices[1], bass + 12, voices[0], voices[1], voices[0]][i % 8]; acc = 1 if i % 8 in (0, 3, 6) else .5
            x = sum(np.sin(2 * np.pi * hz(n) * k * p + k) / k ** 1.1 for k in range(1, 9)) * np.exp(-p * 9) * np.minimum(1, p / .012)
            put(filt(x, 1500), at + rng.normal(0, .004), .35 * (-1) ** i, .4, .11 * m["og"] * acc * grow(at))
    if "high" in m:
        x = np.sin(2 * np.pi * hz(86) * T + .8 * np.sin(2 * np.pi * .23 * T)) + .8 * np.sin(2 * np.pi * hz(87) * T) * (.5 + .5 * np.sin(2 * np.pi * .11 * T))
        x *= np.sin(np.pi * T / 9) ** 2   # it comes and goes; a constant one is a whine
        put(x * np.array([grow(a) for a in T[::SR // 10]]).repeat(SR // 10)[:N] ** 2, 0, .2, .9, .008 * m["high"])
    if "piano" in m:
        every, notes = m["piano"]
        for i in range(int(L / every)):
            n = notes[i % len(notes)]
            if n: put(piano(n, .65 if i % 4 == 0 else .5), .6 + i * every + rng.normal(0, .015), (n - 70) / 30, .9, .34)
    if m.get("record"):   # heard through a ceiling: thin, a little warped, surface noise
        x = np.zeros(N); step = .25; at, i = .3, 0
        while at < L:
            n = YANKEE[i % len(YANKEE)]
            if n != ".":
                p = np.arange(int(step * 1.05 * SR)) / SR; a = int(at * SR); ph = 2 * np.pi * hz(NOTE[n] + 12) * p * (1 + .004 * np.sin(2 * np.pi * 1.3 * at))
                y = sum(np.sin(k * ph) / k for k in range(1, 6)) * np.minimum(1, p / .01) * np.exp(-p * 3); y = y[:N - a]; x[a:a + len(y)] += y
            if i % 2 == 0:
                p = np.arange(int(.2 * SR)) / SR; a = int(at * SR); y = np.sin(2 * np.pi * hz(43 if i % 4 == 0 else 50) * 2 * p) * np.exp(-p * 9); y = y[:N - a]; x[a:a + len(y)] += y * .8
            at += step; i += 1
        crackle = (rng.random(N) > .9994) * rng.normal(0, 3, N) + rng.standard_normal(N) * .05
        put(filt(filt(x + crackle, 420, "high"), 1500), 0, .35, .9, .085)
    env = np.minimum(1, T / max(fin, .02)) * np.clip((L + fout - T) / max(fout, .02), 0, 1); g = 10 ** (level / 20)
    return t0, dry * np.sqrt(env) * g, wet * np.sqrt(env) * g


def main(slug):
    D = Path("episodes") / slug; ep, tm = json.load(open(D / "episode.json")), json.load(open(D / "timings.json"))
    ids = [b["id"] for b in ep["beats"]]; clean = lambda w: re.sub(r"[^a-z0-9]", "", w.lower())

    def when(s):
        b, word, nth, off = re.fullmatch(r"([a-z0-9]+)(?::([\w']+?))?(?:#(\d+))?([+-][\d.]+)?", s).groups(); i = ids.index(b)
        if not word: return max(0, tm["beats"][i]["start"] - .15 + float(off or 0))
        hits = [w["a"] for w in tm["words"] if w["beat"] == i and clean(w["w"]) == clean(word)]
        if len(hits) < int(nth or 1): raise SystemExit(f'score.json: "{s}": the word is not in that beat')
        return hits[int(nth or 1) - 1] + float(off or 0)

    cues = [(when(c[0]), c[1], c[2] if len(c) > 2 else 0, c[3] if len(c) > 3 else 1.8) for c in json.load(open(D / "sound/score.json"))]
    assert all(a[0] < b[0] for a, b in zip(cues, cues[1:])), [(a, b) for a, b in zip(cues, cues[1:]) if a[0] >= b[0]]
    total = tm["dur"] + 20; jobs = []
    for i, (t, mood, lv, fin) in enumerate(cues):
        end = cues[i + 1][0] if i + 1 < len(cues) else total
        if mood != "silence": jobs.append((t, end, mood, lv, fin, .12 if i + 1 < len(cues) and cues[i + 1][1] == "silence" else 1.8, 1916 + i))
    N = int((total + 4) * SR); dry, wet = np.zeros((2, N), np.float32), np.zeros((2, N), np.float32)
    with Pool(3) as p:
        for t0, d, w in p.imap_unordered(render, jobs):
            a = int(t0 * SR); d, w = d[:, :N - a], w[:, :N - a]; dry[:, a:a + d.shape[1]] += d; wet[:, a:a + w.shape[1]] += w
    rng = np.random.default_rng(7); t = np.arange(int(2.6 * SR)) / SR; mix = np.zeros_like(dry)
    for c in (0, 1):
        ir = filt(rng.standard_normal(len(t)) * np.exp(-t * 2.4), 2400) * np.minimum(1, t / .02)
        mix[c] = filt(filt(dry[c] + .5 * fftconvolve(wet[c], ir / np.sqrt((ir ** 2).sum()))[:N], 4200), 35, "high")
    mix = mix[:, :int(total * SR)]; mix = np.tanh(mix / np.percentile(np.abs(mix), 99.9)); mix *= 10 ** (-4 / 20) / np.abs(mix).max()
    assert np.isfinite(mix).all()
    out = D / "sound/score.wav"
    with wave.open(str(out), "wb") as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((mix.T * 32767).astype("<i2").tobytes())
    print(f"wrote {out}: {total:.0f} s, {len(jobs)} sections, {len({j[2] for j in jobs})} moods")
    for (a, b, mood, *_), in zip(jobs): print(f"{a:6.1f}-{b:6.1f} {mood:10s} {20 * np.log10(np.sqrt((mix[:, int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9):6.1f} dB")


if __name__ == "__main__": main(sys.argv[1])
