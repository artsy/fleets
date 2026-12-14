---
name: set-up-fleets
description: Set up @artsy/fleets in a new private config repo, with every job in dry run. Use when asked to install, initialise or start using fleets.
---

# Set up fleets

1. Confirm the repo is private. If it is public, stop and say why: run logs
   would expose what minions read.
2. If `fleets.yml` already exists, stop and report; do not overwrite.
3. Run `npx @artsy/fleets init`.
4. Run `npx @artsy/fleets validate` and fix anything it reports.
5. Leave every job with `dry_run: true` and `policy.yml` unchanged.
6. Open a PR. In its description, tell the person what only they can do:
   - add the `fleets-pilot` topic to two or three repos
   - install the organisation's GitHub App on them, read-only
   - add the secrets the workflows in `.github/workflows/` reference
7. Do not create tokens, secrets or GitHub Apps, and do not merge.
