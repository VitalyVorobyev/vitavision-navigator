import { describe, expect, test } from "bun:test";

import { DailyBrief, QueueTask, ReposConfig, briefTimestampProblems, schemaForPath, paths } from "../src/index.ts";

const item = {
  id: "calibration-rs-ci-red",
  repo: "calibration-rs",
  title: "Fix the red CI on calibration-rs main",
  why: "Main has been red for two days; every contributor PR inherits the failure.",
  category: "fix",
  effort: "S",
  value: { score: 72, adoption: 3, ecosystem: 4, professional: 3, learning: 0 },
  evidence: [{ label: "Failing run", url: "https://github.com/VitalyVorobyev/calibration-rs/actions/runs/1" }],
  actions: [
    { type: "delegate", label: "Fix it", repo: "calibration-rs", instructions: "Investigate the failing clippy job and fix the lint." },
  ],
};

describe("DailyBrief", () => {
  test("accepts a well-formed brief and fills defaults", () => {
    const brief = DailyBrief.parse({
      schemaVersion: 1,
      kind: "daily",
      date: "2026-12-01",
      generatedAt: "2026-12-01T05:31:00Z",
      summary: "One fire to put out, then a release.",
      items: [item],
    });
    expect(brief.alsoNoticed).toEqual([]);
    expect(brief.items[0]?.actions[0]?.type).toBe("delegate");
  });

  test("rejects an empty item list and a bad date", () => {
    const base = { schemaVersion: 1, kind: "daily", generatedAt: "2026-12-01T05:31:00Z", summary: "x" };
    expect(DailyBrief.safeParse({ ...base, date: "2026-12-01", items: [] }).success).toBe(false);
    expect(DailyBrief.safeParse({ ...base, date: "1 Dec", items: [item] }).success).toBe(false);
  });

  test("rejects an unknown action type", () => {
    const bad = { ...item, actions: [{ type: "merge", label: "Merge" }] };
    const result = DailyBrief.safeParse({
      schemaVersion: 1,
      kind: "daily",
      date: "2026-12-01",
      generatedAt: "2026-12-01T05:31:00Z",
      summary: "x",
      items: [bad],
    });
    expect(result.success).toBe(false);
  });
});

describe("ReposConfig", () => {
  test("defaults timezone, tags and packages", () => {
    const config = ReposConfig.parse({ owner: "VitalyVorobyev", repos: [{ repo: "ringgrid", tier: "active" }] });
    expect(config.timezone).toBe("Europe/Berlin");
    expect(config.repos[0]?.tags).toEqual([]);
  });
});

describe("QueueTask", () => {
  test("requires a slug id", () => {
    const task = {
      schemaVersion: 1,
      id: "Not A Slug",
      createdAt: "2026-12-01T06:00:00Z",
      updatedAt: "2026-12-01T06:00:00Z",
      status: "approved",
      repo: "x",
      title: "t",
      instructions: "i",
    };
    expect(QueueTask.safeParse(task).success).toBe(false);
    expect(QueueTask.safeParse({ ...task, id: "fix-readme-typo" }).success).toBe(true);
  });
});

describe("schemaForPath", () => {
  test("maps data-repo paths to schemas", () => {
    expect(schemaForPath(paths.daily("2026-12-01"))).toBe(DailyBrief);
    expect(schemaForPath(paths.snapshotDated("2026-12-01"))).toBeDefined();
    expect(schemaForPath(paths.weekly("2026-W49"))).toBeDefined();
    expect(schemaForPath(paths.roadmap("ringgrid"))).toBeUndefined();
  });
});

describe("briefTimestampProblems", () => {
  const now = new Date("2026-12-03T05:33:00Z");

  test("accepts the time of writing, with a few minutes of skew", () => {
    expect(briefTimestampProblems({ generatedAt: "2026-12-03T06:33:00+01:00", snapshotAt: "2026-12-03T04:10:00Z" }, now)).toEqual([]);
    expect(briefTimestampProblems({ generatedAt: "2026-12-03T05:40:00Z" }, now)).toEqual([]);
  });

  test("rejects a generatedAt in the future", () => {
    // The 2026-12-03 brief: written at 05:33 UTC, stamped 07:30 Berlin (06:30 UTC).
    const problems = briefTimestampProblems({ generatedAt: "2026-12-03T07:30:00+01:00" }, now);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain("in the future");
  });

  test("rejects a generatedAt earlier than its snapshot", () => {
    const problems = briefTimestampProblems({ generatedAt: "2026-12-03T04:00:00Z", snapshotAt: "2026-12-03T04:10:00Z" }, now);
    expect(problems).toEqual(["generatedAt: 2026-12-03T04:00:00Z is earlier than snapshotAt 2026-12-03T04:10:00Z"]);
  });
});
