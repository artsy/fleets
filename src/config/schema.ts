import { z } from "zod"

const name = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]*$/, "use lowercase letters, digits and dashes")

/** A group of repos, chosen by rules. The config repo alone decides membership. */
export const FleetSchema = z
  .object({
    match: z
      .object({
        topics: z.array(z.string()).optional(),
        languages: z.array(z.string()).optional(),
        names: z.array(z.string()).optional(),
        all: z.boolean().optional(),
      })
      .strict()
      .default({}),
    exclude: z.array(z.string()).default([]),
  })
  .strict()

export const OutputKind = z.enum(["pr", "report", "comment", "issue"])

const RunStep = z
  .object({
    run: z.string().min(1),
    as: z.string().optional(),
    /** Hand a failure back to the agent this many times before stopping. */
    retry_agent: z.number().int().min(1).optional(),
  })
  .strict()

const AgentStep = z
  .object({
    agent: z
      .object({
        skill: z.string().optional(),
        instruction: z.string().optional(),
        input: z.string().optional(),
        max_files: z.number().int().positive().optional(),
      })
      .strict()
      .refine((a) => a.skill || a.instruction, {
        message: "an agent step needs a skill or an instruction",
      }),
  })
  .strict()

const PublishStep = z.object({ publish: OutputKind }).strict()

export const StepSchema = z.union([RunStep, AgentStep, PublishStep])

export const BlueprintSchema = z
  .object({
    blueprint: name,
    description: z.string().optional(),
    output: OutputKind,
    steps: z.array(StepSchema).min(1),
  })
  .strict()

/**
 * Which agent tool runs `agent:` steps, and with which model. Lives in policy
 * (org default) and jobs (override), never in blueprints, so a blueprint works
 * with any tool and any model.
 */
export const AgentConfigSchema = z
  .object({
    /** The agent tool, e.g. claude-code, codex, opencode, gemini-cli, copilot. */
    harness: z.string().min(1).optional(),
    /** Model name as the tool or gateway knows it. */
    model: z.string().min(1).optional(),
    /** Name of the env var holding a gateway URL (e.g. LiteLLM), if any. */
    base_url_env: z
      .string()
      .regex(/^[A-Z_][A-Z0-9_]*$/)
      .optional(),
    /** Name of the env var holding the API key. */
    api_key_env: z
      .string()
      .regex(/^[A-Z_][A-Z0-9_]*$/)
      .optional(),
  })
  .strict()

/** Owners and teams, as GitHub writes them: login, @login or @org/team. */
const reviewerList = z.array(z.string().min(1)).min(1)

/**
 * Who reviews fleets PRs. Sources are tried in order; the first that gives
 * anyone wins. config: reviewers set on the job or repo. codeowners: the
 * target repo's CODEOWNERS for the changed files. recent_authors: the people
 * who last changed those files, kept only if they are in `team`.
 */
export const ReviewersSchema = z
  .object({
    from: z
      .array(z.enum(["config", "codeowners", "recent_authors"]))
      .min(1)
      .default(["config", "codeowners", "recent_authors"]),
    /** Most reviewers to request from codeowners or recent authors, users and teams together. */
    count: z.number().int().positive().default(2),
    /** org/team whose members may be picked from recent authors; without it, recent_authors is skipped. */
    team: z
      .string()
      .regex(/^[\w.-]+\/[\w.-]+$/, "use org/team")
      .optional(),
  })
  .strict()

export const TriggerSchema = z.union([
  z.object({ schedule: z.string().min(1) }).strict(),
  z.object({ event: z.enum(["pull_request", "issue_comment"]) }).strict(),
  z.object({ manual: z.literal(true) }).strict(),
])

export const JobSchema = z
  .object({
    job: name,
    blueprint: z.string().min(1),
    fleet: z.string().min(1),
    trigger: TriggerSchema,
    limits: z
      .object({
        open_prs_per_repo: z.number().int().positive().optional(),
        max_files: z.number().int().positive().optional(),
      })
      .strict()
      .default({}),
    dry_run: z.boolean().default(true),
    agent: AgentConfigSchema.optional(),
    /** Reviewers for this job's PRs, before CODEOWNERS and recent authors. */
    reviewers: reviewerList.optional(),
  })
  .strict()

export const PolicySchema = z
  .object({
    policy: z
      .object({
        /** New jobs report only for this many days before they may open PRs. */
        dry_run_days: z.number().int().min(0).default(14),
        max_open_prs_per_job_per_repo: z.number().int().positive().default(1),
        max_retry_rounds: z.number().int().min(0).default(2),
        /** Pause a job whose merge rate drops below this, once it has enough history. */
        min_merge_rate: z.number().min(0).max(1).default(0.5),
        min_prs_before_auto_pause: z.number().int().positive().default(10),
        /** Default agent tool and model for every job. */
        agent: AgentConfigSchema.default({}),
        /** How each PR's reviewers are picked. */
        reviewers: ReviewersSchema.default({}),
      })
      .strict()
      .default({}),
  })
  .strict()

/**
 * Per-repo overrides, in the config repo's fleets.yml under `repos:`. Target
 * repos hold no fleets config: everything is decided here.
 */
export const RepoOverrideSchema = z
  .object({
    /** Skip the repo for every job. */
    pause: z.boolean().default(false),
    /** Reviewers for fleets PRs in this repo, over the job's. */
    reviewers: reviewerList.optional(),
    jobs: z
      .record(
        z.string(),
        z
          .object({
            /** false skips this one job in this repo. */
            enabled: z.boolean().default(true),
            /** Paths the job leaves alone in this repo. */
            ignore: z.array(z.string()).default([]),
          })
          .strict(),
      )
      .default({}),
  })
  .strict()

export const FleetsFileSchema = z
  .object({
    fleets: z.record(name, FleetSchema),
    /** Per-repo overrides, keyed by repo name as fleets match it. */
    repos: z.record(z.string(), RepoOverrideSchema).default({}),
  })
  .strict()

export type Fleet = z.infer<typeof FleetSchema>
export type FleetsFile = z.infer<typeof FleetsFileSchema>
export type Step = z.infer<typeof StepSchema>
export type Blueprint = z.infer<typeof BlueprintSchema>
export type Job = z.infer<typeof JobSchema>
export type Policy = z.infer<typeof PolicySchema>["policy"]
export type RepoOverride = z.infer<typeof RepoOverrideSchema>
export type OutputKind = z.infer<typeof OutputKind>
export type AgentConfig = z.infer<typeof AgentConfigSchema>
export type Reviewers = z.infer<typeof ReviewersSchema>
