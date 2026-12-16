---
name: repo-overrides
description: Pause a repo, turn one job off for it, or make a job ignore paths there, in the repos section of fleets.yml in a fleets config repo. Use when asked to exclude, pause or tune fleets for one repo.
---

# Pause a repo or tune a job for it

Work in the **config** repo. Target repos hold no fleets config: membership
comes from fleet rules, and per-repo changes live here.

1. To keep a repo out of a fleet altogether, add it to that fleet's `exclude`
   in `fleets.yml` instead.
2. Otherwise add or edit its entry under `repos:` in `fleets.yml`, keyed by the
   repo name as fleets match it:

   ```yaml
   repos:
     force:
       pause: false
       jobs:
         weekly-cleanup:
           enabled: true
           ignore: ["src/__generated__/**"]
     eigen:
       jobs:
         weekly-cleanup:
           ignore: ["ios/**", "android/**"]
   ```

   | Field | Effect |
   | --- | --- |
   | `pause` | `true` skips the repo for every job |
   | `jobs.<name>.enabled` | `false` skips that one job in this repo |
   | `jobs.<name>.ignore` | Paths that job leaves alone in this repo |

3. Add generated code, vendored code and native folders to `ignore` for jobs
   that change code.
4. Run `fleets validate`: it rejects overrides for jobs that don't exist.
5. Open a PR explaining what changes for the repo, and tell its owners.
