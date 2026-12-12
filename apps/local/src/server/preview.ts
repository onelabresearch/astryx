// Update the two legacy preview fields in place, preserving other keys and comments.
export function resizePreview(source: string, width: number, height: number) {
  const parsed = Bun.TOML.parse(source) as { preview?: Record<string, unknown> };
  const seen = new Set<string>();
  let preview = false;
  const lines = source.split("\n").map((line) => {
    if (line.trimStart().startsWith("[")) preview = line.trim() === "[preview]";
    if (!preview) return line;
    return line.replace(
      /^(\s*(width|height)\s*=\s*)\d+(\s*(?:#.*)?\r?)$/,
      (_, prefix, key, suffix) => {
        seen.add(key);
        return prefix + (key === "width" ? width : height) + suffix;
      },
    );
  });
  if (seen.size !== 2 || !parsed.preview)
    throw Error("Add numeric width and height under [preview] in astryx.toml first.");
  const result = lines.join("\n");
  Object.assign(parsed.preview, { width, height });
  if (!Bun.deepEquals(parsed, Bun.TOML.parse(result))) throw Error("Unsupported preview format.");
  return result;
}
