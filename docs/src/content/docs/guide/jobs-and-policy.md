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
| `trigger`   | `schedule: <when>`, `event: pull_request`, or `manual: true` |
| `limits`    | Can tighten policy limits, never loosen them                 |
| `dry_run`   | `true` (default): report what would change, open no PRs      |
| `agent`     | Optional: agent tool and model for this job, over the policy default. See [Agents and models](/fleets/guide/agents-and-models/) |
| `reviewers` | Optional: who reviews this job's PRs (`login`, `@login` or `@org/team`). See [Reviewers](#reviewers) |

## Policy

`policy.yml` sets limits every job inherits.

```yaml
policy:
  dry_run_days: 14
  max_open_prs_per_job_per_repo: 1
  max_retry_rounds: 2
  min_merge_rate: 0.5
  min_prs_before_auto_pause: 10
```

| Setting                         | Default | Effect                                               |
| ------------------------------- | ------- | ---------------------------------------------------- |
| `dry_run_days`                  | 14      | New jobs report only for this many days              |
| `max_open_prs_per_job_per_repo` | 1       | A repo with this many open PRs from a job is skipped |
| `max_retry_rounds`              | 2       | Cap on `retry_agent`                                 |
| `min_merge_rate`                | 0.5     | Below this, the job pauses itself                    |
| `min_prs_before_auto_pause`     | 10      | History needed before auto-pause applies             |
| `agent`                         | none    | Default agent tool and model. See [Agents and models](/fleets/guide/agents-and-models/) |
| `reviewers`                     | see below | How each PR's reviewers are picked                 |
| `auto_merge.max` (planned)      | `off`   | Highest risk fleets may merge on its own: `off`, `low` or `medium`. See [Security](/fleets/guide/security/#merging-follows-the-blast-radius) |

## Reviewers

Code picks who reviews each PR. `policy.reviewers.from` lists the sources in
order, and the first that gives anyone wins:

1. **`config`**: `reviewers` set for the repo under `repos:` in `fleets.yml`,
   or else on the job.
2. **`codeowners`**: the target repo's CODEOWNERS for the changed files.
3. **`recent_authors`**: the people who last changed those files, kept only
   if they are in `team`, so people who left are skipped. Without `team`, this
   source is skipped.

```yaml
# policy.yml
policy:
  reviewers:
    from: [config, codeowners, recent_authors] # the default order
    count: 2 # most users and teams together, from codeowners or recent authors
    team: my-org/engineering # who may be picked from recent authors
```

Reviewers set in config are all requested, whatever `count` says. Bots, email
owners and anyone the runner excludes (such as the app itself) are never
picked. Repo names under `repos:` and `--repo` are written the way your repo
list names them, for example `my-org/web`. `fleets reviewers` prints the pick; the runner gathers the
inputs and requests the reviews.

## How a run is planned

For each repo in the job's fleet, `fleets plan` decides:

1. **Job paused?** If its merge rate is below `min_merge_rate` over at least
   `min_prs_before_auto_pause` PRs, every repo is skipped.
2. **Repo paused or job off?** From `repos:` in `fleets.yml`.
3. **Mode.** Dry run while the job says so or is younger than `dry_run_days`;
   live otherwise.
4. **Open PR limit.** In live mode, repos already at the limit are skipped.
