#!/usr/bin/env bash
# Runs the repo's Jest tests related to the changed files, if the repo uses
# Jest. Passes when they pass or there are none; fails otherwise, and then no
# PR opens. Writes how many ran to .fleets/checks.
set -euo pipefail
if ! [ -x node_modules/.bin/jest ]; then
  echo "No Jest in this repo; no related tests to run."
  exit 0
fi
mapfile -t files < <(git diff --name-only --diff-filter=M HEAD -- . ':(exclude).fleets')
# Deleted files have no tests of their own left; their importers would fail
# type-check first.
if [ "${#files[@]}" -eq 0 ]; then
  echo "No changed files left to test."
  exit 0
fi
mkdir -p .fleets
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
out="$tmp/related.json"
code=0
CI=true node_modules/.bin/jest --findRelatedTests --passWithNoTests --json --outputFile="$out" "${files[@]}" || code=$?
failed_suites() {
  node -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"))
    for (const t of r.testResults) if (t.status === "failed") console.log(t.name)
  ' "$1"
}
if [ "$code" -ne 0 ]; then
  # Suites that fail without the change too (a monorepo whose root Jest
  # can't run a package's tests, a flaky suite) don't count against it: run
  # the failing suites again on the original code.
  mapfile -t failing < <(failed_suites "$out")
  if [ "${#failing[@]}" -eq 0 ]; then
    echo "::error::Jest exited with $code and reported no failing suite." >&2
    exit 1
  fi
  base="$tmp/base.json"
  git stash push -q --include-untracked -- . ':(exclude).fleets'
  bcode=0
  CI=true node_modules/.bin/jest --json --outputFile="$base" "${failing[@]}" >/dev/null 2>&1 || bcode=$?
  git stash pop -q --index
  mapfile -t already < <(failed_suites "$base" 2>/dev/null || true)
  new=()
  for f in "${failing[@]}"; do
    printf '%s\n' "${already[@]}" | grep -qxF -- "$f" || new+=("$f")
  done
  if [ "${#new[@]}" -gt 0 ]; then
    echo "Related tests the change breaks (they pass without it):" >&2
    printf '  %s\n' "${new[@]}" >&2
    exit 1
  fi
  echo "${#failing[@]} related test suites also fail without the change, so they say nothing about it; the rest pass."
fi
# Only say tests passed when some ran.
n="$(node -e 'const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); console.log(r.testResults.filter((t) => t.status === "passed").reduce((n, t) => n + t.assertionResults.length, 0))' "$out")"
echo "$n related tests ran and passed."
if [ "$n" -gt 0 ]; then echo "tests:$n" >> .fleets/checks; fi
