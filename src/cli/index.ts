#!/usr/bin/env node
import fs from "node:fs"
import path from "node:path"
import { describeAgent, resolveAgent, usesAgent } from "../agents/resolve"
import { configProblems } from "../blueprints/validate"
import { ChecksSchema, ciAction, ciPolicy, ciVerdict } from "../ci/verdict"
import { ConfigError, loadConfig } from "../config/load"
import { type Repo, resolveFleet } from "../fleets/resolve"
import { ghAwProblems, ghAwWorkflows } from "../gh-aw/render"
import {
  ciMetrics,
  MinionResultSchema,
  planMetrics,
  runMetrics,
} from "../metrics/events"
import { type JobState, planJob } from "../policy/select"
import { renderStatus } from "../status/render"

const HELP = `fleets: roll out the same change across many repos

Usage:
  fleets init [dir]                      copy the starter config into dir
  fleets validate [--config dir]         check fleets, blueprints, jobs, policy
  fleets plan <job> --repos <file>       show which repos a job would touch
        [--state <file>] [--config dir]
        [--metrics]                      print the plan as metric events (JSON)
  fleets metrics <job> --result <file>   a minion's result as metric events
        [--config dir]
  fleets ci <job> --checks <file>         what to do with a PR, given its checks
        --age-minutes <n>                minutes since the PR's last push
        [--fix-rounds-used <n>] [--repo name] [--metrics] [--config dir]
  fleets status [--out file] [--check]   overview of fleets, jobs and agents
        [--config dir]
  fleets gh-aw <job> [--out dir]         write the job's gh-aw minion workflows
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

function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T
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
  const config = loadConfig(root)
  const problems = configProblems(config)
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`)
    return 1
  }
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
  const config = loadConfig(root)
  const problems = configProblems(config)
  const job = config.jobs[jobName]
  if (!problems.length && !job) {
    problems.push(
      `unknown job "${jobName}". Jobs: ${Object.keys(config.jobs).join(", ")}`,
    )
  }
  if (!problems.length) {
    const bp = config.blueprints[job.blueprint]
    problems.push(
      ...ghAwProblems(job, bp, config.policy).map(
        (p) => `job ${jobName}: ${p}`,
      ),
    )
  }
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`)
    return 1
  }
  fs.mkdirSync(out, { recursive: true })
  for (const file of ghAwWorkflows(
    job,
    config.blueprints[job.blueprint],
    config.policy,
  )) {
    fs.writeFileSync(path.join(out, file.name), file.content)
    console.log(`wrote ${path.join(out, file.name)} (${file.mode})`)
  }
  console.log("Next: gh aw compile")
  return 0
}

function validate(root: string): number {
  const config = loadConfig(root)
  const problems = configProblems(config)
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`)
    return 1
  }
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
  const config = loadConfig(root)
  const problems = configProblems(config)
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`)
    return 1
  }
  const job = config.jobs[jobName]
  if (!job) {
    console.error(
      `✗ unknown job "${jobName}". Jobs: ${Object.keys(config.jobs).join(", ")}`,
    )
    return 1
  }
  const repos = readJson<Repo[]>(reposFile).map((r) => ({
    ...r,
    override: config.repos[r.name],
  }))
  const state = stateFile ? readJson<JobState>(stateFile) : undefined
  const members = resolveFleet(config.fleets[job.fleet], repos)
  const result = planJob(job, members, config.policy, state)
  const bp = config.blueprints[job.blueprint]

  if (metrics) {
    console.log(JSON.stringify(planMetrics(job, bp, config.policy, result)))
    return 0
  }
  console.log(
    `Job ${job.job}: blueprint ${job.blueprint} on fleet ${job.fleet} (${members.length} repos)`,
  )
  if (usesAgent(bp)) {
    console.log(`Agent: ${describeAgent(resolveAgent(job, config.policy))}`)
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

function metrics(root: string, jobName: string, resultFile: string): number {
  const config = loadConfig(root)
  const problems = configProblems(config)
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`)
    return 1
  }
  const job = config.jobs[jobName]
  if (!job) {
    console.error(`✗ unknown job "${jobName}"`)
    return 1
  }
  const parsed = MinionResultSchema.safeParse(readJson<unknown>(resultFile))
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      console.error(
        `✗ ${resultFile}: ${issue.path.join(".")}: ${issue.message}`,
      )
    }
    return 1
  }
  const bp = config.blueprints[job.blueprint]
  console.log(JSON.stringify(runMetrics(job, bp, config.policy, parsed.data)))
  return 0
}

function ci(root: string, jobName: string, args: string[]): number {
  const config = loadConfig(root)
  const problems = configProblems(config)
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`)
    return 1
  }
  const job = config.jobs[jobName]
  if (!job) {
    console.error(`✗ unknown job "${jobName}"`)
    return 1
  }
  const checksFile = flag(args, "--checks") as string
  const parsed = ChecksSchema.safeParse(readJson<unknown>(checksFile))
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      console.error(
        `✗ ${checksFile}: ${issue.path.join(".")}: ${issue.message}`,
      )
    }
    return 1
  }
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
  const bp = config.blueprints[job.blueprint]
  const settings = ciPolicy(job, config.policy)
  const verdict = ciVerdict(parsed.data, settings.ignore_checks)
  const action = ciAction(verdict, settings, {
    ageMinutes,
    fixRoundsUsed,
    hasAgent: bp ? usesAgent(bp) : false,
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
    console.error(e instanceof ConfigError ? `✗ ${e.message}` : e)
    return 1
  }
}

if (require.main === module) {
  process.exit(main(process.argv.slice(2)))
}
