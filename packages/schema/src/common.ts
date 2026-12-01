import { z } from "zod";

/** `YYYY-MM-DD`, a calendar date in the owner's timezone. */
export const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

/** `YYYY-Www`, an ISO-8601 week. */
export const IsoWeek = z.string().regex(/^\d{4}-W\d{2}$/, "expected YYYY-Www");

export const Timestamp = z.iso.datetime({ offset: true });

/** A repository name under the configured owner (`calibration-rs`) or a full name (`owner/repo`). */
export const RepoName = z.string().regex(/^([\w.-]+\/)?[\w.-]+$/, "expected repo or owner/repo");

/** A stable, URL-safe identifier. */
export const Slug = z.string().regex(/^[a-z0-9][a-z0-9._-]*$/, "expected a lowercase slug");

export const Url = z.url();

export const Tier = z.enum(["core", "active", "archive"]);
export type Tier = z.infer<typeof Tier>;

export const Registry = z.enum(["crates", "npm", "pypi"]);
export type Registry = z.infer<typeof Registry>;

/** The four goals every value judgement is made against (see the data repo's config/goals.md). */
export const Goal = z.enum(["adoption", "ecosystem", "professional", "learning"]);
export type Goal = z.infer<typeof Goal>;

export const GOALS = Goal.options;
