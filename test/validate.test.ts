import { blueprintProblems } from "../src/blueprints/validate"
import { type Blueprint, PolicySchema } from "../src/config/schema"

const policy = PolicySchema.parse({}).policy

const good: Blueprint = {
  blueprint: "dead-code",
  output: "pr",
  steps: [
    { run: "knip --reporter json", as: "candidates" },
    { agent: { skill: "dead-code", input: "candidates" } },
    { run: "yarn type-check", retry_agent: 2 },
    { publish: "pr" },
  ],
}

describe("blueprintProblems", () => {
  it("accepts run, agent, run, publish", () => {
    expect(blueprintProblems(good, policy)).toEqual([])
  })

  it("accepts a report with no agent step", () => {
    expect(
      blueprintProblems(
        {
          blueprint: "health",
          output: "report",
          steps: [{ run: "collect" }, { publish: "report" }],
        },
        policy,
      ),
    ).toEqual([])
  })

  it("rejects an agent step first", () => {
    const bp = { ...good, steps: [good.steps[1], ...good.steps.slice(2)] }
    expect(blueprintProblems(bp, policy)).toContain(
      "an agent step cannot come first: a run step finds the work",
    )
  })

  it("rejects publishing straight after the agent", () => {
    const bp = { ...good, steps: [good.steps[0], good.steps[1], good.steps[3]] }
    expect(blueprintProblems(bp, policy)).toContain(
      "the step before publish must be a run step that checks the result",
    )
  })

  it("rejects a missing or misplaced publish", () => {
    const bp = { ...good, steps: [good.steps[3], ...good.steps.slice(0, 3)] }
    expect(blueprintProblems(bp, policy)).toContain(
      "needs exactly one publish step, as the last step",
    )
  })

  it("rejects a publish that does not match the output", () => {
    const bp: Blueprint = { ...good, output: "report" }
    expect(blueprintProblems(bp, policy)).toContain(
      'publishes "pr" but declares output "report"',
    )
  })

  it("caps agent retries at the policy maximum", () => {
    const bp: Blueprint = {
      ...good,
      steps: [
        good.steps[0],
        good.steps[1],
        { run: "test", retry_agent: 5 },
        good.steps[3],
      ],
    }
    expect(blueprintProblems(bp, policy)).toContain(
      "step 3: retry_agent 5 exceeds policy max 2",
    )
  })
})
