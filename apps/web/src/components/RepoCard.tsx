import type { RepoSnapshot } from "@navigator/schema";
import { cn, focusRing } from "@vitavision/ui";
import { GitPullRequest, MessageCircle, Star } from "lucide-react";
import { Link } from "react-router";

import { formatCount } from "../lib/format.ts";
import { AttentionBadge, CiStatusDot, ReleaseText } from "./status.tsx";

export function RepoCard({ repo }: { repo: RepoSnapshot }) {
  const downloads = repo.packages.reduce((sum, p) => sum + (p.downloadsRecent ?? 0), 0);
  return (
    <Link
      to={`/repos/${repo.name}`}
      className={cn(
        "flex min-w-0 flex-col gap-2 rounded-panel border border-line bg-surface p-4 transition-colors hover:border-line-strong",
        focusRing,
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span className="truncate font-mono text-sm font-medium">{repo.name}</span>
        <AttentionBadge score={repo.attention} />
      </div>
      {repo.description && <p className="line-clamp-2 text-xs text-fg-muted">{repo.description}</p>}
      {repo.attentionReasons.length > 0 && <p className="text-xs text-fg">{repo.attentionReasons.slice(0, 2).join(" · ")}</p>}
      <div className="mt-auto flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 text-xs text-fg-muted">
        {repo.ci.status !== "unknown" && <CiStatusDot ci={repo.ci} linked={false} />}
        <ReleaseText release={repo.release} />
        <span className="inline-flex items-center gap-1">
          <Star className="size-3" aria-hidden />
          {repo.stars}
        </span>
        {repo.pulls.external > 0 && (
          <span className="inline-flex items-center gap-1" title="External pull requests">
            <GitPullRequest className="size-3" aria-hidden />
            {repo.pulls.external}
          </span>
        )}
        {repo.issues.awaitingOwner > 0 && (
          <span className="inline-flex items-center gap-1" title="Issues awaiting your reply">
            <MessageCircle className="size-3" aria-hidden />
            {repo.issues.awaitingOwner}
          </span>
        )}
        {downloads > 0 && <span title="Downloads, recent window">↓ {formatCount(downloads)}</span>}
      </div>
    </Link>
  );
}
