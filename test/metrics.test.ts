import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { main } from "../src/cli"
import { BlueprintSchema, JobSchema, PolicySchema } from "../src/config/schema"
import { planMetrics, runMetrics } from "../src/metrics/events"

const policy = PolicySchema.parse({
  policy: { agent: { harness: "claude-code", model: "claude-sonnet-5-5" } },
}).policy
const job = JobSchema.parse({
  job: "weekly-cleanup",
  blueprint: "fleets/dead-code",
  fleet: "pilot",
  trigger: { manual: true },
})
const bp = BlueprintSchema.parse({
  blueprint: "dead-code",
  output: "pr",
  steps: [
    { run: "find" },
    { agent: { instruction: "x" } },
    { run: "check" },
    { publish: "pr" },
  ],
})

describe("metrics", () => {
  afterEach(() => jest.restoreAllMocks())

  it("counts one plan and one minion per repo decision", () => {
    const events = planMetrics(job, bp, policy, {
      job: "weekly-cleanup",
      decisions: [
        { repo: "my-org/web", action: "run", mode: "dry-run" },
        {
          repo: "my-org/admin",
          action: "skip",
          code: "repo_paused",
          reason: "repo paused",
        },
      ],
    })
    expect(events.map((e) => e.name)).toEqual([
      "fleets.plans",
      "fleets.minions",
      "fleets.minions",
    ])
    expect(events[1]).toEqual({
      name: "fleets.minions",
      type: "count",
      value: 1,
      tags: {
        job: "weekly-cleanup",
        blueprint: "fleets/dead-code",
        fleet: "pilot",
        harness: "claude-code",
        model: "claude-sonnet-5-5",
        repo: "my-org/web",
        action: "run",
        mode: "dry-run",
        reason: "none",
      },
    })
    expect(events[2].tags.reason).toBe("repo_paused")
  })

  it("gives counts for totals and distributions for spread", () => {
    const events = runMetrics(job, bp, policy, {
      repo: "my-org/web",
      outcome: "published",
      durationMs: 90_000,
      costUsd: 0.674,
      turns: 18,
      filesChanged: 4,
    })
    expect(events.map((e) => `${e.type}:${e.name}:${e.value}`)).toEqual([
      "count:fleets.runs:1",
      "distribution:fleets.duration_ms:90000",
      "count:fleets.cost_usd:0.674",
      "distribution:fleets.cost_per_run_usd:0.674",
      "distribution:fleets.turns:18",
      "count:fleets.files_changed:4",
    ])
    expect(events[0].tags.repo).toBe("my-org/web")
    expect(events[1].tags.repo).toBeUndefined()
  })

  it("leaves out unknown (null) fields and refuses bad ones", () => {
    const events = runMetrics(job, bp, policy, {
      repo: "my-org/web",
      outcome: "error",
      durationMs: 10,
      costUsd: null,
    })
    expect(events.map((e) => e.name)).toEqual([
      "fleets.runs",
      "fleets.duration_ms",
    ])
    expect(() =>
      runMetrics(job, bp, policy, {
        repo: "my-org/web",
        outcome: "error",
        durationMs: 10,
        // @ts-expect-error a string from a sloppy runner
        turns: "18",
      }),
    ).toThrow()
  })

  it("tags script-only blueprints with no agent", () => {
    const script = BlueprintSchema.parse({
      blueprint: "bump",
      output: "pr",
      steps: [{ run: "bump" }, { publish: "pr" }],
    })
    const [runs] = runMetrics(job, script, policy, {
      repo: "my-org/web",
      outcome: "no_change",
      durationMs: 1000,
    })
    expect(runs.tags.harness).toBe("none")
  })

  it("cli prints events for a plan and for a run result", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {})
    const err = jest.spyOn(console, "error").mockImplementation(() => {})
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-"))
    main(["init", dir])
    const repos = path.join(dir, "repos.json")
    fs.writeFileSync(
      repos,
      JSON.stringify([{ name: "my-org/web", topics: ["fleets-pilot"] }]),
    )
    log.mockClear()
    const plan = ["plan", "weekly-cleanup", "--repos", repos, "--config", dir]
    expect(main([...plan, "--metrics"])).toBe(0)
    expect(JSON.parse(log.mock.calls[0][0])[0].name).toBe("fleets.plans")

    const result = path.join(dir, "result.json")
    const metrics = ["metrics", "weekly-cleanup", "--result", result]
    fs.writeFileSync(result, JSON.stringify({ repo: "a", outcome: "nope" }))
    expect(main([...metrics, "--config", dir])).toBe(1)
    expect(err.mock.calls.map((c) => c[0]).join("\n")).toContain("outcome")

    fs.writeFileSync(
      result,
      JSON.stringify({
        repo: "my-org/web",
        outcome: "dry_run",
        durationMs: 5,
      }),
    )
    log.mockClear()
    expect(main([...metrics, "--config", dir])).toBe(0)
    expect(JSON.parse(log.mock.calls[0][0])[0].name).toBe("fleets.runs")
  })
})
