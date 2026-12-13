import type { CellResult } from "@astryx/core/run";
import type { Cell, Notebook } from "@astryx/core/model";
import { renderMarkdown } from "@astryx/renderer/markdown";
import { renderHtmlFragment } from "@astryx/renderer/render";
export function renderText(out: HTMLElement, value: unknown) {
  const pre = document.createElement("pre");
  pre.textContent = typeof value === "string" ? value : JSON.stringify(value, null, 2);
  out.append(pre);
}
export function renderResult(out: HTMLElement, result: CellResult) {
  out.replaceChildren();
  if (result.stdout) renderText(out, result.stdout);
  for (const item of result.outputs) {
    if (item.kind === "table" && item.value.every((row) => row && typeof row === "object")) {
      const rows = item.value as Record<string, unknown>[];
      const keys = [...new Set(rows.flatMap(Object.keys))];
      const table = document.createElement("table");
      const head = table.createTHead().insertRow();
      for (const key of keys) head.insertCell().textContent = key;
      for (const row of rows) {
        const tr = table.insertRow();
        for (const key of keys) tr.insertCell().textContent = String(row[key] ?? "");
      }
      out.append(table);
    } else renderText(out, item.value);
  }
  if (result.stderr) renderText(out, result.stderr);
}
export function renderStatic(out: HTMLElement, cell: Cell, book: Notebook) {
  out.replaceChildren();
  if (cell.ext === "md") out.innerHTML = renderMarkdown(cell.body);
  if (cell.ext === "html") {
    const frame = document.createElement("iframe");
    frame.title = cell.filename + " preview";
    frame.setAttribute("sandbox", "");
    frame.srcdoc =
      "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; style-src 'unsafe-inline'; img-src data:;\">" +
      renderHtmlFragment(cell.body, book.cells);
    frame.style.height = out.style.height === "auto" ? "240px" : "100%";
    out.append(frame);
  }
  if (cell.ext === "json") {
    const value = JSON.parse(cell.body);
    renderText(out, value);
    return value;
  }
  return cell.body;
}
