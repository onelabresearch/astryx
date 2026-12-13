import { copyFileSync, mkdirSync, rmSync, chmodSync } from "node:fs";
import { resolve } from "node:path";
import { list, read } from "../runtime-bun/src/workspace";
import { parseNotebook } from "../core/src/config";

rmSync("dist", { force: true, recursive: true });
mkdirSync("dist");
const raw: Bun.BunPlugin = {
  name: "inline-output-resources",
  setup(builder) {
    builder.onResolve({ filter: /\?raw$/ }, (args) => ({
      path: resolve(args.resolveDir, args.path.slice(0, -4)),
      namespace: "raw",
    }));
    builder.onLoad({ filter: /.*/, namespace: "raw" }, async (args) => ({
      contents: await Bun.file(args.path).text(),
      loader: "text",
    }));
  },
};
async function build(target: "bun" | "browser", entry: string, name: string) {
  const result = await Bun.build({
    entrypoints: [entry],
    outdir: "dist",
    target,
    naming: name,
    plugins: [raw],
    external: ["playwright", "typescript"],
    minify: target === "browser",
  });
  if (!result.success) throw new AggregateError(result.logs);
}
await Promise.all([
  build("browser", "packages/editor/src/study.ts", "index.js"),
  build("bun", "apps/local/src/server/index.ts", "cli.js"),
  build("bun", "packages/runtime-bun/src/child.ts", "child.js"),
  build("bun", "packages/runtime-bun/src/cell.ts", "cell.js"),
]);
chmodSync("dist/cli.js", 0o755);
copyFileSync("packages/runtime-bun/src/globals.d.ts", "dist/globals.d.ts");
copyFileSync("packages/editor/src/index.d.ts", "dist/index.d.ts");
await Bun.write(
  "dist/cell.d.ts",
  "export declare const params:Record<string,number>, cell:<T=unknown>(id:string)=>T, display:(value:unknown)=>void;\n",
);
// Static deployment inputs are generated from the same portable notebooks as local workspaces.
const examples = list("examples").map((id) => {
  const source = read("examples", id);
  return { source, title: parseNotebook(source).title };
});
await Bun.write("dist/examples.json", JSON.stringify(examples));
