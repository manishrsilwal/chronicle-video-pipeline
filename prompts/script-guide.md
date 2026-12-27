# How to write an episode

(The fuller version for Gemini, with truth and anti-repetition rules and **Writing to be watched** (hooks, holding attention, titles, each platform), is `prompts/gemini-brief.md`. Follow that too.)

You are writing `episode.json` for the history channel named in `config/channel.json` (`name`, `handle`). It is rendered by a Remotion pipeline as a 9:16 Short and a 16:9 video from the same beats. Visual style: an archive "light table" — dark slate, amber mono header plates, maps with an ink route drawn by a pen nib, prints of archival photos, red rubber stamps, word-by-word captions.

## The formula

1. **One moment, not a topic.** Not "the story of Everest" but "11:30 a.m., 29 May 1953: fifteen minutes on top." Anchor the hook to an exact date and, when known, the hour. The channel's signature is the hour.
2. **Hook in the first sentence.** (Long videos: see the next section.) Date and time, a named person or a concrete number, then the twist. No "Did you know", no "In this video", no "little did they know".
3. **One question runs through the video** (why did it fail? how did the news get out? who was first?). Every beat moves it forward. Answer it before the end. (A Short cut from a long video answers its own small question and leaves the long video's big one open.)
4. **Named people and exact numbers.** Prefer "Tenzing Norgay, 250 metres short" over "a climber came close".
5. **Causal chain:** this happened, so this, which meant this. Geography and money often explain "why".
6. **End on the most surprising sourced fact.** The last line must not repeat an earlier beat; end on the most surprising sourced fact.
7. **Honesty:** no invented quotes or dialogue. If something is disputed, say so ("historians disagree"). Every number, date, name and quote must be in FACTS.md with a source.

## Long videos: the opening, the look, the ending

Set `"look": "mono"`: pictures go near-greyscale and the one accent colour (amber) marks only the thing to look at. Rules for the writing:

1. **Open on the strangest or most dangerous fact, not on the date.** "The Navy was using a tanker as a minesweeper" comes first; the date can be focus text on the picture. Tell the whole story in small in the first 45 to 90 seconds, then go back to the start.
2. **Something new to look at at least every 6 seconds in the first minute.** Put several pictures inside one beat with `shots`. A map that only moves is still one picture. The check names every stretch over 7 seconds.
3. **One named person, early, who comes back.** Someone the sources name and describe: a captain, a sailor, a clerk, a victim. No sourced person? Say so in `notes`; never invent one.
4. **Never talk about a picture we can't show.** If the narration says "the photo of that moment", that photo must be on screen. Otherwise cut the line, or show the page that describes it.
5. **A chapter ends on a question or a turn**, and a big number gets a sourced comparison.
6. **The last beat returns to the opening picture**, which now means something else.
7. **Deaths are a plain number** (`count` with `"plain": true`): white, no counting up, quieter music.

## Length

- Set `"tone": "neutral"` for every episode, deaths included (`brisk` only for light stories; `grave` is retired: too slow). The voice stays the same; the tone sets the delivery and pace (`config/channel.json` gemini.tones).
- Short: 40–50 s, which is **105–130 spoken words** at the neutral pace (about 158 wpm inside a beat). 80 words runs only about 30 s. 5–8 beats; a beat is one idea, 1–2 sentences, 4–12 s.
- Long-form: 1,250–1,900 words (≈ 10–15 min), 30–60 beats. Use `title` beats as chapter cards, with empty narration: `{"id": "ch2", "say": "", "scene": {"type": "title", "kicker": "Chapter 2", "title": "The first convoy"}}`. **Never have the narrator read a chapter number or name.** The card is a silent break of about three seconds while the music lifts; the pipeline opens the pause in the recording. The next line starts the new scene and doesn't repeat the title.
- Write for the ear: short sentences, numbers as they are said. Avoid parentheses, abbreviations and symbols in `say` (write "metres", not "m").

## Voice direction

Give the voice a direction written for this story in `"voice": {"style": "…"}` (it replaces the tone's default). Three parts, two or three sentences: the tone's delivery and pace in plain words, one picture from the story's own world for the voice to sit in, and "no hype, no sing-song". Example for a 1904 police-records story: "Gritty, understated documentary narrator. Calm, slightly dry and crisp, like pulling dusty Victorian charge books off a police shelf. Brisk conversational pace, no hype, no sing-song." Don't name a speed in numbers, a person to imitate, an accent, or a voice: the voice is set in the config and the pace comes from the tone.

One narration, read in one go: the pipeline joins every beat's `tts` (or `say`) into a single script and voices it in one request, for long videos too. So write it as one continuous story: the end of a beat must lead into the next, also across a silent chapter card. Never prepare it in parts.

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
  "look": "mono",                       // long videos
  "thumbnail": { "text": "≤ 5 words", "kicker": "PLACE · YEAR", "src": "assetKey" },  // long-form only; fact-checked like other on-screen text
  "opener": ["FIVE CLOCKS.", "NONE AGREED."],   // Shorts: the big opening line, see below; fact-checked
  "beats": [ { "id": "hook", "say": "…", "tts": "… <short pause> …", "header": ["MAY 29, 1953:", "11:30 A.M."], "scene": { … }, "stamp": { … } } ],
  "sources": ["Author (year). Title. Publisher.", "Archive / museum page …"],
  "assets": { "hunt": { "file": "img/hunt.jpg", "commons": "File:Exact Commons title.jpg" } }
}
```

- `header`: 1–2 UPPER-CASE lines, ≤ 24 characters each. First line usually a date + colon.
- `stamp` (optional, at most 2 per Short): `{ "top": "RESULT:", "main": "EMPTY-HANDED", "at": "empty" }`, main ≤ 20 chars.
- `at` fields name a **word spoken in that beat** ("tokyo", or "tokyo#2" for the second one). The visual lands on that word. A number means seconds from the beat start.
- `musicDb` (optional): louder (+) or quieter (-) music than the channel level, in dB. Shorts with a driving track use 3.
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
| `versus` | either/or, claim vs fact, two people | `title?, left{lines[], foot?, at?}, right{lines[], foot?, at?}, at?, src?` — each card lands on its own spoken word: `left.at` (default: at once) and `right.at` (default: the scene's `at`). Cue each half on the word that names it, never seconds before or after (a box that comes early gives the answer away; a late one reads as out of sync) |
| `quote` | a real, sourced quotation (≤ 25 words) | `text, who, when?, at?` — the narrator reads the quote aloud, word for word, inside `say`; put `at` on the quote's first word, so it appears as it is spoken |
| `broll` | video clips (archive film, Veo) | `src, ai?: true for AI footage, start?, label?` |
| `broll` (reconstruction) | a moment with no footage or photo: a 3D scene (long video) or drawn map or diagram, labelled RECONSTRUCTION | `src` = an asset with `recon: {labels: [...]}`, one beat per asset; every on-screen word must be one of its labels |
| `broll` with `hold` | real footage heard with **its own sound** (a radio call, guns, engines): narrator and music stop for `hold` seconds (2–20, best 6–12) | `"say": ""`, `src`, `hold`, `label` (what it is, when), `heard: [{"from": 0.1, "to": 2.9, "text": "…"}]` (every word spoken in the clip, in seconds; shown on screen and added to the YouTube captions). Two or three per long video at most. Listen to the clip first: no music, no other narrator over it, sound at normal speed and kept in the file. Name the speaker only if a source does; the words heard get a FACTS row |
| `title` | silent chapter card (`"say": ""`) / final line | `kicker?, title` |
| `doc` | a real page as evidence: the camera sits on the line, a highlighter follows the voice | `src` = an asset with `page: {url, quote}`, `label?` (whose page it is). `say` in that beat reads `quote` word for word, starting within about 2 seconds, so keep the words before it short |

**Opening line (Shorts).** `"opener": ["FIVE CLOCKS.", "NONE AGREED."]`: one or two lines, each ≤ 24 characters, set very large over the first picture. It is complete on the first frame and leaves after about 3 seconds; the header, labels and focus text wait until then, captions run underneath. Every Short needs one; the wide video ignores it. How to write it:
- **Concrete:** a number, an object or a person from this story, then the fact that doesn't fit. Shortest line first (≤ 12 characters is largest).
- **It raises a question the Short answers.** Don't give the answer away, and don't repeat the first spoken sentence or the header.
- **True exactly as worded.** It gets its own FACTS.md row, with a source that says that much and no less. Watch "none", "only", "first", "never" and who or what they apply to: if the source says no *camera* recorded it, "NOBODY SAW IT" is false, because people may have. If the wording is stronger than the source, change the wording.
- **No clickbait:** no "you won't believe", no "shocking", no question the story can't answer, no exclamation marks. Where people died, keep it plain and never play on the deaths.
- Keep the middle of a Short clear: captions plus at most one other text. The engine puts the handle (top left) and the source or RECONSTRUCTION note (lower right) small in the corners; don't add focus text or drawn labels that repeat the opener or the narration.
- Start on a full picture (`photo` in mode `full`, `broll`, `map`): a print or a scene made of text (`count`, `quote`, `timeline`…) stays hidden until the opener has gone. In a 9:16 reconstruction that opens a Short, keep drawn labels out of the top 40 % for the first 3 seconds.

**More pictures inside a beat.** `"shots": [{"at": "mines", "scene": {…}}, …]` cuts to a new picture just before that word while the narrator goes on. A shot is a `photo`, `broll`, `doc` or `count`; list them in the order they are heard. Naming the beat's own reconstruction again returns to it where the voice is, not at its start. Shots are fact-checked like any scene.

**Opening title.** After the hook and before the chapter 1 card, a long video shows its title for 6 to 9 seconds: a silent `broll` beat with `hold`, real sound from the period (a newsreel's own opening line, crowd, engines, radio) with `heard` captions, and `"big": {"over": "Episode 3", "text": "HINDENBURG", "small": "The moment no camera saw", "at": 2.6, "title": true}` landing on a word or a beat of that sound. `over` is the episode number: count the long videos already on the channel, plus one. No narration, no whoosh. Only a chapter card may follow it directly. If there is no real sound we may use, leave the title out rather than fake one.

**Name tags.** `photo` and `broll` take `"tag": {"name": "Werner Franz", "role": "Cabin boy, 14", "at?": "Werner"}`: the person's name, lower left (wide video only). Tag every person the narrator names the first time they are on screen, and the person the story follows each time they come back after a gap. Never tag a face the source doesn't name.

**Infographics: 3D or 2D, whichever explains it better.** Decide for each idea before drawing.
- **3D** (`recon/<asset>/scene.js`, see README → 3D scenes) when shape, size, inside, position or movement in space is the point: how big it was, what was inside, how it failed, how someone got out.
- **2D** (map scene, `count`, `big` text or `scene.py`) when the point is a route, a date, a number, a list or a simple comparison. If a flat drawing says it as fast, don't build a model.
- Both use the channel's one look, so the change isn't felt: dark blue night, pale lines, one amber accent, Archivo capitals, the same label sizes. 3D scenes always start from the shared kit (`scripts/recon3d/stage.js`); improve the kit rather than restyle one episode.

For a strong still photo with a clear front and back, `tools/photo-depth` adds a slow move with depth (two or three per video, no large faces); for a journey, `tools/route-map` draws it on a globe or a close-up map, timed to the words (prefer it to the flat `map` scene in wide videos).

What makes a 3D scene work:
- Build the real thing to its sourced size (a ship, a room, a street) once, in a shared `recon/*.js`, and reuse it in every scene.
- One camera move per scene: begin close on a detail that matters, end where the whole idea is visible when its word is spoken.
- Show size with people beside the thing. Figures are simple and faceless; never a portrait of a real person.
- One amber thing to look at; the rest is pale or blue. Few labels, away from the subject, the top right corner and the edges.
- Fire, smoke and water may be shown faster or simpler than they were; the scene's opening comment says what is sourced and what is schematic, and the screen says `DIAGRAM: DETAILS SIMPLIFIED`.
- Nothing may look like fire, blood or damage before the story gets there.
- Look at stills from every scene (`--stills`) before rendering: labels cropped, overlapping or on top of the subject are the usual faults.

**No repeats, and draw what no camera saw.** Show each photo or clip once (holding it across back-to-back beats is fine), and never the same seconds of a clip twice (`npm run check` warns); the last beat may return to the opening picture. Before reusing footage, search again (Commons, archive.org's National Archives and newsreel collections) or draw a diagram. A long video wants 8 or more drawn infographics (reconstructions, maps): size, layout, route, timing, how it failed, how someone escaped, the theories. Each one explains something the footage can't, moves with the narration, and uses only sourced facts.

**Focus text.** `photo` and `broll` take `"big": {"text": "24 JULY 1987", "small": "PERSIAN GULF", "at?": "word", "accent?": true, "up?": true}`: one to five large words over the darkened picture. Use it only when the viewer must hold on to one thing (a date, a place, a term, the number that matters), about once every 20 seconds at most. `accent` colours it, only when those words are the thing to look at. `up` moves it clear of something lower in the frame. **Rare:** one text on screen at a time (never with a name plate), at most 2 texts a minute counting number, versus, quote and timeline cards, and only for a spoken fact (`prompts/user-feedback.md`, 25 Dec).

Also: `"ring": [x, y, rx, ry]` on a `photo` circles the thing to look at (fractions of the 16:9 frame; wide video only). `"color": true` keeps a photo's own colours in the mono look. `"film": true` on a `broll` frames old 4:3 film on black instead of stretching it; keep soft footage short.

**Opening on a clip's own sound.** The first beat may be a `broll` with `hold` (about 6 s): real sound, from that moment in the footage, before the narrator starts. Use the clip's own picture with its own sound.

**Pages.** `"assets": {"hgram": {"page": {"url": "https://www.history.navy.mil/…", "quote": "exact words"}}}`, then `npm run images`. It opens the page, fails if the quote isn't on it, and saves the picture. U.S. government pages only, unless the asset has a free `license`. If a site refuses the tool, save the page from your browser into `img/` and add `"saved": "img/page.html"`. Read what else is visible around the line: it must not contradict our facts.

Map notes: coordinates in decimal degrees. A map beat must not cross the 180° meridian. For points closer than ~1° apart, set `span` (e.g. `[14, 4]`) and `center` so they don't overlap. Use `kind: "target"` (red) for the place the story is about.

Visual rhythm for a Short: alternate scene types; no two maps in a row unless it's a journey; at least one map and one human (photo/dossier) when images exist.

## Images and footage

- Prefer public-domain or CC BY / CC BY-SA files on Wikimedia Commons, US federal works (NARA, Library of Congress, DoD), and museum open-access collections. Put the exact Commons title in `assets.<key>.commons`; `npm run images` downloads it and records author and license.
- Never NC or ND licences, never news-agency photos (AP, Getty, Reuters) unless the user licensed them.
- AI footage (Veo) only for atmosphere that was never filmed (weather, sea, a generic street), never for real identifiable people or as a stand-in for a real photograph. Mark it `"ai": true`.

## FACTS.md

A table: `| Claim | Source | Status |`. One row per number, date, name, quote and causal claim. Status is `to verify` until the user checks it; only the user marks rows `verified`.

**Correct the script before it is voiced.** A script is ready only when the fact-check's corrections are in it. **Who did it, and who else?** For every action, check who did it, with what, in what order, and who else took part. A shorter line may say less, but it must stay true: "American forces sank her", never "American planes sank her" when a destroyer hit her too. Never leave a row marked `Simplified:`: reword the line instead (`npm run check` fails on it).
