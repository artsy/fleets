import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import yaml from "js-yaml"
import { main } from "../src/cli"
import { BlueprintSchema, JobSchema, PolicySchema } from "../src/config/schema"
import { ghAwProblems, renderGhAw } from "../src/gh-aw/render"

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
    { run: "scripts/check-removals.sh" },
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
    const fm = frontmatter(renderGhAw(job(), bp, policy).content)
    expect(fm.engine).toBe("claude")
    expect(fm.steps[0].uses).toMatch(/^actions\/checkout/)
    expect(fm.steps[1].run).toContain("npx knip --reporter json")
    expect(fm.steps[1].run).toContain(".fleets/candidates")
    const post = fm["post-steps"].map((s: { run?: string }) => s.run)
    expect(post).toContain("scripts/check-removals.sh")
    expect(post).toContain("yarn tsc")
    expect(fm.tools.bash).toEqual(["yarn tsc"])
  })

  it("puts only the agent steps in the prompt", () => {
    const { content } = renderGhAw(job(), bp, policy)
    const body = content.split("---\n").slice(2).join("---\n")
    expect(body).toContain("Remove these.")
    expect(body).toContain(".fleets/candidates")
    expect(body).toContain("at most 2 times")
    expect(body).not.toContain("knip")
  })

  it("has no way to write, even for live jobs", () => {
    const file = renderGhAw(job({ dry_run: false }), bp, policy)
    expect(file.name).toBe("fleets-cleanup-dry-run.md")
    expect(frontmatter(file.content)["safe-outputs"]).toBeUndefined()
    expect(frontmatter(file.content).permissions).toEqual({ contents: "read" })
    expect(file.content).not.toContain("FLEETS_WRITE_TOKEN")
  })

  it("tells the agent the smallest file limit", () => {
    const limited = job({ limits: { max_files: 4 } })
    expect(renderGhAw(limited, bp, policy).content).toContain(
      "Change at most 4 files.",
    )
  })

  it("keeps a run step ending in a comment inside its subshell", () => {
    const commented = BlueprintSchema.parse({
      ...bp,
      steps: [
        { run: "npx knip # find unused", as: "candidates" },
        ...bp.steps.slice(1),
      ],
    })
    const fm = frontmatter(renderGhAw(job(), commented, policy).content)
    expect(fm.steps[1].run).toContain("(\nnpx knip # find unused\n) >")
  })

  it("refuses run steps with placeholders nothing fills in", () => {
    const placeholder = BlueprintSchema.parse({
      ...bp,
      steps: [
        ...bp.steps.slice(0, 3),
        { run: "{repo.verify.test}" },
        { publish: "pr" },
      ],
    })
    expect(ghAwProblems(job(), placeholder, policy)).toEqual([
      'run step "{repo.verify.test}" has a placeholder like {repo.verify.test}, which nothing fills in yet',
    ])
    const shell = BlueprintSchema.parse({
      ...bp,
      steps: [
        ...bp.steps.slice(0, 3),
        { run: `test -n "\${HOME}"` },
        { publish: "pr" },
      ],
    })
    expect(ghAwProblems(job(), shell, policy)).toEqual([])
  })

  it("passes the model to the engine", () => {
    const fm = frontmatter(
      renderGhAw(job({ agent: { model: "m" } }), bp, policy).content,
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

  it("cli writes the dry-run workflow, and refuses a scripts-only blueprint", () => {
    jest.spyOn(console, "log").mockImplementation(() => {})
    const err = jest.spyOn(console, "error").mockImplementation(() => {})
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-"))
    main(["init", dir])
    const out = path.join(dir, "wf")
    // The built-in dead-code blueprint has no agent: plain Actions, not gh-aw.
    expect(
      main(["gh-aw", "weekly-cleanup", "--config", dir, "--out", out]),
    ).toBe(1)
    expect(err.mock.calls[0][0]).toContain("no agent steps")

    fs.mkdirSync(path.join(dir, "blueprints"))
    fs.writeFileSync(
      path.join(dir, "blueprints", "tidy.yml"),
      yaml.dump({
        blueprint: "tidy",
        output: "pr",
        steps: [
          { run: "find" },
          { agent: { instruction: "tidy" } },
          { run: "yarn tsc" },
          { publish: "pr" },
        ],
      }),
    )
    fs.writeFileSync(
      path.join(dir, "jobs", "tidy.yml"),
      yaml.dump({
        job: "tidy",
        blueprint: "tidy",
        fleet: "pilot",
        trigger: { manual: true },
        dry_run: false,
      }),
    )
    expect(main(["gh-aw", "tidy", "--config", dir, "--out", out])).toBe(0)
    expect(fs.readdirSync(out)).toEqual(["fleets-tidy-dry-run.md"])
    jest.restoreAllMocks()
  })
})
