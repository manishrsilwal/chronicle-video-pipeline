# Photo depth

A slow camera move through a still photo, with real depth. Nothing is generated: the photo is only shifted a little by distance.

Use it on two or three strong photos per video that have a clear front, middle and back. Not on large faces, and check straight edges beside near objects. Say in the description that the photo was cropped, tinted and moved if its licence asks for changes to be named.

```sh
python3 -m venv .cache/depth-venv && .cache/depth-venv/bin/pip install torch transformers pillow numpy safetensors   # once, about 1 GB; delete it afterwards
W=.cache/photo-depth/<name>; mkdir -p $W; cp tools/photo-depth/index.html public/brand/fonts/Archivo.ttf $W/
.cache/depth-venv/bin/python tools/photo-depth/depth.py <photo> $W .cache/depth-anything-v2-small
(cd ~/lemo-opuscar && node core/render/still.mjs <full path of $W> 0 3 5.9)        # look first
(cd ~/lemo-opuscar && node core/render/video.mjs <full path of $W> --fps 30 --out <clip.mp4>)
```

Model: Depth Anything V2 **Small** (Apache-2.0), kept in `.cache/depth-anything-v2-small`, from huggingface.co/depth-anything/Depth-Anything-V2-Small-hf. The larger sizes are non-commercial: never use them.
