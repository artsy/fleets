#!/usr/bin/env bash
# Lints the changed files with the repo's own linter (Biome or ESLint). A file
# that fails now but passed before the change is put back: dropping an export
# can leave code nothing uses, which linters flag. A file that already failed
# before keeps the change only if it doesn't add errors. No linter: passes.
#
# A linter that crashes (bad config, missing plugin: an exit code above 1, or
# a failure that names no lint error) fails the step, so a broken setup never
# counts as a pass.
#
# Adds the files it put back to .fleets/restored and what it ran to
# .fleets/checks.
set -euo pipefail
mkdir -p .fleets
touch .fleets/restored .fleets/checks

shopt -s nullglob
eslint_configs=(eslint.config.* .eslintrc*)
if [ -x node_modules/.bin/biome ] && { [ -f biome.json ] || [ -f biome.jsonc ]; }; then
  linter=Biome
  # 200: the most Biome 1.x accepts; enough to count one file's errors.
  lint() { node_modules/.bin/biome lint --no-errors-on-unmatched --max-diagnostics=200 "$@" 2>&1; }
  # Biome prints one "× message" line per error, plus a summary line.
  errors() { grep '^ *× ' | grep -vc 'Some errors were emitted\|Biome exited' || true; }
  show() { grep -E -B2 '^ *× ' | head -30 || true; }
  crashed() { grep -q 'Biome exited because'; }
elif [ -x node_modules/.bin/eslint ] && [ "${#eslint_configs[@]}" -gt 0 ]; then
  linter=ESLint
  # JSON ships with ESLint 8 and 9; errorCount includes parse errors. stderr
  # stays out of the JSON and goes to the log.
  lint() { node_modules/.bin/eslint --format json "$@"; }
  errors() {
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{let n=0;try{for(const f of JSON.parse(s))n+=f.errorCount}catch{};console.log(n)})'
  }
  # ESLint exits 2 when it can't run; run() catches that already.
  crashed() { false; }
  show() {
    node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{for(const f of JSON.parse(s))for(const m of f.messages)if(m.severity===2)console.log(`${f.filePath}:${m.line}:${m.column} ${m.message} [${m.ruleId}]`)}catch{}})'
  }
else
  echo "No Biome or ESLint setup found; nothing to lint."
  exit 0
fi
echo "Linting with $linter"

# Runs the linter; sets $out and $code, and fails the step if it crashed.
run() {
  set +e
  out="$(lint "$@")"
  code=$?
  set -e
  if [ "$code" -gt 1 ] || echo "$out" | crashed ||
    { [ "$code" -ne 0 ] && [ "$(echo "$out" | errors)" -eq 0 ]; }; then
    echo "$out" >&2
    echo "::error::$linter exited with $code: it didn't run properly." >&2
    exit 1
  fi
}

mapfile -t files < <(git diff --name-only --diff-filter=M HEAD -- . ':(exclude).fleets')
if [ "${#files[@]}" -eq 0 ]; then
  echo "No changed files left to lint."
  exit 0
fi

# One call for all files first: the common case, and one linter start-up.
run "${files[@]}"
if [ "$code" -eq 0 ]; then
  echo "$linter passes on all ${#files[@]} changed files."
  echo "lint:$linter" >> .fleets/checks
  exit 0
fi

saved="$(mktemp -d)"
back=()
for f in "${files[@]}"; do
  run "$f"
  [ "$code" -eq 0 ] && continue
  now_out="$out"
  now="$(echo "$out" | errors)"
  mkdir -p "$saved/$(dirname "$f")"
  cp "$f" "$saved/$f"
  git checkout -q HEAD -- "$f"
  run "$f"
  before=0
  [ "$code" -ne 0 ] && before="$(echo "$out" | errors)"
  if [ "$code" -eq 0 ] || [ "$now" -gt "$before" ]; then
    back+=("$f")
    echo "Putting back $f: the change adds lint errors to it ($before before, $now after):"
    echo "$now_out" | show
  else
    cp "$saved/$f" "$f"
    echo "Keeping $f: it already had $before lint errors before the change, and has no more now."
  fi
done
rm -rf "$saved"

if [ "${#back[@]}" -gt 0 ]; then
  printf '%s\n' "${back[@]}" >> .fleets/restored
  # A file put back can still use what other changes removed: type-check again.
  ROUNDS=2 "$(dirname "$0")/verify-and-restore.sh"
fi
git add -A -- . ':(exclude).fleets'
if git diff --cached --quiet HEAD; then
  echo "type-check or lint needs everything knip would remove" > .fleets/skip.md
  exit 0
fi
echo "lint:$linter" >> .fleets/checks
