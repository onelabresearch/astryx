import { mkdir } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type { RunOutput } from "@astryx/core/run";

// The child imports the actual file. Bun owns module resolution, source maps
// and TypeScript transformation, including multiline imports and top-level await.
const job = await Bun.stdin.json();
const outputs: RunOutput[] = [];
let used = 0;
function emit(item: RunOutput) {
  used += Buffer.byteLength(JSON.stringify(item));
  if (used > job.limit) throw Error("Output limit exceeded");
  outputs.push(item);
}
function inside(base: string, ...parts: string[]) {
  const file = resolve(base, ...parts);
  if (file !== base && !file.startsWith(base + sep)) throw Error("Path outside data directory");
  return file;
}
const dataPath = (...parts: string[]) => inside(job.data, ...parts);
const outPath = (...parts: string[]) => inside(job.out, ...parts);
async function writeText(file: string, value: string) {
  const target = outPath(file);
  await mkdir(dirname(target), { recursive: true });
  await Bun.write(target, String(value));
}
const ctx = {
  text: (value: unknown) => emit({ kind: "text", value: String(value) }),
  json: (value: unknown) => emit({ kind: "json", value }),
  table: (value: unknown[]) => {
    if (!Array.isArray(value)) throw Error("Expected rows");
    emit({ kind: "table", value });
  },
  data: {
    path: dataPath,
    text: (name: string) => Bun.file(dataPath(name)).text(),
    json: (name: string) => Bun.file(dataPath(name)).json(),
  },
  out: {
    path: outPath,
    writeText,
    writeJson: (name: string, value: unknown) => writeText(name, JSON.stringify(value, null, 2)),
  },
};
const display = (value: unknown) => (typeof value === "string" ? ctx.text(value) : ctx.json(value));
function cell(id: string) {
  if (!Object.hasOwn(job.inputs, id)) throw Error("Missing input " + id);
  return job.inputs[id];
}
Object.assign(globalThis, { ctx, display, cell, params: job.params });
let error;
try {
  if ((await Bun.file(job.path).text()) !== job.source)
    throw Error("Cell changed on disk. Reopen the notebook.");
  const mod = await import(pathToFileURL(job.path).href);
  if (mod.default !== undefined) display(await mod.default);
} catch (cause) {
  error = { message: cause instanceof Error ? cause.message : String(cause) };
  process.exitCode = 1;
}
const json = JSON.stringify({ outputs, error });
await Bun.write(
  job.resultPath,
  Buffer.byteLength(json) > job.limit
    ? JSON.stringify({ error: { message: "Output limit exceeded" }, outputs: [] })
    : json,
);
