# chronicle

**Turns a history topic into a finished, fact-checked video:** research, script, fact check, licensed images, narration, captions, animation and upload, for both YouTube (16:9) and Shorts/Reels/TikTok (9:16).

![Six frames from finished videos: 3D reconstructions of the Hindenburg, sea mines, and a diagram of a ship in a minefield](docs/frames.jpg)

It runs the YouTube channel [Scribe of the Hour](https://www.youtube.com/@ScribeOfTheHour). Videos made with it:

<!-- videos -->
- [Japan's Snow White Kills With Her Breath: The Yuki-Onna Story](https://youtu.be/uTzU_xriNGI)
- [The Four Beauties of Ancient China: Which One Was Made Up?](https://youtu.be/Pm_nqNfvk6I)
- [What Happened to the Challenger Crew? It Didn't End at 73 Seconds](https://youtu.be/paNBA0ejypU)
- [How Did Rasputin Die? Not the Way His Killer Said](https://youtu.be/IXjot0X6Sg0)
- [What Lit the Hindenburg? Every Camera Missed the Moment (1937)](https://youtu.be/zd1Hg_LWkDk)
- [This Tanker Hit a Mine, Then Led Its Own Escorts (Tanker War, 1987)](https://youtu.be/aauoEEZZD44)
- [Is the Molasses Tank Still Under a Boston Ballfield?](https://youtu.be/fswkOwLXNeE)
<!-- /videos -->

**Try the quote check** in the browser on [my Lab page](https://manishrajsilwal.xyz/lab/), or read [how Chronicle is built](https://manishrajsilwal.xyz/lab/chronicle/).

## The problem

Language models write convincing history that is sometimes wrong. A wrong line in a video can't be edited after upload. So the pipeline treats every script as unproven until it passes a check.

## How it works

```mermaid
flowchart LR
  A[Topic] --> B[Research<br/>Wikipedia + cited pages]
  B --> C[Script<br/>LLM, JSON schema]
  C --> D{Fact check<br/>quote found word for word?}
  D -- no --> C
  D -- yes --> E[Images<br/>free licences only]
  E --> F[Voice<br/>Gemini TTS]
  F --> G[Word timings<br/>whisper.cpp]
  G --> H[Render<br/>Remotion + Three.js]
  H --> I[Private upload<br/>human review]
```

## Parts worth a look

| Part | What it does | Code |
|---|---|---|
| **Fact-check gate** | Lists every claim, asks for a quote that supports it, then checks that the quote really is in the source. A script that fails never reaches the voice | `scripts/lib/grounded.ts` |
| **Word alignment** | Matches the script to the recording with dynamic programming, so captions and animations land on the spoken word. Handles "seven twenty-five" heard as "7.25" | `scripts/lib/core.ts` |
| **3D scenes** | Reconstructions of moments nobody filmed, on one shared Three.js stage, timed to the narration | `scripts/recon3d/` |
| **Two looks** | One script format renders as a dark documentary or as a bright inked cartoon, with its own captions and outro | `src/components/` |
| **Partial re-render** | Renders only the changed scenes and swaps them into the finished video | `scripts/cli.ts` |
| **Viewer test** | AI viewers watch a Short's frames and say where they would swipe away. An opinion, never a reason to change a sourced fact | `scripts/lib/viewer.ts` |
| **Listening test** | An AI listens to a video's sound and reports the mood, odd noises and unclear words. Chosen by a blind test on music I had already judged: two models invented instruments, one heard the real sounds | `scripts/listen.ts` |
| **Safe by default** | Uploads are private, and nothing goes public without a person's command | `scripts/lib/youtube.ts` |

![Four frames from cartoon Shorts: two women in a boat, a king in love, the Snow Woman breathing frost, and a couple outside a snowy house](docs/cartoons.jpg)

*The cartoon look, from two published Shorts: Xi Shi and the Snow Woman. Every picture is drawn in code.*

**Built with** TypeScript, Remotion (React), Three.js, Python, whisper.cpp, Gemini TTS, Claude, and the YouTube and Meta APIs.

**How it was made:** designed and directed by [Manish Raj Silwal](https://github.com/manishrsilwal), written with Claude Code as a coding partner (see the co-author line on the commits).

**Limits:** built for one Mac and one channel. Needs your own API keys. The fact check lowers the risk of mistakes but doesn't remove it: a person still reviews every video.

**Licence:** [PolyForm Noncommercial 1.0.0](LICENSE.md): read, run and change it for any noncommercial purpose. Third-party parts keep their own terms ([THIRD_PARTY.md](THIRD_PARTY.md)).

---

# Using it

## Make it your channel

```sh
cp config/channel.example.json config/channel.json   # name, handle, contact, logo, voice, models, levels
```

- **Name, handle, contact**: shown on the badge and the thumbnail, and sent to Wikipedia and Commons, which ask automated clients to say who they are. The writer's brief (`prompts/gemini-brief.md`) is filled in from `{{name}}` and `{{handle}}`.
- **Logo**: `brand.icon` (a square PNG under `public/`). `brand.outro` is a folder of numbered frames `00.png`…`67.png` for an animated end card, or `null` for the logo alone. `brand.endCard` is how the writer's brief describes it ("the logo end card").
- **Look**: colours and fonts in `src/theme.ts` (see *Changing the look*).
- **Your own files**: `episodes/`, `config/channel.json`, `queue.json` and your logo are ignored by this repository. Keep them in a second, private repository in the same folder: `sh tools/channel.sh init <remote url>` once, then `sh tools/channel.sh save "message"` (adds new and changed channel files, never renders or narration) and `sh tools/channel.sh push`. Any other git command works too: `sh tools/channel.sh log`.

## Automatic mode

You add topics. On the days you choose, your Mac researches the next one, writes it, checks every claim against its sources, finds licence-clean images, voices, renders, cuts 3 Shorts from a long video, uploads everything to YouTube as **private**, and sends you a notification. You read `out/REPORT.md`, spot-check, and publish.

```sh
bun run queue -- add "The Yellow Fleet: ships trapped in the Suez Canal 1967-1975"
bun run queue -- add "The Great Molasses Flood, Boston 1919" --short
bun run queue                                  # list; `bun run queue -- retry` re-queues failures
sh tools/schedule-mac.sh install "Mon Thu" 09:30
# … notification arrives …
open episodes/<slug>/out/REPORT.md
bun run publish -- <slug> --with-shorts        # public now
bun run publish -- <slug> --with-shorts --at "2026-12-24T18:00:00+05:45"   # or scheduled
```

Run one topic now instead: `bun run auto -- "topic"` (`--short` for a Short only, `--no-upload` to stop before YouTube).

What it does, in order:
1. **Research**: the pipeline fetches the topic's Wikipedia article and the pages it cites (free, see *Research modes*), and Gemini picks the exact moment, timeline, people, numbers, coordinates and sources → `topic.md`.
2. **Images**: searches Wikimedia Commons and keeps only public-domain / CC0 / CC BY / CC BY-SA files ≥ 1000 px. The script may use only those, so no invented file names.
3. **Script** with the full brief and the past-episodes log (so hooks and structure don't repeat).
4. **Fact-check**: every claim in the narration and on screen is pulled out and checked against the sources; a claim counts as confirmed only with a word-for-word quote that the pipeline finds in a source. Contradicted claims are corrected, unconfirmed ones cut, the script re-checked: up to 3 rounds. If more than a few claims still fail, the topic stops and is marked failed. Nothing half-checked is rendered.
5. Voice → word timings → check → storyboard → render. A long video gets 3 Shorts, each fact-checked again.
6. **Private upload** with title, description (chapters, sources, credits), English captions and the AI-content flag. The Short descriptions link to the long video.
7. `out/REPORT.md` lists what to spot-check, the private links and the publish command.

Nothing is made public until you run `publish`. Two things stay manual: setting each Short's Related video in YouTube Studio (the API can't), and anything you'd rather judge yourself.

### Research modes
`config/channel.json` → `research.mode`:
- **`sources`** (default, works on the free tier): Wikipedia + up to 6 pages it cites (archives, .gov, .edu and big publishers first) are saved to `sources.json`. Gemini writes and checks only from that text; every confirmed claim in `FACTS.md` has its quote. Claims that rest on Wikipedia alone are marked **WIKIPEDIA ONLY**: check those first. The pipeline checks that a quote exists, not that it proves the claim, so still open a few rows.
- **`search`** (needs billing): Gemini searches Google itself. Free for the first 5,000 searches a month, then about $14 per 1,000.

The free tier allows only a few Gemini requests a minute and a small daily number, so text calls are spaced 13 s apart (`gemini.minIntervalMs`). A Short takes about 5–12 text calls; a long video with 3 Shorts can exceed one day's free allowance. If a run stops with 429, wait for the daily reset (or set `"mode": "search"` after turning on billing).

### Who writes the text
`config/channel.json` → `text.provider`:
- **`claude`** (current): research notes, script, claim lists and the source fact-check run on Claude Code headless (`claude -p`, model `claude.textModel`, default Sonnet), with no tools, in an empty folder. They use your plan's monthly Agent SDK credit, and each step logs what it cost. Gemini only voices the narration.
- **`gemini`**: everything on Gemini (needs billing to be dependable: the free tier allows 20 text requests a day).

Answers are saved for 48 h in `.cache/gemini`, so a re-run after a failure doesn't pay twice. Pass `--fresh` to ignore them.

**A model per task.** `claude.models` gives each step its own model: `research`, `script`, `extract` (the claim list), `factCheck`, `revise`, `cut`, `cutdowns`, `review` (empty = the CLI's default). A step left out uses `claude.textModel`. Use aliases (`opus`, `sonnet`, `haiku`, which always mean the newest) or exact ids (`claude-opus-5-6`). A model id the CLI doesn't know falls back to `textModel` with a warning instead of failing the run. Saved answers are kept per model, so changing one step's model re-asks only that step. REPORT.md lists the credit per step and model.

**Before moving `factCheck` or `extract` to another model**, run the proof set: `npx tsx scripts/lib/models.check.ts sonnet haiku opus`. It checks 40 claims with known answers against a frozen source pack (`scripts/lib/models.fixture.json`), including the traps real runs hit: hedged quotes, causes, details the sources disagree on (and the same details stated as a range or with whose figure it is), a wrong attribution. A model passes with no false confirmation at all and ≥ 95 % overall (a true claim left unconfirmed only costs a revision round; a false one confirmed reaches the voice). For `extract`, run `npx tsx scripts/lib/models.check.ts extract sonnet haiku opus`: every one of 20 details in a fixed Short (`scripts/lib/models.extract.fixture.json`) must appear in the claim list, because a detail left off the list is never checked. Those two steps decide what reaches the voice; the gate, quote search and cut check are code and don't depend on the model.

### Second check by Claude
After Gemini's check, Claude Code runs headless on your Mac (`claude -p`). It searches the web for every claim and checks that Gemini's quotes really support the claims. Then it edits the script: it fixes or cuts what fails, may add up to 3 sourced details, and tightens the wording. It can only search and read the web: no shell and no file edits. The pipeline then:
- fetches every page Claude quoted and checks that the quote is really there,
- keeps Claude's edit only if the episode is still valid (schema, length, assets),
- stops the topic if Claude found errors but its edit is unusable.
Results are in FACTS.md ("Second check by Claude") and REPORT.md.

- Needs Claude Code installed and logged in on this Mac (`claude` once in a terminal). Headless runs use your plan's monthly Agent SDK credit, separate from your chat limits; claim it on claude.ai if you haven't.
- `ANTHROPIC_API_KEY` is removed from Claude's environment so it never bills a pay-as-you-go key (`claude.useApiKey` to change).
- Off: `"claude": {"enabled": false}` or `CHRONICLE_CLAUDE=0`. If `claude` isn't found by the schedule, set `claude.path` (find it with `which claude`).
- For a script you made by hand: `bun run review -- <slug>` (keeps the old version as episode.before-claude.json; re-voice after).

### Instagram, Facebook and TikTok
`bun run publish -- <slug>` makes the video public on YouTube and then posts the vertical video to:
- **Instagram** as a Reel (also shown in the feed),
- your **Facebook Page** as a Reel,
- **TikTok** as a draft in your TikTok inbox: open the app, tap the notification, paste the caption (it's on your clipboard and in `out/tiktok-caption.txt`) and post. TikTok only lets audited apps post directly; drafts need no audit.

Each post is recorded in `out/social.json`, so a second publish never posts twice. `bun run social -- <slug>` retries only what failed; `--only instagram,tiktok` picks platforms; `--no-social` on publish skips them all. With `publish --at`, the other platforms are not scheduled: run `bun run social -- <slug>` at that time. Long (16:9) videos go to your **Facebook Page as a video** (Facebook's API accepts only 3–90 s vertical videos as Reels), recorded as `facebookLong`; Instagram and TikTok get their Shorts only. So `publish -- <slug> --with-shorts` puts the long video on YouTube and Facebook, and each Short on YouTube, Facebook, Instagram and TikTok.

**One-time setup** (tokens are saved in `.cache/social/`, private):
1. **Instagram + Facebook (one login):** switch Instagram to a Creator account and link it to your Facebook Page. Create a Meta app (use case *Other* → type *Business*), add the **Instagram** product with *API setup with Facebook login*, and put the app's ID and secret (App settings → Basic) in `.env` as `META_APP_ID` / `META_APP_SECRET`. In Graph API Explorer pick your app, add `pages_show_list`, `pages_read_engagement`, `pages_manage_posts`, `instagram_basic`, `instagram_content_publish`, `business_management`, Generate Access Token (tick your Page and Instagram account), then run `bun run social-auth meta` and paste it. The saved Page token doesn't expire.
2. **TikTok:** at developers.tiktok.com create an app with **Login Kit** and **Content Posting API** (Upload; Direct Post not needed), scopes `user.info.basic` and `video.upload`. It needs a website with Terms and Privacy pages and a redirect URI on that site (any https page, e.g. `https://yoursite/tiktok-callback`; it may show "not found"). Put `TIKTOK_CLIENT_KEY`, `TIKTOK_CLIENT_SECRET`, `TIKTOK_REDIRECT_URI` in `.env`, submit the app for review, and once approved run `bun run social-auth tiktok`.
3. `bun run social-auth status` shows what's connected. Anything not connected is skipped with a warning.

Switch the Meta app to **Live** (App settings → Basic: icon, category, contact email, privacy, terms and data-deletion links; then the App Mode switch). In Development mode Facebook accepts the posts, but only people with a role on the app can see them.

### Thumbnails
Long videos get `out/thumbnail.jpg` (1280×720) when they render: one of the episode's photos, short text and the channel mark. The script sets it with `"thumbnail": {"text": "≤ 5 words", "kicker": "PLACE · YEAR", "src": "assetKey"}` (the text is fact-checked like other on-screen text; without it the title is used). `upload` sets it on YouTube; `bun run thumbnail -- <slug>` re-renders it and sets it on a video that's already up. YouTube only accepts custom thumbnails from a channel with **intermediate features**: YouTube Studio → Settings → Channel → Feature eligibility → verify your phone number (once). Shorts don't get one (YouTube picks a frame).

### The opening line of a Short
`"opener": ["FIVE CLOCKS.", "NONE AGREED."]` in episode.json puts one or two large lines (≤ 24 characters each) over a Short's first picture, readable on the very first frame and gone after about 3 seconds. The header and labels come in after it. It goes through the fact-check like other on-screen text, `check` refuses lines that are too long and warns when a Short has none. How to write a good one: `prompts/script-guide.md`.

### Connect YouTube (once)
In console.cloud.google.com, with your project selected:
1. **APIs & Services → Library** → search "YouTube Data API v3" → **Enable**.
2. **Google Auth Platform → Branding**: app name (e.g. "My Channel pipeline"), user support email, developer contact email → **Save**. Don't upload a logo (a logo triggers Google's verification review).
3. **Audience**: user type **External** → **Add users** → your channel's Google account. Then **Publish app** → Confirm. If Publish app is greyed out, leave it in Testing: everything works, but the login lasts 7 days (the pipeline warns you 2 days before; rerun `bun run youtube-auth`).
4. **Data Access → Add or remove scopes** → under "Manually add scopes" paste both lines → **Add to table → Update → Save**:
   ```
   https://www.googleapis.com/auth/youtube.upload
   https://www.googleapis.com/auth/youtube.force-ssl
   ```
5. **Clients → Create client** → Application type **Desktop app** → Create → **Download JSON** right away (the secret is shown only once). Put `client_id` and `client_secret` in `.env` as `YOUTUBE_CLIENT_ID` and `YOUTUBE_CLIENT_SECRET`.
6. `bun run youtube-auth` → sign in with the channel's account → "Google hasn't verified this app" → **Advanced → Go to … (unsafe)** → if asked, pick your channel → Allow.

Google's docs say uploads from API projects that haven't passed YouTube's audit may be locked to private. That doesn't affect this pipeline's private uploads; if `publish` is refused, publish from YouTube Studio (or apply for the audit, which is free).

## One-time setup (Mac)

```sh
git clone <this repository> && cd chronicle
npm install
cp .env.example .env        # then paste your Gemini API key (aistudio.google.com → Get API key)
```

The first `npm run align` downloads whisper.cpp and the `base.en` model (~150 MB) into `.cache/`, and builds it, which needs Xcode command-line tools (`xcode-select --install`). The first render downloads Remotion's headless Chrome. Optional: `brew install ffmpeg` gives you the one-image storyboard.

## Making an episode

```sh
npm run new -- hindenburg-1937 "The Hindenburg's last 34 seconds"
# 1. fill episodes/hindenburg-1937/topic.md with the moment, people, numbers, sources
# 2. write the script — one of:
npm run brief  -- hindenburg-1937                   # builds out/gemini-prompt.md and copies it: paste into Gemini
npm run import -- hindenburg-1937                   # copy Gemini's JSON answer first (or pass answer.json)
#    → episode.json, FACTS.md (to verify), MEDIA.md (image searches + Veo prompts)
npm run script -- hindenburg-1937                   # same two steps through the Gemini API
claude "Write episodes/hindenburg-1937/episode.json and FACTS.md from topic.md, following CLAUDE.md"
# 3. check facts yourself: mark FACTS.md rows "verified"
npm run images -- hindenburg-1937                   # Commons downloads + credits
npm run align  -- hindenburg-1937 --estimate        # rough timings for a preview
npm run stills -- hindenburg-1937                   # out/storyboard-short.jpg / -wide.jpg
npm run voice  -- hindenburg-1937                   # Gemini TTS → narration.wav (listen to it)
npm run align  -- hindenburg-1937                   # real word timings from the recording
npm run render -- hindenburg-1937                   # out/<slug>-short.mp4 and -wide.mp4, .srt, description.txt
```

`npm run all -- <slug>` does images → voice → align → render in one go. `npm run studio -- <slug>` opens Remotion Studio to scrub through it.

The voice is set in `config/channel.json` (`voiceName`, default `Kore`). Library voices are looked up by name; `npm run voices -- <name>` lists matches and their ids if the lookup picks the wrong one (paste the id into `voiceName`).

Using audio you made in AI Studio, or your own recording? `npm run voice -- <slug> --file "~/Downloads/Generated Audio.wav"`. The audio has to follow the script; `align` warns you if it doesn't.

### Checking before the full render
- `npm run render -- <slug> --draft`: the whole video at half size. Slow long videos stay slow, so use the next one while you're changing things.
- `npm run render -- <slug> --draft --only=ropes,tail`: just those beats → `out/<slug>-<format>-draft-part.mp4`.
- `npm run viewer -- <slug>`: three first-time viewers (headless Claude, no project knowledge) react to the Short, or its draft, and say 0–10 how much they want the full video; their searches are run on YouTube. → `out/VIEWER.md`. Aim for 7. Automatic runs do it for every Short.
- `npm run listen -- <slug>` (or a sound or video file, plus a question in quotes): Gemini listens to the sound and returns mood scores, what it heard and when, and problems such as a swallowed word. It sends the sound to Google.
- `npm run render -- <slug> --only=ropes`: after a full render, renders just those beats and puts them into the finished video. The narration timing must be unchanged, and it needs a full `ffmpeg` (`brew install ffmpeg`).

## What you get in `episodes/<slug>/out/`
- `<slug>-short.mp4` 1080×1920 and `<slug>-wide.mp4` 1920×1080, H.264, AAC 320k, voice at about −16 LUFS
- `<slug>.srt` phrase captions for upload
- `description.txt` with sources, image credits and (if any AI footage) the disclosure reminder
- `credits.json`, `stills/`, `storyboard-*.jpg`

## Long videos and their Shorts
Long video first (10–15 min, `"formats": ["wide"]`, `title` beats become YouTube chapters in `description.txt`). Then cut Shorts from it:

```sh
npm run cutdowns      -- yellow-fleet-suez-1967 --count 3   # prompt copied: paste into Gemini
npm run import-shorts -- yellow-fleet-suez-1967             # copy Gemini's answer first
# → episodes/yellow-fleet-suez-1967-short-1 … -3, linked back, sharing the long video's images
npm run all -- yellow-fleet-suez-1967-short-1
```

Each Short stands alone and ends with one line pointing to the long video. Its end card shows "FULL STORY ON THE CHANNEL ▸ <title>", and its description opens with the link. After the long video is up, put its URL in each Short's `episode.json` → `longForm.url` and run `npm run describe -- <slug>`. Every `description.txt` ends with an upload checklist (AI disclosure, Related video, chapters, subtitles); delete it before posting.

Tip: test topics with Shorts first; make the long video about the one that wins.

## What Gemini is told
`prompts/gemini-brief.md` is the full brief: what the pipeline does automatically, the channel formula, truth rules (no invented quotes/numbers, a specific source for every claim, `to verify` status), the anti-repetition rules (hook patterns, scene order, banned phrases), exact JSON format and scene limits, and a self-check. `npm run brief` adds a log of every past episode (titles, first/last lines, scene order, plus the pre-pipeline episodes listed in `config/channel.json` → `pastEpisodes`) so each new script differs. Add an episode to `pastEpisodes` if you make one outside the pipeline.

## Reconstructions

When there is no footage or photo of a moment, a beat can show a drawn reconstruction instead: an animated map or diagram made in code with [cinematic-skill](https://github.com/Moh4696/cinematic-skill) (MIT). It is never a realistic image, and it always carries the `RECONSTRUCTION` label (`reconTag` in the channel config).

1. Run `sh tools/cinematic-setup.sh` once. It installs the skill at a pinned commit, with its own Python venv, in `.cache/`.
2. In `episode.json`, add an asset with no file: `"minefield": {"recon": {"labels": ["FARSI ISLAND", "MINES", …]}}`. Then use it from exactly one `broll` beat.
3. Run `npm run recon -- <slug> <asset>`. The first run creates `recon/<asset>/scene.py` from the template. Draw the scene there; add `map.json` if it needs a map.
4. Run `npm run align` (an estimate is fine for drafts), then `npm run recon -- <slug> <asset> --stills`. Look at `recon/<asset>/out/probe-short` and `probe-wide`.
5. Run `npm run recon -- <slug> <asset>` to render `video/recon-<asset>-short.mp4` and `-wide.mp4`.

### 3D scenes (long videos)

The same `scene.js` films a Short: `npm run recon -- <slug> <asset> --short [--stills]`. The kit then centres the shot above the captions, enlarges labels, keeps them on screen and hides those whose subject is out of view. If a scene needs its own framing, set `if (st.short) st.tall = {back, fov}` (how far back and how wide the camera goes; default 1.25, 1.5) or give a label `short: {…}`. Route maps are wide only.


A wide clip can be a 3D scene instead. If `recon/<asset>/scene.js` exists, `npm run recon -- <slug> <asset> --wide` films it and ignores `scene.py`. It needs the [Lemo-Opuscar library](https://github.com/lemomo-ai/lemo-opuscar) in `~/lemo-opuscar` (or `LEMO_OPUSCAR_HOME`) with its core tools installed, and a GPU.

```js
import { V, ease, AMBER } from './stage.js';      // the shared stage: scripts/recon3d/stage.js
import { ship } from './ship.js';                 // this episode's own model: recon/ship.js
export default st => {                            // build once
  const t0 = st.W('hydrogen');                    // second the word is spoken in this beat
  st.sky(); st.field(); st.sun(-150, 190, 130); const s = ship(st);
  st.label('GAS CELL', { at: V(0, 20, 0), dx: 120, dy: -60, line: true, color: AMBER, in: t0 });
  return t => { st.look(V(0, 30, 400 - 60 * ease(t, t0, 2)), V()); };   // move everything to second t
};
```

- The stage has: `sky`, `field`, `sea`, `sun`, `fill`, `lamp`, `flames` (fire, or smoke and spray with `smoke: true`), `spark`, `rope`, `label`, `measure`, `note`, `path` (camera keys), `focus`, `sign` (a painted wall sign), and `person()` with `pose`, `run` and `hand`; `blend()` mixes two poses and `crouch()` bends the knees with the feet on the ground.
- `label()` stops on any text missing from the asset's `labels`, as `T()` does.
- Everything must be a function of `t`: frames are drawn out of order.
- `--stills` saves eight frames in `recon/<asset>/out/probe-wide`; `PROBE=2.4,6 npm run recon -- … --stills` picks the seconds.
- Next to `scene.js`, a `data.json`, `.jpg` or `.png` is copied along; scripts directly in `recon/` are shared by all scenes.

Two smaller tools film with the same library: `tools/photo-depth` (a camera move through a still photo) and `tools/route-map` (a journey on a globe). Their READMEs say when to use them.

Rules:
- Every word on screen goes through `T()`. `T()` accepts only the asset's `labels`, and the fact-check reads those labels.
- Draw only what the sources say. Mark anything schematic (positions, counts) in a comment at the top of the scene file.
- The clip is timed to the beat's narration, so re-render it after the voice is redone.

Example scenes are in the channel repository, under `episodes/<slug>/recon/`.

## Keeping your channel out of the engine

If you keep your own episodes next to the engine (see `tools/channel.sh`), run `sh tools/engine-guard.sh install` once after cloning. Its pre-commit and pre-push hooks refuse any commit that would put episodes, `config/channel.json`, `queue.json` or your logo into the engine repository.

## Map data
Land and borders: Natural Earth (public domain). Lakes: OpenStreetMap via @geo-maps/earth-lakes-1km (ODbL: the description credits "© OpenStreetMap contributors" automatically), stored as 10° tiles in `public/brand/geo/lakes/` and drawn on regional maps. Canals, rivers and front lines go in a map beat's `lines`. To rebuild the lakes: `npm i --no-save @geo-maps/earth-lakes-1km && node tools/build-lakes-extract.mjs && node tools/build-lakes-tiles.mjs /tmp/lakes-1km.json public/brand/geo/lakes`.

## Changing the look
- Colours, fonts, safe zones: `src/theme.ts`
- Header plate, badge, captions, stamp, grain: `src/components/chrome.tsx`
- Scenes: `src/scenes/` (map in `MapScene.tsx`, the rest in `cards.tsx`)
- Look of one episode: `"look"` in `episode.json`. Leave it out for the standard dark look. `"mono"` is near-greyscale with one accent colour, for long videos. `"drawn"` is for bright flat cartoons: inked captions, nothing darkening the picture, and an hourglass outro with a subscribe button.
- The drawn outro takes its colours from `"outro"`, for example `{"bg": "#1d3a8a", "rays": "#2448a6", "sand": "#ffffff", "eyes": true}`. The name comes from `config/channel.json`. The pictures themselves are each episode's own `recon/<asset>/scene.js`.
- Voice, models, music and SFX levels, end-card length: `config/channel.json`
- Narration pace: each episode has a `tone` (`grave`, `neutral` or `brisk`), which the writer picks from how serious the story is. `config/channel.json` → `gemini.tones` gives each tone its delivery (style text) and words per minute; the voice (`gemini.voiceName`) is the same for all. A Short's word range grows with the pace (grave 95–115, neutral 120–146, brisk 135–164), so each still runs about 60 s. Episodes without a `tone` use `gemini.defaultTone`.
- Sounds and the default music bed are generated by `tools/make_sfx.py` (no rights to clear). For a track of your own on every video, put it in `public/brand/music/channel/` and name it in `music.default` in `config/channel.json`; `npm run render -- <slug> --sound` then redoes only the sound. Drop your own music into the episode folder and set `"music": "music.mp3"` in episode.json, or `"music": null` for none.

## Small tools for the last checks
Both run with the Python that `tools/cinematic-setup.sh` installs (`.cache/cinematic-venv/bin/python`).
- `tools/tighten.py <slug>` shortens long pauses in the voice and moves the word timings with them. Run it once, after `align`.
- `tools/slivers.py <video.mp4>` lists shots that flash by in under 0.8 seconds at a cut.

## Sample
`episodes/everest-1953` is a complete sample Short (rendered with silent narration, so it can be checked before any API key exists). Run `npm run voice -- everest-1953` then `align` and `render` to hear it end to end. Its FACTS.md shows what is checked and what still needs checking.

## Uploading
Uploads stay manual. Paste `description.txt`, upload the `.srt`, and tick "altered or synthetic content" whenever `check` warned about AI footage.
