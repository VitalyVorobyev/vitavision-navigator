import type { Action, BriefItem, FeedbackInput, Value } from "@navigator/schema";
import { Badge, Button, ButtonLink, DropdownMenu, IconButton, MenuItem, cn, toast } from "@vitavision/ui";
import { AlarmClock, Check, ExternalLink, MessageSquareReply, SquarePen, ThumbsDown, ThumbsUp, X } from "lucide-react";
import { Link } from "react-router";

import { useSendFeedback } from "../lib/api.ts";
import { shortName } from "../lib/graph.ts";

const GOAL_LABELS: [keyof Omit<Value, "score">, string][] = [
  ["adoption", "Adoption"],
  ["ecosystem", "Ecosystem"],
  ["professional", "Professional"],
  ["learning", "Learning"],
];

const fullName = (repo: string, owner: string) => (repo.includes("/") ? repo : `${owner}/${repo}`);

/** Four goals at a glance: a 0–5 pip row each, the strongest first in reading order. */
export function ValueStrip({ value }: { value: Value }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted" aria-label={`Value ${Math.round(value.score)} of 100`}>
      {GOAL_LABELS.map(([key, label]) => (
        <span key={key} className="inline-flex items-center gap-1.5" title={`${label}: ${value[key]} of 5`}>
          {label}
          <span className="inline-flex gap-0.5" aria-hidden>
            {[1, 2, 3, 4, 5].map((n) => (
              <span key={n} className={cn("size-1.5 rounded-full", n <= value[key] ? "bg-signal" : "bg-line")} />
            ))}
          </span>
        </span>
      ))}
    </div>
  );
}

/** The item's one-tap actions. Issues open GitHub's prefilled form; delegation arrives with the executor. */
export function ActionButtons({ actions, owner, onActed }: { actions: Action[]; owner: string; onActed?: (action: Action) => void }) {
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {actions.map((action, i) => {
        const key = `${action.type}-${i}`;
        switch (action.type) {
          case "open":
            return (
              <ButtonLink key={key} href={action.url} target="_blank" rel="noreferrer" size="sm" icon={<ExternalLink />}>
                {action.label}
              </ButtonLink>
            );
          case "issue": {
            const params = new URLSearchParams({ title: action.title, body: action.body });
            if (action.labels.length) params.set("labels", action.labels.join(","));
            return (
              <ButtonLink
                key={key}
                href={`https://github.com/${fullName(action.repo, owner)}/issues/new?${params}`}
                target="_blank"
                rel="noreferrer"
                size="sm"
                icon={<SquarePen />}
                onClick={() => onActed?.(action)}
              >
                {action.label}
              </ButtonLink>
            );
          }
          case "reply":
            return (
              <Button
                key={key}
                size="sm"
                icon={<MessageSquareReply />}
                onClick={() => {
                  void navigator.clipboard.writeText(action.body).then(
                    () => toast({ title: "Reply copied", description: "Paste it into the comment box on GitHub.", tone: "success" }),
                    () => toast({ title: "Couldn’t copy the reply", tone: "warn" }),
                  );
                  window.open(action.url, "_blank", "noreferrer");
                  onActed?.(action);
                }}
              >
                {action.label}
              </Button>
            );
          case "delegate":
            return (
              <Button key={key} size="sm" disabled title="Delegating to the executor agent arrives in the next phase">
                {action.label}
              </Button>
            );
        }
      })}
    </div>
  );
}

const SNOOZE: [string, number][] = [
  ["Tomorrow", 1],
  ["In 3 days", 3],
  ["Next week", 7],
];

/** Done / snooze / dismiss, and whether the suggestion was useful: what the agents learn from. */
export function FeedbackBar({ item, source }: { item: { id: string; repo?: string; title: string }; source: string }) {
  const send = useSendFeedback();
  const post = (input: Omit<FeedbackInput, "itemId" | "source" | "repo">, message: string) =>
    send.mutate(
      { itemId: item.id, source, ...(item.repo ? { repo: item.repo } : {}), ...input },
      {
        onSuccess: () => toast({ title: message, description: item.title }),
        onError: (error) => toast({ title: "Not saved", description: error.message, tone: "error" }),
      },
    );
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant="primary" icon={<Check />} onClick={() => post({ type: "done" }, "Marked done")}>
        Done
      </Button>
      <DropdownMenu
        trigger={
          <Button size="sm" variant="ghost" icon={<AlarmClock />}>
            Snooze
          </Button>
        }
      >
        {SNOOZE.map(([label, days]) => (
          <MenuItem
            key={label}
            onSelect={() =>
              post({ type: "snooze", until: new Date(Date.now() + days * 86_400_000).toISOString() }, `Snoozed: ${label.toLowerCase()}`)
            }
          >
            {label}
          </MenuItem>
        ))}
      </DropdownMenu>
      <Button size="sm" variant="ghost" icon={<X />} onClick={() => post({ type: "dismiss" }, "Dismissed")}>
        Dismiss
      </Button>
      <span className="ml-auto flex">
        <IconButton label="Useful" size="sm" icon={<ThumbsUp />} onClick={() => post({ type: "useful" }, "Thanks: noted as useful")} />
        <IconButton
          label="Not useful"
          size="sm"
          icon={<ThumbsDown />}
          onClick={() => post({ type: "not_useful" }, "Noted: less of this")}
        />
      </span>
    </div>
  );
}

/** Records an `acted` event when one of an item's actions is taken, so the routines can check it happened. */
export function useActed(itemId: string, source: string, repo?: string) {
  const send = useSendFeedback();
  return (action: Action) => send.mutate({ itemId, source, repo, type: "acted", action: action.type });
}

export function BriefCard({ item, source, owner }: { item: BriefItem; source: string; owner: string }) {
  const acted = useActed(item.id, source, item.repo);
  return (
    <article className="flex flex-col gap-3 rounded-panel border border-line bg-surface p-4">
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <Link to={`/repos/${shortName(item.repo)}`} className="font-mono text-fg-muted hover:text-signal">
            {shortName(item.repo)}
          </Link>
          <Badge>{item.category}</Badge>
          <Badge tone="info">effort {item.effort}</Badge>
          <span className="ml-auto font-mono text-fg-muted" title="Value, goal-weighted, 0–100">
            {Math.round(item.value.score)}
          </span>
        </div>
        <h2 className="text-base font-medium text-balance">{item.title}</h2>
      </header>
      <p className="text-sm text-fg-muted">{item.why}</p>
      <ValueStrip value={item.value} />
      {item.evidence.length > 0 && (
        <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          {item.evidence.map((e) => (
            <li key={e.url}>
              <a
                href={e.url}
                target="_blank"
                rel="noreferrer"
                className="text-fg-muted underline decoration-line underline-offset-2 hover:text-signal"
              >
                {e.label}
              </a>
            </li>
          ))}
        </ul>
      )}
      <ActionButtons actions={item.actions} owner={owner} onActed={acted} />
      <div className="border-t border-line pt-3">
        <FeedbackBar item={item} source={source} />
      </div>
    </article>
  );
}
