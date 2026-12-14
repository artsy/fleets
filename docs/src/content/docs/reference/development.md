---
title: Development
description: Work on @artsy/fleets itself.
---

You need Node 22 and yarn 4 (committed in the repo).

```sh
yarn install
yarn type-check
yarn lint
yarn test
yarn build
yarn docs:dev
yarn fleets validate --config templates/config
```

CI runs type-check, lint, tests, build and the docs build on every PR.

## Pull requests

- Keep PRs small, one concern each. New logic needs a test in `test/`.
- Add a label: `Version: Patch`, `Version: Minor` or `Version: Major` to
  release, or `Docs` / `Version: Trivial` to skip a release. The package is on
  0.x, so a breaking change is a minor bump.
- Merging a labelled PR to `main` releases it with
  [auto](https://intuit.github.io/auto/), and the README's version badge
  updates in the same commit.

Agents working in this repo should follow [`AGENTS.md`](https://github.com/artsy/fleets/blob/main/AGENTS.md).
