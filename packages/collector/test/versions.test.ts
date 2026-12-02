import { expect, test } from "bun:test";

import { cargoToNpm, isStale, pep440ToNpm } from "../src/versions.ts";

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
