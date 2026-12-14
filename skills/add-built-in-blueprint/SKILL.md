---
name: add-built-in-blueprint
description: Add a blueprint that ships inside the @artsy/fleets package (referenced as fleets/<name>). Use when contributing a reusable blueprint to this repo rather than to one org's config.
---

# Add a built-in blueprint

Built-ins must work for any organisation, any language setup and any agent.

1. Create `blueprints/<name>/blueprint.yml` following `skills/add-blueprint`.
   Use placeholders for repo-specific commands, as `dead-code` does:
   `{repo.verify.typecheck}`, `{repo.verify.lint}`, `{repo.verify.test}`.
2. Add `blueprints/<name>/README.md`: what it does, a step table (step,
   kind, what it does), permissions it needs, and any planned commands it
   relies on.
3. Add a row to `docs/src/content/docs/reference/blueprints.md`.
4. Update the count in `test/cli.test.ts` (`✓ N fleets, N blueprints, N jobs`)
   if the starter config's validate output changes.
5. Run `yarn test`, `yarn lint`, `yarn docs:build`, and
   `yarn fleets validate --config templates/config`.
6. Label the PR `Version: Minor`: users get a new blueprint.
