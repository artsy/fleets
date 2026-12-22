#!/usr/bin/env node
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { z } from "zod"
import {
  canFix,
  describeAgent,
  resolveAgent,
  usesAgent,
} from "../agents/resolve"
import { configProblems } from "../blueprints/validate"
import { ChecksSchema, ciAction, ciPolicy, ciVerdict } from "../ci/verdict"
import { type Config, ConfigError, loadConfig } from "../config/load"
import { RepoSchema, resolveFleet } from "../fleets/resolve"
import { ghAwProblems, renderGhAw } from "../gh-aw/render"
import {
  ciMetrics,
  MinionResultSchema,
  planMetrics,
  runMetrics,
} from "../metrics/events"
import { JobStateSchema, planJob } from "../policy/select"
import { runJob } from "../run/run"
import { RunError, STAGES, type Stage } from "../run/stages"
import { renderStatus } from "../status/render"

const HELP = `fleets: roll out the same change across many repos

Usage:
  fleets init [dir]                      copy the starter config into dir
  fleets validate [--config dir]         check fleets, blueprints, jobs, policy
  fleets plan <job> --repos <file>       show which repos a job would touch
        [--state <file>] [--config dir]
        [--metrics]                      print the plan as metric events (JSON)
  fleets run <job> --repo <dir>          dry run of the job on a local checkout
        [--setup <command>]              first, e.g. install dependencies
        [--agent <command>]              runs agent steps; prompt on stdin
        [--env NAME]...                  let run steps see this variable
        [--stage find|agent|check]       only this part, as its own CI job
        [--stage fix|recheck]            after the run: fix a PR that failed CI
        [--from <dir>]                   the --out of the stage or run before
        [--failure <file>]               with fix: what failed in CI
        [--out dir] [--keep] [--config dir]
  fleets metrics <job> --result <file>   a minion's result as metric events
        [--config dir]
  fleets ci <job> --checks <file>         what to do with a PR, given its checks
        --age-minutes <n>                minutes since the PR's last push
        [--fix-rounds-used <n>] [--repo name] [--metrics] [--config dir]
  fleets status [--out file] [--check]   overview of fleets, jobs and agents
        [--config dir]
  fleets gh-aw <job> [--out dir]         write the job's dry-run gh-aw workflow
        [--config dir]

--repos takes a JSON list of { name, topics, language?, archived? }. In CI the
orchestrator builds it from the app's installations. Per-repo overrides come
from repos: in fleets.yml.

--checks takes { check_runs, statuses } for the PR's head commit, as GitHub's
check-runs and combined-status APIs return them.`

function flag(args: string[], name: string): string | undefined {
  const i = args.indexOf(name)
  return i === -1 ? undefined : args[i + 1]
}

/** Every value of a flag that can be given more than once. */
function flags(args: string[], name: string): string[] {
  return args.flatMap((a, i) => (a === name && args[i + 1] ? args[i + 1] : []))
}

/** Stops the command; main prints one line per problem and exits 1. */
class Problems extends Error {
  constructor(readonly list: string[]) {
    super(list.join("; "))
  }
}

function failOn(problems: string[]) {
  if (problems.length) throw new Problems(problems)
}

/** The config, once it passes every check `fleets validate` makes. */
function checkedConfig(root: string): Config {
  const config = loadConfig(root)
  failOn(configProblems(config))
  return config
}

function findJob(config: Config, name: string) {
  const job = config.jobs[name]
  if (!job) {
    throw new Problems([
      `unknown job "${name}". Jobs: ${Object.keys(config.jobs).join(", ")}`,
    ])
  }
  return { job, bp: config.blueprints[job.blueprint] }
}

/** A JSON file that must match a schema. */
function readChecked<T extends z.ZodTypeAny>(
  schema: T,
  file: string,
): z.output<T> {
  let data: unknown
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8"))
  } catch (e) {
    throw new Problems([`${file}: cannot read JSON: ${(e as Error).message}`])
  }
  const parsed = schema.safeParse(data)
  if (parsed.success) return parsed.data
  throw new Problems(
    parsed.error.issues.map(
      (i) => `${file}: ${i.path.join(".") || "(root)"}: ${i.message}`,
    ),
  )
}

const TEMPLATES = path.resolve(__dirname, "..", "..", "templates")

function init(dir: string) {
  if (fs.existsSync(path.join(dir, "fleets.yml"))) {
    throw new Error(`${dir} already has a fleets.yml; nothing copied`)
  }
  fs.cpSync(path.join(TEMPLATES, "config"), dir, { recursive: true })
  console.log(`Starter config copied to ${dir}. Next: fleets validate`)
}

function status(root: string, out?: string, check = false): number {
  const config = checkedConfig(root)
  const text = renderStatus(config)
  if (!out) {
    console.log(text)
    return 0
  }
  if (check) {
    const current = fs.existsSync(out) ? fs.readFileSync(out, "utf8") : ""
    if (current !== text) {
      console.error(`✗ ${out} is out of date. Run: fleets status --out ${out}`)
      return 1
    }
    console.log(`✓ ${out} is up to date`)
    return 0
  }
  fs.writeFileSync(out, text)
  console.log(`wrote ${out}`)
  return 0
}

function ghAw(root: string, jobName: string, out: string): number {
  const config = checkedConfig(root)
  const { job, bp } = findJob(config, jobName)
  failOn(
    ghAwProblems(job, bp, config.policy).map((p) => `job ${jobName}: ${p}`),
  )
  fs.mkdirSync(out, { recursive: true })
  const file = renderGhAw(job, bp, config.policy)
  fs.writeFileSync(path.join(out, file.name), file.content)
  console.log(`wrote ${path.join(out, file.name)}`)
  console.log("Next: gh aw compile")
  return 0
}

function validate(root: string): number {
  const config = checkedConfig(root)
  const count = (o: object, word: string) => {
    const k = Object.keys(o).length
    return `${k} ${word}${k === 1 ? "" : "s"}`
  }
  console.log(
    `✓ ${count(config.fleets, "fleet")}, ${count(config.blueprints, "blueprint")}, ${count(config.jobs, "job")}`,
  )
  return 0
}

function plan(
  root: string,
  jobName: string,
  reposFile: string,
  stateFile?: string,
  metrics = false,
): number {
  const config = checkedConfig(root)
  const { job, bp } = findJob(config, jobName)
  const repos = readChecked(z.array(RepoSchema), reposFile).map((r) => ({
    ...r,
    override: config.repos[r.name],
  }))
  const state = stateFile ? readChecked(JobStateSchema, stateFile) : undefined
  const members = resolveFleet(config.fleets[job.fleet], repos)
  const result = planJob(job, members, config.policy, state)

  if (metrics) {
    console.log(JSON.stringify(planMetrics(job, bp, config.policy, result)))
    return 0
  }
  console.log(
    `Job ${job.job}: blueprint ${job.blueprint} on fleet ${job.fleet} (${members.length} repos)`,
  )
  if (usesAgent(bp)) {
    console.log(`Agent: ${describeAgent(resolveAgent(job, config.policy))}`)
  } else if (canFix(job, bp, config.policy)) {
    const agent = describeAgent(resolveAgent(job, config.policy))
    console.log(`Agent, only to fix failing CI: ${agent}`)
  }
  if (result.paused) console.log(`⏸ paused: ${result.paused}`)
  for (const d of result.decisions) {
    console.log(
      d.action === "run"
        ? `  run   ${d.repo} (${d.mode})`
        : `  skip  ${d.repo}: ${d.reason}`,
    )
  }
  return 0
}

function run(root: string, jobName: string, args: string[]): number {
  const config = checkedConfig(root)
  const { job, bp } = findJob(config, jobName)
  const repo = path.resolve(flag(args, "--repo") as string)
  const agent = flag(args, "--agent")
  const stage = flag(args, "--stage") as Stage | undefined
  if (args.includes("--stage") && !STAGES.includes(stage as Stage)) {
    throw new Problems([`--stage takes one of ${STAGES.join(", ")}`])
  }
  const out = path.resolve(
    flag(args, "--out") ??
      fs.mkdtempSync(path.join(os.tmpdir(), "fleets-out-")),
  )
  const result = runJob({
    job,
    bp,
    bpDir: config.blueprintDirs[job.blueprint],
    policy: config.policy,
    repo,
    names: [
      ...Object.keys(config.repos),
      ...(config.fleets[job.fleet].match.names ?? []),
    ],
    out,
    setup: flag(args, "--setup"),
    agent,
    env: flags(args, "--env"),
    stage,
    from: flag(args, "--from"),
    failure: flag(args, "--failure"),
    keep: args.includes("--keep"),
    log: console.log,
  })
  const { outcome } = result
  console.log(
    outcome
      ? `${outcome}. Results: ${out}`
      : `${stage} stage done. Pass it on with --from ${out}`,
  )
  return outcome === "check_failed" || outcome === "error" ? 1 : 0
}

function metrics(root: string, jobName: string, resultFile: string): number {
  const config = checkedConfig(root)
  const { job, bp } = findJob(config, jobName)
  const result = readChecked(MinionResultSchema, resultFile)
  console.log(JSON.stringify(runMetrics(job, bp, config.policy, result)))
  return 0
}

function ci(root: string, jobName: string, args: string[]): number {
  const config = checkedConfig(root)
  const { job, bp } = findJob(config, jobName)
  const checksFile = flag(args, "--checks") as string
  const checks = readChecked(ChecksSchema, checksFile)
  const count = (name: string, fallback?: string, whole = false): number => {
    const value = args.includes(name) ? flag(args, name) : fallback
    const shape = whole ? /^\d+$/ : /^\d+(\.\d+)?$/
    return value !== undefined && shape.test(value) ? Number(value) : Number.NaN
  }
  const ageMinutes = count("--age-minutes")
  const fixRoundsUsed = count("--fix-rounds-used", "0", true)
  if (Number.isNaN(ageMinutes) || Number.isNaN(fixRoundsUsed)) {
    console.error(
      "✗ --age-minutes takes a number of 0 or more, --fix-rounds-used a whole one",
    )
    return 1
  }
  const settings = ciPolicy(job, config.policy)
  const verdict = ciVerdict(checks, settings.ignore_checks)
  const action = ciAction(verdict, settings, {
    ageMinutes,
    fixRoundsUsed,
    canFix: canFix(job, bp, config.policy),
  })
  if (args.includes("--metrics")) {
    const repo = flag(args, "--repo") ?? "unknown"
    console.log(JSON.stringify(ciMetrics(job, bp, config.policy, repo, action)))
    return 0
  }
  console.log(JSON.stringify({ ...action, verdict }, null, 2))
  return 0
}

export function main(argv: string[]): number {
  const [command, ...args] = argv
  const root = path.resolve(flag(args, "--config") ?? ".")
  try {
    switch (command) {
      case "init":
        init(path.resolve(args[0] ?? "."))
        return 0
      case "validate":
        return validate(root)
      case "plan": {
        const reposFile = flag(args, "--repos")
        if (!args[0] || !reposFile) {
          console.error("Usage: fleets plan <job> --repos <file>")
          return 1
        }
        return plan(
          root,
          args[0],
          reposFile,
          flag(args, "--state"),
          args.includes("--metrics"),
        )
      }
      case "run": {
        if (!args[0] || !flag(args, "--repo")) {
          console.error("Usage: fleets run <job> --repo <dir>")
          return 1
        }
        return run(root, args[0], args)
      }
      case "metrics": {
        const resultFile = flag(args, "--result")
        if (!args[0] || !resultFile) {
          console.error("Usage: fleets metrics <job> --result <file>")
          return 1
        }
        return metrics(root, args[0], resultFile)
      }
      case "ci": {
        if (
          !args[0] ||
          !flag(args, "--checks") ||
          flag(args, "--age-minutes") === undefined
        ) {
          console.error(
            "Usage: fleets ci <job> --checks <file> --age-minutes <n>",
          )
          return 1
        }
        return ci(root, args[0], args)
      }
      case "status": {
        const out = flag(args, "--out")
        if (args.includes("--check") && !out) {
          console.error("Usage: fleets status --out <file> --check")
          return 1
        }
        return status(root, out && path.resolve(out), args.includes("--check"))
      }
      case "gh-aw": {
        if (!args[0]) {
          console.error("Usage: fleets gh-aw <job> [--out dir]")
          return 1
        }
        const out = path.resolve(flag(args, "--out") ?? ".github/workflows")
        return ghAw(root, args[0], out)
      }
      default:
        console.log(HELP)
        return command ? 1 : 0
    }
  } catch (e) {
    if (e instanceof Problems) {
      for (const p of e.list) console.error(`✗ ${p}`)
      return 1
    }
    const known = e instanceof ConfigError || e instanceof RunError
    console.error(known ? `✗ ${e.message}` : e)
    return 1
  }
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)))
}
