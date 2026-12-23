"""Naval pieces for reconstructions: ships that sail along a path, helicopters, gunfire, mines, blasts.

All positions are world px (the engine's 4K-at-zoom-1 space). Times are seconds in the beat.
Keys are [(t, value), ...] lists, eased between neighbours.
"""
import math

import skia
from engine import CREAM, BigText, Item, draw_text, ease_in_out, paint, ramp

AMBER = (255, 162, 87)
RED = (214, 64, 48)
IRAN = (226, 120, 98)       # Iranian ships: a warm red, distinct from the amber U.S. tanker
NAVY = (176, 208, 230)      # U.S. warships


def keyed(keys, t):
    """Eased value at time t from [(t, v), ...] (v a number or a tuple)."""
    if t <= keys[0][0]:
        return keys[0][1]
    for (t0, v0), (t1, v1) in zip(keys, keys[1:]):
        if t <= t1:
            u = ease_in_out((t - t0) / (t1 - t0)) if t1 > t0 else 1.0
            if isinstance(v0, tuple):
                return tuple(a + (b - a) * u for a, b in zip(v0, v1))
            return v0 + (v1 - v0) * u
    return keys[-1][1]


class Ship(Item):
    """A hull on a polyline. keys = [(t, fraction 0..1 of the path)], so it can stop, or back down (fraction going
    down) with its bow still pointing along the path. label follows the ship."""
    z = 34

    def __init__(self, pts, keys, length=320, rgb=CREAM, t_in=0.0, t_out=None, label=None, label_t=None,
                 label_size=110, label_dx=260, label_dy=140, wake=False):
        super().__init__(t_in, t_out)
        self.keys, self.len, self.rgb, self.wake = keys, length, rgb, wake
        self.label, self.label_t, self.ls, self.ldx, self.ldy = label, label_t if label_t is not None else t_in, label_size, label_dx, label_dy
        self.path = skia.Path(); self.path.moveTo(*pts[0])
        for p in pts[1:]:
            self.path.lineTo(*p)
        self.pm = skia.PathMeasure(self.path, False); self.total = self.pm.getLength()
        self.box = self.path.getBounds().makeOutset(900, 900)

    def bounds(self, res):
        return self.box

    def pos(self, t):
        p, tan = self.pm.getPosTan(max(0.0, min(1.0, keyed(self.keys, t))) * self.total)
        return p.x(), p.y(), math.degrees(math.atan2(tan.y(), tan.x()))

    def draw(self, c, res, t):
        a = min(1.0, ramp(t, self.t_in, 0.4)) * self.fade(t)
        x, y, ang = self.pos(t)
        if self.wake:   # a fading line behind the ship along the path it has covered
            s1 = max(0.0, min(1.0, keyed(self.keys, t))) * self.total
            seg = skia.Path(); self.pm.getSegment(max(0.0, s1 - 1400), s1, seg, True)
            c.drawPath(seg, paint(CREAM, 0.28 * a, stroke=10))
        c.save(); c.translate(x, y); c.rotate(ang)
        L, W = self.len, self.len * 0.22
        hull = skia.Path(); hull.moveTo(L / 2, 0); hull.quadTo(L * 0.3, -W / 2, -L / 2, -W / 2)
        hull.lineTo(-L / 2, W / 2); hull.quadTo(L * 0.3, W / 2, L / 2, 0)
        c.drawPath(hull, paint((0, 0, 0), 0.45 * a, blur=10))
        c.drawPath(hull, paint(self.rgb, a))
        c.restore()
        if self.label and t >= self.label_t:
            draw_text(c, res, self.label, x + self.ldx, y + self.ldy, self.ls, font="label", rgb=self.rgb, a=a * min(1.0, ramp(t, self.label_t, 0.4)))


class Heli(Item):
    """A helicopter glyph (body + spinning rotor disc) moving through keyed positions."""
    z = 40

    def __init__(self, keys, t_in, t_out=None, size=150, rgb=NAVY):
        super().__init__(t_in, t_out)
        self.keys, self.size, self.rgb = keys, size, rgb

    def bounds(self, res):
        xs = [k[1][0] for k in self.keys]; ys = [k[1][1] for k in self.keys]
        return skia.Rect.MakeLTRB(min(xs) - 600, min(ys) - 600, max(xs) + 600, max(ys) + 600)

    def at(self, t):
        return keyed(self.keys, t)

    def draw(self, c, res, t):
        a = min(1.0, ramp(t, self.t_in, 0.4)) * self.fade(t)
        x, y = self.at(t); s = self.size
        c.drawCircle(x, y, s * 0.95, paint(self.rgb, 0.18 * a))
        c.drawCircle(x, y, s * 0.95, paint(self.rgb, 0.5 * a, stroke=6))
        sp = t * 9.0   # rotor
        for k in range(2):
            ang = sp + k * math.pi / 2
            c.drawLine(x - math.cos(ang) * s, y - math.sin(ang) * s, x + math.cos(ang) * s, y + math.sin(ang) * s, paint(self.rgb, 0.7 * a, stroke=8))
        c.drawCircle(x, y, s * 0.28, paint(self.rgb, a))


class Fire(Item):
    """Bursts of tracer from a moving shooter (an object with .at(t) or a fixed point) to a target, during [t0, t1]."""
    z = 38

    def __init__(self, shooter, target, t0, t1, rgb=AMBER):
        super().__init__(t0, t1)
        self.shooter, self.target, self.t0, self.t1, self.rgb = shooter, target, t0, t1, rgb

    def bounds(self, res):
        return None

    def cues(self):
        return [("tick", self.t0 + k * 0.25, 0.4, {}) for k in range(int((self.t1 - self.t0) / 0.25))]

    def draw(self, c, res, t):
        if not (self.t0 <= t <= self.t1):
            return
        sx, sy = self.shooter.at(t) if hasattr(self.shooter, "at") else self.shooter
        tx, ty = self.target(t) if callable(self.target) else self.target   # a callable target follows a moving ship
        for k in range(3):
            u = ((t * 3.1 + k / 3) % 1.0)
            x0, y0 = sx + (tx - sx) * u, sy + (ty - sy) * u
            x1, y1 = sx + (tx - sx) * min(1, u + 0.12), sy + (ty - sy) * min(1, u + 0.12)
            c.drawLine(x0, y0, x1, y1, paint(self.rgb, 0.9, stroke=12))
        c.drawCircle(tx, ty, 70 + 40 * math.sin(t * 40), paint((255, 236, 200), 0.5, blur=20))


class Mines(Item):
    """Mine dots that appear one by one (t_in..t_full), optionally dim to `dim` at t_dim (unseen), with some
    indices re-lit at t_lit (sighted)."""
    z = 30

    def __init__(self, points, t_in, t_full, t_dim=None, dim=0.15, lit=(), t_lit=None, r=34, rgb=RED, t_out=None):
        super().__init__(t_in, t_out)
        self.pts, self.t_full, self.t_dim, self.dim, self.lit, self.t_lit, self.r, self.rgb = points, t_full, t_dim, dim, set(lit), t_lit, r, rgb

    def bounds(self, res):
        xs = [p[0] for p in self.pts]; ys = [p[1] for p in self.pts]
        return skia.Rect.MakeLTRB(min(xs) - 200, min(ys) - 200, max(xs) + 200, max(ys) + 200)

    def draw(self, c, res, t):
        n = len(self.pts)
        for i, (x, y) in enumerate(self.pts):
            ti = self.t_in + (self.t_full - self.t_in) * i / max(1, n - 1)
            a = min(1.0, ramp(t, ti, 0.3)) * self.fade(t)
            if self.t_dim is not None:
                a *= 1 - (1 - self.dim) * ramp(t, self.t_dim, 0.6)
            if i in self.lit and self.t_lit is not None:
                a = max(a, min(1.0, ramp(t, self.t_lit, 0.3)) * self.fade(t))
                if t >= self.t_lit:
                    c.drawCircle(x, y, self.r * (2.2 + 0.5 * math.sin(t * 6)), paint(self.rgb, 0.5 * a, stroke=6))
            if a <= 0:
                continue
            c.drawCircle(x, y, self.r, paint(self.rgb, a))
            for k in range(6):   # horns of a contact mine
                ang = k * math.pi / 3
                c.drawLine(x + math.cos(ang) * self.r, y + math.sin(ang) * self.r, x + math.cos(ang) * self.r * 1.45, y + math.sin(ang) * self.r * 1.45, paint(self.rgb, a, stroke=7))


class Blast(Item):
    """An expanding ring and flash."""
    z = 36

    def __init__(self, x, y, t_in, size=1.0, shake=22.0):
        super().__init__(t_in); self.x, self.y, self.s, self.sh = x, y, size, shake

    def bounds(self, res):
        r = 1400 * self.s
        return skia.Rect.MakeXYWH(self.x - r, self.y - r, 2 * r, 2 * r)

    def cues(self):
        return [("boom", self.t_in, 0.9, {})]

    def shakes(self):
        return [(self.t_in, self.sh, 0.5)] if self.sh else []

    def draw(self, c, res, t):
        u = ramp(t, self.t_in, 1.4)
        if u <= 0 or u >= 1:
            return
        c.drawCircle(self.x, self.y, (120 + 1100 * u) * self.s, paint(AMBER, 0.9 * (1 - u), stroke=(40 * (1 - u) + 6) * self.s))
        c.drawCircle(self.x, self.y, (260 * (1 - u) + 40) * self.s, paint((255, 236, 200), 0.8 * (1 - u), blur=30))


class Smoke(Item):
    """A burning ship or platform: a flickering glow and a drifting smoke plume from t_in on."""
    z = 35

    def __init__(self, x, y, t_in, size=1.0, t_out=None):
        super().__init__(t_in, t_out); self.x, self.y, self.s = x, y, size

    def bounds(self, res):
        return skia.Rect.MakeXYWH(self.x - 900, self.y - 1200, 1800, 1600)

    def draw(self, c, res, t):
        a = min(1.0, ramp(t, self.t_in, 0.8)) * self.fade(t)
        if a <= 0:
            return
        c.drawCircle(self.x, self.y, (90 + 18 * math.sin(t * 13)) * self.s, paint(AMBER, 0.75 * a, blur=26))
        for k in range(5):
            u = ((t - self.t_in) * 0.35 + k / 5) % 1.0
            c.drawCircle(self.x + 260 * u * self.s, self.y - 700 * u * self.s, (60 + 220 * u) * self.s, paint((70, 70, 74), 0.45 * a * (1 - u), blur=30))


class Note(BigText):
    """Small print fixed to the screen instead of the world ("POSITIONS APPROXIMATE"), so camera moves never clip it.
    y is the fraction of the frame height; size is in 4K screen pixels."""

    def __init__(self, text, t_in, t_out=None, y=0.72, size=125):
        super().__init__(text, 0, 0, size, t_in, t_out, font="label", rgb=(190, 190, 190), grunge=False, shadow=False)
        self.fy = y

    def bounds(self, res):
        return skia.Rect.MakeLTRB(-1e6, -1e6, 1e6, 1e6)

    def draw(self, c, res, t):
        v = c.getLocalClipBounds()  # what the camera sees, in world units
        k = v.width() / 3840
        c.save(); c.translate(v.centerX(), v.top() + v.height() * self.fy); c.scale(k, k)
        super().draw(c, res, t)
        c.restore()
