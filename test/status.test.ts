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
      "| weekly-cleanup | fleets/dead-code | pilot | weekly on tuesday | dry run | only to fix failing CI: ",
    )
  })

  it("lists every fleet, how it picks repos and which jobs use it", () => {
    const text = renderStatus(loadConfig(starter()))
    expect(text).toMatch(
      /\| pilot \| topics: fleets-pilot \| none \| weekly-cleanup \|/,
    )
  })

  it("lists repo overrides", () => {
    const dir = starter()
    fs.appendFileSync(
      path.join(dir, "fleets.yml"),
      "\nrepos:\n  admin:\n    pause: true\n  web:\n    jobs:\n      weekly-cleanup: { enabled: false }\n",
    )
    const text = renderStatus(loadConfig(dir))
    expect(text).toContain("| web | weekly-cleanup off |")
    expect(text).toContain("| admin | paused for every job |")
  })

  it("rejects an override nothing enforces, such as ignore", () => {
    const dir = starter()
    fs.appendFileSync(
      path.join(dir, "fleets.yml"),
      '\nrepos:\n  web:\n    jobs:\n      weekly-cleanup: { ignore: ["ios/**"] }\n',
    )
    expect(() => loadConfig(dir)).toThrow(/ignore/)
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
