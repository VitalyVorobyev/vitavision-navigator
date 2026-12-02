import { Button, Callout, ErrorBox, SkeletonRows } from "@vitavision/ui";

import { SignedOutError } from "../lib/api.ts";

/** Loading and error states every data-backed screen shares. */
export function QueryState({ isLoading, error }: { isLoading: boolean; error: Error | null }) {
  if (isLoading) return <SkeletonRows rows={4} />;
  if (error instanceof SignedOutError)
    return (
      <Callout tone="info" title="Signed out" actions={<Button onClick={() => window.location.reload()}>Sign in again</Button>}>
        {error.message}
      </Callout>
    );
  if (error) return <ErrorBox>Couldn’t load from the data repo: {error.message}</ErrorBox>;
  return null;
}
