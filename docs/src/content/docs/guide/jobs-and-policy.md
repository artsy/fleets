---
title: Jobs and policy
---

## Jobs

A job aims a blueprint at a fleet, with a trigger.

```yaml
# jobs/weekly-cleanup.yml
job: weekly-cleanup
blueprint: fleets/dead-code
fleet: frontend
trigger:
  schedule: "weekly on tuesday"
limits:
  open_prs_per_repo: 1
  max_files: 10
dry_run: true
```

| Field       | Meaning                                                      |
| ----------- | ------------------------------------------------------------ |
| `job`       | Name, lowercase with dashes                                  |
| `blueprint` | Your blueprint's name, or `fleets/<name>` for a built-in     |
| `fleet`     | A fleet from `fleets.yml`                                    |
| `trigger`   | `schedule: <when>` or `manual: true`. fleets starts nothing itself yet: your scheduler does |
| `limits`    | Can tighten policy limits, never loosen them                 |
| `dry_run`   | `true` (default): report what would change, open no PRs      |
| `agent`     | Optional: agent tool and model for this job, over the policy default. See [Agents and models](/fleets/guide/agents-and-models/) |
| `ci`        | Optional: tightens `policy.ci` for this job. See [Green CI only](#green-ci-only) |

## Policy

`policy.yml` sets limits every job inherits.

```yaml
policy:
  dry_run_days: 14
  max_open_prs_per_job_per_repo: 1
  max_retry_rounds: 2
  min_merge_rate: 0.5
  min_prs_before_auto_pause: 10
  ci:
    wait_minutes: 120
    on_green: ready
    on_red: close
```

| Setting                         | Default | Effect                                               |
| ------------------------------- | ------- | ---------------------------------------------------- |
| `dry_run_days`                  | 14      | New jobs report only for this many days              |
| `max_open_prs_per_job_per_repo` | 1       | A repo with this many open PRs from a job is skipped |
| `max_retry_rounds`              | 2       | Cap on `retry_agent`                                 |
| `min_merge_rate`                | 0.5     | Below this, the job pauses itself                    |
| `min_prs_before_auto_pause`     | 10      | History needed before auto-pause applies             |
| `agent`                         | none    | Default agent tool and model. See [Agents and models](/fleets/guide/agents-and-models/) |
| `ci`                            | see below | How a minion waits for its PR's CI. See [Green CI only](#green-ci-only) |

## Green CI only

A blueprint's own checks catch most problems, but only the target repo's CI
knows everything it runs. So a minion opens its PR as a draft and waits for
that CI before anyone is asked to look at it:

- **Green:** every check passed. With `on_green: ready` the draft becomes
  ready for review; with `keep` it stays a draft.
- **Red:** a check failed. If the blueprint has an `agent:` step or a
  [`fix:`](/fleets/guide/blueprints/#when-ci-fails), the job has an agent and
  `fix_rounds` are left, the failures go back to the agent. Its fix goes
  through the blueprint's checks and is published to the same PR, and the wait
  starts again. Otherwise `on_red` applies: `close` closes
  the PR with a comment naming the failing checks, `keep` leaves it open.
  Without either, red is final.
- **Still running after `wait_minutes`:** `on_red` applies; hung CI isn't
  the agent's to fix.
- **No checks at all after `no_checks_minutes`:** the repo has no CI, so the
  PR counts as green. After a fix round it clearly has CI, so the PR waits
  instead, and after `wait_minutes` `on_red` applies.
- **Every check skipped** (CI that skips drafts, say): the PR waits, and
  after `wait_minutes` `on_red` applies. It's never green on its own.
- **Jobs only tighten.** A job's `ci:` can wait less, require more checks,
  give fewer fix rounds, keep a draft or close a red PR, never the reverse.
  `fleets validate` reports a job that tries, and `ci.fix_rounds` can't
  exceed `max_retry_rounds`.

`fleets ci` decides from the PR's checks, and your runner acts on the answer.
Push fix rounds with a token whose pushes start the target repo's workflows (a
GitHub App's does; the default `GITHUB_TOKEN`'s doesn't). Otherwise CI never
runs on the fix, and the PR times out.
Each decision is a `fleets.ci` metric.

| Setting             | Default | Effect                                                 |
| ------------------- | ------- | ------------------------------------------------------ |
| `wait_minutes`      | 120     | Give up on checks still running after this             |
| `no_checks_minutes` | 15      | With no checks by then, the repo has no CI             |
| `fix_rounds`        | 1       | Times failing checks go to an agent, where the blueprint allows it |
| `on_green`          | `ready` | `ready` for review, or `keep` as a draft               |
| `on_red`            | `close` | `close` the PR, or `keep` it open                      |
| `ignore_checks`     | `[]`    | Check names that never count                           |

## How a run is planned

For each repo in the job's fleet, `fleets plan` decides:

1. **Job paused?** If its merge rate is below `min_merge_rate` over at least
   `min_prs_before_auto_pause` PRs, every repo is skipped. This needs a history: pass one with
   `--state`, as fleets doesn't record it yet.
2. **Repo paused or job off?** From `repos:` in `fleets.yml`.
3. **Mode.** Dry run while the job says so or is younger than `dry_run_days`;
   live otherwise.
4. **Open PR limit.** In live mode, repos already at the limit are skipped.
