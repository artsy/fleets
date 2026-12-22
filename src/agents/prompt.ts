import type { Blueprint, Step } from "../config/schema"

/** Where run steps keep their outputs (`as:`), inside the checkout. */
export const WORK_DIR = ".fleets"

type AgentStep = Extract<Step, { agent: unknown }>

/** What one agent step asks for: its skill, its instruction and its input. */
export function agentTask({ agent }: AgentStep): string {
  const lines: string[] = []
  if (agent.skill) lines.push(`Follow the skill \`${agent.skill}\`.`)
  if (agent.instruction) lines.push(agent.instruction.trim())
  if (agent.input) {
    lines.push(`Your input is in \`${WORK_DIR}/${agent.input}\`.`)
  }
  return lines.join("\n\n")
}

/** Where the fix stage puts the published change and what failed. */
export const CHANGE_FILE = "change.diff"
export const CI_FILE = "ci.log"

/** What an agent is asked when the PR of a finished run fails its CI. */
export function fixTask(bp: Blueprint): string {
  const own = bp.steps.flatMap((s) => ("agent" in s ? [agentTask(s)] : []))
  return [
    "This checkout holds a change that is open as a pull request, and the repository's CI fails on it. Find out why, and correct the change so CI can pass.",
    `- What the change is for: ${(bp.description ?? bp.blueprint).trim()}`,
    `- The whole change: \`${WORK_DIR}/${CHANGE_FILE}\`. It is already applied.`,
    `- What failed: \`${WORK_DIR}/${CI_FILE}\`.`,
    "Correct only what makes CI fail, and keep the rest of the change. Undoing a part of it is a good fix. Never weaken, skip or delete a check or a test to make it pass. If the failure has nothing to do with this change, that is a reason to stop.",
    ...(bp.fix ? [bp.fix.instruction.trim()] : []),
    ...(own.length
      ? [`The change was made for this task:\n\n${own.join("\n\n")}`]
      : []),
  ].join("\n\n")
}

/** The most files a job lets these steps change, if anything limits it. */
export function maxFiles(
  jobLimit: number | undefined,
  steps: Step[],
): number | undefined {
  const limits = [
    jobLimit,
    ...steps.map((s) => ("agent" in s ? s.agent.max_files : undefined)),
  ].filter((n): n is number => n !== undefined)
  return limits.length ? Math.min(...limits) : undefined
}
