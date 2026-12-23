# How to write an episode

(The fuller version for Gemini, with truth and anti-repetition rules, is `prompts/gemini-brief.md`. Follow that too.)

You are writing `episode.json` for the history channel named in `config/channel.json` (`name`, `handle`). It is rendered by a Remotion pipeline as a 9:16 Short and a 16:9 video from the same beats. Visual style: an archive "light table" — dark slate, amber mono header plates, maps with an ink route drawn by a pen nib, prints of archival photos, red rubber stamps, word-by-word captions.

## The formula

1. **One moment, not a topic.** Not "the story of Everest" but "11:30 a.m., 29 May 1953: fifteen minutes on top." Anchor the hook to an exact date and, when known, the hour. The channel's signature is the hour.
2. **Hook in the first sentence.** Date and time, a named person or a concrete number, then the twist. No "Did you know", no "In this video", no "little did they know".
3. **One question runs through the video** (why did it fail? how did the news get out? who was first?). Every beat moves it forward. Answer it before the end.
4. **Named people and exact numbers.** Prefer "Tenzing Norgay, 250 metres short" over "a climber came close".
5. **Causal chain:** this happened, so this, which meant this. Geography and money often explain "why".
6. **End on the most surprising sourced fact.** The last line must not repeat an earlier beat; end on the most surprising sourced fact.
7. **Honesty:** no invented quotes or dialogue. If something is disputed, say so ("historians disagree"). Every number, date, name and quote must be in FACTS.md with a source.

## Length

- Set `"tone"`: `grave` (deaths, disasters; slow, measured), `neutral` (most stories) or `brisk` (odd or light stories, no deaths at their centre). The voice stays Enzo; the tone sets the delivery and pace (`config/channel.json` gemini.tones).
- Short: 95–115 spoken words if grave, 120–146 if neutral, 135–164 if brisk (≈ 50–60 s). 5–8 beats; a beat is one idea, 1–2 sentences, 4–12 s.
- Long-form: 900–1,500 words, 30–60 beats. Use `title` beats as chapter cards, with empty narration: `{"id": "ch2", "say": "", "scene": {"type": "title", "kicker": "Chapter 2", "title": "The first convoy"}}`. **Never have the narrator read a chapter number or name.** The card is a silent break of about three seconds while the music lifts; the pipeline opens the pause in the recording. The next line starts the new scene and doesn't repeat the title.
- Write for the ear: short sentences, numbers as they are said. Avoid parentheses, abbreviations and symbols in `say` (write "metres", not "m").

## Voice direction

Give the voice a direction written for this story in `"voice": {"style": "…"}` (it replaces the tone's default). Three parts, two or three sentences: the tone's delivery and pace in plain words, one picture from the story's own world for the voice to sit in, and "no hype, no sing-song". Example for a 1904 police-records story: "Gritty, understated documentary narrator. Calm, slightly dry and crisp, like pulling dusty Victorian charge books off a police shelf. Brisk conversational pace, no hype, no sing-song." Don't name a speed in numbers, a person to imitate, an accent, or a voice: the voice is always Enzo and the pace comes from the tone.

Rhythm comes from the writing first, tags second: a dash before a turn, a short question the next sentence answers ("Stephen McNickle? He broke into a draper's shop…"), a three-word sentence after a long one.

## Voice tags

Add voice tags so the read sounds like a person telling the story, not a list being read. Put them in an optional `tts` field: the beat's `say` **word for word, same punctuation**, with tags in angle brackets where the sound happens. The check refuses a `tts` whose words differ from `say`, and the voice then reads `say`. On-screen text, captions and the fact-check use `say` only.

- Pauses: `<short pause>` before a reveal, a number that matters or a turn ("…and then <short pause> the tanker hit a mine."); `<long pause>` only after a death, or before the final line. About one pause per 2–3 beats; never two in a row.
- Breath and reactions, rarely, where a narrator would really make them: `<breath>` before a long sentence after a hard moment, `<exhales>` or `<sigh>` after a loss or a blunder. At most one every 4–5 beats, none in the first beat of a Short.
- Never in this channel: laughter (`<laugh>`, `<chuckle>`…), `<gasp>`, `<shout>`, `<scream>`, `<cry>`, `<sob>`, `<whispers>`; nothing that plays a person in the story. The narrator reacts to the story; it never acts out the scene.
- Angle brackets only: `[...]` marks speakers on this voice model. No sound effects (explosions, applause); the pipeline adds sfx.
- Leave `tts` out of a beat that needs no tag. `grave` episodes use pauses, almost no reactions.

## episode.json

```jsonc
{
  "slug": "kebab-case",
  "title": "YouTube title, ≤ 70 chars, the moment + the twist",
  "hook": "One-sentence description opener",
  "tags": ["history", "..."],
  "thumbnail": { "text": "≤ 5 words", "kicker": "PLACE · YEAR", "src": "assetKey" },  // long-form only; fact-checked like other on-screen text
  "beats": [ { "id": "hook", "say": "…", "tts": "… <short pause> …", "header": ["MAY 29, 1953:", "11:30 A.M."], "scene": { … }, "stamp": { … } } ],
  "sources": ["Author (year). Title. Publisher.", "Archive / museum page …"],
  "assets": { "hunt": { "file": "img/hunt.jpg", "commons": "File:Exact Commons title.jpg" } }
}
```

- `header`: 1–2 UPPER-CASE lines, ≤ 24 characters each. First line usually a date + colon.
- `stamp` (optional, at most 2 per Short): `{ "top": "RESULT:", "main": "EMPTY-HANDED", "at": "empty" }`, main ≤ 20 chars.
- `at` fields name a **word spoken in that beat** ("tokyo", or "tokyo#2" for the second one). The visual lands on that word. A number means seconds from the beat start.
- `sfx` (optional): `[{ "type": "stamp|tick|paper|whoosh|glass|scratch|switch", "at": "word" }]`. Stamps, pins, routes, bars and counts already get quiet sounds. Cuts and chapter cards get none on purpose (on a chapter card the music swells instead). No whooshes: they cheapen a serious story. Add a sound only where it marks something.

## Scenes

| type | use for | fields |
|---|---|---|
| `count` | the hook number | `value, from?, prefix?, suffix?, label, sub?, decimals?` |
| `map` | where things happened, routes, journeys | `points[{name, lon, lat, at?, label?: left/right/above/below/none, kind?: pin/target/quiet}]`, `route?[{from, to, via?, at?, bend?, dur?}]`, `span?: [startDeg, endDeg]`, `center?: [lon, lat]`, `borders?` |
| `photo` | archival photographs | `src` (asset key), `mode: full|print`, `focus?: [x,y] 0–1`, `zoom?: [a,b]`, `label?`, `sub?` |
| `dossier` | introducing a person | `src, name, years?, facts?[]` (≤ 3 short facts) |
| `bars` | comparing 2–4 quantities | `title?, items[{label, value, note?, at?, dim?}]` |
| `timeline` | 2–5 dated events | `items[{year, label, at?}]` |
| `versus` | either/or, claim vs fact, two people | `title?, left{lines[], foot?}, right{lines[], foot?}, at?` |
| `quote` | a real, sourced quotation (≤ 25 words) | `text, who, when?, at?` — the narrator reads the quote aloud, word for word, inside `say`; put `at` on the quote's first word, so it appears as it is spoken |
| `broll` | video clips (archive film, Veo) | `src, ai?: true for AI footage, start?, label?` |
| `broll` (reconstruction) | a moment with no footage or photo: a drawn map or diagram, labelled RECONSTRUCTION | `src` = an asset with `recon: {labels: [...]}`, one beat per asset; every on-screen word must be one of its labels |
| `broll` with `hold` | real footage heard with **its own sound** (a radio call, guns, engines): narrator and music stop for `hold` seconds (2–20, best 6–12) | `"say": ""`, `src`, `hold`, `label` (what it is, when), `heard: [{"from": 0.1, "to": 2.9, "text": "…"}]` (every word spoken in the clip, in seconds; shown on screen and added to the YouTube captions). Two or three per long video at most. Listen to the clip first: no music, no other narrator over it, sound at normal speed and kept in the file. Name the speaker only if a source does; the words heard get a FACTS row |
| `title` | silent chapter card (`"say": ""`) / final line | `kicker?, title` |

Map notes: coordinates in decimal degrees. A map beat must not cross the 180° meridian. For points closer than ~1° apart, set `span` (e.g. `[14, 4]`) and `center` so they don't overlap. Use `kind: "target"` (red) for the place the story is about.

Visual rhythm for a Short: alternate scene types; no two maps in a row unless it's a journey; at least one map and one human (photo/dossier) when images exist.

## Images and footage

- Prefer public-domain or CC BY / CC BY-SA files on Wikimedia Commons, US federal works (NARA, Library of Congress, DoD), and museum open-access collections. Put the exact Commons title in `assets.<key>.commons`; `npm run images` downloads it and records author and license.
- Never NC or ND licences, never news-agency photos (AP, Getty, Reuters) unless the user licensed them.
- AI footage (Veo) only for atmosphere that was never filmed (weather, sea, a generic street), never for real identifiable people or as a stand-in for a real photograph. Mark it `"ai": true`.

## FACTS.md

A table: `| Claim | Source | Status |`. One row per number, date, name, quote and causal claim. Status is `to verify` until the user checks it; only the user marks rows `verified`.
