import type { RepoSnapshot, Tier } from "@navigator/schema";
import { Button, Callout, Disclosure, Empty, Input, PageHeader, SegmentedControl, toast } from "@vitavision/ui";
import { RefreshCw } from "lucide-react";
import { useSearchParams } from "react-router";

import { RepoCard } from "../components/RepoCard.tsx";
import { useRefresh, useSnapshot } from "../lib/api.ts";
import { timeAgo } from "../lib/format.ts";
import { QueryState } from "./_states.tsx";

const TIERS = [
  { value: "core", label: "Core" },
  { value: "active", label: "Active" },
  { value: "archive", label: "Archive" },
  { value: "all", label: "All" },
];

const SORTS: Record<string, { label: string; compare: (a: RepoSnapshot, b: RepoSnapshot) => number }> = {
  attention: {
    label: "Attention",
    compare: (a, b) => b.attention - a.attention || Date.parse(b.pushedAt ?? "0") - Date.parse(a.pushedAt ?? "0"),
  },
  recent: { label: "Recent", compare: (a, b) => Date.parse(b.pushedAt ?? "0") - Date.parse(a.pushedAt ?? "0") },
  stars: { label: "Stars", compare: (a, b) => b.stars - a.stars || a.name.localeCompare(b.name) },
  name: { label: "A–Z", compare: (a, b) => a.name.localeCompare(b.name) },
};

export function Repos() {
  const snapshot = useSnapshot();
  const refresh = useRefresh();
  const [params, setParams] = useSearchParams();
  const tier = params.get("tier") ?? "core";
  const sort = params.get("sort") ?? "attention";
  const query = params.get("q") ?? "";
  const set = (key: string, value: string) =>
    setParams(
      (p) => {
        if (value) p.set(key, value);
        else p.delete(key);
        return p;
      },
      { replace: true },
    );

  const all = snapshot.data?.repos ?? [];
  const q = query.trim().toLowerCase();
  const repos = all
    .filter((r) => tier === "all" || r.tier === (tier as Tier))
    .filter(
      (r) => !q || r.name.toLowerCase().includes(q) || (r.description ?? "").toLowerCase().includes(q) || r.tags.some((t) => t.includes(q)),
    )
    .sort(SORTS[sort]?.compare ?? SORTS["attention"]!.compare);

  const onRefresh = () =>
    refresh.mutate(undefined, {
      onSuccess: () => toast({ title: "Collecting", description: "A fresh snapshot lands in a few minutes." }),
      onError: (e) => toast({ title: "Couldn’t start the collector", description: e.message, tone: "error" }),
    });

  return (
    <>
      <PageHeader
        title="Repos"
        meta={snapshot.data ? `${all.length} tracked · collected ${timeAgo(snapshot.data.generatedAt)}` : undefined}
        actions={
          <Button variant="secondary" size="sm" icon={<RefreshCw className="size-4" />} loading={refresh.isPending} onClick={onRefresh}>
            Refresh
          </Button>
        }
      />
      <QueryState isLoading={snapshot.isLoading} error={snapshot.error} />
      {snapshot.data === null && (
        <Empty className="mt-4" action={<Button onClick={onRefresh}>Collect now</Button>}>
          No snapshot yet. The collector runs every morning at 05:00.
        </Empty>
      )}
      {snapshot.data && (
        <>
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            <SegmentedControl aria-label="Tier" size="sm" value={tier} options={TIERS} onValueChange={(v) => set("tier", v)} />
            <SegmentedControl
              aria-label="Sort"
              size="sm"
              value={sort}
              options={Object.entries(SORTS).map(([value, { label }]) => ({ value, label }))}
              onValueChange={(v) => set("sort", v)}
            />
            <Input
              type="search"
              aria-label="Filter repos"
              placeholder="Filter"
              className="sm:ml-auto sm:w-48"
              value={query}
              onChange={(e) => set("q", e.target.value)}
            />
          </div>
          {snapshot.data.errors.length > 0 && (
            <Callout tone="warning" className="mt-4">
              <Disclosure summary={`${snapshot.data.errors.length} repo(s) not fully collected`}>
                <ul className="mt-2 space-y-1 text-xs">
                  {snapshot.data.errors.map((e) => (
                    <li key={`${e.repo}:${e.error}`}>
                      <span className="font-mono">{e.repo}</span>: {e.error}
                    </li>
                  ))}
                </ul>
              </Disclosure>
            </Callout>
          )}
          {repos.length === 0 ? (
            <Empty className="mt-6">No repos match.</Empty>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {repos.map((r) => (
                <RepoCard key={r.fullName} repo={r} />
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
