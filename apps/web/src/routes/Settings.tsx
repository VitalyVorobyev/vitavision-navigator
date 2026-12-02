import { PageHeader, Panel } from "@vitavision/ui";

import { Markdown } from "../components/Markdown.tsx";
import { useDataText } from "../lib/api.ts";
import { QueryState } from "./_states.tsx";

/** Goals are read-only for now; editing, tiers and push notifications come with the actions phase. */
export function Settings() {
  const goals = useDataText("config/goals.md");
  return (
    <>
      <PageHeader title="Settings" />
      <QueryState isLoading={goals.isLoading} error={goals.error} />
      {goals.data && (
        <Panel title="Goals" className="mt-4">
          <Markdown text={goals.data} />
        </Panel>
      )}
    </>
  );
}
