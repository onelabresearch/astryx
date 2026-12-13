import { defaults, updateSettings } from "../packages/editor/src/config";
import { test, expect, beforeEach, afterEach } from "bun:test";
import {
  mkdtempSync,
  rmSync,
  writeFileSync,
  symlinkSync,
  readdirSync,
  readFileSync,
  existsSync,
} from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createNotebook, parseNotebook } from "../packages/core/src/config";
import { plan, runNotebook, program } from "../packages/core/src/engine";
import { pack, unpack } from "../packages/core/src/archive";
import { create, read, list, save, revision, migrate } from "../packages/runtime-bun/src/workspace";
import { runBun, check } from "../packages/runtime-bun/src/index";

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "astryx-test-"));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));
function example(...sources: string[]) {
  return {
    ...createNotebook("lab", "bun"),
    files: Object.fromEntries(sources.map((body, i) => ["00" + (i + 1) + ".ts", body])),
  };
}
test("DAG deduplicates shared inputs and cache never replaces a rerun", async () => {
  const book = parseNotebook(
    example(
      "export default 1",
      'export default cell("001")',
      'export default cell("001")',
      'export default cell("003")+cell("002")',
    ),
  );
  const calls: string[] = [];
  for (let n = 0; n < 2; n++)
    await runNotebook(
      book,
      async (step) => {
        calls.push(step.cell.id);
        return 1;
      },
      "004",
    );
  expect(calls).toEqual(["001", "003", "002", "004", "001", "003", "002", "004"]);
  expect(program("1")).toBe(program("1"));
});
test("reject cycles, missing or dynamic dependencies before executing", () => {
  expect(() => plan(parseNotebook(example('cell("002")', 'cell("001")')))).toThrow(
    "001 → 002 → 001",
  );
  expect(() => plan(parseNotebook(example('cell("999")')))).toThrow("Missing cell");
  expect(() => plan(parseNotebook(example("cell(id)")))).toThrow("literal");
  expect(plan(parseNotebook(example('// cell("999")\nexport default 2')))).toHaveLength(1);
});
test("portable roundtrip, stable order, stale write rejection, symlinks", () => {
  const a = createNotebook("first"),
    b = createNotebook("second");
  create(root, a);
  create(root, b);
  expect(list(root)).toEqual(["first", "second"]);
  const newVersion = { ...a, toml: a.toml + '\n[notebook]\norder=["002","001"]\n' };
  save(root, newVersion, revision(a));
  expect(parseNotebook(read(root, "first")).cells[0].id).toBe("002");
  expect(() => save(root, a, revision(a))).toThrow("changed");
  expect(unpack(pack(newVersion))).toEqual(newVersion);
  expect(() => parseNotebook({ ...a, files: { "../a.ts": "x" } })).toThrow();
  expect(() => parseNotebook({ ...a, files: { "001.ts": "", "001.md": "" } })).toThrow("Duplicate");
  symlinkSync(join(root, "first.astryx/astryx.toml"), join(root, "second.astryx/cells/003.ts"));
  expect(() => read(root, "second")).toThrow("regular");
});
test("direct modules, multiline imports, interpolation, relative helpers, roots and checks", async () => {
  writeFileSync(join(root, "helpers.ts"), "export const answer = 42");
  const book = example(
    'import {\n answer\n} from "../../helpers"\nexport default `result: ${answer}`',
    'const value = await cell("001")\nctx.text(value)\nawait ctx.out.writeText("ok.txt","ok")',
  );
  create(root, book);
  const reports = await runBun(root, parseNotebook(book), "002");
  expect(reports.at(-1)?.outputs[0].value).toBe("result: 42");
  expect(existsSync(join(root, "output/lab", reports[0].runId, "ok.txt"))).toBe(true);
  expect(readdirSync(join(root, "lab.astryx")).sort()).toEqual(["astryx.toml", "cells"]);
  const bad = example('const x: number = "bad"');
  save(root, bad, revision(book));
  const result = await check(root, parseNotebook(bad), "001", new AbortController().signal);
  expect(result.stdout).toContain("TS2322");
}, 20000);
test("runtime errors preserve outputs, deadline and abort terminate jobs", async () => {
  const doc = example(
    'ctx.text("before"); throw Error("fail")',
    "while(true){}",
    'console.log("1234567890")',
  );
  doc.toml += "\ntimeoutMs=300\nstdoutBytes=4\n";
  create(root, doc);
  const book = parseNotebook(doc);
  const [error] = await runBun(root, book, "001");
  expect(error.error).toBe("fail");
  expect(error.outputs[0].value).toBe("before");
  expect((await runBun(root, book, "002"))[0].error).toContain("Timed out");
  expect((await runBun(root, book, "003"))[0].stdout).toContain("1234\n[truncated]");
  const stop = new AbortController();
  const job = runBun(root, book, "002", stop.signal);
  setTimeout(() => stop.abort(), 40);
  await expect(job).rejects.toThrow();
});
test("separate workspaces do not share results for identical cell IDs", async () => {
  const a = example("export default 10"),
    b = { ...example("export default 20"), id: "two" };
  create(root, a);
  create(root, b);
  const reports = await Promise.all([a, b].map((d) => runBun(root, parseNotebook(d))));
  expect(reports.map((r) => r[0].outputs[0].value)).toEqual([10, 20]);
});
test("legacy import is non-destructive and repeat imports fail", async () => {
  for (const slug of ["empty", "button-lab", "runtime-lab"]) {
    const folder = resolve("tests/fixtures/legacy", slug);
    const old = readFileSync(join(folder, "notebook.astryx"));
    const doc = migrate(root, folder);
    expect(() => migrate(root, folder)).toThrow();
    expect(readFileSync(join(folder, "notebook.astryx"))).toEqual(old);
    if (slug === "runtime-lab")
      expect((await runBun(root, parseNotebook(doc), "003"))[0].ok).toBe(true);
  }
});

test("preflight rejects malformed data before side effects, and stale plans before import", async () => {
  const doc = example("export default 1");
  create(root, doc);
  const book = parseNotebook(doc);
  doc.files["002.json"] = "[";
  const calls: string[] = [];
  await expect(
    runNotebook(parseNotebook(doc), async (step) => calls.push(step.cell.id)),
  ).rejects.toThrow("002.json");
  expect(calls).toEqual([]);
  writeFileSync(join(root, "lab.astryx/cells/001.ts"), "export default 2");
  expect((await runBun(root, book))[0].error).toContain("changed on disk");
});

test("settings retain user comments, other tables and stable IDs", () => {
  const source =
    'title = "Lab" # title\nversion = "1"\n[execution]\nruntime = "browser"\n[params]\nseed = 10 # saved\n[cells.001]\nwidth = 390\n';
  const cfg = defaults();
  cfg.cells["002"] = { height: 200 };
  const changed = updateSettings(source, cfg, { seed: 11 });
  expect(changed).toContain("seed = 11 # saved");
  expect(changed).toContain('title = "Lab" # title');
  expect(changed).toContain('[execution]\nruntime = "browser"');
  expect(changed).not.toContain("[cells.001]");
  expect(changed).toContain("[cells.002]");
});
