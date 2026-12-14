import type { Fleet, RepoConfig } from "../config/schema"

/** What the engine knows about a repo the app is installed on. */
export interface Repo {
  name: string
  topics: string[]
  language?: string | null
  archived?: boolean
  /** Parsed `.duchamp.yml`, when the repo has one. */
  config?: RepoConfig
}

/**
 * A repo belongs to a fleet when it matches any of the fleet's rules, or when
 * its own config says it joins that fleet. Archived and excluded repos never
 * belong.
 */
export function inFleet(fleetName: string, fleet: Fleet, repo: Repo): boolean {
  if (repo.archived) return false
  if (fleet.exclude.includes(repo.name)) return false
  if (repo.config?.fleets.includes(fleetName)) return true

  const m = fleet.match
  if (m.all) return true
  if (m.names?.includes(repo.name)) return true
  if (m.topics?.some((t) => repo.topics.includes(t))) return true
  if (repo.language && m.languages?.includes(repo.language)) return true
  return false
}

export function resolveFleet(
  fleetName: string,
  fleet: Fleet,
  repos: Repo[],
): Repo[] {
  return repos
    .filter((r) => inFleet(fleetName, fleet, r))
    .sort((a, b) => a.name.localeCompare(b.name))
}
