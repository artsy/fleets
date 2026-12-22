---
title: How it works
description: One run of fleets, from schedule to PR, and what each step can touch.
---

:::note
fleets can try one job on one local checkout
([`fleets run`](/fleets/reference/cli/#fleets-run-job---repo-dir---config-dir)),
but it doesn't start jobs or open PRs yet. Until it does, a workflow of yours
runs the steps below. See the
[Roadmap](/fleets/guide/roadmap/).
:::

Everything starts in a **private config repo** that holds your fleets, jobs
and policy.

```mermaid
flowchart TB
  S["A job is due"] --> P["fleets plan: which repos, and dry run or live"]
  P -- "paused, job off, PR already open" --> X["Skip"]
  P -- run --> M["Minion, one per repo: find, change, check"]
  M -- "a check fails" --> F["Stop: nothing is published"]
  M -- "dry run" --> R["Show the diff"]
  M -- live --> PR["Open a draft PR"]
  PR --> C["fleets ci: green, red or still running"]
```

1. **Plan.** `fleets plan` applies the fleet's rules, repo overrides, the
   dry-run period, the open-PR limit and auto-pause. It is pure code.
2. **Run.** One minion per repo follows the blueprint: code finds the work, a
   script or an agent makes the change, code checks it.
3. **Publish.** Only if every check passed, and only in live mode. In dry run
   the minion shows the diff instead.
4. **Wait for CI.** The PR opens as a draft. `fleets ci` says when it's green
   and ready for people ([Green CI only](/fleets/guide/jobs-and-policy/#green-ci-only)).

## Who can do what

| Step | Can read | Can write |
| --- | --- | --- |
| Plan | The config and the list of repos | Nothing |
| `run:` and `agent:` steps | One target repo | Only their own checkout |
| `publish:` step | The finished diff | One PR in that repo |

Your runner has to keep it that way: the write token goes only to `publish:`.
See [Security](/fleets/guide/security/).
