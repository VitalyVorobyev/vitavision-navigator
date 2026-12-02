import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@vitavision/ui";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, test, vi } from "vitest";

import { AppShell } from "./AppShell.tsx";
import { Repos } from "./routes/Repos.tsx";

const repo = (name: string, tier: string, attention: number, reasons: string[]) => ({
  name,
  fullName: `o/${name}`,
  tier,
  tags: [],
  description: `${name} does things`,
  language: "Rust",
  url: `https://github.com/o/${name}`,
  homepage: null,
  defaultBranch: "main",
  visibility: "public",
  archived: false,
  stars: 4,
  forks: 0,
  pushedAt: "2026-12-01T00:00:00Z",
  ci: { status: attention ? "failure" : "success" },
  pulls: { open: 0, external: 0, bots: 0 },
  issues: { open: 0, external: 0, awaitingOwner: 0 },
  release: { tag: "v1.0.0", commitsSince: 3 },
  commits30d: 5,
  packages: [],
  attention,
  attentionReasons: reasons,
});

test("Repos shows the core tier, most attention first", async () => {
  const snapshot = {
    schemaVersion: 1,
    generatedAt: "2026-12-02T04:00:00Z",
    owner: "o",
    repos: [
      repo("calm-lib", "core", 0, []),
      repo("red-lib", "core", 35, ["CI is failing on the default branch"]),
      repo("old-thing", "archive", 0, []),
    ],
    ecosystem: { nodes: [], edges: [] },
    errors: [],
  };
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(Response.json(snapshot))),
  );
  const router = createMemoryRouter([{ element: <AppShell />, children: [{ path: "/repos", element: <Repos /> }] }], {
    initialEntries: ["/repos"],
  });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TooltipProvider>
        <RouterProvider router={router} />
      </TooltipProvider>
    </QueryClientProvider>,
  );
  const names = await screen.findAllByText(/-lib$/);
  expect(names.map((n) => n.textContent)).toEqual(["red-lib", "calm-lib"]);
  expect(screen.queryByText("old-thing")).toBeNull();
  expect(screen.getByText("CI is failing on the default branch")).toBeTruthy();
});
