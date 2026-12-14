# fleets

Roll out the same change across many repos, in days instead of weeks.

You define a change once as a **blueprint**, aim it at a **fleet** of repos
with a **job**, and **minions** carry it out in each repo: they find the work
with code, make the change with an AI agent, check the result with code, and
only then open a PR or post a report.

> Status: early. The config format, validation and planning work; running
> minions uses [GitHub Agentic Workflows](https://github.github.io/gh-aw/)
> templates that are still drafts.

## Concepts

| Term      | Meaning                                                                                    |
| --------- | ------------------------------------------------------------------------------------------ |
| Fleet     | A named group of repos, chosen by rules (topics, language) or by the repo opting in        |
| Blueprint | A reusable recipe of `run:` steps (code) and `agent:` steps (AI), ending in one `publish:` |
| Minion    | A worker that runs a blueprint, or a one-off instruction, on one repo                      |
| Job       | A blueprint aimed at a fleet, with a trigger and limits                                    |
| Policy    | Org-wide limits every job inherits                                                         |

See the [docs](docs/guide/concepts.md) for the rules behind each. Run `yarn docs:dev` to browse them locally.

## The one rule

**Code decides, AI does.** In every blueprint a `run:` step finds the work, an
`agent:` step makes the change, a `run:` step checks it, and only the final
`publish:` writes anything. `fleets validate` refuses blueprints that break
this.

## Install

Use a **private** config repo, so run logs stay private.

```sh
npx @artsy/fleets init          # fleets.yml, policy.yml, jobs/, gh-aw workflows
npx @artsy/fleets validate
npx @artsy/fleets plan repo-health --repos repos.json
gh aw compile                   # compile the gh-aw workflows
```

Then install your GitHub App on the repos you want, with read-only
permissions to start. Grant write access only when a job leaves dry run.

## Repo layout

```
src/
  config/       schemas and loader for fleets.yml, policy.yml, jobs/, blueprints/
  blueprints/   the run / agent / publish rules
  fleets/       resolve a fleet's rules to repos
  policy/       decide which repos run, in which mode
  cli/          fleets init | validate | plan
blueprints/     built-in blueprints, referenced as fleets/<name>
templates/      starter config and gh-aw workflows copied by `fleets init`
```

## Versioning

`@artsy/fleets` stays on 0.x until the config format is stable: a minor bump
may break things, a patch never does. Releases use
[auto](https://intuit.github.io/auto/) with Artsy's shared labels: put
`Version: Patch`, `Version: Minor` or `Version: Major` on a PR, and merging it
to `main` tags the release and updates the changelog. The package is not
published to npm while `package.json` has `"private": true`.

## Development

```sh
yarn install
yarn test
yarn type-check
yarn lint
yarn fleets validate --config templates/config
```
