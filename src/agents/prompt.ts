import type { Step } from "../config/schema"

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
