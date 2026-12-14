---
title: CLI
---

```sh
npx @artsy/fleets <command>
```

## `fleets init [dir]`

Copies the starter config and the gh-aw workflows into `dir` (default: the
current folder). Refuses if `dir` already has a `fleets.yml`.

## `fleets validate [--config dir]`

Loads `fleets.yml`, `policy.yml`, `jobs/` and `blueprints/`, then checks:

- every file against its schema
- every blueprint against the [blueprint rules](/fleets/guide/blueprints/#the-rules)
- every job's blueprint and fleet exist
- no job's limits exceed policy

Exits 1 and lists each problem when anything fails.

## `fleets plan <job> --repos <file> [--state <file>] [--config dir]`

Shows which repos the job would run on, in which mode, and why others are
skipped. Changes nothing.

`--repos` is a JSON list:

```json
[
  { "name": "artsy/force", "topics": ["web"], "language": "TypeScript" },
  { "name": "artsy/volt", "topics": [], "config": { "fleets": ["frontend"] } }
]
```

`config` is the repo's parsed `.duchamp.yml`. In CI, the orchestrator builds
this list from the app's installations.

`--state` is the job's state: when it was first enabled and, per repo, open,
merged and closed PRs.

```json
{
  "firstEnabled": "2026-12-01",
  "repos": { "artsy/force": { "openPrs": 0, "merged": 4, "closedUnmerged": 1 } }
}
```
