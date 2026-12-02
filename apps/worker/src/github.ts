/** A small GitHub REST client: the calls the navigator makes, no more. */

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface FileVersion {
  text: string;
  sha: string;
}

export interface DirEntry {
  name: string;
  path: string;
  type: "file" | "dir";
}

function toBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(b64: string): string {
  const binary = atob(b64.replace(/\n/g, ""));
  return new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0)));
}

export class GitHub {
  constructor(
    private readonly token: string,
    // Wrapped: the Workers runtime rejects `fetch` called as a method of another object ("Illegal invocation").
    private readonly fetcher: (input: string, init?: RequestInit) => Promise<Response> = (input, init) => fetch(input, init),
  ) {}

  async request(path: string, init: RequestInit & { accept?: string } = {}): Promise<Response> {
    const { accept, headers, ...rest } = init;
    const res = await this.fetcher(`https://api.github.com${path}`, {
      ...rest,
      headers: {
        authorization: `Bearer ${this.token}`,
        accept: accept ?? "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        "user-agent": "vitavision-navigator",
        ...(rest.body ? { "content-type": "application/json" } : {}),
        ...headers,
      },
    });
    if (!res.ok && res.status !== 404)
      throw new GitHubError(res.status, `GitHub ${init.method ?? "GET"} ${path}: ${res.status} ${await res.text()}`);
    return res;
  }

  async json<T>(path: string, init?: RequestInit): Promise<T | null> {
    const res = await this.request(path, init);
    return res.status === 404 ? null : await res.json<T>();
  }

  /** A file's text and blob sha, or null when it does not exist. Handles files up to 100 MB. */
  async getFile(repo: string, path: string, ref: string): Promise<FileVersion | null> {
    const meta = await this.json<{ sha: string; content?: string; encoding?: string; type: string }>(
      `/repos/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`,
    );
    if (!meta || meta.type !== "file") return null;
    if (meta.encoding === "base64" && meta.content) return { text: fromBase64(meta.content), sha: meta.sha };
    // Over 1 MB the contents API omits the body: fetch the blob raw.
    const raw = await this.request(`/repos/${repo}/git/blobs/${meta.sha}`, { accept: "application/vnd.github.raw+json" });
    return { text: await raw.text(), sha: meta.sha };
  }

  async listDir(repo: string, path: string, ref: string): Promise<DirEntry[]> {
    const entries = await this.json<DirEntry[]>(`/repos/${repo}/contents/${encodePath(path)}?ref=${encodeURIComponent(ref)}`);
    return Array.isArray(entries) ? entries.map(({ name, path: p, type }) => ({ name, path: p, type })) : [];
  }

  /**
   * Creates or replaces a file in one commit. `sha` must be the blob being replaced (null to create);
   * GitHub rejects the write with 409 when the file changed since it was read.
   */
  async putFile(repo: string, path: string, branch: string, text: string, message: string, sha: string | null): Promise<string> {
    const res = await this.request(`/repos/${repo}/contents/${encodePath(path)}`, {
      method: "PUT",
      body: JSON.stringify({ message, content: toBase64(text), branch, ...(sha ? { sha } : {}) }),
    });
    if (res.status === 404) throw new GitHubError(404, `GitHub PUT ${repo}/${path}: repository or branch not found`);
    const body = await res.json<{ content: { sha: string } }>();
    return body.content.sha;
  }

  /**
   * Read-modify-write with retry on conflict, for files several writers touch (feedback log, queue).
   * `update` receives the current text (null when absent) and returns the new text.
   */
  async updateFile(
    repo: string,
    path: string,
    branch: string,
    message: string,
    update: (current: string | null) => string,
    attempts = 3,
  ): Promise<void> {
    for (let attempt = 1; ; attempt++) {
      const current = await this.getFile(repo, path, branch);
      try {
        await this.putFile(repo, path, branch, update(current?.text ?? null), message, current?.sha ?? null);
        return;
      } catch (error) {
        const conflict = error instanceof GitHubError && (error.status === 409 || error.status === 422);
        if (!conflict || attempt >= attempts) throw error;
      }
    }
  }
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}
