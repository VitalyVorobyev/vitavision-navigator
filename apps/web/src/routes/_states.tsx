import { ErrorBox, SkeletonRows } from "@vitavision/ui";

/** Loading and error states every data-backed screen shares. */
export function QueryState({ isLoading, error }: { isLoading: boolean; error: Error | null }) {
  if (isLoading) return <SkeletonRows rows={4} />;
  if (error) return <ErrorBox>Couldn’t load from the data repo: {error.message}</ErrorBox>;
  return null;
}
