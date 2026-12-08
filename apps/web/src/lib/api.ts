import {
  type FeedbackEvent,
  type FeedbackInput,
  itemStatuses,
  parseFeedback,
  paths,
  type ReposConfig,
  schemaForPath,
  type Snapshot,
} from "@navigator/schema";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The Cloudflare Access session expired: the request was redirected to the login page. */
export class SignedOutError extends Error {
  constructor() {
    super("Your session expired. Reload to sign in again.");
  }
}

/**
 * fetch for the Worker API. Access answers an expired session with a redirect to its login page on
 * another origin; following it from fetch fails opaquely, so redirects are not followed and become a
 * SignedOutError that the UI can explain.
 */
export async function api(url: string, init?: RequestInit): Promise<Response> {
  // no-cache: always ask the Worker (which has its own short edge cache), so a write is seen at once.
  const res = await fetch(url, { cache: "no-cache", ...init, redirect: "manual" });
  if (res.type === "opaqueredirect" || (res.status >= 300 && res.status < 400)) throw new SignedOutError();
  if (!res.ok) {
    let message = `${res.status}`;
    try {
      message = ((await res.json()) as { error?: string }).error ?? message;
    } catch {
      // not JSON
    }
    throw new ApiError(res.status, message);
  }
  return res;
}

const isMissing = (error: unknown) => error instanceof ApiError && error.status === 404;

/**
 * Runs a document through its schema when it has one, so Zod defaults fill in fields the writer left out
 * (an issue action without `labels`, say). A document that doesn't match becomes a readable error.
 */
export function parseDataFile<T>(path: string, raw: unknown): T {
  const schema = schemaForPath(path);
  if (!schema) return raw as T;
  const result = schema.safeParse(raw);
  if (result.success) return result.data as T;
  const issues = result.error.issues.slice(0, 3).map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`);
  throw new Error(`${path} doesn’t match the schema (${issues.join("; ")})`);
}

/** A JSON (or YAML, served as JSON) document from the data repo; `null` when it does not exist yet. */
export function useDataFile<T>(path: string | undefined) {
  return useQuery({
    queryKey: ["data", path],
    enabled: Boolean(path),
    queryFn: async () => {
      let raw: unknown;
      try {
        raw = await (await api(`/api/data/file/${path}`)).json();
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
      return parseDataFile<T>(path!, raw);
    },
  });
}

/** A Markdown or other text file from the data repo; `null` when it does not exist yet. */
export function useDataText(path: string | undefined) {
  return useQuery({
    queryKey: ["text", path],
    enabled: Boolean(path),
    queryFn: async () => {
      try {
        return await (await api(`/api/data/file/${path}`)).text();
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
    },
  });
}

export interface DirEntry {
  name: string;
  path: string;
  type: "file" | "dir";
}

export function useDataDir(path: string) {
  return useQuery({
    queryKey: ["dir", path],
    queryFn: async () => ((await (await api(`/api/data/list/${path}`)).json()) as { entries: DirEntry[] }).entries,
  });
}

export const useSnapshot = () => useDataFile<Snapshot>("snapshots/latest.json");
export const useReposConfig = () => useDataFile<ReposConfig>("config/repos.yaml");

/** Asks the Worker to re-run the collector workflow. The new snapshot lands a few minutes later. */
export function useRefresh() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async () => (await api("/api/refresh", { method: "POST" })).json() as Promise<{ ok: true; runsUrl: string }>,
    onSuccess: () => {
      // Poll for the new snapshot for a while.
      for (const delay of [60_000, 150_000, 300_000])
        setTimeout(() => void client.invalidateQueries({ queryKey: ["data", "snapshots/latest.json"] }), delay);
    },
  });
}

/** The feedback log and, per item, whether it is done, dismissed or snoozed. */
export function useFeedback() {
  const query = useDataText(paths.feedback);
  const events = query.data ? parseFeedback(query.data) : [];
  return { ...query, events, statuses: itemStatuses(events) };
}

/** Records one feedback event; the item disappears at once and comes back if the write fails. */
export function useSendFeedback() {
  const client = useQueryClient();
  const key = ["text", paths.feedback];
  return useMutation({
    mutationFn: async (input: FeedbackInput) =>
      (
        await api("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(input) })
      ).json() as Promise<{
        ok: true;
        event: FeedbackEvent;
      }>,
    onMutate: async (input) => {
      await client.cancelQueries({ queryKey: key });
      const previous = client.getQueryData<string | null>(key);
      const line = JSON.stringify({ at: new Date().toISOString(), ...input });
      client.setQueryData<string | null>(key, `${previous ?? ""}${line}\n`);
      return { previous };
    },
    onError: (_error, _input, context) => client.setQueryData(key, context?.previous ?? null),
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
}
