import { parse, stringify } from "smol-toml";
import type { Cell, Notebook, NotebookSource, Limits } from "./model";
export const slug = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,99}$/;
export const filename = /^(\d{3})(?:-[\w-]+)?\.(md|html|css|js|json|ts)$/;
export function table(value: unknown): Record<string, unknown> {
  if (value === undefined) return {};
  if (!value || typeof value !== "object" || Array.isArray(value) || value instanceof Date)
    throw Error("Expected TOML table");
  return value as Record<string, unknown>;
}
export function parseNotebook({ id, toml, files }: NotebookSource): Notebook {
  if (!slug.test(id) || typeof id !== "string" || typeof toml !== "string")
    throw Error("Invalid notebook identity");
  const config = parse(toml);
  if (config.version !== "1" || typeof config.title !== "string" || !config.title.trim())
    throw Error('Expected a notebook title and version = "1"');
  const execution = table(config.execution);
  const runtime = execution.runtime ?? "browser";
  if (runtime !== "browser" && runtime !== "bun") throw Error("Unknown execution.runtime");
  const limits: Limits = {
    timeoutMs: 8000,
    stdoutBytes: 1048576,
    stderrBytes: 1048576,
    resultBytes: 5242880,
  };
  for (const key of Object.keys(limits) as (keyof Limits)[]) {
    const v = execution[key] ?? limits[key];
    if (
      typeof v !== "number" ||
      !Number.isInteger(v) ||
      v <= 0 ||
      v > (key === "timeoutMs" ? 600000 : 16777216)
    )
      throw Error("Invalid " + key);
    limits[key] = v;
  }
  const params = table(config.params);
  for (const [key, value] of Object.entries(params)) {
    if (!/^[A-Za-z_]\w*$/.test(key) || !Number.isFinite(value))
      throw Error("Use numeric parameters with identifier names");
  }
  const ids = new Set<string>();
  const cells = Object.entries(files).map(([name, body]): Cell => {
    const m = filename.exec(name);
    if (!m || typeof body !== "string") throw Error("Invalid cell " + name);
    if (ids.has(m[1])) throw Error("Duplicate cell ID " + m[1]);
    ids.add(m[1]);
    return {
      id: m[1],
      filename: name,
      title: name.slice(0, name.lastIndexOf(".")),
      ext: m[2] as Cell["ext"],
      body,
    };
  });
  const order = table(config.notebook).order ?? [];
  if (
    !Array.isArray(order) ||
    new Set(order).size !== order.length ||
    order.some((v) => !ids.has(v))
  )
    throw Error("Unknown or repeated cell in notebook.order");
  const rank = new Map(order.map((id, i) => [id, i]));
  cells.sort(
    (a, b) =>
      (rank.get(a.id) ?? Infinity) - (rank.get(b.id) ?? Infinity) || a.id.localeCompare(b.id),
  );
  return {
    id,
    title: config.title,
    description: typeof config.description === "string" ? config.description : "",
    params: params as Record<string, number>,
    runtime,
    cells,
    limits,
  };
}

export function createNotebook(id: string, runtime: "browser" | "bun" = "browser"): NotebookSource {
  if (!slug.test(id)) throw Error("Use a short notebook slug");
  return {
    id,
    toml: stringify({ title: id, version: "1", execution: { runtime } }),
    files: {
      "001-values.ts": "export default [2, 3, 5, 7]\n",
      "002-sum.ts":
        'const values = await cell("001") as number[]\nexport default values.reduce((a, b) => a + b, 0)\n',
    },
  };
}
