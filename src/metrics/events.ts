import { z } from "zod"
import { resolveAgent, usesAgent } from "../agents/resolve"
import type { CiAction } from "../ci/verdict"
import type { Blueprint, Job, Policy } from "../config/schema"
import type { Decision, JobPlan } from "../policy/select"

/**
 * fleets' numbers as plain metric events, for whatever metrics tool the
 * installing org uses (Datadog, Prometheus, StatsD, a spreadsheet...). fleets
 * never sends them: the config repo's runner maps them to its tool. Pure.
 * Numbers and names only: never code, diffs or agent output.
 */

export interface MetricEvent {
  /** Always starts with `fleets.`. */
  name: string
  /** count: add up for totals. distribution: one value per minion, for spread. */
  type: "count" | "distribution"
  value: number
  tags: Record<string, string>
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

const optionalNumber = z
  .number()
  .nonnegative()
  .nullish()
  .transform((n) => n ?? undefined)

/** What a runner knows after one minion finished. Nulls mean unknown. */
export const MinionResultSchema = z.object({
  repo: z.string().min(1),
  outcome: z.enum(RUN_OUTCOMES),
  durationMs: z.number().nonnegative(),
  /** Agent cost; leave out for script-only blueprints. */
  costUsd: optionalNumber,
  turns: optionalNumber,
  filesChanged: optionalNumber,
  /** How many times a check handed a failure back to the agent. */
  retries: optionalNumber,
})

export type MinionResult = z.input<typeof MinionResultSchema>

function jobTags(
  job: Job,
  bp: Blueprint | undefined,
  policy: Policy,
  /** An agent fixes this one, whatever the blueprint's steps are. */
  fixes = false,
): Record<string, string> {
  const agent = fixes || (bp && usesAgent(bp)) ? resolveAgent(job, policy) : {}
  return {
    job: job.job,
    blueprint: job.blueprint,
    fleet: job.fleet,
    harness: agent.harness ?? "none",
    model: agent.model ?? (agent.harness ? "default" : "none"),
  }
}

/** A skip reason as a short, stable tag value. */
export function skipReason(d: Decision): string {
  return d.action === "skip" ? d.code : "none"
}

/** One `fleets.plans` and one `fleets.minions` per repo decision. */
export function planMetrics(
  job: Job,
  bp: Blueprint | undefined,
  policy: Policy,
  plan: JobPlan,
): MetricEvent[] {
  const base = jobTags(job, bp, policy)
  return [
    {
      name: "fleets.plans",
      type: "count",
      value: 1,
      tags: { ...base, paused: plan.paused ? "true" : "false" },
    },
    ...plan.decisions.map(
      (d): MetricEvent => ({
        name: "fleets.minions",
        type: "count",
        value: 1,
        tags: {
          ...base,
          repo: d.repo,
          action: d.action,
          mode: d.action === "run" ? d.mode : "none",
          reason: skipReason(d),
        },
      }),
    ),
  ]
}

/**
 * Counts for totals, distributions for the spread per minion. Only counts
 * carry the repo tag: in most tools a distribution costs a series per value.
 */
export function runMetrics(
  job: Job,
  bp: Blueprint | undefined,
  policy: Policy,
  input: MinionResult,
): MetricEvent[] {
  const result = MinionResultSchema.parse(input)
  const spread = { ...jobTags(job, bp, policy), outcome: result.outcome }
  const tags = { ...spread, repo: result.repo }
  const count = (name: string, value: number): MetricEvent => ({
    name: `fleets.${name}`,
    type: "count",
    value,
    tags,
  })
  const distribution = (name: string, value: number): MetricEvent => ({
    name: `fleets.${name}`,
    type: "distribution",
    value,
    tags: spread,
  })

  const events = [
    count("runs", 1),
    distribution("duration_ms", result.durationMs),
  ]
  if (result.costUsd !== undefined) {
    events.push(count("cost_usd", result.costUsd))
    events.push(distribution("cost_per_run_usd", result.costUsd))
  }
  if (result.turns !== undefined)
    events.push(distribution("turns", result.turns))
  if (result.filesChanged !== undefined) {
    events.push(count("files_changed", result.filesChanged))
  }
  if (result.retries !== undefined)
    events.push(count("retries", result.retries))
  return events
}

/**
 * One `fleets.ci` per decision on a PR's CI that ends the wait (green, no
 * CI, red, timed out), tagged with what fleets did about it. Waiting is not
 * counted, so each PR adds one per push.
 */
export function ciMetrics(
  job: Job,
  bp: Blueprint | undefined,
  policy: Policy,
  repo: string,
  action: CiAction,
): MetricEvent[] {
  if (action.action === "wait") return []
  return [
    {
      name: "fleets.ci",
      type: "count",
      value: 1,
      tags: {
        ...jobTags(job, bp, policy, action.action === "fix"),
        repo,
        result: action.result,
        action: action.action,
      },
    },
  ]
}
