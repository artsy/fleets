import { resolveAgent, usesAgent } from "../agents/resolve"
import type { Blueprint, Job, Policy } from "../config/schema"
import type { Decision, JobPlan } from "../policy/select"

/**
 * fleets' numbers as a volley payload (https://github.com/artsy/volley), which
 * volley forwards to Datadog as `fleets.<name>`. Pure: the runner posts the
 * payload. Numbers and names only: never code, diffs or agent output.
 */

export type VolleyMetric =
  | { type: "increment"; name: string; tags: string[] }
  | {
      type: "incrementBy" | "histogram" | "gauge"
      name: string
      value: number
      tags: string[]
    }

export interface VolleyPayload {
  serviceName: "fleets"
  metrics: VolleyMetric[]
}

/** How one minion ended. */
export const RUN_OUTCOMES = [
  "published", // opened its PR, issue or report
  "dry_run", // reported its diff instead
  "no_change", // nothing to do
  "skipped_by_agent", // the agent stopped, e.g. needs a decision
  "check_failed", // a run: step after the agent failed
  "error", // anything else
] as const

export type RunOutcome = (typeof RUN_OUTCOMES)[number]

/** What a runner knows after one minion finished. */
export interface MinionResult {
  repo: string
  outcome: RunOutcome
  durationMs: number
  /** Agent cost; leave out for script-only blueprints. */
  costUsd?: number
  turns?: number
  filesChanged?: number
  /** How many times a check handed a failure back to the agent. */
  retries?: number
}

/** Tag values Datadog accepts: lowercase, no spaces or commas. */
const tag = (key: string, value: string) =>
  `${key}:${value.toLowerCase().replace(/[^a-z0-9_./-]+/g, "_")}`

function jobTags(job: Job, bp: Blueprint | undefined, policy: Policy) {
  const agent = bp && usesAgent(bp) ? resolveAgent(job, policy) : {}
  return [
    tag("job", job.job),
    tag("blueprint", job.blueprint),
    tag("fleet", job.fleet),
    tag("harness", agent.harness ?? "none"),
    tag("model", agent.model ?? (agent.harness ? "default" : "none")),
  ]
}

/** A skip reason as a short, stable tag value. */
export function skipReason(d: Decision): string {
  if (d.action !== "skip") return "none"
  if (d.reason === "repo paused") return "repo_paused"
  if (d.reason === "job auto-paused") return "job_auto_paused"
  if (d.reason === "job off for repo") return "job_off"
  if (d.reason.includes("open PR")) return "pr_limit"
  return "other"
}

/** One `fleets.plans` and one `fleets.minions` per repo decision. */
export function planMetrics(
  job: Job,
  bp: Blueprint | undefined,
  policy: Policy,
  plan: JobPlan,
): VolleyPayload {
  const base = jobTags(job, bp, policy)
  const metrics: VolleyMetric[] = [
    {
      type: "increment",
      name: "plans",
      tags: [...base, tag("paused", plan.paused ? "true" : "false")],
    },
  ]
  for (const d of plan.decisions) {
    metrics.push({
      type: "increment",
      name: "minions",
      tags: [
        ...base,
        tag("repo", d.repo),
        tag("action", d.action),
        tag("mode", d.action === "run" ? d.mode : "none"),
        tag("reason", skipReason(d)),
      ],
    })
  }
  return { serviceName: "fleets", metrics }
}

/** Counters for totals, histograms for the spread per minion. */
export function runMetrics(
  job: Job,
  bp: Blueprint | undefined,
  policy: Policy,
  result: MinionResult,
): VolleyPayload {
  const tags = [
    ...jobTags(job, bp, policy),
    tag("repo", result.repo),
    tag("outcome", result.outcome),
  ]
  const metrics: VolleyMetric[] = [
    { type: "increment", name: "runs", tags },
    { type: "histogram", name: "duration_ms", value: result.durationMs, tags },
  ]
  if (result.costUsd !== undefined) {
    // Counters take whole numbers.
    metrics.push(
      {
        type: "incrementBy",
        name: "cost_cents",
        value: Math.round(result.costUsd * 100),
        tags,
      },
      { type: "histogram", name: "cost_usd", value: result.costUsd, tags },
    )
  }
  if (result.turns !== undefined) {
    metrics.push({
      type: "histogram",
      name: "turns",
      value: result.turns,
      tags,
    })
  }
  if (result.filesChanged !== undefined) {
    metrics.push({
      type: "incrementBy",
      name: "files_changed",
      value: result.filesChanged,
      tags,
    })
  }
  if (result.retries !== undefined) {
    metrics.push({
      type: "incrementBy",
      name: "retries",
      value: result.retries,
      tags,
    })
  }
  return { serviceName: "fleets", metrics }
}
