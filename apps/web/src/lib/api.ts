import type { ReposConfig, Snapshot } from "@navigator/schema";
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
  const res = await fetch(url, { ...init, redirect: "manual" });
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

/** A JSON (or YAML, served as JSON) document from the data repo; `null` when it does not exist yet. */
export function useDataFile<T>(path: string | undefined) {
  return useQuery({
    queryKey: ["data", path],
    enabled: Boolean(path),
    queryFn: async () => {
      try {
        return (await (await api(`/api/data/file/${path}`)).json()) as T;
      } catch (error) {
        if (isMissing(error)) return null;
        throw error;
      }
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
