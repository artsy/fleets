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

Six principles guide it.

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

- One place, the config repo, says what runs where. Any repo can be paused
  there, or have a job turned off.
- Every change arrives as a normal PR.
- New jobs start in dry run, PRs stay small, and a job pauses itself when too
  few of its PRs get merged. A bot that opens PRs people ignore is worse than
  no bot.

## 3. Everyone sees the same picture

The person running a rollout and the people receiving it should see the same
thing, without asking around: which jobs exist, which repos they touch, and
why. `fleets status` shows this for the config today.

## 4. fleets remembers

A closed PR is an answer, so a team should only have to say no once. Review
comments and each repo's quirks should shape the next run too. Memory belongs
to fleets, not to any one agent or model.

## 5. Talk to it where you work

Repo owners answer in the PR and never need to open the config repo. Authors
work in the config repo, with the CLI or an agent.

## 6. Prove it before it scales

A blueprint that is wrong once is wrong in every repo. It has to prove itself
on a few repos, in dry run, before it reaches the rest.

Principles 3 to 6 are only partly built. The [Roadmap](/fleets/guide/roadmap/)
says what is missing.

## Good fits, bad fits

fleets suits changes that are **mechanical and checkable**: dependency
upgrades, deprecations, config drift, lint and security fixes, removing dead
code. It is the wrong tool for anything that needs a design discussion, or
where no code can say whether the change worked.

## What fleets is not

- **Not an agent.** fleets decides which repos, when, and whether a change
  ships. Scripts or agents make the change, and any agent or model will do.
- **Not AI-first.** If a script can make the change, use it.
- **Not another dependency bot.** It works like Renovate or Dependabot, but
  for any change you can describe.
- **Not a replacement for CI.** Each repo's own checks still run on every PR.
- **Not a hosted service.** You run it, with your own app and keys.
