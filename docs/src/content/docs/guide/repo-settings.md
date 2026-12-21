---
title: Repo overrides
---

The config repo alone decides what runs where. Target repos hold no fleets
config: fleet rules decide membership, and per-repo changes go under `repos:`
in `fleets.yml`, keyed by the repo name as fleets match it.

```yaml
repos:
  web:
    pause: true
  mobile:
    jobs:
      weekly-cleanup:
        enabled: false
```

| Field                 | Effect                                             |
| --------------------- | -------------------------------------------------- |
| `pause`               | `true` skips the repo for every job                |
| `jobs.<name>.enabled` | `false` skips this one job in this repo            |
| `auto_merge` (planned) | Let fleets merge PRs up to this risk (`off`, `low`, `medium`), within policy. Off by default |

To keep a repo out of a fleet altogether, list it under that fleet's
`exclude` instead.

`fleets validate` rejects an override for a job that doesn't exist, and
`fleets status` lists every override, so anyone can see what is paused or
off. A team that wants a change opens a PR on the config repo.
