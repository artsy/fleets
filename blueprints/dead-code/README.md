# dead-code

Removes unused exports, types and files from a TypeScript repo. No agent:
[knip](https://knip.dev) finds and removes the code, and the repo's own
type-check, linter and tests decide what stays removed.

| Step | Kind | What it does |
| --- | --- | --- |
| `find.sh` | run | Lists unused exports, types and files (`as: candidates`), and leaves the checkout clean |
| `remove.sh` | run | `knip --fix`, then keeps the change small and safe (below) |
| `check-removals-only.sh` | run | Fails unless the change only deletes code |
| `verify-and-restore.sh` | run | Type-check; puts back files the code still needs, up to 5 rounds |
| `lint-and-restore.sh` | run | Biome or ESLint on each changed file; puts back files the change makes fail |
| `related-tests.sh` | run | `jest --findRelatedTests` on what's left |
| `check-removals-only.sh` | run | The guard again, on the final tree |
| `publish: pr` | publish | One PR |

`remove.sh` keeps the change safe:

- **At most `MAX_FILES` files** (default 10): dropped exports first, then
  deleted files.
- **Only TypeScript source files are deleted** (`.ts`, `.tsx`, not `.d.ts`),
  outside dot folders and `scripts`, `bin`, `tools`, `config`, `templates`,
  `vendor` and `public`, and never config files or files at the root. knip
  can't see files other tools load.
- **Generated files are never touched** (`__generated__/`, `*.generated.*`,
  `*.graphql.ts`, Storybook's requires file).
- **A file knip rewrote into anything but a removal is put back.**

If the PR's own CI fails, an agent may put back the code the failed checks need
([`fix:`](https://artsy.github.io/fleets/guide/blueprints/#when-ci-fails)).
Then every step from `check-removals-only.sh` on runs again, so the PR still
only removes code. With no agent configured, `ci.on_red` in the policy decides.

## What the runner provides

- Each `run:` step runs in a clean checkout of the target repo, with
  `$FLEETS_BLUEPRINT_DIR` set to this folder. `remove.sh` refuses a checkout
  with changes: it deletes untracked files and checks files out from HEAD.
- Dependencies installed, ideally with install scripts off.
- Node 20.19+ or 22.12+, which knip needs. `run-knip.sh` fails clearly on an
  older Node, instead of letting knip's crash look like a finding.

## Settings

| Variable | Default | What |
| --- | --- | --- |
| `MAX_FILES` | 10 | Most files one PR changes; a runner sets it from the job's `limits.max_files` |
| `KNIP` | `knip@6.56.2` | The knip package to run |
| `ROUNDS` | 5 | Type-check rounds before giving up |

## What each step writes

In `.fleets/` in the checkout, which is never part of the change:

- `restored`: files put back, one per line.
- `skip.md`: why there is nothing to remove, when that is so. The run ends there.
- `checks`: which checks ran (`lint:Biome`, `tests:<count>`), for the PR body.

## Permissions

Read to find and check. Write only in `publish:`, to open the PR.
