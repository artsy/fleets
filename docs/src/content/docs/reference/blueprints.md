---
title: Built-in blueprints
---

Built-in blueprints ship with the package. Reference them as `fleets/<name>`.

| Blueprint            | Output | What it does                                                                                  |
| -------------------- | ------ | --------------------------------------------------------------------------------------------- |
| `fleets/repo-health` | report | Weekly read-only note: top Sentry issues, CI duration, outdated dependencies, stale PRs       |
| `fleets/dead-code`   | pr     | Removes unused exports and files found by knip, after checking for dynamic uses; only deletes |

## repo-health

The safest first job. It needs read permissions only and opens no PRs.

1. **Collect** (run): Sentry, CI, dependency and PR facts.
2. **Write** (agent): a note of at most five lines, from the facts only.
3. **Check** (run): every number in the note appears in the facts.
4. **Publish** (report).

## dead-code

1. **Find** (run): `knip --reporter json`.
2. **Filter** (run): drop candidates people already rejected.
3. **Remove** (agent): at most 10 files, deleting only, after searching for
   dynamic uses.
4. **Guard** (run): the diff only removes code.
5. **Verify** (run): the repo's type-check, lint and tests, with up to 2 agent
   retries.
6. **Publish** (pr).

:::note[Planned commands]
`fleets-collect`, `fleets-check` and `fleets-filter` are not built yet. Until
they are, the gh-aw minion performs those steps with the tools it has.
:::
