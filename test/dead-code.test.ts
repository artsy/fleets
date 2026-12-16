import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"

// The built-in dead-code blueprint's scripts, run on a small git repo.
const DIR = path.join(__dirname, "..", "blueprints", "dead-code")

function repo(files: Record<string, string>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-dead-code-"))
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, stdio: "pipe" })
  git("init", "-q")
  for (const [f, text] of Object.entries(files)) {
    fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true })
    fs.writeFileSync(path.join(dir, f), text)
  }
  git("add", "-A")
  git("-c", "user.email=t@t", "-c", "user.name=t", "commit", "-qm", "base")
  return dir
}

const run = (script: string, cwd: string, input?: string) =>
  spawnSync(
    script.endsWith(".mjs") ? "node" : "bash",
    [path.join(DIR, script)],
    {
      cwd,
      input,
      encoding: "utf8",
    },
  )

const base = {
  "src/a.ts": "export function used() {}\nexport function unused() {}\n",
  "src/b.ts": "export const gone = 1\n",
  "scripts/tool.ts": "export const t = 1\n",
  "src/__generated__/q.graphql.ts": "export const q = 1\n",
}

describe("dead-code: check-removals-only.sh", () => {
  it("passes a dropped export and a deleted source file", () => {
    const dir = repo(base)
    fs.writeFileSync(
      path.join(dir, "src/a.ts"),
      "export function used() {}\nfunction unused() {}\n",
    )
    fs.rmSync(path.join(dir, "src/b.ts"))
    const r = run("check-removals-only.sh", dir)
    expect(r.stderr).toBe("")
    expect(r.status).toBe(0)
  })

  it("fails when the change adds code", () => {
    const dir = repo(base)
    fs.appendFileSync(path.join(dir, "src/a.ts"), "export const added = 2\n")
    const r = run("check-removals-only.sh", dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain("adds code")
  })

  it("fails when a file other tools may use is deleted", () => {
    const dir = repo(base)
    fs.rmSync(path.join(dir, "scripts/tool.ts"))
    const r = run("check-removals-only.sh", dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain("may not delete: scripts/tool.ts")
  })

  it("fails when a generated file changes", () => {
    const dir = repo(base)
    fs.writeFileSync(path.join(dir, "src/__generated__/q.graphql.ts"), "")
    const r = run("check-removals-only.sh", dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain("generated file")
  })

  it("fails when nothing changed", () => {
    const r = run("check-removals-only.sh", repo(base))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain("Nothing changed")
  })
})

describe("dead-code: removal-problems.mjs", () => {
  it("names files whose diff adds code, and accepts dropped exports", () => {
    const diff = [
      "diff --git a/src/a.ts b/src/a.ts",
      "@@ -2 +2 @@",
      "-export function unused() {}",
      "+function unused() {}",
      "diff --git a/src/c.ts b/src/c.ts",
      "@@ -1 +1 @@",
      "-export { a, b }",
      "+export { a }",
      "",
    ].join("\n")
    const r = run("removal-problems.mjs", os.tmpdir(), diff)
    expect(r.stdout.trim().split("\n")).toEqual([
      'src/c.ts\tadded "export { a }"',
    ])
  })
})
