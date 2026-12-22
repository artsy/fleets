#!/usr/bin/env bash
# Lists unused exports, types and files as knip's JSON report, and leaves the
# checkout as it was. knip loads the repo's configs, and some write files when
# loaded (Storybook's requires file).
set -euo pipefail
# It deletes untracked files and checks files out from HEAD: never run it on
# a working copy with changes of its own.
if [ -n "$(git status --porcelain -- . ':(exclude).fleets')" ]; then
  echo "dead-code needs a clean checkout; this one has changes." >&2
  exit 1
fi
"$(dirname "$0")/run-knip.sh" --include exports,types,files --reporter json
# The lists are read whole first: a checkout can't run while git still holds
# the index lock.
mapfile -d '' created < <(git ls-files -z --others --exclude-standard -- . ':(exclude).fleets')
for f in "${created[@]}"; do rm -f -- "$f"; done
mapfile -d '' touched < <(git diff -z --name-only HEAD -- . ':(exclude).fleets')
for f in "${touched[@]}"; do git checkout -q HEAD -- "$f"; done
