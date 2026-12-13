import {
  lstatSync,
  readFileSync,
  writeFileSync,
  readdirSync,
  mkdirSync,
  renameSync,
  rmSync,
  existsSync,
  mkdtempSync,
  cpSync,
} from "node:fs";
import { resolve, join, basename } from "node:path";
import { createHash } from "node:crypto";
import { parse, stringify } from "smol-toml";
import { parseNotebook, slug, table } from "@astryx/core/config";
import type { NotebookSource } from "@astryx/core/model";
import { parseAstryx } from "@astryx/core/legacy";

export function directory(root: string, id: string) {
  if (!slug.test(id)) throw Error("Invalid notebook slug");
  return join(root, id + ".astryx");
}
function check(path: string, dir = false) {
  const stat = lstatSync(path);
  if (dir ? !stat.isDirectory() : !stat.isFile())
    throw Error("Expected a regular " + (dir ? "folder" : "file") + ": " + path);
}
export function read(root: string, id: string): NotebookSource {
  const path = directory(root, id),
    folder = join(path, "cells");
  check(path, true);
  check(folder, true);
  const text = (p: string) => {
    check(p);
    return readFileSync(p, "utf8");
  };
  const files = Object.fromEntries(
    readdirSync(folder)
      .sort()
      .map((name) => [name, text(join(folder, name))]),
  );
  const source = { id, files, toml: text(join(path, "astryx.toml")) };
  parseNotebook(source);
  return source;
}
export function list(root: string) {
  return readdirSync(root, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name.endsWith(".astryx"))
    .map((d) => d.name.slice(0, -7))
    .sort();
}
export function revision(source: NotebookSource) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        source.id,
        source.toml,
        Object.entries(source.files).sort(([a], [b]) => a.localeCompare(b)),
      ]),
    )
    .digest("hex");
}
export function create(root: string, source: NotebookSource) {
  parseNotebook(source);
  const target = directory(root, source.id);
  if (existsSync(target)) throw Error("Notebook already exists: " + source.id);
  const tmp = mkdtempSync(join(root, ".astryx-new-"));
  try {
    mkdirSync(join(tmp, "cells"));
    writeFileSync(join(tmp, "astryx.toml"), source.toml);
    for (const [name, body] of Object.entries(source.files))
      writeFileSync(join(tmp, "cells", name), body);
    renameSync(tmp, target);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
export class Conflict extends Error {}
export function verify(root: string, id: string, expected: string) {
  const source = read(root, id);
  if (revision(source) !== expected)
    throw new Conflict("Notebook changed on disk. Download your edits and reopen it.");
  return source;
}
export function save(root: string, source: NotebookSource, expected: string) {
  parseNotebook(source);
  const previous = verify(root, source.id, expected);
  const base = directory(root, source.id);
  // Files removed by the editor are restricted to cells in the checked revision.
  const entries = (doc: NotebookSource) =>
    new Map([
      ["astryx.toml", doc.toml],
      ...Object.entries(doc.files).map(([key, v]): [string, string] => ["cells/" + key, v]),
    ] as [string, string][]);
  const before = entries(previous),
    after = entries(source);
  const changes = [...new Set([...after.keys(), ...before.keys()])].filter(
    (f) => after.get(f) !== before.get(f),
  );
  if (!changes.length) return expected;
  const staging = mkdtempSync(join(root, ".astryx-save-"));
  const undo: (() => void)[] = [];
  let keep = false;
  try {
    for (const f of changes)
      if (after.has(f)) writeFileSync(join(staging, basename(f)), after.get(f)!);
    verify(root, source.id, expected);
    for (const f of changes) {
      const original = join(base, f),
        file = join(staging, basename(f)),
        backup = file + ".old";
      if (before.has(f)) {
        renameSync(original, backup);
        undo.push(() => renameSync(backup, original));
      }
      if (after.has(f)) {
        renameSync(file, original);
        undo.push(() => rmSync(original));
      }
    }
    return revision(read(root, source.id));
  } catch (error) {
    keep = true;
    for (const rollback of undo.reverse()) rollback();
    keep = false;
    throw error;
  } finally {
    if (!keep) rmSync(staging, { recursive: true, force: true });
  }
}
export function migrate(root: string, from: string, id = basename(resolve(from))) {
  const old = resolve(from);
  const cfg = parse(readFileSync(join(old, "astryx.toml"), "utf8"));
  const { cells, sections } = parseAstryx(readFileSync(join(old, "notebook.astryx"), "utf8"));
  const used = new Set(cells.map((c) => c.id));
  if (used.size !== cells.length || !cells.length) throw Error("Missing or duplicate legacy cells");
  const files: Record<string, string> = {},
    mapping: Record<string, string> = {};
  let next = 1;
  for (const c of cells) {
    while (used.has(String(next).padStart(3, "0"))) next++;
    const key = c.id.includes(".") ? String(next++).padStart(3, "0") : c.id;
    mapping[c.id] = key;
    files[key + "-" + c.title.replace(/[^a-zA-Z0-9_-]/g, "-") + "." + c.ext] = c.body + "\n";
  }
  const paths = table(cfg.paths);
  const source = {
    id,
    files,
    toml: stringify({
      title: String(cfg.title ?? id),
      version: "1",
      execution: { ...table(cfg.execution), runtime: "bun" },
      display: table(cfg.preview),
      notebook: { order: cells.map((c) => mapping[c.id]) },
      legacy: {
        mapping,
        sections: sections.map((s) => ({
          title: s.title,
          cells: s.cellIds.map((k) => mapping[k]),
        })),
      },
    }),
  };
  parseNotebook(source);
  directory(root, id);
  const copies = [
    ["data", paths.data ?? "data"],
    ["output", paths.out ?? "out"],
  ].map(([dest, src]) => {
    if (typeof src !== "string" || !slug.test(src))
      throw Error("Review custom legacy paths before migration");
    return [join(old, src), join(root, String(dest), id)];
  });
  for (const [src, dst] of copies) {
    if (existsSync(dst)) throw Error("Destination exists: " + dst);
    if (existsSync(src)) {
      check(src, true);
      if (
        readdirSync(src, { recursive: true, withFileTypes: true }).some((d) => d.isSymbolicLink())
      )
        throw Error("Refusing symlink in legacy data");
    }
  }
  create(root, source);
  for (const [src, dst] of copies)
    if (existsSync(src)) cpSync(src, dst, { recursive: true, force: false, errorOnExist: true });
  return read(root, id);
}
