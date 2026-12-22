import { ciPolicyProblems, ciProblems } from "../ci/verdict"
import type { Config } from "../config/load"
import type { Blueprint, Policy, Step } from "../config/schema"

export type StepKind = "run" | "agent" | "publish"

export function kindOf(step: Step): StepKind {
  if ("agent" in step) return "agent"
  if ("publish" in step) return "publish"
  return "run"
}

/**
 * The rules that make a blueprint trustworthy: code finds the work and checks
 * the result, the agent only makes the change in between, and only the last
 * step writes.
 */
export function blueprintProblems(bp: Blueprint, policy: Policy): string[] {
  const problems: string[] = []
  const kinds = bp.steps.map(kindOf)
  const last = kinds.length - 1

  const publishes = kinds.filter((k) => k === "publish").length
  if (publishes !== 1 || kinds[last] !== "publish") {
    problems.push("needs exactly one publish step, as the last step")
  }

  const firstAgent = kinds.indexOf("agent")
  if (firstAgent === 0) {
    problems.push("an agent step cannot come first: a run step finds the work")
  }
  if (firstAgent !== -1 && kinds[last - 1] !== "run") {
    problems.push(
      "the step before publish must be a run step that checks the result",
    )
  }

  bp.steps.forEach((step, i) => {
    if (!("retry_agent" in step) || step.retry_agent === undefined) return
    if (firstAgent === -1 || i < firstAgent) {
      problems.push(`step ${i + 1}: retry_agent needs an agent step before it`)
    }
    if (step.retry_agent > policy.max_retry_rounds) {
      problems.push(
        `step ${i + 1}: retry_agent ${step.retry_agent} exceeds policy max ${policy.max_retry_rounds}`,
      )
    }
  })

  // An agent's fix is a new change, so code has to check it again.
  const rechecks = bp.steps.map((s) => "recheck" in s && s.recheck === true)
  if (firstAgent !== -1) {
    if (rechecks.includes(true)) {
      problems.push(
        "recheck is for blueprints without an agent step: here every step after the agent runs again",
      )
    }
  } else if (bp.fix) {
    if (rechecks[0] && last > 1) {
      problems.push("step 1 finds the work, so it can't have recheck: true")
    }
    if (!rechecks[last - 1]) {
      problems.push(
        "fix needs recheck: true on the checks that run again, at least on the step before publish",
      )
    }
  } else if (rechecks.includes(true)) {
    problems.push("recheck does nothing without fix")
  }
  const lastStep = bp.steps[last]
  if (bp.fix && "publish" in lastStep && lastStep.publish !== "pr") {
    problems.push("fix needs publish: pr, as only a PR has CI")
  }

  return problems
}

/** Every problem in a loaded config, as `where: what` lines. Empty means valid. */
export function configProblems(config: Config): string[] {
  const problems: string[] = []
  for (const [id, bp] of Object.entries(config.blueprints)) {
    for (const p of blueprintProblems(bp, config.policy)) {
      problems.push(`blueprint ${id}: ${p}`)
    }
  }
  for (const job of Object.values(config.jobs)) {
    const bp = config.blueprints[job.blueprint]
    if (!bp) {
      problems.push(`job ${job.job}: unknown blueprint "${job.blueprint}"`)
    } else if (
      bp.steps.some((s) => kindOf(s) === "agent") &&
      !(job.agent?.harness ?? config.policy.agent.harness)
    ) {
      problems.push(
        `job ${job.job}: blueprint has agent steps but no agent harness is set in the job or policy`,
      )
    }
    if (!config.fleets[job.fleet]) {
      problems.push(`job ${job.job}: unknown fleet "${job.fleet}"`)
    }
    problems.push(...ciProblems(job, config.policy))
    const limit = job.limits.open_prs_per_repo
    if (limit && limit > config.policy.max_open_prs_per_job_per_repo) {
      problems.push(
        `job ${job.job}: open_prs_per_repo ${limit} exceeds policy max ${config.policy.max_open_prs_per_job_per_repo}`,
      )
    }
  }
  problems.push(...ciPolicyProblems(config.policy))
  for (const [repo, override] of Object.entries(config.repos)) {
    for (const jobName of Object.keys(override.jobs)) {
      if (!config.jobs[jobName]) {
        problems.push(`repos.${repo}: unknown job "${jobName}"`)
      }
    }
  }
  return problems
}
