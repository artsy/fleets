---

# Draft: gh-aw frontmatter follows the CentralRepoOps example. Run

# `gh aw compile` and check the auth and cross-repo docs before relying on it.

on:
schedule: weekly on monday
workflow_dispatch:
tools:
github:
github-token: ${{ secrets.FLEETS_READ_TOKEN }}
toolsets: [repos]
safe-outputs:
dispatch-workflow:
workflows: [minion]
max: 10
---

# Fleets orchestrator

1. Run `npx @artsy/fleets validate`. If it fails, stop and report the errors.
2. List the repositories the Duchamp app is installed on, with their topics,
   primary language, archived flag and parsed `.duchamp.yml` if present.
   Save them as `repos.json`.
3. For each job in `jobs/` whose trigger is due, run
   `npx @artsy/fleets plan <job> --repos repos.json --state state/<job>.json`.
4. For every line marked `run`, dispatch the `minion` workflow with
   `target_repo`, `job`, `mode` (live or dry-run), and the `harness` and
   `model` from the plan's `Agent:` line. Never dispatch a repo
   marked `skip`.
5. Summarise what you dispatched and what you skipped, with reasons.
