"""Reconstruction scene (cinematic-skill film engine). Rendered by: npm run recon -- <slug> <key>

Rules (see README → Reconstructions):
- Draw only what the sources say. Every on-screen word goes through T(), and T() accepts only the
  asset's "labels" in episode.json, which the fact-check reads.
- In 9:16, make every label at least 40 px tall in the finished 1080 px frame: it is read on a phone. If the clip
  opens a Short, keep labels out of the top 40 % for its first 3 seconds (the opening line stands there).
- Leave the top 22 % (header plate) and bottom 25 % (captions, Shorts) free of anything important.
- 9:16 needs its own layout: branch on SHORT, or use frame(wide_value, short_value).
- Times: doc.L(i) / doc.E(i) = start / end of sentence i of this beat's narration, doc.W(i, "word").
Skill reference: .cache/cinematic-skill/skills/cinematic-film/references/film.md
"""
from engine import BigText, PenMark
from chronicle import SHORT, T, film as new_film, frame

AMBER = (255, 162, 87)


def build_film(doc):
    L, E, W = doc.L, doc.E, doc.W
    film = new_film(doc, look="slate")     # no fade to black: the clip cuts into the episode
    film.add(BigText(T("REPLACE ME"), 0, 0, frame(700, 520), L(1), rgb=(236, 230, 216), type_on=0.6))
    film.add(PenMark("underline", 0, frame(260, 220), frame(3600, 2600), 60, t_in=E(1) - 0.4, dur=0.5, width=34, rgb=AMBER))
    film.shot(0.0, 0, 0, frame(0.45, 0.35))
    film.shot(doc.duration, 0, 0, frame(0.55, 0.42))
    return film
