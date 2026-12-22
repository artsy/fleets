import { canFix, describeAgent, resolveAgent } from "../src/agents/resolve"
import { configProblems } from "../src/blueprints/validate"
import type { Config } from "../src/config/load"
import { BlueprintSchema, JobSchema, PolicySchema } from "../src/config/schema"

const policyWith = (agent: object) =>
  PolicySchema.parse({ policy: { agent } }).policy

const job = JobSchema.parse({
  job: "cleanup",
  blueprint: "dead-code",
  fleet: "all",
  trigger: { manual: true },
})

const bp = BlueprintSchema.parse({
  blueprint: "dead-code",
  steps: [
    { run: "find" },
    { agent: { instruction: "remove" } },
    { run: "check" },
    { publish: "pr" },
  ],
})

const config = (policy: ReturnType<typeof policyWith>, j = job): Config => ({
  root: ".",
  fleets: { all: { match: { all: true }, exclude: [] } },
  repos: {},
  blueprintDirs: {},
  blueprints: { "dead-code": bp },
  jobs: { [j.job]: j },
  policy,
})

describe("agents", () => {
  it("lets a job override the policy's agent field by field", () => {
    const policy = policyWith({ harness: "claude-code", model: "a" })
    const own = { ...job, agent: { harness: "opencode" } }
    expect(resolveAgent(own, policy)).toEqual({
      harness: "opencode",
      model: "a",
    })
  })

  it("describes the agent for plans", () => {
    expect(
      describeAgent({
        harness: "codex",
        model: "gpt-x",
        base_url_env: "LITELLM_BASE_URL",
      }),
    ).toBe("codex, model gpt-x, via $LITELLM_BASE_URL")
    expect(describeAgent({})).toBe("none")
  })

  it("requires a harness for jobs whose blueprint has agent steps", () => {
    expect(configProblems(config(policyWith({})))).toEqual([
      "job cleanup: blueprint has agent steps but no agent harness is set in the job or policy",
    ])
    expect(configProblems(config(policyWith({ harness: "codex" })))).toEqual([])
  })

  it("keeps model names out of blueprints", () => {
    const withModel = {
      blueprint: "x",
      steps: [
        { run: "find" },
        { agent: { instruction: "do", model: "some-model" } },
        { run: "check" },
        { publish: "pr" },
      ],
    }
    expect(BlueprintSchema.safeParse(withModel).success).toBe(false)
  })
})

describe("canFix", () => {
  const steps = [
    { run: "find" },
    { run: "check", recheck: true },
    { publish: "pr" },
  ]
  const scripts = BlueprintSchema.parse({
    blueprint: "b",
    steps: steps.map(({ recheck: _, ...s }: { recheck?: boolean }) => s),
  })
  const withFix = BlueprintSchema.parse({
    blueprint: "b",
    fix: { instruction: "x" },
    steps,
  })
  const agent = policyWith({ harness: "any" })

  it("needs a blueprint that allows it and an agent to run", () => {
    expect(canFix(job, bp, agent)).toBe(true)
    expect(canFix(job, withFix, agent)).toBe(true)
    expect(canFix(job, scripts, agent)).toBe(false)
    expect(canFix(job, withFix, policyWith({}))).toBe(false)
  })
})
