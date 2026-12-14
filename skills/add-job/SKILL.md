---
name: add-job
description: Add a job that runs a blueprint on a fleet with a schedule or trigger, in a fleets config repo. Use when asked to schedule, run or roll out a blueprint.
---

# Add a job

1. Check the blueprint exists (`blueprints/<name>` or a built-in
   `fleets/<name>`) and the fleet exists in `fleets.yml`.
2. Create `jobs/<job-name>.yml`:

   ```yaml
   job: weekly-flag-cleanup
   blueprint: remove-stale-flags
   fleet: frontend
   trigger:
     schedule: "weekly on tuesday"
   limits:
     open_prs_per_repo: 1
     max_files: 10
   dry_run: true
   ```

   - `trigger`: `schedule: <when>`, `event: pull_request`, or `manual: true`.
   - `limits` may only tighten policy, never loosen it.
   - Always start with `dry_run: true`.
   - Only add an `agent:` block (harness, model) if this job should use a
     different agent tool or model than `policy.yml`.
3. Run `npx @artsy/fleets validate`.
4. Preview: `npx @artsy/fleets plan <job> --repos repos.json`.
5. In the PR, include the plan output and say the job is in dry run.

Turning `dry_run` off is a separate PR, made only when a person asks, after
the dry-run reports have been checked.
