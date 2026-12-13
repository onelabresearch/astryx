#!/usr/bin/env bun
import { existsSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { runBun, check } from "@astryx/runtime-bun/index";
import {
  create,
  read,
  list,
  migrate,
  revision,
  save,
  verify,
  Conflict,
} from "@astryx/runtime-bun/workspace";
import { parseNotebook, createNotebook } from "@astryx/core/config";
import type { NotebookSource } from "@astryx/core/model";
import { pack, unpack } from "@astryx/core/archive";
import { renderHtmlDocument } from "@astryx/renderer/render";
import { parse } from "smol-toml";

const root = process.cwd();
const [command = "open", arg = "", extra] = process.argv.slice(2);
const id = arg.replace(/\.astryx$/, "");
const webRoot = resolve(import.meta.dir, "../apps/website/dist");
const active = new Set<string>();
const usage =
  "astryx new <slug> [browser|bun] | open [slug] | run <slug> [cell] | export <slug> | import <zip> [slug] | migrate <legacy-folder> [slug]";

async function run() {
  if (command === "new") {
    if (extra && extra !== "browser" && extra !== "bun") throw Error(usage);
    create(root, createNotebook(id, extra === "browser" ? "browser" : "bun"));
    console.log("Created " + id + ".astryx");
    return;
  }
  if (command === "migrate") {
    console.log(
      "Migrated " +
        migrate(root, arg, extra).id +
        ".astryx. Review dependencies in the original package.json.",
    );
    return;
  }
  if (command === "import") {
    const source = unpack(readFileSync(arg));
    if (extra) source.id = extra;
    create(root, source);
    console.log("Imported " + source.id + ".astryx");
    return;
  }
  if (command === "export") {
    const file = id + ".astryx.zip";
    writeFileSync(file, pack(read(root, id)), { flag: "wx" });
    console.log(file);
    return;
  }
  if (command === "run") {
    const results = await runBun(root, parseNotebook(read(root, id)), extra);
    console.log(JSON.stringify(results, null, 2));
    if (results.some((r) => !r.ok)) process.exitCode = 1;
    return;
  }
  if (command === "--help" || command === "-h") {
    console.log(usage);
    return;
  }
  if (command !== "open") throw Error(usage);
  if (id) read(root, id);
  if (!existsSync(join(webRoot, "editor/index.html"))) throw Error("Build the package first");
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: Number(process.env.PORT ?? 7331),
    maxRequestBodySize: 9 * 1024 * 1024,
    idleTimeout: 0,
    async fetch(req, host) {
      try {
        const url = new URL(req.url);
        if (
          !["localhost", "127.0.0.1"].some(
            (name) => req.headers.get("host") === name + ":" + host.port,
          )
        )
          return new Response("Invalid host", { status: 403 });
        if (url.pathname.startsWith("/api/")) {
          if (
            req.headers.get("x-astryx") !== "1" ||
            (req.headers.has("origin") && req.headers.get("origin") !== url.origin)
          )
            return new Response("Forbidden", { status: 403 });
          return await api(req, url);
        }
        if (req.method !== "GET") return new Response(null, { status: 405 });
        const route = url.pathname.replace(/\/$/, "");
        if (["", "/editor", "/example"].includes(route)) {
          return new Response(
            Bun.file(
              join(webRoot, route === "/example" ? "example/index.html" : "editor/index.html"),
            ),
            { headers: { "X-Frame-Options": "DENY", "Cache-Control": "no-store" } },
          );
        }
        if (/^\/_astro\/[\w.-]+$/.test(route)) return new Response(Bun.file(join(webRoot, route)));
        return new Response("Not found", { status: 404 });
      } catch (e) {
        return Response.json(
          { error: (e as Error).message },
          { status: e instanceof Conflict ? 409 : 400 },
        );
      }
    },
  });
  console.log("Astryx running at http://127.0.0.1:" + server.port);
}
async function api(req: Request, url: URL) {
  const [, , action, name, cellId] = url.pathname.split("/");
  if (action === "notebooks" && req.method === "GET") {
    const catalog = list(root).map((key) => {
      try {
        return { id: key, title: parseNotebook(read(root, key)).title };
      } catch {
        return { id: key, title: key + " (invalid)" };
      }
    });
    return Response.json({ catalog, selected: id });
  }
  if (action === "notebook" && req.method === "GET") {
    const source = read(root, name);
    return Response.json({ source, revision: revision(source) });
  }
  if (req.method !== "POST") throw Error("Expected POST");
  const body = (await req.json()) as { revision: string; source: NotebookSource };
  if (active.has(name)) throw new Conflict("Notebook is busy");
  if (action === "save") {
    if (body.source.id !== name) throw Error("Notebook mismatch");
    return Response.json({ revision: save(root, body.source, body.revision) });
  }
  const source = verify(root, name, body.revision);
  const book = parseNotebook(source);
  active.add(name);
  try {
    if (action === "run") return Response.json(await runBun(root, book, cellId, req.signal));
    if (action === "check") return Response.json(await check(root, book, cellId, req.signal));
    if (action === "html" || action === "png") {
      const cell = book.cells.find((c) => c.id === cellId && c.ext === "html");
      if (!cell) throw Error("Select an HTML cell");
      const html = renderHtmlDocument(cell.body, book.cells);
      const dir = join("output", name, crypto.randomUUID());
      mkdirSync(dir, { recursive: true });
      const path = join(dir, cell.title + "." + action);
      if (action === "html") writeFileSync(path, html);
      else {
        const { chromium } = await import("playwright");
        const browser = await chromium.launch();
        try {
          const conf = parse(source.toml) as any;
          const { width, height } = { ...conf.display, ...conf.cells?.[cellId] };
          const page = await browser.newPage({
            viewport: {
              width: typeof width === "number" ? width : 390,
              height: typeof height === "number" ? height : 844,
            },
            javaScriptEnabled: false,
          });
          await page.route("**/*", (r) => r.abort());
          await page.setContent(html);
          await page.screenshot({ path });
        } finally {
          await browser.close();
        }
      }
      return Response.json({ path });
    }
    throw Error("Unknown operation");
  } finally {
    active.delete(name);
  }
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
