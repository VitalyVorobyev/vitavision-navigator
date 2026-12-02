import { describe, expect, test } from "bun:test";

import { isoWeek, isoWeekday, itemStatuses, localDate, parseFeedback } from "../src/index.ts";

describe("time", () => {
  test("ISO weeks across year boundaries", () => {
    expect(isoWeek("2026-12-02")).toBe("2026-W49");
    expect(isoWeek("2027-01-01")).toBe("2026-W53");
    expect(isoWeek("2027-01-04")).toBe("2027-W01");
    expect(isoWeek("2025-12-29")).toBe("2026-W01");
    expect(isoWeek("2021-01-03")).toBe("2020-W53");
  });

  test("weekday and local date", () => {
    expect(isoWeekday("2026-12-07")).toBe(1);
    expect(isoWeekday("2026-12-06")).toBe(7);
    // 23:30 UTC on Dec 2 is already Dec 3 in Berlin.
    expect(localDate("Europe/Berlin", new Date("2026-12-02T23:30:00Z"))).toBe("2026-12-03");
  });
});

describe("feedback", () => {
  const now = new Date("2026-12-02T12:00:00Z");
  const line = (o: object) => JSON.stringify({ source: "daily/2026-12-02", ...o });

  test("latest decisive event wins; expired snoozes reopen; bad lines are skipped", () => {
    const events = parseFeedback(
      [
        line({ at: "2026-12-01T08:00:00Z", itemId: "a", type: "dismiss" }),
        line({ at: "2026-12-01T09:00:00Z", itemId: "a", type: "snooze", until: "2026-12-05T00:00:00Z" }),
        line({ at: "2026-12-01T08:00:00Z", itemId: "b", type: "snooze", until: "2026-12-02T00:00:00Z" }),
        line({ at: "2026-12-01T08:00:00Z", itemId: "c", type: "useful" }),
        "{not json",
        line({ at: "2026-12-01T08:00:00Z", itemId: "Bad Id", type: "done" }),
        line({ at: "2026-12-02T08:00:00Z", itemId: "d", type: "done" }),
      ].join("\n"),
    );
    expect(events).toHaveLength(5);
    const s = itemStatuses(events, now);
    expect(s.get("a")).toEqual({ state: "snoozed", until: "2026-12-05T00:00:00Z" });
    expect(s.get("b")).toEqual({ state: "open" });
    expect(s.get("c")).toBeUndefined();
    expect(s.get("d")).toEqual({ state: "done", at: "2026-12-02T08:00:00Z" });
  });
});
