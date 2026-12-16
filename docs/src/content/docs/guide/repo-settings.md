---
title: Repo overrides
---

The config repo alone decides what runs where. Target repos hold no fleets
config: fleet rules decide membership, and per-repo changes go under `repos:`
in `fleets.yml`, keyed by the repo name as fleets match it.

```yaml
repos:
  web:
    pause: false
    jobs:
      weekly-cleanup:
        enabled: true
        ignore: ["src/__generated__/**"]
  mobile:
    jobs:
      weekly-cleanup:
        ignore: ["ios/**", "android/**"]
```

| Field                 | Effect                                             |
| --------------------- | -------------------------------------------------- |
| `pause`               | `true` skips the repo for every job                |
| `jobs.<name>.enabled` | `false` skips this one job in this repo            |
| `jobs.<name>.ignore`  | Paths the job's blueprint leaves alone here        |
| `reviewers`           | Who reviews fleets PRs here, over the job's. See [Reviewers](/fleets/guide/jobs-and-policy/#reviewers) |
| `auto_merge` (planned) | Let fleets merge PRs up to this risk (`off`, `low`, `medium`), within policy. Off by default |

To keep a repo out of a fleet altogether, list it under that fleet's
`exclude` instead.

`fleets validate` rejects an override for a job that doesn't exist, and
`fleets status` lists every override, so anyone can see what is paused or
tuned. A team that wants a change opens a PR on the config repo.
