import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import yaml from "js-yaml"
import { main } from "../src/cli"
import { BlueprintSchema, JobSchema, PolicySchema } from "../src/config/schema"
import { ghAwProblems, ghAwWorkflows, renderGhAw } from "../src/gh-aw/render"

const policy = PolicySchema.parse({
  policy: { agent: { harness: "claude-code" } },
}).policy

const bp = BlueprintSchema.parse({
  blueprint: "dead-code",
  output: "pr",
  steps: [
    { run: "npx knip --reporter json", as: "candidates" },
    {
      agent: {
        instruction: "Remove these.",
        input: "candidates",
        max_files: 10,
      },
    },
    { run: "fleets-check removals-only" },
    { run: "yarn tsc", retry_agent: 2 },
    { publish: "pr" },
  ],
})

const job = (extra: object = {}) =>
  JobSchema.parse({
    job: "cleanup",
    blueprint: "dead-code",
    fleet: "all",
    trigger: { manual: true },
    ...extra,
  })

// biome-ignore lint/suspicious/noExplicitAny: parsed YAML in assertions
type Yaml = Record<string, any>

function frontmatter(content: string): Yaml {
  return yaml.load(content.split("---\n")[1]) as Yaml
}

describe("gh-aw", () => {
  it("keeps run steps as Actions steps around the agent", () => {
    const fm = frontmatter(renderGhAw(job(), bp, policy, "live").content)
    expect(fm.engine).toBe("claude")
    expect(fm.steps[0].uses).toMatch(/^actions\/checkout/)
    expect(fm.steps[1].run).toContain("npx knip --reporter json")
    expect(fm.steps[1].run).toContain(".fleets/candidates")
    const post = fm["post-steps"].map((s: { run?: string }) => s.run)
    expect(post).toContain("fleets-check removals-only")
    expect(post).toContain("yarn tsc")
    expect(fm.tools.bash).toEqual(["yarn tsc"])
  })

  it("puts only the agent steps in the prompt", () => {
    const { content } = renderGhAw(job(), bp, policy, "live")
    const body = content.split("---\n").slice(2).join("---\n")
    expect(body).toContain("Remove these.")
    expect(body).toContain(".fleets/candidates")
    expect(body).toContain("at most 2 times")
    expect(body).not.toContain("knip")
  })

  it("writes only through a draft PR in live mode, capped by max_files", () => {
    const fm = frontmatter(
      renderGhAw(job({ limits: { max_files: 4 } }), bp, policy, "live").content,
    )
    expect(fm["safe-outputs"]["require-agent-success"]).toBe(true)
    const pr = fm["safe-outputs"]["create-pull-request"]
    expect(pr.draft).toBe(true)
    expect(pr.max).toBe(1)
    expect(pr["max-patch-files"]).toBe(4)
    expect(pr["excluded-files"]).toEqual([".fleets/**"])
    expect(fm.permissions).toEqual({ contents: "read" })
  })

  it("gives a dry run no way to write", () => {
    const file = renderGhAw(job(), bp, policy, "dry-run")
    expect(file.name).toBe("fleets-cleanup-dry-run.md")
    expect(frontmatter(file.content)["safe-outputs"]).toBeUndefined()
  })

  it("writes the live workflow only for live jobs", () => {
    expect(ghAwWorkflows(job(), bp, policy).map((f) => f.mode)).toEqual([
      "dry-run",
    ])
    expect(
      ghAwWorkflows(job({ dry_run: false }), bp, policy).map((f) => f.mode),
    ).toEqual(["dry-run", "live"])
  })

  it("passes the model to the engine", () => {
    const fm = frontmatter(
      renderGhAw(job({ agent: { model: "m" } }), bp, policy, "dry-run").content,
    )
    expect(fm.engine).toEqual({ id: "claude", model: "m" })
  })

  it("refuses what gh-aw can't run", () => {
    const script = BlueprintSchema.parse({
      blueprint: "bump",
      output: "pr",
      steps: [{ run: "bump" }, { publish: "pr" }],
    })
    expect(ghAwProblems(job(), script, policy)[0]).toContain(
      "plain GitHub Actions",
    )
    expect(
      ghAwProblems(job({ agent: { harness: "opencode" } }), bp, policy)[0],
    ).toContain('harness "opencode"')
    expect(
      ghAwProblems(
        job({ agent: { base_url_env: "LITELLM_BASE_URL" } }),
        bp,
        policy,
      ),
    ).toContain(
      "gateway settings (base_url_env, api_key_env) aren't supported on gh-aw yet",
    )
    expect(ghAwProblems(job(), bp, policy)).toEqual([])
  })

  it("cli writes the workflows for a starter job", () => {
    jest.spyOn(console, "log").mockImplementation(() => {})
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-"))
    main(["init", dir])
    const out = path.join(dir, "wf")
    expect(
      main(["gh-aw", "weekly-cleanup", "--config", dir, "--out", out]),
    ).toBe(0)
    expect(fs.readdirSync(out)).toEqual(["fleets-weekly-cleanup-dry-run.md"])
    jest.restoreAllMocks()
  })
})
