import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { main } from "../src/cli"
import { loadConfig } from "../src/config/load"
import { renderStatus } from "../src/status/render"

function starter() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-"))
  jest.spyOn(console, "log").mockImplementation(() => {})
  main(["init", dir])
  return dir
}

describe("status", () => {
  afterEach(() => jest.restoreAllMocks())

  it("lists every job with its fleet, mode and agent", () => {
    const text = renderStatus(loadConfig(starter()))
    expect(text).toContain(
      "| weekly-cleanup | fleets/dead-code | pilot | weekly on tuesday | dry run | claude-code |",
    )
    expect(text).toContain("| repo-health | fleets/repo-health | pilot |")
  })

  it("lists every fleet, how it picks repos and which jobs use it", () => {
    const text = renderStatus(loadConfig(starter()))
    expect(text).toMatch(
      /\| pilot \| topics: fleets-pilot \| none \| repo-health, weekly-cleanup \|/,
    )
  })

  it("lists repo overrides", () => {
    const dir = starter()
    fs.appendFileSync(
      path.join(dir, "fleets.yml"),
      "\nrepos:\n  volt:\n    pause: true\n  force:\n    jobs:\n      weekly-cleanup: { enabled: false }\n",
    )
    const text = renderStatus(loadConfig(dir))
    expect(text).toContain("| force | weekly-cleanup off |")
    expect(text).toContain("| volt | paused for every job |")
  })

  it("is the same text for the same config", () => {
    const dir = starter()
    expect(renderStatus(loadConfig(dir))).toBe(renderStatus(loadConfig(dir)))
  })

  it("--check fails until the file is written, then passes", () => {
    const dir = starter()
    jest.spyOn(console, "error").mockImplementation(() => {})
    const out = path.join(dir, "STATUS.md")
    expect(main(["status", "--config", dir, "--out", out, "--check"])).toBe(1)
    expect(main(["status", "--config", dir, "--out", out])).toBe(0)
    expect(main(["status", "--config", dir, "--out", out, "--check"])).toBe(0)
  })
})
