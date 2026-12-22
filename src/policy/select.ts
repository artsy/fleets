import { z } from "zod"
import type { Job, Policy } from "../config/schema"
import type { Repo } from "../fleets/resolve"

const isoDate = "use an ISO date, e.g. 2026-12-01"
const count = z.number().int().nonnegative()

/** What the state store remembers about one job in one repo. */
export const JobRepoStateSchema = z
  .object({ openPrs: count, merged: count, closedUnmerged: count })
  .strict()
export type JobRepoState = z.infer<typeof JobRepoStateSchema>

/** What the state store remembers about one job across the fleet. */
export const JobStateSchema = z
  .object({
    /** ISO date the job was first enabled; drives the dry-run period. */
    firstEnabled: z
      .string()
      .date(isoDate)
      .or(z.string().datetime({ offset: true, message: isoDate }))
      .optional(),
    repos: z.record(z.string(), JobRepoStateSchema).default({}),
  })
  .strict()
export type JobState = z.infer<typeof JobStateSchema>

/** Why a repo was skipped, as a stable code for metrics and tooling. */
export type SkipCode =
  "job_auto_paused" | "repo_paused" | "job_off" | "pr_limit"

export type Decision =
  | { repo: string; action: "run"; mode: "live" | "dry-run" }
  | { repo: string; action: "skip"; code: SkipCode; reason: string }

export interface JobPlan {
  job: string
  paused?: string
  decisions: Decision[]
}

export function mergeRate(state: JobState): { rate: number; prs: number } {
  let merged = 0
  let closed = 0
  for (const r of Object.values(state.repos)) {
    merged += r.merged
    closed += r.closedUnmerged
  }
  const prs = merged + closed
  return { rate: prs === 0 ? 1 : merged / prs, prs }
}

function daysBetween(fromIso: string, to: Date): number {
  return (to.getTime() - Date.parse(fromIso)) / 86_400_000
}

/**
 * Decide, for each repo in the job's fleet, whether a minion runs this time
 * and in which mode. Pure: all inputs come in, a plan comes out.
 */
export function planJob(
  job: Job,
  repos: Repo[],
  policy: Policy,
  state: JobState = { repos: {} },
  now: Date = new Date(),
): JobPlan {
  const { rate, prs } = mergeRate(state)
  if (prs >= policy.min_prs_before_auto_pause && rate < policy.min_merge_rate) {
    return {
      job: job.job,
      paused: `merge rate ${(rate * 100).toFixed(0)}% over ${prs} PRs is below policy ${(policy.min_merge_rate * 100).toFixed(0)}%`,
      decisions: repos.map((r) => ({
        repo: r.name,
        action: "skip",
        code: "job_auto_paused",
        reason: "job auto-paused",
      })),
    }
  }

  // Written so that a date nobody can read (NaN) stays in dry run.
  const pastDryRunPeriod =
    state.firstEnabled !== undefined &&
    daysBetween(state.firstEnabled, now) >= policy.dry_run_days
  const mode: "live" | "dry-run" =
    job.dry_run || !pastDryRunPeriod ? "dry-run" : "live"

  const maxOpen = Math.min(
    job.limits.open_prs_per_repo ?? policy.max_open_prs_per_job_per_repo,
    policy.max_open_prs_per_job_per_repo,
  )

  const decisions: Decision[] = repos.map((repo) => {
    if (repo.override?.pause) {
      return {
        repo: repo.name,
        action: "skip",
        code: "repo_paused",
        reason: "repo paused",
      }
    }
    if (repo.override?.jobs[job.job]?.enabled === false) {
      return {
        repo: repo.name,
        action: "skip",
        code: "job_off",
        reason: "job off for repo",
      }
    }
    const open = state.repos[repo.name]?.openPrs ?? 0
    if (mode === "live" && open >= maxOpen) {
      return {
        repo: repo.name,
        action: "skip",
        code: "pr_limit",
        reason: `${open} open PR(s), limit ${maxOpen}`,
      }
    }
    return { repo: repo.name, action: "run", mode }
  })

  return { job: job.job, decisions }
}
