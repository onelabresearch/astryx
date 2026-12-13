import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { runNotebook } from "@astryx/core/engine";
import type { Notebook, Limits } from "@astryx/core/model";
import type { CellResult } from "@astryx/core/run";
import { directory } from "./workspace";
const packaged = import.meta.path.endsWith(".js");
const child = join(import.meta.dir, packaged ? "child.js" : "child.ts");
const declarations = join(import.meta.dir, "globals.d.ts");

async function pipe(stream: ReadableStream<Uint8Array>, budget: number) {
  const chunks: Uint8Array[] = [];
  let left = budget;
  for await (const part of stream) {
    if (left > 0) chunks.push(part.slice(0, left));
    left -= part.byteLength;
  }
  return Buffer.concat(chunks).toString("utf8") + (left < 0 ? "\n[truncated]" : "");
}
async function launch(
  cwd: string,
  args: string[],
  limits: Limits,
  signal: AbortSignal,
  input?: string,
) {
  signal.throwIfAborted();
  const start = performance.now();
  const proc = Bun.spawn({
    cmd: [process.execPath, "--no-install", ...args],
    cwd,
    stdin: input ? new Blob([input]) : "ignore",
    stdout: "pipe",
    stderr: "pipe",
  });
  const kill = () => proc.kill("SIGKILL");
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    kill();
  }, limits.timeoutMs);
  signal.addEventListener("abort", kill, { once: true });
  try {
    const [exitCode, stdout, stderr] = await Promise.all([
      proc.exited,
      pipe(proc.stdout, limits.stdoutBytes),
      pipe(proc.stderr, limits.stderrBytes),
    ]);
    signal.throwIfAborted();
    return {
      durationMs: Math.round(performance.now() - start),
      stdout,
      stderr,
      error: timedOut
        ? "Timed out after " + limits.timeoutMs + " ms"
        : exitCode !== 0
          ? "Bun exited with status " + exitCode
          : undefined,
    };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", kill);
  }
}
export async function runBun(
  root: string,
  book: Notebook,
  target?: string,
  signal = new AbortController().signal,
) {
  if (book.runtime !== "bun") throw Error("Open this browser notebook in the editor");
  const results: CellResult[] = [];
  const folder = directory(root, book.id);
  const tmp = mkdtempSync(join(tmpdir(), "astryx-"));
  try {
    await runNotebook(
      book,
      async ({ cell, inputs, runId }) => {
        if (cell.ext === "json") return JSON.parse(cell.body);
        if (cell.ext !== "ts" && cell.ext !== "js") return cell.body;
        const resultPath = join(tmp, cell.id + ".json");
        const job = {
          source: cell.body,
          path: join(folder, "cells", cell.filename),
          inputs,
          params: book.params,
          data: join(root, "data", book.id),
          out: join(root, "output", book.id, runId),
          limit: book.limits.resultBytes,
          resultPath,
        };
        const report = await launch(root, [child], book.limits, signal, JSON.stringify(job));
        const file = Bun.file(resultPath);
        const response = (await file.exists()) && file.size <= job.limit ? await file.json() : null;
        const error =
          response?.error?.message ||
          report.error ||
          (!response ? "Missing or oversized cell result" : undefined);
        const outputs = response?.outputs ?? [];
        results.push({ ...report, id: cell.id, runId, ok: !error, error, outputs });
        if (error) throw new CellFailure(error);
        return outputs.at(-1)?.value ?? null;
      },
      target,
      signal,
    );
  } catch (e) {
    if (!(e instanceof CellFailure)) throw e;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  return results;
}
class CellFailure extends Error {}
export async function check(root: string, book: Notebook, id: string, signal: AbortSignal) {
  const entry = book.cells.find((c) => c.id === id && c.ext === "ts");
  if (!entry) throw Error("Select a TypeScript cell");
  const args = [
    Bun.resolveSync("typescript/bin/tsc", import.meta.dir),
    "--noEmit",
    "--ignoreConfig",
    "--pretty",
    "false",
    "--target",
    "ES2022",
    "--module",
    "ESNext",
    "--moduleResolution",
    "Bundler",
    "--moduleDetection",
    "force",
    "--typeRoots",
    dirname(dirname(Bun.resolveSync("@types/bun/package.json", import.meta.dir))),
    "--types",
    "bun",
    "--strict",
    "--skipLibCheck",
    declarations,
    join(directory(root, book.id), "cells", entry.filename),
  ];
  return launch(
    root,
    args,
    { ...book.limits, timeoutMs: Math.max(book.limits.timeoutMs, 15000) },
    signal,
  );
}
