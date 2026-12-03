import { expect, test } from "bun:test";

import { cargoToNpm, isPrerelease, isStale, latestVersion, pep440ToNpm, pep440ToSemver } from "../src/versions.ts";

test("cargo requirements are caret by default", () => {
  expect(cargoToNpm("0.3")).toBe("^0.3");
  expect(cargoToNpm("=0.2.1")).toBe("0.2.1");
  expect(cargoToNpm(">=0.2, <0.4")).toBe(">=0.2 <0.4");
  expect(isStale("crates", "0.3", "0.3.9")).toBe(false);
  expect(isStale("crates", "0.3", "0.4.0")).toBe(true);
  expect(isStale("crates", "1.2", "1.9.0")).toBe(false);
  expect(isStale("crates", "=0.2.1", "0.2.2")).toBe(true);
});

test("npm ranges, and unpinned requirements are never stale", () => {
  expect(isStale("npm", "^0.14.0", "0.14.3")).toBe(false);
  expect(isStale("npm", "^0.13.0", "0.14.3")).toBe(true);
  expect(isStale("npm", "workspace:*", "9.9.9")).toBe(false);
  expect(isStale("crates", "", "0.5.0")).toBe(false);
  expect(isStale("npm", "^1.0.0", undefined)).toBe(false);
});

test("PEP 440 specifiers", () => {
  expect(pep440ToNpm("~=0.3")).toBe(">=0.3.0 <1.0.0");
  expect(pep440ToNpm("~=1.4.2")).toBe(">=1.4.2 <1.5.0");
  expect(pep440ToNpm(">=1.0,!=1.2")).toBe(">=1.0");
  expect(isStale("pypi", ">=0.2,<0.4", "0.5.0")).toBe(true);
  expect(isStale("pypi", "==0.3.*", "0.3.4")).toBe(false);
});

test("a pin ahead of the latest stable release is not stale", () => {
  expect(isStale("crates", "=1.0.0-rc.1", "0.18.0")).toBe(false);
  expect(isStale("pypi", "==1.0.0rc1", "0.18.0")).toBe(false);
  expect(isStale("crates", "=0.17.0", "0.18.0")).toBe(true);
});

test("an exact prerelease pin is behind a newer prerelease", () => {
  expect(isStale("crates", "=1.0.0-rc.1", "1.0.0-rc.3")).toBe(true);
  expect(isStale("crates", "=1.0.0-rc.3", "1.0.0-rc.3")).toBe(false);
  // Cargo's default caret admits later prereleases of the same version.
  expect(isStale("crates", "1.0.0-rc.1", "1.0.0-rc.3")).toBe(false);
  // The previous stable line is behind an rc of the next one; an open range is not.
  expect(isStale("crates", "0.18", "1.0.0-rc.3")).toBe(true);
  expect(isStale("crates", ">=0.18", "1.0.0-rc.3")).toBe(false);
  expect(isStale("pypi", "==1.0.0rc1", "1.0.0rc3")).toBe(true);
  expect(isStale("pypi", ">=1.0.0rc1", "1.0.0rc3")).toBe(false);
  expect(isStale("pypi", "~=0.18", "1.0.0rc3")).toBe(true);
});

test("PEP 440 versions as semver", () => {
  expect(pep440ToSemver("1.0.0rc3")).toBe("1.0.0-rc.3");
  expect(pep440ToSemver("1.0a1")).toBe("1.0.0-a.1");
  expect(pep440ToSemver("2.1.dev4")).toBe("2.1.0-dev.4");
  expect(pep440ToSemver("1.2.post1")).toBe("1.2.0+post.1");
  expect(pep440ToNpm("==1.0.0rc1")).toBe("1.0.0-rc.1");
  expect(isPrerelease("pypi", "1.0.0rc3")).toBe(true);
  expect(isPrerelease("pypi", "1.2.post1")).toBe(false);
  expect(isPrerelease("crates", "1.0.0-rc.3")).toBe(true);
  expect(isPrerelease("crates", "0.18.0")).toBe(false);
});

test("the latest version is a prerelease only while it is the newest release and ahead of stable", () => {
  const crates = [
    { version: "1.0.0-rc.3", at: "2026-12-03T08:46:37Z" },
    { version: "1.0.0-rc.2", at: "2026-12-01T16:12:23Z" },
    { version: "0.18.0", at: "2026-11-06T19:13:19Z" },
  ];
  expect(latestVersion("crates", "0.18.0", crates)).toBe("1.0.0-rc.3");
  // A stable backport published after an abandoned alpha: the stable line is the latest.
  const backport = [
    { version: "2.0.0-alpha.1", at: "2026-01-01T00:00:00Z" },
    { version: "1.5.0", at: "2026-06-01T00:00:00Z" },
  ];
  expect(latestVersion("crates", "1.5.0", backport)).toBe("1.5.0");
  // An rc of a version older than the latest stable (a patch release candidate) does not win.
  expect(latestVersion("crates", "1.0.0", [{ version: "0.9.1-rc.1", at: "2026-12-01T00:00:00Z" }])).toBe("1.0.0");
  // Only prereleases published so far.
  expect(latestVersion("crates", null, [{ version: "0.1.0-alpha.1", at: "2026-12-01T00:00:00Z" }])).toBe("0.1.0-alpha.1");
  expect(
    latestVersion("pypi", "0.18.0", [
      { version: "1.0.0rc1", at: "2026-12-02T00:00:00Z" },
      { version: "0.18.0", at: "2026-11-06T00:00:00Z" },
    ]),
  ).toBe("1.0.0rc1");
  expect(latestVersion("pypi", "0.18.0", [])).toBe("0.18.0");
});
