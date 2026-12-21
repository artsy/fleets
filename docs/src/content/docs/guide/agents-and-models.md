---
title: Agents and models
---

fleets is model-agnostic and agent-agnostic. Blueprints describe the work;
which agent tool runs the `agent:` steps, and with which model, is a setting.

## Where the setting lives

| Place | Role |
| --- | --- |
| `policy.yml` → `agent` | The organisation's default |
| `jobs/<job>.yml` → `agent` | Overrides the default for one job, field by field |
| Blueprints | Never name a tool or model; `fleets validate` rejects it |

```yaml
# policy.yml
policy:
  agent:
    harness: opencode
    model: gpt-5
    base_url_env: LITELLM_BASE_URL
    api_key_env: LITELLM_API_KEY
```

```yaml
# jobs/docs-sync.yml: a different tool for this job
job: docs-sync
blueprint: docs-sync # one of yours, with an agent step
fleet: frontend
trigger: { schedule: "weekly" }
agent:
  harness: claude-code
  model: claude-sonnet-5-5
```

## Fields

| Field | Meaning |
| --- | --- |
| `harness` | The agent tool: for example `claude-code`, `codex`, `opencode`, `gemini-cli`, `copilot`. Required when a job's blueprint has agent steps |
| `model` | The model, as the tool or your gateway names it |
| `base_url_env` | Name of the env var with a gateway URL, such as a LiteLLM proxy |
| `api_key_env` | Name of the env var with the API key |

The env fields hold variable **names**, never values, so config stays safe to
review and share.

## Why it matters

- **Swap without rewriting.** Try a new model on one job by changing two lines;
  every blueprint keeps working.
- **Compare honestly.** Run the same blueprint on two jobs with different
  agents and compare merge rates.
- **One gateway.** Point every tool at a gateway such as LiteLLM for one place
  to manage keys, costs and routing.

## On GitHub Agentic Workflows

[`fleets gh-aw`](/fleets/reference/cli/#fleets-gh-aw-job---out-dir---config-dir)
turns `harness` into a gh-aw engine, and passes `model` along:

| `harness` | gh-aw engine |
| --- | --- |
| `claude-code` | `claude` |
| `codex` | `codex` |
| `copilot` | `copilot` |

Other harnesses, and `base_url_env` or `api_key_env`, aren't supported on
gh-aw yet: `fleets gh-aw` refuses the job, and it runs on plain Actions
instead.

`fleets plan` prints the agent a job will use (nothing for scripts-only
blueprints):

```
Job docs-sync: blueprint docs-sync on fleet frontend (12 repos)
Agent: claude-code, model claude-sonnet-5-5
```
