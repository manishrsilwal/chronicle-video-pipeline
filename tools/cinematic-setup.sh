#!/bin/sh
# Installs the cinematic-skill film engine (MIT, github.com/Moh4696/cinematic-skill) for code-drawn
# reconstructions: a pinned checkout in .cache/cinematic-skill and a Python venv in .cache/cinematic-venv.
#   sh tools/cinematic-setup.sh          (run again to repair; change REV to update)
set -e
REV=bf435561c6203f90f971300efe952b68b5ec3417
HERE=$(cd "$(dirname "$0")/.." && pwd)
SKILL="$HERE/.cache/cinematic-skill"; VENV="$HERE/.cache/cinematic-venv"
[ -d "$SKILL/.git" ] || git clone -q https://github.com/Moh4696/cinematic-skill "$SKILL"
git -C "$SKILL" fetch -q origin && git -C "$SKILL" checkout -q "$REV"
[ -x "$VENV/bin/python" ] || python3 -m venv "$VENV"
"$VENV/bin/pip" -q install -r "$SKILL/requirements.txt"
"$VENV/bin/python" "$SKILL/skills/cinematic-film/scripts/check_setup.py" | tail -2
