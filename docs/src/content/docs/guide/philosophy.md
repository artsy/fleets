---
title: Philosophy
---

**Make org-wide changes cheaper.** A one-line change is cheap to write. Rolling
it out to every repo is not: each repo is a little different, each PR waits in
a different team's queue, and nobody can see how far along it is. So the cost
of a change grows with the number of repos and teams it touches, not with the
size of the change. fleets exists to break that link.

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
  V -- "fails, retries left" --> A
  V -- "fails, no retries left" --> S["Stop: nothing is published"]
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
  D["Dry run: reports what would change"] -- "period over, a person turns it off" --> L["Live: PRs, capped per repo"]
  L -- "merge rate below policy" --> Pz["Job pauses itself until a person steps in"]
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
