#!/usr/bin/env bash
# Lets knip remove unused exports, types and files, then keeps the change
# small: at most MAX_FILES (default 10) changed files, the rest put back.
set -euo pipefail
# It deletes untracked files and checks files out from HEAD: never run it on
# a working copy with changes of its own.
if [ -n "$(git status --porcelain -- . ':(exclude).fleets')" ]; then
  echo "dead-code needs a clean checkout; this one has changes." >&2
  exit 1
fi
mkdir -p .fleets
: > .fleets/checks
: > .fleets/restored
MAX_FILES="${MAX_FILES:-10}"
# knip exits 1 when it found (and fixed) something, above 1 when it broke.
code=0
"$(dirname "$0")/run-knip.sh" --include exports,types,files \
  --fix --fix-type exports,types,files --allow-remove-files || code=$?
if [ "$code" -gt 1 ]; then
  echo "::error::knip exited with $code" >&2
  exit 1
fi
. "$(dirname "$0")/deletable.sh"
# Files knip's run created (a config that generates files as a side effect).
mapfile -t created < <(git ls-files --others --exclude-standard -- . ':(exclude).fleets')
for f in "${created[@]}"; do rm -f -- "$f"; done
# Generated files stay as the generator wrote them.
# (Lists are read whole first: a checkout can't run while git diff still holds
# the index lock.)
mapfile -t touched < <(git diff --name-only HEAD -- . ':(exclude).fleets')
for f in "${touched[@]}"; do
  if generated "$f"; then git checkout -q HEAD -- "$f"; fi
done
mapfile -t gone < <(git ls-files --deleted -- . ':(exclude).fleets')
for f in "${gone[@]}"; do
  deletable "$f" || git checkout -q HEAD -- "$f"
done
# A file knip rewrote into something that is not only a removal (a re-export
# list it reformatted, a file a config's side effect edited) is put back.
mapfile -t unclean < <(git diff -U0 HEAD -- . ':(exclude).fleets' | node "$(dirname "$0")/removal-problems.mjs")
for line in "${unclean[@]}"; do
  f="${line%%$'\t'*}"
  echo "Leaving $f alone: knip's change to it ${line#*$'\t'}."
  git checkout -q HEAD -- "$f"
done

# Smallest change first: dropped exports, then deleted files.
mapfile -t changed < <(
  git diff --name-only --diff-filter=M HEAD -- . ':(exclude).fleets' | sort
  git diff --name-only --diff-filter=D HEAD -- . ':(exclude).fleets' | sort
)
if [ "${#changed[@]}" -gt "$MAX_FILES" ]; then
  echo "knip changed ${#changed[@]} files; keeping the first $MAX_FILES."
  for f in "${changed[@]:$MAX_FILES}"; do git checkout -q HEAD -- "$f"; done
fi
git status --short -- . ':(exclude).fleets'
