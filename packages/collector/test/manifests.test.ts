import { describe, expect, test } from "bun:test";

import { isManifestPath, parseManifests, parsePep508 } from "../src/manifests.ts";

const ROOT = `
[workspace]
members = ["crates/*"]
[workspace.package]
version = "0.4.2"
[workspace.dependencies]
chess-corners = { version = "0.3", features = ["simd"] }
nalgebra = "0.33"
`;

const MEMBER = `
[package]
name = "calib-targets"
version.workspace = true
[dependencies]
chess-corners = { workspace = true }
nalgebra.workspace = true
corr = { package = "corrmatch", version = "=0.2.1" }
local-thing = { path = "../local-thing" }
[dev-dependencies]
approx = "0.5"
`;

describe("parseManifests", () => {
  test("resolves workspace versions, workspace deps and renames", () => {
    const { manifests, errors } = parseManifests(
      new Map([
        ["Cargo.toml", ROOT],
        ["crates/calib-targets/Cargo.toml", MEMBER],
      ]),
    );
    expect(errors).toEqual([]);
    expect(manifests).toHaveLength(1); // the virtual root has no [package]
    const m = manifests[0]!;
    expect(m.version).toBe("0.4.2");
    expect(m.deps).toContainEqual({ name: "chess-corners", requirement: "0.3", kind: "normal" });
    expect(m.deps).toContainEqual({ name: "corrmatch", requirement: "=0.2.1", kind: "normal" });
    expect(m.deps).toContainEqual({ name: "local-thing", requirement: "", kind: "normal" });
    expect(m.deps).toContainEqual({ name: "approx", requirement: "0.5", kind: "dev" });
  });

  test("reads package.json and pyproject.toml", () => {
    const { manifests } = parseManifests(
      new Map([
        [
          "apps/web/package.json",
          JSON.stringify({ name: "web", private: true, dependencies: { "@vitavision/ui": "^0.14.0" }, peerDependencies: { react: "^19" } }),
        ],
        [
          "pyproject.toml",
          `[project]\nname = "Calib_Targets"\nversion = "0.1.0"\ndependencies = ["numpy>=1.26,<3 ; python_version >= '3.10'", "chess-corners[cli]~=0.3"]`,
        ],
      ]),
    );
    const web = manifests.find((m) => m.registry === "npm")!;
    expect(web.publishable).toBe(false);
    expect(web.deps).toContainEqual({ name: "react", requirement: "^19", kind: "peer" });
    const py = manifests.find((m) => m.registry === "pypi")!;
    expect(py.name).toBe("calib-targets");
    expect(py.deps).toContainEqual({ name: "chess-corners", requirement: "~=0.3", kind: "normal" });
  });

  test("reports a broken manifest instead of throwing", () => {
    const { manifests, errors } = parseManifests(new Map([["package.json", "{ nope"]]));
    expect(manifests).toEqual([]);
    expect(errors[0]).toStartWith("package.json:");
  });
});

test("isManifestPath skips vendored, example and build paths", () => {
  expect(isManifestPath("crates/core/Cargo.toml")).toBe(true);
  expect(isManifestPath("examples/demo/Cargo.toml")).toBe(false);
  expect(isManifestPath("web/node_modules/x/package.json")).toBe(false);
  expect(isManifestPath(".github/actions/x/package.json")).toBe(false);
  expect(isManifestPath("README.md")).toBe(false);
});

test("parsePep508 normalises names and strips markers and extras", () => {
  expect(parsePep508("Foo_Bar[extra] >= 1.0 ; sys_platform == 'linux'")).toEqual({ name: "foo-bar", requirement: ">= 1.0" });
});
