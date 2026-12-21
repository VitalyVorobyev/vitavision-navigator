import { type Gap, type Idea, paths, type RepoReview, type Synergy, type WeeklyReport } from "@navigator/schema";
import { Badge, Disclosure, Empty, PageHeader, Panel, Select } from "@vitavision/ui";
import { useState } from "react";
import { Link } from "react-router";

import { ActionButtons, BriefCard, FeedbackBar, useActed, ValueStrip } from "../components/BriefCard.tsx";
import { useDataDir, useDataFile, useFeedback, useReposConfig } from "../lib/api.ts";
import { timeAgo } from "../lib/format.ts";
import { shortName } from "../lib/graph.ts";
import { QueryState } from "./_states.tsx";

const SEVERITY_TONE = { high: "defect", medium: "warning", low: "neutral" } as const;

function GapRow({ gap, repo, source, owner }: { gap: Gap; repo: string; source: string; owner: string }) {
  const acted = useActed(gap.id, source, repo);
  return (
    <li className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0">
      <div className="flex items-start gap-2">
        <Badge tone={SEVERITY_TONE[gap.severity]}>{gap.severity}</Badge>
        <span className="font-medium">{gap.title}</span>
      </div>
      <p className="text-sm text-fg-muted">{gap.detail}</p>
      <ActionButtons actions={gap.actions} owner={owner} onActed={acted} />
      <FeedbackBar item={{ id: gap.id, repo, title: gap.title }} source={source} />
    </li>
  );
}

function IdeaRow({ idea, repo, source, owner }: { idea: Idea; repo: string; source: string; owner: string }) {
  const acted = useActed(idea.id, source, repo);
  return (
    <li className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0">
      <div className="flex items-start justify-between gap-2">
        <span className="font-medium">{idea.title}</span>
        <span className="shrink-0 text-xs text-fg-muted">
          effort {idea.effort} · <span className="font-mono">{Math.round(idea.value.score)}</span>
        </span>
      </div>
      <p className="text-sm text-fg-muted">{idea.detail}</p>
      <ValueStrip value={idea.value} />
      <ActionButtons actions={idea.actions} owner={owner} onActed={acted} />
      <FeedbackBar item={{ id: idea.id, repo, title: idea.title }} source={source} />
    </li>
  );
}

function SynergyRow({ synergy, source, owner }: { synergy: Synergy; source: string; owner: string }) {
  const acted = useActed(synergy.id, source);
  return (
    <li className="flex flex-col gap-2 border-t border-line pt-3 first:border-0 first:pt-0">
      <span className="font-medium">{synergy.title}</span>
      <span className="font-mono text-xs text-fg-muted">{synergy.repos.map(shortName).join(" · ")}</span>
      <p className="text-sm text-fg-muted">{synergy.detail}</p>
      <ActionButtons actions={synergy.actions} owner={owner} onActed={acted} />
      <FeedbackBar item={{ id: synergy.id, title: synergy.title }} source={source} />
    </li>
  );
}

function RepoSection({
  review,
  source,
  owner,
  isOpen,
}: {
  review: RepoReview;
  source: string;
  owner: string;
  isOpen: (id: string) => boolean;
}) {
  const gaps = review.gaps.filter((g) => isOpen(g.id));
  const ideas = review.ideas.filter((i) => isOpen(i.id));
  return (
    <Panel
      title={
        <Link to={`/repos/${shortName(review.repo)}`} className="font-mono hover:text-signal">
          {shortName(review.repo)}
        </Link>
      }
      actions={
        review.release ? (
          <Badge tone={review.release.ready ? "normal" : "neutral"}>{review.release.ready ? "release ready" : "not release ready"}</Badge>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <p className="text-sm">{review.headline}</p>
        {review.release?.notes && <p className="text-sm text-fg-muted">{review.release.notes}</p>}
        {gaps.length > 0 && (
          <Disclosure summary="Gaps" count={gaps.length} defaultOpen>
            <ul className="flex flex-col gap-3">
              {gaps.map((g) => (
                <GapRow key={g.id} gap={g} repo={review.repo} source={source} owner={owner} />
              ))}
            </ul>
          </Disclosure>
        )}
        {ideas.length > 0 && (
          <Disclosure summary="Ideas" count={ideas.length}>
            <ul className="flex flex-col gap-3">
              {ideas.map((i) => (
                <IdeaRow key={i.id} idea={i} repo={review.repo} source={source} owner={owner} />
              ))}
            </ul>
          </Disclosure>
        )}
      </div>
    </Panel>
  );
}

/** Monday's report: the week's focus, cross-repo synergies, then gaps and ideas per core repo. */
export function Weekly() {
  const config = useReposConfig();
  const dir = useDataDir(paths.weeklyDir);
  const weeks = (dir.data ?? [])
    .filter((e) => /^\d{4}-W\d{2}\.json$/.test(e.name))
    .map((e) => e.name.replace(/\.json$/, ""))
    .sort()
    .reverse();
  const [picked, setPicked] = useState<string>();
  const week = picked ?? weeks[0];
  const report = useDataFile<WeeklyReport>(week ? paths.weekly(week) : undefined);
  const feedback = useFeedback();

  const owner = config.data?.owner ?? "";
  const data = report.data;
  const source = data ? `weekly/${data.week}` : "";
  const isOpen = (id: string) => (feedback.statuses.get(id)?.state ?? "open") === "open";

  return (
    <>
      <PageHeader
        title="Weekly"
        meta={data ? `${data.week} · written ${timeAgo(data.generatedAt)}` : undefined}
        actions={
          weeks.length > 1 && week ? (
            <Select aria-label="Week" value={week} onValueChange={setPicked} options={weeks.map((w) => ({ value: w, label: w }))} />
          ) : undefined
        }
      />
      <QueryState isLoading={dir.isLoading || report.isLoading} error={dir.error ?? report.error ?? feedback.error} />
      {dir.data && weeks.length === 0 && <Empty>No report yet. The weekly routine writes one on Monday at 06:00.</Empty>}
      {data && (
        <div className="mt-4 flex flex-col gap-4">
          <p className="text-pretty">{data.summary}</p>
          {data.focus
            .filter((f) => isOpen(f.id))
            .map((item) => (
              <BriefCard key={item.id} item={item} source={source} owner={owner} />
            ))}
          {data.synergies.length > 0 && (
            <Panel title="Synergies">
              <ul className="flex flex-col gap-3">
                {data.synergies
                  .filter((s) => isOpen(s.id))
                  .map((s) => (
                    <SynergyRow key={s.id} synergy={s} source={source} owner={owner} />
                  ))}
              </ul>
            </Panel>
          )}
          {data.repos.map((review) => (
            <RepoSection key={review.repo} review={review} source={source} owner={owner} isOpen={isOpen} />
          ))}
        </div>
      )}
    </>
  );
}
