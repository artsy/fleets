import { kindOf } from "../blueprints/validate"
import type { AgentConfig, Blueprint, Job, Policy } from "../config/schema"

/** The agent settings a job runs with: the job's own over the policy default. */
export function resolveAgent(job: Job, policy: Policy): AgentConfig {
  return { ...policy.agent, ...job.agent }
}

export function usesAgent(bp: Blueprint): boolean {
  return bp.steps.some((s) => kindOf(s) === "agent")
}

/** One line for plans and logs, e.g. "opencode, model gpt-5 via $LITELLM_BASE_URL". */
export function describeAgent(agent: AgentConfig): string {
  if (!agent.harness) return "none"
  const parts = [agent.harness]
  if (agent.model) parts.push(`model ${agent.model}`)
  if (agent.base_url_env) parts.push(`via $${agent.base_url_env}`)
  return parts.join(", ")
}
