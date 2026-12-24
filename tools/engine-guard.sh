#!/bin/sh
# Keeps channel content (episodes, channel config, queue, logo) out of the engine repository.
#   sh tools/engine-guard.sh install    once: adds pre-commit and pre-push hooks to .git/hooks
# The hooks refuse a commit or push that contains any such path. Channel files go to
# .channel.git through tools/channel.sh instead.
cd "$(git rev-parse --show-toplevel)" || exit 1

# The only episodes the engine may carry: the template and the built-in sample.
blocked() {
  grep -E '^(episodes/|config/channel\.json$|queue\.json$|scripts/lib/models\.fixture\.json$|public/brand/icon\.png$|public/brand/(outro|music/channel))' |
    grep -vE '^episodes/(_template|everest-1953)/'
}

refuse() {
  echo "engine-guard: these are channel files and must not go into the engine repo (use sh tools/channel.sh save):" >&2
  sed 's/^/  /' "$1" >&2
  exit 1
}

out=$(mktemp); trap 'rm -f "$out"' EXIT
case "$1" in
  install)
    for h in pre-commit pre-push; do
      printf '#!/bin/sh\nexec sh tools/engine-guard.sh %s "$@"\n' "$h" > .git/hooks/$h
      chmod +x .git/hooks/$h
    done
    echo "engine-guard: pre-commit and pre-push hooks installed" ;;
  pre-commit)
    git diff --cached --name-only --diff-filter=ACMR | blocked > "$out"
    [ -s "$out" ] && refuse "$out"; exit 0 ;;
  pre-push)
    # stdin: <local ref> <local sha> <remote ref> <remote sha>, one line per ref
    zero=0000000000000000000000000000000000000000
    while read -r lref lsha rref rsha; do
      [ "$lsha" = "$zero" ] && continue                      # deleting a branch
      if [ "$rsha" = "$zero" ]; then range="$lsha"; else range="$rsha..$lsha"; fi
      for c in $(git rev-list "$range"); do
        git diff-tree --no-commit-id --name-only -r --root "$c"
      done | blocked >> "$out"
    done
    [ -s "$out" ] && { sort -u "$out" -o "$out"; refuse "$out"; }; exit 0 ;;
  *) echo "usage: sh tools/engine-guard.sh install" >&2; exit 2 ;;
esac
