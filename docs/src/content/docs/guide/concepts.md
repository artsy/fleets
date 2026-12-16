---
title: Concepts
---

## Fleets

A fleet is a named group of repos in `fleets.yml`. A repo belongs to a fleet
when any rule matches:

- `match.topics`: the repo has one of these GitHub topics
- `match.languages`: the repo's primary language is one of these
- `match.names`: the repo is listed by name (avoid for private repos if the
  config is public)
- `match.all: true`: every repo the app is installed on

Archived repos and repos under `exclude` never belong.

## Blueprints

A blueprint is a list of steps. Each step is one of:

- `run:` a command, run exactly as written, no model involved
- `agent:` work done by an AI agent, from a `skill` or an `instruction`. Optional: a blueprint can be all `run:` steps when a script or codemod makes the change
- `publish:` the only step that writes: `pr`, `report`, `comment` or `issue`

`fleets validate` enforces:

1. Exactly one `publish:` step, and it is last. Its kind matches `output`.
2. An `agent:` step is never first: code finds the work.
3. The step before `publish:` is a `run:` step that checks the result.
4. `retry_agent` (hand a failure back to the agent) only follows an agent
   step, and never exceeds the policy's `max_retry_rounds`.

Built-in blueprints are referenced as `fleets/<name>`; your own live in
`blueprints/<name>/blueprint.yml` or `blueprints/<name>.yml`.

## Jobs

A job is a blueprint on a fleet with a trigger (`schedule`, `event` or
`manual`), optional limits, and `dry_run` (default `true`).

## Policy

`policy.yml` sets limits for every job:

| Setting                         | Default | Effect                                               |
| ------------------------------- | ------- | ---------------------------------------------------- |
| `dry_run_days`                  | 14      | New jobs report only for this many days              |
| `max_open_prs_per_job_per_repo` | 1       | A repo with this many open PRs from a job is skipped |
| `max_retry_rounds`              | 2       | Cap on `retry_agent`                                 |
| `min_merge_rate`                | 0.5     | Below this, the job pauses itself                    |
| `min_prs_before_auto_pause`     | 10      | History needed before auto-pause applies             |

## Repo overrides

Target repos hold no fleets config. Per-repo changes live in the config repo,
under `repos:` in `fleets.yml`:

```yaml
repos:
  mobile:
    pause: false
    jobs:
      weekly-cleanup:
        enabled: true
        ignore: ["ios/**", "android/**"]
```

`pause: true` skips the repo for every job. `enabled: false` skips one job.
See [Repo overrides](/fleets/guide/repo-settings/).
