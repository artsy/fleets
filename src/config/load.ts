import fs from "node:fs"
import path from "node:path"
import yaml from "js-yaml"
import type { z } from "zod"
import {
  type Blueprint,
  BlueprintSchema,
  type FleetsFile,
  FleetsFileSchema,
  type Job,
  JobSchema,
  type Policy,
  PolicySchema,
} from "./schema"

export class ConfigError extends Error {
  constructor(
    public readonly file: string,
    message: string,
  ) {
    super(`${file}: ${message}`)
  }
}

export interface Config {
  root: string
  fleets: FleetsFile["fleets"]
  /** Per-repo overrides from fleets.yml `repos:`. */
  repos: FleetsFile["repos"]
  blueprints: Record<string, Blueprint>
  /** Each blueprint's folder, for $FLEETS_BLUEPRINT_DIR. */
  blueprintDirs: Record<string, string>
  jobs: Record<string, Job>
  policy: Policy
}

/** Built-in blueprints ship with the package, referenced as `fleets/<name>`. */
export const BUILTIN_DIR = path.resolve(__dirname, "..", "..", "blueprints")

export function parseFile<S extends z.ZodTypeAny>(
  schema: S,
  file: string,
): z.infer<S> {
  let data: unknown
  try {
    data = yaml.load(fs.readFileSync(file, "utf8"))
  } catch (e) {
    throw new ConfigError(file, `cannot read YAML: ${(e as Error).message}`)
  }
  const result = schema.safeParse(data ?? {})
  if (!result.success) {
    const issues = result.error.issues
      .map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("; ")
    throw new ConfigError(file, issues)
  }
  return result.data
}

function yamlFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".yml") || f.endsWith(".yaml"))
    .map((f) => path.join(dir, f))
}

/** Blueprints live as `<dir>/<name>/blueprint.yml` or `<dir>/<name>.yml`. */
function loadBlueprints(dir: string, prefix: string) {
  const out: Record<string, { bp: Blueprint; dir: string }> = {}
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = entry.isDirectory()
      ? path.join(dir, entry.name, "blueprint.yml")
      : path.join(dir, entry.name)
    if (!file.endsWith(".yml") || !fs.existsSync(file)) continue
    const bp = parseFile(BlueprintSchema, file)
    out[`${prefix}${bp.blueprint}`] = {
      bp,
      dir: path.resolve(path.dirname(file)),
    }
  }
  return out
}

export function loadConfig(root: string): Config {
  const fleetsFile = path.join(root, "fleets.yml")
  if (!fs.existsSync(fleetsFile)) {
    throw new ConfigError(fleetsFile, "missing; run `fleets init` first")
  }
  const { fleets, repos } = parseFile(FleetsFileSchema, fleetsFile)

  const policyFile = path.join(root, "policy.yml")
  const policy = fs.existsSync(policyFile)
    ? parseFile(PolicySchema, policyFile).policy
    : PolicySchema.parse({}).policy

  const loaded = {
    ...loadBlueprints(BUILTIN_DIR, "fleets/"),
    ...loadBlueprints(path.join(root, "blueprints"), ""),
  }

  const blueprints: Config["blueprints"] = {}
  const blueprintDirs: Config["blueprintDirs"] = {}
  for (const [name, { bp, dir }] of Object.entries(loaded)) {
    blueprints[name] = bp
    blueprintDirs[name] = dir
  }

  const jobs: Record<string, Job> = {}
  for (const file of yamlFiles(path.join(root, "jobs"))) {
    const job = parseFile(JobSchema, file)
    if (jobs[job.job]) throw new ConfigError(file, `duplicate job ${job.job}`)
    jobs[job.job] = job
  }

  return { root, fleets, repos, blueprints, blueprintDirs, jobs, policy }
}
