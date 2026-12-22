# fleets [![Version](https://img.shields.io/badge/version-v0.15.0-081A40)](CHANGELOG.md) [![MIT license](https://img.shields.io/badge/license-MIT-FFBC00)](LICENSE)

Roll out any change across many repos, with scripts or agents.

You write a change once as a **blueprint**, aim it at a **fleet** of repos with a **job**, and **minions** carry it out in each repo: code finds the work, a script or an agent makes the change, code checks it, and only then a PR opens. Think Renovate or Dependabot, but for any change.

- **State:** development
- **Docs:** [artsy.github.io/fleets](https://artsy.github.io/fleets/)
- **Point people:** [@MounirDhahri](https://github.com/MounirDhahri)

## Getting started

fleets isn't on npm yet, so run it from a clone:

```sh
git clone https://github.com/artsy/fleets
(cd fleets && yarn install && yarn build)
```

Then, in a **private** config repo next to it:

```sh
node ../fleets/dist/cli/index.js init       # fleets.yml, policy.yml, jobs/
node ../fleets/dist/cli/index.js validate
```

Every new job starts in dry run. Using a coding agent? See [Using with agents](https://artsy.github.io/fleets/guide/agents/).

## Docs

<!-- prettier-ignore-start -->
| Section |  |
|--|--|
| [Getting started](https://artsy.github.io/fleets/guide/getting-started/) | Set up a config repo and run your first job |
| [Concepts](https://artsy.github.io/fleets/guide/concepts/) | Fleets, blueprints, jobs, minions and policy |
| [Blueprints](https://artsy.github.io/fleets/guide/blueprints/) | Write a change as code and agent steps |
| [Jobs and policy](https://artsy.github.io/fleets/guide/jobs-and-policy/) | When jobs run, and the limits every job inherits |
| [How it works](https://artsy.github.io/fleets/guide/how-it-works/) | One run, from schedule to PR |
| [Security](https://artsy.github.io/fleets/guide/security/) | Who can do what, and why |
| [Roadmap](https://artsy.github.io/fleets/guide/roadmap/) | What works today, and what is planned |
| [CLI](https://artsy.github.io/fleets/reference/cli/) | Every `fleets` command |
| [Development](https://artsy.github.io/fleets/reference/development/) | Work on fleets itself |
<!-- prettier-ignore-end -->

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
