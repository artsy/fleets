import { z } from "zod"
import type { Fleet, RepoOverride } from "../config/schema"

/** A repo as `--repos` lists it. Extra fields, as GitHub's API has, are fine. */
export const RepoSchema = z.object({
  name: z.string().min(1),
  topics: z.array(z.string()).default([]),
  language: z.string().nullish(),
  archived: z.boolean().optional(),
})

/** What the engine knows about a repo the app is installed on. */
export interface Repo extends z.infer<typeof RepoSchema> {
  /** The repo's entry under `repos:` in fleets.yml, if any. */
  override?: RepoOverride
}

/**
 * A repo belongs to a fleet when it matches any of the fleet's rules.
 * Archived and excluded repos never belong.
 */
export function inFleet(fleet: Fleet, repo: Repo): boolean {
  if (repo.archived) return false
  if (fleet.exclude.includes(repo.name)) return false

  const m = fleet.match
  if (m.all) return true
  if (m.names?.includes(repo.name)) return true
  if (m.topics?.some((t) => repo.topics.includes(t))) return true
  if (repo.language && m.languages?.includes(repo.language)) return true
  return false
}

export function resolveFleet(fleet: Fleet, repos: Repo[]): Repo[] {
  return repos
    .filter((r) => inFleet(fleet, r))
    .sort((a, b) => a.name.localeCompare(b.name))
}
