import { expect, test } from "vitest";

import { layout, repoGraph, stalePins } from "./graph.ts";

const node = (id: string, repo: string) => ({ id, registry: "crates" as const, name: id.split(":")[1] ?? id, repo });
const edge = (from: string, to: string, stale = false) => ({ from, to, requirement: "0.1", stale, kind: "normal" as const });

const snapshot = {
  ecosystem: {
    nodes: [
      node("crates:ui", "o/lab-ui"),
      node("crates:targets", "o/targets"),
      node("crates:calib", "o/calib"),
      node("crates:app", "o/app"),
      node("crates:app2", "o/app"),
    ],
    edges: [
      edge("crates:targets", "crates:ui"),
      edge("crates:calib", "crates:targets", true),
      edge("crates:app", "crates:calib"),
      edge("crates:app2", "crates:calib", true),
      edge("crates:app", "crates:ui"),
    ],
  },
};

test("repoGraph collapses package edges into dependency → dependent repo edges", () => {
  const g = repoGraph(snapshot);
  expect(g.repos).toEqual(["o/app", "o/calib", "o/lab-ui", "o/targets"]);
  const calibToApp = g.edges.find((e) => e.from === "o/calib" && e.to === "o/app");
  expect(calibToApp?.packages).toHaveLength(2);
  expect(calibToApp?.stale).toBe(1);
});

test("layout puts every dependency in an earlier layer than its dependents", () => {
  const g = repoGraph(snapshot);
  const placed = new Map(layout(g).map((p) => [p.repo, p]));
  expect(placed.get("o/lab-ui")?.layer).toBe(0);
  for (const e of g.edges) expect(placed.get(e.from)!.layer).toBeLessThan(placed.get(e.to)!.layer);
});

test("layout survives a cycle", () => {
  const cyclic = {
    ecosystem: {
      nodes: [node("crates:a", "o/a"), node("crates:b", "o/b")],
      edges: [edge("crates:a", "crates:b"), edge("crates:b", "crates:a")],
    },
  };
  expect(layout(repoGraph(cyclic))).toHaveLength(2);
});

test("stalePins groups workspace members that carry the same old pin", () => {
  const snap = {
    ecosystem: {
      nodes: [
        { ...node("crates:targets", "o/targets"), version: "0.18.0" },
        node("crates:calib-a", "o/calib"),
        node("crates:calib-b", "o/calib"),
      ],
      edges: [
        edge("crates:calib-a", "crates:targets", true),
        edge("crates:calib-b", "crates:targets", true),
        edge("crates:calib-b", "crates:targets"),
      ],
    },
  };
  expect(stalePins(snap)).toEqual([
    { repo: "o/calib", dependency: "targets", latest: "0.18.0", requirements: ["0.1"], dependents: ["calib-a", "calib-b"] },
  ]);
});
