#!/bin/sh
# Your channel's own files (episodes, config, logo, queue) in a second, private git repository
# that shares this folder with the engine. The engine's .gitignore hides them from the engine.
#   sh tools/channel.sh init [remote url]     once
#   sh tools/channel.sh save "message"        add new and changed channel files and commit (not renders or narration)
#   sh tools/channel.sh <git command>         anything else, e.g. status, log, push
set -e
cd "$(dirname "$0")/.."
g() { git --git-dir=.channel.git --work-tree=. "$@"; }
case "$1" in
  init)
    git init -q .channel.git && git --git-dir=.channel.git config core.bare false
    g config status.showUntrackedFiles no   # the engine's files are not the channel's business
    [ -n "$2" ] && g remote add origin "$2"
    echo "channel repository ready: sh tools/channel.sh save \"first commit\"" ;;
  save)
    msg=${2:-"update channel files"}
    list=$(mktemp)
    for f in config/channel.json queue.json scripts/lib/models.fixture.json public/brand/icon.png public/brand/outro public/brand/music/channel \
             episodes/[!_]*/*.json episodes/[!_]*/*.md episodes/[!_]*/script.txt episodes/[!_]*/img episodes/[!_]*/video episodes/[!_]*/thumbnail \
             episodes/[!_]*/recon/*.py episodes/[!_]*/recon/*/*.py episodes/[!_]*/recon/*/*.json \
             episodes/[!_]*/make.py episodes/[!_]*/voice episodes/[!_]*/music episodes/[!_]*/recon/*.mjs episodes/[!_]*/recon/*.js episodes/[!_]*/recon/lib episodes/[!_]*/recon/*/scene.js episodes/[!_]*/sound/*.py \
             episodes/[!_]*/narration.wav episodes/[!_]*/recon/*/*.jpg episodes/[!_]*/recon/*/*.png research .cache/marketing; do
      [ -e "$f" ] || continue
      git ls-files --error-unmatch "$f" >/dev/null 2>&1 && continue   # the engine's own sample, not the channel's
      echo "$f" >> "$list"
    done
    # -f because the engine's .gitignore hides these paths; .DS_Store files stay out
    tr '\n' '\0' < "$list" | xargs -0 git --git-dir=.channel.git --work-tree=. add -f --
    rm -f "$list"; g rm -q --cached -r --ignore-unmatch '*.DS_Store' 'episodes/*/video/recon-*.mp4' >/dev/null   # recon clips rebuild from scene.py
    g commit -q -m "$msg" && g log --oneline -1 || echo "nothing new to save" ;;
  *) g "$@" ;;
esac
