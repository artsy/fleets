import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { BlueprintSchema, JobSchema, PolicySchema } from "../src/config/schema"
import { MinionResultSchema } from "../src/metrics/events"
import { type RunOptions, runJob } from "../src/run/run"
import type { Stage } from "../src/run/stages"

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "fleets-stages-"))
const git = (cwd: string, ...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
    cwd,
    encoding: "utf8",
  })

function repo(): string {
  const dir = tmp()
  git(dir, "init", "-q")
  fs.writeFileSync(path.join(dir, "a.txt"), "old\n")
  fs.writeFileSync(path.join(dir, "b.txt"), "old\n")
  git(dir, "add", "-A")
  git(dir, "commit", "-qm", "one")
  return dir
}

const policy = PolicySchema.parse({
  policy: { agent: { harness: "any", api_key_env: "TEST_KEY" } },
}).policy

const STEPS = [
  { run: "echo a.txt", as: "todo" },
  { agent: { instruction: "do it", input: "todo" } },
  { run: 'grep -q new "$(cat .fleets/todo)"' },
  { publish: "pr" },
]
const AGENT = "echo new > a.txt; echo why > .fleets/pr-body.md"

/** One run in stages. Each stage starts from the one before. */
function staged(steps: object[] = STEPS, agent = AGENT) {
  const dir = repo()
  const lines: string[] = []
  const go = (stage: Stage, from?: string, extra: Partial<RunOptions> = {}) => {
    const out = path.join(tmp(), "out")
    const result = runJob({
      job: JobSchema.parse({
        job: "j",
        blueprint: "b",
        fleet: "f",
        trigger: { manual: true },
      }),
      bp: BlueprintSchema.parse({ blueprint: "b", steps }),
      bpDir: "/bp",
      policy,
      repo: dir,
      out,
      stage,
      from,
      agent: stage === "agent" ? agent : undefined,
      log: (l) => lines.push(l),
      ...extra,
    })
    const read = (f: string) => fs.readFileSync(path.join(out, f), "utf8")
    return { ...result, out, read }
  }
  return { dir, go, lines }
}

describe("fleets run --stage", () => {
  afterEach(() => {
    delete process.env.TEST_KEY
  })

  it("gives the same result as a whole run", () => {
    const { go } = staged()
    const find = go("find")
    expect(find.outcome).toBeUndefined()
    expect(fs.existsSync(path.join(find.out, "result.json"))).toBe(false)
    const agent = go("agent", find.out)
    expect(agent.outcome).toBeUndefined()
    const check = go("check", agent.out)
    expect(check).toMatchObject({ outcome: "dry_run", filesChanged: 1 })
    expect(check.read("change.diff")).toContain("-old\n+new")
    expect(check.read("pr-body.md")).toBe("why\n")
    expect(check.durationMs).toBeGreaterThanOrEqual(agent.durationMs)
    const saved = JSON.parse(check.read("result.json"))
    expect(MinionResultSchema.safeParse(saved).success).toBe(true)
  })

  it("passes a finished run on without running anything", () => {
    const nothing = staged([{ run: "true", as: "todo" }, ...STEPS.slice(1)])
    const find = nothing.go("find")
    expect(find.outcome).toBe("no_change")
    const agent = nothing.go("agent", find.out, { agent: "exit 9" })
    expect(agent.outcome).toBe("no_change")
    expect(nothing.go("check", agent.out).outcome).toBe("no_change")

    const skip = staged(STEPS, "echo no need > .fleets/skip.md")
    const skipped = skip.go("agent", skip.go("find").out)
    const last = skip.go("check", skipped.out)
    expect(last.outcome).toBe("skipped_by_agent")
    expect(last.read("notes/skip.md")).toBe("no need\n")
    expect(JSON.parse(last.read("result.json")).outcome).toBe(
      "skipped_by_agent",
    )
  })

  it("fails the check stage when a check fails, with no more tries", () => {
    const steps = [
      ...STEPS.slice(0, 2),
      { run: "exit 1", retry_agent: 2 },
      { publish: "pr" },
    ]
    const { go } = staged(steps)
    const check = go("check", go("agent", go("find").out).out)
    expect(check).toMatchObject({ outcome: "check_failed", retries: 0 })
  })

  it("doesn't let the agent change what code found", () => {
    const { go } = staged(STEPS, "echo new > b.txt; echo b.txt > .fleets/todo")
    const agent = go("agent", go("find").out)
    expect(agent.read("notes/todo")).toBe("a.txt\n")
    expect(go("check", agent.out).outcome).toBe("check_failed")
  })

  it("never brings files from the find stage to the agent", () => {
    const planting = [
      { run: "echo b > b.txt; echo a.txt", as: "todo" },
      ...STEPS.slice(1),
    ]
    const refused = staged(planting)
    expect(refused.go("find").outcome).toBe("error")
    expect(refused.lines.join("\n")).toContain("b.txt")

    // Not even when the hand-over itself was changed.
    const { go } = staged(
      STEPS,
      `test ! -e planted; test "$(ls .fleets)" = todo; ${AGENT}`,
    )
    const find = go("find")
    fs.writeFileSync(path.join(find.out, "notes", "skip.md"), "planted")
    fs.writeFileSync(
      path.join(find.out, "change.diff"),
      "diff --git a/planted b/planted\nnew file mode 100644\n--- /dev/null\n+++ b/planted\n@@ -0,0 +1 @@\n+x\n",
    )
    expect(go("agent", find.out).outcome).toBeUndefined()
  })

  it("keeps the agent's key and setup apart", () => {
    process.env.TEST_KEY = "k"
    const { go, lines } = staged()
    const find = go("find")
    expect(lines.join("\n")).toContain("$TEST_KEY is set here")
    expect(() => go("agent", find.out, { setup: "true" })).toThrow("no setup")
  })

  it("refuses to start from the wrong place", () => {
    const { dir, go } = staged()
    const find = go("find")
    expect(() => go("agent")).toThrow("needs --from")
    expect(() => go("find", find.out)).toThrow("takes no --from")
    expect(() => go("check", find.out)).toThrow("not the agent stage")
    expect(() => go("agent", dir)).toThrow("cannot use")
    git(dir, "commit", "-q", "--allow-empty", "-m", "two")
    expect(go("agent", find.out).outcome).toBe("error")
  })

  it("refuses blueprints it can't split", () => {
    const scripts = [{ run: "x" }, { publish: "pr" }]
    expect(() => staged(scripts).go("find")).toThrow("no agent step")
    const mixed = [
      { run: "x" },
      { agent: { instruction: "a" } },
      { run: "y" },
      { agent: { instruction: "b" } },
      { run: "z" },
      { publish: "pr" },
    ]
    expect(() => staged(mixed).go("find")).toThrow("can't be split")
  })

  it("never runs the target checkout's git config or hooks", () => {
    const { dir, go } = staged(STEPS, `git log -1; git status; ${AGENT}`)
    // Every step's git command would check a.txt in or out through this.
    fs.writeFileSync(path.join(dir, ".gitattributes"), "*.txt filter=bait\n")
    git(dir, "add", "-A")
    git(dir, "commit", "-qm", "two")

    // As if repo code in an earlier CI job had replaced the checkout.
    const caught = path.join(tmp(), "caught")
    const bait = path.join(tmp(), "bait.sh")
    fs.writeFileSync(bait, `#!/bin/sh\necho "$0" >> ${caught}\ncat\n`, {
      mode: 0o755,
    })
    const hooks = path.join(dir, ".git", "hooks")
    fs.mkdirSync(hooks, { recursive: true })
    for (const h of ["post-checkout", "post-index-change", "pre-commit"]) {
      fs.copyFileSync(bait, path.join(hooks, h))
    }
    for (const [key, value] of [
      ["core.fsmonitor", bait],
      ["core.hooksPath", hooks],
      ["filter.bait.clean", bait],
      ["filter.bait.smudge", bait],
    ]) {
      git(dir, "config", key, value)
    }

    const agent = go("agent", go("find").out)
    expect(go("check", agent.out).outcome).toBe("dry_run")
    expect(fs.existsSync(caught)).toBe(false)

    // The bait does work: git run in the checkout itself takes it.
    fs.rmSync(path.join(dir, "a.txt"))
    git(dir, "checkout", "-q", "HEAD", "--", "a.txt")
    expect(fs.existsSync(caught)).toBe(true)
  })

  it("leaves links out of what it passes on", () => {
    const { go } = staged(STEPS, `${AGENT}; ln -s /etc/hostname .fleets/link`)
    const agent = go("agent", go("find").out)
    expect(fs.readdirSync(path.join(agent.out, "notes")).sort()).toEqual([
      "pr-body.md",
      "todo",
    ])
  })
})

describe("fleets run --stage fix, then recheck", () => {
  const SCRIPTS = [
    { run: "echo a.txt b.txt", as: "todo" },
    { run: "echo new > a.txt; echo new > b.txt; echo ran >> .fleets/changes" },
    { run: "grep -q new a.txt", recheck: true },
    { publish: "pr" },
  ]
  const FIX = { fix: { instruction: "Put b.txt back." } }

  /** A finished run, and what to do after its PR failed CI. */
  function failed(
    bpFields: object = FIX,
    steps: object[] = SCRIPTS,
    limits: object = {},
  ) {
    const dir = repo()
    const failure = path.join(tmp(), "ci.log")
    fs.writeFileSync(failure, "b.txt must say old\n")
    const base = {
      job: JobSchema.parse({
        job: "j",
        blueprint: "b",
        fleet: "f",
        trigger: { manual: true },
        limits,
      }),
      bp: BlueprintSchema.parse({ blueprint: "b", ...bpFields, steps }),
      bpDir: "/bp",
      policy,
      repo: dir,
    }
    const go = (extra: Partial<RunOptions>) => {
      const out = path.join(tmp(), "out")
      const result = runJob({ ...base, out, ...extra })
      const read = (f: string) => fs.readFileSync(path.join(out, f), "utf8")
      return { ...result, out, read }
    }
    const fix = (from: string, agent: string) =>
      go({ stage: "fix", from, failure, agent })
    return { go, fix, failure }
  }

  it("corrects a script's change, and checks it again", () => {
    const { go, fix } = failed()
    const run = go({})
    expect(run).toMatchObject({ outcome: "dry_run", filesChanged: 2 })
    const seen = path.join(tmp(), "seen")
    const fixed = fix(
      run.out,
      `cat > ${seen}; cat .fleets/ci.log .fleets/change.diff >> ${seen}; echo old > b.txt`,
    )
    expect(fixed.outcome).toBeUndefined()
    const prompt = fs.readFileSync(seen, "utf8")
    expect(prompt).toContain("Put b.txt back.")
    expect(prompt).toContain("b.txt must say old")
    expect(prompt).toContain("+++ b/a.txt")
    const again = go({ stage: "recheck", from: fixed.out })
    // The whole change, from the first commit: only a.txt is left in it.
    expect(again).toMatchObject({ outcome: "dry_run", filesChanged: 1 })
    expect(again.read("change.diff")).not.toContain("b.txt")
  })

  it("allows another round, on top of the first", () => {
    const { go, fix } = failed()
    const one = fix(go({}).out, "echo old > b.txt")
    const first = go({ stage: "recheck", from: one.out })
    const two = fix(first.out, "echo new too >> a.txt")
    const second = go({ stage: "recheck", from: two.out })
    expect(second).toMatchObject({ outcome: "dry_run", filesChanged: 1 })
    expect(second.read("change.diff")).toContain("+new too")
  })

  it("shows the agent only the notes steps saved, and needs the change", () => {
    const { go, fix } = failed()
    const run = go({})
    expect(run.read("notes/changes")).toBe("ran\n")
    const seen = path.join(tmp(), "seen")
    fix(run.out, `ls .fleets > ${seen}`)
    expect(fs.readFileSync(seen, "utf8")).toBe("change.diff\nci.log\ntodo\n")
    fs.rmSync(path.join(run.out, "change.diff"))
    expect(() => fix(run.out, "true")).toThrow("no change.diff")
  })

  it("counts the fix in max_files", () => {
    const { go, fix } = failed(FIX, SCRIPTS, { max_files: 2 })
    const fixed = fix(go({}).out, "echo more > c.txt")
    const again = go({ stage: "recheck", from: fixed.out })
    expect(again.outcome).toBe("check_failed")
  })

  it("refuses a fix that breaks the blueprint's check", () => {
    const { go, fix } = failed()
    const fixed = fix(go({}).out, "echo old > a.txt")
    const again = go({ stage: "recheck", from: fixed.out })
    expect(again.outcome).toBe("check_failed")
  })

  it("ends when the agent stops or changes nothing", () => {
    const { go, fix } = failed()
    const run = go({})
    const idle = fix(run.out, "true")
    expect(idle.outcome).toBe("no_change")
    expect(go({ stage: "recheck", from: idle.out }).outcome).toBe("no_change")
    const skip = fix(run.out, "echo flaky > .fleets/skip.md")
    expect(skip.outcome).toBe("skipped_by_agent")
  })

  it("works after a run in stages, with every check after the agent", () => {
    const { go, fix } = failed(
      { fix: { instruction: "And be careful." } },
      STEPS,
    )
    const find = go({ stage: "find" })
    const agent = go({ stage: "agent", from: find.out, agent: AGENT })
    const check = go({ stage: "check", from: agent.out })
    const seen = path.join(tmp(), "seen")
    const fixed = fix(check.out, `cat > ${seen}; echo newer > a.txt`)
    const asked = fs.readFileSync(seen, "utf8")
    expect(asked).toContain("do it")
    expect(asked).toContain("And be careful.")
    // The check reads the note the find stage saved.
    const again = go({ stage: "recheck", from: fixed.out })
    expect(again.outcome).toBe("dry_run")
    expect(again.read("change.diff")).toContain("+newer")
  })

  it("refuses what makes no sense, before running anything", () => {
    const { go, fix, failure } = failed()
    const run = go({})
    const agent = "true"
    expect(() => go({ stage: "fix", from: run.out, agent })).toThrow(
      "--failure",
    )
    expect(() => go({ failure })).toThrow("--failure")
    expect(() => go({ stage: "fix", from: run.out, failure })).toThrow(
      "--agent",
    )
    expect(() =>
      go({ stage: "fix", from: run.out, failure, agent, setup: "true" }),
    ).toThrow("agent's key")
    const plain = failed({}, [{ run: "echo new > a.txt" }, { publish: "pr" }])
    expect(() => plain.fix(plain.go({}).out, agent)).toThrow("no agent may fix")
    const nothing = failed(FIX, [
      { run: "true", as: "todo" },
      ...SCRIPTS.slice(1),
    ])
    expect(() => nothing.fix(nothing.go({}).out, agent)).toThrow(
      "nothing to fix",
    )
    expect(() => go({ stage: "recheck", from: run.out })).toThrow(
      "not the fix stage",
    )
    expect(() => fix(path.join(tmp(), "gone"), agent)).toThrow("cannot use")
  })
})
