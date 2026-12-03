import { expect, test } from "bun:test";

import { registryLookup } from "../src/registries.ts";

/** Answers registry URLs from a map; anything else is a 404. */
const fakeFetch = (routes: Record<string, unknown>) => (url: string) =>
  Promise.resolve(url in routes ? Response.json(routes[url]) : new Response("{}", { status: 404 }));

test("crates.io: an rc published after the last stable release is the latest version", async () => {
  const lookup = registryLookup(
    fakeFetch({
      "https://crates.io/api/v1/crates/vision-calibration-core": {
        crate: { max_stable_version: "0.18.0", max_version: "1.0.0-rc.3", downloads: 10, recent_downloads: 4 },
        versions: [
          { num: "1.0.0-rc.4", created_at: "2026-12-04T00:00:00Z", yanked: true },
          { num: "1.0.0-rc.3", created_at: "2026-12-03T08:46:37Z", yanked: false },
          { num: "0.18.0", created_at: "2026-11-06T19:13:19Z", yanked: false },
        ],
      },
    }),
    0,
  );
  expect(await lookup("crates", "vision-calibration-core")).toMatchObject({ version: "1.0.0-rc.3", downloadsTotal: 10 });
});

test("PyPI: the releases decide, info.version is the stable fallback", async () => {
  const file = (at: string, yanked = false) => [{ upload_time_iso_8601: at, yanked }];
  const lookup = registryLookup(
    fakeFetch({
      "https://pypi.org/pypi/fresh/json": {
        info: { version: "0.18.0" },
        releases: { "0.18.0": file("2026-11-06T00:00:00Z"), "1.0.0rc1": file("2026-12-02T00:00:00Z"), "1.0.0rc2": [] },
      },
      "https://pypi.org/pypi/stable/json": {
        info: { version: "0.18.0" },
        releases: { "0.18.0": file("2026-11-06T00:00:00Z"), "1.0.0rc1": file("2026-12-02T00:00:00Z", true) },
      },
    }),
    0,
  );
  expect((await lookup("pypi", "fresh"))?.version).toBe("1.0.0rc1");
  expect((await lookup("pypi", "stable"))?.version).toBe("0.18.0");
});
