---
title: Security
---

A system that can open PRs in every repo needs firm limits. These are the ones
fleets is built around.

:::caution[Design]
Most of this page describes the design, not running code: the workflows and
the GitHub App aren't built yet. Each section says what works today.
:::

## The agent never holds write access

Agent steps work in a checkout and produce a diff. Only the `publish:` step,
which never sees the model's context, holds the token that writes. A
manipulated agent can at most produce a bad diff, which the `run:` checks and
the merge rules still stand in front of.

**Today:** the gh-aw minion that
[`fleets gh-aw`](/fleets/reference/cli/#fleets-gh-aw-job---out-dir---config-dir)
writes is dry run only: its agent job reads with `FLEETS_READ_TOKEN`, can't
push, and has no safe outputs. Live workflows wait for an orchestrator that
applies the plan. Then gh-aw's separate safe-outputs job will hold the write
token and open at most one draft PR, only if every check passed
(`require-agent-success`). The plain Actions minion is still planned.

## Run from a private repo

Run logs show what minions read: code, errors, findings. Keep the config repo,
and with it the runs, private. If you publish your config, select repos by
rules (topics, language), never by listing private repo names.

**Today:** Getting started and the `set-up-fleets` skill both require a
private repo; the skill stops if it is public.

## Every minion gets its own scope

A minion works on one repo for one job, in a fresh environment of its own,
and is thrown away when it finishes. Nothing is shared between minions: no
context, no checkout, no credentials.

- **Its own scope.** The agent sees one repo, one blueprint and that job's
  memory for that repo. It can't read other repos or other jobs' runs, so a
  manipulated agent can't reach past the one change it was given.
- **Its own environment.** Each blueprint says what its minions need: tools,
  network access, read-only secrets (planned). A dependency upgrade can reach
  the package registry; a dead-code cleanup needs no network at all.
- **Its own token.** The write token is minted per run, limited to the
  target repo, and given only to the `publish:` step (planned, with the
  GitHub App).

A focused context also makes better changes: the agent isn't sharing its
attention, or its mistakes, with a dozen other repos.

**Today:** planned. Minions don't run yet.

## Least privilege

- Start the GitHub App with read permissions; add write when a job leaves dry
  run.
- Prefer a GitHub App over personal access tokens.

**Today:** planned, with your organisation's GitHub App.

## The agent's network is closed

On gh-aw, the agent runs behind gh-aw's firewall. fleets allows only gh-aw's
`defaults` list of domains, so the agent can't send code or secrets anywhere
else. Checks after the agent run outside the firewall, as normal workflow
steps.

**Today:** set in every workflow `fleets gh-aw` writes.

## Untrusted input

PR text, issues, error payloads and dependency changelogs are written by
others. They should be screened before an agent reads them, and they must
never change which steps run.

**Today:** planned. The plan is a screening step blueprints can put before an
agent step, so code decides whether the agent sees the text at all.

## Merging follows the blast radius

fleets can merge its own PRs when the change is small and safe enough, and
leaves the rest for people. How far that goes is configurable, and code, not
the agent, measures each PR:

- **Size:** files and lines changed.
- **What it touches:** some paths never auto-merge, such as migrations, auth
  and CI config.
- **Kind of change:** what the blueprint declares (for example "removals only"
  or "patch version bump"), proven by its `run:` checks.
- **Checks:** the repo's own CI must pass.

Three settings set the limit, and the lowest wins:

```yaml
# policy.yml: the org-wide ceiling
auto_merge: { max: low }   # off | low | medium

# fleets.yml repos: each repo is opted in here, up to the ceiling
repos:
  web: { auto_merge: low }

# blueprint: what the change claims; code verifies it
risk: low
```

Auto-merge is off by default, and each repo has to be opted in, in the config
repo. A job also needs a
good merge record in live mode before it can merge on its own. Every
auto-merge is listed in the job's overview, and a revert counts as a "no" in
memory and in the merge rate. Auto-pause still stops a job whose PRs keep
getting closed or reverted.

**Today:** planned. Auto-pause works; merging doesn't exist yet.
