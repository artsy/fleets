---
title: Security
description: The limits to keep when something can open PRs in every repo.
---

A system that can open PRs in every repo needs firm limits. `fleets validate`
and `fleets gh-aw` enforce some of them. The rest are rules for the workflow
that runs your minions, until [fleets has its own](/fleets/guide/roadmap/).

## The agent never holds write access

Agent steps work in a checkout and produce a diff. Only `publish:` holds the
token that writes, and it never sees the agent's context. A manipulated agent
can at most produce a bad diff, which still has to pass the checks.

`fleets validate` makes `publish:` the last step and, when a blueprint has an
agent step, requires a `run:` check right before it. The workflows `fleets gh-aw` writes are dry run only: they
can't push.

## Repo code never sits next to a secret

Tests, linters and install scripts run code from the target repo, and perhaps
code an agent just wrote. Run them in a job with no secrets, and install
dependencies with their scripts off. Pass the diff on to the job that
publishes, and check it there again.

`fleets run` can do this split for you:
[one stage per CI job](/fleets/reference/cli/#in-ci-one-stage-per-job).

## Every minion gets its own scope

One repo, one job, a fresh environment, thrown away at the end. Minions share
no context, checkout or credentials, so a bad run can't reach other repos. A
focused context also makes better changes.

## Run from a private repo

Run logs show code, errors and findings, so keep the config repo private. If
you publish your config, select repos by topic or language, never by listing
private repo names.

## Least privilege

- Use a GitHub App rather than personal access tokens.
- Start it with read permissions. Add write when a job leaves dry run.
- Mint a token per run, for the one repo it needs.

## Close the agent's network

On gh-aw the agent runs behind a firewall, and `fleets gh-aw` allows only its
`defaults` list of domains. In your own workflow, give the agent file tools
only: no shell and no web access.

## Treat outside text as untrusted

Other people write PR text, issues, error messages and changelogs. An agent
that reads them can be manipulated, so they must never decide which steps run.
fleets doesn't screen them yet.
