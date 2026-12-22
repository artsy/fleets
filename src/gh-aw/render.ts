import yaml from "js-yaml"
import { resolveAgent } from "../agents/resolve"
import { kindOf } from "../blueprints/validate"
import type { Blueprint, Job, Policy, Step } from "../config/schema"

/**
 * Turns a job and its blueprint into GitHub Agentic Workflows (gh-aw) minion
 * workflows. Code decides everything here: run steps stay deterministic
 * Actions steps around the agent, and the agent only gets the agent steps as
 * its prompt. Dry run only: there is no safe output, so nothing can be written.
 * Anyone can dispatch a workflow for any repo, so a live one would skip what
 * `fleets plan` applies (fleet membership, pauses, dry-run days, the open-PR
 * limit) until an orchestrator is the only dispatcher.
 * Pure: inputs in, file out.
 */

export interface GhAwFile {
  /** File name under .github/workflows, e.g. fleets-tidy-dry-run.md */
  name: string
  content: string
}

/** fleets harness names → gh-aw engine ids. */
export const GH_AW_ENGINES: Record<string, string> = {
  "claude-code": "claude",
  codex: "codex",
  copilot: "copilot",
}

/** Where run steps keep their outputs (`as:`), inside the checkout. */
export const WORK_DIR = ".fleets"

/** A GitHub Actions expression, e.g. expr("inputs.x") → "${{ inputs.x }}". */
const expr = (e: string) => `\${{ ${e} }}`
const READ_TOKEN = expr("secrets.FLEETS_READ_TOKEN")
const TARGET = expr("inputs.target_repo")

type RunStep = Extract<Step, { run: string }>
type AgentStep = Extract<Step, { agent: unknown }>

function split(bp: Blueprint) {
  const kinds = bp.steps.map(kindOf)
  const first = kinds.indexOf("agent")
  const last = kinds.lastIndexOf("agent")
  return {
    first,
    last,
    before: bp.steps.slice(0, Math.max(first, 0)) as RunStep[],
    agents: bp.steps.slice(first, last + 1),
    after: bp.steps
      .slice(last + 1)
      .filter((s) => kindOf(s) === "run") as RunStep[],
  }
}

/** `{repo.verify.test}` and the like; not shell's `${VAR}`. */
const PLACEHOLDER = /(?<!\$)\{[a-z_]+(\.[a-z_]+)+\}/i

/** Why this job can't run on gh-aw. Empty means it can. */
export function ghAwProblems(
  job: Job,
  bp: Blueprint,
  policy: Policy,
): string[] {
  const problems: string[] = []
  const { first, agents } = split(bp)
  if (first === -1) {
    problems.push(
      "blueprint has no agent steps; run it on plain GitHub Actions instead",
    )
    return problems
  }
  if (agents.some((s) => kindOf(s) !== "agent")) {
    problems.push(
      "run steps between agent steps aren't supported on gh-aw: the agent runs once",
    )
  }
  const agent = resolveAgent(job, policy)
  if (!agent.harness || !GH_AW_ENGINES[agent.harness]) {
    problems.push(
      `harness "${agent.harness ?? "none"}" has no gh-aw engine; use one of ${Object.keys(GH_AW_ENGINES).join(", ")}`,
    )
  }
  if (agent.base_url_env || agent.api_key_env) {
    problems.push(
      "gateway settings (base_url_env, api_key_env) aren't supported on gh-aw yet",
    )
  }
  for (const step of bp.steps) {
    if ("run" in step && PLACEHOLDER.test(step.run)) {
      problems.push(
        `run step "${step.run}" has a placeholder like {repo.verify.test}, which nothing fills in yet`,
      )
    }
  }
  return problems
}

function runStep(step: RunStep, i: number) {
  const out = step.as
    ? `mkdir -p ${WORK_DIR}\n(\n${step.run}\n) > ${WORK_DIR}/${step.as}.next\nmv ${WORK_DIR}/${step.as}.next ${WORK_DIR}/${step.as}`
    : step.run
  return { name: `fleets step ${i + 1}`, run: out }
}

function maxFiles(job: Job, agents: Step[]): number | undefined {
  const limits = [
    job.limits.max_files,
    ...agents.map((s) => ("agent" in s ? s.agent.max_files : undefined)),
  ].filter((n): n is number => n !== undefined)
  return limits.length ? Math.min(...limits) : undefined
}

function prompt(job: Job, agents: Step[], after: RunStep[], files?: number) {
  const tasks = (agents as AgentStep[]).map(({ agent }) => {
    const lines: string[] = []
    if (agent.skill) lines.push(`Follow the skill \`${agent.skill}\`.`)
    if (agent.instruction) lines.push(agent.instruction.trim())
    if (agent.input) {
      lines.push(`Your input is in \`${WORK_DIR}/${agent.input}\`.`)
    }
    return lines.join("\n\n")
  })
  const retries = after.filter((s) => s.retry_agent)
  const rules = [
    `Only change files in this repository. Never change \`${WORK_DIR}/\`.`,
    files ? `Change at most ${files} files.` : undefined,
    ...retries.map(
      (s) =>
        `When you're done, run \`${s.run}\`. If it fails, fix your change and run it again, at most ${s.retry_agent} times.`,
    ),
    "If there is nothing to change, call `noop` with the reason.",
    "This is a dry run: leave your change in the working tree. Do not commit, and do not open anything.",
    "Code checks your result after you finish.",
  ].filter(Boolean)

  return [
    `# fleets minion: ${job.job}`,
    "",
    `You are making one change in the checked-out repository, for the fleets job \`${job.job}\` (blueprint \`${job.blueprint}\`). Code already found the work and will check your result: you only make the change.`,
    "",
    "## Task",
    "",
    tasks.join("\n\n"),
    "",
    "## Rules",
    "",
    ...rules.map((r) => `- ${r}`),
    "",
  ].join("\n")
}

/** The job's dry-run gh-aw workflow. Call ghAwProblems first. */
export function renderGhAw(job: Job, bp: Blueprint, policy: Policy): GhAwFile {
  const { before, agents, after } = split(bp)
  const agent = resolveAgent(job, policy)
  const engine = GH_AW_ENGINES[agent.harness ?? ""]
  const files = maxFiles(job, agents)

  const frontmatter: Record<string, unknown> = {
    description: `fleets job ${job.job} (blueprint ${job.blueprint}), dry run, on one repo`,
    on: {
      workflow_dispatch: {
        inputs: {
          target_repo: {
            description: "owner/name of the repo to change",
            type: "string",
            required: true,
          },
        },
      },
    },
    permissions: { contents: "read" },
    engine: agent.model ? { id: engine, model: agent.model } : engine,
    network: { allowed: ["defaults"] },
    checkout: false,
    tools: {
      edit: null,
      ...(after.some((s) => s.retry_agent)
        ? { bash: after.filter((s) => s.retry_agent).map((s) => s.run) }
        : {}),
    },
    steps: [
      {
        name: "Check out the target repo",
        uses: "actions/checkout@v5",
        with: {
          repository: TARGET,
          token: READ_TOKEN,
          "persist-credentials": false,
        },
      },
      ...before.map((s, i) => runStep(s, i)),
    ],
    "post-steps": [
      ...after.map((s) => runStep(s, bp.steps.indexOf(s))),
      {
        name: "Report the diff",
        if: "always()",
        run: [
          "git add -A -- . ':(exclude).fleets'",
          'git diff --cached --stat HEAD >> "$GITHUB_STEP_SUMMARY"',
          'git diff --cached HEAD > "$RUNNER_TEMP/fleets.diff"',
        ].join("\n"),
      },
      {
        name: "Upload the diff",
        if: "always()",
        uses: "actions/upload-artifact@v4",
        with: {
          name: "fleets-diff",
          path: `${expr("runner.temp")}/fleets.diff`,
        },
      },
    ],
  }

  const header = [
    `# Generated by \`fleets gh-aw ${job.job}\`. Do not edit: change the job or`,
    "# blueprint and generate again, then run `gh aw compile`.",
    "# Dry run: no safe outputs, so this workflow cannot write anywhere.",
  ].join("\n")

  const content = [
    "---",
    header,
    yaml.dump(frontmatter, { lineWidth: 100, noRefs: true }).trimEnd(),
    "---",
    "",
    prompt(job, agents, after, files),
  ].join("\n")

  return { name: `fleets-${job.job}-dry-run.md`, content }
}
