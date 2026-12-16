---
title: Inspiration
description: The work fleets learned from, and where it differs.
---

fleets borrows from many teams that solved org-wide change before us. This
page credits them, says what we took, and says where fleets differs.

## What we learned from

**[Fleet Management at Spotify](https://engineering.atspotify.com/2023/4/spotifys-shift-to-a-fleet-first-mindset-part-1)**
gave us the word "fleet" and the mindset: treat all your repos as one fleet
and make org-wide changes routine. Their engine, Fleetshift, runs a change
against every repo and tracks the PRs from one place. We took fleet-first
thinking and the single overview of a rollout.

**[Large-scale changes at Google](https://abseil.io/resources/swe-book/html/ch22.html)**
(chapter 22 of _Software Engineering at Google_) showed that one logical
change should land as many small pieces, each tested and reviewed on its own.
We took small PRs that are easy to review.

**[Minions at Stripe](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents)**
showed unattended agents producing PRs that humans review, with deterministic
steps around the agent. We took the name "minion" and the idea that code, not
the agent, decides what happens next. Their
[integration evals](https://stripe.dev/blog/stripe-integration-evals-methodology)
shaped ours: paired runs with one thing changed, criteria graded one at a
time, and a strict pass rate next to the average.

**[Sourcegraph Batch Changes](https://sourcegraph.com/docs/batch-changes)**
put a whole multi-repo change in one declarative spec and track every PR it
opens. We took the spec-as-a-file approach, which became the blueprint.

**[Renovate](https://docs.renovatebot.com/) and
[Dependabot](https://docs.github.com/en/code-security/dependabot)** proved
that bot PRs get merged when they are small, predictable and configured from
the repo itself. We took per-repo settings, but kept them in the config repo,
under `repos:` in `fleets.yml`, so one place says what runs where.

**[Piranha at Uber](https://www.uber.com/blog/piranha/)** and other codemod
tools showed that code can make many changes on its own, with no model
involved. We took "use code where code is enough".

**[GitHub Agentic Workflows](https://github.github.com/gh-aw/)** runs agents
inside GitHub Actions with safe defaults. It's where fleets runs its minions.

## Where fleets differs

- **Small and open.** fleets is a package and a config repo, not a platform.
  It runs on GitHub Actions with your own app and keys.
- **Code first, agents optional.** A script or codemod makes the change when it
  can, an agent only when the change needs judgment, and code always finds the
  work and checks the result; `fleets validate` refuses any other shape.
- **Any agent, any model.** Blueprints never name a tool.
- **It remembers, and it talks in the PR.** Answers, feedback and repo quirks
  carry over to the next run, and owners reply where they already work
  (planned).

If we missed a source you know, please open a PR.
