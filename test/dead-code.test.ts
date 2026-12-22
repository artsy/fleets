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

describe("dead-code: removal-problems.mjs, code that looks like a header", () => {
  it("checks ++ and -- lines inside a hunk", () => {
    const diff = [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -1 +1 @@",
      "-i",
      "++i",
      "",
    ].join("\n")
    const r = run("removal-problems.mjs", os.tmpdir(), diff)
    expect(r.stdout).toContain('src/a.ts\tadded "+i"')
  })
})

describe("dead-code: remove.sh", () => {
  it("refuses a checkout with changes of its own", () => {
    const dir = repo(base)
    fs.writeFileSync(path.join(dir, "notes.txt"), "mine")
    const r = run("remove.sh", dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain("clean checkout")
    expect(fs.existsSync(path.join(dir, "notes.txt"))).toBe(true)
  })
})

describe("dead-code: find.sh", () => {
  const find = (dir: string) => {
    // A stand-in npx: like a config with side effects, it writes files.
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-npx-"))
    fs.writeFileSync(
      path.join(bin, "npx"),
      '#!/bin/sh\necho "{}"; echo x >> src/a.ts; echo x > "new file.ts"; rm src/b.ts\n',
      { mode: 0o755 },
    )
    return spawnSync("bash", [path.join(DIR, "find.sh")], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    })
  }

  it("leaves the checkout as it was", () => {
    const dir = repo(base)
    expect(find(dir)).toMatchObject({ status: 0, stdout: "{}\n" })
    const status = execFileSync("git", ["status", "--porcelain"], { cwd: dir })
    expect(status.toString()).toBe("")
  })

  it("refuses a checkout with changes of its own", () => {
    const dir = repo(base)
    fs.writeFileSync(path.join(dir, "notes.txt"), "mine")
    expect(find(dir).status).toBe(1)
    expect(fs.existsSync(path.join(dir, "notes.txt"))).toBe(true)
  })
})

describe("dead-code: remove.sh, nothing to remove", () => {
  it("says so", () => {
    const dir = repo(base)
    // A stand-in npx, so knip runs and changes nothing.
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-npx-"))
    fs.writeFileSync(path.join(bin, "npx"), "#!/bin/sh\n", { mode: 0o755 })
    const r = spawnSync("bash", [path.join(DIR, "remove.sh")], {
      cwd: dir,
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    })
    expect(r.status).toBe(0)
    expect(
      fs.readFileSync(path.join(dir, ".fleets/skip.md"), "utf8"),
    ).toContain("nothing to remove")
  })
})

describe("dead-code: verify-and-restore.sh", () => {
  // A fake type-check that prints tsc's error format, without TypeScript.
  const withTypecheck = (script: string) =>
    repo({
      ...base,
      "src/c.ts": 'import { gone } from "./b"\nexport const c = gone\n',
      "package.json": JSON.stringify({
        scripts: { "type-check": "node typecheck.js" },
      }),
      "typecheck.js": script,
    })

  it("puts back a deleted file the code still imports, then passes", () => {
    const dir = withTypecheck(
      [
        'const fs = require("fs")',
        'if (!fs.existsSync("src/b.ts")) {',
        `  console.log("src/c.ts(1,22): error TS2307: Cannot find module './b' or its corresponding type declarations.")`,
        "  process.exit(2)",
        "}",
      ].join("\n"),
    )
    fs.rmSync(path.join(dir, "src/b.ts"))
    fs.writeFileSync(
      path.join(dir, "src/a.ts"),
      "export function used() {}\nfunction unused() {}\n",
    )
    const r = run("verify-and-restore.sh", dir)
    expect(r.status).toBe(0)
    expect(fs.existsSync(path.join(dir, "src/b.ts"))).toBe(true)
    expect(
      fs.readFileSync(path.join(dir, ".fleets/restored"), "utf8"),
    ).toContain("src/b.ts")
  })

  it("says there is nothing to do when the code needs it all", () => {
    const dir = withTypecheck(
      [
        'if (require("fs").existsSync("src/b.ts")) process.exit(0)',
        `console.log("src/c.ts(1,22): error TS2307: Cannot find module './b' or its corresponding type declarations.")`,
        "process.exit(2)",
      ].join("\n"),
    )
    fs.rmSync(path.join(dir, "src/b.ts"))
    expect(run("verify-and-restore.sh", dir).status).toBe(0)
    expect(
      fs.readFileSync(path.join(dir, ".fleets/skip.md"), "utf8"),
    ).toContain("still needs")
    // A runner that doesn't read skip.md stops at the last guard instead.
    expect(run("check-removals-only.sh", dir).status).toBe(1)
  })

  it("stops on an error the removals don't explain", () => {
    const dir = withTypecheck(
      "console.log(\"src/other.ts(3,1): error TS1005: ';' expected.\")\nprocess.exit(2)\n",
    )
    fs.rmSync(path.join(dir, "src/b.ts"))
    const r = run("verify-and-restore.sh", dir)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain("don't explain")
  })
})

describe("dead-code: check-removals-only.sh, renames", () => {
  it("fails when a file other tools may use is moved", () => {
    const dir = repo(base)
    fs.renameSync(
      path.join(dir, "scripts/tool.ts"),
      path.join(dir, "src/tool.ts"),
    )
    const r = run("check-removals-only.sh", dir)
    expect(r.status).toBe(1)
  })
})

describe("dead-code: run-knip.sh", () => {
  // A stand-in npx: it finds something, which knip reports with exit 1 unless
  // told not to. A download that failed exits 1 either way.
  const knip = (download: "ok" | "fails") => {
    const bin = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-npx-"))
    fs.writeFileSync(
      path.join(bin, "npx"),
      download === "fails"
        ? "#!/bin/sh\nexit 1\n"
        : '#!/bin/sh\necho found\ncase "$*" in *--no-exit-code*) exit 0;; esac\nexit 1\n',
      { mode: 0o755 },
    )
    return spawnSync("bash", [path.join(DIR, "run-knip.sh")], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
    })
  }

  it("succeeds when knip finds something, and fails when it can't run", () => {
    expect(knip("ok")).toMatchObject({ status: 0, stdout: "found\n" })
    expect(knip("fails").status).toBe(1)
  })
})
