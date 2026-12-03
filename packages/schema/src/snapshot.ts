import { z } from "zod";

import { Registry, Tier, Timestamp, Url } from "./common.ts";

/** `cancelled`: the head's checks were cancelled (or all skipped) and none failed; not a failure. */
export const CiStatus = z.enum(["success", "failure", "running", "cancelled", "none", "unknown"]);
export type CiStatus = z.infer<typeof CiStatus>;

export const PackageSnapshot = z.object({
  registry: Registry,
  name: z.string(),
  version: z.string().optional(),
  downloadsTotal: z.number().int().nonnegative().optional(),
  /** Registry-specific recent window: crates.io 90 days, npm last month, PyPI last month. */
  downloadsRecent: z.number().int().nonnegative().optional(),
  url: Url.optional(),
});
export type PackageSnapshot = z.infer<typeof PackageSnapshot>;

export const RepoSnapshot = z.object({
  name: z.string(),
  fullName: z.string(),
  tier: Tier,
  tags: z.array(z.string()),
  group: z.string().optional(),
  description: z.string().nullable(),
  language: z.string().nullable(),
  url: Url,
  homepage: z.string().nullable(),
  defaultBranch: z.string(),
  visibility: z.enum(["public", "private"]),
  archived: z.boolean(),
  stars: z.number().int(),
  forks: z.number().int(),
  pushedAt: Timestamp.nullable(),
  ci: z.object({
    status: CiStatus,
    workflow: z.string().optional(),
    url: Url.optional(),
    at: Timestamp.optional(),
    /** Failing checks on the head commit, `Workflow / job` for Actions, the check's name for third-party ones. */
    failing: z.array(z.string()).optional(),
  }),
  pulls: z.object({
    open: z.number().int(),
    /** Open PRs authored by someone other than the owner or a bot. */
    external: z.number().int(),
    /** Open PRs authored by bots (dependabot, renovate). */
    bots: z.number().int(),
    oldestExternalDays: z.number().int().optional(),
  }),
  issues: z.object({
    open: z.number().int(),
    external: z.number().int(),
    /** External issues with no comment from the owner yet. */
    awaitingOwner: z.number().int(),
  }),
  release: z.object({
    tag: z.string().optional(),
    at: Timestamp.optional(),
    url: Url.optional(),
    /** The latest release is a prerelease (an rc, a beta). */
    prerelease: z.boolean().optional(),
    /** Commits on the default branch since the last release tag; absent when unknown. */
    commitsSince: z.number().int().optional(),
  }),
  commits30d: z.number().int(),
  packages: z.array(PackageSnapshot),
  /** 0–100: how much this repo needs the owner's attention, computed by the collector. */
  attention: z.number().min(0).max(100),
  attentionReasons: z.array(z.string()),
});
export type RepoSnapshot = z.infer<typeof RepoSnapshot>;

export const EcosystemNode = z.object({
  /** `registry:name`, e.g. `crates:chess-corners`. */
  id: z.string(),
  registry: Registry,
  name: z.string(),
  repo: z.string(),
  version: z.string().optional(),
});
export type EcosystemNode = z.infer<typeof EcosystemNode>;

export const EcosystemEdge = z.object({
  /** The dependent package. */
  from: z.string(),
  /** The dependency (one of the owner's own packages). */
  to: z.string(),
  requirement: z.string(),
  /** The requirement does not admit the dependency's latest published version. */
  stale: z.boolean(),
  kind: z.enum(["normal", "dev", "build", "peer"]).default("normal"),
});
export type EcosystemEdge = z.infer<typeof EcosystemEdge>;

/** `snapshots/latest.json`, and `snapshots/YYYY/MM-DD.json` for history. */
export const Snapshot = z.object({
  schemaVersion: z.literal(1),
  generatedAt: Timestamp,
  owner: z.string(),
  repos: z.array(RepoSnapshot),
  ecosystem: z.object({
    nodes: z.array(EcosystemNode),
    edges: z.array(EcosystemEdge),
  }),
  /** Repos that could not be collected this run, with the reason. */
  errors: z.array(z.object({ repo: z.string(), error: z.string() })).default([]),
});
export type Snapshot = z.infer<typeof Snapshot>;
