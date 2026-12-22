#!/bin/sh
# Run the next queued topic automatically on this Mac.
#   sh tools/schedule-mac.sh install "Mon Thu" 09:30    # days (Sun..Sat) and time, your local clock
#   sh tools/schedule-mac.sh status | uninstall | run-now
# The Mac must be on (asleep is fine: macOS runs a missed job when it wakes). Logs: .cache/logs/auto.log
set -e
HERE=$(cd "$(dirname "$0")/.." && pwd)
LABEL=com.chronicle.$(basename "$(dirname "$HERE")" | tr -cd "[:alnum:]-" | tr "[:upper:]" "[:lower:]")  # one job per checkout
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
RUNNER=$(command -v bun || command -v npm)
mkdir -p "$HERE/.cache/logs"
case "$1" in
  install)
    DAYS=${2:-"Mon Thu"}; TIME=${3:-"09:30"}; H=${TIME%%:*}; M=${TIME##*:}
    INTERVALS=""
    for d in $DAYS; do
      case "$d" in Sun) n=0;; Mon) n=1;; Tue) n=2;; Wed) n=3;; Thu) n=4;; Fri) n=5;; Sat) n=6;; *) echo "bad day: $d"; exit 1;; esac
      INTERVALS="$INTERVALS<dict><key>Weekday</key><integer>$n</integer><key>Hour</key><integer>$((10#$H))</integer><key>Minute</key><integer>$((10#$M))</integer></dict>"
    done
    cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>/bin/zsh</string><string>-lc</string><string>cd "$HERE" &amp;&amp; caffeinate -i "$RUNNER" run next >> .cache/logs/auto.log 2>&amp;1</string></array>
  <key>StartCalendarInterval</key><array>$INTERVALS</array>
  <key>StandardErrorPath</key><string>$HERE/.cache/logs/launchd.err</string>
</dict></plist>
PL
    launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
    launchctl bootstrap "gui/$(id -u)" "$PLIST"
    echo "scheduled: $DAYS at $TIME → $RUNNER run next   (log: .cache/logs/auto.log)";;
  uninstall) launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true; rm -f "$PLIST"; echo "schedule removed";;
  status) launchctl print "gui/$(id -u)/$LABEL" 2>/dev/null | grep -E "state|last exit" || echo "not scheduled";;
  run-now) launchctl kickstart -k "gui/$(id -u)/$LABEL";;
  *) sed -n '2,6p' "$0";;
esac
