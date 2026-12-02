/**
 * The ecosystem at repo level: package edges collapsed to "repo A uses repo B", laid out in layers
 * with foundations first. A small Sugiyama-style layout (longest-path layers, barycentre ordering):
 * enough for a few dozen repos, and no layout library on a phone.
 */
import type { EcosystemEdge, Snapshot } from "@navigator/schema";

export interface RepoEdge {
  /** The repo whose package is used (the dependency). */
  from: string;
  /** The repo that uses it (the dependent). */
  to: string;
  packages: EcosystemEdge[];
  stale: number;
}

export interface RepoGraph {
  repos: string[];
  edges: RepoEdge[];
}

/** Short repo name from `owner/name`. */
export const shortName = (fullName: string) => fullName.split("/").at(-1) ?? fullName;

export function repoGraph(snapshot: Pick<Snapshot, "ecosystem">): RepoGraph {
  const repoOf = new Map(snapshot.ecosystem.nodes.map((n) => [n.id, n.repo]));
  const edges = new Map<string, RepoEdge>();
  for (const e of snapshot.ecosystem.edges) {
    const user = repoOf.get(e.from);
    const used = repoOf.get(e.to);
    if (!user || !used || user === used) continue;
    const key = `${used}->${user}`;
    const edge = edges.get(key) ?? { from: used, to: user, packages: [], stale: 0 };
    edge.packages.push(e);
    if (e.stale) edge.stale++;
    edges.set(key, edge);
  }
  const repos = [...new Set([...edges.values()].flatMap((e) => [e.from, e.to]))].sort();
  return { repos, edges: [...edges.values()] };
}

export interface Placed {
  repo: string;
  layer: number;
  /** Position within the layer. */
  index: number;
}

/**
 * Layers by longest path from the foundations (repos nothing else feeds), so every edge points to a
 * later layer; cycles are broken by ignoring edges back into a repo already on the current path.
 * Then a few barycentre sweeps order each layer to shorten edges.
 */
export function layout(graph: RepoGraph, sweeps = 6): Placed[] {
  const incoming = new Map<string, string[]>(graph.repos.map((r) => [r, []]));
  for (const e of graph.edges) incoming.get(e.to)?.push(e.from);

  const layerOf = new Map<string, number>();
  const visiting = new Set<string>();
  const depth = (repo: string): number => {
    const known = layerOf.get(repo);
    if (known !== undefined) return known;
    visiting.add(repo);
    let d = 0;
    for (const src of incoming.get(repo) ?? []) if (!visiting.has(src)) d = Math.max(d, depth(src) + 1);
    visiting.delete(repo);
    layerOf.set(repo, d);
    return d;
  };
  for (const r of graph.repos) depth(r);

  const layers: string[][] = [];
  for (const r of graph.repos) (layers[layerOf.get(r) ?? 0] ??= []).push(r);

  const neighbours = (repo: string, direction: "up" | "down") =>
    graph.edges.filter((e) => (direction === "up" ? e.to === repo : e.from === repo)).map((e) => (direction === "up" ? e.from : e.to));

  for (let s = 0; s < sweeps; s++) {
    const down = s % 2 === 0;
    const order = down ? layers.keys() : [...layers.keys()].reverse();
    for (const l of order) {
      const ref = layers[down ? l - 1 : l + 1];
      const layer = layers[l];
      if (!ref || !layer) continue;
      const pos = new Map(ref.map((r, i) => [r, i]));
      const centre = (repo: string) => {
        const ns = neighbours(repo, down ? "up" : "down").filter((n) => pos.has(n));
        return ns.length ? ns.reduce((sum, n) => sum + (pos.get(n) ?? 0), 0) / ns.length : layer.indexOf(repo);
      };
      const keyed = layer.map((r) => ({ r, c: centre(r) }));
      keyed.sort((a, b) => a.c - b.c || a.r.localeCompare(b.r));
      layers[l] = keyed.map((k) => k.r);
    }
  }

  return layers.flatMap((layer, l) => layer.map((repo, index) => ({ repo, layer: l, index })));
}

export interface StalePin {
  /** The repo that pins the old version. */
  repo: string;
  dependency: string;
  latest: string | undefined;
  /** The distinct requirements written, e.g. `0.17.0`. */
  requirements: string[];
  /** Packages in `repo` that carry the pin. */
  dependents: string[];
}

/** Outdated pins grouped by (repo, dependency): one fix per row, however many workspace members carry it. */
export function stalePins(snapshot: Pick<Snapshot, "ecosystem">): StalePin[] {
  const nodes = new Map(snapshot.ecosystem.nodes.map((n) => [n.id, n]));
  const groups = new Map<string, StalePin>();
  for (const e of snapshot.ecosystem.edges) {
    const from = nodes.get(e.from);
    const to = nodes.get(e.to);
    if (!e.stale || !from || !to) continue;
    const key = `${from.repo}|${to.id}`;
    const pin = groups.get(key) ?? { repo: from.repo, dependency: to.name, latest: to.version, requirements: [], dependents: [] };
    if (!pin.requirements.includes(e.requirement)) pin.requirements.push(e.requirement);
    if (!pin.dependents.includes(from.name)) pin.dependents.push(from.name);
    groups.set(key, pin);
  }
  return [...groups.values()].sort((a, b) => a.repo.localeCompare(b.repo) || a.dependency.localeCompare(b.dependency));
}
