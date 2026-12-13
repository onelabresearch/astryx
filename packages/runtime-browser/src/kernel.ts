import { program } from "@astryx/core/engine";
import { type Statement } from "acorn";
import { simple } from "acorn-walk";
import runner from "./runner.js?raw";
import styles from "./output.css?raw";

export type Scope = Record<string, unknown>;
export type Session = {
  port: MessagePort;
  close: () => void;
  ready: Promise<{ bindings: Scope; result: unknown }>;
};

// Preserve line numbers through type stripping. An ordinary final expression
// is also a display value. Only cloneable top-level data crosses cells.
export function compile(source: string, scope: Scope) {
  const { js, ast } = program(source);
  const edits: [number, string][] = [];
  let exported = false;
  for (const statement of ast.body) {
    if (statement.type === "ExportDefaultDeclaration") {
      edits.push([statement.start, "const __default = "]);
      exported = true;
    } else if (statement.type === "ImportDeclaration" || statement.type.startsWith("Export")) {
      throw Error("Package imports and named exports require the local Bun runtime");
    }
  }
  const declared = new Set<string>();
  for (const node of ast.body) {
    if (node.type === "VariableDeclaration") {
      for (const v of node.declarations) if (v.id.type === "Identifier") declared.add(v.id.name);
    } else if (node.type === "FunctionDeclaration" || node.type === "ClassDeclaration") {
      if (node.id) declared.add(node.id.name);
    }
  }

  const refs = new Set<string>();
  // Stop common accidental infinite loops, including braces omitted by the author.
  function loop({ body }: { body: Statement }) {
    if (body.type === "BlockStatement") edits.push([body.start + 1, "__tick();"]);
    else edits.push([body.start, "{__tick();"], [body.end, "}"]);
  }
  simple(ast, {
    Identifier(node) {
      if (Object.hasOwn(scope, node.name) && !declared.has(node.name)) refs.add(node.name);
    },
    ForStatement: loop,
    ForInStatement: loop,
    ForOfStatement: loop,
    WhileStatement: loop,
    DoWhileStatement: loop,
  });
  const last = ast.body.at(-1);
  if (
    !exported &&
    last?.type === "ExpressionStatement" &&
    last.expression.type !== "AssignmentExpression"
  ) {
    edits.push(
      [last.start, "__result("],
      [js[last.end - 1] === ";" ? last.end - 1 : last.end, ")"],
    );
  }
  const def = ast.body.find((node) => node.type === "ExportDefaultDeclaration");
  let code =
    def?.type === "ExportDefaultDeclaration"
      ? js.slice(0, def.start) +
        " ".repeat(def.declaration.start - def.start) +
        js.slice(def.declaration.start)
      : js;
  for (const [at, insert] of edits.sort((a, b) => b[0] - a[0]))
    code = code.slice(0, at) + insert + code.slice(at);
  const used = [...refs];
  const bindings = Object.fromEntries(used.map((key) => [key, scope[key]]));
  const names = [...declared];
  return {
    bindings,
    names,
    code: `const {${used.join(",")}}=__scope;\n${code}\n;${exported ? "__result(await __default);" : ""}__finish({${names.join(",")}})`,
  };
}

const page = `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'">
<style>${styles}</style></head><body><main id="output"></main>
<script>${runner}</script></body></html>`;

export function execute(
  out: HTMLElement,
  file: string,
  source: string,
  scope: Scope,
  params: Scope,
  inputs: Scope,
  dark: boolean,
  timeoutMs: number,
  notify: (type: string, value: unknown) => void,
): Session {
  const { bindings, names, code } = compile(source, scope);
  const frame = document.createElement("iframe");
  frame.title = file + " output";
  frame.setAttribute("sandbox", "allow-scripts");
  frame.referrerPolicy = "no-referrer";
  const { port1: port, port2 } = new MessageChannel();
  let cancel: () => void;
  const ready = new Promise<{ bindings: Scope; result: unknown }>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(Error("Cell timed out. Check the code and run it again."));
      frame.remove();
      port.close();
    }, timeoutMs);
    cancel = () => {
      clearTimeout(timer);
      reject(Error("Stopped"));
    };
    port.onmessage = ({ data }) => {
      if (!data) return;
      const { type, value } = data;
      if (type === "height" && Number.isFinite(value))
        frame.style.height = Math.min(8000, Math.max(0, value)) + "px";
      if (type === "error") {
        clearTimeout(timer);
        reject(Error(String(value)));
        notify(type, String(value));
      }
      if (type === "done") {
        clearTimeout(timer);
        resolve({
          result: data.result,
          bindings: Object.fromEntries(
            names.filter((n) => Object.hasOwn(value, n)).map((n) => [n, value[n]]),
          ),
        });
      }
      if (type === "preview" || type === "png") notify(type, value);
    };
    frame.addEventListener(
      "load",
      () => {
        frame.contentWindow?.postMessage({ code, params, bindings, dark, inputs }, "*", [port2]);
      },
      { once: true },
    );
    frame.srcdoc = page;
    out.replaceChildren(frame);
  });
  return {
    port,
    ready,
    close: () => {
      cancel();
      port.close();
      frame.remove();
    },
  };
}
