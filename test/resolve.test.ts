import { FleetSchema } from "../src/config/schema"
import { type Repo, resolveFleet } from "../src/fleets/resolve"

const repos: Repo[] = [
  { name: "artsy/force", topics: ["web"], language: "TypeScript" },
  { name: "artsy/eigen", topics: ["mobile"], language: "TypeScript" },
  { name: "artsy/gravity", topics: ["api"], language: "Ruby" },
  {
    name: "artsy/old-site",
    topics: ["web"],
    language: "TypeScript",
    archived: true,
  },
  { name: "artsy/volt", topics: [], language: "TypeScript" },
]

const names = (rs: Repo[]) => rs.map((r) => r.name)

describe("resolveFleet", () => {
  it("matches by topic, skipping archived", () => {
    const fleet = FleetSchema.parse({ match: { topics: ["web"] } })
    expect(names(resolveFleet(fleet, repos))).toEqual(["artsy/force"])
  })

  it("matches by name", () => {
    const fleet = FleetSchema.parse({ match: { names: ["artsy/volt"] } })
    expect(names(resolveFleet(fleet, repos))).toEqual(["artsy/volt"])
  })

  it("matches by language and honours exclude", () => {
    const fleet = FleetSchema.parse({
      match: { languages: ["TypeScript"] },
      exclude: ["artsy/eigen"],
    })
    expect(names(resolveFleet(fleet, repos))).toEqual([
      "artsy/force",
      "artsy/volt",
    ])
  })

  it("matches everything with all: true", () => {
    const fleet = FleetSchema.parse({ match: { all: true } })
    expect(resolveFleet(fleet, repos)).toHaveLength(4)
  })

  it("matches nothing with no rules", () => {
    expect(resolveFleet(FleetSchema.parse({}), repos)).toEqual([])
  })
})
