import { execFileSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import yaml from "js-yaml"
import { main } from "../src/cli"
import { BlueprintSchema, JobSchema, PolicySchema } from "../src/config/schema"
import { MinionResultSchema } from "../src/metrics/events"
import { type RunOptions, runJob } from "../src/run/run"

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), "fleets-test-"))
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
  git(dir, "remote", "add", "origin", "https://user:tok@example.com/o/r.git")
  return dir
}

const policy = PolicySchema.parse({
  policy: { agent: { harness: "any", model: "m", api_key_env: "TEST_KEY" } },
}).policy

function run(steps: object[], extra: Partial<RunOptions> & object = {}) {
  const lines: string[] = []
  const out = tmp()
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
    repo: repo(),
    out,
    log: (l) => lines.push(l),
    ...extra,
  })
  const read = (f: string) =>
    fs.existsSync(path.join(out, f))
      ? fs.readFileSync(path.join(out, f), "utf8")
      : undefined
  return { ...result, read, log: lines.join("\n") }
}

describe("fleets run", () => {
  afterEach(() => {
    delete process.env.TEST_KEY
    delete process.env.TEST_EXTRA
    jest.restoreAllMocks()
  })

  it("never touches files already in --out", () => {
    const out = tmp()
    fs.mkdirSync(path.join(out, "logs"))
    fs.writeFileSync(path.join(out, "logs", "mine.log"), "mine")
    const steps = [{ run: "echo new > a.txt" }, { publish: "pr" }]
    expect(() => run(steps, { out })).toThrow("isn't empty")
    expect(fs.readdirSync(path.join(out, "logs"))).toEqual(["mine.log"])
  })

  it("refuses a blueprint that breaks the rules", () => {
    const steps = [{ agent: { instruction: "go" } }, { publish: "pr" }]
    expect(() => run(steps, { agent: "true" })).toThrow("cannot come first")
  })

  it("names the repo as plans do, from origin", () => {
    const steps = [{ run: "echo new > a.txt" }, { publish: "pr" }]
    expect(run(steps).repo).toBe("o/r")
    for (const [url, name] of [
      ["git@example.com:o/r.git", "o/r"],
      ["ssh://git@example.com:22/o/r", "o/r"],
    ]) {
      const dir = repo()
      git(dir, "remote", "set-url", "origin", url)
      expect(run(steps, { repo: dir }).repo).toBe(name)
    }
    // A config that lists repos by short name keeps its own spelling.
    expect(run(steps, { names: ["r", "x"] }).repo).toBe("r")
    expect(run(steps, { names: ["r", "o/r"] }).repo).toBe("o/r")
    expect(run(steps, { names: ["other/r"] }).repo).toBe("o/r")
    const dir = repo()
    git(dir, "remote", "remove", "origin")
    expect(run(steps, { repo: dir }).repo).toBe(path.basename(dir))
  })

  it("shows the change and leaves the checkout alone", () => {
    const dir = repo()
    fs.writeFileSync(path.join(dir, "a.txt"), "not committed\n")
    const r = run(
      [
        { run: "git grep -l old", as: "files" },
        { run: "echo new > $(head -1 .fleets/files); git add a.txt" },
        { publish: "pr" },
      ],
      { repo: dir },
    )
    expect(r).toMatchObject({ outcome: "dry_run", filesChanged: 1 })
    expect(r.read("change.diff")).toContain("-old\n+new")
    expect(r.read("change.diff")).not.toContain(".fleets")
    expect(git(dir, "status", "--porcelain")).toBe(" M a.txt\n")
    expect(fs.readFileSync(path.join(dir, "a.txt"), "utf8")).toBe(
      "not committed\n",
    )
    const saved = JSON.parse(r.read("result.json") ?? "")
    expect(MinionResultSchema.safeParse(saved).success).toBe(true)
  })

  it("keeps the environment and logins from steps, and can't push", () => {
    process.env.TEST_KEY = "k-secret"
    process.env.TEST_EXTRA = "x-extra"
    const r = run(
      [
        { run: "env; git remote -v" },
        { agent: { instruction: "go" } },
        { run: "! git push origin HEAD:x" },
        { publish: "report" },
      ],
      { agent: 'env; echo "model $FLEETS_MODEL"', env: ["TEST_EXTRA"] },
    )
    expect(r.outcome).toBe("dry_run")
    const step = r.read("logs/01.log")
    expect(step).toContain("FLEETS_BLUEPRINT_DIR=/bp")
    expect(step).toContain("x-extra")
    expect(step).toContain("https://example.com/o/r.git (fetch)")
    expect(step).not.toMatch(/k-secret|user:tok/)
    const agent = r.read("logs/02.log")
    expect(agent).toContain("k-secret")
    expect(agent).toContain("model m")
    expect(agent).not.toContain("x-extra")
  })

  it("stops when the first step finds nothing", () => {
    const r = run([
      { run: "echo", as: "found" },
      { run: "exit 1" },
      { publish: "pr" },
    ])
    expect(r.outcome).toBe("no_change")
  })

  it("stops when a step says there is nothing to do", () => {
    const r = run([
      { run: "echo new > a.txt" },
      { run: "echo all in use > .fleets/skip.md" },
      { run: "exit 1" },
      { publish: "pr" },
    ])
    expect(r).toMatchObject({ outcome: "no_change", filesChanged: 0 })
    expect(r.log).toContain("nothing to do: all in use")
    // A step that failed is a failure, whatever it wrote.
    const failed = run([
      { run: "echo x > a.txt" },
      { run: "echo no > .fleets/skip.md; exit 1" },
      { publish: "pr" },
    ])
    expect(failed.outcome).toBe("check_failed")
  })

  it("is no_change when a PR would be empty", () => {
    expect(run([{ run: "true" }, { publish: "pr" }]).outcome).toBe("no_change")
  })

  it("hands a failed check back to the agent, as often as allowed", () => {
    // The agent writes the number of its try; the check wants the second.
    const agent =
      "cat > .fleets/prompt; n=$(cat .fleets/n 2>/dev/null || echo 0); echo $((n+1)) | tee .fleets/n > a.txt; cat .fleets/prompt"
    const steps = (wants: number) => [
      { run: "echo work", as: "todo" },
      { agent: { instruction: "do it", input: "todo" } },
      {
        run: `grep ${wants} a.txt || { echo not yet; exit 1; }`,
        retry_agent: 1,
      },
      { publish: "pr" },
    ]
    const fixed = run(steps(2), { agent })
    expect(fixed).toMatchObject({ outcome: "dry_run", retries: 1 })
    expect(fixed.read("logs/02.log")).toContain(
      "Your input is in `.fleets/todo`",
    )
    expect(fixed.read("logs/04.log")).toContain("not yet")
    expect(run(steps(3), { agent })).toMatchObject({
      outcome: "check_failed",
      retries: 1,
      filesChanged: 0,
    })
  })

  it("doesn't take a failed check's skip note for the agent's", () => {
    const check =
      "echo mine > .fleets/skip.md; grep -q 2 a.txt; rm .fleets/skip.md"
    const r = run(
      [
        { run: "echo work", as: "todo" },
        { agent: { instruction: "do it" } },
        { run: check, retry_agent: 1 },
        { publish: "pr" },
      ],
      { agent: "grep -q 1 a.txt && echo 2 > a.txt || echo 1 > a.txt" },
    )
    expect(r).toMatchObject({ outcome: "dry_run", retries: 1 })
  })

  it("tells the agent's skip, a broken step and a broken agent apart", () => {
    const steps = [
      { run: "echo work", as: "todo" },
      { agent: { instruction: "do it" } },
      { run: "true" },
      { publish: "pr" },
    ]
    const skip = run(steps, { agent: "echo not worth it > .fleets/skip.md" })
    expect(skip.outcome).toBe("skipped_by_agent")
    expect(skip.log).toContain("not worth it")
    expect(run(steps, { agent: "exit 3" }).outcome).toBe("error")
    expect(
      run([{ run: "exit 1" }, ...steps.slice(1)], { agent: "true" }).outcome,
    ).toBe("error")
  })

  it("enforces the job's file limit", () => {
    const job = JobSchema.parse({
      job: "j",
      blueprint: "b",
      fleet: "f",
      trigger: { manual: true },
      limits: { max_files: 1 },
    })
    const steps = [
      { run: 'echo "limit $MAX_FILES" | tee a.txt b.txt' },
      { run: "true" },
      { publish: "pr" },
    ]
    const r = run(steps, { job })
    expect(r.outcome).toBe("check_failed")
    expect(r.read("logs/01.log")).toContain("limit 1")
  })

  it("runs setup first, and refuses one that changes files", () => {
    const steps = [{ run: "echo new > a.txt" }, { publish: "pr" }]
    expect(run(steps, { setup: "true" }).outcome).toBe("dry_run")
    const r = run(steps, { setup: "echo x > stray" })
    expect(r.outcome).toBe("error")
    expect(r.log).toContain("?? stray")
  })

  it("cli: runs a job, and wants an agent command only when needed", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {})
    const err = jest.spyOn(console, "error").mockImplementation(() => {})
    const config = tmp()
    main(["init", config])
    fs.mkdirSync(path.join(config, "blueprints", "tidy"), { recursive: true })
    const save = (steps: object[]) =>
      fs.writeFileSync(
        path.join(config, "blueprints", "tidy", "blueprint.yml"),
        yaml.dump({ blueprint: "tidy", steps }),
      )
    fs.writeFileSync(
      path.join(config, "blueprints", "tidy", "go.sh"),
      "echo new > a.txt\n",
    )
    fs.writeFileSync(
      path.join(config, "jobs", "tidy.yml"),
      "job: tidy\nblueprint: tidy\nfleet: pilot\ntrigger: { manual: true }\n",
    )
    save([{ run: 'bash "$FLEETS_BLUEPRINT_DIR/go.sh"' }, { publish: "pr" }])
    const out = tmp()
    const args = ["run", "tidy", "--config", config]
    expect(main(args)).toBe(1)
    expect(main([...args, "--repo", repo(), "--out", out])).toBe(0)
    expect(log).toHaveBeenLastCalledWith(`dry_run. Results: ${out}`)
    expect(fs.existsSync(path.join(out, "change.diff"))).toBe(true)

    save([
      { run: "echo x" },
      { agent: { instruction: "go" } },
      { run: "true" },
      { publish: "pr" },
    ])
    expect(main([...args, "--repo", repo()])).toBe(1)
    expect(err.mock.calls.at(-1)?.[0]).toContain("--agent")

    const staged = ["run", "tidy", "--config", config, "--repo", repo()]
    expect(main([...staged, "--stage", "verify"])).toBe(1)
    expect(err.mock.calls.at(-1)?.[0]).toContain("find, agent, check")
    // find needs no agent command, and a run that goes on exits 0.
    expect(main([...staged, "--stage", "find"])).toBe(0)
    expect(log.mock.calls.at(-1)?.[0]).toContain("find stage done")
  })
})
