---
title: Philosophy
---

**Make org-wide changes cheaper.** A one-line change is cheap to write. Rolling
it out to every repo is not: each repo is a little different, each PR waits in
a different team's queue, and nobody can see how far along it is. So the cost
of a change grows with the number of repos and teams it touches, not with the
size of the change.

fleets breaks that link. It rolls out the same change across many repos, with
scripts or agents, under rules that code enforces and people control. Think
Renovate or Dependabot, but for any change.

```mermaid
flowchart TB
  subgraph Today["Today: by hand"]
    direction LR
    T[Write the change] --> TC[PR in repo C]
    T --> TB[PR in repo B]
    T --> TA[PR in repo A]
    TC --> TQ[Each waits in its own team's queue]
    TB --> TQ
    TA --> TQ
  end
  subgraph Fleets["With fleets: once"]
    direction LR
    B[Write a blueprint] --> J[A job aims it at a fleet]
    J --> M[A minion per repo opens a checked PR]
  end
  Today ~~~ Fleets
```

Six principles make that safe enough to trust.

## 1. Code first

fleets runs on code, not on a model. Code decides which repos, whether a change
is right and whether it ships, and it behaves the same way every time.

The change itself is made by whatever fits best. If a script or codemod can
make it, that's what runs, with no model involved. Agents are good at adapting
a change to each repo's quirks, so when a change needs that judgment, an agent
does it. Either way, the change sits between two pieces of code: a `run:` step
that finds the work, and a `run:` step that proves the result. The agent never
grades its own work, and only the last step writes.

```mermaid
flowchart LR
  F["run: find the work"] --> A["run: or agent: make the change"]
  A --> V["run: check it"]
  V -- passes --> P["publish: PR or report"]
  V -- "fails, retries left" --> A
  V -- "fails, no retries left" --> S["Stop: nothing is published"]
```

`fleets validate` enforces this shape. If you can't write the check, the
blueprint should produce a report, not a PR.

## 2. Owners keep control

fleets proposes; repo owners decide.

- Repos are opted in from the config repo, where any repo can be paused or
  have a job tuned for it under `repos:` in `fleets.yml`. One place says what
  runs where.
- Every change arrives as a normal PR. Owners decide how much to trust it:
  review everything, or let fleets merge small, low-risk changes on its own
  ([merging follows the blast radius](/fleets/guide/security/#merging-follows-the-blast-radius),
  planned).
- New jobs start in dry run, PRs stay small (`max_files`, one open PR per job
  per repo), and a job pauses itself when its merge rate drops below policy.
  A bot that opens PRs people ignore is worse than no bot.

## 3. Everyone sees the same picture

The person running a rollout and the people receiving it should see the same
thing, without asking around.

- Each job has one live overview: which repos are done, open, skipped or
  paused, and why.
- Every PR explains itself: which blueprint made it, why this repo, what the
  check proved, who owns the job, and how to opt out. It links to the overview.
- A repo owner can see every job that touches their repo.

## 4. fleets remembers

Every run leaves notes, and the next run starts from them.

- **Answers.** A closed PR is an answer. fleets does not propose the same
  change again, so a team only has to say no once.
- **Feedback.** Review comments shape the next PR for that repo.
- **Repo quirks.** How to run the tests, which paths to leave alone, what broke
  last time.
- **Outcomes.** What was merged where, which feeds the merge rate.

Memory is plain files in the private config repo, so people can read, correct
or wipe it. It belongs to fleets, not to any one agent or model.

## 5. Talk to it where you work

Repo owners never need to open the config repo. They answer in the PR: merge
it, close it, or reply ("not in this repo", "retry with the new API"). Authors
work in the config repo, with the CLI or an agent. Both feed the same memory
and the same overview.

## 6. Prove it before it scales

A blueprint that is wrong once is wrong in every repo. So every blueprint
comes with evals: a few frozen repos and a list of what a good change must
and should do. Code grades what it can; a model grades only the rest, one
point at a time, from the diff and the check results.

The same evals compare agents, models and blueprint versions side by side,
with everything else fixed, and report cost next to quality. A job leaves dry
run, and earns auto-merge, only when its blueprint passes. Once it is live,
merges, reverts and replies keep feeding the evals.

:::note[Planned]
The overview, memory, PR replies and evals are not built yet. Today fleets plans jobs
and enforces dry run, limits and auto-pause; the state store that holds memory
comes next.
:::

## Good fits, bad fits

fleets suits changes that are **mechanical and checkable**: dependency
upgrades, deprecations, config drift, lint and security fixes, removing dead
code. It is the wrong tool for anything that needs a design discussion, or
where no code can say whether the change worked.

## Design choices

- **One minion, one job, one repo.** Each minion gets its own scope and its
  own environment, set up for its blueprint, instead of one agent juggling
  many repos in a shared context. The work stays focused, and a bad run can't
  spill into other repos. See [Security](/fleets/guide/security/#every-minion-gets-its-own-scope).
- **Any agent, any model.** Blueprints describe the work, never the tool. The
  agent and model are a setting in policy or in a job, so blueprints stay
  portable and a better model is a two-line change.
- **Private runs, open code.** Runs read real code and findings, so they run
  from a private config repo. The engine has nothing secret and is built to be
  shared.
- **People and agents use the same paths.** The CLI, the docs, `AGENTS.md` and
  the skills describe the same steps, and `fleets validate` checks both the
  same way.

## What fleets is not

- **Not an agent.** fleets decides which repos, when, and whether a change
  ships. Scripts or agents make the change; fleets just calls them.
- **Not AI-first.** If a codemod or a script can make the change, use it.
  Reach for an agent only when the change needs judgment.
- **Not tied to one agent.** Any agent works, or none at all. It's a setting,
  not a dependency.
- **Not another dependency bot.** It works like Renovate or Dependabot, but for
  any change you can describe.
- **Not unchecked auto-merge.** fleets merges only what code rates low risk,
  in repos opted in to it. Everything else waits for a person.
- **Not a replacement for CI.** Each repo's own checks still run on every PR.
- **Not a hosted service.** You run it, with your own app and keys.
- **Not a volume machine.** Fewer PRs that get merged beat many that don't.
