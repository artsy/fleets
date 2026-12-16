#!/usr/bin/env bash
# Passes only when the change removes code and nothing else: deleted files,
# deleted lines, or lines that only lost an `export` keyword. Only code files.
set -euo pipefail
git add -A -- . ':(exclude).fleets'
if git diff --cached --quiet HEAD; then
  echo "Nothing changed." >&2
  exit 1
fi
bad="$(git diff --cached --no-renames --name-only HEAD | grep -vE '\.(ts|tsx|js|jsx|mjs|cjs)$' || true)"
if [ -n "$bad" ]; then
  echo "Changed files that aren't code:" >&2
  echo "$bad" >&2
  exit 1
fi
. "$(dirname "$0")/deletable.sh"
while IFS= read -r f; do
  if ! deletable "$f"; then
    echo "Deleted a file dead-code may not delete: $f" >&2
    exit 1
  fi
done < <(git diff --cached --no-renames --name-only --diff-filter=D HEAD)
while IFS= read -r f; do
  if generated "$f"; then
    echo "Changed a generated file: $f" >&2
    exit 1
  fi
done < <(git diff --cached --no-renames --name-only HEAD)
problems="$(git diff --cached --no-renames -U0 HEAD | node "$(dirname "$0")/removal-problems.mjs")"
if [ -n "$problems" ]; then
  echo "The change adds code, not only removes it:" >&2
  echo "$problems" | tr '\t' ' ' >&2
  exit 1
fi
