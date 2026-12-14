---
name: change-policy
description: Change org-wide limits in policy.yml of a fleets config repo (dry-run days, open PRs, retries, merge-rate auto-pause). Use only when a person asks to change a limit.
---

# Change policy

Policy is the safety net for every job, so only change it when a person asks
for a specific change.

1. Read `policy.yml` and state the current value and the requested one.
2. Settings:

   | Setting | Default | Effect |
   | --- | --- | --- |
   | `dry_run_days` | 14 | New jobs report only for this long |
   | `max_open_prs_per_job_per_repo` | 1 | Repos at this many open PRs are skipped |
   | `max_retry_rounds` | 2 | Cap on `retry_agent` |
   | `min_merge_rate` | 0.5 | Jobs below this pause themselves |
   | `min_prs_before_auto_pause` | 10 | History needed before auto-pause |

3. Make only the requested change.
4. Run `npx @artsy/fleets validate`: tightening a limit can make existing
   jobs invalid (for example `retry_agent` above the new cap). Fix those jobs
   or report them.
5. In the PR, say whether the change tightens or loosens, and which jobs it
   affects. A loosening change needs a reason from the person who asked.
