import { z } from "zod"
import type { CiPolicy, Job, Policy } from "../config/schema"

/**
 * A PR's checks as GitHub reports them: check runs (GitHub Actions and apps)
 * and commit statuses (e.g. CircleCI). The runner fetches both for the PR's
 * head commit and passes them in; this file does no network access.
 */
export const ChecksSchema = z.object({
  check_runs: z
    .array(
      z.object({
        name: z.string(),
        status: z.string(),
        conclusion: z.string().nullable().optional(),
        html_url: z.string().nullable().optional(),
      }),
    )
    .default([]),
  statuses: z
    .array(
      z.object({
        context: z.string(),
        state: z.string(),
        target_url: z.string().nullable().optional(),
      }),
    )
    .default([]),
})
export type Checks = z.input<typeof ChecksSchema>

export interface Check {
  name: string
  url?: string
}

export interface CiVerdict {
  /** none: no checks reported (yet). */
  state: "green" | "red" | "pending" | "none"
  failing: Check[]
  pending: Check[]
}

const PASSED = new Set(["success", "neutral", "skipped"])

/** Green only when every check that counts finished and passed. */
export function ciVerdict(input: Checks, ignore: string[] = []): CiVerdict {
  const checks = ChecksSchema.parse(input)
  const counts = (name: string) => !ignore.includes(name)
  const failing: Check[] = []
  const pending: Check[] = []
  let seen = 0
  for (const run of checks.check_runs.filter((r) => counts(r.name))) {
    seen++
    const check = { name: run.name, url: run.html_url ?? undefined }
    if (run.status !== "completed") pending.push(check)
    else if (!PASSED.has(run.conclusion ?? "")) failing.push(check)
  }
  for (const st of checks.statuses.filter((s) => counts(s.context))) {
    seen++
    const check = { name: st.context, url: st.target_url ?? undefined }
    if (st.state === "pending") pending.push(check)
    else if (st.state !== "success") failing.push(check)
  }
  const state =
    failing.length > 0
      ? "red"
      : pending.length > 0
        ? "pending"
        : seen > 0
          ? "green"
          : "none"
  return { state, failing, pending }
}

/** The job's CI settings: policy.ci with the job's overrides. */
export function ciPolicy(job: Job, policy: Policy): CiPolicy {
  return { ...policy.ci, ...job.ci }
}

export interface CiAction {
  /**
   * wait: check again later. ready: mark the draft ready for review.
   * keep: leave the PR as it is, done. fix: hand the failures to the agent
   * and push again. close: close the PR.
   */
  action: "wait" | "ready" | "keep" | "fix" | "close"
  /** For metrics and the PR comment. */
  result: "pending" | "green" | "no_ci" | "red" | "timed_out"
  reason: string
}

export interface CiContext {
  /** Minutes since the PR's last push. */
  ageMinutes: number
  /** Fix rounds already spent on this PR. */
  fixRoundsUsed: number
  /** Whether the blueprint has an agent step that could fix a failure. */
  hasAgent: boolean
}

/**
 * What to do with a PR given its checks. Pure: the runner acts on it.
 * A failure goes to the agent while fix rounds are left; script-only
 * blueprints can't fix anything, so red is final for them.
 */
export function ciAction(
  verdict: CiVerdict,
  ci: CiPolicy,
  ctx: CiContext,
): CiAction {
  const done = (result: "green" | "no_ci", reason: string): CiAction => ({
    action: ci.on_green === "ready" ? "ready" : "keep",
    result,
    reason,
  })
  const giveUp = (result: "red" | "timed_out", reason: string): CiAction => {
    if (ctx.hasAgent && ctx.fixRoundsUsed < ci.fix_rounds) {
      return { action: "fix", result, reason }
    }
    return { action: ci.on_red, result, reason }
  }
  const names = (cs: Check[]) => cs.map((c) => c.name).join(", ")

  switch (verdict.state) {
    case "green":
      return done("green", "every check passed")
    case "red":
      return giveUp("red", `failing: ${names(verdict.failing)}`)
    case "none":
      return ctx.ageMinutes >= ci.no_checks_minutes
        ? done("no_ci", `no checks after ${ci.no_checks_minutes} minutes`)
        : { action: "wait", result: "pending", reason: "no checks yet" }
    case "pending":
      return ctx.ageMinutes >= ci.wait_minutes
        ? giveUp(
            "timed_out",
            `still running after ${ci.wait_minutes} minutes: ${names(verdict.pending)}`,
          )
        : {
            action: "wait",
            result: "pending",
            reason: `waiting for ${names(verdict.pending)}`,
          }
  }
}
