"""Leftover slivers: a shot that shows for under 0.8 s between two hard cuts, or a smeared frame at a cut.
.cache/cinematic-venv/bin/python tools/slivers.py <video.mp4>   (about 20 s for a 14-minute draft)
Each line is a place to look at, not always a fault: shaky film and fading text can trigger it."""
import subprocess
import sys

import numpy as np

MAX, FPS = 24, 30


def slivers(a):
    d = np.abs(np.diff(a.astype(np.float32), axis=0)).mean((1, 2))
    calm = lambda i: max(.5, np.median(np.r_[d[max(0, i - 6):max(0, i - 1)], d[i + 2:i + 7]]))
    cuts = [i + 1 for i in range(6, len(d) - 6) if d[i] > 8 and d[i] > 4 * calm(i)]
    return [(x, y - x) for x, y in zip(cuts, cuts[1:]) if y - x <= MAX]


if __name__ == '__main__':
    t = np.repeat(np.uint8([20] * 60 + [200] * 9 + [90] * 60), 36 * 64).reshape(-1, 36, 64)
    assert slivers(t) == [(60, 9)], 'self-check'
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-an', '-vf', f'fps={FPS},scale=64:36,format=gray', '-f', 'rawvideo', '-'], capture_output=True, check=True).stdout
    for x, n in slivers(np.frombuffer(raw, np.uint8).reshape(-1, 36, 64)):
        print(f'{x / FPS // 60:.0f}:{x / FPS % 60:05.2f}  {n} frames')
