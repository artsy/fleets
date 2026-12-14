# repo-health

A weekly, read-only health note per repo. The safest first job: it needs read
permissions only and opens no PRs.

| Step           | Kind   | What it does                                             |
| -------------- | ------ | -------------------------------------------------------- |
| Collect facts  | run    | Top Sentry issues, CI duration, outdated deps, stale PRs |
| Write the note | agent  | Five lines from the facts, nothing invented              |
| Check the note | run    | Every number in the note appears in the facts            |
| Publish        | report | Posted to the job's report channel                       |

The collectors (`fleets-collect`) and checks (`fleets-check`) are planned
commands; until they exist, the gh-aw minion template performs these steps
with the GitHub and Sentry tools available to it.
