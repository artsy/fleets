---
title: Using fleets with agents
---

fleets is built to be driven by coding agents as much as by people, with any
agent tool and any model.

## AGENTS.md

The repo's `AGENTS.md` tells an agent what fleets is, the one rule it must
never weaken (code first), how to work in the repo, and what it
must never do: create secrets, turn off dry run, or loosen policy without a
person asking. `CLAUDE.md` simply includes it, for tools that read that file.

## Skills

Each common task has a skill: a short `SKILL.md` with the steps, an example
and how to check the result. They ship with the package under `skills/`.

| Task | Skill |
| --- | --- |
| Set up fleets in a new config repo | `set-up-fleets` |
| Add a group of repos | `add-fleet` |
| Add a blueprint | `add-blueprint` |
| Run a blueprint on a fleet | `add-job` |
| Add a built-in blueprint to the package | `add-built-in-blueprint` |
| Change org-wide limits | `change-policy` |
| Opt a target repo in, pause it or tune a job | `opt-in-repo` |

Every skill ends with `fleets validate` passing, so an agent can check its own
work.

## Where agents find them

- **Any agent:** `AGENTS.md` lists the skills and their paths.
- **Claude Code, in this repo:** `.claude/skills` links to `skills/`, so they
  load as skills.
- **Claude Code, in your config repo:** this repo is also a plugin
  marketplace, so a config repo can install the skills without copying them,
  and gets every update. Add this to the config repo's `.claude/settings.json`:

  ```json
  {
    "extraKnownMarketplaces": {
      "artsy-fleets": { "source": { "source": "github", "repo": "artsy/fleets" } }
    },
    "enabledPlugins": { "fleets@artsy-fleets": true }
  }
  ```

  Claude Code offers to install the plugin when someone opens the repo. Or
  install it yourself: `/plugin install fleets --marketplace artsy/fleets`.
  The skills are then named `fleets:add-job` and so on.
- **Other tools:** point the tool at `skills/` or copy the folders into its
  skills location; the format is plain Markdown with a short front matter.

## Setting up with an agent

See the prompt in [Getting started](/fleets/guide/getting-started/#setting-up-with-an-agent).
