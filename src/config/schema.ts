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

export const OutputKind = z.enum(["pr", "report", "issue"])

const RunStep = z
  .object({
    run: z.string().min(1),
    as: z.string().optional(),
    /** Hand a failure back to the agent this many times before stopping. */
    retry_agent: z.number().int().min(1).optional(),
    /** Runs again after an agent fixed failing CI (see the blueprint's fix). */
    recheck: z.literal(true).optional(),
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
    /**
     * When the PR's own CI fails, hand it to an agent, with this instruction.
     * Blueprints with an agent step don't need it: that agent gets the failure,
     * and this instruction too if there is one.
     */
    fix: z
      .object({ instruction: z.string().min(1) })
      .strict()
      .optional(),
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

/**
 * When a job should run. fleets starts nothing itself: `schedule` is text for
 * people and for your own scheduler, and `fleets status` shows it.
 */
export const TriggerSchema = z.union([
  z.object({ schedule: z.string().min(1) }).strict(),
  z.object({ manual: z.literal(true) }).strict(),
])

/**
 * What a minion does after it opens a PR: wait for the target repo's CI, and
 * hand over only a green PR. See src/ci/verdict.ts.
 */
export const CiPolicySchema = z
  .object({
    /** Give up on checks that haven't finished after this many minutes. */
    wait_minutes: z.number().int().positive().default(120),
    /** With no checks at all after this many minutes, the repo has no CI. */
    no_checks_minutes: z.number().int().min(0).default(15),
    /** Agent blueprints: hand failing checks back to the agent this many times. */
    fix_rounds: z.number().int().min(0).default(1),
    /** A green draft: mark it ready for review, or leave it a draft. */
    on_green: z.enum(["ready", "keep"]).default("ready"),
    /** Still red (or timed out) after the fix rounds: close the PR, or leave it. */
    on_red: z.enum(["close", "keep"]).default("close"),
    /** Check names that never count, e.g. a deploy preview. */
    ignore_checks: z.array(z.string()).default([]),
  })
  .strict()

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
    /** Tightens policy.ci for this job; it can never loosen it. */
    ci: CiPolicySchema.partial().optional(),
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
        /** Waiting for each PR's CI; jobs can override it. */
        ci: CiPolicySchema.default({}),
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
    jobs: z
      .record(
        z.string(),
        z
          .object({
            /** false skips this one job in this repo. */
            enabled: z.boolean().default(true),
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
export type CiPolicy = z.infer<typeof CiPolicySchema>
