---
title: How it works
description: One run of fleets from schedule to PR, who holds which permission, and what a reviewer sees.
---

:::caution[Design]
This page describes how a run is meant to work. The config, `validate` and
`plan` work today; the workflows, the GitHub App and the state store are not
built yet. See [Status](#status) at the end.
:::

## One run, end to end

Everything starts in a **private config repo** that holds your fleets, jobs,
policy and memory. GitHub Actions runs two kinds of workflow there: an
**orchestrator** that decides what to do, and a **minion** that does it in one
repo. Minions with agent steps can run on
[GitHub Agentic Workflows](https://github.github.com/gh-aw/) (see
[`fleets gh-aw`](/fleets/reference/cli/#fleets-gh-aw-job---out-dir---config-dir)).

```mermaid
flowchart TB
  S["Schedule fires in the config repo"] --> O["Orchestrator: validate, then plan each repo"]
  O -- "skip: paused, job off, PR already open" --> X["Job overview"]
  O -- run --> M["Minion: find, change, check"]
  M -- "check fails" --> X
  M -- "dry run" --> R["Report the diff"]
  M -- live --> PR["Your GitHub App opens the PR"]
  R --> X
  PR --> X
  X --> W["Merged by owners, or by fleets if low risk; answers go to memory"]
```

1. **Plan.** The orchestrator validates the config, lists the repos the
   GitHub App is installed on, and runs `fleets plan` for each job
   that is due. The plan is pure code: it applies opt-outs, pauses, the
   dry-run period, the open-PR limit and auto-pause.
2. **Run.** For each repo marked `run`, the orchestrator starts one minion.
   The minion checks out the repo and follows the blueprint step by step:
   code finds the work, a script or an agent makes the change, code checks it (see
   [Philosophy](/fleets/guide/philosophy/#1-code-decides-ai-does)).
3. **Publish.** Only if every check passed, and only in live mode, the
   `publish:` step opens one PR as your GitHub App. In dry run it writes a
   report instead. If the repo is opted in to auto-merge and code rates the PR's blast radius
   low enough, fleets merges it once CI passes; otherwise it waits for a
   person ([details](/fleets/guide/security/#merging-follows-the-blast-radius)).
   The PR opens as a draft, and the minion waits for the repo's CI: only a
   green PR is handed over ([details](/fleets/guide/jobs-and-policy/#green-ci-only)).
4. **Remember.** Every outcome lands in the job's overview and in memory:
   what was opened, skipped or failed, and later what was merged, closed or
   answered.

## Who can do what

Every minion runs alone: one repo, one job, a fresh environment with only the
tools and access its blueprint asks for, thrown away when it finishes. Minions
share no context and no credentials. The agent is the part most likely to be
manipulated, so it holds the least.

| Step | Runs in | Can read | Can write |
| --- | --- | --- | --- |
| Orchestrator | Config repo | Repo list and topics, `fleets.yml` | Starts minion runs |
| `run:` and `agent:` steps | Minion, on a checkout | The target repo | Nothing outside the checkout |
| `publish:` step | Minion | The finished diff | One PR in the target repo |
| Memory and overview | Config repo | Run results | `state/` files and the overview |

The write token reaches only the `publish:` step, which never sees the
agent's context. See [Security](/fleets/guide/security/) for the rest.

## What a reviewer sees

A live run opens a normal PR. Its body explains itself, so the reviewer never
has to open the config repo. An example from the built-in `dead-code`
blueprint:

> **fleets: remove 4 unused exports**
>
> **What changed.** Removed 4 exports that nothing imports: `formatPrice` and
> `toCents` in `src/utils/money.ts`, `LegacyBanner` in
> `src/components/LegacyBanner.tsx` (file deleted), and `oldRoutes` in
> `src/routes.ts`.
>
> **Why this repo.** `knip` reported them unused, and removed them.
>
> **What was checked.** Only deletions. Type-check passed after putting one
> file back that the code still needs; lint and 36 related tests passed.
>
> **About this PR.** Job `weekly-cleanup`, blueprint `fleets/dead-code`,
> owned by `@job-owner`. Progress across all repos: a link to the job
> overview.
>
> **Not now?** Reply to change how it's done, or ask in the config repo to
> turn the job off here. (Remembering a closed PR so it isn't proposed again
> is planned, with memory.)

## Status

| Part | State |
| --- | --- |
| Config, schemas and `fleets validate` | Works |
| Fleet resolution and `fleets plan` (opt-outs, dry run, limits, auto-pause) | Works |
| Agent and model settings per policy and job | Works |
| Minion workflows on gh-aw (`fleets gh-aw`) | Dry run only, generated, not run yet |
| Minion workflows on plain Actions, orchestrator | Planned |
| GitHub App setup guide | Planned |
| Built-in `dead-code` blueprint (scripts only) | Its scripts work run by hand or by your own runner; no fleets runner yet |
| `fleets-filter`, `fleets-check` and `fleets-collect` (for `repo-health`) | Planned |
| PR body as above | Planned |
| State store, memory and job overview | Planned |
| Replies in the PR | Planned |
| Per-blueprint environment (tools, network, secrets) | Planned |
| Screening untrusted input | Planned |
| Auto-merge by blast radius | Planned |
| Evals (`fleets eval`) | Planned |
