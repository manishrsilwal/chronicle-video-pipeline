"""Helpers for a reconstruction scene (episodes/<slug>/recon/<key>/scene.py), rendered by `npm run recon`.

    from chronicle import T, SHORT, frame
    film.add(BigText(T("24 JULY 1987"), ...))         # every on-screen word goes through T()
    if SHORT: film.shot(...)                           # 9:16 needs its own layout and camera keys

T() refuses text that is not in the asset's "labels" in episode.json, the list the fact-check reads,
so a reconstruction can't show an unchecked word, number or name.
"""
import json
import os
import pathlib

PROJECT = pathlib.Path(os.environ.get("RECON_PROJECT", "."))
FORMAT = os.environ.get("RECON_FORMAT", "wide")
SHORT = FORMAT == "short"
_LABELS = json.loads((PROJECT / "labels.json").read_text()) if (PROJECT / "labels.json").exists() else []


def T(text):
    """On-screen text: must match one of the asset's fact-checked labels exactly."""
    if text not in _LABELS:
        raise SystemExit(f"recon text {text!r} is not in the asset's labels (episode.json), so it has not been fact-checked. Labels: {_LABELS}")
    return text


def film(doc, look="slate"):
    """The engine's Film for one beat: no fade from or to black, since the clip cuts in and out of the episode."""
    from engine import Film
    f = Film(doc.duration, fps=30, look=look)
    f.fade_in, f.fade_out = 0.0, 0.0
    return f


def frame(wide, short):
    """Pick a value by format: frame((x, y, zoom), (x, y, zoom))."""
    return short if SHORT else wide
