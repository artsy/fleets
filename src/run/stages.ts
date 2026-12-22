import fs from "node:fs"
import path from "node:path"
import { z } from "zod"
import { WORK_DIR } from "../agents/prompt"
import type { Blueprint } from "../config/schema"
import { RUN_OUTCOMES } from "../metrics/events"

/**
 * One run split over several processes, so CI can give each its own job: only
 * `agent` needs the agent's key, and it runs no blueprint or repo code. Each
 * stage leaves a folder that the next one starts from.
 *
 * fix and recheck come after a finished run whose PR failed the target repo's
 * CI: fix gives the failure to an agent, recheck runs the checks again.
 */
export const STAGES = ["find", "agent", "check", "fix", "recheck"] as const
export type Stage = (typeof STAGES)[number]

/** The runs a stage can start from. "all" is a run that wasn't split. */
const BEFORE: Record<Stage, readonly (Stage | "all")[]> = {
  find: [],
  agent: ["find"],
  check: ["agent"],
  // recheck: another round, when the policy allows more than one.
  fix: ["check", "all", "recheck"],
  recheck: ["fix"],
}

/** The stage that goes on from this one, if the run isn't over with it. */
export const NEXT: Partial<Record<Stage, Stage>> = {
  find: "agent",
  agent: "check",
  fix: "recheck",
}

/** Stages that hold the agent's key: no blueprint or repo code runs there. */
export const runsAgent = (stage?: Stage) => stage === "agent" || stage === "fix"

/** The run can't start. */
export class RunError extends Error {}

const StateSchema = z.object({
  job: z.string(),
  stage: z.enum([...STAGES, "all"]),
  /** The commit every stage works on. */
  head: z.string(),
  /** Set once the run is over: later stages pass it on. */
  outcome: z.enum(RUN_OUTCOMES).optional(),
  durationMs: z.number().nonnegative(),
})
export type StageState = z.infer<typeof StateSchema>

/** result.json, as a stage passes it on. */
const FinalSchema = z.object({
  repo: z.string().min(1),
  outcome: z.enum(RUN_OUTCOMES),
  durationMs: z.number().nonnegative(),
  filesChanged: z.number().int().nonnegative(),
  retries: z.number().int().nonnegative(),
})
export type FinalResult = z.infer<typeof FinalSchema>

const STATE = "stage.json"
/** A stage's copy of the clone's .fleets/ folder. */
const NOTES = "notes"

/** The steps a stage runs, as [from, to). */
export function stageSteps(bp: Blueprint, stage?: Stage): [number, number] {
  const publish = bp.steps.length - 1
  if (!stage) return [0, publish]
  const agents = bp.steps.flatMap((s, i) => ("agent" in s ? [i] : []))
  if (stage === "fix" || stage === "recheck") {
    if (agents.length === 0 && !bp.fix) {
      throw new RunError(
        "this blueprint has no agent step and no fix:, so no agent may fix it",
      )
    }
    // An agent's change is followed only by checks. Without one, the
    // blueprint marks them: see isRecheck.
    const first = agents.length ? agents[agents.length - 1] + 1 : 0
    return stage === "fix" ? [publish, publish] : [first, publish]
  }
  if (agents.length === 0) {
    throw new RunError(
      "stages keep the agent's key apart, and this blueprint has no agent step: run it whole",
    )
  }
  const first = agents[0]
  const last = agents[agents.length - 1]
  if (last - first + 1 !== agents.length) {
    throw new RunError(
      "a run step between agent steps can't be split into stages",
    )
  }
  if (stage === "find") return [0, first]
  return stage === "agent" ? [first, last + 1] : [last + 1, publish]
}

/** Whether the recheck stage runs this step, of the ones in its range. */
export const isRecheck = (bp: Blueprint, step: Blueprint["steps"][number]) =>
  bp.steps.some((s) => "agent" in s) || ("recheck" in step && !!step.recheck)

/** What the stage before left, checked. */
export function readStage(
  dir: string | undefined,
  stage: Stage,
  job: string,
): StageState | undefined {
  const before = BEFORE[stage]
  if (before.length === 0) {
    if (dir) throw new RunError("find is the first stage: it takes no --from")
    return undefined
  }
  if (!dir) {
    throw new RunError(
      `the ${stage} stage needs --from, the ${stage === "fix" ? "finished run" : `${before[0]} stage`}'s --out`,
    )
  }
  const state = readFile(StateSchema, path.join(dir, STATE))
  if (!before.includes(state.stage) || state.job !== job) {
    throw new RunError(
      `${dir} is from the ${state.stage} stage of ${state.job}, not the ${before[0]} stage of ${job}`,
    )
  }
  if (stage === "fix" && state.outcome !== "dry_run") {
    throw new RunError(
      `nothing to fix: ${dir} ended with ${state.outcome ?? "no result"}`,
    )
  }
  const unfinished = !state.outcome || stage === "fix"
  if (unfinished && !fs.existsSync(path.join(dir, "change.diff"))) {
    throw new RunError(`${dir} has no change.diff`)
  }
  return state
}

export function writeStage(dir: string, state: StageState) {
  fs.writeFileSync(path.join(dir, STATE), `${JSON.stringify(state, null, 2)}\n`)
}

/** Regular files and folders only: a link could lead anywhere. */
function copyFiles(from: string, to: string) {
  if (!fs.existsSync(from)) return
  fs.cpSync(from, to, {
    recursive: true,
    filter: (file) => {
      const stat = fs.lstatSync(file)
      return stat.isFile() || stat.isDirectory()
    },
  })
}

export const saveNotes = (work: string, out: string) =>
  copyFiles(path.join(work, WORK_DIR), path.join(out, NOTES))

/** All of them, or only the ones named. */
export function loadNotes(from: string, work: string, only?: string[]) {
  for (const name of only ?? ["."]) {
    copyFiles(path.join(from, NOTES, name), path.join(work, WORK_DIR, name))
  }
}

/** For a run that is already over: hand on its result, change and notes. */
export function passOn(from: string, out: string): FinalResult {
  const result = readFile(FinalSchema, path.join(from, "result.json"))
  fs.writeFileSync(
    path.join(out, "result.json"),
    `${JSON.stringify(result, null, 2)}\n`,
  )
  copyFiles(path.join(from, NOTES), path.join(out, NOTES))
  copyFiles(path.join(from, "change.diff"), path.join(out, "change.diff"))
  return result
}

/** Repo code may have run where this was written: check it. */
function readFile<T extends z.ZodTypeAny>(
  schema: T,
  file: string,
): z.output<T> {
  try {
    return schema.parse(JSON.parse(fs.readFileSync(file, "utf8")))
  } catch {
    throw new RunError(`cannot use ${file}: is it from a stage's --out?`)
  }
}
