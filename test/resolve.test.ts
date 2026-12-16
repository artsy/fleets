import { FleetSchema } from "../src/config/schema"
import { type Repo, resolveFleet } from "../src/fleets/resolve"

const repos: Repo[] = [
  { name: "my-org/web", topics: ["web"], language: "TypeScript" },
  { name: "my-org/mobile", topics: ["mobile"], language: "TypeScript" },
  { name: "my-org/api", topics: ["api"], language: "Ruby" },
  {
    name: "my-org/old-site",
    topics: ["web"],
    language: "TypeScript",
    archived: true,
  },
  { name: "my-org/admin", topics: [], language: "TypeScript" },
]

const names = (rs: Repo[]) => rs.map((r) => r.name)

describe("resolveFleet", () => {
  it("matches by topic, skipping archived", () => {
    const fleet = FleetSchema.parse({ match: { topics: ["web"] } })
    expect(names(resolveFleet(fleet, repos))).toEqual(["my-org/web"])
  })

  it("matches by name", () => {
    const fleet = FleetSchema.parse({ match: { names: ["my-org/admin"] } })
    expect(names(resolveFleet(fleet, repos))).toEqual(["my-org/admin"])
  })

  it("matches by language and honours exclude", () => {
    const fleet = FleetSchema.parse({
      match: { languages: ["TypeScript"] },
      exclude: ["my-org/mobile"],
    })
    expect(names(resolveFleet(fleet, repos))).toEqual([
      "my-org/admin",
      "my-org/web",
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
