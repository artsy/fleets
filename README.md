<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/src/assets/logo-dark.svg">
    <img src="docs/src/assets/logo.svg" alt="fleets" width="440">
  </picture>
</p>

<p align="center">
  <strong>Make org-wide changes cheaper.</strong><br>
  Hire agents to roll out the same change across many repos.
</p>

<p align="center">
  <!-- CircleCI badge: add back when the repo is public (private projects need a status token):
  <a href="https://app.circleci.com/pipelines/github/artsy/fleets"><img src="https://circleci.com/gh/artsy/fleets.svg?style=shield" alt="CircleCI"></a>
  -->
  <a href="CHANGELOG.md"><img src="https://img.shields.io/endpoint?url=https%3A%2F%2Fartsy.github.io%2Ffleets%2Fversion.json" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FFBC00" alt="MIT license"></a>
</p>

You define a change once as a **blueprint**, aim it at a **fleet** of repos
with a **job**, and **minions** carry it out in each repo: they find the work
with code, make the change with an AI agent, check the result with code, and
only then open a PR or post a report. Any agent tool, any model.

## Meta

- **State:** development (0.x). The config format, validation and planning
  work; running minions uses
  [GitHub Agentic Workflows](https://github.github.io/gh-aw/) templates that
  are still drafts.
- **Docs:** [artsy.github.io/fleets](https://artsy.github.io/fleets/), source in [`docs/`](docs/src/content/docs/guide/getting-started.md) (Astro Starlight; `yarn docs:dev`). Start with the [philosophy](docs/src/content/docs/guide/philosophy.md); see [inspiration](docs/src/content/docs/guide/inspiration.md) for the work fleets learned from.
- **Package:** `@artsy/fleets` (not yet published to npm)
- **CI:** [CircleCI](https://app.circleci.com/pipelines/github/artsy/fleets): type-check, lint,
  tests, build and docs build on every PR
- **Releases:** merging a PR with a `Version:` label to `main` tags a release
  ([auto](https://intuit.github.io/auto/))
- **Branch:** `main`
- **Point people:** AI Enablement (Jira project AIE)
- **For agents:** [`AGENTS.md`](AGENTS.md) and [`skills/`](skills)

## Concepts

| Term      | Meaning                                                                                    |
| --------- | ------------------------------------------------------------------------------------------ |
| Fleet     | A named group of repos, chosen by rules (topics, language) or by the repo opting in        |
| Blueprint | A reusable recipe of `run:` steps (code) and `agent:` steps (AI), ending in one `publish:` |
| Minion    | A worker that runs a blueprint, or a one-off instruction, on one repo                      |
| Job       | A blueprint aimed at a fleet, with a trigger and limits                                    |
| Policy    | Org-wide limits every job inherits, including the default agent and model                  |

**The one rule: code decides, AI does.** In every blueprint a `run:` step
finds the work, an `agent:` step makes the change, a `run:` step checks it, and
only the final `publish:` writes anything. `fleets validate` refuses
blueprints that break this.

## Getting started

Use a **private** config repo, so run logs stay private.

```sh
npx @artsy/fleets init          # fleets.yml, policy.yml, jobs/, gh-aw workflows
npx @artsy/fleets validate
npx @artsy/fleets plan repo-health --repos repos.json
gh aw compile                   # compile the gh-aw workflows
```

Then install your GitHub App on the repos you want, with read-only
permissions to start. Grant write access only when a job leaves dry run.

**With a coding agent:** paste the prompt from
[Getting started → Setting up with an agent](docs/src/content/docs/guide/getting-started.md#setting-up-with-an-agent).

## Development

```sh
yarn install
yarn type-check
yarn lint
yarn test
yarn build
yarn docs:dev
yarn fleets validate --config templates/config
```

```
src/
  config/       schemas and loader for fleets.yml, policy.yml, jobs/, blueprints/
  blueprints/   the run / agent / publish rules
  fleets/       resolve a fleet's rules to repos
  policy/       decide which repos run, in which mode
  agents/       resolve which agent tool and model a job uses
  cli/          fleets init | validate | plan
blueprints/     built-in blueprints, referenced as fleets/<name>
templates/      starter config and gh-aw workflows copied by `fleets init`
skills/         step-by-step guides for agents (and people)
docs/           the Starlight site
```

### Versioning

`@artsy/fleets` stays on 0.x until the config format is stable: a minor bump
may break things, a patch never does. Label every PR `Version: Patch`,
`Version: Minor` or `Version: Major`, or `Docs` / `Version: Trivial` for no
release.

## License

MIT License. See [LICENSE](LICENSE).

## About Artsy

<a href="https://www.artsy.net/">
  <img align="left" src="https://avatars2.githubusercontent.com/u/546231?s=200&v=4"/>
</a>

This project is the work of engineers at [Artsy][footer_website], the world's
leading and largest online art marketplace and platform for discovering art. One
of our core [Engineering Principles][footer_principles] is being [Open Source by
Default][footer_open] which means we strive to share as many details of our work
as possible.

You can learn more about this work from [our blog][footer_blog] and by following
[@ArtsyOpenSource][footer_twitter] or explore our public data by checking out
[our API][footer_api]. If you're interested in a career at Artsy, read through
our [job postings][footer_jobs]!

[footer_website]: https://www.artsy.net/
[footer_principles]: https://github.com/artsy/README/blob/main/culture/engineering-principles.md
[footer_open]: https://github.com/artsy/README/blob/main/culture/engineering-principles.md#open-source-by-default
[footer_blog]: https://artsy.github.io/
[footer_twitter]: https://twitter.com/ArtsyOpenSource
[footer_api]: https://developers.artsy.net/
[footer_jobs]: https://www.artsy.net/jobs
