import type { ReposConfig, Tier } from "@navigator/schema";
import { Badge, PageHeader, Panel } from "@vitavision/ui";

import { useDataFile } from "../lib/api.ts";
import { QueryState } from "./_states.tsx";

const TIERS: { tier: Tier; title: string }[] = [
  { tier: "core", title: "Core" },
  { tier: "active", title: "Active" },
  { tier: "archive", title: "Archive" },
];

/** Phase 1: the tracked repos by tier, from config. Phase 2 adds health from the snapshot. */
export function Repos() {
  const config = useDataFile<ReposConfig>("config/repos.yaml");
  return (
    <>
      <PageHeader title="Repos" meta={config.data ? `${config.data.repos.length} tracked` : undefined} />
      <QueryState isLoading={config.isLoading} error={config.error} />
      <div className="mt-4 flex flex-col gap-4">
        {config.data &&
          TIERS.map(({ tier, title }) => {
            const repos = config.data?.repos.filter((r) => r.tier === tier) ?? [];
            return (
              <Panel key={tier} title={`${title} · ${repos.length}`}>
                <ul className="grid gap-x-6 gap-y-2 sm:grid-cols-2">
                  {repos.map((r) => (
                    <li key={r.repo} className="min-w-0">
                      <a className="font-mono text-sm hover:text-signal" href={`https://github.com/${config.data?.owner}/${r.repo}`}>
                        {r.repo}
                      </a>
                      {r.tags[0] && <Badge className="ml-2">{r.tags[0]}</Badge>}
                      {r.note && <p className="truncate text-xs text-fg-subtle">{r.note}</p>}
                    </li>
                  ))}
                </ul>
              </Panel>
            );
          })}
      </div>
    </>
  );
}
