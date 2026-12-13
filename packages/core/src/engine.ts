import { parse } from "acorn";
import { simple } from "acorn-walk";
import { transform } from "sucrase";
import type { Cell, Notebook } from "./model";

export function strip(code: string) {
  return transform(code, { transforms: ["typescript"], disableESTransforms: true }).code;
}
function analyze(source: string) {
  const js = strip(source);
  const ast = parse(js, {
    ecmaVersion: "latest",
    sourceType: "module",
    allowAwaitOutsideFunction: true,
    preserveParens: true,
  });
  const dependencies = new Set<string>();
  simple(ast, {
    CallExpression({ callee, arguments: args }) {
      if (callee.type !== "Identifier" || callee.name !== "cell") return;
      let id = args[0];
      while (id?.type === "ParenthesizedExpression") id = id.expression;
      if (
        args.length !== 1 ||
        id.type !== "Literal" ||
        typeof id.value !== "string" ||
        !/^\d{3}$/.test(id.value)
      )
        throw Error('Use a literal cell ID, e.g. cell("001")');
      dependencies.add(id.value);
    },
    ImportDeclaration(node) {
      if (/^\.\/(?:\d{3})(?:-|\.)/.test(String(node.source.value)))
        throw Error('Use cell("001") for notebook dependencies');
    },
  });
  return { js, ast, dependencies: [...dependencies] };
}
// Cache syntax only. Never memoize side effects or paid results.
const cache = new Map<string, ReturnType<typeof analyze>>();
export function program(source: string) {
  const hit = cache.get(source);
  if (hit) return hit;
  const value = analyze(source);
  if (source.length < 65536) {
    if (cache.size >= 64) cache.delete(cache.keys().next().value!);
    cache.set(source, value);
  }
  return value;
}
export type Task = { cell: Cell; dependencies: string[] };
export function plan(book: Notebook, target?: string) {
  const byId = new Map(book.cells.map((c) => [c.id, c]));
  const seen = new Set<string>(),
    stack: string[] = [],
    tasks: Task[] = [];
  function visit(id: string) {
    if (seen.has(id)) return;
    const cell = byId.get(id);
    const path = [...stack, id].join(" → ");
    if (!cell) throw Error("Missing cell " + path);
    if (stack.includes(id)) throw Error("Dependency cycle " + path);
    stack.push(id);
    let dependencies: string[] = [];
    try {
      if (cell.ext === "json") JSON.parse(cell.body);
      if (cell.ext === "ts" || cell.ext === "js") {
        const parsed = program(cell.body);
        if (
          book.runtime === "browser" &&
          parsed.ast.body.some(
            (s) =>
              s.type === "ImportDeclaration" ||
              s.type === "ExportNamedDeclaration" ||
              s.type === "ExportAllDeclaration",
          )
        )
          throw Error("Package imports and named exports require the local Bun runtime");
        dependencies = parsed.dependencies;
      }
    } catch (e) {
      throw Error(cell.filename + ": " + (e as Error).message);
    }
    dependencies.forEach(visit);
    stack.pop();
    seen.add(id);
    tasks.push({ cell, dependencies });
  }
  if (target !== undefined) visit(target);
  else book.cells.forEach((c) => visit(c.id));
  return tasks;
}

export type Execution = {
  cell: Cell;
  inputs: Record<string, unknown>;
  signal: AbortSignal;
  runId: string;
};
export async function runNotebook(
  book: Notebook,
  execute: (step: Execution) => Promise<unknown>,
  target?: string,
  signal = new AbortController().signal,
) {
  const runId = crypto.randomUUID(),
    values = new Map<string, unknown>();
  const tasks = plan(book, target);
  for (const { cell, dependencies } of tasks) {
    signal.throwIfAborted();
    const inputs = Object.fromEntries(dependencies.map((id) => [id, values.get(id)]));
    const value = await execute({ cell, inputs, signal, runId });
    signal.throwIfAborted();
    values.set(cell.id, value);
  }
  return values;
}
