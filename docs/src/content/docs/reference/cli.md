---
title: CLI
---

```sh
npx @artsy/fleets <command>
```

Not on npm yet: [run it from a clone](/fleets/guide/getting-started/) for now.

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

## `fleets run <job> --repo <dir> [--config dir]`

A dry run of the job on one local checkout: runs every step of its blueprint
and shows the change it would publish. fleets itself never pushes or opens anything here,
whatever the job's `dry_run` says.

```sh
npx @artsy/fleets run weekly-cleanup --repo ../web --setup "yarn install --immutable"
```

```
✓ setup (8.0s)
✓ step 1: $FLEETS_BLUEPRINT_DIR/find.sh (3.3s)
...
Would publish: pr (3 files changed)
dry_run. Results: /tmp/fleets-out-x1y2z3
```

It works in a throwaway clone of the checkout's last commit, so your checkout
isn't touched and uncommitted changes aren't included.

| Flag | What it does |
| --- | --- |
| `--setup <command>` | Runs first, such as installing dependencies. It must not change files git would pick up |
| `--agent <command>` | Runs `agent:` steps. Needed when the blueprint has one |
| `--env NAME` | Lets `run:` steps see one of your environment variables. Repeat it for more |
| `--stage`, `--from` | Run one part of the blueprint. See [In CI, one stage per job](#in-ci-one-stage-per-job) |
| `--out <dir>` | Where `change.diff`, `result.json` and `logs/` go. Must be new or empty. Default: a new temporary folder |
| `--keep` | Keeps the clone, to look around in |

**Agent steps.** The `--agent` command gets the prompt on stdin and runs in the
clone. It sees the variables that `api_key_env` and `base_url_env` name, and
the job's model as `$FLEETS_MODEL`. Any tool works, for example:

```sh
--agent 'claude -p --model "$FLEETS_MODEL" --permission-mode acceptEdits'
```

To skip a repo, the agent writes why to `.fleets/skip.md`. A failed check with
`retry_agent` goes back to it with the end of the check's log.

**What steps can see.** `run:` steps get a basic environment (`PATH`, `HOME` and
the like), `$FLEETS_BLUEPRINT_DIR`, and `$MAX_FILES` when the job or blueprint
sets a limit. Your other variables, tokens included, are left out.

:::caution
It isn't a sandbox. Steps, and the repo's own code, run on your machine as you
and can use your files and logins. Only run it on repos and blueprints you trust.
:::

`repo` in `result.json` is `owner/name` from the checkout's `origin`, or just
`name` if that's how your fleet or `repos:` lists it. Without an `origin` it's the
folder's name. `outcome` is one of those below, and the file works as
`--result` for `fleets metrics`. A first step whose saved output (`as:`) is
empty means `no_change`. The command exits 1 on `check_failed` and `error`.

It doesn't check whether the repo is in the job's fleet or paused: that's
`fleets plan`.

### In CI, one stage per job

In one process, the agent's key would sit next to the repo's own code. In CI,
split the run into three jobs. Only `agent` needs the key. fleets runs nothing
there but your agent command, on a fresh clone.

:::caution
Your agent command must not load settings, hooks or plugins from the repo, or
run its code: the key is right there.
:::

| Stage | Runs | Give it |
| --- | --- | --- |
| `find` | The steps before the agent. They must not change files | No secret |
| `agent` | The agent steps | The agent's key. It takes no `--setup` |
| `check` | The steps after the agent | No secret |

Each stage starts from the one before: pass its `--out` as `--from`.

```yaml
jobs:
  find:
    steps:
      # Check out the target repo into web/, and set up fleets.
      - run: npx @artsy/fleets run docs-sync --repo web --stage find --out out
      - uses: actions/upload-artifact@v4
        with: { name: find, path: out }
  agent:
    needs: find
    steps:
      # Check out the same commit of web/, and install your agent.
      - uses: actions/download-artifact@v4
        with: { name: find, path: find }
      - run: npx @artsy/fleets run docs-sync --repo web --stage agent --from find --out out --agent "$AGENT"
        env:
          LLM_API_KEY: ${{ secrets.LLM_API_KEY }} # named by api_key_env
      - uses: actions/upload-artifact@v4
        with: { name: agent, path: out }
  check:
    needs: agent
    steps:
      # The same commit again.
      - uses: actions/download-artifact@v4
        with: { name: agent, path: agent }
      - run: npx @artsy/fleets run docs-sync --repo web --stage check --from agent --out out --setup "yarn install --immutable"
```

- When a run is over early (nothing found, or the agent skipped it), the later
  stages pass that on and exit 0. `result.json` appears once there is an outcome.
- Every stage must work on the same commit.
- Only the change and the files in `.fleets/` are handed over, not files that
  `.gitignore` covers.
- `retry_agent` doesn't apply: a failed check ends the run, as the agent is in
  another job.
- Blueprints without an agent step can't be split. They need no key.
- The repo's own code runs in `find` or `check`, so it can write to what they
  hand over. Before publishing, look at the diff again in a job that runs none.

### After a PR fails CI: one fix

When [`fleets ci`](#fleets-ci-job---checks-file---age-minutes-n) answers `fix`,
two more stages take the finished run and make a corrected change:

```sh
# Holds the agent's key, so it runs no repo code.
fleets run cleanup --repo ../web --stage fix --from out/run \
  --failure ci.log --agent ./agent.sh --out out/fix

# No secrets: runs the checks again, and so the repo's code.
fleets run cleanup --repo ../web --stage recheck --from out/fix \
  --setup "yarn install --immutable" --out out/recheck
```

`--repo` must be at the commit the run started from. `--failure` is a text file
with what failed; fetching it is up to your runner. The agent finds it in
`.fleets/ci.log` and the published change in `.fleets/change.diff`. Repo code
had a hand in both, so give this agent file tools only, as in any agent stage.
If the policy allows another round, start it from `recheck`'s `--out`.

`recheck` runs the steps after the agent, or in a blueprint without one the
steps marked [`recheck: true`](/fleets/guide/blueprints/#when-ci-fails). Its
`change.diff` is the whole corrected change, from the same starting commit.
Publish it to the same PR only when the outcome is `dry_run`. If the agent
decides the failure isn't about this change, or changes nothing, the outcome is
`skipped_by_agent` or `no_change`. Its duration includes the run before it, so
report one of the two results to `fleets metrics`, not both.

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
opt-outs, dry-run days and the open-PR limit. See the
[Roadmap](/fleets/guide/roadmap/).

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
