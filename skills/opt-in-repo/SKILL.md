---
name: opt-in-repo
description: Add or edit .duchamp.yml in a target repo to join a fleet, pause all jobs, turn one job off, or ignore paths. Use when working in a repo that fleets runs on.
---

# Opt a repo in, pause it or tune a job

Work in the **target** repo, not the config repo.

1. Create or edit `.duchamp.yml` at the repo root:

   ```yaml
   pause: false
   fleets: [frontend]
   jobs:
     weekly-cleanup:
       enabled: true
       ignore: ["ios/**", "android/**", "src/__generated__/**"]
   ```

   | Field | Effect |
   | --- | --- |
   | `pause` | `true` skips the repo for every job |
   | `fleets` | Joins these fleets, whatever their rules say |
   | `jobs.<name>.enabled` | `false` skips that one job |
   | `jobs.<name>.ignore` | Paths that job leaves alone |

2. Add generated code, vendored code and native folders to `ignore` for jobs
   that change code.
3. Open a PR in the target repo explaining what changes for it.
