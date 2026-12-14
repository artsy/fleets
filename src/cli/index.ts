#!/usr/bin/env node
import fs from "node:fs"
import path from "node:path"
import { describeAgent, resolveAgent, usesAgent } from "../agents/resolve"
import { configProblems } from "../blueprints/validate"
import { ConfigError, loadConfig } from "../config/load"
import { RepoConfigSchema } from "../config/schema"
import { type Repo, resolveFleet } from "../fleets/resolve"
import { type JobState, planJob } from "../policy/select"

const HELP = `fleets: roll out the same change across many repos

Usage:
  fleets init [dir]                      copy the starter config into dir
  fleets validate [--config dir]         check fleets, blueprints, jobs, policy
  fleets plan <job> --repos <file>       show which repos a job would touch
        [--state <file>] [--config dir]

--repos takes a JSON list of { name, topics, language?, archived?, config? },
where config is the repo's parsed .duchamp.yml. In CI the orchestrator
builds it from the app's installations.`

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
  fs.cpSync(
    path.join(TEMPLATES, "gh-aw"),
    path.join(dir, ".github", "workflows"),
    { recursive: true },
  )
  console.log(
    `Starter config and gh-aw workflows copied to ${dir}. Next: fleets validate`,
  )
}

function validate(root: string): number {
  const config = loadConfig(root)
  const problems = configProblems(config)
  if (problems.length) {
    for (const p of problems) console.error(`✗ ${p}`)
    return 1
  }
  const n = (o: object) => Object.keys(o).length
  console.log(
    `✓ ${n(config.fleets)} fleets, ${n(config.blueprints)} blueprints, ${n(config.jobs)} jobs`,
  )
  return 0
}

function plan(
  root: string,
  jobName: string,
  reposFile: string,
  stateFile?: string,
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
    config: r.config ? RepoConfigSchema.parse(r.config) : undefined,
  }))
  const state = stateFile ? readJson<JobState>(stateFile) : undefined
  const members = resolveFleet(job.fleet, config.fleets[job.fleet], repos)
  const result = planJob(job, members, config.policy, state)

  console.log(
    `Job ${job.job}: blueprint ${job.blueprint} on fleet ${job.fleet} (${members.length} repos)`,
  )
  if (usesAgent(config.blueprints[job.blueprint])) {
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
        return plan(root, args[0], reposFile, flag(args, "--state"))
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
