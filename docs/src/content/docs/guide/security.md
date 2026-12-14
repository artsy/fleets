---
title: Security
---

A system that can open PRs in every repo needs firm limits. These are the ones
fleets is built around.

## The agent never holds write access

Agent steps work in a checkout and produce a diff. Only the `publish:` step,
which never sees the model's context, holds the token that writes. A
manipulated agent can at most produce a bad diff, which the `run:` checks and a
human review still stand in front of.

## Run from a private repo

Run logs show what minions read: code, errors, findings. Keep the config repo,
and with it the runs, private. If you publish your config, select repos by
rules (topics, language), never by listing private repo names.

## Least privilege

- Start the GitHub App with read permissions; add write when a job leaves dry
  run.
- Prefer a GitHub App over personal access tokens.

## Untrusted input

PR text, issues, error payloads and dependency changelogs are written by
others. Screen them before an agent reads them, and never let them change
which steps run.

## Humans own the merge

The bot never approves or merges its own PRs. Repo owners review every change,
and the policy's auto-pause stops a job whose PRs keep getting closed.
