import { FleetSchema, RepoConfigSchema } from "../src/config/schema"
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
  {
    name: "artsy/volt",
    topics: [],
    language: "TypeScript",
    config: RepoConfigSchema.parse({ fleets: ["frontend"] }),
  },
]

const names = (rs: Repo[]) => rs.map((r) => r.name)

describe("resolveFleet", () => {
  it("matches by topic and by the repo's own opt-in, skipping archived", () => {
    const fleet = FleetSchema.parse({ match: { topics: ["web"] } })
    expect(names(resolveFleet("frontend", fleet, repos))).toEqual([
      "artsy/force",
      "artsy/volt",
    ])
  })

  it("matches by language and honours exclude", () => {
    const fleet = FleetSchema.parse({
      match: { languages: ["TypeScript"] },
      exclude: ["artsy/eigen"],
    })
    expect(names(resolveFleet("ts", fleet, repos))).toEqual([
      "artsy/force",
      "artsy/volt",
    ])
  })

  it("matches everything with all: true", () => {
    const fleet = FleetSchema.parse({ match: { all: true } })
    expect(resolveFleet("all", fleet, repos)).toHaveLength(4)
  })

  it("matches nothing with no rules", () => {
    expect(resolveFleet("empty", FleetSchema.parse({}), repos)).toEqual([])
  })
})
