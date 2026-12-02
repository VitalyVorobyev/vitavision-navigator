/**
 * Does a dependency requirement admit the latest published version? Each registry writes requirements
 * its own way; all are translated to npm range syntax and checked with Bun.semver.
 */
import type { Registry } from "@navigator/schema";

/** Pads `1` / `1.2` to a full `1.2.0`-style version that Bun.semver accepts. */
function full(v: string): string {
  const parts = v.split(".");
  while (parts.length < 3) parts.push("0");
  return parts.join(".");
}

/** `1.0-rc.1` → `1.0.0-rc.1`: pads the release part, keeps the prerelease tag. */
function fullWithPre(v: string): string {
  const dash = v.indexOf("-");
  return dash < 0 ? full(v) : `${full(v.slice(0, dash))}${v.slice(dash)}`;
}

/** Cargo: a bare `0.3` means `^0.3`; `=x` is exact; comma-separated comparators all apply. */
export function cargoToNpm(req: string): string {
  return req
    .split(",")
    .map((part) => {
      const p = part.trim();
      if (/^\d/.test(p)) return `^${p}`;
      if (p.startsWith("=") && !p.startsWith("==")) return p.slice(1).trim();
      return p.replace(/\s+/g, "");
    })
    .join(" ");
}

/** PEP 440: `==`, `!=` are dropped or mapped; `~=X.Y` means `>=X.Y, ==X.*`. */
export function pep440ToNpm(req: string): string {
  return req
    .split(",")
    .map((part) => {
      const p = part.trim().replace(/\s+/g, "");
      if (p.startsWith("~=")) {
        // ~=1.4.2 → >=1.4.2 <1.5.0; ~=1.4 → >=1.4.0 <2.0.0: drop the last part, bump the one before.
        const v = p.slice(2);
        const prefix = v.split(".").slice(0, -1).map(Number);
        const last = prefix.length - 1;
        if (last < 0) return `>=${full(v)}`;
        prefix[last] = (prefix[last] ?? 0) + 1;
        return `>=${full(v)} <${full(prefix.join("."))}`;
      }
      if (p.startsWith("==")) return p.slice(2).replace(/\.\*$/, ".x");
      if (p.startsWith("!=")) return "";
      return p;
    })
    .filter(Boolean)
    .join(" ");
}

/**
 * True when `requirement` does not admit `latest`, i.e. the dependent pins an older line.
 * Unknown or unpinned requirements (path, git, `workspace:*`, `*`, empty) are never stale.
 */
export function isStale(registry: Registry, requirement: string, latest: string | undefined): boolean {
  const req = requirement.trim();
  if (!latest || !req || req === "*" || req.startsWith("workspace:") || req.startsWith("file:") || req.startsWith("link:")) return false;
  const range = registry === "crates" ? cargoToNpm(req) : registry === "pypi" ? pep440ToNpm(req) : req;
  if (!range) return false;
  try {
    if (Bun.semver.satisfies(full(latest), range)) return false;
    // Pinned ahead of the latest stable release (a prerelease such as =1.0.0-rc.1): not behind.
    const floor = range.match(/\d+(\.\d+){0,2}(-[0-9A-Za-z.-]+)?/)?.[0];
    return !floor || Bun.semver.order(fullWithPre(floor), full(latest)) <= 0;
  } catch {
    return false;
  }
}
