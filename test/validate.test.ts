import { blueprintProblems } from "../src/blueprints/validate"
import {
  type Blueprint,
  BlueprintSchema,
  PolicySchema,
} from "../src/config/schema"

const policy = PolicySchema.parse({}).policy

const good: Blueprint = {
  blueprint: "dead-code",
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

  it("rejects a comment, which nothing can publish", () => {
    const steps = [{ run: "check" }, { publish: "comment" }]
    expect(BlueprintSchema.safeParse({ blueprint: "b", steps }).success).toBe(
      false,
    )
  })

  it("rejects output, which publish replaced", () => {
    const parsed = BlueprintSchema.safeParse({ ...good, output: "pr" })
    expect(parsed.error?.issues[0]).toMatchObject({
      code: "unrecognized_keys",
      keys: ["output"],
    })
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

describe("blueprintProblems: fix", () => {
  const bp = (steps: object[], fix = true) =>
    BlueprintSchema.parse({
      blueprint: "b",
      ...(fix ? { fix: { instruction: "put back what broke" } } : {}),
      steps,
    })
  const problems = (steps: object[], fix?: boolean) =>
    blueprintProblems(bp(steps, fix), policy).join("\n")
  const check = { run: "check", recheck: true }

  it("accepts a script-only blueprint whose check runs again", () => {
    const steps = [{ run: "find" }, { run: "change" }, check, { publish: "pr" }]
    expect(problems(steps)).toBe("")
  })

  it("rejects a fix that nothing checks before publish", () => {
    const steps = [check, { run: "last" }, { publish: "pr" }]
    expect(problems(steps)).toContain("fix needs recheck: true")
    expect(problems([{ run: "a" }, { publish: "pr" }])).toContain(
      "fix needs recheck: true",
    )
  })

  it("rejects recheck without fix, or next to an agent step", () => {
    expect(problems([check, { publish: "pr" }], false)).toContain(
      "recheck does nothing without fix",
    )
    const agent = { agent: { instruction: "x" } }
    const steps = [{ run: "find" }, agent, check, { publish: "pr" }]
    expect(problems(steps)).toContain("every step after the agent runs again")
    expect(
      problems([{ run: "find" }, agent, { run: "c" }, { publish: "pr" }]),
    ).toBe("")
  })

  it("never runs the finder again", () => {
    const steps = [{ ...check }, { run: "c", recheck: true }, { publish: "pr" }]
    expect(problems(steps)).toContain("step 1 finds the work")
  })

  it("rejects a fix for something that isn't a PR", () => {
    expect(problems([check, { publish: "issue" }])).toContain(
      "fix needs publish: pr",
    )
  })
})
