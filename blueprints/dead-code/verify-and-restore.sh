#!/usr/bin/env bash
# Runs the repo's type-check. When it fails because code still needs
# something the cleanup removed (a deleted file, a dropped export), puts the
# files involved back as they were and checks again, up to ROUNDS times
# (default 5). Fails on any other error. No agent: code decides.
#
# Writes the files it put back to .fleets/restored, one per line, and
# .fleets/skip.md when that leaves nothing to remove.
set -euo pipefail
ROUNDS="${ROUNDS:-5}"
mkdir -p .fleets
touch .fleets/restored

if [ -f yarn.lock ]; then run="yarn run"; elif [ -f pnpm-lock.yaml ]; then run="pnpm run"; else run="npm run"; fi
script=""
for s in type-check typecheck tsc; do
  if node -e "process.exit(require('./package.json').scripts?.['$s'] ? 0 : 1)"; then script="$s"; break; fi
done
if [ -z "$script" ]; then
  echo "No type-check script in package.json; nothing checks the removal." >&2
  exit 1
fi

for round in $(seq 1 "$ROUNDS"); do
  # Stale incremental caches report removed code as still there. Committed
  # ones are put back after a passing type-check, so they're never part of
  # the change.
  find . -name '*.tsbuildinfo' -not -path '*/node_modules/*' -delete
  log="$(mktemp)"
  echo "::group::$script (round $round)"
  if $run "$script" 2>&1 | tee "$log"; then
    echo "::endgroup::"
    git ls-files -z -- '*.tsbuildinfo' | xargs -0 -r git checkout -q HEAD --
    git add -A -- . ':(exclude).fleets'
    if git diff --cached --quiet HEAD; then
      echo "the code still needs everything knip would remove" > .fleets/skip.md
      exit 0
    fi
    echo "Type-check passes. Put back: $(paste -sd, .fleets/restored | sed 's/,/, /g')"
    exit 0
  fi
  echo "::endgroup::"

  # Changed files the errors point at: the file an error is in, or a module
  # it imports (relative, or by the end of its path for aliases).
  back="$(sed 's/\x1b\[[0-9;]*m//g; s/^##\[error\]//; s/^.*\[tsc\] //' "$log" | node -e '
    const path = require("path")
    const { execFileSync } = require("child_process")
    const changed = execFileSync("git", ["diff", "--name-only", "HEAD"], { encoding: "utf8" })
      .split("\n").filter(Boolean)
    const exts = [".ts", ".tsx", ".d.ts", ".js", ".jsx", "/index.ts", "/index.tsx", "/index.js"]
    const pick = new Set()
    // Workspace type-checks print paths relative to their package, so a
    // changed file matches by the end of its path.
    const same = (c, p) => c === p || c.endsWith("/" + p)
    let input = ""
    process.stdin.on("data", (d) => (input += d)).on("end", () => {
      for (const line of input.split("\n")) {
        const m = line.match(/^(\S+?\.[jt]sx?)[(:](\d+)[,:](\d+)\)?:? - error|^(\S+?\.[jt]sx?)\((\d+),(\d+)\): error/)
        if (!m) continue
        const file = m[1] ?? m[4]
        for (const [, spec] of line.matchAll(/["\x27]([^"\x27]+)["\x27]/g)) {
          if (spec.startsWith(".")) {
            const base = path.normalize(path.join(path.dirname(file), spec))
            for (const c of changed) if (exts.some((e) => same(c, base + e)) || same(c, base)) pick.add(c)
          } else if (path.isAbsolute(spec)) {
            // TS4023 and friends name the module by absolute path.
            const base = path.relative(process.cwd(), spec)
            for (const c of changed) if (exts.some((e) => same(c, base + e)) || same(c, base)) pick.add(c)
          } else {
            for (const c of changed) if (exts.some((e) => c.endsWith("/" + spec + e))) pick.add(c)
          }
        }
        // An error inside a changed file: that file lost something it uses.
        for (const c of changed) if (same(c, file)) pick.add(c)
      }
      console.log([...pick].join("\n"))
    })
  ')"
  if [ -z "$back" ]; then
    echo "Type-check fails for a reason the removals don't explain; stopping." >&2
    exit 1
  fi
  echo "Putting back: $(echo "$back" | paste -sd, | sed 's/,/, /g')"
  while IFS= read -r f; do git checkout -q HEAD -- "$f"; done <<< "$back"
  echo "$back" >> .fleets/restored
done

echo "Type-check still fails after $ROUNDS rounds." >&2
exit 1
