---
title: Philosophy
---

**Make org-wide changes cheaper.** A one-line change is cheap to write. Rolling
it out to every repo is not: each repo is a little different, each PR waits in
a different team's queue, and nobody can see how far along it is. So the cost
of a change grows with the number of repos and teams it touches, not with the
size of the change. fleets exists to break that link.

```mermaid
flowchart LR
  subgraph Today["Today: one change, many queues"]
    direction TB
    C1[Write the change] --> R1[Repo A: wait for team A]
    C1 --> R2[Repo B: wait for team B]
    C1 --> R3[Repo C: wait for team C]
    R1 & R2 & R3 --> W[Weeks, and some never land]
  end
  subgraph Fleets["With fleets: one change, one run"]
    direction TB
    B[Write a blueprint] --> J[Aim it at a fleet]
    J --> P[Checked PRs in every repo]
    P --> D[Days, with progress you can see]
  end
```

The principles below are what make that safe enough to trust.

## 1. Code decides, AI does

Agents are good at adapting one change to each repo's quirks. They are not a
reliable judge of whether the change was needed or whether it worked. So every
blueprint puts the agent between two pieces of code: a `run:` step that finds
the work, and a `run:` step that proves the result. Only the last step writes.

```mermaid
flowchart LR
  F["run: find the work"] --> A["agent: make the change"]
  A --> V["run: check it"]
  V -- passes --> P["publish: PR or report"]
  V -- fails --> A
  V -- "fails twice" --> S[Stop and record]
```

`fleets validate` enforces this shape. If you can't write the check, the
blueprint should produce a report, not a PR.

## 2. Change once, land everywhere

A change is written once, as a blueprint, and a job aims it at a fleet. Fleets
are chosen by rules (topics, language, a repo opting in), not by lists someone
has to maintain, so new repos join without anyone remembering to add them.

## 3. Owners keep control

fleets proposes; repo owners decide.

- Repos opt in, and can pause or tune any job from their own `.duchamp.yml`.
- Every change arrives as a normal PR, reviewed and merged by the repo's owners.
- The bot never approves or merges its own work.

## 4. Trust before volume

A bot that opens many PRs people ignore is worse than no bot. fleets earns its
volume in steps, and steps back on its own when trust drops.

```mermaid
flowchart LR
  R[Reports only] --> D[Dry run: proposals checked by people]
  D --> L["Live: PRs, one per repo at a time"]
  L -- "merge rate below policy" --> Pz[Job pauses itself]
  Pz -- "fixed and re-enabled" --> D
```

What counts is the merge rate, not the PR count.

## 5. Small, reviewable, reversible

Limits keep every change easy to say yes to: one open PR per job per repo,
a cap on files per PR, agent retries capped by policy. A PR that takes
minutes to review gets merged; one that takes an hour gets ignored.

## 6. Remember what people said no to

A closed PR is an answer. fleets records it and does not propose the same
change again, so a team only has to say no once.

## 7. Any agent, any model

Blueprints describe the work, never the tool. Which agent runs the `agent:`
steps, and with which model, is a setting in policy or in a job. That keeps
blueprints portable, lets you compare agents on the same work, and means a
better model next year is a two-line change.

## 8. Private runs, open code

Runs read real code, errors and findings, so they run from a private config
repo. The engine itself has nothing secret and is built to be shared.

## 9. People and agents use the same paths

The CLI, the docs, `AGENTS.md` and the skills describe the same steps. Anything
a person can do with fleets, an agent can do by following the same guide, and
`fleets validate` checks both the same way.

## What fleets is not

- **Not auto-merge.** Humans own the merge.
- **Not a replacement for CI.** Each repo's own checks still run on every PR.
- **Not a hosted service.** You run it, with your own app and keys.
- **Not a volume machine.** Fewer PRs that get merged beat many that don't.
