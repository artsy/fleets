---
title: Writing a blueprint
---

A blueprint is a list of steps. Code finds the work and checks the result; a
script or an agent makes the change in between; the last step is the only one
that writes. Agents are optional: if a script or codemod can make the change,
the blueprint needs no agent and no model at all.

## Step kinds

| Kind       | What it does                                              | Model involved |
| ---------- | --------------------------------------------------------- | -------------- |
| `run:`     | Runs a command exactly as written                         | No             |
| `agent:`   | An AI agent does work, from a `skill` or an `instruction` | Yes            |
| `publish:` | Writes the result: `pr`, `report` or `issue`              | No             |

## Example

```yaml
# blueprints/graphql-deprecations/blueprint.yml
blueprint: graphql-deprecations
description: Migrate queries off deprecated GraphQL fields.
steps:
  - run: node scripts/find-deprecated-fields.js --json
    as: locations
  - agent:
      instruction: >
        Rewrite each location to use the replacement field named in the
        deprecation reason. Change nothing else.
      input: locations
      max_files: 10
  - run: yarn relay && yarn type-check && yarn jest --findRelatedTests $(git diff --name-only HEAD)
    retry_agent: 2
  - publish: pr
```

A blueprint with no agent, where a codemod makes the change:

```yaml
# blueprints/react-act-import/blueprint.yml
blueprint: react-act-import
description: Import act from react instead of react-dom/test-utils.
steps:
  - run: git grep -l "react-dom/test-utils" -- "*.tsx" "*.ts"
    as: files
  - run: npx jscodeshift -t codemods/act-import.ts $(cat .fleets/files)
  - run: yarn type-check && yarn jest --findRelatedTests $(git diff --name-only HEAD)
  - publish: pr
```

`as: files` saves what a step prints to `.fleets/files` in the checkout, where
later steps can read it. `.fleets/` never ends up in the change.

A step that finds there is nothing to do after all writes why to
`.fleets/skip.md` and exits 0. The run ends there as `no_change`.

## The rules

`fleets validate` refuses a blueprint that breaks any of these:

1. Exactly one `publish:` step, and it is last. Up to 0.12, blueprints also had
   an `output:` line saying the same; it is refused now, so delete it.
2. An `agent:` step never comes first: a `run:` step finds the work.
3. The step before `publish:` is a `run:` step that checks the result.
4. `retry_agent` only follows an agent step, and never exceeds the policy's
   `max_retry_rounds`.
5. `fix:` in a blueprint without an agent comes with `recheck: true` on the
   step before `publish: pr`, and on any other step that must run again. Never on step 1,
   which finds the work.

## When CI fails

The target repo's CI can fail on a change that passed every check here
([Green CI only](/fleets/guide/jobs-and-policy/#green-ci-only)). In a blueprint
with an agent step, the failure goes back to that agent. A blueprint with no
agent can ask for one just for this, with `fix:`:

```yaml
blueprint: unused-packages
fix:
  instruction: >
    Put back the packages the failed checks still need, in package.json only.
steps:
  - run: node scripts/find-unused.js
    as: packages
  - run: node scripts/remove.js
  - run: yarn install && yarn type-check
    recheck: true
  - publish: pr
```

The agent's fix is a new change, so code checks it again: every step marked
`recheck: true` runs once more. Mark the steps that check the change, or
rebuild what follows from it, never the ones that find work or make the change.
A job with no agent configured never asks for a fix. `limits.max_files` counts
the whole change, the fix included.

## Tips

- **Make the finder precise.** The tighter the first `run:` step, the smaller
  and more reviewable the agent's change.
- **Cap the work.** Use `max_files` so one PR stays easy to review.
- **Check what matters.** The last `run:` step is what makes a PR trustworthy:
  type-check, lint and the tests related to the change at minimum.
- **Reports first.** A blueprint that ends with `publish: report` needs no write access and
  is the safest way to try a new idea.

## Where blueprints live

- Your own: `blueprints/<name>/blueprint.yml` (or `blueprints/<name>.yml`),
  referenced by name.
- Built-in: shipped with the package, referenced as `fleets/<name>`. See
  [Built-in blueprints](/fleets/reference/blueprints/).

## Scripts next to a blueprint

A blueprint in a folder can keep its scripts beside `blueprint.yml`. A
`run:` step runs in the target repo's checkout, with `$FLEETS_BLUEPRINT_DIR`
set to the blueprint's folder, so it calls them like this:

```yaml
# blueprints/dead-code/blueprint.yml
steps:
  - run: "$FLEETS_BLUEPRINT_DIR/find.sh"
    as: candidates
  - run: "$FLEETS_BLUEPRINT_DIR/remove.sh"
```

The built-in [`dead-code`](/fleets/reference/blueprints/#dead-code) works
this way: each step is a short script you can read and test on its own.

## Try it

[`fleets run`](/fleets/reference/cli/#fleets-run-job---repo-dir---config-dir)
runs a job's blueprint on a local checkout and shows the diff. fleets itself
never publishes anything there.

```sh
npx @artsy/fleets run <job> --repo ../web --setup "yarn install --immutable"
```
