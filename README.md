<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/src/assets/logo-dark.svg">
    <img src="docs/src/assets/logo.svg" alt="fleets" width="440">
  </picture>
</p>

<p align="center">
  <strong>Make org-wide changes cheaper.</strong><br>
  Roll out any change across many repos, with scripts or agents.
</p>

<p align="center">
  <!-- CircleCI badge: add back when the repo is public (private projects need a status token):
  <a href="https://app.circleci.com/pipelines/github/artsy/fleets"><img src="https://circleci.com/gh/artsy/fleets.svg?style=shield" alt="CircleCI"></a>
  -->
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-v0.8.0-081A40" alt="Version"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-FFBC00" alt="MIT license"></a>
</p>

You define a change once as a **blueprint**, aim it at a **fleet** of repos
with a **job**, and **minions** carry it out in each repo: they find the work
with code, make the change with an AI agent, check the result with code, and
only then open a PR or post a report. Any agent tool, any model.

## Meta

- **State:** development
- **Website:** [artsy.github.io/fleets](https://artsy.github.io/fleets/)
- **Point people:** [@MounirDhahri](https://github.com/MounirDhahri)

## Concepts

| Term      | Meaning                                                                                    |
| --------- | ------------------------------------------------------------------------------------------ |
| Fleet     | A named group of repos, chosen by rules (topics, language) or by the repo opting in        |
| Blueprint | A reusable recipe of `run:` steps (code) and `agent:` steps (AI), ending in one `publish:` |
| Minion    | A worker that runs a blueprint, or a one-off instruction, on one repo                      |
| Job       | A blueprint aimed at a fleet, with a trigger and limits                                    |
| Policy    | Org-wide limits every job inherits, including the default agent and model                  |

**The one rule: code first.** In every blueprint a `run:` step finds the work,
a script or an agent makes the change, a `run:` step checks it, and only the
final `publish:` writes anything. Agents are optional: use them only when a
change needs judgment. `fleets validate` refuses blueprints that break this.

fleets is not an agent. Think Renovate or Dependabot, but for any change.

## Getting started

Use a **private** config repo, so run logs stay private.

```sh
npx @artsy/fleets init          # fleets.yml, policy.yml, jobs/
npx @artsy/fleets validate
npx @artsy/fleets plan repo-health --repos repos.json
npx @artsy/fleets gh-aw <job>   # optional: a gh-aw minion workflow
```

Then install your GitHub App on the repos you want, with read-only
permissions to start. Grant write access only when a job leaves dry run.

**Skills for coding agents:** in Claude Code, install them in your config repo
with `/plugin install fleets --marketplace artsy/fleets` (see
[Using with agents](docs/src/content/docs/guide/agents.md)).

**With a coding agent:** paste the prompt from
[Getting started → Setting up with an agent](docs/src/content/docs/guide/getting-started.md#setting-up-with-an-agent).

## Development

See [Development](https://artsy.github.io/fleets/reference/development/).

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
