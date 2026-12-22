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
  /**
   * none: no checks reported (yet). skipped: checks exist but all were
   * skipped, e.g. CI that skips drafts: never green on its own.
   */
  state: "green" | "red" | "pending" | "none" | "skipped"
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
  // Checks that ran. A skipped check didn't, so CI that skips drafts (or
  // anything else) leaves the PR at "none", not green.
  let ran = 0
  let skipped = 0
  for (const run of checks.check_runs.filter((r) => counts(r.name))) {
    if (run.status === "completed" && run.conclusion === "skipped") {
      skipped++
      continue
    }
    ran++
    const check = { name: run.name, url: run.html_url ?? undefined }
    if (run.status !== "completed") pending.push(check)
    else if (!PASSED.has(run.conclusion ?? "")) failing.push(check)
  }
  for (const st of checks.statuses.filter((s) => counts(s.context))) {
    ran++
    const check = { name: st.context, url: st.target_url ?? undefined }
    if (st.state === "pending") pending.push(check)
    else if (st.state !== "success") failing.push(check)
  }
  const state =
    failing.length > 0
      ? "red"
      : pending.length > 0
        ? "pending"
        : ran > 0
          ? "green"
          : skipped > 0
            ? "skipped"
            : "none"
  return { state, failing, pending }
}

/**
 * The job's CI settings: policy.ci, tightened by the job's ci: block. A job
 * can only make the gate stricter, never looser; `fleets validate` reports
 * a job that tries (ciProblems).
 */
export function ciPolicy(job: Job, policy: Policy): CiPolicy {
  const org = policy.ci
  const own = job.ci ?? {}
  return {
    wait_minutes: Math.min(org.wait_minutes, own.wait_minutes ?? Infinity),
    no_checks_minutes: Math.max(
      org.no_checks_minutes,
      own.no_checks_minutes ?? 0,
    ),
    fix_rounds: Math.min(org.fix_rounds, own.fix_rounds ?? Infinity),
    // keep is stricter than ready: nobody is asked to review.
    on_green: own.on_green === "keep" ? "keep" : org.on_green,
    // close is stricter than keep: no red PR stays open.
    on_red: own.on_red === "close" ? "close" : org.on_red,
    // A job may stop ignoring a check, never ignore a new one.
    ignore_checks: own.ignore_checks
      ? org.ignore_checks.filter((c) => own.ignore_checks?.includes(c))
      : org.ignore_checks,
  }
}

/** Ways the policy's own ci settings break its limits. */
export function ciPolicyProblems(policy: Policy): string[] {
  return policy.ci.fix_rounds > policy.max_retry_rounds
    ? [
        `policy: ci.fix_rounds ${policy.ci.fix_rounds} exceeds max_retry_rounds ${policy.max_retry_rounds}`,
      ]
    : []
}

/** Ways a job's ci settings loosen the policy's. */
export function ciProblems(job: Job, policy: Policy): string[] {
  const org = policy.ci
  const own = job.ci ?? {}
  const problems: string[] = []
  const looser = (what: string) =>
    problems.push(`job ${job.job}: ci.${what} is looser than policy`)
  if (own.wait_minutes !== undefined && own.wait_minutes > org.wait_minutes)
    looser("wait_minutes")
  if (
    own.no_checks_minutes !== undefined &&
    own.no_checks_minutes < org.no_checks_minutes
  )
    looser("no_checks_minutes")
  if (own.fix_rounds !== undefined && own.fix_rounds > org.fix_rounds)
    looser("fix_rounds")
  if (own.on_green === "ready" && org.on_green === "keep") looser("on_green")
  if (own.on_red === "keep" && org.on_red === "close") looser("on_red")
  for (const c of own.ignore_checks ?? []) {
    if (!org.ignore_checks.includes(c)) looser(`ignore_checks (${c})`)
  }
  return problems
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
    // Hung CI isn't the agent's to fix: only red checks go back to it.
    if (result === "red" && ctx.hasAgent && ctx.fixRoundsUsed < ci.fix_rounds) {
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
      // A fix round means CI was red before, so this repo has CI: the fix
      // just hasn't been tested. Never call that green.
      if (ctx.fixRoundsUsed > 0) {
        return ctx.ageMinutes >= ci.wait_minutes
          ? giveUp(
              "timed_out",
              `no checks on the fix after ${ci.wait_minutes} minutes`,
            )
          : {
              action: "wait",
              result: "pending",
              reason: "no checks on the fix yet",
            }
      }
      return ctx.ageMinutes >= ci.no_checks_minutes
        ? done("no_ci", `no checks after ${ci.no_checks_minutes} minutes`)
        : { action: "wait", result: "pending", reason: "no checks yet" }
    case "skipped":
      return ctx.ageMinutes >= ci.wait_minutes
        ? giveUp(
            "timed_out",
            `every check was skipped for ${ci.wait_minutes} minutes`,
          )
        : { action: "wait", result: "pending", reason: "every check skipped" }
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
