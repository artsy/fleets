---
title: CLI
---

```sh
npx @artsy/fleets <command>
```

## `fleets init [dir]`

Copies the starter config into `dir` (default: the current folder). Refuses if
`dir` already has a `fleets.yml`.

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

## `fleets status [--out file] [--check] [--config dir]`

Prints a Markdown overview of the config: every job with its blueprint, fleet,
schedule, mode and agent; every fleet with how it picks repos and which jobs
use it; and the policy. Changes nothing.

With `--out`, writes it to a file. Commit it as `STATUS.md` in your config repo
so anyone can see what is active without reading YAML. With `--check` too, it
changes nothing and exits 1 when the file is out of date, for CI.

## `fleets gh-aw <job> [--out dir] [--config dir]`

Writes the job's minion as a
[GitHub Agentic Workflows](https://github.github.com/gh-aw/) workflow, into
`--out` (default: `.github/workflows`). Then run `gh aw compile`. Do not edit
the files: change the job or blueprint and generate again.

It always writes `fleets-<job>-dry-run.md`, and `fleets-<job>.md` only when
the job has `dry_run: false`. Each runs on one repo, given as the
`target_repo` input. Code decides the shape:

| Blueprint | In the workflow |
| --- | --- |
| `run:` steps before the agent | `steps:`, before the agent. Outputs (`as:`) go to `.fleets/` |
| `agent:` steps | The prompt. `retry_agent` checks become commands the agent may run |
| `run:` steps after the agent | `post-steps:`, after the agent. A failure fails the run |
| `publish: pr` | Live only: a `create-pull-request` safe output, as a draft, one PR, capped by `max_files`, only if the run passed |
| `publish: issue` | Live only: a `create-issue` safe output |

The dry-run workflow has no safe outputs, so it can't write anywhere: it
uploads the diff instead. The agent tool comes from `policy.agent` or
`job.agent`: `claude-code`, `codex` and `copilot` map to gh-aw engines.

It refuses blueprints without agent steps (run those on plain Actions), run
steps between agent steps, other harnesses, and gateway settings
(`base_url_env`, `api_key_env`).

The workflows read the target repo with `FLEETS_READ_TOKEN` and write with
`FLEETS_WRITE_TOKEN`. Create those secrets yourself; fleets never does.
