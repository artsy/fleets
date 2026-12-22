---
title: Roadmap
description: What works in fleets today, and what is planned.
---

The rest of the docs describe what works today. Everything that doesn't exist
yet is here.

## Works today

| Part | How |
| --- | --- |
| Config and its rules | `fleets validate` |
| Which repos a job runs on, dry run, open-PR limits, auto-pause | `fleets plan` |
| Dry run of one job on one checkout, whole or one stage per CI job | `fleets run` |
| What to do with a PR, given its CI | `fleets ci` |
| Overview of fleets, jobs and overrides | `fleets status` |
| Metric events for your own tool | `fleets plan --metrics`, `fleets metrics` |
| Dry-run workflows for blueprints with an agent | `fleets gh-aw` |
| Removing unused TypeScript code | The built-in `dead-code` blueprint |

`fleets run` only does dry runs, one repo at a time. To run jobs across a fleet
or open PRs, your own workflow runs each blueprint step in a clean checkout and
acts on what `plan` and `ci` answer.

## Planned

### Runner

- An **orchestrator** workflow that plans the jobs that are due and starts one
  minion per repo, and a minion workflow for blueprints without an agent.
- A **GitHub App** setup guide. The write token is minted per run, limited to
  one repo and given only to `publish:`.
- **Blueprints that name what they need**: tools, network and read-only
  secrets, and nothing more.
- **Live gh-aw workflows**, once the orchestrator is the only thing that can
  start them. They need `require-agent-success`: without it gh-aw publishes
  even when a check failed.

### State and memory

Plain files in the private config repo, so people can read, correct or wipe
them.

- What was opened, merged, closed or reverted. This feeds auto-pause.
- A closed PR counts as an answer: the same change isn't proposed there again.
- What reviewers asked for, and each repo's quirks.

### Pull requests that explain themselves

- The PR body says what changed, why this repo, what the checks proved, who
  owns the job and how to opt out.
- Owners answer in the PR: close it, or reply ("not in this repo", "use the
  new API").
- Each job has one overview: which repos are done, open, skipped or paused.

### Auto-merge

Off by default, and opted in per repo. fleets would merge its own PR only when
code, not the agent, rates it low risk:

- how many files and lines changed
- which paths it touches: migrations, auth and CI config never auto-merge
- what kind of change it is, proven by the blueprint's checks
- the repo's own CI passed

The org's policy sets the ceiling, and a job needs a good merge record first.

### Evals

A few frozen repos per blueprint, with a list of what a good change must do.
They compare agents, models and blueprint versions, and show cost next to
quality. A job would leave dry run only once its blueprint passes.

### Screening untrusted input

A step that checks PR text, issues and changelogs before an agent reads them.
