---
title: Repo settings
---

Any target repo can add a `.duchamp.yml` at its root. It is optional: without
it, the repo follows the fleets and jobs it matches.

```yaml
pause: false
fleets: [frontend]
jobs:
  weekly-cleanup:
    enabled: true
    ignore: ["ios/**", "android/**", "src/__generated__/**"]
```

| Field                 | Effect                                             |
| --------------------- | -------------------------------------------------- |
| `pause`               | `true` skips the repo for every job                |
| `fleets`              | Joins these fleets, whatever the fleet's rules say |
| `jobs.<name>.enabled` | `false` skips this one job                         |
| `jobs.<name>.ignore`  | Paths the job's blueprint leaves alone             |
| `auto_merge` (planned) | Let fleets merge PRs up to this risk (`off`, `low`, `medium`), within policy. Off by default |

Teams own this file, so they can opt in, pause or tune jobs without asking
whoever runs the fleet config.
