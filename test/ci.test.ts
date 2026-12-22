import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { ciAction, ciPolicy, ciProblems, ciVerdict } from "../src/ci/verdict"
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
  const ctx = { ageMinutes: 5, fixRoundsUsed: 0, canFix: false }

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
    const agent = { ...ctx, canFix: true }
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

describe("ciAction: a fix with no checks", () => {
  it("waits past no_checks_minutes, then times out, never green", () => {
    const none = ciVerdict({})
    const ctx = { fixRoundsUsed: 1, canFix: true }
    // fix_rounds: 2, so a round is left: a timeout still isn't the agent's.
    const two = { ...ci, fix_rounds: 2 }
    expect(ciAction(none, two, { ...ctx, ageMinutes: 119 })).toMatchObject({
      action: "wait",
      result: "pending",
    })
    expect(ciAction(none, two, { ...ctx, ageMinutes: 120 })).toEqual({
      action: "close",
      result: "timed_out",
      reason: "no checks on the fix after 120 minutes",
    })
    expect(
      ciAction(none, { ...ci, on_red: "keep" }, { ...ctx, ageMinutes: 120 })
        .action,
    ).toBe("keep")
  })
})

describe("ciVerdict: skipped checks", () => {
  it("is skipped when every check was skipped, and never hands it over", () => {
    const v = ciVerdict({ check_runs: [run("test", "completed", "skipped")] })
    expect(v.state).toBe("skipped")
    const ctx = { fixRoundsUsed: 0, canFix: false }
    expect(ciAction(v, ci, { ...ctx, ageMinutes: 30 }).action).toBe("wait")
    expect(ciAction(v, ci, { ...ctx, ageMinutes: 120 })).toMatchObject({
      action: "close",
      result: "timed_out",
    })
  })
})

describe("ciAction: timeouts", () => {
  it("never hands a timeout to the agent", () => {
    const pending = ciVerdict({ check_runs: [run("test", "queued")] })
    const a = ciAction(pending, ci, {
      ageMinutes: 200,
      fixRoundsUsed: 0,
      canFix: true,
    })
    expect(a).toMatchObject({ action: "close", result: "timed_out" })
  })
})

describe("ciPolicy: jobs only tighten", () => {
  const strict = PolicySchema.parse({
    policy: {
      ci: {
        wait_minutes: 60,
        no_checks_minutes: 20,
        fix_rounds: 1,
        on_green: "keep",
        on_red: "close",
        ignore_checks: ["preview", "deploy"],
      },
    },
  }).policy
  const jobWith = (c: object) =>
    JobSchema.parse({
      job: "j",
      blueprint: "b",
      fleet: "f",
      trigger: { manual: true },
      ci: c,
    })

  it("ignores a job's attempt to loosen any setting, and reports it", () => {
    const loose = jobWith({
      wait_minutes: 600,
      no_checks_minutes: 0,
      fix_rounds: 5,
      on_green: "ready",
      on_red: "keep",
      ignore_checks: ["test", "preview"],
    })
    expect(ciPolicy(loose, strict)).toEqual({
      wait_minutes: 60,
      no_checks_minutes: 20,
      fix_rounds: 1,
      on_green: "keep",
      on_red: "close",
      ignore_checks: ["preview"],
    })
    expect(ciProblems(loose, strict)).toEqual([
      "job j: ci.wait_minutes is looser than policy",
      "job j: ci.no_checks_minutes is looser than policy",
      "job j: ci.fix_rounds is looser than policy",
      "job j: ci.on_green is looser than policy",
      "job j: ci.on_red is looser than policy",
      "job j: ci.ignore_checks (test) is looser than policy",
    ])
  })

  it("lets a job tighten", () => {
    const lax = PolicySchema.parse({
      policy: { ci: { on_red: "keep" } },
    }).policy
    const tight = jobWith({
      wait_minutes: 30,
      on_red: "close",
      on_green: "keep",
    })
    expect(ciProblems(tight, lax)).toEqual([])
    expect(ciPolicy(tight, lax)).toMatchObject({
      wait_minutes: 30,
      on_red: "close",
      on_green: "keep",
    })
  })
})

describe("fleets validate: ci.fix_rounds", () => {
  afterEach(() => jest.restoreAllMocks())

  it("reports policy ci.fix_rounds above max_retry_rounds", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-ci-"))
    jest.spyOn(console, "log").mockImplementation(() => {})
    const errors: string[] = []
    jest.spyOn(console, "error").mockImplementation((s: string) => {
      errors.push(s)
    })
    expect(main(["init", dir])).toBe(0)
    fs.writeFileSync(
      path.join(dir, "policy.yml"),
      "policy:\n  max_retry_rounds: 1\n  ci:\n    fix_rounds: 3\n  agent:\n    harness: claude-code\n",
    )
    expect(main(["validate", "--config", dir])).toBe(1)
    expect(errors.join("\n")).toContain(
      "ci.fix_rounds 3 exceeds max_retry_rounds 1",
    )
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
      ci: { on_green: "keep" },
    })
    expect(ciPolicy(job, policy)).toMatchObject({
      wait_minutes: 60,
      on_red: "close",
      on_green: "keep",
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

  it("refuses a negative or missing number", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-ci-"))
    jest.spyOn(console, "log").mockImplementation(() => {})
    jest.spyOn(console, "error").mockImplementation(() => {})
    expect(main(["init", dir])).toBe(0)
    const checks = path.join(dir, "checks.json")
    fs.writeFileSync(checks, "{}")
    const base = ["ci", "weekly-cleanup", "--checks", checks, "--config", dir]
    expect(main([...base, "--age-minutes", "-3"])).toBe(1)
    expect(main([...base, "--age-minutes", "3", "--fix-rounds-used"])).toBe(1)
    expect(
      main([...base, "--age-minutes", "3", "--fix-rounds-used", "1.5"]),
    ).toBe(1)
    expect(main([...base, "--age-minutes", "3"])).toBe(0)
  })

  it("needs --checks and --age-minutes", () => {
    jest.spyOn(console, "error").mockImplementation(() => {})
    expect(main(["ci", "x"])).toBe(1)
  })
})

describe("a script-only job whose CI failures an agent may fix", () => {
  afterEach(() => jest.restoreAllMocks())

  it("answers fix, and says everywhere that an agent may run", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-fix-"))
    const write = (file: string, text: string) => {
      fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true })
      fs.writeFileSync(path.join(dir, file), text)
    }
    write("fleets.yml", "fleets:\n  f:\n    match: { all: true }\n")
    write("policy.yml", "policy:\n  agent: { harness: any, model: m }\n")
    write(
      "blueprints/tidy.yml",
      "blueprint: tidy\nfix: { instruction: put it back }\nsteps:\n  - run: tidy\n  - run: check\n    recheck: true\n  - publish: pr\n",
    )
    write(
      "jobs/tidy.yml",
      "job: tidy\nblueprint: tidy\nfleet: f\ntrigger: { manual: true }\n",
    )
    write("repos.json", '[{ "name": "web", "topics": [] }]')
    write(
      "red.json",
      JSON.stringify({ check_runs: [run("lint", "completed", "failure")] }),
    )
    const out: string[] = []
    jest.spyOn(console, "log").mockImplementation((s: string) => {
      out.push(s)
    })
    const config = ["--config", dir]
    const checks = [
      "--checks",
      path.join(dir, "red.json"),
      "--age-minutes",
      "3",
    ]
    main(["ci", "tidy", ...checks, ...config])
    main(["ci", "tidy", ...checks, "--metrics", ...config])
    main(["ci", "tidy", ...checks, "--fix-rounds-used", "1", ...config])
    expect(JSON.parse(out[0]).action).toBe("fix")
    expect(JSON.parse(out[1])[0].tags).toMatchObject({
      action: "fix",
      harness: "any",
      model: "m",
    })
    expect(JSON.parse(out[2]).action).toBe("close")
    main(["plan", "tidy", "--repos", path.join(dir, "repos.json"), ...config])
    main(["status", ...config])
    const text = out.join("\n")
    expect(text).toContain("Agent, only to fix failing CI: any, model m")
    expect(text).toContain("| only to fix failing CI: any, model m |")
  })
})
