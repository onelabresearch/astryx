import { strToU8, strFromU8, zipSync, unzipSync } from "fflate";
import type { NotebookSource } from "./model";
import { parseNotebook, filename } from "./config";
export function pack(source: NotebookSource) {
  const book = parseNotebook(source);
  const prefix = book.id + ".astryx/";
  return zipSync(
    Object.fromEntries(
      [["astryx.toml", source.toml], ...book.cells.map((c) => ["cells/" + c.filename, c.body])].map(
        ([name, text]) => [prefix + name, strToU8(text)],
      ),
    ),
  );
}
export function unpack(bytes: Uint8Array): NotebookSource {
  let size = 0,
    id = "";
  const names = new Set<string>();
  const files = unzipSync(bytes, {
    filter(entry) {
      const [root, ...parts] = entry.name.split("/");
      const path = parts.join("/");
      const match = /^([a-zA-Z0-9][\w-]{0,99})\.astryx$/.exec(root);
      if (!match || (id && id !== match[1]) || names.has(entry.name))
        throw Error("Expected a single notebook");
      id = match[1];
      names.add(entry.name);
      if (path === "" || path === "cells/") return false;
      if (
        path !== "astryx.toml" &&
        !(parts.length === 2 && parts[0] === "cells" && filename.test(parts[1]))
      )
        throw Error("Unexpected archive entry");
      if ((size += entry.originalSize) > 8 * 1024 * 1024) throw Error("Notebook exceeds 8 MiB");
      return true;
    },
  });
  const prefix = id + ".astryx/";
  if (!files[prefix + "astryx.toml"]) throw Error("Missing astryx.toml");
  const result = {
    id,
    toml: strFromU8(files[prefix + "astryx.toml"]),
    files: Object.fromEntries(
      Object.entries(files)
        .filter(([name]) => name.startsWith(prefix + "cells/"))
        .map(([name, data]) => [name.slice(prefix.length + 6), strFromU8(data)]),
    ),
  };
  parseNotebook(result);
  return result;
}
