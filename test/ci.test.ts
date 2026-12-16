import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { ciAction, ciPolicy, ciVerdict } from "../src/ci/verdict"
import { main } from "../src/cli"
import { CiPolicySchema, JobSchema, PolicySchema } from "../src/config/schema"

const ci = CiPolicySchema.parse({})
const run = (
  name: string,
  status: string,
  conclusion: string | null = null,
) => ({
  name,
  status,
  conclusion,
  html_url: `https://ci/${name}`,
})
const status = (context: string, state: string) => ({ context, state })

describe("ciVerdict", () => {
  it("is green when every check run and status passed", () => {
    const v = ciVerdict({
      check_runs: [
        run("lint", "completed", "success"),
        run("e2e", "completed", "skipped"),
      ],
      statuses: [status("ci/circleci: test", "success")],
    })
    expect(v).toEqual({ state: "green", failing: [], pending: [] })
  })

  it("is red when any check failed, even with others still running", () => {
    const v = ciVerdict({
      check_runs: [
        run("lint", "completed", "failure"),
        run("test", "in_progress"),
      ],
      statuses: [status("ci/circleci: build", "error")],
    })
    expect(v.state).toBe("red")
    expect(v.failing.map((c) => c.name)).toEqual(["lint", "ci/circleci: build"])
    expect(v.failing[0].url).toBe("https://ci/lint")
  })

  it("is pending while checks run, and none with no checks", () => {
    expect(ciVerdict({ statuses: [status("ci", "pending")] }).state).toBe(
      "pending",
    )
    expect(ciVerdict({}).state).toBe("none")
  })

  it("leaves out ignored checks", () => {
    const v = ciVerdict(
      { check_runs: [run("preview", "completed", "failure")] },
      ["preview"],
    )
    expect(v.state).toBe("none")
  })

  it("counts cancelled and timed-out runs as failures", () => {
    for (const c of ["cancelled", "timed_out", "action_required"]) {
      expect(ciVerdict({ check_runs: [run("x", "completed", c)] }).state).toBe(
        "red",
      )
    }
  })
})

describe("ciAction", () => {
  const ctx = { ageMinutes: 5, fixRoundsUsed: 0, hasAgent: false }

  it("marks a green PR ready, or keeps it with on_green: keep", () => {
    const green = ciVerdict({ check_runs: [run("a", "completed", "success")] })
    expect(ciAction(green, ci, ctx).action).toBe("ready")
    expect(ciAction(green, { ...ci, on_green: "keep" }, ctx)).toMatchObject({
      action: "keep",
      result: "green",
    })
  })

  it("closes a red PR from a script-only blueprint", () => {
    const red = ciVerdict({ check_runs: [run("lint", "completed", "failure")] })
    expect(ciAction(red, ci, ctx)).toEqual({
      action: "close",
      result: "red",
      reason: "failing: lint",
    })
    expect(ciAction(red, { ...ci, on_red: "keep" }, ctx).action).toBe("keep")
  })

  it("hands a red PR to the agent while fix rounds are left", () => {
    const red = ciVerdict({ check_runs: [run("lint", "completed", "failure")] })
    const agent = { ...ctx, hasAgent: true }
    expect(ciAction(red, ci, agent).action).toBe("fix")
    expect(ciAction(red, ci, { ...agent, fixRoundsUsed: 1 }).action).toBe(
      "close",
    )
  })

  it("waits for running checks, then times out", () => {
    const pending = ciVerdict({ check_runs: [run("test", "queued")] })
    expect(ciAction(pending, ci, ctx)).toMatchObject({
      action: "wait",
      result: "pending",
    })
    expect(ciAction(pending, ci, { ...ctx, ageMinutes: 120 })).toMatchObject({
      action: "close",
      result: "timed_out",
    })
  })

  it("treats a repo with no checks after the grace period as having no CI", () => {
    const none = ciVerdict({})
    expect(ciAction(none, ci, ctx).action).toBe("wait")
    expect(ciAction(none, ci, { ...ctx, ageMinutes: 15 })).toMatchObject({
      action: "ready",
      result: "no_ci",
    })
  })
})

describe("ciPolicy", () => {
  it("applies the job's overrides on top of the policy", () => {
    const policy = PolicySchema.parse({
      policy: { ci: { wait_minutes: 60 } },
    }).policy
    const job = JobSchema.parse({
      job: "j",
      blueprint: "b",
      fleet: "f",
      trigger: { manual: true },
      ci: { on_red: "keep" },
    })
    expect(ciPolicy(job, policy)).toMatchObject({
      wait_minutes: 60,
      on_red: "keep",
      on_green: "ready",
    })
  })
})

describe("fleets ci", () => {
  afterEach(() => jest.restoreAllMocks())

  it("prints the action for a job's PR, and its metric", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-ci-"))
    expect(main(["init", dir])).toBe(0)
    const checks = path.join(dir, "checks.json")
    fs.writeFileSync(
      checks,
      JSON.stringify({ check_runs: [run("lint", "completed", "failure")] }),
    )
    const out: string[] = []
    jest.spyOn(console, "log").mockImplementation((s: string) => {
      out.push(s)
    })
    const jobName = fs
      .readdirSync(path.join(dir, "jobs"))[0]
      .replace(/\.yml$/, "")
    const base = [
      "ci",
      jobName,
      "--checks",
      checks,
      "--age-minutes",
      "3",
      "--config",
      dir,
    ]
    expect(main(base)).toBe(0)
    expect(JSON.parse(out[0])).toMatchObject({
      result: "red",
      verdict: { state: "red" },
    })
    expect(main([...base, "--metrics", "--repo", "web"])).toBe(0)
    const events = JSON.parse(out[1])
    expect(events[0]).toMatchObject({
      name: "fleets.ci",
      tags: { repo: "web", result: "red" },
    })
  })

  it("needs --checks and --age-minutes", () => {
    jest.spyOn(console, "error").mockImplementation(() => {})
    expect(main(["ci", "x"])).toBe(1)
  })
})
