import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { TooltipProvider } from "@vitavision/ui";
import { createMemoryRouter, RouterProvider } from "react-router";
import { expect, test, vi } from "vitest";

import { AppShell } from "./AppShell.tsx";
import { Repos } from "./routes/Repos.tsx";

test("renders the tracked repos by tier inside the shell", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        Response.json({
          owner: "o",
          timezone: "Europe/Berlin",
          orgs: [],
          repos: [
            { repo: "calibration-rs", tier: "core", tags: ["rust"], packages: [] },
            { repo: "old-thing", tier: "archive", tags: [], packages: [] },
          ],
        }),
      ),
    ),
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
  expect(await screen.findByText("calibration-rs")).toBeTruthy();
  expect(screen.getByText("Core · 1")).toBeTruthy();
  expect(screen.getAllByRole("link", { name: /Today/ }).length).toBeGreaterThan(0);
});
