import {
  JobSchema,
  PolicySchema,
  RepoOverrideSchema,
} from "../src/config/schema"
import type { Repo } from "../src/fleets/resolve"
import { planJob } from "../src/policy/select"

const policy = PolicySchema.parse({}).policy
const now = new Date("2026-12-14T09:00:00Z")
const longAgo = "2026-10-01"

const job = JobSchema.parse({
  job: "weekly-cleanup",
  blueprint: "fleets/dead-code",
  fleet: "frontend",
  trigger: { schedule: "weekly" },
  dry_run: false,
})

const repos: Repo[] = [
  { name: "artsy/force", topics: [] },
  {
    name: "artsy/volt",
    topics: [],
    override: RepoOverrideSchema.parse({ pause: true }),
  },
  {
    name: "artsy/palette",
    topics: [],
    override: RepoOverrideSchema.parse({
      jobs: { "weekly-cleanup": { enabled: false } },
    }),
  },
]

describe("planJob", () => {
  it("runs live once the dry-run period is over, skipping paused repos", () => {
    const plan = planJob(
      job,
      repos,
      policy,
      { firstEnabled: longAgo, repos: {} },
      now,
    )
    expect(plan.decisions).toEqual([
      { repo: "artsy/force", action: "run", mode: "live" },
      { repo: "artsy/volt", action: "skip", reason: "repo paused" },
      { repo: "artsy/palette", action: "skip", reason: "job off for repo" },
    ])
  })

  it("stays in dry run for new jobs", () => {
    const plan = planJob(
      job,
      repos.slice(0, 1),
      policy,
      { firstEnabled: "2026-12-10", repos: {} },
      now,
    )
    expect(plan.decisions[0]).toEqual({
      repo: "artsy/force",
      action: "run",
      mode: "dry-run",
    })
  })

  it("stays in dry run when the job says so", () => {
    const dry = { ...job, dry_run: true }
    const plan = planJob(
      dry,
      repos.slice(0, 1),
      policy,
      { firstEnabled: longAgo, repos: {} },
      now,
    )
    expect(plan.decisions[0]).toMatchObject({ mode: "dry-run" })
  })

  it("skips repos at the open PR limit", () => {
    const state = {
      firstEnabled: longAgo,
      repos: { "artsy/force": { openPrs: 1, merged: 3, closedUnmerged: 0 } },
    }
    const plan = planJob(job, repos.slice(0, 1), policy, state, now)
    expect(plan.decisions[0]).toEqual({
      repo: "artsy/force",
      action: "skip",
      reason: "1 open PR(s), limit 1",
    })
  })

  it("auto-pauses a job with a low merge rate", () => {
    const state = {
      firstEnabled: longAgo,
      repos: { "artsy/force": { openPrs: 0, merged: 3, closedUnmerged: 9 } },
    }
    const plan = planJob(job, repos.slice(0, 1), policy, state, now)
    expect(plan.paused).toMatch(/merge rate 25% over 12 PRs/)
    expect(plan.decisions[0]).toMatchObject({ action: "skip" })
  })
})
