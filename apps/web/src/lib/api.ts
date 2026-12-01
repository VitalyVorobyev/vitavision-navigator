import { useQuery } from "@tanstack/react-query";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: "application/json" } });
  if (!res.ok) throw new ApiError(res.status, `${res.status} ${url}`);
  return (await res.json()) as T;
}

/** A JSON (or YAML, served as JSON) document from the data repo; `null` when it does not exist yet. */
export function useDataFile<T>(path: string | undefined) {
  return useQuery({
    queryKey: ["data", path],
    enabled: Boolean(path),
    queryFn: async () => {
      try {
        return await get<T>(`/api/data/file/${path}`);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return null;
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
    queryFn: async () => (await get<{ entries: DirEntry[] }>(`/api/data/list/${path}`)).entries,
  });
}
