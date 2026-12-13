import type { NotebookSource } from "@astryx/core/model";
import type { CellResult } from "@astryx/core/run";

export function connect(id: string, revision: string) {
  async function post<T>(
    action: string,
    cell?: string,
    signal?: AbortSignal,
    source?: NotebookSource,
  ): Promise<T> {
    const response = await fetch("/api/" + action + "/" + id + (cell ? "/" + cell : ""), {
      method: "POST",
      headers: { "X-Astryx": "1", "Content-Type": "application/json" },
      body: JSON.stringify({ revision, source }),
      signal,
    });
    const data = await response.json();
    if (!response.ok) throw Error(data.error ?? "Workspace unavailable");
    return data;
  }
  return {
    async save(source: NotebookSource) {
      revision = (await post<{ revision: string }>("save", undefined, undefined, source)).revision;
    },
    run: (cell: string | undefined, signal: AbortSignal) => post<CellResult[]>("run", cell, signal),
    utility: (action: string, cell: string, signal: AbortSignal) =>
      post<{ path?: string; error?: string; stdout?: string; stderr?: string }>(
        action,
        cell,
        signal,
      ),
  };
}
