# Route map

A globe on which one route draws itself while the camera pulls back. Use it for a journey; the route is a plain arc, so the note says ROUTE SIMPLIFIED.

```sh
npm i --prefix .cache/maplibre maplibre-gl@6.23.1      # once
W=.cache/route-map/<name>; mkdir -p $W; cp tools/route-map/index.html public/brand/fonts/Archivo.ttf $W/; cp -R .cache/maplibre/node_modules/maplibre-gl/dist $W/maplibre
node tools/route-map/land.mjs $W/land.json             # from the pipeline folder
# write $W/route.json (its shape is in the comment in index.html); every name and date needs a FACTS row
(cd ~/lemo-opuscar && node core/render/still.mjs <full path of $W> 1 4 7.9)
(cd ~/lemo-opuscar && node core/render/video.mjs <full path of $W> --fps 30 --out <clip.mp4>)
```

Coastlines are today's (Natural Earth, public domain). There are no period borders: OpenHistoricalMap's tile server turns AI agents away in its robots.txt, so don't fetch from it without their permission. MapLibre GL JS is BSD-3-Clause.
