import type { RepoSnapshot } from "@navigator/schema";
import { type Column, Empty, PageHeader, Panel, Table } from "@vitavision/ui";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router";

import { useSnapshot } from "../lib/api.ts";
import { layout, repoGraph, shortName, stalePins, type RepoEdge, type StalePin } from "../lib/graph.ts";
import { QueryState } from "./_states.tsx";

const NODE_W = 140;
const NODE_H = 32;
const COL_GAP = 44;
const ROW_GAP = 12;
const PAD = 8;

const STALE_COLUMNS: Column<StalePin>[] = [
  {
    key: "repo",
    header: "Repo",
    cell: (p) => (
      <Link to={`/repos/${shortName(p.repo)}`} className="font-mono hover:text-signal">
        {shortName(p.repo)}
      </Link>
    ),
  },
  { key: "dep", header: "Uses", cell: (p) => <span className="font-mono">{p.dependency}</span> },
  {
    key: "pin",
    header: "Pinned → latest",
    cell: (p) => (
      <span className="font-mono whitespace-nowrap">
        {p.requirements.join(", ")} → <span className="text-warn">{p.latest}</span>
      </span>
    ),
  },
  {
    key: "in",
    header: "In",
    cell: (p) => (
      <span className="text-fg-muted" title={p.dependents.join(", ")}>
        {p.dependents.length === 1 ? <span className="font-mono">{p.dependents[0]}</span> : `${p.dependents.length} packages`}
      </span>
    ),
  },
];

export function Ecosystem() {
  const snapshot = useSnapshot();
  const navigate = useNavigate();
  const [focus, setFocus] = useState<string | null>(null);

  const model = useMemo(() => {
    if (!snapshot.data) return null;
    const graph = repoGraph(snapshot.data);
    const placed = layout(graph);
    const pos = new Map(placed.map((p) => [p.repo, { x: PAD + p.layer * (NODE_W + COL_GAP), y: PAD + p.index * (NODE_H + ROW_GAP) }]));
    const width = PAD * 2 + (Math.max(0, ...placed.map((p) => p.layer)) + 1) * (NODE_W + COL_GAP) - COL_GAP;
    const height = PAD * 2 + Math.max(1, ...placed.map((p) => p.index + 1)) * (NODE_H + ROW_GAP) - ROW_GAP;
    const repos = new Map<string, RepoSnapshot>(snapshot.data.repos.map((r) => [r.fullName, r]));
    return { graph, pos, width, height, repos };
  }, [snapshot.data]);

  const pins = useMemo(() => (snapshot.data ? stalePins(snapshot.data) : []), [snapshot.data]);

  const touches = (e: RepoEdge) => focus !== null && (e.from === focus || e.to === focus);

  return (
    <>
      <PageHeader title="Ecosystem" meta={model ? `${model.graph.repos.length} repos linked by your own packages` : undefined} />
      <QueryState isLoading={snapshot.isLoading} error={snapshot.error} />
      {snapshot.data === null && <Empty className="mt-4">No snapshot yet.</Empty>}
      {model && (
        <>
          <Panel className="mt-4" bodyClassName="p-0">
            <div className="overflow-x-auto">
              <svg
                width={model.width}
                height={model.height}
                viewBox={`0 0 ${model.width} ${model.height}`}
                role="img"
                aria-label="Which of your repos use packages from which"
                className="block"
              >
                {model.graph.edges.map((e) => {
                  const a = model.pos.get(e.from);
                  const b = model.pos.get(e.to);
                  if (!a || !b) return null;
                  const x1 = a.x + NODE_W;
                  const y1 = a.y + NODE_H / 2;
                  const x2 = b.x;
                  const y2 = b.y + NODE_H / 2;
                  const mid = (x1 + x2) / 2;
                  const dim = focus !== null && !touches(e);
                  return (
                    <path
                      key={`${e.from}->${e.to}`}
                      d={`M${x1},${y1} C${mid},${y1} ${mid},${y2} ${x2},${y2}`}
                      fill="none"
                      className={e.stale ? "stroke-warn" : "stroke-line-strong"}
                      strokeWidth={Math.min(3, 1 + e.packages.length / 4)}
                      strokeDasharray={e.stale ? "4 3" : undefined}
                      opacity={dim ? 0.15 : 1}
                    >
                      <title>
                        {shortName(e.to)} uses {e.packages.length} package(s) from {shortName(e.from)}
                        {e.stale ? `, ${e.stale} pinned to an old version` : ""}
                      </title>
                    </path>
                  );
                })}
                {model.graph.repos.map((repo) => {
                  const p = model.pos.get(repo);
                  if (!p) return null;
                  const snap = model.repos.get(repo);
                  const dim =
                    focus !== null && focus !== repo && !model.graph.edges.some((e) => touches(e) && (e.from === repo || e.to === repo));
                  return (
                    <g
                      key={repo}
                      transform={`translate(${p.x},${p.y})`}
                      opacity={dim ? 0.35 : 1}
                      className="cursor-pointer"
                      tabIndex={0}
                      role="link"
                      aria-label={shortName(repo)}
                      onMouseEnter={() => setFocus(repo)}
                      onMouseLeave={() => setFocus(null)}
                      onFocus={() => setFocus(repo)}
                      onBlur={() => setFocus(null)}
                      onClick={() => void navigate(`/repos/${shortName(repo)}`)}
                      onKeyDown={(ev) => ev.key === "Enter" && void navigate(`/repos/${shortName(repo)}`)}
                    >
                      <rect
                        width={NODE_W}
                        height={NODE_H}
                        rx={6}
                        className={snap?.tier === "core" ? "fill-raised stroke-fg-muted" : "fill-surface stroke-line-strong"}
                      />
                      {snap?.ci.status === "failure" && <circle cx={NODE_W - 10} cy={NODE_H / 2} r={3.5} className="fill-defect" />}
                      <text x={10} y={NODE_H / 2} dominantBaseline="central" className="fill-fg font-mono text-[11px]">
                        {shortName(repo).length > 17 ? `${shortName(repo).slice(0, 16)}…` : shortName(repo)}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-line px-4 py-2 text-xs text-fg-muted">
              <span>Left to right: foundations → what builds on them</span>
              <span>
                <span className="text-warn">- - -</span> pins an old version
              </span>
              <span>
                <span className="text-defect">●</span> CI failing
              </span>
            </p>
          </Panel>

          <Panel title={`Outdated pins · ${pins.length}`} className="mt-4">
            {pins.length === 0 ? (
              <p className="text-sm text-fg-muted">Every repo uses the latest line of your packages.</p>
            ) : (
              <Table rows={pins} rowKey={(p) => `${p.repo}|${p.dependency}`} columns={STALE_COLUMNS} />
            )}
          </Panel>
        </>
      )}
    </>
  );
}
