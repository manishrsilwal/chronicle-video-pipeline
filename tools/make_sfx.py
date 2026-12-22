"""One-off: synthesise the channel's foley kit, a grain tile and a default music bed.
Everything here is generated from noise and sine waves, so there are no rights to clear.
Run again only if you want to change the sounds:  python3 tools/make_sfx.py"""
import numpy as np, wave, pathlib
from PIL import Image

SR = 48000
OUT = pathlib.Path(__file__).resolve().parent.parent / "public/brand"
rng = np.random.default_rng(7)

def t_(d): return np.arange(int(d * SR)) / SR
def noise(d): return rng.standard_normal(int(d * SR))
def env_exp(d, tau): return np.exp(-t_(d) / tau)
def norm(x): m = np.abs(x).max(); return x / m if m else x
def onepole_lp(x, fc):
    a = np.exp(-2 * np.pi * fc / SR); y = np.zeros_like(x); s = 0.0
    for i, v in enumerate(x): s = (1 - a) * v + a * s; y[i] = s
    return y
def bp(x, lo, hi):
    X = np.fft.rfft(x); f = np.fft.rfftfreq(len(x), 1 / SR); X[(f < lo) | (f > hi)] = 0; return np.fft.irfft(X, len(x))
def ring(fs, d, tau): return sum(np.sin(2 * np.pi * f * t_(d)) * a for f, a in fs) * env_exp(d, tau)

def write(name, x, peak_db=-1.0, stereo=False):
    x = norm(x) * 10 ** (peak_db / 20)
    k = min(len(x), 240); x[-k:] *= np.linspace(1, 0, k)
    data = np.stack([x, x], 1) if stereo else x[:, None]
    p = OUT / name; p.parent.mkdir(parents=True, exist_ok=True)
    with wave.open(str(p), "wb") as w:
        w.setnchannels(data.shape[1]); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(data, -1, 1) * 32767).astype("<i2").tobytes())
    print("wrote", p.relative_to(OUT.parent.parent))

def tick(f=2600): return bp(noise(.05), 1200, 6000) * env_exp(.05, .006) + .4 * ring([(f, 1)], .05, .008)
def paper(d=.45):
    t = t_(d); return bp(noise(d), 900, 6500) * np.sin(np.pi * t / d) ** 2 * (1 + .6 * norm(onepole_lp(noise(d), 18)))
def whoosh(d=.6):
    t = t_(d); x = noise(d); sweep = np.linspace(300, 3000, len(x))
    y = np.zeros_like(x); s = 0.0
    for i, v in enumerate(x): a = np.exp(-2 * np.pi * sweep[i] / SR); s = (1 - a) * v + a * s; y[i] = s
    return y * np.sin(np.pi * t / d) ** 1.5

write("sfx/tick.wav", tick())
write("sfx/paper.wav", paper())
write("sfx/whoosh.wav", whoosh())
stamp = onepole_lp(noise(.32), 260) * env_exp(.32, .06) + .5 * norm(np.sin(2 * np.pi * 92 * t_(.32)) * env_exp(.32, .08))
stamp[:len(paper(.18))] += .25 * norm(paper(.18))
write("sfx/stamp.wav", stamp)
write("sfx/glass.wav", ring([(2150, 1), (3480, .6), (5230, .35)], .8, .13))
write("sfx/switch.wav", np.concatenate([tick(900), np.zeros(10)])[:int(.9 * SR)] if False else
      np.pad(tick(900), (0, int(.9 * SR) - len(tick(900)))) + .6 * ring([(196, 1), (392, .5), (1170, .3)], .9, .25))
# pen nib scratch for the ink route
d = 1.2; t = t_(d); scr = bp(noise(d), 2500, 9000) * (.5 + .5 * np.abs(np.sin(2 * np.pi * 7 * t))) * np.clip(t / .05, 0, 1) * np.clip((d - t) / .2, 0, 1)
write("sfx/scratch.wav", scr, peak_db=-6)

# default music bed: slow D-minor pad, 96 s, loops cleanly (rights-free because it is generated here)
D = 96.0; t = t_(D); bed = np.zeros_like(t)
chords = [[50, 57, 62, 65], [46, 53, 58, 62], [48, 55, 60, 64], [45, 52, 57, 61]]  # Dm Bb C A
hz = lambda m: 440 * 2 ** ((m - 69) / 12)
seg = D / len(chords)
for i, ch in enumerate(chords):
    a, b = i * seg, (i + 1) * seg
    e = np.clip((t - a + 3) / 3, 0, 1) * np.clip((b + 3 - t) / 3, 0, 1)
    for m in ch:
        for det in (-4, 4):
            f = hz(m) * 2 ** (det / 1200)
            bed += e * (np.sin(2 * np.pi * f * t) + .3 * np.sin(4 * np.pi * f * t)) * (1 + .15 * np.sin(2 * np.pi * .07 * t + m))
bed += .6 * np.sin(2 * np.pi * hz(38) * t) * (1 + .3 * np.sin(2 * np.pi * .05 * t))
bed = onepole_lp(bed, 1400)
write("music/bed-dminor.wav", bed, peak_db=-6, stereo=True)

# film grain tile
g = (rng.standard_normal((256, 256)) * 40 + 128).clip(0, 255).astype(np.uint8)
Image.fromarray(g, "L").save(OUT / "grain.png")
print("wrote grain.png")
