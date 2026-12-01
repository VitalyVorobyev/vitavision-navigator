import { z } from "zod";

import { Registry, RepoName, Tier } from "./common.ts";

export const PackageRef = z.object({
  registry: Registry,
  name: z.string().min(1),
  /** Path of the manifest inside the repo, when it is not at the root or there are several. */
  manifest: z.string().optional(),
});
export type PackageRef = z.infer<typeof PackageRef>;

export const RepoEntry = z.object({
  repo: RepoName,
  tier: Tier,
  tags: z.array(z.string()).default([]),
  /** A grouping shown in the navigator, e.g. "calibration" or "apps". */
  group: z.string().optional(),
  /**
   * Published packages built from this repo. The collector also discovers packages from root manifests;
   * entries here add to, and override, what it finds.
   */
  packages: z.array(PackageRef).default([]),
  /** One line of the owner's own words about the repo, given to every agent run. */
  note: z.string().optional(),
});
export type RepoEntry = z.infer<typeof RepoEntry>;

/** `config/repos.yaml` in the data repo. */
export const ReposConfig = z.object({
  owner: z.string().min(1),
  timezone: z.string().default("Europe/Berlin"),
  /** Extra owners (orgs) whose repos may appear in `repos` as full names. */
  orgs: z.array(z.string()).default([]),
  repos: z.array(RepoEntry),
});
export type ReposConfig = z.infer<typeof ReposConfig>;
