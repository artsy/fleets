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
  { "name": "my-org/web", "topics": ["web"], "language": "TypeScript" },
  { "name": "my-org/admin", "topics": [] }
]
```

Per-repo overrides come from `repos:` in `fleets.yml`. In CI, the orchestrator builds
this list from the app's installations.

`--state` is the job's state: when it was first enabled and, per repo, open,
merged and closed PRs.

```json
{
  "firstEnabled": "2026-12-01",
  "repos": { "my-org/web": { "openPrs": 0, "merged": 4, "closedUnmerged": 1 } }
}
```

`firstEnabled` is an ISO date. fleets doesn't write this file yet: without it,
every job stays in dry run.

A file that can't be read or doesn't fit is refused, with a line per problem.

## `fleets plan <job> --repos <file> --metrics`

Prints the plan as metric events (JSON) instead of text: one `fleets.plans`
and one `fleets.minions` per repo, tagged with job, blueprint, fleet, harness,
model, repo, action, mode and skip reason.

fleets sends nothing itself. Your runner maps the events to your metrics tool
(Datadog, Prometheus, StatsD...). See [Metrics](#metric-events).

## `fleets metrics <job> --result <file> [--config dir]`

Prints one minion's result as metric events. The runner writes the result when
a minion finishes:

```json
{
  "repo": "my-org/web",
  "outcome": "published",
  "durationMs": 92000,
  "costUsd": 0.67,
  "turns": 18,
  "filesChanged": 4,
  "retries": 1
}
```

`outcome` is one of `published`, `dry_run`, `no_change`, `skipped_by_agent`,
`check_failed` or `error`. The rest is optional; `null` means unknown and is
left out. A bad file is refused with the field that's wrong.

### Metric events

Every event looks like this, whatever tool you use:

```json
{ "name": "fleets.runs", "type": "count", "value": 1, "tags": { "job": "weekly-cleanup", "repo": "my-org/web", "outcome": "published" } }
```

| Name | Type | What |
| --- | --- | --- |
| `fleets.plans` | count | One per planned job |
| `fleets.minions` | count | One per repo in a plan, run or skipped |
| `fleets.runs` | count | One per finished minion |
| `fleets.ci` | count | One per CI decision on a PR, tagged `result` and `action` |
| `fleets.cost_usd` | count | Agent spend; add up for totals |
| `fleets.files_changed` | count | Files changed |
| `fleets.retries` | count | Checks handed back to the agent |
| `fleets.duration_ms` | distribution | Run time per minion |
| `fleets.cost_per_run_usd` | distribution | Spend per minion |
| `fleets.turns` | distribution | Agent turns per minion |

`count` events are meant to be added up; `distribution` events give the spread
per minion. Counts carry the `repo` tag and distributions don't, since most
tools bill a series per tag value.

## `fleets ci <job> --checks <file> --age-minutes <n>`

Decides what to do with a minion's PR from its checks, by the job's `ci`
settings ([Green CI only](/fleets/guide/jobs-and-policy/#green-ci-only)). The
runner fetches the PR head commit's check runs and combined status from
GitHub and passes them in:

```json
{
  "check_runs": [{ "name": "lint", "status": "completed", "conclusion": "failure", "html_url": "https://..." }],
  "statuses": [{ "context": "ci/circleci: test", "state": "pending" }]
}
```

`--age-minutes` is the time since the PR's last push; `--fix-rounds-used`
(default 0) how many fix rounds it has had. It prints:

```json
{ "action": "close", "result": "red", "reason": "failing: lint", "verdict": { "state": "red", "failing": [...], "pending": [...] } }
```

`action` is `wait` (check again later), `ready` (mark the draft ready for
review), `keep` (leave it, done), `fix` (hand the failures to the agent) or
`close`. `result` is `pending`, `green`, `no_ci`, `red` or `timed_out`.

With `--metrics [--repo name]` it prints the decision as a `fleets.ci`
metric event instead (nothing while waiting).

## `fleets status [--out file] [--check] [--config dir]`

Prints a Markdown overview of the config: every job with its blueprint, fleet,
schedule, mode and agent; every fleet with how it picks repos and which jobs
use it; and the policy. Changes nothing.

With `--out`, writes it to a file. Commit it as `STATUS.md` in your config repo
so anyone can see what is active without reading YAML. With `--check` too, it
changes nothing and exits 1 when the file is out of date, for CI.

## `fleets gh-aw <job> [--out dir] [--config dir]`

Writes the job's minion as a
[GitHub Agentic Workflows](https://github.github.com/gh-aw/) workflow,
`fleets-<job>-dry-run.md`, into `--out`. Then run `gh aw compile`. Do not edit
the file: change the job or blueprint and generate again.

`--out` defaults to `.github/workflows` in the folder you run from, not in
`--config`, because the config often sits in a subfolder (`fleets/`) of the
repo whose workflows folder you want.

It runs on one repo, given as the `target_repo` input. Code decides the shape:

| Blueprint | In the workflow |
| --- | --- |
| `run:` steps before the agent | `steps:`, before the agent. Outputs (`as:`) go to `.fleets/` |
| `agent:` steps | The prompt. `retry_agent` checks become commands the agent may run |
| `run:` steps after the agent | `post-steps:`, after the agent, in the same job. A failure fails the run |
| `publish:` | Nothing: the workflow has no safe outputs, so it can't write anywhere. It uploads the diff instead |

There is no live workflow yet. Anyone can dispatch a workflow for any repo, so
a live one would skip what `fleets plan` applies: fleet membership, pauses and
opt-outs, dry-run days and the open-PR limit. It comes once an orchestrator
runs the plan and is the only thing that dispatches minions. Then `publish: pr`
becomes a draft `create-pull-request` safe output with `require-agent-success`,
so a failed check stops the write.

`retry_agent` reaches the agent as an instruction, so the agent may run a check
more often than the limit. That costs time and tokens but changes no outcome:
the same check runs again as a post-step and decides. The agent tool comes from `policy.agent` or
`job.agent`: `claude-code`, `codex` and `copilot` map to gh-aw engines.

It refuses blueprints without agent steps, such as the built-in `dead-code`
(run those on plain Actions), run
steps between agent steps, run steps with placeholders such as
`{repo.verify.test}` (nothing fills them in), other harnesses, and gateway settings (`base_url_env`,
`api_key_env`).

The workflow reads the target repo with `FLEETS_READ_TOKEN`. Create that
secret yourself; fleets never does.
