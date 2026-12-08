import { expect, test } from "vitest";

import { parseDataFile } from "./api.ts";

const brief = {
  schemaVersion: 1,
  kind: "daily",
  date: "2026-12-08",
  generatedAt: "2026-12-08T06:33:38+01:00",
  snapshotAt: "2026-12-08T04:01:02.948Z",
  summary: "One thing.",
  items: [
    {
      id: "suite-images-red",
      repo: "calibration-rs",
      title: "Find out why Suite images fails",
      why: "It has failed three weeks running.",
      category: "fix",
      effort: "S",
      value: { score: 42, adoption: 2, ecosystem: 2, professional: 4, learning: 0 },
      evidence: [],
      actions: [{ type: "issue", repo: "calibration-rs", label: "File the issue", title: "Suite images red", body: "Details." }],
    },
  ],
  alsoNoticed: [],
};

test("parseDataFile fills schema defaults the writer left out", () => {
  const parsed = parseDataFile<{ items: { actions: { labels?: string[] }[] }[] }>("briefs/daily/2026-12-08.json", brief);
  expect(parsed.items[0]!.actions[0]!.labels).toEqual([]);
});

test("parseDataFile names the path when a document doesn't match its schema", () => {
  expect(() => parseDataFile("briefs/daily/2026-12-08.json", { ...brief, items: "nope" })).toThrow(
    /briefs\/daily\/2026-12-08\.json.*items/,
  );
});

test("parseDataFile passes documents without a schema through", () => {
  const raw = { anything: true };
  expect(parseDataFile("state/other.json", raw)).toBe(raw);
});
