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
    const find = go("find")

    // Repo code ran in an earlier CI job, and replaced the checkout.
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
      ["core.sshCommand", bait],
      ["diff.external", bait],
      ["filter.bait.clean", bait],
      ["filter.bait.smudge", bait],
      ["gpg.program", bait],
      ["log.showSignature", "true"],
      ["uploadpack.packObjectsHook", bait],
    ]) {
      git(dir, "config", key, value)
    }

    const agent = go("agent", find.out)
    expect(agent.outcome).toBeUndefined()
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
