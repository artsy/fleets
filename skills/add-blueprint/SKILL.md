---
name: add-blueprint
description: Write a new blueprint (run, agent and publish steps) in a fleets config repo. Use when asked to automate a change, cleanup, migration or report across repos.
---

# Add a blueprint

1. Write down the change in one sentence and how you would prove it is right.
   If you can't say how to prove it, make it a report (`publish: report`).
2. Create `blueprints/<name>/blueprint.yml`. The name is lowercase with dashes.
   Longer `run:` steps go in scripts next to it, called as
   `"$FLEETS_BLUEPRINT_DIR/<script>"` (the built-in `dead-code` does this).
3. Write the steps in this order:
   1. `run:` that **finds** the work deterministically (a script, grep,
      knip, a schema diff). Save its output with `as:`.
   2. `agent:` that **makes** the change, with an `instruction` (or a
      `skill`), the `input` from step 1, and `max_files` to keep PRs small.
      Say what the agent must not change.
   3. `run:` that **checks** the result: type-check, lint, related tests.
      Add `retry_agent: 1` or `2` if a failure is worth one more try.
   4. `publish:` with the kind of result (`pr`, `report` or `issue`).

   ```yaml
   blueprint: remove-stale-flags
   description: Remove feature flags that are fully rolled out.
   steps:
     - run: node scripts/stale-flags.js --json
       as: flags
     - agent:
         instruction: >
           Remove each flag and keep the code path it was rolled out to.
           Change nothing else.
         input: flags
         max_files: 10
     - run: yarn type-check && yarn lint && yarn jest --findRelatedTests $(git diff --name-only HEAD)
       retry_agent: 2
     - publish: pr
   ```

4. Don't name a model or an agent tool in the blueprint; that belongs to the
   job or policy, so the blueprint works with any.
5. Try it on a local checkout: `npx @artsy/fleets run <job> --repo <dir>`. It
   shows the diff and publishes nothing.
6. Run `npx @artsy/fleets validate`. It refuses an agent step first, a
   missing check before publish, or retries above policy.
7. Add a job for it in dry run (see `skills/add-job`); don't enable it live.
