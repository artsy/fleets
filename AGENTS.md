# AGENTS.md

Instructions for coding agents working in this repo or using `@artsy/fleets`.
They apply to any agent and any model.

## What this is

`@artsy/fleets` rolls out the same change across many repos. **Fleets** are
groups of repos. **Blueprints** are recipes of `run:` steps (code), `agent:`
steps (AI) and one final `publish:` step. **Minions** run a blueprint on one
repo. **Jobs** aim a blueprint at a fleet. **Policy** sets org-wide limits.
Docs: `docs/src/content/docs/guide/concepts.md`.

## The rule that matters most

Code first. In every blueprint a `run:` step finds the work, a `run:` step
(script or codemod) or an `agent:` step makes the change, a `run:` step checks
it, and only the last step, `publish:`, writes. Agents are optional: prefer a
script when one can make the change. Never weaken this, in config or in
`src/blueprints/validate.ts`.

## Skills

Step-by-step guides for common tasks, in `skills/<name>/SKILL.md`. Read the
matching one before starting:

| Task | Skill |
| --- | --- |
| Set up fleets in a new config repo | `skills/set-up-fleets` |
| Add a group of repos | `skills/add-fleet` |
| Add a blueprint to a config repo | `skills/add-blueprint` |
| Run a blueprint on a fleet | `skills/add-job` |
| Add a built-in blueprint to this package | `skills/add-built-in-blueprint` |
| Change org-wide limits | `skills/change-policy` |
| Opt a target repo in, pause it or tune a job | `skills/opt-in-repo` |

Every task ends with `npx @artsy/fleets validate` (or `yarn fleets validate`
in this repo) passing.

## Working in this repo

- Node 22, yarn 4 (committed under `.yarn/releases`). Run `yarn install`.
- Checks: `yarn type-check`, `yarn lint`, `yarn test`, `yarn build`,
  `yarn docs:build`. CI runs all five.
- Layout: `src/config` (schemas, loader), `src/blueprints` (rules),
  `src/fleets` (resolve fleets), `src/policy` (plan a job), `src/cli`.
  Built-in blueprints in `blueprints/`, starter config in `templates/`, docs
  in `docs/` (Astro Starlight).
- Keep `src/policy` and `src/fleets` pure: inputs in, result out, no network,
  file system or clock access.
- Stay model- and agent-agnostic: blueprints never name a tool or model;
  those live in `policy.agent` and `job.agent` (`src/agents`).
- New logic needs a test in `test/`.
- A change to `src/config/schema.ts` changes what users write: update
  `docs/` and `templates/` in the same PR.

## Pull requests

- Add a version label: `Version: Patch`, `Version: Minor` or
  `Version: Major` for code; `Docs` or `Version: Trivial` for no release.
  The package is on 0.x, so breaking changes are a minor bump.
- Keep PRs small, one concern each.

## Never

- Create tokens, secrets or GitHub Apps, or grant permissions.
- Turn a job's `dry_run` off, or loosen `policy.yml`, unless a person asked
  for exactly that.
- List private repo names in fleet files of a public config repo.
