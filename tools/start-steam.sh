#!/bin/sh
# Start Steam in inspection mode and wait until its main window is there.
# Refuses if Steam is already running. Stop it with: steam -shutdown (never while a game or download runs).
pgrep -x steam >/dev/null && { echo "Steam is already running"; exit 1; }
setsid -f steam -dev >"${TMPDIR:-/tmp}/steam-dev.log" 2>&1 </dev/null
i=0
while [ $i -lt 50 ]; do
  perl -e 'select(undef,undef,undef,3)'
  curl -s -m 2 http://127.0.0.1:8080/json 2>/dev/null | grep -q '"title": "Steam"' && { echo "Steam is up"; exit 0; }
  i=$((i + 1))
done
echo "Steam did not come up in time"; exit 1
