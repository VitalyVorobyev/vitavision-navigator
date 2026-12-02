/**
 * Reads the package manifests of a repo: which packages it publishes, and what they depend on.
 * Pure functions over file text; the collector fetches the files.
 */
import type { EcosystemEdge, Registry } from "@navigator/schema";

export type DepKind = EcosystemEdge["kind"];

export interface Dependency {
  /** The registry name of the dependency (after Cargo `package = ` renames). */
  name: string;
  /** The version requirement as written; empty when there is none (path, git or workspace deps). */
  requirement: string;
  kind: DepKind;
}

export interface Manifest {
  registry: Registry;
  /** Path inside the repo. */
  path: string;
  name: string;
  version?: string;
  /** False for `publish = false` crates and `"private": true` npm packages. */
  publishable: boolean;
  deps: Dependency[];
}

/** Manifest file names, by registry. */
export const MANIFEST_FILES: Record<string, Registry> = { "Cargo.toml": "crates", "package.json": "npm", "pyproject.toml": "pypi" };

/** Paths whose manifests are never real packages: vendored code, fixtures, examples, build output. */
const SKIP = /(^|\/)(node_modules|target|vendor|third_party|fixtures?|testdata|examples?|benches|dist|build|\.[^/]+)\//;

export function isManifestPath(path: string): boolean {
  const file = path.split("/").at(-1) ?? "";
  return file in MANIFEST_FILES && !SKIP.test(path);
}

type Table = Record<string, unknown>;
const isTable = (v: unknown): v is Table => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);

/**
 * Parses one Cargo.toml. `workspaceRoot` is the parsed root Cargo.toml, for `version.workspace = true`
 * and `dep = { workspace = true }`. Returns null for a virtual workspace manifest (no `[package]`).
 */
export function parseCargo(path: string, text: string, workspaceRoot?: Table): Manifest | null {
  const toml = Bun.TOML.parse(text) as Table;
  const pkg = toml["package"];
  if (!isTable(pkg)) return null;
  const name = str(pkg["name"]);
  if (!name) return null;

  const ws = isTable(workspaceRoot?.["workspace"]) ? workspaceRoot["workspace"] : isTable(toml["workspace"]) ? toml["workspace"] : {};
  const wsPackage = isTable(ws["package"]) ? ws["package"] : {};
  const wsDeps = isTable(ws["dependencies"]) ? ws["dependencies"] : {};

  const rawVersion = pkg["version"];
  const version = isTable(rawVersion) && rawVersion["workspace"] === true ? str(wsPackage["version"]) : str(rawVersion);

  const deps: Dependency[] = [];
  const sections: [string, DepKind][] = [
    ["dependencies", "normal"],
    ["dev-dependencies", "dev"],
    ["build-dependencies", "build"],
  ];
  for (const [section, kind] of sections) {
    const table = toml[section];
    if (!isTable(table)) continue;
    for (const [key, spec] of Object.entries(table)) {
      let resolved: unknown = spec;
      if (isTable(spec) && spec["workspace"] === true) resolved = wsDeps[key] ?? spec;
      if (typeof resolved === "string") deps.push({ name: key, requirement: resolved, kind });
      else if (isTable(resolved)) deps.push({ name: str(resolved["package"]) ?? key, requirement: str(resolved["version"]) ?? "", kind });
    }
  }

  return { registry: "crates", path, name, ...(version ? { version } : {}), publishable: pkg["publish"] !== false, deps };
}

export function parsePackageJson(path: string, text: string): Manifest | null {
  const json = JSON.parse(text) as Table;
  const name = str(json["name"]);
  if (!name) return null;
  const version = str(json["version"]);
  const deps: Dependency[] = [];
  const sections: [string, DepKind][] = [
    ["dependencies", "normal"],
    ["devDependencies", "dev"],
    ["peerDependencies", "peer"],
  ];
  for (const [section, kind] of sections) {
    const table = json[section];
    if (!isTable(table)) continue;
    for (const [dep, req] of Object.entries(table)) deps.push({ name: dep, requirement: str(req) ?? "", kind });
  }
  return { registry: "npm", path, name, ...(version ? { version } : {}), publishable: json["private"] !== true, deps };
}

/** A PEP 508 requirement: `numpy>=1.26,<3 ; python_version >= "3.10"` → name and specifier. */
export function parsePep508(spec: string): { name: string; requirement: string } | null {
  const m = spec
    .split(";")[0]
    ?.trim()
    .match(/^([A-Za-z0-9][A-Za-z0-9._-]*)\s*(\[[^\]]*\])?\s*(.*)$/);
  if (!m?.[1]) return null;
  return { name: m[1].toLowerCase().replace(/[._]+/g, "-"), requirement: (m[3] ?? "").replace(/^\(|\)$/g, "").trim() };
}

export function parsePyproject(path: string, text: string): Manifest | null {
  const toml = Bun.TOML.parse(text) as Table;
  const project = toml["project"];
  if (!isTable(project)) return null;
  const name = str(project["name"]);
  if (!name) return null;
  const version = str(project["version"]);
  const deps: Dependency[] = [];
  const add = (list: unknown, kind: DepKind) => {
    if (!Array.isArray(list)) return;
    for (const spec of list) {
      const parsed = typeof spec === "string" ? parsePep508(spec) : null;
      if (parsed) deps.push({ ...parsed, kind });
    }
  };
  add(project["dependencies"], "normal");
  const groups = toml["dependency-groups"];
  if (isTable(groups)) for (const list of Object.values(groups)) add(list, "dev");
  const classifiers = Array.isArray(project["classifiers"]) ? project["classifiers"] : [];
  const publishable = !classifiers.includes("Private :: Do Not Upload");
  return { registry: "pypi", path, name: name.toLowerCase().replace(/[._]+/g, "-"), ...(version ? { version } : {}), publishable, deps };
}

/** Parses every manifest of a repo. `files` maps repo path → text. */
export function parseManifests(files: Map<string, string>): { manifests: Manifest[]; errors: string[] } {
  const rootCargo = files.get("Cargo.toml");
  let workspaceRoot: Table | undefined;
  const errors: string[] = [];
  try {
    workspaceRoot = rootCargo ? (Bun.TOML.parse(rootCargo) as Table) : undefined;
  } catch (error) {
    errors.push(`Cargo.toml: ${(error as Error).message}`);
  }
  const manifests: Manifest[] = [];
  for (const [path, text] of files) {
    const file = path.split("/").at(-1);
    try {
      const m =
        file === "Cargo.toml"
          ? parseCargo(path, text, workspaceRoot)
          : file === "package.json"
            ? parsePackageJson(path, text)
            : file === "pyproject.toml"
              ? parsePyproject(path, text)
              : null;
      if (m) manifests.push(m);
    } catch (error) {
      errors.push(`${path}: ${(error as Error).message}`);
    }
  }
  return { manifests, errors };
}
