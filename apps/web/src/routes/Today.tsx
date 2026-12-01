import type { DailyBrief } from "@navigator/schema";
import { Badge, Empty, PageHeader, Panel } from "@vitavision/ui";

import { useDataDir, useDataFile } from "../lib/api.ts";
import { QueryState } from "./_states.tsx";

export function Today() {
  const dir = useDataDir("briefs/daily");
  const latest = dir.data
    ?.filter((e) => e.name.endsWith(".json"))
    .map((e) => e.path)
    .sort()
    .at(-1);
  const brief = useDataFile<DailyBrief>(latest);

  return (
    <>
      <PageHeader title="Today" meta={brief.data ? brief.data.date : undefined} />
      <QueryState isLoading={dir.isLoading || brief.isLoading} error={dir.error ?? brief.error} />
      {dir.data && !latest && <Empty>No brief yet. The daily routine writes the first one at 06:30.</Empty>}
      {brief.data && (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-fg-muted">{brief.data.summary}</p>
          {brief.data.items.map((item) => (
            <Panel key={item.id} title={item.title} actions={<Badge>{item.repo}</Badge>}>
              <p className="text-sm text-fg-muted">{item.why}</p>
            </Panel>
          ))}
        </div>
      )}
    </>
  );
}
