---
name: add-built-in-blueprint
description: Add a blueprint that ships inside the @artsy/fleets package (referenced as fleets/<name>). Use when contributing a reusable blueprint to this repo rather than to one org's config.
---

# Add a built-in blueprint

Built-ins must work for any organisation, any language setup and any agent.

1. Create `blueprints/<name>/blueprint.yml` following `skills/add-blueprint`.
   Every command must exist. Put anything longer than one command in a script
   next to `blueprint.yml` and call it as `"$FLEETS_BLUEPRINT_DIR/<script>"`,
   as `dead-code` does. Scripts find each repo's own tools (type-check,
   linter, tests) instead of assuming them.
2. Add `blueprints/<name>/README.md`: what it does, a step table (step,
   kind, what it does), what the runner must provide, and the permissions
   it needs. Test the scripts in `test/`, as `dead-code.test.ts` does.
3. Add a row to `docs/src/content/docs/reference/blueprints.md`.
4. Update the count in `test/cli.test.ts` (`✓ N fleets, N blueprints, N jobs`)
   if the starter config's validate output changes.
5. Run `yarn test`, `yarn lint`, `yarn docs:build`, and
   `yarn fleets validate --config templates/config`.
6. Label the PR `Version: Minor`: users get a new blueprint.
