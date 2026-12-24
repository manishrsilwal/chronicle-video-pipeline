# Route map

A globe or a close-up map on which a journey draws itself, timed to the spoken words. It is a reconstruction like the 3D scenes, but needs only a `route.json`.

1. In `episode.json`: an asset `"map_x": {"recon": {"labels": [every text on the map, "ROUTE SIMPLIFIED"]}}`, played by one `broll` scene.
2. `episodes/<slug>/recon/map_x/route.json`: points, legs, camera. The full shape is in the comment at the top of `index.html`; `episodes/hindenburg-1937/recon/map_*` are examples.
3. `npm run recon -- <slug> map_x --wide --stills`, look, then without `--stills`. Wide only for now.

- Whole globe: `"land": "50m"` with a box round the part you see. Close-up (zoom 7 and more): `"land": "10m"` with a small box.
- Show what the narrator says (a time, a date), and more than the arrival if the story goes on.
- Every name, date and time needs a FACTS row. The route is a plain line, so the note says ROUTE SIMPLIFIED.
- Once: `npm i --prefix .cache/maplibre maplibre-gl@6.23.1`.

Coastlines are today's (Natural Earth, public domain). There are no period borders: OpenHistoricalMap's tile server turns AI agents away in its robots.txt, so don't fetch from it without their permission. MapLibre GL JS is BSD-3-Clause.
