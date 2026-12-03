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

/**
 * A PEP 440 version as semver: `1.0.0rc3` → `1.0.0-rc.3`, `1.0a1` → `1.0.0-a.1`, `2.1.dev4` → `2.1.0-dev.4`.
 * Post releases become build metadata, which semver ignores. Lossy at the edges (a `.dev` of a
 * prerelease sorts after it), which is fine for "is this pin behind".
 */
export function pep440ToSemver(v: string): string {
  const m = v
    .trim()
    .toLowerCase()
    .match(
      /^v?(\d+(?:\.\d+)*)(?:[-_.]?(alpha|a|beta|b|rc|c|preview|pre)[-_.]?(\d*))?(?:[-_.]?(post|rev|r)[-_.]?(\d*))?(?:[-_.]?(dev)[-_.]?(\d*))?(?:\+.*)?$/,
    );
  if (!m?.[1]) return v;
  const release = full(m[1].split(".").slice(0, 3).join("."));
  const tags: string[] = [];
  if (m[2]) tags.push({ alpha: "a", beta: "b", c: "rc", pre: "rc", preview: "rc" }[m[2]] ?? m[2], m[3] || "0");
  if (m[6]) tags.push("dev", m[7] || "0");
  return `${release}${tags.length ? `-${tags.join(".")}` : ""}${m[4] ? `+post.${m[5] || "0"}` : ""}`;
}

/** A registry's version string as full semver. */
export function toSemver(registry: Registry, v: string): string {
  return registry === "pypi" ? pep440ToSemver(v) : fullWithPre(v);
}

export function isPrerelease(registry: Registry, v: string): boolean {
  return toSemver(registry, v).split("+")[0]?.includes("-") ?? false;
}

/**
 * The version to compare dependents against: the newest stable release, unless the most recently
 * published release is a prerelease ahead of it (an rc series in progress), in which case that one.
 * `releases` are the registry's non-yanked releases with their publish times.
 */
export function latestVersion(
  registry: Registry,
  stable: string | null | undefined,
  releases: { version: string; at: string }[],
): string | undefined {
  const newest = releases.reduce<{ version: string; at: string } | undefined>(
    (best, r) => (!best || Date.parse(r.at) > Date.parse(best.at) ? r : best),
    undefined,
  );
  if (!newest) return stable ?? undefined;
  if (!stable) return newest.version;
  if (!isPrerelease(registry, newest.version)) return stable;
  try {
    return Bun.semver.order(toSemver(registry, newest.version), toSemver(registry, stable)) > 0 ? newest.version : stable;
  } catch {
    return stable;
  }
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
    .join(" ")
    .replace(/\d+(?:\.\d+)*[-_.]?(?:alpha|a|beta|b|rc|c|preview|pre|dev)[-_.]?\d*/gi, pep440ToSemver);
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
  const target = toSemver(registry, latest);
  try {
    if (Bun.semver.satisfies(target, range)) return false;
    // A latest prerelease only counts against requirements that also exclude its release (`0.18`, `=1.0.0-rc.1`):
    // open ranges such as `>=0.18` admit it once it ships, and no resolver picks a prerelease for them anyway.
    const release = target.split(/[-+]/)[0] ?? target;
    if (release !== target.split("+")[0] && Bun.semver.satisfies(release, range)) return false;
    // Pinned ahead of the latest stable release (a prerelease such as =1.0.0-rc.1): not behind.
    const floor = range.match(/\d+(\.\d+){0,2}(-[0-9A-Za-z.-]+)?/)?.[0];
    return !floor || Bun.semver.order(fullWithPre(floor), target) <= 0;
  } catch {
    return false;
  }
}
