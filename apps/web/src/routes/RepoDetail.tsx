import type { EcosystemEdge, EcosystemNode, PackageSnapshot, Snapshot } from "@navigator/schema";
import { Badge, ButtonLink, Callout, type Column, Empty, PageHeader, Panel, ReadoutStrip, Table } from "@vitavision/ui";
import { ExternalLink } from "lucide-react";
import { Link, useParams } from "react-router";

import { Markdown } from "../components/Markdown.tsx";
import { AttentionBadge, CiStatusDot, ReleaseText } from "../components/status.tsx";
import { useDataText, useSnapshot } from "../lib/api.ts";
import { formatCount, timeAgo } from "../lib/format.ts";
import { shortName } from "../lib/graph.ts";
import { QueryState } from "./_states.tsx";

const PACKAGE_COLUMNS: Column<PackageSnapshot>[] = [
  {
    key: "name",
    header: "Package",
    cell: (p) =>
      p.url ? (
        <a href={p.url} className="font-mono hover:text-signal">
          {p.name}
        </a>
      ) : (
        <span className="font-mono">{p.name}</span>
      ),
  },
  { key: "registry", header: "Registry", cell: (p) => p.registry },
  { key: "version", header: "Latest", cell: (p) => <span className="font-mono">{p.version ?? "—"}</span> },
  {
    key: "recent",
    header: "Recent ↓",
    numeric: true,
    cell: (p) => (p.downloadsRecent === undefined ? "—" : formatCount(p.downloadsRecent)),
  },
  {
    key: "total",
    header: "Total ↓",
    numeric: true,
    cell: (p) => (p.downloadsTotal === undefined ? "—" : formatCount(p.downloadsTotal)),
  },
];

export function RepoDetail() {
  const { name = "" } = useParams();
  const snapshot = useSnapshot();
  const roadmap = useDataText(`roadmaps/${name}.md`);
  const repo = snapshot.data?.repos.find((r) => r.name === name);

  if (snapshot.isLoading || snapshot.error) return <QueryState isLoading={snapshot.isLoading} error={snapshot.error} />;
  if (!repo) return <Empty>No repo called {name} in the latest snapshot.</Empty>;

  const { uses, usedBy } = links(snapshot.data!, repo.fullName);

  return (
    <>
      <PageHeader
        title={<span className="font-mono">{repo.name}</span>}
        back={<Link to="/repos">Repos</Link>}
        meta={
          <span className="flex flex-wrap items-center gap-2">
            <Badge>{repo.tier}</Badge>
            {repo.language && <span>{repo.language}</span>}
            {repo.visibility === "private" && <Badge>private</Badge>}
            {repo.archived && <Badge tone="warning">archived</Badge>}
            <AttentionBadge score={repo.attention} />
          </span>
        }
        actions={
          <ButtonLink variant="secondary" size="sm" href={repo.url} icon={<ExternalLink className="size-4" />}>
            GitHub
          </ButtonLink>
        }
      />
      {repo.description && <p className="mt-2 text-sm text-fg-muted">{repo.description}</p>}

      {repo.attentionReasons.length > 0 && (
        <Callout tone="warning" title="Needs attention" className="mt-4">
          <ul className="list-disc pl-5">
            {repo.attentionReasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </Callout>
      )}

      <ReadoutStrip
        className="mt-4"
        items={[
          { label: "CI", value: <CiStatusDot ci={repo.ci} prefix={false} /> },
          { label: "release", value: <ReleaseText release={repo.release} />, ...(repo.release.url ? { href: repo.release.url } : {}) },
          { label: "stars", value: repo.stars },
          { label: "PRs", value: `${repo.pulls.open} open · ${repo.pulls.external} external`, href: `${repo.url}/pulls` },
          { label: "issues", value: `${repo.issues.open} open · ${repo.issues.awaitingOwner} awaiting you`, href: `${repo.url}/issues` },
          { label: "commits 30 d", value: repo.commits30d },
          { label: "pushed", value: timeAgo(repo.pushedAt) },
        ]}
      />

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        {repo.packages.length > 0 && (
          <Panel title="Packages" className="lg:col-span-2">
            <Table rows={repo.packages} rowKey={(p) => `${p.registry}:${p.name}`} columns={PACKAGE_COLUMNS} />
          </Panel>
        )}
        <EdgeList title="Uses" edges={uses} />
        <EdgeList title="Used by" edges={usedBy} />
      </div>

      <Panel title="Roadmap" className="mt-4">
        {roadmap.isLoading ? null : roadmap.data ? (
          <Markdown text={roadmap.data} />
        ) : (
          <p className="text-sm text-fg-muted">No roadmap yet. The weekly routine starts one for core repos.</p>
        )}
      </Panel>
    </>
  );
}

/** One row per package on the other side, however many of this repo's packages share the link. */
interface Linked {
  other: string;
  repo: string;
  requirements: string[];
  kinds: string[];
  stale: boolean;
  latest?: string | undefined;
}

function links(snapshot: Snapshot, fullName: string) {
  const nodes = new Map(snapshot.ecosystem.nodes.map((n) => [n.id, n]));
  const uses = new Map<string, Linked>();
  const usedBy = new Map<string, Linked>();
  const add = (into: Map<string, Linked>, edge: EcosystemEdge, other: EcosystemNode, latest: string | undefined) => {
    const row = into.get(other.id) ?? { other: other.name, repo: other.repo, requirements: [], kinds: [], stale: false, latest };
    if (edge.requirement && !row.requirements.includes(edge.requirement)) row.requirements.push(edge.requirement);
    if (!row.kinds.includes(edge.kind)) row.kinds.push(edge.kind);
    row.stale ||= edge.stale;
    into.set(other.id, row);
  };
  for (const edge of snapshot.ecosystem.edges) {
    const from = nodes.get(edge.from);
    const to = nodes.get(edge.to);
    if (!from || !to) continue;
    if (from.repo === fullName) add(uses, edge, to, to.version);
    if (to.repo === fullName) add(usedBy, edge, from, to.version);
  }
  const order = (a: Linked, b: Linked) => Number(b.stale) - Number(a.stale) || a.other.localeCompare(b.other);
  return { uses: [...uses.values()].sort(order), usedBy: [...usedBy.values()].sort(order) };
}

function EdgeList({ title, edges }: { title: string; edges: Linked[] }) {
  if (edges.length === 0) return null;
  return (
    <Panel title={`${title} · ${edges.length}`}>
      <ul className="flex flex-col gap-1.5 text-sm">
        {edges.map((l) => (
          <li key={`${l.repo}:${l.other}`} className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="min-w-0">
              <span className="font-mono">{l.other}</span>{" "}
              <Link to={`/repos/${shortName(l.repo)}`} className="text-xs text-fg-subtle hover:text-signal">
                {shortName(l.repo)}
              </Link>
            </span>
            <span className="font-mono text-xs">
              {l.stale ? (
                <span className="text-warn" title={`latest is ${l.latest ?? "?"}`}>
                  {l.requirements.join(", ")} → {l.latest}
                </span>
              ) : (
                <span className="text-fg-subtle">{l.requirements.join(", ") || "path"}</span>
              )}
              {!l.kinds.includes("normal") && <span className="ml-1 text-fg-subtle">({l.kinds.join(", ")})</span>}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
