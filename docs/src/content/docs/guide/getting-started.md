---
title: Getting started
description: Set up fleets in a private config repo, by hand or with a coding agent.
---

fleets runs from a **private** config repo, so run logs and state stay private.
Your organisation's GitHub App, installed on the repos you want, is what opens
PRs.

:::caution[Early]
The config format, validation, planning and local dry runs work today. Running
jobs across a fleet and opening PRs doesn't yet: `fleets gh-aw` writes dry-run minion workflows for
[GitHub Agentic Workflows](https://github.github.com/gh-aw/), but nothing
dispatches them yet.
:::

:::note[Not on npm yet]
fleets isn't on npm yet, so `npx @artsy/fleets` doesn't work. Run it from a
clone:

```sh
git clone https://github.com/artsy/fleets
cd fleets && yarn install && yarn build
```

Then, in your config repo, write `node <path to the clone>/dist/cli/index.js`
wherever these docs say `npx @artsy/fleets`.
:::

## Setting up with an agent

If you use a coding agent (Claude Code, Codex, Cursor, OpenCode or similar),
paste this into it from an empty private repo:

```text
Set up @artsy/fleets in this repository. Follow
https://github.com/artsy/fleets/blob/main/docs/src/content/docs/guide/getting-started.md

0. fleets isn't on npm yet: clone https://github.com/artsy/fleets next to
   this repo, run `yarn install && yarn build` there, and use
   `node ../fleets/dist/cli/index.js` instead of `npx @artsy/fleets` below.
1. Run `npx @artsy/fleets init` here. If a fleets.yml already exists, stop
   and tell me.
2. Run `npx @artsy/fleets validate` and fix anything it reports.
3. Keep every job in dry run (`dry_run: true`). Do not change policy.yml.
4. Tell me which GitHub topic marks the pilot fleet (fleets-pilot by default)
   and that I need to add it to two or three repos, and to install our
   GitHub App on them with read-only permissions.
5. Open a PR with the result. Do not merge it, and do not create any
   tokens, secrets or GitHub Apps yourself.
```

The agent does the file work; creating the GitHub App, granting permissions and
adding secrets stay with a person.

## 1. Create the config

In an empty private repo:

```sh
npx @artsy/fleets init
```

This writes:

```
fleets.yml              # groups of repos
policy.yml              # org-wide limits
jobs/
  weekly-cleanup.yml    # dead-code PRs, dry run first
```

## 2. Check it

```sh
npx @artsy/fleets validate
```

```
✓ 3 fleets, 1 blueprint, 1 job
```

## 3. Preview a job

List the repos your app is installed on as JSON, then:

```sh
npx @artsy/fleets plan weekly-cleanup --repos repos.json
```

```
Job weekly-cleanup: blueprint fleets/dead-code on fleet pilot (2 repos)
  run   my-org/web (dry-run)
  skip  my-org/admin: repo paused
```

Nothing runs; it shows what would. To see the change a job would make, try it
on a checkout you have locally:

```sh
npx @artsy/fleets run weekly-cleanup --repo ../web --setup "yarn install --immutable"
```

## 4. Pick your pilot repos

The starter `pilot` fleet matches repos with the GitHub topic `fleets-pilot`.
Add that topic to two or three repos to start.

## 5. Install the app read-only

Install your GitHub App on the pilot repos with read permissions only. Grant
write access when a job leaves dry run.

## Next

- [Concepts](/fleets/guide/concepts/) explains fleets, blueprints, minions, jobs and policy.
- [Writing a blueprint](/fleets/guide/blueprints/) shows how to add your own.
