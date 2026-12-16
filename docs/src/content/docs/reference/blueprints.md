---
title: Built-in blueprints
---

Built-in blueprints ship with the package. Reference them as `fleets/<name>`.

| Blueprint            | Output | Ready   | What it does                                                                               |
| -------------------- | ------ | ------- | ------------------------------------------------------------------------------------------ |
| `fleets/dead-code`   | pr     | Yes     | Removes unused exports and files in TypeScript repos, with knip; no agent                  |
| `fleets/repo-health` | report | Planned | Weekly read-only note: top Sentry issues, CI duration, outdated dependencies, stale PRs     |

## dead-code

Scripts only: [knip](https://knip.dev) finds and removes the code, and the
repo's own type-check, linter and tests decide what stays removed. The starter
config's `weekly-cleanup` job uses it.

1. **Find** (run): unused exports, types and files, as knip sees them.
2. **Remove** (run): `knip --fix`, kept small and safe:
   - at most `MAX_FILES` files (default 10), dropped exports first;
   - only TypeScript source files are deleted, never files in `scripts`,
     `bin`, `tools`, `config`, `templates`, `vendor`, `public` or dot folders,
     config files or files at the root;
   - generated files (`__generated__/`, `*.graphql.ts`) are never touched.
3. **Guard** (run): the change only deletes code, or drops an `export`.
4. **Type-check** (run): puts back any file the code still needs, then checks
   again, up to 5 rounds.
5. **Lint** (run): Biome or ESLint on each changed file; puts back a file the
   change makes fail, such as a function left unused once its export is gone.
6. **Related tests** (run): `jest --findRelatedTests` on what's left.
7. **Guard again** (run): on the final tree, since the repo's own scripts ran
   in between.
8. **Publish** (pr).

fleets has no runner for it yet: run the steps by hand or from your own
workflow, in a clean checkout, with `$FLEETS_BLUEPRINT_DIR` set.

Needs Node 20.19+ or 22.12+ (for knip) and the repo's dependencies installed.
Settings and details: [`blueprints/dead-code/README.md`](https://github.com/artsy/fleets/tree/main/blueprints/dead-code).

## repo-health

Planned: it relies on `fleets-collect` and `fleets-check`, which aren't built
yet, so a minion can't run it.

1. **Collect** (run): Sentry, CI, dependency and PR facts.
2. **Write** (agent): a note of at most five lines, from the facts only.
3. **Check** (run): every number in the note appears in the facts.
4. **Publish** (report).
