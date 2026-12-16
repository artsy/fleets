---
name: add-fleet
description: Add a fleet (a named group of repos) to fleets.yml in a fleets config repo. Use when asked to group repos, target a set of repos, or create a fleet.
---

# Add a fleet

1. Read `fleets.yml` and pick a name: lowercase letters, digits and dashes.
   Don't reuse an existing name.
2. Choose rules, preferring the ones that don't need upkeep:
   - `match.topics`: repos with a GitHub topic (best: teams add the topic)
   - `match.languages`: primary language, e.g. `TypeScript`
   - `match.all: true`: every repo the app is installed on
   - `match.names`: explicit `owner/repo` names; avoid if the config repo is
     public and the repos are private
   - `exclude`: repos to leave out even if a rule matches
3. Add it:

   ```yaml
   fleets:
     mobile:
       match:
         topics: [mobile]
       exclude: [my-org/legacy-app]
   ```

4. Run `npx @artsy/fleets validate`.
5. If you have a repo list, preview with
   `npx @artsy/fleets plan <a job using this fleet> --repos repos.json`.
6. In the PR, list the rules and, if known, which repos they match.

To pause a repo or turn a job off for it, see `skills/repo-overrides`.
