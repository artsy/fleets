#!/usr/bin/env bash
# Runs the pinned knip ($KNIP, default knip@6.56.2) with the arguments given.
# Finding something is a success (--no-exit-code): any failure means knip, or
# its download, broke. Fails with exit 3 and a clear message when this Node is
# too old for knip. Defines the globals some repos' configs expect
# (knip-env.cjs).
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
if ! node -e '
  const [major, minor] = process.versions.node.split(".").map(Number)
  process.exit(major > 22 || (major === 22 && minor >= 12) || (major === 20 && minor >= 19) ? 0 : 1)
'; then
  echo "::error::knip needs Node 20.19+ or 22.12+; this is $(node --version)." >&2
  exit 3
fi
NODE_OPTIONS="${NODE_OPTIONS:-} --require $here/knip-env.cjs" exec npx --yes "${KNIP:-knip@6.56.2}" --no-exit-code "$@"
