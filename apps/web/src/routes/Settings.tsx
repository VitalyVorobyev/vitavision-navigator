import { Button, Callout, PageHeader, Panel, Switch, toast } from "@vitavision/ui";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { Markdown } from "../components/Markdown.tsx";
import { useDataText } from "../lib/api.ts";
import { currentSubscription, pushSupport, sendTest, subscribe, unsubscribe } from "../lib/push.ts";
import { QueryState } from "./_states.tsx";

function Notifications() {
  const support = pushSupport();
  const client = useQueryClient();
  const subscribed = useQuery({
    queryKey: ["push-subscription"],
    enabled: support === "supported",
    queryFn: async () => Boolean(await currentSubscription()),
  });
  const [busy, setBusy] = useState(false);

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast({ title: done, tone: "success" });
    } catch (error) {
      toast({ title: "Didn’t work", description: error instanceof Error ? error.message : String(error), tone: "error" });
    } finally {
      setBusy(false);
      await client.invalidateQueries({ queryKey: ["push-subscription"] });
    }
  };

  return (
    <Panel title="Notifications">
      {support === "install-first" && (
        <Callout tone="info" title="Add to Home Screen first">
          On iPhone and iPad, notifications work once the navigator is installed: Share → Add to Home Screen, then open it from there.
        </Callout>
      )}
      {support === "unsupported" && <p className="text-sm text-fg-muted">This browser can’t receive push notifications.</p>}
      {support === "supported" && (
        <div className="flex flex-col gap-4">
          <Switch
            checked={subscribed.data ?? false}
            disabled={busy || subscribed.isLoading}
            label="Morning brief and Monday report on this device"
            description="One notification when each lands, around 06:30 and Mondays at 06:00."
            onCheckedChange={(on) => void (on ? run(subscribe, "Notifications on") : run(unsubscribe, "Notifications off"))}
          />
          {subscribed.data && (
            <div>
              <Button
                size="sm"
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const sent = await sendTest();
                    if (sent === 0) throw new Error("No device received it. Turn notifications off and on again.");
                  }, "Test sent")
                }
              >
                Send a test
              </Button>
            </div>
          )}
        </div>
      )}
    </Panel>
  );
}

/** Notifications, and the goals the agents rank against (read-only until the actions phase). */
export function Settings() {
  const goals = useDataText("config/goals.md");
  return (
    <>
      <PageHeader title="Settings" />
      <div className="mt-4 flex flex-col gap-4">
        <Notifications />
        <QueryState isLoading={goals.isLoading} error={goals.error} />
        {goals.data && (
          <Panel title="Goals">
            <Markdown text={goals.data} />
          </Panel>
        )}
      </div>
    </>
  );
}
