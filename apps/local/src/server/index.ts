#!/usr/bin/env bun
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { resizePreview } from "./preview";
import { normalizeConfig } from "@astryx/core/config";
import type { Cell, Notebook, NotebookSummary } from "@astryx/core/model";
import { parseAstryx } from "@astryx/core/parse";
import { exportFilename, renderHtmlFragment } from "@astryx/renderer/render";
import { checkTypeScriptCell, runTypeScriptCell } from "@astryx/runtime-bun/index";

const root = process.cwd();
const notebooksRoot = join(root, "notebooks");
// Both src/server and dist/server resolve the packaged editor relative to the host.
const webRoot = join(import.meta.dir, "../../../website/dist");
const activeRuns = new Map<string, number>();

function safeJoin(base: string, ...parts: string[]): string {
  const resolvedBase = resolve(base);
  const full = resolve(resolvedBase, ...parts);
  if (full !== resolvedBase && !full.startsWith(`${resolvedBase}${sep}`)) {
    throw new Error("Path escaped base directory.");
  }
  return full;
}

async function readText(path: string): Promise<string> {
  return await Bun.file(path).text();
}

async function writeText(path: string, value: string): Promise<void> {
  await Bun.write(path, value);
}

async function loadNotebook(name: string): Promise<Notebook> {
  const notebookDir = safeJoin(notebooksRoot, name);
  const configText = await readText(join(notebookDir, "astryx.toml"));
  const source = await readText(join(notebookDir, "notebook.astryx"));
  const config = normalizeConfig(configText);
  const parsed = parseAstryx(source);

  return {
    name,
    source,
    config,
    sections: parsed.sections,
    cells: parsed.cells,
  };
}

function defaultPackageJson(name: string): string {
  return `${JSON.stringify({
    name,
    private: true,
    type: "module",
    dependencies: {},
    devDependencies: {},
  }, null, 2)}\n`;
}

async function readNotebookPackageJson(name: string): Promise<string> {
  const notebookDir = safeJoin(notebooksRoot, name);
  const packagePath = safeJoin(notebookDir, "package.json");
  if (!existsSync(packagePath)) {
    return defaultPackageJson(name);
  }
  return await readText(packagePath);
}

function listNotebooks(): NotebookSummary[] {
  if (!existsSync(notebooksRoot)) return [];

  return readdirSync(notebooksRoot)
    .filter((name) => {
      const dir = join(notebooksRoot, name);
      return (
        statSync(dir).isDirectory() &&
        existsSync(join(dir, "astryx.toml")) &&
        existsSync(join(dir, "notebook.astryx"))
      );
    })
    .map((name) => ({ name, title: name }));
}

async function listNotebooksWithTitles(): Promise<NotebookSummary[]> {
  if (!existsSync(notebooksRoot)) return [];

  const summaries: NotebookSummary[] = [];

  for (const name of readdirSync(notebooksRoot)) {
    const dir = join(notebooksRoot, name);
    if (!statSync(dir).isDirectory()) continue;
    if (!existsSync(join(dir, "astryx.toml"))) continue;
    if (!existsSync(join(dir, "notebook.astryx"))) continue;

    try {
      const config = normalizeConfig(await readText(join(dir, "astryx.toml")));
      summaries.push({ name, title: config.title });
    } catch {
      summaries.push({ name, title: name });
    }
  }

  return summaries;
}

function findCell(notebook: Notebook, cellId: string): Cell {
  const cell = notebook.cells.find((candidate) => candidate.id === cellId);
  if (!cell) throw new Error(`Cell not found: ${cellId}`);
  return cell;
}

async function screenshotHtml(html: string, outputPath: string): Promise<void> {
  let playwright: typeof import("playwright");

  try {
    playwright = await import("playwright");
  } catch {
    throw new Error(
      "Playwright is not installed. Run `bun install` and `bun run screenshots:install`, then try again.",
    );
  }

  const browser = await playwright.chromium.launch();
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

  try {
    await page.setContent(html, { waitUntil: "networkidle" });
    await page.screenshot({ path: outputPath, fullPage: true });
  } finally {
    await browser.close();
  }
}

function jsonError(error: unknown, status = 500): Response {
  return Response.json(
    {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    },
    { status },
  );
}

const editorPage = join(webRoot, "editor", "index.html");
if (!existsSync(editorPage)) {
  throw new Error("Missing Astryx editor build. Run bun run build:website in the repository.");
}

const server = Bun.serve({
  port: Number(process.env.PORT ?? 7331),

  async fetch(req) {
    try {
      const url = new URL(req.url);

      if (url.pathname === "/" || url.pathname === "/editor" || url.pathname === "/editor/") {
        return new Response(Bun.file(editorPage));
      }

      if (url.pathname === "/example" || url.pathname === "/example/") {
        return new Response(Bun.file(join(webRoot, "example", "index.html")));
      }

      if (url.pathname.startsWith("/_astro/")) {
        const asset = Bun.file(safeJoin(webRoot, url.pathname.slice(1)));
        if (await asset.exists()) return new Response(asset);
        return new Response("Asset not found", { status: 404 });
      }

      if (url.pathname === "/api/notebooks") {
        if (req.method !== "GET") return jsonError("Method not allowed", 405);
        return Response.json({ notebooks: await listNotebooksWithTitles() });
      }

      if (url.pathname.startsWith("/api/notebook/")) {
        const name = decodeURIComponent(url.pathname.replace("/api/notebook/", ""));

        if (req.method === "GET") {
          return Response.json({ notebook: await loadNotebook(name) });
        }

        if (req.method === "PATCH") {
          if (!listNotebooks().some((entry) => entry.name === name)) return jsonError("Unknown notebook", 404);
          const { width, height, previous } = await req.json() as {
            width: number; height: number; previous: { width: number; height: number };
          };
          if (![width, height].every((n) => Number.isInteger(n) && n >= 100 && n <= 4096)) {
            return jsonError("Use whole pixels from 100 to 4096.", 400);
          }
          const path = safeJoin(notebooksRoot, name, "astryx.toml");
          const original = await readText(path);
          const before = normalizeConfig(original).preview;
          if (before.width !== previous?.width || before.height !== previous?.height) {
            return jsonError("Preview changed on disk. Reopen the notebook.", 409);
          }
          let source: string;
          try {
            source = resizePreview(original, width, height);
          } catch (err) {
            return jsonError(err, 400);
          }
          await writeText(path, source);
          return Response.json({ width, height });
        }

        if (req.method === "PUT") {
          const body = (await req.json()) as { source?: string };
          if (typeof body.source !== "string") {
            return jsonError("Missing source string.", 400);
          }

          const notebookDir = safeJoin(notebooksRoot, name);
          await writeText(join(notebookDir, "notebook.astryx"), body.source);

          return Response.json({ ok: true, notebook: await loadNotebook(name) });
        }

        return jsonError("Method not allowed", 405);
      }

      if (url.pathname.startsWith("/api/package/")) {
        const name = decodeURIComponent(url.pathname.replace("/api/package/", ""));

        if (req.method === "GET") {
          return Response.json({ packageJson: await readNotebookPackageJson(name) });
        }

        if (req.method === "PUT") {
          const body = (await req.json()) as { packageJson?: string };
          if (typeof body.packageJson !== "string") {
            return jsonError("Missing packageJson string.", 400);
          }

          try {
            JSON.parse(body.packageJson);
          } catch (error) {
            return jsonError(`Invalid package.json: ${error instanceof Error ? error.message : String(error)}`, 400);
          }

          const notebookDir = safeJoin(notebooksRoot, name);
          await writeText(safeJoin(notebookDir, "package.json"), body.packageJson.trimEnd() + "\n");
          return Response.json({ ok: true, packageJson: await readNotebookPackageJson(name) });
        }

        return jsonError("Method not allowed", 405);
      }

      if (url.pathname.startsWith("/api/export-html/")) {
        if (req.method !== "POST") return jsonError("Method not allowed", 405);

        const parts = url.pathname.replace("/api/export-html/", "").split("/");
        const name = decodeURIComponent(parts[0] ?? "");
        const cellId = decodeURIComponent(parts[1] ?? "");
        const notebook = await loadNotebook(name);
        const cell = findCell(notebook, cellId);

        if (cell.ext !== "html") {
          return jsonError("Only .html cells can be exported as HTML.", 400);
        }

        const notebookDir = safeJoin(notebooksRoot, name);
        const outDir = safeJoin(notebookDir, notebook.config.paths.out);
        mkdirSync(outDir, { recursive: true });

        const filename = exportFilename(cell.id, cell.title, "html");
        const outputPath = safeJoin(outDir, filename);
        const html = renderHtmlFragment(cell.body, notebook.cells);

        await writeText(outputPath, html);

        return Response.json({ ok: true, path: `${notebook.config.paths.out}/${filename}` });
      }

      if (url.pathname.startsWith("/api/run-cell/")) {
        if (req.method !== "POST") return jsonError("Method not allowed", 405);

        const parts = url.pathname.replace("/api/run-cell/", "").split("/");
        const name = decodeURIComponent(parts[0] ?? "");
        const cellId = decodeURIComponent(parts[1] ?? "");
        const notebook = await loadNotebook(name);
        const cell = findCell(notebook, cellId);

        if (cell.ext !== "ts" && cell.ext !== "js") {
          return jsonError("Only .ts cells can be executed.", 400);
        }

        const active = activeRuns.get(name) ?? 0;
        if (active >= notebook.config.execution.maxConcurrentRuns) {
          return jsonError(
            `Notebook already has ${active} active run(s). maxConcurrentRuns is ${notebook.config.execution.maxConcurrentRuns}.`,
            409,
          );
        }

        activeRuns.set(name, active + 1);

        try {
          const notebookDir = safeJoin(notebooksRoot, name);
          const result = await runTypeScriptCell({
            notebookDir,
            cell,
            config: notebook.config,
          });

          return Response.json({ ok: true, result });
        } finally {
          const nextActive = (activeRuns.get(name) ?? 1) - 1;
          if (nextActive <= 0) {
            activeRuns.delete(name);
          } else {
            activeRuns.set(name, nextActive);
          }
        }
      }

      if (url.pathname.startsWith("/api/check-cell/")) {
        if (req.method !== "POST") return jsonError("Method not allowed", 405);

        const parts = url.pathname.replace("/api/check-cell/", "").split("/");
        const name = decodeURIComponent(parts[0] ?? "");
        const cellId = decodeURIComponent(parts[1] ?? "");
        const notebook = await loadNotebook(name);
        const cell = findCell(notebook, cellId);

        if (cell.ext !== "ts") {
          return jsonError("Only .ts cells can be typechecked.", 400);
        }

        const notebookDir = safeJoin(notebooksRoot, name);
        const result = await checkTypeScriptCell({
          notebookDir,
          cell,
          config: notebook.config,
        });

        return Response.json({ ok: true, result });
      }

      if (url.pathname.startsWith("/api/screenshot/")) {
        if (req.method !== "POST") return jsonError("Method not allowed", 405);

        const parts = url.pathname.replace("/api/screenshot/", "").split("/");
        const name = decodeURIComponent(parts[0] ?? "");
        const cellId = decodeURIComponent(parts[1] ?? "");
        const notebook = await loadNotebook(name);
        const cell = findCell(notebook, cellId);

        if (cell.ext !== "html") {
          return jsonError("Only .html cells can be screenshotted.", 400);
        }

        const notebookDir = safeJoin(notebooksRoot, name);
        const outDir = safeJoin(notebookDir, notebook.config.paths.out);
        mkdirSync(outDir, { recursive: true });

        const filename = exportFilename(cell.id, cell.title, "png");
        const outputPath = safeJoin(outDir, filename);
        const html = renderHtmlFragment(cell.body, notebook.cells);

        await screenshotHtml(html, outputPath);

        return Response.json({ ok: true, path: `${notebook.config.paths.out}/${filename}` });
      }

      return new Response("Not found", { status: 404 });
    } catch (error) {
      return jsonError(error);
    }
  },
});

console.log(`Astryx running at http://localhost:${server.port}`);
console.log(`Found notebooks: ${listNotebooks().map((n) => n.name).join(", ") || "none"}`);
