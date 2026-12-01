import { PageHeader, Panel } from "@vitavision/ui";
import { useQuery } from "@tanstack/react-query";

import { QueryState } from "./_states.tsx";

/** Phase 1: goals are shown read-only. Phase 4 adds editing, tiers and push notifications. */
export function Settings() {
  const goals = useQuery({
    queryKey: ["text", "config/goals.md"],
    queryFn: async () => {
      const res = await fetch("/api/data/file/config/goals.md");
      if (!res.ok) throw new Error(`${res.status}`);
      return res.text();
    },
  });
  return (
    <>
      <PageHeader title="Settings" />
      <QueryState isLoading={goals.isLoading} error={goals.error} />
      {goals.data && (
        <Panel title="Goals" className="mt-4">
          <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-fg-muted">{goals.data}</pre>
        </Panel>
      )}
    </>
  );
}
