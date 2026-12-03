import type { CiStatus, RepoSnapshot } from "@navigator/schema";
import { Badge, StatusDot } from "@vitavision/ui";

const CI: Record<CiStatus, { tone: "normal" | "defect" | "info" | "neutral"; label: string }> = {
  success: { tone: "normal", label: "passing" },
  failure: { tone: "defect", label: "failing" },
  running: { tone: "info", label: "running" },
  cancelled: { tone: "neutral", label: "cancelled" },
  none: { tone: "neutral", label: "no CI" },
  unknown: { tone: "neutral", label: "not checked" },
};

/** `linked: false` inside another link (a repo card), where a nested anchor is invalid HTML. */
export function CiStatusDot({ ci, linked = true, prefix = true }: { ci: RepoSnapshot["ci"]; linked?: boolean; prefix?: boolean }) {
  const { tone, label } = CI[ci.status];
  const dot = <StatusDot tone={tone}>{prefix ? `CI ${label}` : label}</StatusDot>;
  return linked && ci.url ? (
    <a href={ci.url} className="hover:underline" title={ci.failing?.join(", ") ?? ci.workflow}>
      {dot}
    </a>
  ) : (
    dot
  );
}

/** Attention is a verdict on the repo, so it may use the verdict palette. */
export function AttentionBadge({ score }: { score: number }) {
  if (score <= 0) return null;
  return <Badge tone={score >= 50 ? "defect" : score >= 25 ? "warning" : "neutral"}>{score}</Badge>;
}

export function ReleaseText({ release }: { release: RepoSnapshot["release"] }) {
  if (!release.tag) return <span className="text-fg-subtle">unreleased</span>;
  return (
    <span className="font-mono">
      {release.tag}
      {release.commitsSince ? <span className="text-fg-subtle"> +{release.commitsSince}</span> : null}
    </span>
  );
}
