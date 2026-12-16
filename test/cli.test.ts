import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { main } from "../src/cli"

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "fleets-"))
}

describe("cli", () => {
  let log: jest.SpyInstance
  let err: jest.SpyInstance
  beforeEach(() => {
    log = jest.spyOn(console, "log").mockImplementation(() => {})
    err = jest.spyOn(console, "error").mockImplementation(() => {})
  })
  afterEach(() => jest.restoreAllMocks())

  it("init writes a config that validates, with the built-in blueprints", () => {
    const dir = tmp()
    expect(main(["init", dir])).toBe(0)
    expect(main(["validate", "--config", dir])).toBe(0)
    expect(log).toHaveBeenLastCalledWith("✓ 3 fleets, 2 blueprints, 1 job")
  })

  it("init refuses to overwrite an existing config", () => {
    const dir = tmp()
    main(["init", dir])
    expect(main(["init", dir])).toBe(1)
  })

  it("plan lists the pilot fleet's repos", () => {
    const dir = tmp()
    main(["init", dir])
    const repos = path.join(dir, "repos.json")
    fs.writeFileSync(
      repos,
      JSON.stringify([
        { name: "my-org/web", topics: ["fleets-pilot", "web"] },
        { name: "my-org/admin", topics: ["fleets-pilot"] },
        { name: "my-org/api", topics: ["api"] },
      ]),
    )
    fs.appendFileSync(
      path.join(dir, "fleets.yml"),
      "\nrepos:\n  my-org/admin:\n    pause: true\n",
    )
    expect(
      main(["plan", "weekly-cleanup", "--repos", repos, "--config", dir]),
    ).toBe(0)
    const out = log.mock.calls.map((c) => c[0]).join("\n")
    expect(out).toContain("fleet pilot (2 repos)")
    expect(out).toContain("run   my-org/web (dry-run)")
    expect(out).toContain("skip  my-org/admin: repo paused")
    expect(out).not.toContain("my-org/api")
    // dead-code is scripts only: no agent line.
    expect(out).not.toContain("Agent:")
  })

  it("validate reports a repo override for an unknown job", () => {
    const dir = tmp()
    main(["init", dir])
    fs.appendFileSync(
      path.join(dir, "fleets.yml"),
      "\nrepos:\n  web:\n    jobs:\n      nope: { enabled: false }\n",
    )
    expect(main(["validate", "--config", dir])).toBe(1)
    expect(err).toHaveBeenCalledWith('✗ repos.web: unknown job "nope"')
  })

  it("validate reports a job pointing at a missing blueprint", () => {
    const dir = tmp()
    main(["init", dir])
    fs.writeFileSync(
      path.join(dir, "jobs", "broken.yml"),
      "job: broken\nblueprint: nope\nfleet: pilot\ntrigger: { manual: true }\n",
    )
    expect(main(["validate", "--config", dir])).toBe(1)
    expect(err).toHaveBeenCalledWith('✗ job broken: unknown blueprint "nope"')
  })
})
