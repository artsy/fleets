import { z } from "zod"
import type { Reviewers } from "../config/schema"
import { ownersOf, parseCodeowners } from "./codeowners"

/**
 * Who reviews a fleets PR, decided by code, in order:
 * 1. reviewers set for the repo or the job, in the config repo
 * 2. CODEOWNERS of the changed files
 * 3. the people who most recently changed those files, if they are still in
 *    the policy's team
 * The first source that gives anyone wins. Pure: the runner gathers the
 * inputs (CODEOWNERS text, git log, team members) and passes them in.
 */

/** What the runner gathers for one PR. */
export const ReviewerInputsSchema = z.object({
  changedFiles: z.array(z.string()),
  /** The target repo's CODEOWNERS text, if it has one. */
  codeowners: z.string().optional(),
  /** Logins that changed the files, most recent first, repeats allowed. */
  recentAuthors: z.array(z.string()).optional(),
  /** Logins in the policy's team; required to use recent authors. */
  teamMembers: z.array(z.string()).optional(),
  /** Never pick these (the app's own bot, the PR author...). */
  exclude: z.array(z.string()).optional(),
})

export type ReviewerInputs = z.infer<typeof ReviewerInputsSchema>

export type ReviewerSource = "config" | "codeowners" | "recent_authors" | "none"

export interface ReviewerPick {
  source: ReviewerSource
  /** GitHub logins. */
  users: string[]
  /** Team slugs, as org/team. */
  teams: string[]
}

const isTeam = (owner: string) => owner.replace(/^@/, "").includes("/")
const clean = (owner: string) => owner.replace(/^@/, "")

/**
 * Users and teams from a list of owners, without bots, emails, the excluded
 * or repeats (any case). With a limit, at most that many in all, users first.
 */
function split(owners: string[], exclude: Set<string>, limit?: number) {
  const users: string[] = []
  const teams: string[] = []
  const seen = new Set<string>()
  for (const o of owners) {
    const name = clean(o)
    const key = name.toLowerCase()
    if (exclude.has(key) || seen.has(key) || name.endsWith("[bot]")) continue
    // CODEOWNERS can name people by email; GitHub can't request those.
    if (name.includes("@")) continue
    seen.add(key)
    ;(isTeam(o) ? teams : users).push(name)
  }
  if (limit === undefined) return { users, teams }
  const kept = users.slice(0, limit)
  return { users: kept, teams: teams.slice(0, limit - kept.length) }
}

export function pickReviewers(
  policy: Reviewers,
  explicit: string[] | undefined,
  inputs: ReviewerInputs,
): ReviewerPick {
  const exclude = new Set(
    (inputs.exclude ?? []).map((e) => clean(e).toLowerCase()),
  )
  const count = policy.count

  for (const source of policy.from) {
    let picked: { users: string[]; teams: string[] } | undefined
    // Reviewers someone listed on purpose are all requested.
    if (source === "config" && explicit?.length) {
      picked = split(explicit, exclude)
    }
    if (source === "codeowners" && inputs.codeowners) {
      const rules = parseCodeowners(inputs.codeowners)
      picked = split(
        inputs.changedFiles.flatMap((f) => ownersOf(rules, f)),
        exclude,
        count,
      )
    }
    // Only with a team: otherwise people who left, or outside contributors
    // GitHub can't request, could be picked.
    if (source === "recent_authors" && policy.team && inputs.recentAuthors) {
      const team = new Set(
        (inputs.teamMembers ?? []).map((m) => m.toLowerCase()),
      )
      const current = inputs.recentAuthors.filter((a) =>
        team.has(a.toLowerCase()),
      )
      picked = { users: split(current, exclude, count).users, teams: [] }
    }
    if (picked && (picked.users.length || picked.teams.length)) {
      return { source, ...picked }
    }
  }
  return { source: "none", users: [], teams: [] }
}
