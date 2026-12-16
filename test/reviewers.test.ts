import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { main } from "../src/cli"
import { ReviewersSchema } from "../src/config/schema"
import { ownersOf, parseCodeowners } from "../src/reviewers/codeowners"
import { pickReviewers } from "../src/reviewers/pick"

const CODEOWNERS = `
# Default owners
*                 @my-org/platform
/src/app/         @alice @my-org/web   # app code
*.md              docs@example.com
src/**/payments/  @bob
`

describe("codeowners", () => {
  const rules = parseCodeowners(CODEOWNERS)

  it("lets the last matching rule win", () => {
    expect(ownersOf(rules, "package.json")).toEqual(["@my-org/platform"])
    expect(ownersOf(rules, "src/app/Home.tsx")).toEqual([
      "@alice",
      "@my-org/web",
    ])
    expect(ownersOf(rules, "src/app/x/payments/Pay.tsx")).toEqual(["@bob"])
    expect(ownersOf(rules, "src/app/README.md")).toEqual(["docs@example.com"])
  })

  it("keeps a trailing * in its own folder, as GitHub does", () => {
    const docs = parseCodeowners("/docs/ @team-a\ndocs/* @team-b\n")
    expect(ownersOf(docs, "docs/start.md")).toEqual(["@team-b"])
    expect(ownersOf(docs, "docs/guides/deep.md")).toEqual(["@team-a"])
  })

  it("anchors patterns with a leading slash", () => {
    expect(ownersOf(rules, "lib/src/app/x.ts")).toEqual(["@my-org/platform"])
  })
})

describe("pickReviewers", () => {
  const policy = ReviewersSchema.parse({ team: "my-org/engineering" })

  it("uses reviewers from config first", () => {
    expect(
      pickReviewers(policy, ["@carol", "@my-org/web"], {
        changedFiles: ["src/app/Home.tsx"],
        codeowners: CODEOWNERS,
      }),
    ).toEqual({ source: "config", users: ["carol"], teams: ["my-org/web"] })
  })

  it("falls back to CODEOWNERS, skipping emails and the excluded", () => {
    expect(
      pickReviewers(policy, undefined, {
        changedFiles: ["src/app/Home.tsx", "src/app/README.md"],
        codeowners: CODEOWNERS,
        exclude: ["alice"],
      }),
    ).toEqual({ source: "codeowners", users: [], teams: ["my-org/web"] })
  })

  it("then the last two authors still in the team", () => {
    expect(
      pickReviewers(policy, undefined, {
        changedFiles: ["src/x.ts"],
        recentAuthors: ["dave", "renovate[bot]", "erin", "dave", "frank"],
        teamMembers: ["Dave", "frank"],
      }),
    ).toEqual({ source: "recent_authors", users: ["dave", "frank"], teams: [] })
  })

  it("requests every reviewer set in config", () => {
    const one = ReviewersSchema.parse({ count: 1 })
    expect(
      pickReviewers(one, ["a", "b", "c"], { changedFiles: [] }).users,
    ).toEqual(["a", "b", "c"])
  })

  it("caps codeowners at count, users and teams together", () => {
    const one = ReviewersSchema.parse({ count: 1 })
    expect(
      pickReviewers(one, undefined, {
        changedFiles: ["src/app/Home.tsx"],
        codeowners: CODEOWNERS,
      }),
    ).toEqual({ source: "codeowners", users: ["alice"], teams: [] })
  })

  it("skips recent authors when the policy has no team", () => {
    expect(
      pickReviewers(ReviewersSchema.parse({}), undefined, {
        changedFiles: ["src/x.ts"],
        recentAuthors: ["dave"],
        teamMembers: ["dave"],
      }).source,
    ).toBe("none")
  })

  it("counts Dave and dave once", () => {
    expect(
      pickReviewers(policy, undefined, {
        changedFiles: ["src/x.ts"],
        recentAuthors: ["Dave", "dave", "frank"],
        teamMembers: ["dave", "frank"],
      }).users,
    ).toEqual(["Dave", "frank"])
  })

  it("picks nobody from recent authors when the team is unknown", () => {
    expect(
      pickReviewers(policy, undefined, {
        changedFiles: ["src/x.ts"],
        recentAuthors: ["dave"],
      }).source,
    ).toBe("none")
  })

  it("follows the order the policy sets", () => {
    const authorsFirst = ReviewersSchema.parse({
      from: ["recent_authors", "codeowners"],
      count: 1,
      team: "my-org/engineering",
    })
    expect(
      pickReviewers(authorsFirst, undefined, {
        changedFiles: ["src/app/Home.tsx"],
        codeowners: CODEOWNERS,
        recentAuthors: ["dave", "erin"],
        teamMembers: ["dave", "erin"],
      }),
    ).toEqual({ source: "recent_authors", users: ["dave"], teams: [] })
  })
})

describe("cli reviewers", () => {
  afterEach(() => jest.restoreAllMocks())

  it("prefers the repo's reviewers over the job's", () => {
    const log = jest.spyOn(console, "log").mockImplementation(() => {})
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fleets-"))
    main(["init", dir])
    fs.appendFileSync(
      path.join(dir, "fleets.yml"),
      "\nrepos:\n  my-org/web:\n    reviewers: ['@alice']\n",
    )
    const input = path.join(dir, "input.json")
    fs.writeFileSync(input, JSON.stringify({ changedFiles: ["a.ts"] }))
    log.mockClear()
    const args = [
      "reviewers",
      "weekly-cleanup",
      "--input",
      input,
      "--config",
      dir,
    ]
    expect(main([...args, "--repo", "my-org/web"])).toBe(0)
    expect(JSON.parse(log.mock.calls[0][0])).toEqual({
      source: "config",
      users: ["alice"],
      teams: [],
    })
    log.mockClear()
    expect(main([...args, "--repo", "my-org/admin"])).toBe(0)
    expect(JSON.parse(log.mock.calls[0][0]).source).toBe("none")
  })
})
