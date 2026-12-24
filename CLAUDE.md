# chronicle pipeline — notes for Claude Code

This folder turns a researched topic into a finished history video, rendered as a 9:16 Short and a 16:9 video from one script. Read `prompts/gemini-brief.md` (full rules: truth, anti-repetition, format, scene limits) and `prompts/script-guide.md` before writing or editing any episode. Check `npm run brief -- <slug>`'s past-episodes log so the new episode doesn't repeat a hook pattern, scene order or ending.

## Layout
- `episodes/<slug>/topic.md` — the user's brief and research notes
- `episodes/<slug>/episode.json` — the script: beats, each with narration (`say`), a scene and optional header/stamp
- `episodes/<slug>/FACTS.md` — every claim with its source and status
- `episodes/<slug>/img/`, `video/` — media; `narration.wav` — the voice; `timings.json` — word times (generated)
- `episodes/<slug>/out/` — renders, stills, storyboard, .srt, description.txt, credits.json
- `src/` — Remotion composition (scenes in `src/scenes`, channel chrome in `src/components/chrome.tsx`, colours/layout in `src/theme.ts`)
- `scripts/cli.ts` — every pipeline step; `config/channel.json` — handle, voice, models, levels

## When the user asks for a new episode
1. `npm run new -- <slug> "Title"` if the folder doesn't exist.
2. Research the moment with web search (the automatic run uses `sources` mode: Wikipedia + its cited pages, see README → Research modes). Prefer books, archives, museums, government sources; Wikipedia only as a map to sources.
3. Write `episode.json` and `FACTS.md` following `prompts/script-guide.md`. Mark every FACTS row `to verify` — only the user marks rows verified.
4. Find images: `npm run images -- --search "query"` lists Commons files with their licence (✓ usable, ✗ not). Put chosen titles in `assets.<key>.commons`, then `npm run images -- <slug>`.
5. `npm run check -- <slug>`; fix every error.
6. `npm run align -- <slug> --estimate` then `npm run stills -- <slug>` and look at `out/storyboard-*.jpg` before voicing. Fix overlaps or empty frames.
7. Tell the user to verify FACTS.md and run `npm run voice`, `npm run align`, `npm run render` (or `npm run all`).

## Rules
- Episode and channel files (episodes/, config/channel.json, queue.json, logo, outro) never go into the engine repo: save them with `sh tools/channel.sh save`. `tools/engine-guard.sh` hooks refuse them; never bypass with `--no-verify`.
- Never invent quotes, dialogue or numbers. If a fact can't be sourced, cut it.
- Never use NC/ND-licensed or news-agency images. Never generate realistic AI images of real people.
- AI footage must be flagged `"ai": true` (it gets an on-screen label and an upload reminder).
- **One narration, one audio file, for long videos too.** Write the whole narration as one script with its voice tags (`tts` on the beats), then voice it yourself: `npm run voice -- <slug>` writes it to `NARRATION.md` as a single block and reads it in one Gemini TTS request into one `narration.wav`. Never split it into parts, and don't ask the user to record it. If the voice stops early, run it again.
- If narration text changes after voicing, the voice must be regenerated and re-aligned; visual-only edits just need a re-render.
- Keep text inside the safe zone: header lines ≤ 24 chars, stamp ≤ 20 chars, dossier facts short.
- Infographics: choose 3D or 2D per idea (rules in `prompts/script-guide.md`). 3D scenes are `episodes/<slug>/recon/<asset>/scene.js` on the shared kit `scripts/recon3d/stage.js` (README → 3D scenes), which keeps the channel's look the same in every episode. Look at `--stills` of every scene before rendering.
- New scene types go in `src/scenes`, get a case in `src/Episode.tsx` `SceneSwitch`, a type in `src/types.ts`, a schema entry in `scripts/lib/schema.ts` and a row in the script guide.

## Automatic mode
`scripts/auto.ts` runs research → script → fact-check → images → voice → render → Shorts → private upload → `out/REPORT.md`. The topic queue is `queue.json`; the Mac schedule is `tools/schedule-mac.sh`. Never change it to make videos public without the user's `publish` command, and never relax the fact-check gate.
