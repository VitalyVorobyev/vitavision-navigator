import { type DailyBrief, localDate, paths } from "@navigator/schema";
import { Callout, Disclosure, Empty, PageHeader } from "@vitavision/ui";
import { Link } from "react-router";

import { BriefCard } from "../components/BriefCard.tsx";
import { useDataDir, useDataFile, useFeedback, useReposConfig } from "../lib/api.ts";
import { timeAgo } from "../lib/format.ts";
import { shortName } from "../lib/graph.ts";
import { QueryState } from "./_states.tsx";

/** The latest daily brief, minus what was done, dismissed or snoozed. */
export function Today() {
  const config = useReposConfig();
  const dir = useDataDir(paths.dailyDir);
  const latest = dir.data
    ?.filter((e) => /^\d{4}-\d{2}-\d{2}\.json$/.test(e.name))
    .map((e) => e.path)
    .sort()
    .at(-1);
  const brief = useDataFile<DailyBrief>(latest);
  const feedback = useFeedback();

  const timezone = config.data?.timezone ?? "Europe/Berlin";
  const owner = config.data?.owner ?? "";
  const data = brief.data;
  const source = data ? `daily/${data.date}` : "";
  const open = data?.items.filter((i) => (feedback.statuses.get(i.id)?.state ?? "open") === "open") ?? [];
  const setAside = data?.items.filter((i) => (feedback.statuses.get(i.id)?.state ?? "open") !== "open") ?? [];
  const stale = data && data.date !== localDate(timezone);

  return (
    <>
      <PageHeader title="Today" meta={data ? `${data.date} · written ${timeAgo(data.generatedAt)}` : undefined} />
      <QueryState isLoading={dir.isLoading || brief.isLoading} error={dir.error ?? brief.error ?? feedback.error} />
      {dir.data && !latest && <Empty>No brief yet. The daily routine writes the first one at 06:30.</Empty>}
      {data && (
        <div className="mt-4 flex flex-col gap-4">
          {stale && (
            <Callout tone="info" title={`From ${data.date}`}>
              Today’s brief hasn’t landed yet; this is the latest one.
            </Callout>
          )}
          <p className="text-pretty text-fg">{data.summary}</p>
          {open.map((item) => (
            <BriefCard key={item.id} item={item} source={source} owner={owner} />
          ))}
          {open.length === 0 && <Empty>All done for today.</Empty>}
          {setAside.length > 0 && (
            <Disclosure summary="Set aside" count={setAside.length}>
              <ul className="flex flex-col gap-1 text-sm">
                {setAside.map((item) => {
                  const status = feedback.statuses.get(item.id);
                  return (
                    <li key={item.id} className="flex justify-between gap-3">
                      <span className="truncate">{item.title}</span>
                      <span className="shrink-0 text-fg-muted">
                        {status?.state === "snoozed" ? `snoozed until ${status.until.slice(0, 10)}` : status?.state}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </Disclosure>
          )}
          {data.alsoNoticed.length > 0 && (
            <Disclosure summary="Also noticed" count={data.alsoNoticed.length}>
              <ul className="flex flex-col gap-1.5 text-sm">
                {data.alsoNoticed.map((n) => (
                  <li key={`${n.repo}-${n.note}`}>
                    <Link to={`/repos/${shortName(n.repo)}`} className="font-mono text-fg-muted hover:text-signal">
                      {shortName(n.repo)}
                    </Link>{" "}
                    {n.note}
                  </li>
                ))}
              </ul>
            </Disclosure>
          )}
        </div>
      )}
    </>
  );
}
