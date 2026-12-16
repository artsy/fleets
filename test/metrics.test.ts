import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { main } from "../src/cli"
import { BlueprintSchema, JobSchema, PolicySchema } from "../src/config/schema"
import { planMetrics, runMetrics } from "../src/metrics/volley"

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
  it("counts one plan and one minion per repo decision", () => {
    const payload = planMetrics(job, bp, policy, {
      job: "weekly-cleanup",
      decisions: [
        { repo: "artsy/force", action: "run", mode: "dry-run" },
        { repo: "artsy/volt", action: "skip", reason: "repo paused" },
        {
          repo: "artsy/eigen",
          action: "skip",
          reason: "1 open PR(s), limit 1",
        },
      ],
    })
    expect(payload.serviceName).toBe("fleets")
    expect(payload.metrics.map((m) => m.name)).toEqual([
      "plans",
      "minions",
      "minions",
      "minions",
    ])
    expect(payload.metrics[1].tags).toEqual([
      "job:weekly-cleanup",
      "blueprint:fleets/dead-code",
      "fleet:pilot",
      "harness:claude-code",
      "model:claude-sonnet-5-5",
      "repo:artsy/force",
      "action:run",
      "mode:dry-run",
      "reason:none",
    ])
    expect(payload.metrics[2].tags).toContain("reason:repo_paused")
    expect(payload.metrics[3].tags).toContain("reason:pr_limit")
  })

  it("reports a run's cost in whole cents, and its spread as histograms", () => {
    const { metrics } = runMetrics(job, bp, policy, {
      repo: "artsy/force",
      outcome: "published",
      durationMs: 90_000,
      costUsd: 0.674,
      turns: 18,
      filesChanged: 4,
    })
    expect(metrics.find((m) => m.name === "cost_cents")).toMatchObject({
      type: "incrementBy",
      value: 67,
    })
    expect(metrics.map((m) => `${m.type}:${m.name}`)).toEqual([
      "increment:runs",
      "histogram:duration_ms",
      "incrementBy:cost_cents",
      "histogram:cost_usd",
      "histogram:turns",
      "incrementBy:files_changed",
    ])
    expect(metrics[0].tags).toContain("outcome:published")
  })

  it("tags script-only blueprints with no agent", () => {
    const script = BlueprintSchema.parse({
      blueprint: "bump",
      output: "pr",
      steps: [{ run: "bump" }, { publish: "pr" }],
    })
    const { metrics } = runMetrics(job, script, policy, {
      repo: "artsy/force",
      outcome: "no_change",
      durationMs: 1000,
    })
    expect(metrics[0].tags).toContain("harness:none")
    expect(metrics.map((m) => m.name)).toEqual(["runs", "duration_ms"])
  })

  it("cli prints payloads for a plan and for a run result", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {})
    const err = jest.spyOn(console, "error").mockImplementation(() => {})
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-"))
    main(["init", dir])
    const repos = path.join(dir, "repos.json")
    fs.writeFileSync(
      repos,
      JSON.stringify([{ name: "artsy/force", topics: ["fleets-pilot"] }]),
    )
    log.mockClear()
    expect(
      main([
        "plan",
        "repo-health",
        "--repos",
        repos,
        "--config",
        dir,
        "--metrics",
      ]),
    ).toBe(0)
    expect(JSON.parse(log.mock.calls[0][0]).serviceName).toBe("fleets")

    const result = path.join(dir, "result.json")
    fs.writeFileSync(
      result,
      JSON.stringify({ repo: "artsy/force", outcome: "nope" }),
    )
    expect(
      main(["metrics", "repo-health", "--result", result, "--config", dir]),
    ).toBe(1)
    expect(err.mock.calls[0][0]).toContain("outcome")

    fs.writeFileSync(
      result,
      JSON.stringify({
        repo: "artsy/force",
        outcome: "dry_run",
        durationMs: 5,
      }),
    )
    log.mockClear()
    expect(
      main(["metrics", "repo-health", "--result", result, "--config", dir]),
    ).toBe(0)
    expect(JSON.parse(log.mock.calls[0][0]).metrics[0].name).toBe("runs")
    jest.restoreAllMocks()
  })
})
